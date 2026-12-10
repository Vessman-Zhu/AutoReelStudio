import fs from 'fs';
import path from 'path';
import os from 'os';
import type {
  AppSettings,
  PlatformAccountStatus,
  PlatformId,
  ScheduleConfig,
  TopicCandidate,
  VideoProject,
} from '../../shared/types';

interface DatabaseSchema {
  projects: VideoProject[];
  usedTopics: string[];
  cachedTopics: TopicCandidate[];
  schedule: ScheduleConfig;
  settings: AppSettings;
  accounts: Record<PlatformId, PlatformAccountStatus>;
}

export function detectSystemBrowser(): string {
  const candidates =
    process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return '';
}

const DEFAULT_ROOT = fs.existsSync('F:\\') ? 'F:\\AutoReelStudio' : path.join(os.homedir(), 'AutoReelStudio');
const DATA_DIR = path.join(DEFAULT_ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'studio-db-v2.json');

function createDefaultDb(): DatabaseSchema {
  const cpuCount = Math.max(2, Math.floor(os.cpus().length / 2));
  const profilesDir = path.join(DATA_DIR, 'browser-profiles');

  return {
    projects: [],
    usedTopics: [],
    cachedTopics: [],
    schedule: {
      enabled: false,
      dailyGenerateCron: '0 7 * * *',
      dailyCount: 3,
      templates: ['west-insight', 'huaxia-history', 'china-tech'],
      autoPublishEnabled: false,
      publishCron: '0 12,18,21 * * *',
      publishMode: 'draft',
      targetPlatforms: ['douyin', 'bilibili'],
      dailyPublishCap: 6,
    },
    settings: {
      outputDir: path.join(DEFAULT_ROOT, 'output'),
      ollamaBaseUrl: 'http://127.0.0.1:11434',
      ollamaModel: 'qwen2.5:3b',
      defaultVoiceId: 'zh-CN-YunxiNeural',
      historyVoiceId: 'zh-CN-YunjianNeural',
      techVoiceId: 'zh-CN-YunyangNeural',
      renderConcurrency: Math.min(6, cpuCount),
      browserExecutablePath: detectSystemBrowser(),
      enableFluxAI: false,
      renderBothRatios: true,
      generateComicStrip: false,
      updateFeedUrl: 'http://127.0.0.1:8787',
      autoCheckUpdates: true,
    },
    accounts: {
      douyin: {
        platform: 'douyin',
        name: '抖音创作者平台',
        loggedIn: false,
        profileDir: path.join(profilesDir, 'douyin'),
      },
      bilibili: {
        platform: 'bilibili',
        name: 'B站创作中心',
        loggedIn: false,
        profileDir: path.join(profilesDir, 'bilibili'),
      },
    },
  };
}

class LocalStore {
  private data: DatabaseSchema;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.data = this.load();
    fs.mkdirSync(this.data.settings.outputDir, { recursive: true });
  }

  private load(): DatabaseSchema {
    const defaults = createDefaultDb();
    if (!fs.existsSync(DB_FILE)) {
      this.saveRaw(defaults);
      return defaults;
    }
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      return {
        ...defaults,
        ...parsed,
        schedule: { ...defaults.schedule, ...(parsed.schedule ?? {}) },
        settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
        accounts: {
          douyin: { ...defaults.accounts.douyin, ...(parsed.accounts?.douyin ?? {}) },
          bilibili: { ...defaults.accounts.bilibili, ...(parsed.accounts?.bilibili ?? {}) },
        },
      };
    } catch {
      return defaults;
    }
  }

  private saveRaw(db: DatabaseSchema): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  private persist(): void {
    this.saveRaw(this.data);
  }

  getSettings(): AppSettings {
    return { ...this.data.settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...patch };
    fs.mkdirSync(this.data.settings.outputDir, { recursive: true });
    this.persist();
    return this.getSettings();
  }

  getSchedule(): ScheduleConfig {
    return { ...this.data.schedule };
  }

  updateSchedule(patch: Partial<ScheduleConfig>): ScheduleConfig {
    this.data.schedule = { ...this.data.schedule, ...patch };
    this.persist();
    return this.getSchedule();
  }

  getProjects(): VideoProject[] {
    return [...this.data.projects].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getProject(id: string): VideoProject | undefined {
    return this.data.projects.find((p) => p.id === id);
  }

  upsertProject(project: VideoProject): VideoProject {
    const idx = this.data.projects.findIndex((p) => p.id === project.id);
    const updated = { ...project, updatedAt: new Date().toISOString() };
    if (idx >= 0) {
      this.data.projects[idx] = updated;
    } else {
      this.data.projects.unshift(updated);
    }
    this.persist();
    return updated;
  }

  deleteProject(id: string): void {
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    this.persist();
  }

  getUsedTopics(): string[] {
    return [...this.data.usedTopics];
  }

  markTopicUsed(topic: string): void {
    const normalized = topic.trim().toLowerCase();
    if (!this.data.usedTopics.includes(normalized)) {
      this.data.usedTopics.push(normalized);
      this.persist();
    }
  }

  getCachedTopics(): TopicCandidate[] {
    return [...this.data.cachedTopics];
  }

  setCachedTopics(topics: TopicCandidate[]): void {
    this.data.cachedTopics = topics;
    this.persist();
  }

  getAccounts(): PlatformAccountStatus[] {
    return [this.data.accounts.douyin, this.data.accounts.bilibili];
  }

  getAccount(platform: PlatformId): PlatformAccountStatus {
    return { ...this.data.accounts[platform] };
  }

  updateAccount(platform: PlatformId, patch: Partial<PlatformAccountStatus>): PlatformAccountStatus {
    this.data.accounts[platform] = {
      ...this.data.accounts[platform],
      ...patch,
      lastCheckedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getAccount(platform);
  }
}

export const store = new LocalStore();
