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
  EditorialSceneSpec,
  PillarId,
  ProductionMode,
  SceneItem,
  SceneMoodShift,
  TwistEffectType,
  VideoStoryboard,
  VisualStyle,
} from '../../shared/types';
import {
  computeTimeline,
  getTransitionFrames,
  getTwistIntroFrames,
  isMajorTwist,
} from '../utils/timing';
import { CinemaAtmosphere } from '../components/CinemaAtmosphere';
import { SubtitleOverlay } from '../components/SubtitleOverlay';
import { TwistOverlayFX, computeTwistTransforms } from '../components/TwistTransitionLayer';
import { KineticDataCard } from '../components/KineticDataCard';
import { EditorialHtmlScene } from '../components/EditorialHtmlScenes';

/**
 * 通透明亮的高清电影调色 LUT（告别发闷压黑，保持画面锐利自然）
 */
const LUT_FILTERS: Record<PillarId, string> = {
  'huaxia-history': 'contrast(1.08) saturate(1.12) sepia(0.08) brightness(1.02)',
  'china-tech': 'contrast(1.10) saturate(1.08) brightness(1.01)',
  'west-insight': 'contrast(1.12) saturate(0.92) brightness(0.99)',
};

const MOOD_LUTS: Record<SceneMoodShift, string> = {
  'warm-illusion': 'contrast(1.08) saturate(1.14) sepia(0.10) brightness(1.03)',
  'cold-reality': 'contrast(1.14) saturate(0.84) brightness(0.97) hue-rotate(-5deg)',
  'epic-gold': 'contrast(1.10) saturate(1.16) sepia(0.10) brightness(1.02)',
  'cyber-surge': 'contrast(1.12) saturate(1.12) brightness(1.01) hue-rotate(4deg)',
  'climax-burn': 'contrast(1.12) saturate(1.18) brightness(1.04)',
};

const ACCENTS: Record<PillarId, string> = {
  'huaxia-history': '#f59e0b',
  'china-tech': '#38bdf8',
  'west-insight': '#ef4444',
};

const PURE_FALLBACK_ORDER: Array<EditorialSceneSpec['kind']> = [
  'editorial-hook',
  'editorial-blueprint',
  'editorial-map',
  'editorial-timeline',
  'editorial-chart',
  'editorial-versus',
  'editorial-blueprint',
  'editorial-hook',
];

function resolveSceneVisualMode(
  scene: SceneItem,
  sceneIndex: number,
  productionMode: ProductionMode,
  fallbackTitle: string
): { isHtmlScene: boolean; htmlSpec?: EditorialSceneSpec } {
  const existing = scene.editorialSpec;
  const wantHtml =
    productionMode === 'pure-html-motion' ||
    scene.mediaType === 'html' ||
    Boolean(existing && existing.kind !== 'real-footage');

  if (!wantHtml) {
    return { isHtmlScene: false };
  }

  const kind: EditorialSceneSpec['kind'] =
    existing && existing.kind !== 'real-footage'
      ? existing.kind
      : PURE_FALLBACK_ORDER[sceneIndex % PURE_FALLBACK_ORDER.length];

  const htmlSpec: EditorialSceneSpec = existing
    ? { ...existing, kind }
    : {
        kind,
        kicker: scene.chapterTitle || '深度专题',
        headline: scene.impactHeadline || scene.chapterTitle || fallbackTitle,
        subline: scene.narration.slice(0, 28),
      };

  return { isHtmlScene: true, htmlSpec };
}

const MovingCinemaShot: React.FC<{
  scene: SceneItem;
  prevVideoUrl?: string;
  sceneIndex: number;
  pillar: PillarId;
  productionMode: ProductionMode;
  storyboardTitle: string;
  coverBadge: string;
  visualStyle: VisualStyle;
  durationFrames: number;
  isVertical: boolean;
  batchNumber: number;
}> = ({
  scene,
  prevVideoUrl,
  sceneIndex,
  pillar,
  productionMode,
  storyboardTitle,
  coverBadge,
  durationFrames,
  isVertical,
  batchNumber,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const transitionFrames = getTransitionFrames(fps);
  const twistIntroFrames = getTwistIntroFrames(fps);

  const twistEffect: TwistEffectType = scene.twistEffect ?? 'smooth-cut';
  const hasTwist = sceneIndex > 0 && isMajorTwist(twistEffect);
  const { isHtmlScene, htmlSpec } = resolveSceneVisualMode(
    scene,
    sceneIndex,
    productionMode,
    storyboardTitle
  );

  const fadeIn = hasTwist
    ? interpolate(frame, [0, Math.max(2, Math.round(fps * 0.08))], [0.3, 1], {
        extrapolateRight: 'clamp',
      })
    : interpolate(frame, [0, transitionFrames], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(
    frame,
    [Math.max(transitionFrames, durationFrames - transitionFrames), durationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const opacity = Math.min(fadeIn, fadeOut);

  const twist = computeTwistTransforms(
    hasTwist ? twistEffect : 'smooth-cut',
    frame,
    fps,
    isVertical
  );

  const zoomIn = (batchNumber + (scene.cameraMotion === 'dolly-out' ? 1 : 0)) % 2 === 0;
  const subtleScale =
    scene.mediaType === 'video'
      ? interpolate(frame, [0, durationFrames], zoomIn ? [1.0, 1.05] : [1.05, 1.0])
      : interpolate(frame, [0, durationFrames], [1.01, 1.08]);

  const flipX = scene.videoFlipX ? -1 : 1;
  const hueShift = ((batchNumber - 1) % 3) * 1.5 - 1.5;
  const baseLut = scene.moodShift
    ? MOOD_LUTS[scene.moodShift]
    : LUT_FILTERS[pillar] ?? 'contrast(1.08)';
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
    frame: Math.max(0, frame - 3),
    fps,
    config: { damping: 20, stiffness: 130 },
  });

  // 防定格计算（按动态 fps 精准折算）
  const startSec = Math.max(0, scene.videoStartSec ?? 0);
  const startFromFrame = Math.round(startSec * fps);
  const clipSec = Math.max(3.0, scene.clipDurationSec ?? 10);
  const playableSec = Math.max(2.0, clipSec - startSec - 0.15);
  const shotSec = durationFrames / fps;
  const playbackRate =
    playableSec < shotSec && playableSec >= shotSec * 0.76
      ? Number(Math.max(0.76, playableSec / shotSec).toFixed(2))
      : 1;
  const effectivePlayableFrames = Math.max(fps, Math.floor((playableSec / playbackRate) * fps));
  const needsLoop = effectivePlayableFrames < durationFrames;

  const finalScale = subtleScale * twist.scaleBoost;
  const tx = twist.translateX + twist.shakeX;
  const ty = twist.translateY + twist.shakeY;

  const renderVideoElement = (extraStyle?: React.CSSProperties) => {
    if (!scene.videoUrl) return null;
    const node = (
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
          ...extraStyle,
        }}
      />
    );
    return needsLoop ? <Loop durationInFrames={effectivePlayableFrames}>{node}</Loop> : node;
  };

  const showSplitBackdrop =
    !isHtmlScene &&
    hasTwist &&
    twistEffect === 'split-slam' &&
    Boolean(prevVideoUrl) &&
    frame < twistIntroFrames;

  return (
    <AbsoluteFill style={{ opacity, backgroundColor: '#05060b' }}>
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
              filter: 'contrast(1.18) saturate(0.55) brightness(0.65)',
            }}
          />
        </AbsoluteFill>
      )}

      <AbsoluteFill style={{ zIndex: 2, clipPath: twist.clipPath }}>
        {isHtmlScene && htmlSpec ? (
          <EditorialHtmlScene
            spec={htmlSpec}
            pillar={pillar}
            title={storyboardTitle}
            isVertical={isVertical}
          />
        ) : isVertical && scene.videoUrl ? (
          /* 9:16 抖音「百万粉大 V 杂志 1:1 超清画框」：彻底消除 720p 横片硬拉 2.67x 发糊！ */
          <AbsoluteFill
            style={{
              background:
                pillar === 'huaxia-history'
                  ? 'radial-gradient(circle at 50% 42%, #24160a 0%, #0d0906 60%, #050404 100%)'
                  : pillar === 'china-tech'
                  ? 'radial-gradient(circle at 50% 42%, #081e36 0%, #060d18 60%, #03060c 100%)'
                  : 'radial-gradient(circle at 50% 42%, #210e13 0%, #0c0c12 60%, #050508 100%)',
            }}
          >
            {/* 顶部杂志专栏标题栏（原生 1080p 超清排版） */}
            <div
              style={{
                position: 'absolute',
                top: 120,
                left: 56,
                right: 56,
                zIndex: 12,
                opacity: hudSpring,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <span
                  style={{
                    padding: '5px 14px',
                    borderRadius: 6,
                    background: `${accent}24`,
                    border: `1px solid ${accent}88`,
                    color: '#fde68a',
                    fontSize: 21,
                    fontWeight: 700,
                    letterSpacing: 3,
                    fontFamily: titleFont,
                  }}
                >
                  {coverBadge}
                </span>
                {scene.chapterTitle && (
                  <span
                    style={{
                      color: 'rgba(241,245,249,0.9)',
                      fontSize: 24,
                      fontWeight: 700,
                      letterSpacing: 2,
                      fontFamily: titleFont,
                    }}
                  >
                    {scene.chapterTitle}
                  </span>
                )}
              </div>
              <div
                style={{
                  color: '#ffffff',
                  fontSize: 42,
                  fontWeight: 900,
                  lineHeight: 1.28,
                  fontFamily: titleFont,
                  letterSpacing: isHistory ? 3 : 1.5,
                  textShadow: '0 4px 18px rgba(0,0,0,0.85)',
                }}
              >
                {storyboardTitle.length > 26 ? `${storyboardTitle.slice(0, 26)}…` : storyboardTitle}
              </div>
            </div>

            {/* 中部 1080×720 原生锐利电影实拍视窗（点对点高清无拉伸！） */}
            <div
              style={{
                position: 'absolute',
                top: 392,
                left: 0,
                right: 0,
                height: 700,
                overflow: 'hidden',
                borderTop: `1.5px solid ${accent}66`,
                borderBottom: `1.5px solid ${accent}66`,
                boxShadow: '0 24px 64px rgba(0,0,0,0.75)',
                backgroundColor: '#000',
              }}
            >
              {renderVideoElement()}
            </div>

            {/* 视窗下方极简电影注脚线 */}
            <div
              style={{
                position: 'absolute',
                top: 1112,
                left: 56,
                right: 56,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                color: 'rgba(203,213,225,0.68)',
                fontSize: 20,
                fontFamily: 'Consolas, "Microsoft YaHei UI", monospace',
              }}
            >
              <span>HD CINEMA ARCHIVE · {fps}FPS</span>
              <span style={{ color: accent, fontWeight: 700 }}>0{sceneIndex + 1} / 08</span>
            </div>
          </AbsoluteFill>
        ) : scene.videoUrl ? (
          /* 16:9 B站横屏全幅 2.39:1 超清实拍 */
          renderVideoElement()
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
          <EditorialHtmlScene
            spec={{
              kind: 'editorial-hook',
              kicker: coverBadge,
              headline: scene.chapterTitle || storyboardTitle,
              subline: scene.narration.slice(0, 28),
            }}
            pillar={pillar}
            title={storyboardTitle}
            isVertical={isVertical}
          />
        )}
      </AbsoluteFill>

      {/* 7 大电影级画面转场特效（纯视觉无多余音效；HTML 奇观自带刊头时避免大字重叠） */}
      {hasTwist && (
        <TwistOverlayFX
          effect={twistEffect}
          pillar={pillar}
          accent={accent}
          frame={frame}
          fps={fps}
          isVertical={isVertical}
          twistLabel={scene.twistLabel}
          impactHeadline={scene.impactHeadline}
          flashOpacity={twist.flashOpacity}
          suppressHeadline={isHtmlScene}
        />
      )}

      {/* 横屏实拍镜头章节角标（竖屏实拍已在顶部刊头展示，HTML 场景自带刊头） */}
      {!isHtmlScene && !isVertical && scene.chapterTitle && (
        <div
          style={{
            position: 'absolute',
            top: 120,
            left: 74,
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
              height: 28,
              backgroundColor: accent,
              boxShadow: `0 0 12px ${accent}`,
            }}
          />
          <div
            style={{
              color: '#f8fafc',
              fontSize: 26,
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

      {/* 仅在非 HTML 全屏数据镜头上渲染角标动态数据卡片，避免与全屏大屏重叠 */}
      {!isHtmlScene && (
        <KineticDataCard
          dataHighlight={scene.dataHighlight}
          compareData={scene.compareData}
          pillar={pillar}
          accent={accent}
          frame={frame}
          fps={fps}
          isVertical={isVertical}
        />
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
  const productionMode: ProductionMode = storyboard.productionMode ?? 'hybrid-editorial';
  const batchNumber = storyboard.batchNumber ?? 1;
  const accent = ACCENTS[pillar];
  const isHistory = pillar === 'huaxia-history';
  const heroVideo =
    productionMode === 'hybrid-editorial'
      ? storyboard.scenes.find((s) => s.videoUrl && s.mediaType !== 'html')?.videoUrl
      : undefined;
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  // v4.0.0 极简丝滑原声配乐曲线：彻底去掉所有多余转场音效与音量台阶，全程顺滑如央视/百万粉大 V 母带！
  const bgmVolume = (f: number) => {
    const fadeInFrames = Math.round(fps * 0.7);
    const duckFrames = Math.round(fps * 1.1);
    if (f < fadeInFrames) {
      return interpolate(f, [0, fadeInFrames], [0.04, 0.22], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    }
    if (f < duckFrames) {
      return interpolate(f, [fadeInFrames, duckFrames], [0.22, 0.13], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    }
    if (f > timeline.totalFrames - timeline.outroFrames) {
      return interpolate(
        f,
        [timeline.totalFrames - timeline.outroFrames, timeline.totalFrames],
        [0.13, 0.01],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
    }
    return 0.13;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#05060b', overflow: 'hidden' }}>
      {/* 纯净连贯电影原声配乐（无任何突兀转场音效） */}
      {storyboard.bgmUrl && <Audio src={storyboard.bgmUrl} volume={bgmVolume} loop />}

      {/* 底层开场预垫（0~0.6s 防黑屏闪动） */}
      {heroVideo && (
        <Sequence from={0} durationInFrames={Math.round(fps * 0.8)}>
          <OffthreadVideo
            muted
            src={heroVideo}
            startFrom={0}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'brightness(0.45) contrast(1.1)',
            }}
          />
        </Sequence>
      )}

      {/* 主片 8 镜头超清序列（支持实拍×HTML混剪 与 100%纯HTML大片一键切换） */}
      {timeline.scenes.map(({ scene, index, startFrame, durationFrames }) => {
        const prevVideoUrl = index > 0 ? timeline.scenes[index - 1]?.scene.videoUrl : undefined;
        return (
          <Sequence key={scene.id} from={startFrame} durationInFrames={durationFrames}>
            {scene.audioUrl && (
              <Audio
                src={scene.audioUrl}
                volume={(lf) => {
                  const fi = interpolate(lf, [0, Math.max(2, Math.round(fps * 0.06))], [0, 1], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  });
                  const fo = interpolate(
                    lf,
                    [Math.max(3, durationFrames - Math.round(fps * 0.12)), durationFrames],
                    [1, 0],
                    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
                  );
                  return fi * fo;
                }}
              />
            )}
            <MovingCinemaShot
              scene={scene}
              prevVideoUrl={prevVideoUrl}
              sceneIndex={index}
              pillar={pillar}
              productionMode={productionMode}
              storyboardTitle={storyboard.title}
              coverBadge={storyboard.coverBadge}
              visualStyle={storyboard.visualStyle}
              durationFrames={durationFrames}
              isVertical={isVertical}
              batchNumber={batchNumber}
            />
          </Sequence>
        );
      })}

      {/* 1.8s 悬浮电影主标题叠层（仅实拍开场时叠加，纯 HTML 模式已自带杂志封面开场） */}
      {productionMode !== 'pure-html-motion' && (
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
              const s = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
              const fadeOut = interpolate(
                frame,
                [timeline.introFrames - Math.round(fps * 0.4), timeline.introFrames],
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
                      background: 'rgba(6,8,14,0.82)',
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
                      fontSize: isVertical ? 68 : 66,
                      fontWeight: 900,
                      color: '#ffffff',
                      lineHeight: 1.24,
                      letterSpacing: isHistory ? 6 : 3,
                      fontFamily: titleFont,
                      textShadow: '0 8px 34px rgba(0,0,0,0.96)',
                    }}
                  >
                    {storyboard.coverTitle || storyboard.title}
                  </div>
                </div>
              );
            })()}
          </AbsoluteFill>
        </Sequence>
      )}

      {/* 电影片尾落版 */}
      <Sequence
        from={timeline.totalFrames - timeline.outroFrames}
        durationInFrames={timeline.outroFrames}
      >
        <AbsoluteFill
          style={{
            backgroundColor: '#05060b',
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
              fontSize: isVertical ? 46 : 44,
              fontWeight: 800,
              letterSpacing: isHistory ? 4 : 2,
              lineHeight: 1.3,
              fontFamily: titleFont,
            }}
          >
            {storyboard.outroTitle || storyboard.coverTitle || storyboard.title}
          </div>
          <div
            style={{
              marginTop: 18,
              color: '#fde68a',
              fontSize: isVertical ? 25 : 22,
              letterSpacing: 1.5,
              lineHeight: 1.45,
              maxWidth: isVertical ? 840 : 1200,
              fontFamily: '"Microsoft YaHei UI", sans-serif',
            }}
          >
            {storyboard.outroCta || '评论区留下你的观点 · 关注持续看硬核深度拆解'}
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
