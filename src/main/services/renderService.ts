import fs from 'fs';
import http from 'http';
import path from 'path';
import type { AddressInfo } from 'net';
import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import type { RenderedOutputs, VideoStoryboard } from '../../shared/types';
import { computeTimeline } from '../../remotion/utils/timing';
import { store } from '../store/db';

let cachedServeUrl: string | null = null;

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

async function startAssetServer(): Promise<{
  baseUrl: string;
  registerFile: (absPath: string) => string;
  close: () => Promise<void>;
}> {
  const fileMap = new Map<string, string>();
  let counter = 0;

  const server = http.createServer((req, res) => {
    const reqPath = (req.url ?? '').split('?')[0];
    const target = fileMap.get(reqPath);
    if (!target || !fs.existsSync(target)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const stat = fs.statSync(target);
    const mime = getMimeType(target);
    const range = req.headers.range;

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', 'bytes');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': end - start + 1,
        'Content-Type': mime,
      });
      fs.createReadStream(target, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': stat.size,
        'Content-Type': mime,
      });
      fs.createReadStream(target).pipe(res);
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    registerFile(absPath: string) {
      const ext = path.extname(absPath) || '.bin';
      const key = `/asset_${++counter}${ext}`;
      fileMap.set(key, absPath);
      return `${baseUrl}${key}`;
    },
    close() {
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function resolveRemotionEntry(): string {
  const candidates = [
    path.resolve(__dirname, '../../src/remotion/index.ts'),
    path.resolve(process.resourcesPath ?? '', 'app/src/remotion/index.ts'),
    path.resolve(process.cwd(), 'src/remotion/index.ts'),
    path.resolve(__dirname, '../../../src/remotion/index.ts'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('无法找到 Remotion 入口文件 src/remotion/index.ts');
}

async function getRemotionBundle(): Promise<string> {
  if (cachedServeUrl && fs.existsSync(cachedServeUrl)) {
    return cachedServeUrl;
  }
  const entryPoint = resolveRemotionEntry();
  cachedServeUrl = await bundle({
    entryPoint,
    onProgress: () => {},
  });
  return cachedServeUrl;
}

export class ProductionCancelledError extends Error {
  constructor(message = '已手动停止制作') {
    super(message);
    this.name = 'ProductionCancelledError';
  }
}

export async function renderStoryboardAssets(params: {
  storyboard: VideoStoryboard;
  outputDir: string;
  renderBothRatios?: boolean;
  abortSignal?: AbortSignal;
  onProgress?: (pct: number, stage: string) => void;
}): Promise<RenderedOutputs> {
  const checkCancelled = () => {
    if (params.abortSignal?.aborted) {
      throw new ProductionCancelledError();
    }
  };
  checkCancelled();

  fs.mkdirSync(params.outputDir, { recursive: true });
  const settings = store.getSettings();
  const renderBoth = params.renderBothRatios ?? settings.renderBothRatios;
  const browserExecutable =
    settings.browserExecutablePath && fs.existsSync(settings.browserExecutablePath)
      ? settings.browserExecutablePath
      : undefined;

  const { cancelSignal, cancel } = makeCancelSignal();
  const onAbort = () => cancel();
  params.abortSignal?.addEventListener('abort', onAbort, { once: true });

  const assetServer = await startAssetServer();

  try {
    const reg = (p?: string) => (p && fs.existsSync(p) ? assetServer.registerFile(p) : undefined);

    const hydrated: VideoStoryboard = {
      ...params.storyboard,
      targetFps: params.storyboard.targetFps ?? settings.targetFps ?? 30,
      productionMode: params.storyboard.productionMode ?? settings.productionMode ?? 'hybrid-editorial',
      bgmUrl: reg(params.storyboard.bgmPath),
      // v4.0.0 彻底去掉多余转场音效，只留纯净神经网络人声 + 丝滑电影原声 BGM
      sfxBoomUrl: undefined,
      sfxWhooshUrl: undefined,
      sfxRiserUrl: undefined,
      sfxImpactUrl: undefined,
      sfxGlitchUrl: undefined,
      sfxDrumUrl: undefined,
      scenes: params.storyboard.scenes.map((s) => ({
        ...s,
        audioUrl: reg(s.audioPath),
        videoUrl: reg(s.videoPath),
        imageUrl: reg(s.imagePath),
        sfxUrl: reg(s.sfxPath),
      })),
    };

    let lastReportedPct = -1;
    const reportProgress = (pct: number, stage: string) => {
      if (pct !== lastReportedPct) {
        lastReportedPct = pct;
        params.onProgress?.(pct, stage);
      }
    };

    reportProgress(4, '正在准备 Remotion 24fps 真动态电影渲染引擎...');
    const serveUrl = await getRemotionBundle();
    const inputProps = { storyboard: hydrated };
    const timeline = computeTimeline(hydrated);
    const outputs: RenderedOutputs = {
      durationInSeconds: timeline.totalDurationSeconds,
    };

    const chromiumOptions = {
      enableMultiProcessOnLinux: true,
    };

    // 1. 9:16 电影海报竖版封面
    reportProgress(10, '正在生成 9:16 抖音电影海报封面...');
    const coverVerticalComp = await selectComposition({
      serveUrl,
      id: 'CoverVertical',
      inputProps,
      browserExecutable,
      chromiumOptions,
    });
    const verticalCoverPath = path.join(params.outputDir, 'cover_douyin_9x16.png');
    await renderStill({
      composition: coverVerticalComp,
      serveUrl,
      output: verticalCoverPath,
      inputProps,
      browserExecutable,
      chromiumOptions,
    });
    outputs.verticalCoverPath = verticalCoverPath;

    // 2. 9:16 抖音母带级超清动态 MP4（PNG 无损中间帧 + CRF 15 + BT.709 + 30/60fps）
    checkCancelled();
    const fpsLabel = hydrated.targetFps ?? 30;
    reportProgress(15, `正在母带级渲染 9:16 抖音超清视频 (${fpsLabel}fps · CRF15)...`);
    const verticalComp = await selectComposition({
      serveUrl,
      id: 'AutoReelVertical',
      inputProps,
      browserExecutable,
      chromiumOptions,
    });
    const verticalVideoPath = path.join(params.outputDir, 'video_douyin_9x16.mp4');
    await renderMedia({
      composition: verticalComp,
      serveUrl,
      codec: 'h264',
      imageFormat: 'png',
      crf: 15,
      x264Preset: 'fast',
      pixelFormat: 'yuv420p',
      colorSpace: 'bt709',
      outputLocation: verticalVideoPath,
      inputProps,
      concurrency: Math.max(1, settings.renderConcurrency),
      browserExecutable,
      chromiumOptions,
      cancelSignal,
      onProgress: ({ progress }) => {
        const base = 15;
        const span = renderBoth ? 42 : 83;
        reportProgress(
          Math.round(base + progress * span),
          `正在母带级渲染 9:16 抖音超清视频 (${fpsLabel}fps)...`
        );
      },
    });
    outputs.verticalVideoPath = verticalVideoPath;

    // 3. 16:9 B站 2.39:1 宽银幕电影封面 + 母带级超清 MP4
    if (renderBoth) {
      checkCancelled();
      reportProgress(60, '正在生成 16:9 B站宽银幕电影封面...');
      const coverHorizontalComp = await selectComposition({
        serveUrl,
        id: 'CoverHorizontal',
        inputProps,
        browserExecutable,
        chromiumOptions,
      });
      const horizontalCoverPath = path.join(params.outputDir, 'cover_bilibili_16x9.png');
      await renderStill({
        composition: coverHorizontalComp,
        serveUrl,
        output: horizontalCoverPath,
        inputProps,
        browserExecutable,
        chromiumOptions,
      });
      outputs.horizontalCoverPath = horizontalCoverPath;

      checkCancelled();
      reportProgress(64, `正在母带级渲染 16:9 B站超清视频 (${fpsLabel}fps · CRF15)...`);
      const horizontalComp = await selectComposition({
        serveUrl,
        id: 'AutoReelHorizontal',
        inputProps,
        browserExecutable,
        chromiumOptions,
      });
      const horizontalVideoPath = path.join(params.outputDir, 'video_bilibili_16x9.mp4');
      await renderMedia({
        composition: horizontalComp,
        serveUrl,
        codec: 'h264',
        imageFormat: 'png',
        crf: 15,
        x264Preset: 'fast',
        pixelFormat: 'yuv420p',
        colorSpace: 'bt709',
        outputLocation: horizontalVideoPath,
        inputProps,
        concurrency: Math.max(1, settings.renderConcurrency),
        browserExecutable,
        chromiumOptions,
        cancelSignal,
        onProgress: ({ progress }) => {
          reportProgress(
            Math.round(64 + progress * 34),
            `正在母带级渲染 16:9 B站超清视频 (${fpsLabel}fps)...`
          );
        },
      });
      outputs.horizontalVideoPath = horizontalVideoPath;
    }

    reportProgress(100, '真动态院线级双端视频与封面渲染完成！');
    return outputs;
  } catch (err) {
    if (params.abortSignal?.aborted) {
      throw new ProductionCancelledError();
    }
    throw err;
  } finally {
    params.abortSignal?.removeEventListener('abort', onAbort);
    await assetServer.close();
  }
}
