import fs from 'fs';
import path from 'path';
import os from 'os';
import type {
  AppSettings,
  PillarId,
  PlatformAccountStatus,
  PlatformId,
  ScheduleConfig,
  TopicCandidate,
  VideoProject,
} from '../../shared/types';

export interface MediaUsageRecord {
  mediaId: string;
  pillar: PillarId;
  topic: string;
  projectId: string;
  usedAt: string;
}

interface DatabaseSchema {
  projects: VideoProject[];
  usedTopics: string[];
  usedMediaHistory: MediaUsageRecord[];       // 全局跨视频、跨批次已用视频素材台账
  pillarBgmCursor: Record<PillarId, number>;  // 赛道多首电影原声轮换指针
  topicBatchCount: Record<string, number>;    // 同一选题已生成批次数（Batch #1, #2, #3...）
  topicRefreshCursor: number;                 // 题库刷新轮换指针（确保每次刷新都能换批）
  lastShownTopicIds: string[];                // 上一批展示过的选题 ID（刷新时主动避重换新）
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
    usedMediaHistory: [],
    pillarBgmCursor: {
      'west-insight': 0,
      'huaxia-history': 0,
      'china-tech': 0,
    },
    topicBatchCount: {},
    topicRefreshCursor: 0,
    lastShownTopicIds: [],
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
      llmApiBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: '',
      llmApiModel: 'deepseek-chat',
      defaultVoiceId: 'zh-CN-YunxiNeural',
      historyVoiceId: 'zh-CN-YunjianNeural',
      techVoiceId: 'zh-CN-YunyangNeural',
      renderConcurrency: Math.min(6, cpuCount),
      browserExecutablePath: detectSystemBrowser(),
      enableFluxAI: false,
      renderBothRatios: true,
      productionMode: 'hybrid-editorial',
      targetFps: 30,
      generateComicStrip: false,
      updateFeedUrl: 'https://github.com/Vessman-Zhu/AutoReelStudio/releases/latest/download',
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
      const inProgressStatuses = new Set([
        'WRITING_SCRIPT',
        'GENERATING_AUDIO',
        'GENERATING_VISUALS',
        'RENDERING_VIDEO',
        'PUBLISHING',
      ]);
      let healedZombie = false;
      const healedProjects = Array.isArray(parsed.projects)
        ? parsed.projects.map((p) => {
            if (inProgressStatuses.has(p.status)) {
              healedZombie = true;
              return {
                ...p,
                status: 'PENDING' as const,
                progress: 0,
                statusMessage: '上次应用退出时制作已中断，可重新渲染或删除',
                updatedAt: new Date().toISOString(),
              };
            }
            return p;
          })
        : [];
      const merged: DatabaseSchema = {
        ...defaults,
        ...parsed,
        projects: healedProjects,
        usedMediaHistory: Array.isArray(parsed.usedMediaHistory) ? parsed.usedMediaHistory : [],
        pillarBgmCursor: { ...defaults.pillarBgmCursor, ...(parsed.pillarBgmCursor ?? {}) },
        topicBatchCount: { ...(parsed.topicBatchCount ?? {}) },
        topicRefreshCursor: typeof parsed.topicRefreshCursor === 'number' ? parsed.topicRefreshCursor : 0,
        lastShownTopicIds: Array.isArray(parsed.lastShownTopicIds) ? parsed.lastShownTopicIds : [],
        schedule: { ...defaults.schedule, ...(parsed.schedule ?? {}) },
        settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
        accounts: {
          douyin: { ...defaults.accounts.douyin, ...(parsed.accounts?.douyin ?? {}) },
          bilibili: { ...defaults.accounts.bilibili, ...(parsed.accounts?.bilibili ?? {}) },
        },
      };
      if (healedZombie) {
        this.saveRaw(merged);
      }
      return merged;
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

  /**
   * 为同一选题递增批次编号（第 1 批、第 2 批、第 3 批...），确保跨批次文案/视角/配乐均不雷同
   */
  nextBatchForTopic(topic: string): number {
    const key = topic.trim().toLowerCase();
    const next = (this.data.topicBatchCount[key] ?? 0) + 1;
    this.data.topicBatchCount[key] = next;
    this.persist();
    return next;
  }

  /**
   * 获取全局已使用的所有视频素材 ID（跨赛道、跨选题、跨批次严格排重）
   */
  getUsedMediaIds(pillar?: PillarId, topic?: string): {
    allUsed: Set<string>;
    pillarUsed: Set<string>;
    topicUsed: Set<string>;
  } {
    const allUsed = new Set<string>();
    const pillarUsed = new Set<string>();
    const topicUsed = new Set<string>();
    const normTopic = topic?.trim().toLowerCase();

    for (const rec of this.data.usedMediaHistory) {
      allUsed.add(rec.mediaId);
      if (pillar && rec.pillar === pillar) pillarUsed.add(rec.mediaId);
      if (normTopic && rec.topic.trim().toLowerCase() === normTopic) topicUsed.add(rec.mediaId);
    }
    // 兼容历史项目里已保存但尚未入账的 videoPath
    for (const proj of this.data.projects) {
      const pTopic = proj.topic.trim().toLowerCase();
      for (const s of proj.storyboard.scenes) {
        if (!s.videoPath) continue;
        const base = path.basename(s.videoPath);
        allUsed.add(base);
        if (pillar && proj.templateId === pillar) pillarUsed.add(base);
        if (normTopic && pTopic === normTopic) topicUsed.add(base);
      }
    }
    return { allUsed, pillarUsed, topicUsed };
  }

  recordMediaUsage(records: MediaUsageRecord[]): void {
    if (records.length === 0) return;
    this.data.usedMediaHistory.push(...records);
    // 保留最近 3000 条使用记录，足够支撑数百条视频严格零重复
    if (this.data.usedMediaHistory.length > 3000) {
      this.data.usedMediaHistory = this.data.usedMediaHistory.slice(-3000);
    }
    this.persist();
  }

  /**
   * 轮换获取当前赛道的下一首电影原声索引（防止连续视频或同选题多批次撞 BGM）
   */
  nextBgmCursor(pillar: PillarId, poolLength: number): number {
    if (poolLength <= 1) return 0;
    const current = this.data.pillarBgmCursor[pillar] ?? 0;
    this.data.pillarBgmCursor[pillar] = (current + 1) % poolLength;
    this.persist();
    return current % poolLength;
  }

  getCachedTopics(): TopicCandidate[] {
    return [...this.data.cachedTopics];
  }

  setCachedTopics(topics: TopicCandidate[]): void {
    this.data.cachedTopics = topics;
    this.persist();
  }

  nextTopicRefreshCursor(): number {
    const next = (this.data.topicRefreshCursor ?? 0) + 1;
    this.data.topicRefreshCursor = next;
    this.persist();
    return next;
  }

  getLastShownTopicIds(): string[] {
    return [...(this.data.lastShownTopicIds ?? [])];
  }

  setLastShownTopicIds(ids: string[]): void {
    this.data.lastShownTopicIds = ids.slice(0, 60);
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
