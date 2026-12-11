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
import type { PillarId, SceneItem, VideoStoryboard, VisualStyle } from '../../shared/types';
import { FPS, TRANSITION_FRAMES, computeTimeline } from '../utils/timing';
import { CinemaAtmosphere } from '../components/CinemaAtmosphere';
import { SubtitleOverlay } from '../components/SubtitleOverlay';

const LUT_FILTERS: Record<PillarId, string> = {
  'huaxia-history': 'contrast(1.14) saturate(1.16) sepia(0.14) brightness(0.95)',
  'china-tech': 'contrast(1.18) saturate(1.10) brightness(0.94)',
  'west-insight': 'contrast(1.24) saturate(0.78) brightness(0.90)',
};

const ACCENTS: Record<PillarId, string> = {
  'huaxia-history': '#f59e0b',
  'china-tech': '#38bdf8',
  'west-insight': '#ef4444',
};

const MovingCinemaShot: React.FC<{
  scene: SceneItem;
  pillar: PillarId;
  visualStyle: VisualStyle;
  durationFrames: number;
  isVertical: boolean;
  batchNumber: number;
}> = ({ scene, pillar, durationFrames, isVertical, batchNumber }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const fadeIn = interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(
    frame,
    [Math.max(TRANSITION_FRAMES, durationFrames - TRANSITION_FRAMES), durationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const opacity = Math.min(fadeIn, fadeOut);

  // 不同批次微调推进方向与极微色温，提升多批次平台原创度
  const zoomIn = (batchNumber + (scene.cameraMotion === 'dolly-out' ? 1 : 0)) % 2 === 0;
  const subtleScale =
    scene.mediaType === 'video'
      ? interpolate(frame, [0, durationFrames], zoomIn ? [1.02, 1.07] : [1.07, 1.02])
      : interpolate(frame, [0, durationFrames], [1.03, 1.15]);

  const flipX = scene.videoFlipX ? -1 : 1;
  const hueShift = ((batchNumber - 1) % 3) * 2 - 2; // -2deg, 0deg, +2deg
  const lut = `${LUT_FILTERS[pillar] ?? 'contrast(1.14)'} hue-rotate(${hueShift}deg)`;
  const accent = ACCENTS[pillar];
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
        transform: `scale(${subtleScale * flipX}, ${subtleScale})`,
        filter: lut,
      }}
    />
  ) : null;

  return (
    <AbsoluteFill style={{ opacity, backgroundColor: '#040407' }}>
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
            transform: `scale(${subtleScale})`,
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

      {scene.dataHighlight && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? 112 : 134,
            right: isVertical ? 54 : 74,
            zIndex: 25,
            opacity: hudSpring,
            textAlign: 'right',
            padding: '8px 18px',
            background: 'linear-gradient(90deg, transparent, rgba(0,0,0,0.62))',
            borderRight: `3px solid ${accent}`,
          }}
        >
          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 40 : 34,
              fontWeight: 900,
              lineHeight: 1.1,
              fontFamily: titleFont,
              textShadow: `0 0 22px ${accent}88, 0 2px 10px rgba(0,0,0,0.9)`,
            }}
          >
            {scene.dataHighlight.value}
          </div>
          <div
            style={{
              marginTop: 4,
              color: 'rgba(241,245,249,0.88)',
              fontSize: isVertical ? 19 : 17,
              fontFamily: '"Microsoft YaHei UI", sans-serif',
              textShadow: '0 1px 8px rgba(0,0,0,0.95)',
            }}
          >
            {scene.dataHighlight.label}
          </div>
        </div>
      )}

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

  // 电影配乐侧链闪避：开场 0.67s 震撼起声，口播期间精准压低至 0.13 托底不抢人声
  const bgmVolume = (f: number) => {
    if (f < 16) return 0.36;
    if (f > timeline.totalFrames - timeline.outroFrames) {
      return interpolate(
        f,
        [timeline.totalFrames - timeline.outroFrames, timeline.totalFrames],
        [0.32, 0.02],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
    }
    return 0.13;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#040406', overflow: 'hidden' }}>
      {storyboard.bgmUrl && <Audio src={storyboard.bgmUrl} volume={bgmVolume} loop />}

      {storyboard.sfxBoomUrl && (
        <Sequence from={0} durationInFrames={38}>
          <Audio src={storyboard.sfxBoomUrl} volume={0.4} />
        </Sequence>
      )}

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

      {/* 主片 8 镜头全动态实拍序列（第 16 帧 = 0.67 秒即刻开声，拉满抖音前 3 秒完播率！） */}
      {timeline.scenes.map(({ scene, index, startFrame, durationFrames }) => (
        <Sequence key={scene.id} from={startFrame} durationInFrames={durationFrames}>
          {scene.audioUrl && <Audio src={scene.audioUrl} volume={1} />}
          {storyboard.sfxWhooshUrl && index > 0 && Boolean(scene.chapterTitle) && (
            <Sequence from={0} durationInFrames={22}>
              <Audio src={storyboard.sfxWhooshUrl} volume={0.2} />
            </Sequence>
          )}
          <MovingCinemaShot
            scene={scene}
            pillar={pillar}
            visualStyle={storyboard.visualStyle}
            durationFrames={durationFrames}
            isVertical={isVertical}
            batchNumber={batchNumber}
          />
        </Sequence>
      ))}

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
