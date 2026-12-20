import type {
  AppSettings,
  EnvironmentHealth,
  PillarId,
  PipelineProgressEvent,
  PlatformAccountStatus,
  PlatformId,
  ProductionMode,
  PublishEvent,
  PublishRecord,
  QaCriticReport,
  SceneItem,
  ScheduleConfig,
  TopicCandidate,
  UpdateState,
  VideoProject,
  VideoStoryboard,
  VisualStyle,
} from './types';

export interface AutoReelAPI {
  getEnvironmentHealth: () => Promise<EnvironmentHealth>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;

  getUpdateState: () => Promise<UpdateState>;
  checkForUpdates: (customFeedUrl?: string) => Promise<UpdateState>;
  downloadUpdate: () => Promise<void>;
  quitAndInstallUpdate: () => Promise<void>;
  onUpdateEvent: (cb: (state: UpdateState) => void) => () => void;

  getSchedule: () => Promise<ScheduleConfig>;
  updateSchedule: (patch: Partial<ScheduleConfig>) => Promise<ScheduleConfig>;
  runDailyBatchNow: () => Promise<{ generated: number; errors: string[] }>;

  getTopics: () => Promise<TopicCandidate[]>;
  refreshTopics: () => Promise<TopicCandidate[]>;

  getProjects: () => Promise<VideoProject[]>;
  createDraftProject: (params: {
    topic: string;
    summary?: string;
    source?: string;
    sourceUrl?: string;
    templateId: PillarId;
    visualStyle?: VisualStyle;
    productionMode?: ProductionMode;
    voiceId?: string;
  }) => Promise<VideoProject>;
  renderProject: (projectId: string, storyboard?: VideoStoryboard) => Promise<VideoProject>;
  auditStoryboard: (storyboard: VideoStoryboard) => Promise<QaCriticReport>;
  regenerateSceneVisual: (params: {
    projectId: string;
    scene: SceneItem;
    pillar: PillarId;
    topic: string;
    forbiddenConfusions?: string[];
  }) => Promise<SceneItem>;
  cancelProduction: (projectId?: string) => Promise<{ cancelled: number }>;
  deleteProject: (projectId: string) => Promise<void>;

  getAccounts: () => Promise<PlatformAccountStatus[]>;
  openPlatformLogin: (platform: PlatformId) => Promise<{ loggedIn: boolean; message: string }>;
  publishProject: (params: {
    projectId: string;
    platform: PlatformId;
    mode: 'draft' | 'publish';
  }) => Promise<PublishRecord>;

  openPathInExplorer: (targetPath: string) => Promise<void>;
  pickLocalImage: () => Promise<string | null>;
  toMediaUrl: (absPath: string) => string;

  onPipelineProgress: (cb: (event: PipelineProgressEvent) => void) => () => void;
  onPublishEvent: (cb: (event: PublishEvent) => void) => () => void;
}

declare global {
  interface Window {
    autoReel: AutoReelAPI;
  }
}
