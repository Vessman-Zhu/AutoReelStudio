import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../../shared/types';
import { store } from '../store/db';

type UpdateListener = (state: UpdateState) => void;

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) > (pb[i] ?? 0)) return 1;
    if ((pa[i] ?? 0) < (pb[i] ?? 0)) return -1;
  }
  return 0;
}

class UpdaterService {
  private listeners = new Set<UpdateListener>();
  private initialized = false;
  private state: UpdateState;

  constructor() {
    const feedUrl = store.getSettings().updateFeedUrl || 'http://127.0.0.1:8787';
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      message: '尚未检查更新',
      isPackaged: app.isPackaged,
      feedUrl,
    };
  }

  private emit(patch: Partial<UpdateState>): void {
    this.state = {
      ...this.state,
      ...patch,
      currentVersion: app.getVersion(),
      isPackaged: app.isPackaged,
    };
    for (const fn of this.listeners) {
      try {
        fn(this.getState());
      } catch {
        // ignore listener errors
      }
    }
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  onStateChange(fn: UpdateListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      this.emit({ status: 'checking', message: '正在连接更新服务器检查新版本...' });
    });

    autoUpdater.on('update-available', (info) => {
      const notes =
        typeof info.releaseNotes === 'string'
          ? info.releaseNotes
          : Array.isArray(info.releaseNotes)
          ? info.releaseNotes.map((r) => r.note ?? '').join('\n')
          : '';
      this.emit({
        status: 'available',
        latestVersion: info.version,
        releaseNotes: notes || `发现新版本 v${info.version}，点击立即下载并升级`,
        message: `发现新版本 v${info.version}（当前 v${app.getVersion()}）`,
      });
    });

    autoUpdater.on('update-not-available', (info) => {
      this.emit({
        status: 'not-available',
        latestVersion: info.version,
        message: `当前已是最新版本 v${app.getVersion()}`,
      });
    });

    autoUpdater.on('download-progress', (p) => {
      this.emit({
        status: 'downloading',
        progressPercent: Math.round(p.percent),
        bytesPerSecond: p.bytesPerSecond,
        message: `正在下载新版本：${Math.round(p.percent)}%（${(p.bytesPerSecond / 1024 / 1024).toFixed(1)} MB/s）`,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.emit({
        status: 'downloaded',
        latestVersion: info.version,
        progressPercent: 100,
        message: `v${info.version} 已下载完成，点击「立即重启并安装」即可平滑升级`,
      });
    });

    autoUpdater.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({
        status: 'error',
        message: `检查或下载更新失败：${msg}`,
      });
    });
  }

  async checkForUpdates(customFeedUrl?: string): Promise<UpdateState> {
    this.init();
    const feedUrl = (customFeedUrl ?? store.getSettings().updateFeedUrl ?? '').trim().replace(/\/+$/, '');
    if (!feedUrl) {
      this.emit({
        status: 'error',
        feedUrl: '',
        message: '请先在设置中填写有效的更新源地址（例如局域网 HTTP、OSS 或 GitHub Release 链接）',
      });
      return this.getState();
    }

    if (customFeedUrl && customFeedUrl !== store.getSettings().updateFeedUrl) {
      store.updateSettings({ updateFeedUrl: feedUrl });
    }

    this.emit({ status: 'checking', feedUrl, message: `正在检查更新源 ${feedUrl} ...` });

    // 已打包安装版（.exe / .dmg）：调用 electron-updater 原生增量校验与静默安装
    if (app.isPackaged) {
      try {
        autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
        await autoUpdater.checkForUpdates();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.emit({ status: 'error', message: `无法连接更新源：${msg}` });
      }
      return this.getState();
    }

    // 源码开发态（electron .）：通过 HTTP 读取 latest.yml / latest-mac.yml 进行版本比对验证
    try {
      const ymlName = process.platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${feedUrl}/${ymlName}`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        this.emit({
          status: 'error',
          message: `更新源返回 HTTP ${res.status}（未找到 ${ymlName}）`,
        });
        return this.getState();
      }
      const text = await res.text();
      const match = text.match(/^version:\s*([^\r\n]+)/m);
      const remoteVersion = match?.[1]?.trim();
      if (!remoteVersion) {
        this.emit({ status: 'error', message: `${ymlName} 格式无效，未找到 version 字段` });
        return this.getState();
      }

      if (compareSemver(remoteVersion, app.getVersion()) > 0) {
        this.emit({
          status: 'available',
          latestVersion: remoteVersion,
          message: `发现新版本 v${remoteVersion}（当前开发态 v${app.getVersion()}；安装 .exe 版后支持一键自动下载安装）`,
        });
      } else {
        this.emit({
          status: 'not-available',
          latestVersion: remoteVersion,
          message: `当前已是最新版本 v${app.getVersion()}（远端 v${remoteVersion}）`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({ status: 'error', message: `无法连接更新源（${feedUrl}）：${msg}` });
    }

    return this.getState();
  }

  async downloadUpdate(): Promise<void> {
    if (!app.isPackaged) {
      this.emit({
        status: 'error',
        message: '当前为源码运行模式；请通过安装包（AutoReel-Studio-Setup.exe）安装后使用一键应用内下载更新。',
      });
      return;
    }
    this.emit({ status: 'downloading', progressPercent: 0, message: '正在启动增量更新下载...' });
    await autoUpdater.downloadUpdate();
  }

  quitAndInstall(): void {
    if (app.isPackaged && this.state.status === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
    }
  }
}

export const updaterService = new UpdaterService();
