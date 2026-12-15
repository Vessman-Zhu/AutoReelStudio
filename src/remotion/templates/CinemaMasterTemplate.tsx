import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  PillarId,
  SceneItem,
  SceneMoodShift,
  TwistEffectType,
  VideoStoryboard,
  VisualStyle,
} from '../../shared/types';
import {
  FPS,
  TRANSITION_FRAMES,
  TWIST_INTRO_FRAMES,
  computeTimeline,
  isMajorTwist,
} from '../utils/timing';
import { CinemaAtmosphere } from '../components/CinemaAtmosphere';
import { SubtitleOverlay } from '../components/SubtitleOverlay';
import { TwistOverlayFX, computeTwistTransforms } from '../components/TwistTransitionLayer';
import { KineticDataCard } from '../components/KineticDataCard';

const LUT_FILTERS: Record<PillarId, string> = {
  'huaxia-history': 'contrast(1.14) saturate(1.16) sepia(0.14) brightness(0.95)',
  'china-tech': 'contrast(1.18) saturate(1.10) brightness(0.94)',
  'west-insight': 'contrast(1.24) saturate(0.78) brightness(0.90)',
};

/**
 * 情绪反转色彩 LUT（同一部片子里实现「暖金假象 → 冰冷现实 → 燃金高潮」的强烈视觉反差！）
 */
const MOOD_LUTS: Record<SceneMoodShift, string> = {
  'warm-illusion': 'contrast(1.12) saturate(1.22) sepia(0.18) brightness(0.98)',
  'cold-reality': 'contrast(1.30) saturate(0.64) brightness(0.86) hue-rotate(-10deg)',
  'epic-gold': 'contrast(1.18) saturate(1.24) sepia(0.16) brightness(0.96)',
  'cyber-surge': 'contrast(1.24) saturate(1.18) brightness(0.94) hue-rotate(8deg)',
  'climax-burn': 'contrast(1.22) saturate(1.30) brightness(1.02)',
};

const ACCENTS: Record<PillarId, string> = {
  'huaxia-history': '#f59e0b',
  'china-tech': '#38bdf8',
  'west-insight': '#ef4444',
};

const MovingCinemaShot: React.FC<{
  scene: SceneItem;
  prevVideoUrl?: string;
  sceneIndex: number;
  pillar: PillarId;
  visualStyle: VisualStyle;
  durationFrames: number;
  isVertical: boolean;
  batchNumber: number;
}> = ({ scene, prevVideoUrl, sceneIndex, pillar, durationFrames, isVertical, batchNumber }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const twistEffect: TwistEffectType = scene.twistEffect ?? 'smooth-cut';
  const hasTwist = sceneIndex > 0 && isMajorTwist(twistEffect);

  // 转折镜头采用干脆硬切入（2 帧即满不透明度），让撕裂/水墨/激光/光门特效完整展现；普通镜头保持丝滑叠化
  const fadeIn = hasTwist
    ? interpolate(frame, [0, 2], [0.25, 1], { extrapolateRight: 'clamp' })
    : interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(
    frame,
    [Math.max(TRANSITION_FRAMES, durationFrames - TRANSITION_FRAMES), durationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const opacity = Math.min(fadeIn, fadeOut);

  const twist = computeTwistTransforms(hasTwist ? twistEffect : 'smooth-cut', frame, fps, isVertical);

  // 不同批次微调推进方向与极微色温，提升多批次平台原创度
  const zoomIn = (batchNumber + (scene.cameraMotion === 'dolly-out' ? 1 : 0)) % 2 === 0;
  const subtleScale =
    scene.mediaType === 'video'
      ? interpolate(frame, [0, durationFrames], zoomIn ? [1.02, 1.08] : [1.08, 1.02])
      : interpolate(frame, [0, durationFrames], [1.03, 1.15]);

  const flipX = scene.videoFlipX ? -1 : 1;
  const hueShift = ((batchNumber - 1) % 3) * 2 - 2; // -2deg, 0deg, +2deg
  const baseLut = scene.moodShift ? MOOD_LUTS[scene.moodShift] : LUT_FILTERS[pillar] ?? 'contrast(1.14)';
  const lut = `${baseLut} hue-rotate(${hueShift}deg) ${twist.extraFilter}`.trim();

  const accent =
    scene.moodShift === 'climax-burn'
      ? '#f59e0b'
      : scene.moodShift === 'cold-reality'
      ? '#ef4444'
      : ACCENTS[pillar];
  const isHistory = pillar === 'huaxia-history';
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  const hudSpring = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 20, stiffness: 130 },
  });

  // 防定格计算：基于真实 MP4 mvhd 时长，短于口播时优雅微慢放或无缝循环，绝不在最后一帧僵死！
  const startSec = Math.max(0, scene.videoStartSec ?? 0);
  const startFromFrame = Math.round(startSec * FPS);
  const clipSec = Math.max(3.0, scene.clipDurationSec ?? 10);
  const playableSec = Math.max(2.0, clipSec - startSec - 0.15);
  const shotSec = durationFrames / FPS;
  const playbackRate =
    playableSec < shotSec && playableSec >= shotSec * 0.76
      ? Number(Math.max(0.76, playableSec / shotSec).toFixed(2))
      : 1;
  const effectivePlayableFrames = Math.max(24, Math.floor((playableSec / playbackRate) * FPS));
  const needsLoop = effectivePlayableFrames < durationFrames;

  const finalScale = subtleScale * twist.scaleBoost;
  const tx = twist.translateX + twist.shakeX;
  const ty = twist.translateY + twist.shakeY;

  const videoNode = scene.videoUrl ? (
    <OffthreadVideo
      muted
      src={scene.videoUrl}
      startFrom={startFromFrame}
      playbackRate={playbackRate}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transform: `translate(${tx}px, ${ty}px) scale(${finalScale * flipX}, ${finalScale})`,
        filter: lut,
      }}
    />
  ) : null;

  // split-slam 转折前 16 帧同时展示上一镜头的冷暖对比底层，形成真实双动态实拍对撞！
  const showSplitBackdrop =
    hasTwist && twistEffect === 'split-slam' && Boolean(prevVideoUrl) && frame < TWIST_INTRO_FRAMES;

  return (
    <AbsoluteFill style={{ opacity, backgroundColor: '#040407' }}>
      {showSplitBackdrop && prevVideoUrl && (
        <AbsoluteFill style={{ zIndex: 1 }}>
          <OffthreadVideo
            muted
            src={prevVideoUrl}
            startFrom={0}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'contrast(1.25) saturate(0.45) brightness(0.62)',
            }}
          />
        </AbsoluteFill>
      )}

      <AbsoluteFill style={{ zIndex: 2, clipPath: twist.clipPath }}>
        {videoNode ? (
          needsLoop ? (
            <Loop durationInFrames={effectivePlayableFrames}>{videoNode}</Loop>
          ) : (
            videoNode
          )
        ) : scene.imageUrl ? (
          <Img
            src={scene.imageUrl}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `translate(${tx}px, ${ty}px) scale(${finalScale})`,
              filter: lut,
            }}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              background:
                pillar === 'huaxia-history'
                  ? 'radial-gradient(circle at 50% 35%, #451a03 0%, #1c1008 55%, #070504 100%)'
                  : pillar === 'china-tech'
                  ? 'radial-gradient(circle at 50% 35%, #0c4a6e 0%, #091326 55%, #030712 100%)'
                  : 'radial-gradient(circle at 50% 35%, #3f1318 0%, #141218 55%, #050507 100%)',
            }}
          />
        )}
      </AbsoluteFill>

      {/* 7 大电影级转折视觉特效层 + 冲击大字 */}
      {(hasTwist || (sceneIndex === 0 && Boolean(scene.impactHeadline))) && (
        <TwistOverlayFX
          effect={hasTwist ? twistEffect : 'smooth-cut'}
          pillar={pillar}
          accent={accent}
          frame={frame}
          fps={fps}
          isVertical={isVertical}
          twistLabel={hasTwist ? scene.twistLabel : undefined}
          impactHeadline={hasTwist ? scene.impactHeadline : undefined}
          flashOpacity={twist.flashOpacity}
        />
      )}

      {scene.chapterTitle && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? 112 : 134,
            left: isVertical ? 54 : 74,
            zIndex: 25,
            opacity: hudSpring,
            transform: `translateY(${interpolate(hudSpring, [0, 1], [14, 0])}px)`,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 4,
              height: isVertical ? 34 : 28,
              backgroundColor: accent,
              boxShadow: `0 0 14px ${accent}`,
            }}
          />
          <div
            style={{
              color: '#f8fafc',
              fontSize: isVertical ? 30 : 26,
              fontWeight: 700,
              letterSpacing: isHistory ? 5 : 2,
              fontFamily: titleFont,
              textShadow: '0 2px 14px rgba(0,0,0,0.95)',
            }}
          >
            {scene.chapterTitle}
          </div>
        </div>
      )}

      {/* 动态狂飙数字卡片 & 暴涨/暴跌发光对比折线 */}
      <KineticDataCard
        dataHighlight={scene.dataHighlight}
        compareData={scene.compareData}
        pillar={pillar}
        accent={accent}
        frame={frame}
        fps={fps}
        isVertical={isVertical}
      />

      <SubtitleOverlay scene={scene} pillar={pillar} isVertical={isVertical} />
    </AbsoluteFill>
  );
};

export const CinemaMasterTemplate: React.FC<{ storyboard: VideoStoryboard }> = ({ storyboard }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const timeline = computeTimeline(storyboard);
  const pillar = storyboard.templateId;
  const batchNumber = storyboard.batchNumber ?? 1;
  const accent = ACCENTS[pillar];
  const isHistory = pillar === 'huaxia-history';
  const heroVideo = storyboard.scenes.find((s) => s.videoUrl)?.videoUrl;
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  // 丝滑电影配乐侧链闪避 + 柔顺呼吸曲线（彻底取消生硬断音 0.00 台阶，改用平滑呼吸过渡！）
  const bgmVolume = (f: number) => {
    // 1. 开场 0~24 帧平滑渐强后柔降托底人声
    let base = 0.14;
    if (f < 22) {
      base = interpolate(f, [0, 6, 22], [0.06, 0.26, 0.14], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    } else if (f > timeline.totalFrames - timeline.outroFrames) {
      base = interpolate(
        f,
        [timeline.totalFrames - timeline.outroFrames, timeline.totalFrames - 8, timeline.totalFrames],
        [0.14, 0.22, 0.01],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
    }

    // 2. 在大转折点用柔和的 S 曲线做“微呼吸起伏”（0.14 → 0.08 → 0.20 → 0.14），声音顺滑不断层
    for (const cue of timeline.twistCues) {
      const dist = f - cue.impactFrame;
      if (cue.beatDropSilence && dist >= -14 && dist <= 22) {
        if (dist < -2) {
          // 转折前 12 帧柔和压低呼吸（绝不硬切到 0）
          return interpolate(dist, [-14, -2], [base, 0.075], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
        }
        if (dist < 4) {
          // 跨切点 6 帧丝滑推起情绪
          return interpolate(dist, [-2, 4], [0.075, 0.2], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
        }
        // 转折后 18 帧缓降回人声托底
        return interpolate(dist, [4, 22], [0.2, base], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
      }
      if (!cue.beatDropSilence && dist >= -8 && dist <= 16) {
        // 普通转折做极细微的 0.14 → 0.18 → 0.14 丝滑浪涌
        return dist < 2
          ? interpolate(dist, [-8, 2], [base, 0.18], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            })
          : interpolate(dist, [2, 16], [0.18, base], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
      }
    }
    return base;
  };

  // 克制、温润的转折单轨音效（每次转折只配 1 个与画面气质匹配的丝滑音效，绝不暴力叠加！）
  const resolveTwistSfx = (effect: TwistEffectType): { url?: string; peak: number; dur: number } => {
    if (effect === 'glitch-rip' || effect === 'hologram-scan') {
      return { url: storyboard.sfxGlitchUrl ?? storyboard.sfxWhooshUrl, peak: 0.18, dur: 24 };
    }
    if (effect === 'ink-bleed' || effect === 'golden-portal' || effect === 'split-slam') {
      return { url: storyboard.sfxDrumUrl ?? storyboard.sfxImpactUrl, peak: 0.21, dur: 34 };
    }
    return { url: storyboard.sfxImpactUrl ?? storyboard.sfxBoomUrl, peak: 0.2, dur: 36 };
  };

  // 丝滑音效淡入淡出包络（3 帧柔起 + 8 帧缓消，杜绝切点爆音与突兀感）
  const silkySfxEnv = (peak: number, dur: number) => (lf: number) => {
    const fadeIn = interpolate(lf, [0, 3], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const fadeOut = interpolate(lf, [Math.max(4, dur - 9), dur], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    return peak * fadeIn * fadeOut;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#040406', overflow: 'hidden' }}>
      {storyboard.bgmUrl && <Audio src={storyboard.bgmUrl} volume={bgmVolume} loop />}

      {storyboard.sfxBoomUrl && (
        <Sequence from={0} durationInFrames={36}>
          <Audio src={storyboard.sfxBoomUrl} volume={silkySfxEnv(0.22, 36)} />
        </Sequence>
      )}

      {/* 丝滑转折音效轨：绒面气流跨切点柔和承接 + 克制温润的定点音效（绝不叠加爆音） */}
      {timeline.twistCues.map((cue) => {
        const sfx = resolveTwistSfx(cue.twistEffect);
        const swellStart = Math.max(4, cue.impactFrame - 24);
        return (
          <React.Fragment key={`twist-audio-${cue.sceneIndex}`}>
            {storyboard.sfxRiserUrl && (
              <Sequence from={swellStart} durationInFrames={34}>
                <Audio
                  src={storyboard.sfxRiserUrl}
                  volume={silkySfxEnv(cue.beatDropSilence ? 0.16 : 0.12, 34)}
                />
              </Sequence>
            )}
            {sfx.url && (
              <Sequence from={Math.max(0, cue.impactFrame - 2)} durationInFrames={sfx.dur}>
                <Audio src={sfx.url} volume={silkySfxEnv(sfx.peak, sfx.dur)} />
              </Sequence>
            )}
          </React.Fragment>
        );
      })}

      {/* 底层开场预垫画面（0~16 帧避免黑屏闪动） */}
      {heroVideo && (
        <Sequence from={0} durationInFrames={24}>
          <OffthreadVideo
            muted
            src={heroVideo}
            startFrom={0}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'brightness(0.55) contrast(1.2)',
            }}
          />
        </Sequence>
      )}

      {/* 主片 8 镜头全动态实拍序列（第 16 帧 = 0.67 秒即刻开声 + 3~4 处惊艳电影级转折！） */}
      {timeline.scenes.map(({ scene, index, startFrame, durationFrames }) => {
        const prevVideoUrl = index > 0 ? timeline.scenes[index - 1]?.scene.videoUrl : undefined;
        return (
          <Sequence key={scene.id} from={startFrame} durationInFrames={durationFrames}>
            {scene.audioUrl && (
              <Audio
                src={scene.audioUrl}
                volume={(lf) => {
                  const fi = interpolate(lf, [0, 2], [0, 1], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  });
                  const fo = interpolate(lf, [Math.max(3, durationFrames - 4), durationFrames], [1, 0], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  });
                  return fi * fo;
                }}
              />
            )}
            {storyboard.sfxWhooshUrl &&
              index > 0 &&
              Boolean(scene.chapterTitle) &&
              !isMajorTwist(scene.twistEffect) && (
                <Sequence from={0} durationInFrames={22}>
                  <Audio src={storyboard.sfxWhooshUrl} volume={silkySfxEnv(0.11, 22)} />
                </Sequence>
              )}
            <MovingCinemaShot
              scene={scene}
              prevVideoUrl={prevVideoUrl}
              sceneIndex={index}
              pillar={pillar}
              visualStyle={storyboard.visualStyle}
              durationFrames={durationFrames}
              isVertical={isVertical}
              batchNumber={batchNumber}
            />
          </Sequence>
        );
      })}

      {/* 1.9s 悬浮电影主标题叠层（直接在流动的首镜画面上方淡出，不拖慢人声开场） */}
      <Sequence from={0} durationInFrames={timeline.introFrames}>
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            padding: isVertical ? '0 72px' : '0 200px',
            textAlign: 'center',
            zIndex: 35,
            pointerEvents: 'none',
          }}
        >
          {(() => {
            const s = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
            const fadeOut = interpolate(
              frame,
              [timeline.introFrames - 10, timeline.introFrames],
              [1, 0],
              { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
            );
            return (
              <div style={{ opacity: s * fadeOut }}>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '7px 22px',
                    border: `1.5px solid ${accent}`,
                    background: 'rgba(0,0,0,0.68)',
                    color: '#fde68a',
                    fontSize: isVertical ? 24 : 20,
                    fontWeight: 700,
                    letterSpacing: 6,
                    marginBottom: 18,
                    fontFamily: titleFont,
                  }}
                >
                  {storyboard.coverBadge}
                </div>
                <div
                  style={{
                    fontSize: isVertical ? 72 : 70,
                    fontWeight: 900,
                    color: '#ffffff',
                    lineHeight: 1.22,
                    letterSpacing: isHistory ? 8 : 3,
                    fontFamily: titleFont,
                    textShadow: '0 8px 36px rgba(0,0,0,0.98), 0 0 24px rgba(0,0,0,0.9)',
                  }}
                >
                  {storyboard.coverTitle || storyboard.title}
                </div>
              </div>
            );
          })()}
        </AbsoluteFill>
      </Sequence>

      {/* 干脆电影片尾落版 */}
      <Sequence
        from={timeline.totalFrames - timeline.outroFrames}
        durationInFrames={timeline.outroFrames}
      >
        <AbsoluteFill
          style={{
            backgroundColor: '#040406',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 80,
            textAlign: 'center',
            zIndex: 30,
          }}
        >
          <div
            style={{
              width: 140,
              height: 2,
              background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
              marginBottom: 24,
            }}
          />
          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 50 : 48,
              fontWeight: 800,
              letterSpacing: 6,
              fontFamily: titleFont,
            }}
          >
            {isHistory
              ? '铭记辉煌华夏 · 传承千年风骨'
              : pillar === 'china-tech'
              ? '致敬中国智造 · 共赴星辰大海'
              : '清醒看世界 · 踏实走好中国路'}
          </div>
          <div
            style={{
              marginTop: 18,
              color: '#fde68a',
              fontSize: isVertical ? 26 : 23,
              letterSpacing: 3,
              fontFamily: '"Microsoft YaHei UI", sans-serif',
            }}
          >
            点赞 · 收藏 · 关注 · 每日更新院线级深度短片
          </div>
        </AbsoluteFill>
      </Sequence>

      <CinemaAtmosphere
        pillar={pillar}
        visualStyle="cinema-documentary"
        totalFrames={timeline.totalFrames}
        badgeText={storyboard.coverBadge}
      />
    </AbsoluteFill>
  );
};
