import type { SceneItem, VideoStoryboard } from '../../shared/types';

// 24fps 电影帧率 + 短视频紧凑快切节奏
export const FPS = 24;
export const INTRO_FRAMES = Math.round(2.0 * FPS); // 48 frames (2.0s 黄金紧凑开场，绝不拖泥带水)
export const OUTRO_FRAMES = Math.round(2.0 * FPS); // 48 frames (2.0s 干脆落版)
export const TRANSITION_FRAMES = 8;                // 8 帧（0.33s）电影级丝滑叠化快切

export interface SceneTimeline {
  scene: SceneItem;
  index: number;
  startFrame: number;
  durationFrames: number;
}

export function computeTimeline(storyboard: VideoStoryboard): {
  introFrames: number;
  outroFrames: number;
  scenes: SceneTimeline[];
  totalFrames: number;
  totalDurationSeconds: number;
} {
  let cursor = INTRO_FRAMES - 6;
  const scenes: SceneTimeline[] = storyboard.scenes.map((scene, index) => {
    const sec = Math.max(2.6, scene.durationInSeconds || 4.0);
    const durationFrames = Math.round(sec * FPS) + (index > 0 ? TRANSITION_FRAMES : 0);
    const startFrame = index === 0 ? cursor : cursor - TRANSITION_FRAMES;
    const item: SceneTimeline = {
      scene,
      index,
      startFrame: Math.max(0, startFrame),
      durationFrames,
    };
    cursor = item.startFrame + durationFrames;
    return item;
  });

  const totalFrames = Math.max(FPS * 6, cursor + OUTRO_FRAMES - 4);
  return {
    introFrames: INTRO_FRAMES,
    outroFrames: OUTRO_FRAMES,
    scenes,
    totalFrames,
    totalDurationSeconds: Number((totalFrames / FPS).toFixed(2)),
  };
}

export function getActiveSubtitle(scene: SceneItem, localFrame: number): string {
  const timings = scene.wordTimings;
  if (!timings || timings.length === 0) {
    return scene.subtitleText || scene.narration;
  }
  const currentMs = (localFrame / FPS) * 1000;
  const matched = timings.find((w) => currentMs >= w.startMs && currentMs <= w.endMs);
  if (matched) return matched.text;
  if (currentMs < timings[0].startMs) return timings[0].text;
  return timings[timings.length - 1].text;
}
