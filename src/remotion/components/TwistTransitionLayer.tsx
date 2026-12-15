import React from 'react';
import { AbsoluteFill, interpolate, spring } from 'remotion';
import type { PillarId, TwistEffectType } from '../../shared/types';
import { getTwistIntroFrames } from '../utils/timing';

export interface TwistTransformState {
  scaleBoost: number;
  translateX: number;
  translateY: number;
  shakeX: number;
  shakeY: number;
  clipPath?: string;
  extraFilter: string;
  flashOpacity: number;
  progress: number;
}

/**
 * 确定性、30/60fps 自适应的 7 大电影级画面转场计算（克制高级，零廉价闪烁）
 */
export function computeTwistTransforms(
  effect: TwistEffectType,
  frame: number,
  fps: number,
  isVertical: boolean
): TwistTransformState {
  const introFrames = getTwistIntroFrames(fps);
  if (effect === 'smooth-cut' || frame > introFrames + Math.round(fps * 0.25)) {
    return {
      scaleBoost: 1,
      translateX: 0,
      translateY: 0,
      shakeX: 0,
      shakeY: 0,
      extraFilter: '',
      flashOpacity: 0,
      progress: 1,
    };
  }

  const sp = spring({
    frame,
    fps,
    config:
      effect === 'hyper-warp' || effect === 'split-slam'
        ? { damping: 16, stiffness: 160, mass: 0.75 }
        : { damping: 20, stiffness: 130, mass: 0.85 },
  });
  const p = Math.max(0, Math.min(1, frame / introFrames));
  const sec = frame / fps;

  // 极其克制的镜头微震（仅前 0.22s，不晕眩）
  const shakeAmp = sec < 0.22 ? (1 - sec / 0.22) * (effect === 'glitch-rip' ? 8 : 5) : 0;
  const shakeX = Math.sin(sec * 82) * shakeAmp;
  const shakeY = Math.cos(sec * 105) * shakeAmp * 0.65;

  if (effect === 'glitch-rip') {
    const cutTop = interpolate(sp, [0, 1], [104, -4]);
    const cutBot = interpolate(sp, [0, 1], [122, -4]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.09, 1]),
      translateX: sec < 0.16 ? (frame % 2 === 0 ? -10 : 8) : 0,
      translateY: 0,
      shakeX,
      shakeY,
      clipPath: frame < introFrames ? `polygon(${cutTop}% 0%, 100% 0%, 100% 100%, ${cutBot}% 100%)` : undefined,
      extraFilter: sec < 0.18 ? 'contrast(1.2)' : '',
      flashOpacity: interpolate(sec, [0, 0.08, 0.24], [0.22, 0.12, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'split-slam') {
    const slide = interpolate(sp, [0, 1], [65, 0]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.08, 1]),
      translateX: isVertical ? 0 : slide,
      translateY: isVertical ? slide : 0,
      shakeX,
      shakeY,
      clipPath:
        frame < introFrames
          ? isVertical
            ? `inset(${Math.max(0, 50 - sp * 50)}% 0% ${Math.max(0, 50 - sp * 50)}% 0%)`
            : `inset(0% ${Math.max(0, 50 - sp * 50)}% 0% ${Math.max(0, 50 - sp * 50)}%)`
          : undefined,
      extraFilter: '',
      flashOpacity: interpolate(sec, [0, 0.1, 0.26], [0.24, 0.1, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'ink-bleed') {
    const radius = interpolate(sp, [0, 1], [6, 118]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.06, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: 0,
      shakeY: 0,
      clipPath: frame < introFrames ? `circle(${radius}% at 50% 48%)` : undefined,
      extraFilter: '',
      flashOpacity: interpolate(sec, [0, 0.12, 0.3], [0.14, 0.08, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'golden-portal') {
    const radius = interpolate(sp, [0, 1], [8, 122]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.24, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 0.4,
      shakeY: shakeY * 0.4,
      clipPath: frame < introFrames ? `ellipse(${radius}% ${radius * 1.15}% at 50% 50%)` : undefined,
      extraFilter: sec < 0.2 ? 'brightness(1.12)' : '',
      flashOpacity: interpolate(sec, [0, 0.1, 0.32], [0.26, 0.12, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'hologram-scan') {
    const revealPct = interpolate(sp, [0, 1], [0, 100]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.05, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: 0,
      shakeY: 0,
      clipPath: frame < introFrames ? `inset(0% 0% ${Math.max(0, 100 - revealPct)}% 0%)` : undefined,
      extraFilter: '',
      flashOpacity: interpolate(sec, [0, 0.1, 0.26], [0.16, 0.08, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'hyper-warp') {
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.32, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 0.6,
      shakeY: shakeY * 0.6,
      extraFilter: sec < 0.18 ? 'brightness(1.14)' : '',
      flashOpacity: interpolate(sec, [0, 0.08, 0.25], [0.3, 0.14, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  // shatter-reveal
  return {
    scaleBoost: interpolate(sp, [0, 1], [1.1, 1]),
    translateX: 0,
    translateY: interpolate(sp, [0, 1], [-16, 0]),
    shakeX: 0,
    shakeY: 0,
    extraFilter: '',
    flashOpacity: interpolate(sec, [0, 0.1, 0.26], [0.18, 0.08, 0], { extrapolateRight: 'clamp' }),
    progress: p,
  };
}

interface TwistOverlayFXProps {
  effect: TwistEffectType;
  pillar: PillarId;
  accent: string;
  frame: number;
  fps: number;
  isVertical: boolean;
  twistLabel?: string;
  impactHeadline?: string;
  flashOpacity: number;
  suppressHeadline?: boolean;
}

/**
 * 百万粉大 V 克制高级转场叠层（无廉价闪电表情符号，柔和光束与编辑部章节点标）
 */
export const TwistOverlayFX: React.FC<TwistOverlayFXProps> = ({
  effect,
  pillar,
  accent,
  frame,
  fps,
  isVertical,
  twistLabel,
  impactHeadline,
  flashOpacity,
  suppressHeadline,
}) => {
  const introFrames = getTwistIntroFrames(fps);
  const sp = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 145 },
  });
  const fxAlpha = interpolate(frame, [0, 3, introFrames - 2, introFrames + 4], [0.9, 1, 0.5, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const isHistory = pillar === 'huaxia-history';
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  const headlineDur = Math.round(fps * 0.85);
  const headlineOpacity =
    !suppressHeadline && impactHeadline && frame < headlineDur
      ? interpolate(frame, [0, Math.round(fps * 0.1), Math.round(fps * 0.55), headlineDur], [0, 1, 1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;
  const headlineScale = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 165 },
  });

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 28, overflow: 'hidden' }}>
      {effect === 'glitch-rip' && fxAlpha > 0.01 && (
        <div
          style={{
            position: 'absolute',
            top: '-15%',
            bottom: '-15%',
            left: `${interpolate(sp, [0, 1], [106, -10])}%`,
            width: 6,
            transform: 'rotate(14deg)',
            background: `linear-gradient(180deg, transparent, #38bdf8, #ffffff, ${accent}, transparent)`,
            boxShadow: `0 0 28px ${accent}`,
            opacity: fxAlpha,
          }}
        />
      )}

      {effect === 'split-slam' && fxAlpha > 0.01 && (
        <div
          style={{
            position: 'absolute',
            ...(isVertical
              ? { top: '50%', left: 0, right: 0, height: 4, transform: 'translateY(-50%)' }
              : { left: '50%', top: 0, bottom: 0, width: 4, transform: 'translateX(-50%)' }),
            background: `linear-gradient(${isVertical ? '90deg' : '180deg'}, transparent, ${accent}, #ffffff, ${accent}, transparent)`,
            boxShadow: `0 0 32px ${accent}`,
            opacity: fxAlpha,
          }}
        />
      )}

      {effect === 'ink-bleed' && fxAlpha > 0.01 && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '48%',
            width: `${interpolate(sp, [0, 1], [16, 175])}%`,
            aspectRatio: '1 / 1',
            transform: 'translate(-50%, -50%)',
            borderRadius: '48% 52% 46% 54% / 52% 47% 53% 48%',
            border: '4px solid rgba(251, 191, 36, 0.65)',
            boxShadow: 'inset 0 0 42px rgba(217, 119, 6, 0.32), 0 0 42px rgba(251, 191, 36, 0.45)',
            opacity: fxAlpha,
          }}
        />
      )}

      {(effect === 'golden-portal' || effect === 'hyper-warp') && fxAlpha > 0.01 && (
        <>
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: fxAlpha * 0.72 }}
          >
            {Array.from({ length: 20 }).map((_, i) => {
              const angle = (i / 20) * Math.PI * 2;
              const inner = 140 + sp * 320;
              const outer = 680;
              return (
                <line
                  key={i}
                  x1={500 + Math.cos(angle) * inner}
                  y1={500 + Math.sin(angle) * inner}
                  x2={500 + Math.cos(angle) * outer}
                  y2={500 + Math.sin(angle) * outer}
                  stroke={effect === 'golden-portal' ? '#fde68a' : '#7dd3fc'}
                  strokeWidth={i % 3 === 0 ? 3 : 1.5}
                  strokeLinecap="round"
                  opacity={0.4 + (i % 4) * 0.12}
                />
              );
            })}
          </svg>
          <div
            style={{
              position: 'absolute',
              top: '48%',
              left: '-10%',
              right: '-10%',
              height: 8,
              background: `linear-gradient(90deg, transparent, ${accent}, #ffffff, ${accent}, transparent)`,
              filter: 'blur(4px)',
              opacity: fxAlpha * 0.85,
            }}
          />
        </>
      )}

      {effect === 'hologram-scan' && fxAlpha > 0.01 && (
        <div
          style={{
            position: 'absolute',
            top: `${interpolate(sp, [0, 1], [0, 102])}%`,
            left: 0,
            right: 0,
            height: 5,
            background: 'linear-gradient(90deg, transparent, #38bdf8, #ffffff, #38bdf8, transparent)',
            boxShadow: '0 0 26px #38bdf8',
            opacity: fxAlpha,
          }}
        />
      )}

      {effect === 'shatter-reveal' && fxAlpha > 0.01 && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
          {Array.from({ length: 6 }).map((_, idx) => {
            const sliceSp = spring({
              frame: Math.max(0, frame - Math.round(idx * fps * 0.045)),
              fps,
              config: { damping: 18, stiffness: 165 },
            });
            const coverHeight = Math.max(0, (1 - sliceSp) * 100);
            return (
              <div key={idx} style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    ...(idx % 2 === 0 ? { top: 0 } : { bottom: 0 }),
                    height: `${coverHeight}%`,
                    background: '#05060b',
                    borderBottom: idx % 2 === 0 ? `2px solid ${accent}` : undefined,
                    borderTop: idx % 2 === 1 ? `2px solid ${accent}` : undefined,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {flashOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            background:
              effect === 'golden-portal' || effect === 'ink-bleed'
                ? 'radial-gradient(circle, rgba(254,243,199,0.72), rgba(245,158,11,0.18))'
                : 'radial-gradient(circle, rgba(255,255,255,0.7), rgba(186,230,253,0.16))',
            opacity: flashOpacity,
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* 克制编辑部章节点标（仅在实拍转折时短暂浮现；全屏 HTML 场景自带刊头时不重复叠加） */}
      {headlineOpacity > 0.01 && impactHeadline && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? '33%' : '36%',
            left: isVertical ? 64 : 160,
            right: isVertical ? 64 : 160,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity: headlineOpacity,
            transform: `scale(${interpolate(headlineScale, [0, 1], [1.14, 1])})`,
          }}
        >
          {twistLabel && (
            <div
              style={{
                padding: '5px 18px',
                marginBottom: 12,
                borderRadius: 6,
                background: 'rgba(6, 8, 14, 0.82)',
                border: `1.5px solid ${accent}`,
                color: '#fde68a',
                fontSize: isVertical ? 21 : 18,
                fontWeight: 700,
                letterSpacing: 4,
                fontFamily: titleFont,
              }}
            >
              {twistLabel}
            </div>
          )}
          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 68 : 62,
              fontWeight: 900,
              letterSpacing: isHistory ? 8 : 4,
              textAlign: 'center',
              fontFamily: titleFont,
              textShadow: '0 6px 28px rgba(0,0,0,0.95)',
              padding: '4px 20px',
            }}
          >
            {impactHeadline}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
