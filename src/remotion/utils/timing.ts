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
  return Math.round(0.32 * fps); // ~10 frames @30fps, ~19 frames @60fps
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
  startFrame: number;
  durationFrames: number;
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
  const introFrames = Math.round(1.8 * fps);
  const firstShotStart = Math.round(0.55 * fps); // 0.55s 极速开声，拉满前 3 秒留存
  const outroFrames = Math.round(1.7 * fps);
  const transitionFrames = getTransitionFrames(fps);

  let cursor = firstShotStart;
  const scenes: SceneTimeline[] = storyboard.scenes.map((scene, index) => {
    const sec = Math.max(2.6, scene.durationInSeconds || 4.0);
    const durationFrames = Math.round(sec * fps) + (index > 0 ? transitionFrames : 0);
    const startFrame = index === 0 ? cursor : cursor - transitionFrames;
    const item: SceneTimeline = {
      scene,
      index,
      startFrame: Math.max(0, startFrame),
      durationFrames,
    };
    cursor = item.startFrame + durationFrames;
    return item;
  });

  const totalFrames = Math.max(fps * 6, cursor + outroFrames - Math.round(0.15 * fps));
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
