import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  PillarId,
  PipelineProgressEvent,
  ProductionMode,
  ProjectStatus,
  VideoProject,
  VideoStoryboard,
  VisualStyle,
} from '../../shared/types';
import { store } from '../store/db';
import { generateStoryboard } from './llmService';
import { synthesizeAllScenes } from './ttsService';
import { generateSceneVisuals } from './imageService';
import { ensureCinemaAudioPack } from './bgmService';
import { ProductionCancelledError, renderStoryboardAssets } from './renderService';

export type ProgressListener = (event: PipelineProgressEvent) => void;
const listeners = new Set<ProgressListener>();
const activeControllers = new Map<string, AbortController>();

const ACTIVE_STATUSES = new Set<ProjectStatus>([
  'WRITING_SCRIPT',
  'GENERATING_AUDIO',
  'GENERATING_VISUALS',
  'RENDERING_VIDEO',
  'PUBLISHING',
]);

export function cancelProjectProduction(projectId?: string): { cancelled: number } {
  let cancelled = 0;
  if (projectId) {
    const ctrl = activeControllers.get(projectId);
    if (ctrl) {
      ctrl.abort();
      cancelled++;
    }
    const existing = store.getProject(projectId);
    if (existing && ACTIVE_STATUSES.has(existing.status)) {
      store.upsertProject({
        ...existing,
        status: 'PENDING',
        progress: 0,
        statusMessage: '已手动停止制作',
        error: undefined,
      });
      emitProgress(existing.id, 'PENDING', 0, '已手动停止制作');
      if (!ctrl) cancelled++;
    }
  } else {
    for (const ctrl of activeControllers.values()) {
      ctrl.abort();
      cancelled++;
    }
    for (const p of store.getProjects()) {
      if (ACTIVE_STATUSES.has(p.status)) {
        const hadCtrl = activeControllers.has(p.id);
        store.upsertProject({
          ...p,
          status: 'PENDING',
          progress: 0,
          statusMessage: '已手动停止制作',
          error: undefined,
        });
        emitProgress(p.id, 'PENDING', 0, '已手动停止制作');
        if (!hadCtrl) cancelled++;
      }
    }
  }
  return { cancelled };
}

export function onPipelineProgress(fn: ProgressListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emitProgress(projectId: string, status: ProjectStatus, progress: number, message: string): void {
  for (const fn of listeners) {
    try {
      fn({ projectId, status, progress, message });
    } catch {
      // ignore
    }
  }
}

export async function createDraftProject(params: {
  topic: string;
  summary?: string;
  source?: string;
  sourceUrl?: string;
  templateId: PillarId;
  visualStyle?: VisualStyle;
  productionMode?: ProductionMode;
  voiceId?: string;
}): Promise<VideoProject> {
  const settings = store.getSettings();
  const mode: ProductionMode = params.productionMode ?? settings.productionMode ?? 'hybrid-editorial';
  const { storyboard, engine } = await generateStoryboard({
    topic: params.topic,
    summary: params.summary,
    sourceUrl: params.sourceUrl,
    templateId: params.templateId,
    visualStyle: params.visualStyle,
    productionMode: mode,
    targetFps: settings.targetFps ?? 30,
    voiceId: params.voiceId,
  });

  const now = new Date().toISOString();
  const qr = storyboard.qualityReport;
  const engineLabel =
    engine === 'cloud-llm'
      ? '云端大模型'
      : engine === 'ollama'
      ? '本地 Ollama'
      : '事实驱动递进引擎';
  const qualitySuffix = qr
    ? ` · 主题紧扣 ${qr.topicRelevanceScore}分${qr.usedSourceArticle ? '（已抓取原文事实）' : ''}`
    : '';
  const project: VideoProject = {
    id: `cinema_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    topic: params.topic,
    source: params.source ?? '手动创建',
    templateId: storyboard.templateId,
    visualStyle: storyboard.visualStyle,
    status: 'PENDING',
    progress: 10,
    statusMessage: `已由${engineLabel}生成 ${storyboard.scenes.length} 镜循序渐进脚本${qualitySuffix}`,
    storyboard,
    outputs: {},
    publishRecords: [],
    createdAt: now,
    updatedAt: now,
  };

  store.upsertProject(project);
  store.markTopicUsed(params.topic);
  return project;
}

export async function runProjectRenderPipeline(
  projectId: string,
  overrideStoryboard?: VideoStoryboard
): Promise<VideoProject> {
  let project = store.getProject(projectId);
  if (!project) {
    throw new Error(`找不到任务: ${projectId}`);
  }

  if (overrideStoryboard) {
    project = store.upsertProject({
      ...project,
      storyboard: overrideStoryboard,
      templateId: overrideStoryboard.templateId,
      visualStyle: overrideStoryboard.visualStyle,
    });
  }

  const settings = store.getSettings();
  const projectDir = path.join(settings.outputDir, project.id);
  const audioDir = path.join(projectDir, 'audio');
  const visualDir = path.join(projectDir, 'visuals');
  const bgmDir = path.join(settings.outputDir, '_cinema_scores_v3');
  fs.mkdirSync(projectDir, { recursive: true });

  let lastPersistedPct = -1;
  const update = (
    status: ProjectStatus,
    progress: number,
    statusMessage: string,
    extra?: Partial<VideoProject>
  ) => {
    const shouldPersist =
      extra !== undefined ||
      status !== project!.status ||
      Math.abs(progress - lastPersistedPct) >= 2;
    if (shouldPersist) {
      lastPersistedPct = progress;
      project = store.upsertProject({
        ...project!,
        status,
        progress,
        statusMessage,
        ...(extra ?? {}),
      });
    }
    emitProgress(project!.id, status, progress, statusMessage);
  };

  const controller = new AbortController();
  activeControllers.set(project.id, controller);
  const checkCancelled = () => {
    if (controller.signal.aborted) {
      throw new ProductionCancelledError();
    }
  };

  try {
    checkCancelled();
    // 1. 神经网络快节奏纪录片播音合成（+6% 黄金语速，0.18s 紧凑气口）
    update('GENERATING_AUDIO', 12, '正在合成微软神经网络播音（快节奏短视频语速）...');
    const ttsResult = await synthesizeAllScenes(
      project.storyboard.scenes,
      project.storyboard.voiceId,
      audioDir,
      (done, total) => {
        const pct = 12 + Math.round((done / total) * 20);
        update('GENERATING_AUDIO', pct, `已完成神经网络播音镜头 ${done}/${total}`);
      }
    );

    checkCancelled();
    const productionMode: ProductionMode =
      project.storyboard.productionMode ?? settings.productionMode ?? 'hybrid-editorial';
    const targetFps = project.storyboard.targetFps ?? settings.targetFps ?? 30;

    // 2. 按制片模式匹配超清实拍流 / 全屏 HTML 奇观 + 纯净电影原声配乐（零多余转场音效）
    update(
      'GENERATING_VISUALS',
      34,
      productionMode === 'pure-html-motion'
        ? '正在装配 100% 纯 HTML 1080p 矢量奇观与纯净原声配乐...'
        : '正在为实拍镜头匹配超清无重动态视频，并装配全屏 HTML 视觉奇观...'
    );
    const [visualRes, audioPack] = await Promise.all([
      generateSceneVisuals({
        scenes: ttsResult.scenes,
        pillar: project.storyboard.templateId,
        visualStyle: project.storyboard.visualStyle,
        productionMode,
        outDir: visualDir,
        topic: project.topic,
        projectId: project.id,
        batchNumber: project.storyboard.batchNumber ?? 1,
        forbiddenConfusions: project.storyboard.factAnchorPack?.forbidden_confusions ?? [],
        articleImages: project.storyboard.articleImages ?? [],
        subDomain: undefined,
        onProgress: (done, total, detail) => {
          const pct = 34 + Math.round((done / total) * 18);
          update('GENERATING_VISUALS', pct, detail);
        },
      }),
      ensureCinemaAudioPack(project.storyboard.bgmMood || project.templateId, bgmDir),
    ]);

    checkCancelled();
    const scenesWithSfx = visualRes.scenes.map((sc) => ({
      ...sc,
      sfxPath: sc.sfxKind ? audioPack.sfxByKind[sc.sfxKind] : undefined,
    }));

    const readyStoryboard: VideoStoryboard = {
      ...project.storyboard,
      productionMode,
      targetFps,
      bgmPath: audioPack.bgmPath,
      sfxBoomPath: undefined,
      sfxWhooshPath: undefined,
      sfxRiserPath: undefined,
      sfxImpactPath: undefined,
      sfxGlitchPath: undefined,
      sfxDrumPath: undefined,
      scenes: scenesWithSfx,
    };

    update('RENDERING_VIDEO', 54, `正在启动母带级超清渲染（${targetFps}fps · PNG无损帧 · CRF15）...`, {
      storyboard: readyStoryboard,
    });

    // 3. Remotion 母带级超清合成渲染（支持随时通过「停止制作」中止）
    const outputs = await renderStoryboardAssets({
      storyboard: readyStoryboard,
      outputDir: projectDir,
      renderBothRatios: settings.renderBothRatios,
      abortSignal: controller.signal,
      onProgress: (renderPct, stage) => {
        const mapped = 54 + Math.round((renderPct / 100) * 44);
        update('RENDERING_VIDEO', mapped, stage);
      },
    });

    const modeTag =
      productionMode === 'pure-html-motion'
        ? `100%纯HTML奇观×${visualRes.htmlShotCount}`
        : `超清实拍×${visualRes.videoShotCount} + 全屏HTML奇观×${visualRes.htmlShotCount}`;
    const summaryTag = [
      ttsResult.usedNeuralTts ? '微软神经网络播音' : '本地人声',
      modeTag,
      `${targetFps}fps母带超清 · 纯净原声`,
    ].join(' · ');

    update('READY', 100, `院线级动态短视频已就绪（${summaryTag}）`, {
      storyboard: readyStoryboard,
      outputs,
      error: undefined,
    });

    return project;
  } catch (err) {
    if (err instanceof ProductionCancelledError || controller.signal.aborted) {
      update('PENDING', 0, '已手动停止制作', { error: undefined });
      return project;
    }
    const msg = err instanceof Error ? err.message : String(err);
    update('FAILED', project.progress, `生产失败: ${msg}`, { error: msg });
    throw err;
  } finally {
    activeControllers.delete(project.id);
  }
}

export async function generateAndRenderFromTopic(params: {
  topic: string;
  summary?: string;
  source?: string;
  sourceUrl?: string;
  templateId: PillarId;
  visualStyle?: VisualStyle;
  voiceId?: string;
}): Promise<VideoProject> {
  const draft = await createDraftProject(params);
  return runProjectRenderPipeline(draft.id);
}
