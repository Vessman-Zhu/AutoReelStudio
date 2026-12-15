import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  PillarId,
  PipelineProgressEvent,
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

export function cancelProjectProduction(projectId?: string): { cancelled: number } {
  let cancelled = 0;
  if (projectId) {
    const ctrl = activeControllers.get(projectId);
    if (ctrl) {
      ctrl.abort();
      cancelled++;
    }
  } else {
    for (const ctrl of activeControllers.values()) {
      ctrl.abort();
      cancelled++;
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
  templateId: PillarId;
  visualStyle?: VisualStyle;
  voiceId?: string;
}): Promise<VideoProject> {
  const { storyboard, engine } = await generateStoryboard({
    topic: params.topic,
    summary: params.summary,
    templateId: params.templateId,
    visualStyle: params.visualStyle,
    voiceId: params.voiceId,
  });

  const now = new Date().toISOString();
  const project: VideoProject = {
    id: `cinema_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    topic: params.topic,
    source: params.source ?? '手动创建',
    templateId: storyboard.templateId,
    visualStyle: storyboard.visualStyle,
    status: 'PENDING',
    progress: 10,
    statusMessage:
      engine === 'ollama'
        ? `已由本地 Ollama 拆解 ${storyboard.scenes.length} 镜头快切分镜脚本`
        : `已生成 ${storyboard.scenes.length} 镜头快节奏动态实拍脚本`,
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
    // 2. 逐镜 1 对 1 语义匹配真实动态 HD MP4 实拍流 + 情绪精准电影原声与丝滑转场音效
    update('GENERATING_VISUALS', 34, '正在为每个镜头匹配专属高清动态 MP4 实拍流与电影原声...');
    const [visualRes, audioPack] = await Promise.all([
      generateSceneVisuals({
        scenes: ttsResult.scenes,
        pillar: project.storyboard.templateId,
        visualStyle: project.storyboard.visualStyle,
        outDir: visualDir,
        topic: project.topic,
        projectId: project.id,
        batchNumber: project.storyboard.batchNumber ?? 1,
        onProgress: (done, total, detail) => {
          const pct = 34 + Math.round((done / total) * 18);
          update('GENERATING_VISUALS', pct, detail);
        },
      }),
      ensureCinemaAudioPack(project.storyboard.bgmMood || project.templateId, bgmDir),
    ]);

    checkCancelled();
    const readyStoryboard: VideoStoryboard = {
      ...project.storyboard,
      bgmPath: audioPack.bgmPath,
      sfxBoomPath: audioPack.sfxBoomPath,
      sfxWhooshPath: audioPack.sfxWhooshPath,
      sfxRiserPath: audioPack.sfxRiserPath,
      sfxImpactPath: audioPack.sfxImpactPath,
      sfxGlitchPath: audioPack.sfxGlitchPath,
      sfxDrumPath: audioPack.sfxDrumPath,
      scenes: visualRes.scenes,
    };

    update('RENDERING_VIDEO', 54, '正在启动 Remotion 合成 24fps 真动态院线级短视频...', {
      storyboard: readyStoryboard,
    });

    // 3. Remotion 24fps 真动态合成渲染（支持随时通过「停止制作」中止）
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

    const summaryTag = [
      ttsResult.usedNeuralTts ? '微软神经网络播音' : '本地人声',
      `真动态视频镜头×${visualRes.videoShotCount}`,
      '丝滑电影原声与转折音效',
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
  templateId: PillarId;
  visualStyle?: VisualStyle;
  voiceId?: string;
}): Promise<VideoProject> {
  const draft = await createDraftProject(params);
  return runProjectRenderPipeline(draft.id);
}
