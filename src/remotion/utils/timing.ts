import type { SceneItem, VideoStoryboard } from '../../shared/types';

// 24fps 电影帧率 + 0.75 秒极速黄金钩子（杜绝前 2 秒静默标题掉粉！）
export const FPS = 24;
export const INTRO_FRAMES = Math.round(1.9 * FPS); // 46 frames 标题叠层
export const FIRST_SHOT_START = 16;                // 第 16 帧（0.67s）人声立即切入，拉满 3 秒完播率！
export const OUTRO_FRAMES = Math.round(1.8 * FPS); // 43 frames 干脆落版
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
  let cursor = FIRST_SHOT_START;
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
