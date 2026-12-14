import React from 'react';
import { AbsoluteFill, interpolate, spring } from 'remotion';
import type { PillarId, TwistEffectType } from '../../shared/types';
import { TWIST_INTRO_FRAMES } from '../utils/timing';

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
 * 确定性、零 WebGL 重负的 7 大电影转折几何形变与遮罩计算（无独显 CPU 高速稳定渲染）
 */
export function computeTwistTransforms(
  effect: TwistEffectType,
  frame: number,
  fps: number,
  isVertical: boolean
): TwistTransformState {
  if (effect === 'smooth-cut' || frame > TWIST_INTRO_FRAMES + 6) {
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
        ? { damping: 14, stiffness: 170, mass: 0.7 }
        : { damping: 18, stiffness: 135, mass: 0.85 },
  });
  const p = Math.max(0, Math.min(1, frame / TWIST_INTRO_FRAMES));

  // 电影镜头微震（仅在前 8 帧衰减触发，绝不晕眩）
  const shakeAmp = frame < 8 ? (1 - frame / 8) * (effect === 'glitch-rip' ? 14 : 9) : 0;
  const shakeX = Math.sin(frame * 19.7) * shakeAmp;
  const shakeY = Math.cos(frame * 27.3) * shakeAmp * 0.75;

  if (effect === 'glitch-rip') {
    // 18° 斜切撕裂打开 + 高对比色偏闪击
    const cutTop = interpolate(sp, [0, 1], [105, -5]);
    const cutBot = interpolate(sp, [0, 1], [125, -5]);
    const flash = interpolate(frame, [0, 2, 7], [0.55, 0.28, 0], { extrapolateRight: 'clamp' });
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.14, 1]),
      translateX: frame < 5 ? (frame % 2 === 0 ? -18 : 14) : 0,
      translateY: 0,
      shakeX,
      shakeY,
      clipPath:
        frame < TWIST_INTRO_FRAMES
          ? `polygon(${cutTop}% 0%, 100% 0%, 100% 100%, ${cutBot}% 100%)`
          : undefined,
      extraFilter: frame < 6 ? 'contrast(1.38) saturate(1.45)' : '',
      flashOpacity: flash,
      progress: p,
    };
  }

  if (effect === 'split-slam') {
    // 竖屏上下对撞 / 横屏左右对撞
    const slide = interpolate(sp, [0, 1], [100, 0]);
    const flash = interpolate(frame, [0, 3, 9], [0.6, 0.3, 0], { extrapolateRight: 'clamp' });
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.12, 1]),
      translateX: isVertical ? 0 : slide * 1.4,
      translateY: isVertical ? slide * 1.6 : 0,
      shakeX,
      shakeY,
      clipPath:
        frame < TWIST_INTRO_FRAMES
          ? isVertical
            ? `inset(${Math.max(0, 50 - sp * 50)}% 0% ${Math.max(0, 50 - sp * 50)}% 0%)`
            : `inset(0% ${Math.max(0, 50 - sp * 50)}% 0% ${Math.max(0, 50 - sp * 50)}%)`
          : undefined,
      extraFilter: frame < 5 ? 'brightness(1.25) contrast(1.22)' : '',
      flashOpacity: flash,
      progress: p,
    };
  }

  if (effect === 'ink-bleed') {
    // 东方宣纸水墨径向晕染展开
    const radius = interpolate(sp, [0, 1], [6, 115]);
    const flash = interpolate(frame, [0, 4, 11], [0.22, 0.14, 0], { extrapolateRight: 'clamp' });
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.1, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 0.4,
      shakeY: shakeY * 0.4,
      clipPath: frame < TWIST_INTRO_FRAMES ? `circle(${radius}% at 50% 48%)` : undefined,
      extraFilter: frame < 8 ? 'sepia(0.32) contrast(1.2)' : '',
      flashOpacity: flash,
      progress: p,
    };
  }

  if (effect === 'golden-portal') {
    // 鎏金时空光门极速推进穿越
    const radius = interpolate(sp, [0, 1], [8, 120]);
    const flash = interpolate(frame, [0, 3, 12], [0.68, 0.35, 0], { extrapolateRight: 'clamp' });
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.38, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 0.6,
      shakeY: shakeY * 0.6,
      clipPath: frame < TWIST_INTRO_FRAMES ? `ellipse(${radius}% ${radius * 1.15}% at 50% 50%)` : undefined,
      extraFilter: frame < 8 ? 'brightness(1.28) saturate(1.3)' : '',
      flashOpacity: flash,
      progress: p,
    };
  }

  if (effect === 'hologram-scan') {
    // 霓虹激光线自上而下扫描实体化
    const revealPct = interpolate(sp, [0, 1], [0, 100]);
    const flash = interpolate(frame, [0, 3, 9], [0.35, 0.18, 0], { extrapolateRight: 'clamp' });
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.08, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 0.35,
      shakeY: 0,
      clipPath: frame < TWIST_INTRO_FRAMES ? `inset(0% 0% ${Math.max(0, 100 - revealPct)}% 0%)` : undefined,
      extraFilter: frame < 8 ? 'brightness(1.18) saturate(1.28)' : '',
      flashOpacity: flash,
      progress: p,
    };
  }

  if (effect === 'hyper-warp') {
    // 超光速拉镜急刹 + 冲击闪白
    const flash = interpolate(frame, [0, 2, 9], [0.78, 0.38, 0], { extrapolateRight: 'clamp' });
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.46, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 1.1,
      shakeY: shakeY * 1.1,
      extraFilter: frame < 5 ? 'brightness(1.35) contrast(1.3)' : '',
      flashOpacity: flash,
      progress: p,
    };
  }

  // shatter-reveal: 百叶切片重组（整体弹性推入 + 外层叠加 6 片交错阴影高光）
  const flash = interpolate(frame, [0, 3, 10], [0.48, 0.2, 0], { extrapolateRight: 'clamp' });
  return {
    scaleBoost: interpolate(sp, [0, 1], [1.18, 1]),
    translateX: 0,
    translateY: interpolate(sp, [0, 1], [-22, 0]),
    shakeX: shakeX * 0.55,
    shakeY: shakeY * 0.55,
    extraFilter: frame < 6 ? 'contrast(1.26) brightness(1.16)' : '',
    flashOpacity: flash,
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
}

/**
 * 转折视觉特效叠加层：激光扫线、RGB 撕裂光缝、径向速度线、百叶切片光边、以及 18 帧震撼冲击大字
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
}) => {
  const sp = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 150 },
  });
  const fxAlpha = interpolate(frame, [0, 3, TWIST_INTRO_FRAMES - 2, TWIST_INTRO_FRAMES + 4], [0.95, 1, 0.55, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const isHistory = pillar === 'huaxia-history';
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  // 冲击大字仅在转折前 22 帧闪耀退场，避免遮挡下半区电影字幕
  const headlineOpacity =
    impactHeadline && frame < 24
      ? interpolate(frame, [0, 3, 15, 23], [0, 1, 1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;
  const headlineScale = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 180 },
  });

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 28, overflow: 'hidden' }}>
      {/* 1. glitch-rip: 18° 霓虹裂痕光束 + RGB 水平故障扫描带 */}
      {effect === 'glitch-rip' && fxAlpha > 0.01 && (
        <>
          <div
            style={{
              position: 'absolute',
              top: '-15%',
              bottom: '-15%',
              left: `${interpolate(sp, [0, 1], [108, -12])}%`,
              width: 10,
              transform: 'rotate(14deg)',
              background: `linear-gradient(180deg, transparent, #22d3ee, #ffffff, ${accent}, transparent)`,
              boxShadow: `0 0 36px ${accent}, 0 0 70px #22d3ee`,
              opacity: fxAlpha,
            }}
          />
          {frame < 9 &&
            [18, 42, 67, 82].map((topPct, i) => (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  top: `${topPct + ((frame * 7 + i * 11) % 8)}%`,
                  left: 0,
                  right: 0,
                  height: i % 2 === 0 ? 10 : 5,
                  background:
                    i % 2 === 0
                      ? 'linear-gradient(90deg, rgba(239,68,68,0.55), transparent 45%, rgba(34,211,238,0.55))'
                      : 'rgba(255,255,255,0.28)',
                  transform: `translateX(${((frame + i) % 2 === 0 ? -1 : 1) * 26}px)`,
                  opacity: fxAlpha * 0.85,
                }}
              />
            ))}
        </>
      )}

      {/* 2. split-slam: 中心高能撞击光裂线 */}
      {effect === 'split-slam' && fxAlpha > 0.01 && (
        <div
          style={{
            position: 'absolute',
            ...(isVertical
              ? { top: '50%', left: 0, right: 0, height: 6, transform: 'translateY(-50%)' }
              : { left: '50%', top: 0, bottom: 0, width: 6, transform: 'translateX(-50%)' }),
            background: `linear-gradient(${isVertical ? '90deg' : '180deg'}, transparent, ${accent}, #ffffff, ${accent}, transparent)`,
            boxShadow: `0 0 42px ${accent}, 0 0 80px rgba(255,255,255,0.9)`,
            opacity: fxAlpha,
          }}
        />
      )}

      {/* 3. ink-bleed: 水墨鎏金扩散波纹光环 */}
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
            border: '6px solid rgba(251, 191, 36, 0.72)',
            boxShadow: 'inset 0 0 55px rgba(217, 119, 6, 0.45), 0 0 55px rgba(251, 191, 36, 0.6)',
            opacity: fxAlpha,
          }}
        />
      )}

      {/* 4. golden-portal / hyper-warp: 径向时空穿越光束 + 宽银幕眩光 */}
      {(effect === 'golden-portal' || effect === 'hyper-warp') && fxAlpha > 0.01 && (
        <>
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: fxAlpha * 0.85 }}
          >
            {Array.from({ length: 24 }).map((_, i) => {
              const angle = (i / 24) * Math.PI * 2;
              const inner = 120 + sp * 320;
              const outer = 680;
              const x1 = 500 + Math.cos(angle) * inner;
              const y1 = 500 + Math.sin(angle) * inner;
              const x2 = 500 + Math.cos(angle) * outer;
              const y2 = 500 + Math.sin(angle) * outer;
              return (
                <line
                  key={i}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={effect === 'golden-portal' ? '#fde68a' : '#7dd3fc'}
                  strokeWidth={i % 3 === 0 ? 4 : 2}
                  strokeLinecap="round"
                  opacity={0.45 + (i % 4) * 0.14}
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
              height: 12,
              background: `linear-gradient(90deg, transparent, ${accent}, #ffffff, ${accent}, transparent)`,
              filter: 'blur(4px)',
              opacity: fxAlpha,
            }}
          />
        </>
      )}

      {/* 5. hologram-scan: 霓虹青工程网格 + 扫屏激光束 */}
      {effect === 'hologram-scan' && fxAlpha > 0.01 && (
        <>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage:
                'linear-gradient(rgba(56,189,248,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.18) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
              opacity: fxAlpha * 0.75,
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: `${interpolate(sp, [0, 1], [0, 102])}%`,
              left: 0,
              right: 0,
              height: 8,
              background: 'linear-gradient(90deg, transparent, #38bdf8, #ffffff, #38bdf8, transparent)',
              boxShadow: '0 0 32px #38bdf8, 0 0 70px #0ea5e9',
              opacity: fxAlpha,
            }}
          />
        </>
      )}

      {/* 6. shatter-reveal: 6 条交错电影切片合拢光帘 */}
      {effect === 'shatter-reveal' && fxAlpha > 0.01 && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
          {Array.from({ length: 6 }).map((_, idx) => {
            const sliceSp = spring({
              frame: Math.max(0, frame - idx * 1.4),
              fps,
              config: { damping: 16, stiffness: 165 },
            });
            const coverHeight = Math.max(0, (1 - sliceSp) * 100);
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    ...(idx % 2 === 0 ? { top: 0 } : { bottom: 0 }),
                    height: `${coverHeight}%`,
                    background: 'linear-gradient(180deg, #040407, #0c0d14)',
                    borderBottom: idx % 2 === 0 ? `2px solid ${accent}` : undefined,
                    borderTop: idx % 2 === 1 ? `2px solid ${accent}` : undefined,
                    boxShadow: `0 0 18px ${accent}88`,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* 7. 冲击闪白（3~6 帧瞬时提亮，配合重音炸裂） */}
      {flashOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            background:
              effect === 'golden-portal' || effect === 'ink-bleed'
                ? 'radial-gradient(circle, rgba(254,243,199,0.92), rgba(245,158,11,0.35))'
                : 'radial-gradient(circle, rgba(255,255,255,0.92), rgba(186,230,253,0.28))',
            opacity: flashOpacity,
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* 8. 震撼转折冲击大字（仅在非首镜转折或强钩子前 22 帧闪现，居中偏上远离底部字幕区） */}
      {headlineOpacity > 0.01 && impactHeadline && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? '33%' : '36%',
            left: isVertical ? 56 : 160,
            right: isVertical ? 56 : 160,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity: headlineOpacity,
            transform: `scale(${interpolate(headlineScale, [0, 1], [1.28, 1])})`,
          }}
        >
          {twistLabel && (
            <div
              style={{
                padding: '5px 18px',
                marginBottom: 12,
                borderRadius: 999,
                background: 'rgba(0, 0, 0, 0.72)',
                border: `1.5px solid ${accent}`,
                color: '#fde68a',
                fontSize: isVertical ? 22 : 18,
                fontWeight: 800,
                letterSpacing: 5,
                fontFamily: titleFont,
                boxShadow: `0 0 24px ${accent}66`,
              }}
            >
              ⚡ {twistLabel}
            </div>
          )}
          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 74 : 66,
              fontWeight: 900,
              letterSpacing: isHistory ? 10 : 5,
              textAlign: 'center',
              fontFamily: titleFont,
              textShadow: `0 6px 32px rgba(0,0,0,0.98), 0 0 28px ${accent}aa`,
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
