import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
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

// 三大赛道统一电影胶片调色 LUT，让不同来源的动态实拍镜头融为同一部电影的统一影调！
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
}> = ({ scene, pillar, durationFrames, isVertical }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // 8 帧流畅电影叠化快切
  const fadeIn = interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(
    frame,
    [Math.max(TRANSITION_FRAMES, durationFrames - TRANSITION_FRAMES), durationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const opacity = Math.min(fadeIn, fadeOut);

  // 动态实拍视频本身已在运动，再叠加细腻微推镜头感（1.02 -> 1.07），让剪辑张力拉满且绝不晕眩
  const subtleScale =
    scene.mediaType === 'video'
      ? interpolate(frame, [0, durationFrames], [1.02, 1.07])
      : interpolate(frame, [0, durationFrames], [1.03, 1.15]);

  const lut = LUT_FILTERS[pillar] ?? 'contrast(1.14)';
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

  const startFromFrame = Math.max(0, Math.round((scene.videoStartSec ?? 0.5) * FPS));

  return (
    <AbsoluteFill style={{ opacity, backgroundColor: '#040407' }}>
      {/* 优先播放真实动态高清 MP4 实拍流（<OffthreadVideo>），真正流动连贯！ */}
      {scene.videoUrl ? (
        <OffthreadVideo
          muted
          src={scene.videoUrl}
          startFrom={startFromFrame}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${subtleScale})`,
            filter: lut,
          }}
        />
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

      {/* 仅在幕首展示克制的电影章节微标 */}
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

      {/* 极简角落数据锚点 */}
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
  const accent = ACCENTS[pillar];
  const isHistory = pillar === 'huaxia-history';
  const heroVideo = storyboard.scenes.find((s) => s.videoUrl)?.videoUrl;
  const heroImg = storyboard.scenes.find((s) => s.imageUrl)?.imageUrl;
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  // 电影配乐自动侧链闪避：片头恢弘开声，口播期间精准压低至 0.13 托底不抢人声，片尾拉起淡出
  const bgmVolume = (f: number) => {
    if (f < timeline.introFrames - 6) return 0.36;
    if (f > timeline.totalFrames - timeline.outroFrames) {
      return interpolate(
        f,
        [timeline.totalFrames - timeline.outroFrames, timeline.totalFrames],
        [0.34, 0.02],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
    }
    return 0.13;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#040406', overflow: 'hidden' }}>
      {/* 1. 情绪精准匹配的 Mixkit 影视级原声配乐 */}
      {storyboard.bgmUrl && <Audio src={storyboard.bgmUrl} volume={bgmVolume} loop />}

      {/* 2. 片头好莱坞低频冲击音效 */}
      {storyboard.sfxBoomUrl && (
        <Sequence from={0} durationInFrames={42}>
          <Audio src={storyboard.sfxBoomUrl} volume={0.42} />
        </Sequence>
      )}

      {/* 3. 2.0s 紧凑动态片头（底层直接播放真实流动电影画面，绝不静止黑屏） */}
      <Sequence from={0} durationInFrames={timeline.introFrames}>
        <AbsoluteFill style={{ backgroundColor: '#040406' }}>
          {heroVideo ? (
            <OffthreadVideo
              muted
              src={heroVideo}
              startFrom={12}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                filter: 'brightness(0.45) contrast(1.22)',
              }}
            />
          ) : heroImg ? (
            <Img
              src={heroImg}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                filter: 'brightness(0.42) contrast(1.2)',
              }}
            />
          ) : null}

          <AbsoluteFill
            style={{
              justifyContent: 'center',
              alignItems: 'center',
              padding: isVertical ? '0 72px' : '0 200px',
              textAlign: 'center',
              zIndex: 30,
            }}
          >
            {(() => {
              const s = spring({ frame, fps, config: { damping: 16, stiffness: 110 } });
              const fadeOut = interpolate(
                frame,
                [timeline.introFrames - 8, timeline.introFrames],
                [1, 0],
                { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
              );
              return (
                <div style={{ opacity: s * fadeOut }}>
                  <div
                    style={{
                      display: 'inline-block',
                      padding: '8px 24px',
                      border: `1.5px solid ${accent}`,
                      background: 'rgba(0,0,0,0.6)',
                      color: '#fde68a',
                      fontSize: isVertical ? 25 : 21,
                      fontWeight: 700,
                      letterSpacing: 6,
                      marginBottom: 22,
                      fontFamily: titleFont,
                    }}
                  >
                    {storyboard.coverBadge}
                  </div>
                  <div
                    style={{
                      fontSize: isVertical ? 74 : 72,
                      fontWeight: 900,
                      color: '#ffffff',
                      lineHeight: 1.22,
                      letterSpacing: isHistory ? 8 : 3,
                      fontFamily: titleFont,
                      textShadow: '0 8px 36px rgba(0,0,0,0.95)',
                    }}
                  >
                    {storyboard.coverTitle || storyboard.title}
                  </div>
                  <div
                    style={{
                      width: interpolate(s, [0, 1], [0, 240]),
                      height: 2,
                      margin: '20px auto',
                      background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
                    }}
                  />
                  <div
                    style={{
                      fontSize: isVertical ? 20 : 18,
                      color: 'rgba(226,232,240,0.75)',
                      letterSpacing: 5,
                      fontFamily: 'Consolas, sans-serif',
                    }}
                  >
                    {storyboard.englishTitle}
                  </div>
                </div>
              );
            })()}
          </AbsoluteFill>
        </AbsoluteFill>
      </Sequence>

      {/* 4. 8 镜头快节奏动态实拍主片序列 + 幕间 Whoosh 转场音效 */}
      {timeline.scenes.map(({ scene, index, startFrame, durationFrames }) => (
        <Sequence key={scene.id} from={startFrame} durationInFrames={durationFrames}>
          {scene.audioUrl && <Audio src={scene.audioUrl} volume={1} />}
          {storyboard.sfxWhooshUrl && index > 0 && Boolean(scene.chapterTitle) && (
            <Sequence from={0} durationInFrames={24}>
              <Audio src={storyboard.sfxWhooshUrl} volume={0.22} />
            </Sequence>
          )}
          <MovingCinemaShot
            scene={scene}
            pillar={pillar}
            visualStyle={storyboard.visualStyle}
            durationFrames={durationFrames}
            isVertical={isVertical}
          />
        </Sequence>
      ))}

      {/* 5. 2.0s 干脆电影片尾落版 */}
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
              marginBottom: 26,
            }}
          />
          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 52 : 50,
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
              marginTop: 20,
              color: '#fde68a',
              fontSize: isVertical ? 28 : 24,
              letterSpacing: 3,
              fontFamily: '"Microsoft YaHei UI", sans-serif',
            }}
          >
            点赞 · 收藏 · 关注 · 每日更新院线级深度短片
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 6. 统一院线电影氛围层（宽银幕 2.39:1 黑边、胶片颗粒、变形光晕、微尘粒子） */}
      <CinemaAtmosphere
        pillar={pillar}
        visualStyle="cinema-documentary"
        totalFrames={timeline.totalFrames}
        badgeText={storyboard.coverBadge}
      />
    </AbsoluteFill>
  );
};
