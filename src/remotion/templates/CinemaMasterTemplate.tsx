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
  DocumentaryStylePreset,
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
  isMajorTwist,
} from '../utils/timing';
import { CinemaAtmosphere } from '../components/CinemaAtmosphere';
import { SubtitleOverlay } from '../components/SubtitleOverlay';
import { TwistOverlayFX, computeTwistTransforms } from '../components/TwistTransitionLayer';
import { EditorialHtmlScene } from '../components/EditorialHtmlScenes';

/**
 * 统一电影级调色 LUT：将 AI 生图、博物馆古画/史料实景与暗金海图“焊”进同一种院线纪实质感
 */
const STYLE_PRESET_LUTS: Record<DocumentaryStylePreset, string> = {
  historical_cinema_dark_gold: 'contrast(1.08) saturate(0.92) sepia(0.08) brightness(0.96)',
  archival_ink_wash: 'contrast(1.10) saturate(0.82) sepia(0.10) brightness(0.95)',
  modern_engineering_blueprint: 'contrast(1.09) saturate(0.94) brightness(0.97)',
};

const PILLAR_LUTS: Record<PillarId, string> = {
  'huaxia-history': 'contrast(1.08) saturate(0.94) sepia(0.08) brightness(0.97)',
  'china-tech': 'contrast(1.09) saturate(0.98) brightness(0.98)',
  'west-insight': 'contrast(1.11) saturate(0.88) brightness(0.96)',
};

const ACCENTS: Record<PillarId, string> = {
  'huaxia-history': '#d4a353',
  'china-tech': '#7cb5d9',
  'west-insight': '#d97757',
};

const DOC_FALLBACK_ORDER: Array<EditorialSceneSpec['kind']> = [
  'doc-nautical-map',
  'doc-scale-compare',
  'doc-mechanism-blueprint',
  'doc-archival-still',
];

const SLOT_BLOCKLIST =
  /痛点|破局|底层逻辑|下游格局|数据实锤|连锁反应|事件全景|开篇破题|话题互动|新旧对照|硬核实锤|一句点透|^\d{2}\s*[·.]/;

function sanitizeOnScreenBadge(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = raw
    .replace(/…+|\.{2,}/g, '')
    .replace(/^\d{2}\s*[·.]\s*/, '')
    .trim();
  if (!clean || clean.length > 9 || SLOT_BLOCKLIST.test(clean)) return null;
  return clean;
}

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
      : DOC_FALLBACK_ORDER[sceneIndex % DOC_FALLBACK_ORDER.length];

  const htmlSpec: EditorialSceneSpec = existing
    ? { ...existing, kind }
    : {
        kind,
        kicker: sanitizeOnScreenBadge(scene.displayBadge) || '纪实档案',
        headline: sanitizeOnScreenBadge(scene.displayBadge) || fallbackTitle.slice(0, 12),
      };

  return { isHtmlScene: true, htmlSpec };
}

/**
 * 轨道 1：纯背景视觉层（允许 0.22s 柔和叠化，但绝不承载任何文字/字幕/角标，彻底根治双图层文字重影！）
 */
const BackgroundVisualShot: React.FC<{
  scene: SceneItem;
  sceneIndex: number;
  pillar: PillarId;
  stylePreset?: DocumentaryStylePreset;
  productionMode: ProductionMode;
  storyboardTitle: string;
  durationFrames: number;
  isVertical: boolean;
}> = ({
  scene,
  sceneIndex,
  pillar,
  stylePreset,
  productionMode,
  storyboardTitle,
  durationFrames,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const transitionFrames = getTransitionFrames(fps);
  const twistEffect: TwistEffectType = scene.twistEffect ?? 'smooth-cut';
  const hasTwist = sceneIndex > 0 && isMajorTwist(twistEffect);
  const accent = ACCENTS[pillar];

  const { isHtmlScene, htmlSpec } = resolveSceneVisualMode(
    scene,
    sceneIndex,
    productionMode,
    storyboardTitle
  );

  // 第 1 镜零黑屏直接满亮入画；后续镜仅做克制 0.22s 柔和淡入
  const fadeIn =
    sceneIndex === 0
      ? 1
      : interpolate(frame, [0, Math.max(2, transitionFrames)], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

  const twist = computeTwistTransforms(
    hasTwist ? twistEffect : 'smooth-cut',
    frame,
    fps,
    isVertical
  );

  // 克制稳重的电影感 Ken Burns 推拉摇移
  const progress = Math.min(1, frame / Math.max(1, durationFrames));
  let baseScale = 1.04;
  let tx = 0;
  let ty = 0;
  switch (scene.cameraMotion) {
    case 'dramatic-zoom':
      baseScale = interpolate(progress, [0, 1], [1.02, 1.12]);
      break;
    case 'dolly-out':
      baseScale = interpolate(progress, [0, 1], [1.11, 1.03]);
      break;
    case 'pan-right':
      baseScale = 1.08;
      tx = interpolate(progress, [0, 1], [-22, 22]);
      break;
    case 'pan-left':
      baseScale = 1.08;
      tx = interpolate(progress, [0, 1], [22, -22]);
      break;
    case 'crane-up':
      baseScale = 1.08;
      ty = interpolate(progress, [0, 1], [18, -18]);
      break;
    case 'dolly-in':
    default:
      baseScale = interpolate(progress, [0, 1], [1.03, 1.1]);
      break;
  }

  const finalScale = baseScale * twist.scaleBoost;
  const lut = stylePreset ? STYLE_PRESET_LUTS[stylePreset] : PILLAR_LUTS[pillar];

  const renderFullBleedVideo = () => {
    if (!scene.videoUrl) return null;
    const clipSec = scene.clipDurationSec && scene.clipDurationSec > 1 ? scene.clipDurationSec : 12;
    const startSec = scene.videoStartSec ?? 0;
    const startFrom = Math.max(0, Math.round(startSec * fps));
    const usableSec = Math.max(1.5, clipSec - startSec - 0.15);
    const playableFrames = Math.max(fps * 2, Math.floor(usableSec * fps));
    const needsLoop = playableFrames < durationFrames + 4;

    const node = (
      <OffthreadVideo
        muted
        src={scene.videoUrl}
        startFrom={startFrom}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `translate(${tx}px, ${ty}px) scale(${finalScale})`,
          filter: lut,
        }}
      />
    );
    return needsLoop ? <Loop durationInFrames={playableFrames}>{node}</Loop> : node;
  };

  return (
    <AbsoluteFill style={{ opacity: fadeIn, backgroundColor: '#070b14' }}>
      <AbsoluteFill style={{ clipPath: twist.clipPath }}>
        {isHtmlScene && htmlSpec ? (
          <EditorialHtmlScene
            spec={htmlSpec}
            scene={scene}
            pillar={pillar}
            title={storyboardTitle}
            isVertical={isVertical}
            stylePreset={stylePreset}
            durationFrames={durationFrames}
          />
        ) : scene.imageUrl ? (
          /* 原生满画幅静帧；若是新闻原文横屏产品图放在 9:16 竖屏，则采用「同图模糊暗底 + 前景锐利圆角卡片」无裁切高级呈现！ */
          scene.isArticlePhoto && isVertical && (scene.imageAspect ?? 1.5) > 1.05 ? (
            <AbsoluteFill style={{ backgroundColor: '#050a14', overflow: 'hidden' }}>
              <Img
                src={scene.imageUrl}
                style={{
                  position: 'absolute',
                  inset: -40,
                  width: 'calc(100% + 80px)',
                  height: 'calc(100% + 80px)',
                  objectFit: 'cover',
                  filter: 'blur(34px) brightness(0.42) saturate(1.18)',
                  transform: `scale(${1.12 + progress * 0.04})`,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 300,
                  left: 44,
                  right: 44,
                  height: 680,
                  borderRadius: 26,
                  overflow: 'hidden',
                  border: '1.5px solid rgba(255,255,255,0.22)',
                  boxShadow: '0 28px 70px rgba(0,0,0,0.68)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(6, 12, 24, 0.5)',
                }}
              >
                <Img
                  src={scene.imageUrl}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: `translate(${tx * 0.5}px, ${ty * 0.4}px) scale(${interpolate(progress, [0, 1], [1.0, 1.06])})`,
                    filter: 'contrast(1.06) saturate(1.04)',
                  }}
                />
              </div>
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: '38%',
                  background:
                    'linear-gradient(180deg, rgba(6,9,18,0) 0%, rgba(6,9,18,0.68) 55%, rgba(4,6,12,0.94) 100%)',
                  pointerEvents: 'none',
                }}
              />
            </AbsoluteFill>
          ) : (
            <AbsoluteFill>
              <Img
                src={scene.imageUrl}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: `translate(${tx}px, ${ty}px) scale(${finalScale})`,
                  filter: scene.isArticlePhoto ? 'contrast(1.06) saturate(1.04)' : lut,
                }}
              />
              {/* 统一电影暗角与底部字幕呼吸渐变遮罩 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 48%, rgba(4,7,14,0.48) 100%)',
                  pointerEvents: 'none',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: isVertical ? '36%' : '26%',
                  background:
                    'linear-gradient(180deg, rgba(6,9,18,0) 0%, rgba(6,9,18,0.72) 55%, rgba(4,6,12,0.94) 100%)',
                  pointerEvents: 'none',
                }}
              />
            </AbsoluteFill>
          )
        ) : scene.videoUrl ? (
          /* 原生满画幅实拍视频（彻底取消窄横屏上下大黑边！） */
          <AbsoluteFill>
            {renderFullBleedVideo()}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 48%, rgba(4,7,14,0.52) 100%)',
                pointerEvents: 'none',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: isVertical ? '36%' : '26%',
                background:
                  'linear-gradient(180deg, rgba(6,9,18,0) 0%, rgba(6,9,18,0.74) 55%, rgba(4,6,12,0.94) 100%)',
                pointerEvents: 'none',
              }}
            />
          </AbsoluteFill>
        ) : (
          <EditorialHtmlScene
            spec={{
              kind: 'doc-nautical-map',
              kicker: sanitizeOnScreenBadge(scene.displayBadge) || '纪实档案',
              headline: sanitizeOnScreenBadge(scene.displayBadge) || storyboardTitle.slice(0, 12),
            }}
            pillar={pillar}
            title={storyboardTitle}
            isVertical={isVertical}
            stylePreset={stylePreset}
          />
        )}
      </AbsoluteFill>

      {hasTwist && (
        <TwistOverlayFX
          effect={twistEffect}
          pillar={pillar}
          accent={accent}
          frame={frame}
          fps={fps}
          isVertical={isVertical}
          twistLabel={undefined}
          impactHeadline={undefined}
          flashOpacity={twist.flashOpacity}
          suppressHeadline
        />
      )}
    </AbsoluteFill>
  );
};

/**
 * 轨道 2：严格非重叠 HUD & 字幕层（每镜独占 [hardStartFrame, hardStartFrame + hardDurationFrames)，
 * 零帧重叠，至多 0.1s 透明度淡入，彻底消灭 01:20/01:28 双图层标题/角标/字幕叠糊穿帮！）
 */
const NonOverlappingHudLayer: React.FC<{
  scene: SceneItem;
  pillar: PillarId;
  isVertical: boolean;
  silenceFrames: number;
  hardDurationFrames: number;
}> = ({ scene, pillar, isVertical, silenceFrames, hardDurationFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const accent = ACCENTS[pillar];
  const isHistory = pillar === 'huaxia-history';
  const badge = sanitizeOnScreenBadge(scene.displayBadge);

  const badgeFadeIn = interpolate(
    frame,
    [0, Math.max(2, Math.round(fps * 0.1))],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const fontSerif = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 35 }}>
      {/* 仅展示 <=8 字真实史实角标（年份/地名/器物名），严格避开顶部 12% 与右侧 18% 抖音互动区 */}
      {badge && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? 236 : 74,
            left: isVertical ? 58 : 80,
            right: isVertical ? 200 : 120,
            opacity: badgeFadeIn,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: isVertical ? '8px 18px' : '6px 16px',
              borderRadius: 8,
              background: 'rgba(8, 13, 24, 0.72)',
              borderLeft: `3px solid ${accent}`,
              borderTop: '1px solid rgba(212, 163, 83, 0.28)',
              borderRight: '1px solid rgba(212, 163, 83, 0.18)',
              borderBottom: '1px solid rgba(212, 163, 83, 0.18)',
              boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)',
            }}
          >
            <span
              style={{
                color: '#efe6d1',
                fontSize: isVertical ? 26 : 22,
                fontWeight: 700,
                letterSpacing: isHistory ? 3 : 1.5,
                fontFamily: fontSerif,
                whiteSpace: 'nowrap',
              }}
            >
              {badge}
            </span>
          </div>
        </div>
      )}

      {/* 严守 9:16 安全区的短字幕轨（绝不与上下镜重叠，自动适配浅米白 Vox 背景反色） */}
      <SubtitleOverlay
        scene={scene}
        pillar={pillar}
        isVertical={isVertical}
        silenceFrames={silenceFrames}
        speechDurationFrames={Math.max(1, hardDurationFrames - silenceFrames)}
        visualTone={scene.editorialSpec?.visualTone}
      />
    </AbsoluteFill>
  );
};

export const CinemaMasterTemplate: React.FC<{ storyboard: VideoStoryboard }> = ({ storyboard }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const timeline = computeTimeline(storyboard);
  const pillar = storyboard.templateId;
  const stylePreset: DocumentaryStylePreset | undefined = storyboard.stylePreset;
  const productionMode: ProductionMode = storyboard.productionMode ?? 'hybrid-editorial';
  const accent = ACCENTS[pillar];
  const isHistory = pillar === 'huaxia-history';
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  /**
   * 轨道 3：智能 BGM 情绪曲线 + 人声闪避（Sidechain Ducking -15dB）+ 骤停留白自动拉低至 0.015
   */
  const bgmVolume = (f: number): number => {
    const sec = f / fps;
    const fadeInFrames = Math.round(fps * 0.6);
    if (f < fadeInFrames) {
      return interpolate(f, [0, fadeInFrames], [0.02, 0.16], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    }
    if (f > timeline.totalFrames - timeline.outroFrames) {
      return interpolate(
        f,
        [timeline.totalFrames - timeline.outroFrames, timeline.totalFrames],
        [0.18, 0.01],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
    }

    // 1. 检查当前是否正处于某个镜头的「骤停留白窗口」（silenceBeforeSec >= 0.35s）→ 将 BGM 抽空至近静音！
    let inDramaticPause = false;
    let inActiveSpeech = false;
    let currentEmotion = 3;
    for (const item of timeline.scenes) {
      if (f >= item.hardStartFrame && f < item.hardStartFrame + item.hardDurationFrames) {
        currentEmotion = item.scene.emotionLevel ?? 3;
        if (item.silenceFrames >= Math.round(0.3 * fps) && f < item.hardStartFrame + item.silenceFrames) {
          inDramaticPause = true;
        } else if (f >= item.hardStartFrame + item.silenceFrames) {
          inActiveSpeech = true;
        }
        break;
      }
    }

    if (inDramaticPause) {
      return 0.014; // 戏剧性骤停抽空留白！
    }

    // 2. 结合 bgmArc 情绪强度曲线计算目标电平
    let arcIntensity = currentEmotion >= 5 ? 0.85 : currentEmotion >= 4 ? 0.68 : 0.52;
    if (storyboard.bgmArc && storyboard.bgmArc.length > 0) {
      const seg = storyboard.bgmArc.find((a) => sec >= a.start_sec && sec <= a.end_sec);
      if (seg) arcIntensity = seg.intensity;
    }

    // 3. 人声活跃期自动闪避（Sidechain Ducking，压低约 14~16 dB 确保旁白绝对清晰）
    const baseLevel = 0.06 + arcIntensity * 0.14;
    return inActiveSpeech ? Number((baseLevel * 0.52).toFixed(3)) : Number(baseLevel.toFixed(3));
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#070b14', overflow: 'hidden' }}>
      {/* 音频轨 A：纪录片原声配乐（带 Sidechain Ducking 与骤停留白抽空） */}
      {storyboard.bgmUrl && <Audio src={storyboard.bgmUrl} volume={bgmVolume} loop />}

      {/* 视觉轨 1：纯背景视觉层（允许 0.22s 柔和叠化，不含文字） */}
      {timeline.scenes.map(({ scene, index, startFrame, durationFrames }) => (
        <Sequence key={`bg-${scene.id}`} from={startFrame} durationInFrames={durationFrames}>
          <BackgroundVisualShot
            scene={scene}
            sceneIndex={index}
            pillar={pillar}
            stylePreset={stylePreset}
            productionMode={productionMode}
            storyboardTitle={storyboard.title}
            durationFrames={durationFrames}
            isVertical={isVertical}
          />
        </Sequence>
      ))}

      {/* 视觉轨 2 + 音频轨 B/C：严格非重叠硬切 HUD/角标/字幕 + 精准对齐的人声与环境 SFX */}
      {timeline.scenes.map(({ scene, hardStartFrame, hardDurationFrames, silenceFrames }) => (
        <Sequence key={`hud-${scene.id}`} from={hardStartFrame} durationInFrames={hardDurationFrames}>
          {/* 旁白人声轨：严格在骤停留白（silenceFrames）结束后精准起声 */}
          {scene.audioUrl && (
            <Sequence from={silenceFrames} durationInFrames={Math.max(1, hardDurationFrames - silenceFrames)}>
              <Audio
                src={scene.audioUrl}
                volume={(lf) => {
                  const speechLen = Math.max(1, hardDurationFrames - silenceFrames);
                  const fi = interpolate(lf, [0, Math.max(2, Math.round(fps * 0.05))], [0, 1], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  });
                  const fo = interpolate(
                    lf,
                    [Math.max(3, speechLen - Math.round(fps * 0.08)), speechLen],
                    [1, 0],
                    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
                  );
                  return fi * fo;
                }}
              />
            </Sequence>
          )}

          {/* 环境与转场 SFX 音效轨（v6.0 极克制低电平 0.11，仅在全片 3~4 个转折镜触发，绝不抢人声） */}
          {scene.sfxUrl && (
            <Sequence from={0} durationInFrames={Math.min(hardDurationFrames, Math.round(fps * 1.1))}>
              <Audio
                src={scene.sfxUrl}
                volume={(lf) => {
                  const sfxLen = Math.min(hardDurationFrames, Math.round(fps * 1.1));
                  const fi = interpolate(lf, [0, Math.max(2, Math.round(fps * 0.06))], [0, 0.11], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  });
                  const fo = interpolate(
                    lf,
                    [Math.max(3, sfxLen - Math.round(fps * 0.25)), sfxLen],
                    [0.11, 0],
                    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
                  );
                  return Math.min(fi, fo);
                }}
              />
            </Sequence>
          )}

          <NonOverlappingHudLayer
            scene={scene}
            pillar={pillar}
            isVertical={isVertical}
            silenceFrames={silenceFrames}
            hardDurationFrames={hardDurationFrames}
          />
        </Sequence>
      ))}

      {/* 克制片尾落版（无截断、安全区内居中） */}
      <Sequence
        from={timeline.totalFrames - timeline.outroFrames}
        durationInFrames={timeline.outroFrames}
      >
        <AbsoluteFill
          style={{
            backgroundColor: '#070b14',
            justifyContent: 'center',
            alignItems: 'center',
            padding: isVertical ? '0 88px 180px 58px' : '0 160px',
            textAlign: 'center',
            zIndex: 45,
          }}
        >
          <div
            style={{
              width: 96,
              height: 2,
              background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
              marginBottom: 22,
            }}
          />
          <div
            style={{
              color: '#f5f2eb',
              fontSize: isVertical ? 42 : 42,
              fontWeight: 800,
              letterSpacing: isHistory ? 4 : 2,
              lineHeight: 1.32,
              fontFamily: titleFont,
            }}
          >
            {(storyboard.outroTitle || storyboard.coverTitle || storyboard.title).replace(/…+|\.{2,}$/g, '')}
          </div>
          {storyboard.outroCta && (
            <div
              style={{
                marginTop: 18,
                color: '#d4a353',
                fontSize: isVertical ? 24 : 22,
                letterSpacing: 1.2,
                lineHeight: 1.45,
                maxWidth: isVertical ? 760 : 1100,
                fontFamily: '"Microsoft YaHei UI", sans-serif',
              }}
            >
              {storyboard.outroCta.replace(/…+|\.{2,}$/g, '')}
            </div>
          )}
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
