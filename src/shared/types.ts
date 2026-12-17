export type PillarId = 'west-insight' | 'huaxia-history' | 'china-tech';
export type TemplateId = PillarId;
export type VisualStyle = 'cinema-documentary' | 'satire-comic';
export type ProductionMode = 'hybrid-editorial' | 'pure-html-motion';
export type VideoFps = 30 | 60;
export type AspectRatio = '9:16' | '16:9';
export type PlatformId = 'douyin' | 'bilibili';

export type EditorialVisualKind =
  | 'real-footage'
  | 'editorial-hook'
  | 'editorial-map'
  | 'editorial-chart'
  | 'editorial-timeline'
  | 'editorial-versus'
  | 'editorial-blueprint';

export interface EditorialSceneSpec {
  kind: EditorialVisualKind;
  kicker: string;
  headline: string;
  subline?: string;
  sourceNote?: string;
  bars?: Array<{ label: string; value: number; display: string; highlight?: boolean }>;
  milestones?: Array<{ year: string; title: string; detail: string }>;
  versus?: {
    leftTitle: string;
    rightTitle: string;
    rows: Array<{ metric: string; left: string; right: string }>;
  };
  mapRoute?: {
    regionLabel: string;
    nodes: Array<{ name: string; x: number; y: number; tag?: string }>;
  };
  specs?: Array<{ label: string; value: string; percent: number }>;
}

export type ProjectStatus =
  | 'PENDING'
  | 'WRITING_SCRIPT'
  | 'GENERATING_AUDIO'
  | 'GENERATING_VISUALS'
  | 'RENDERING_VIDEO'
  | 'READY'
  | 'PUBLISHING'
  | 'PUBLISHED'
  | 'DRAFT_SAVED'
  | 'NEEDS_HUMAN'
  | 'FAILED';

export type CameraMotion =
  | 'dolly-in'
  | 'dolly-out'
  | 'pan-left'
  | 'pan-right'
  | 'crane-up'
  | 'dramatic-zoom';

export type TwistEffectType =
  | 'smooth-cut'
  | 'glitch-rip'
  | 'split-slam'
  | 'ink-bleed'
  | 'golden-portal'
  | 'hologram-scan'
  | 'hyper-warp'
  | 'shatter-reveal';

export type SceneMoodShift =
  | 'warm-illusion'
  | 'cold-reality'
  | 'epic-gold'
  | 'cyber-surge'
  | 'climax-burn';

export interface CompareDataSpec {
  beforeValue: string;
  beforeLabel: string;
  afterValue: string;
  afterLabel: string;
  trend: 'up' | 'down';
}

export interface WordTiming {
  text: string;
  startMs: number;
  endMs: number;
}

export interface SceneItem {
  id: string;
  chapterTitle: string;       // 章节微标（仅在幕首展示，不重复刷屏）
  narration: string;          // 单镜精炼口播（14~28字，3.2~4.8秒快节奏）
  subtitleText: string;       // 电影字幕
  dataHighlight?: {           // 极简角落数据锚点
    value: string;
    label: string;
  };
  videoKeywords: string[];    // 1 对 1 语义绑定的动态实拍视频检索词（如 ["rocket", "space", "china"]）
  imagePrompt: string;        // AI 视觉媒介提示词（当启用 AI 画面或手动替换时使用）
  cameraMotion: CameraMotion;
  twistEffect?: TwistEffectType; // 电影级视觉转折特效
  twistLabel?: string;           // 转折角标，如「真相反转」「时空穿越」「算力破壁」
  impactHeadline?: string;       // 3~6 字电影冲击大字（转折首 18 帧震撼砸落）
  beatDropSilence?: boolean;     // 转折前 0.25s 抽离 BGM 制造真空静默再重音砸落
  moodShift?: SceneMoodShift;    // 单镜独立色彩情绪（驱动片中冷暖剧烈反转）
  compareData?: CompareDataSpec; // 动态对比数据（驱动数字狂飙 + 飙升/暴跌发光折线）
  editorialSpec?: EditorialSceneSpec; // 百万粉大 V 全屏超清 HTML 视觉奇观配置
  mediaType?: 'video' | 'image' | 'html';
  videoPath?: string;         // 真实动态 HD MP4 本地路径
  videoUrl?: string;          // 供 Remotion <OffthreadVideo> 播放的本地流 URL
  videoStartSec?: number;     // 裁剪起点秒数，精准取镜头最精彩片段
  clipDurationSec?: number;   // 解析出的真实 MP4 时长（防止短片定格！）
  videoFlipX?: boolean;       // 极端兜底镜像防重标记
  imagePath?: string;         // 备用/自定义静态原画路径
  imageUrl?: string;
  audioPath?: string;
  audioUrl?: string;
  durationInSeconds: number;
  wordTimings?: WordTiming[];
}

export interface StoryboardQualityReport {
  topicRelevanceScore: number; // 0~100 主题紧扣度评分
  clicheCount: number;         // 检出的套话/空洞口号数
  progressionScore: number;    // 0~100 循序渐进结构评分
  engine: 'cloud-llm' | 'ollama' | 'builtin-fact';
  usedSourceArticle: boolean;
  warnings: string[];
}

export interface VideoStoryboard {
  id: string;
  templateId: PillarId;
  visualStyle: VisualStyle;
  productionMode?: ProductionMode; // 实拍×HTML奇观混剪 vs 100%纯HTML超清视觉大片
  targetFps?: VideoFps;            // 30fps（抖音/B站黄金标准）或 60fps（极致丝滑高刷）
  title: string;
  englishTitle: string;
  hookText: string;
  summary: string;
  tags: string[];
  coverTitle: string;
  coverSubtitle: string;
  coverBadge: string;
  outroTitle?: string;             // 主题专属片尾收束标题（替代通用套话落版）
  outroCta?: string;               // 主题专属评论区互动提问
  qualityReport?: StoryboardQualityReport;
  voiceId: string;
  bgmMood: PillarId;
  bgmPath?: string;
  bgmUrl?: string;
  sfxBoomPath?: string;
  sfxBoomUrl?: string;
  sfxWhooshPath?: string;
  sfxWhooshUrl?: string;
  sfxRiserPath?: string;
  sfxRiserUrl?: string;
  sfxImpactPath?: string;
  sfxImpactUrl?: string;
  sfxGlitchPath?: string;
  sfxGlitchUrl?: string;
  sfxDrumPath?: string;
  sfxDrumUrl?: string;
  batchNumber?: number;       // 同一选题的第几批次（驱动跨批次文案/调色/配乐差异化）
  scenes: SceneItem[];
}

export interface RenderedOutputs {
  verticalVideoPath?: string;    // 9:16 抖音影院竖屏 MP4
  horizontalVideoPath?: string;  // 16:9 B站 2.39:1 宽银幕电影 MP4
  verticalCoverPath?: string;    // 9:16 电影海报封面 PNG
  horizontalCoverPath?: string;  // 16:9 电影海报封面 PNG
  comicStripPath?: string;       // 保留可选字段（默认不再生成独立漫画）
  durationInSeconds?: number;
}

export interface PublishRecord {
  id: string;
  projectId: string;
  platform: PlatformId;
  mode: 'draft' | 'publish';
  status: 'PENDING' | 'UPLOADING' | 'NEEDS_HUMAN' | 'SUCCESS' | 'FAILED';
  message: string;
  createdAt: string;
  updatedAt: string;
}

export interface VideoProject {
  id: string;
  topic: string;
  source?: string;
  templateId: PillarId;
  visualStyle: VisualStyle;
  status: ProjectStatus;
  progress: number;
  statusMessage: string;
  storyboard: VideoStoryboard;
  outputs: RenderedOutputs;
  publishRecords: PublishRecord[];
  createdAt: string;
  updatedAt: string;
  error?: string;
}

export interface TopicCandidate {
  id: string;
  title: string;
  summary: string;
  source: string;
  category: PillarId;
  recommendedStyle: VisualStyle;
  score: number;
  url?: string;
  fetchedAt: string;
  used?: boolean;
  isLive?: boolean;
}

export interface ScheduleConfig {
  enabled: boolean;
  dailyGenerateCron: string;
  dailyCount: number;
  templates: PillarId[];
  autoPublishEnabled: boolean;
  publishCron: string;
  publishMode: 'draft' | 'publish';
  targetPlatforms: PlatformId[];
  dailyPublishCap: number;
  lastRunAt?: string;
}

export interface AppSettings {
  outputDir: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  llmApiBaseUrl?: string;         // 可选：OpenAI 兼容大模型接口（如 DeepSeek / 通义千问 / 豆包 / OpenAI）
  llmApiKey?: string;             // 可选：云端大模型 API Key（留空则自动走 Ollama 或零 API 事实引擎）
  llmApiModel?: string;           // 可选：云端大模型名称（如 deepseek-chat / qwen-plus / gpt-4o-mini）
  defaultVoiceId: string;
  historyVoiceId: string;
  techVoiceId: string;
  renderConcurrency: number;
  browserExecutablePath: string;
  enableFluxAI: boolean;
  renderBothRatios: boolean;
  productionMode: ProductionMode; // 全局默认制片模式（可在工坊一键切换）
  targetFps: VideoFps;            // 全局默认帧率：30fps / 60fps
  generateComicStrip: boolean;   // 默认 false：专注视频本身，不再额外产出独立漫画图
  updateFeedUrl: string;         // 应用内更新服务器地址（支持 HTTP/HTTPS/OSS/局域网）
  autoCheckUpdates: boolean;     // 启动时自动检查更新
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  progressPercent?: number;
  bytesPerSecond?: number;
  message: string;
  isPackaged: boolean;
  feedUrl: string;
}

export interface PlatformAccountStatus {
  platform: PlatformId;
  name: string;
  loggedIn: boolean;
  lastCheckedAt?: string;
  profileDir: string;
}

export interface EnvironmentHealth {
  nodeVersion: string;
  cpuCount: number;
  outputDirExists: boolean;
  outputDir: string;
  ollamaOnline: boolean;
  ollamaModels: string[];
  cloudLlmConfigured?: boolean;
  browserFound: boolean;
  browserPath: string;
  edgeTtsReady: boolean;
  fluxAiReady: boolean;
}

export interface VoiceOption {
  id: string;
  gradioLabel: string;
  name: string;
  gender: 'male' | 'female';
  style: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'zh-CN-YunjianNeural',
    gradioLabel: 'zh-CN-YunjianNeural - zh-CN (Male)',
    name: '云健 · 史诗纪录片男声',
    gender: 'male',
    style: '厚重磁性 · 辉煌华夏历史 / 大国重器首选',
  },
  {
    id: 'zh-CN-YunyangNeural',
    gradioLabel: 'zh-CN-YunyangNeural - zh-CN (Male)',
    name: '云扬 · 央视新闻播音男声',
    gender: 'male',
    style: '权威沉稳 · 中国当代科技 / 国际深度观察',
  },
  {
    id: 'zh-CN-YunxiNeural',
    gradioLabel: 'zh-CN-YunxiNeural - zh-CN (Male)',
    name: '云希 · 犀利评说男声',
    gender: 'male',
    style: '节奏凌厉 · 欧美日韩深观察 / 爆款短视频解说',
  },
  {
    id: 'zh-CN-XiaoxiaoNeural',
    gradioLabel: 'zh-CN-XiaoxiaoNeural - zh-CN (Female)',
    name: '晓晓 · 人文知性女声',
    gender: 'female',
    style: '温暖大气 · 历史人文 / 人物传记',
  },
];

export interface PillarMeta {
  id: PillarId;
  name: string;
  shortName: string;
  englishTag: string;
  tagline: string;
  description: string;
  bestFor: string[];
  defaultVoice: string;
  defaultStyle: VisualStyle;
  accent: string;
  secondaryAccent: string;
  badgeText: string;
}

export const PILLAR_REGISTRY: PillarMeta[] = [
  {
    id: 'west-insight',
    name: '欧美日韩深观察',
    shortName: '海外深观察',
    englishTag: 'GLOBAL REALITY CHECK',
    tagline: '8 镜头快切动态实拍 + 冷峻悬疑电影原声 + 事实数据锐评',
    description:
      '以真实欧美日韩城市、工业与基建流动影像配合紧凑快剪和犀利旁白，立足事实数据剖析产业空心化与治理困局，正能量清醒视角。',
    bestFor: ['欧美基建/制造困境', '日韩财阀与通胀', '全球产业对比', '深度纪实锐评'],
    defaultVoice: 'zh-CN-YunxiNeural',
    defaultStyle: 'cinema-documentary',
    accent: '#ef4444',
    secondaryAccent: '#f59e0b',
    badgeText: '国际深观察',
  },
  {
    id: 'huaxia-history',
    name: '辉煌华夏历史',
    shortName: '华夏史诗',
    englishTag: 'CHRONICLES OF HUAXIA',
    tagline: '真动态航拍流 + 鎏金胶片 LUT + 史诗管弦电影原声',
    description:
      '融合真实动态航拍、古建光影与宏大管弦配乐，采用 24fps 2.39:1 宽银幕与厚重纪录片男声，每 3~4 秒精准转场，呈现流畅连贯的华夏史诗短片。',
    bestFor: ['汉唐盛世', '大明航海', '古代黑科技', '中华风骨人物'],
    defaultVoice: 'zh-CN-YunjianNeural',
    defaultStyle: 'cinema-documentary',
    accent: '#d97706',
    secondaryAccent: '#dc2626',
    badgeText: '华夏史诗',
  },
  {
    id: 'china-tech',
    name: '中国当代科技',
    shortName: '大国重器',
    englishTag: 'CHINA INNOVATION FRONTIER',
    tagline: 'NASA/实拍动态火箭高铁流 + 燃向电影原声 + 精密工业调色',
    description:
      '直接调度真实动态火箭发射、在轨地球、疾驰高铁、现代超级城市与芯片科技实拍视频流，配合强节奏剪辑与燃向配乐，打造真正的大国重器短视频。',
    bestFor: ['航天空间站', '高铁超级工程', '芯片与开源AI', '新能源与机器人'],
    defaultVoice: 'zh-CN-YunyangNeural',
    defaultStyle: 'cinema-documentary',
    accent: '#0ea5e9',
    secondaryAccent: '#f59e0b',
    badgeText: '大国重器',
  },
];

export const TEMPLATE_REGISTRY = PILLAR_REGISTRY;

export interface PipelineProgressEvent {
  projectId: string;
  status: ProjectStatus;
  progress: number;
  message: string;
}

export interface PublishEvent {
  projectId: string;
  platform: PlatformId;
  status: PublishRecord['status'];
  message: string;
}
