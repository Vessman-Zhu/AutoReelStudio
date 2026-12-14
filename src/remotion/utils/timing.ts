import type { SceneItem, TwistEffectType, VideoStoryboard } from '../../shared/types';

// 24fps 电影帧率 + 0.67 秒极速黄金钩子（杜绝前 2 秒静默标题掉粉！）
export const FPS = 24;
export const INTRO_FRAMES = Math.round(1.9 * FPS); // 46 frames 标题叠层
export const FIRST_SHOT_START = 16;                // 第 16 帧（0.67s）人声立即切入，拉满 3 秒完播率！
export const OUTRO_FRAMES = Math.round(1.8 * FPS); // 43 frames 干脆落版
export const TRANSITION_FRAMES = 8;                // 8 帧（0.33s）电影级丝滑叠化快切
export const TWIST_INTRO_FRAMES = 16;              // 16 帧（0.67s）惊艳转折冲击期
export const BEAT_DROP_SILENCE_FRAMES = 6;         // 6 帧（0.25s）大反转前 BGM 真空静默
export const RISER_LEAD_FRAMES = 28;               // 28 帧（1.17s）转折前蓄力爬升音

export interface SceneTimeline {
  scene: SceneItem;
  index: number;
  startFrame: number;
  durationFrames: number;
}

export interface TwistAudioCue {
  sceneIndex: number;
  impactFrame: number;
  riserStartFrame: number;
  silenceStartFrame?: number;
  silenceEndFrame?: number;
  twistEffect: TwistEffectType;
  beatDropSilence: boolean;
}

export function isMajorTwist(effect?: TwistEffectType): boolean {
  return Boolean(effect && effect !== 'smooth-cut');
}

export function computeTimeline(storyboard: VideoStoryboard): {
  introFrames: number;
  outroFrames: number;
  scenes: SceneTimeline[];
  twistCues: TwistAudioCue[];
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

  const twistCues: TwistAudioCue[] = [];
  for (const s of scenes) {
    if (s.index === 0) continue;
    const effect = s.scene.twistEffect ?? 'smooth-cut';
    if (!isMajorTwist(effect)) continue;
    const impactFrame = s.startFrame;
    const riserStartFrame = Math.max(4, impactFrame - RISER_LEAD_FRAMES);
    const beatDropSilence = Boolean(s.scene.beatDropSilence);
    twistCues.push({
      sceneIndex: s.index,
      impactFrame,
      riserStartFrame,
      silenceStartFrame: beatDropSilence ? Math.max(0, impactFrame - BEAT_DROP_SILENCE_FRAMES) : undefined,
      silenceEndFrame: beatDropSilence ? impactFrame : undefined,
      twistEffect: effect,
      beatDropSilence,
    });
  }

  const totalFrames = Math.max(FPS * 6, cursor + OUTRO_FRAMES - 4);
  return {
    introFrames: INTRO_FRAMES,
    outroFrames: OUTRO_FRAMES,
    scenes,
    twistCues,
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
