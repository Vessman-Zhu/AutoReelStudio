import type { SceneItem, TwistEffectType, VideoFps, VideoStoryboard, WordTiming } from '../../shared/types';
import {
  buildCinemaSubtitles,
  normalizeSubtitleDisplayText,
  stripMediaEditorialNotes,
} from '../../shared/speechSubtitle';

// 默认 30fps（抖音/B站百万粉大 V 流畅黄金标准），并支持 60fps 极致丝滑高刷动态适配
export const DEFAULT_FPS: VideoFps = 30;
export const FPS = DEFAULT_FPS;

export function resolveStoryboardFps(storyboard?: VideoStoryboard): VideoFps {
  return storyboard?.targetFps === 60 ? 60 : 30;
}

export function getTransitionFrames(fps: number): number {
  return Math.round(0.22 * fps); // 0.22s 克制背景叠化，文字层严格硬切零重叠
}

export function getTwistIntroFrames(fps: number): number {
  return Math.round(0.62 * fps); // ~19 frames @30fps, ~37 frames @60fps
}

// 兼容旧引用常量
export const TRANSITION_FRAMES = getTransitionFrames(DEFAULT_FPS);
export const TWIST_INTRO_FRAMES = getTwistIntroFrames(DEFAULT_FPS);

export interface SceneTimeline {
  scene: SceneItem;
  index: number;
  startFrame: number;        // 背景画面的起帧（可含 0.22s 柔和叠化）
  durationFrames: number;    // 背景画面的总帧数
  hardStartFrame: number;    // HUD/角标/字幕/人声的严格非重叠硬切起帧（彻底根治 01:20/01:28 双图层重影！）
  hardDurationFrames: number;// HUD/角标/字幕的严格非重叠帧数
  silenceFrames: number;     // 镜头开头的骤停留白帧数（silenceBeforeSec）
}

export function isMajorTwist(effect?: TwistEffectType): boolean {
  return Boolean(effect && effect !== 'smooth-cut');
}

export function computeTimeline(storyboard: VideoStoryboard): {
  fps: VideoFps;
  introFrames: number;
  outroFrames: number;
  transitionFrames: number;
  firstShotStart: number;
  scenes: SceneTimeline[];
  totalFrames: number;
  totalDurationSeconds: number;
} {
  const fps = resolveStoryboardFps(storyboard);
  const introFrames = Math.round(1.5 * fps);
  // 第 1 镜零黑屏直接进画面与开声，前 2 秒拉满钩子留存
  const firstShotStart = 0;
  const outroFrames = Math.round(1.4 * fps);
  const transitionFrames = getTransitionFrames(fps);

  let cursor = firstShotStart;
  const scenes: SceneTimeline[] = storyboard.scenes.map((scene, index) => {
    const silenceSec = Math.max(0, Math.min(1.2, scene.silenceBeforeSec ?? 0));
    const silenceFrames = Math.round(silenceSec * fps);
    const speechSec = Math.max(2.4, scene.durationInSeconds || 3.8);
    const hardDurationFrames = Math.round(speechSec * fps) + silenceFrames;
    const hardStartFrame = cursor;
    // 仅背景画面层向前微延 transitionFrames 做柔和转场，HUD/文字层严格只存在于 [hardStartFrame, hardStartFrame + hardDurationFrames)
    const startFrame = index === 0 ? hardStartFrame : Math.max(0, hardStartFrame - transitionFrames);
    const durationFrames = hardDurationFrames + (index > 0 ? transitionFrames : 0);
    const item: SceneTimeline = {
      scene,
      index,
      startFrame,
      durationFrames,
      hardStartFrame,
      hardDurationFrames,
      silenceFrames,
    };
    cursor = hardStartFrame + hardDurationFrames;
    return item;
  });

  const totalFrames = Math.max(fps * 6, cursor + outroFrames);
  return {
    fps,
    introFrames,
    outroFrames,
    transitionFrames,
    firstShotStart,
    scenes,
    totalFrames,
    totalDurationSeconds: Number((totalFrames / fps).toFixed(2)),
  };
}

function hasLegacyBrokenNumberSplit(timings: WordTiming[], sourceText: string): boolean {
  if (!sourceText || timings.length < 2) return false;
  // 旧版字幕曾按 "." / "," / ":" 切分，导致 "54.9%" 被拆成 "54" 和 "9%"
  if (!/\d[.,:]\d/.test(sourceText)) return false;
  for (let i = 0; i < timings.length - 1; i++) {
    const a = timings[i].text.trim();
    const b = timings[i + 1].text.trim();
    if (/\d$/.test(a) && /^\d/.test(b)) {
      return true;
    }
  }
  return false;
}

function hasMediaEditorialNoteLeak(timings: WordTiming[]): boolean {
  return timings.some((w) => stripMediaEditorialNotes(w.text) !== w.text.trim());
}

export function resolveSceneSubtitleTimings(scene: SceneItem): WordTiming[] {
  const sourceText = normalizeSubtitleDisplayText(scene.subtitleText || scene.narration || '');
  const existing = scene.wordTimings;
  if (
    existing &&
    existing.length > 0 &&
    !hasLegacyBrokenNumberSplit(existing, sourceText) &&
    !hasMediaEditorialNoteLeak(existing)
  ) {
    return existing;
  }
  if (!sourceText) return [];
  return buildCinemaSubtitles(sourceText, Math.max(2.6, scene.durationInSeconds || 4.0));
}

export function getActiveSubtitleCue(
  scene: SceneItem,
  localFrame: number,
  fps: number = DEFAULT_FPS
): { text: string; cueIndex: number; cueStartMs: number; cueEndMs: number } {
  const timings = resolveSceneSubtitleTimings(scene);
  if (timings.length === 0) {
    return {
      text: normalizeSubtitleDisplayText(scene.subtitleText || scene.narration || ''),
      cueIndex: 0,
      cueStartMs: 0,
      cueEndMs: Math.round((scene.durationInSeconds || 4.0) * 1000),
    };
  }
  const currentMs = (localFrame / fps) * 1000;
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    const isLast = i === timings.length - 1;
    if (currentMs >= w.startMs && (isLast || currentMs < w.endMs)) {
      return { text: w.text, cueIndex: i, cueStartMs: w.startMs, cueEndMs: w.endMs };
    }
  }
  if (currentMs < timings[0].startMs) {
    return {
      text: timings[0].text,
      cueIndex: 0,
      cueStartMs: timings[0].startMs,
      cueEndMs: timings[0].endMs,
    };
  }
  const last = timings[timings.length - 1];
  return {
    text: last.text,
    cueIndex: timings.length - 1,
    cueStartMs: last.startMs,
    cueEndMs: last.endMs,
  };
}

export function getActiveSubtitle(scene: SceneItem, localFrame: number, fps: number = DEFAULT_FPS): string {
  return getActiveSubtitleCue(scene, localFrame, fps).text;
}
