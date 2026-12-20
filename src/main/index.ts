import { app, BrowserWindow, dialog, ipcMain, Notification, protocol, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  EnvironmentHealth,
  PillarId,
  PlatformId,
  ProductionMode,
  VideoStoryboard,
  VisualStyle,
} from '../shared/types';
import { store } from './store/db';
import { fetchDailyTopics } from './services/topicService';
import { checkOllamaHealth } from './services/llmService';
import { testEdgeTtsConnectivity } from './services/ttsService';
import { checkFluxHealth, regenerateSingleSceneVisual } from './services/imageService';
import { runQaCritic } from './services/documentaryPipelineService';
import {
  cancelProjectProduction,
  createDraftProject,
  onPipelineProgress,
  runProjectRenderPipeline,
} from './services/pipelineService';
import { openPlatformLogin } from './services/publish/browserManager';
import { onPublishEvent, publishProjectToPlatform } from './services/publish/publishManager';
import { schedulerService } from './services/schedulerService';
import { updaterService } from './services/updaterService';

// 无独显 / 远程桌面环境下禁用 GPU 硬件加速，防止窗口无法显示
app.disableHardwareAcceleration();

let mainWindow: BrowserWindow | null = null;

function notifyDesktop(title: string, body: string): void {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
}

function getMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.ogg') return 'audio/ogg';
  return 'application/octet-stream';
}

function registerMediaProtocol(): void {
  protocol.handle('autoreel-media', async (request) => {
    const url = new URL(request.url);
    const filePath = url.searchParams.get('path');
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response('Not Found', { status: 404 });
    }
    const stat = fs.statSync(filePath);
    const mime = getMime(filePath);
    const range = request.headers.get('range');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(filePath, { start, end });
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.from(chunk));
      }
      return new Response(Buffer.concat(chunks), {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': mime,
        },
      });
    }

    const buf = fs.readFileSync(filePath);
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(buf.length),
        'Accept-Ranges': 'bytes',
      },
    });
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    center: true,
    show: true,
    backgroundColor: '#09090b',
    title: 'AutoReel Studio 2.0 - 院线级三赛道 AI 视频与漫画全自动工场',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const bringToFront = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.setAlwaysOnTop(true);
    mainWindow.focus();
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(false);
      }
    }, 800);
  };

  mainWindow.once('ready-to-show', bringToFront);
  mainWindow.webContents.once('did-finish-load', bringToFront);

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error('[AutoReel] did-fail-load:', code, desc, url);
  });

  const devUrl = 'http://127.0.0.1:5173';
  const prodHtml = path.resolve(__dirname, '../../dist/index.html');

  if (process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (fs.existsSync(prodHtml)) {
    void mainWindow.loadFile(prodHtml);
  } else {
    void mainWindow.loadURL(devUrl);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:health', async (): Promise<EnvironmentHealth> => {
    const settings = store.getSettings();
    const [ollama, edgeTtsReady, fluxAiReady] = await Promise.all([
      checkOllamaHealth(),
      testEdgeTtsConnectivity(path.join(settings.outputDir, '_health')).catch(() => false),
      checkFluxHealth().catch(() => false),
    ]);
    return {
      nodeVersion: process.version,
      cpuCount: os.cpus().length,
      outputDirExists: fs.existsSync(settings.outputDir),
      outputDir: settings.outputDir,
      ollamaOnline: ollama.online,
      ollamaModels: ollama.models,
      cloudLlmConfigured: Boolean(settings.llmApiKey?.trim() && settings.llmApiBaseUrl?.trim()),
      browserFound: Boolean(settings.browserExecutablePath && fs.existsSync(settings.browserExecutablePath)),
      browserPath: settings.browserExecutablePath,
      edgeTtsReady,
      fluxAiReady,
    };
  });

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, patch) => store.updateSettings(patch));

  ipcMain.handle('updater:getState', () => updaterService.getState());
  ipcMain.handle('updater:check', (_e, customFeedUrl?: string) =>
    updaterService.checkForUpdates(customFeedUrl)
  );
  ipcMain.handle('updater:download', () => updaterService.downloadUpdate());
  ipcMain.handle('updater:install', () => updaterService.quitAndInstall());

  ipcMain.handle('schedule:get', () => store.getSchedule());
  ipcMain.handle('schedule:update', (_e, patch) => schedulerService.updateConfig(patch));
  ipcMain.handle('schedule:runNow', () => schedulerService.runDailyGenerationBatch());

  ipcMain.handle('topics:get', async () => {
    const cached = store.getCachedTopics();
    const hasLive = cached.some((t) => t.isLive);
    const newestAt = cached[0]?.fetchedAt ? new Date(cached[0].fetchedAt).getTime() : 0;
    const isStale = Date.now() - newestAt > 6 * 60 * 60 * 1000;
    return cached.length > 0 && hasLive && !isStale ? cached : fetchDailyTopics();
  });
  ipcMain.handle('topics:refresh', () => fetchDailyTopics());

  ipcMain.handle('projects:list', () => store.getProjects());
  ipcMain.handle(
    'projects:createDraft',
    (
      _e,
      params: {
        topic: string;
        summary?: string;
        source?: string;
        sourceUrl?: string;
        templateId: PillarId;
        visualStyle?: VisualStyle;
        productionMode?: ProductionMode;
        voiceId?: string;
      }
    ) => createDraftProject(params)
  );
  ipcMain.handle('projects:render', (_e, projectId: string, storyboard?: VideoStoryboard) =>
    runProjectRenderPipeline(projectId, storyboard)
  );
  ipcMain.handle('projects:auditStoryboard', (_e, storyboard: VideoStoryboard) =>
    runQaCritic(storyboard)
  );
  ipcMain.handle(
    'projects:regenerateSceneVisual',
    async (
      _e,
      params: {
        projectId: string;
        scene: VideoStoryboard['scenes'][number];
        pillar: PillarId;
        topic: string;
        forbiddenConfusions?: string[];
      }
    ) => {
      const settings = store.getSettings();
      const outDir = path.join(settings.outputDir, params.projectId || 'manual', 'visuals');
      return regenerateSingleSceneVisual({
        scene: params.scene,
        pillar: params.pillar,
        topic: params.topic,
        outDir,
        projectId: params.projectId || 'manual',
        forbiddenConfusions: params.forbiddenConfusions,
      });
    }
  );
  ipcMain.handle('projects:cancel', (_e, projectId?: string) => {
    if (!projectId) {
      return schedulerService.cancelBatchGeneration();
    }
    return cancelProjectProduction(projectId);
  });
  ipcMain.handle('projects:delete', (_e, projectId: string) => {
    store.deleteProject(projectId);
  });

  ipcMain.handle('accounts:list', () => store.getAccounts());
  ipcMain.handle('accounts:login', (_e, platform: PlatformId) => openPlatformLogin(platform));
  ipcMain.handle(
    'publish:run',
    (_e, params: { projectId: string; platform: PlatformId; mode: 'draft' | 'publish' }) =>
      publishProjectToPlatform(params)
  );

  ipcMain.handle('shell:openPath', async (_e, targetPath: string) => {
    if (fs.existsSync(targetPath)) {
      const stat = fs.statSync(targetPath);
      if (stat.isDirectory()) {
        await shell.openPath(targetPath);
      } else {
        shell.showItemInFolder(targetPath);
      }
    }
  });

  ipcMain.handle('dialog:pickImage', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择自定义高清剧照或 AI 漫画原画（如即梦/豆包导出图）',
      properties: ['openFile'],
      filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });
}

app.whenReady().then(() => {
  registerMediaProtocol();
  registerIpcHandlers();
  createWindow();
  schedulerService.start();
  updaterService.init();

  updaterService.onStateChange((state) => {
    mainWindow?.webContents.send('updater:state', state);
    if (state.status === 'available' && state.latestVersion) {
      notifyDesktop('AutoReel Studio · 发现新版本', `发现新版本 v${state.latestVersion}，可在应用内一键升级`);
    }
  });

  if (store.getSettings().autoCheckUpdates) {
    setTimeout(() => {
      void updaterService.checkForUpdates();
    }, 6000);
  }

  onPipelineProgress((ev) => {
    mainWindow?.webContents.send('pipeline:progress', ev);
    if (ev.status === 'READY') {
      notifyDesktop('AutoReel Studio 2.0 · 院线级视频与漫画已就绪', ev.message);
    }
  });

  onPublishEvent((ev) => {
    mainWindow?.webContents.send('publish:event', ev);
    if (ev.status === 'NEEDS_HUMAN') {
      notifyDesktop('AutoReel Studio · 需要人工验证', ev.message);
    } else if (ev.status === 'SUCCESS') {
      notifyDesktop('AutoReel Studio · 平台发布完成', ev.message);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  schedulerService.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
