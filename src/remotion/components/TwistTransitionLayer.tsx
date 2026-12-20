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
 * 30/60fps 自适应的高冲击院线级转折动效计算（强张力、弹性回弹、视觉爆点拉满）
 */
export function computeTwistTransforms(
  effect: TwistEffectType,
  frame: number,
  fps: number,
  isVertical: boolean
): TwistTransformState {
  const introFrames = getTwistIntroFrames(fps);
  if (effect === 'smooth-cut' || frame > introFrames + Math.round(fps * 0.3)) {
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
        ? { damping: 14, stiffness: 175, mass: 0.72 }
        : { damping: 17, stiffness: 145, mass: 0.8 },
  });
  const p = Math.max(0, Math.min(1, frame / introFrames));
  const sec = frame / fps;

  // 富有力量感的撞击微震（前 0.28s 指数衰减，制造电影级转折冲击感）
  const shakeAmp =
    sec < 0.28
      ? Math.pow(1 - sec / 0.28, 1.5) *
        (effect === 'glitch-rip' || effect === 'hyper-warp' ? 14 : effect === 'split-slam' ? 11 : 6)
      : 0;
  const shakeX = Math.sin(sec * 94) * shakeAmp;
  const shakeY = Math.cos(sec * 118) * shakeAmp * 0.7;

  if (effect === 'glitch-rip') {
    const cutTop = interpolate(sp, [0, 1], [108, -6]);
    const cutBot = interpolate(sp, [0, 1], [130, -6]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.16, 1]),
      translateX: sec < 0.2 ? (frame % 2 === 0 ? -16 : 12) : 0,
      translateY: 0,
      shakeX,
      shakeY,
      clipPath: frame < introFrames ? `polygon(${cutTop}% 0%, 100% 0%, 100% 100%, ${cutBot}% 100%)` : undefined,
      extraFilter: sec < 0.22 ? 'contrast(1.28) saturate(1.22)' : '',
      flashOpacity: interpolate(sec, [0, 0.08, 0.28], [0.34, 0.16, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'split-slam') {
    const slide = interpolate(sp, [0, 1], [90, 0]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.14, 1]),
      translateX: isVertical ? 0 : slide,
      translateY: isVertical ? slide : 0,
      shakeX,
      shakeY,
      clipPath:
        frame < introFrames
          ? isVertical
            ? `inset(${Math.max(0, 50 - sp * 52)}% 0% ${Math.max(0, 50 - sp * 52)}% 0%)`
            : `inset(0% ${Math.max(0, 50 - sp * 52)}% 0% ${Math.max(0, 50 - sp * 52)}%)`
          : undefined,
      extraFilter: sec < 0.16 ? 'brightness(1.16) contrast(1.12)' : '',
      flashOpacity: interpolate(sec, [0, 0.1, 0.28], [0.36, 0.14, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'ink-bleed') {
    const radius = interpolate(sp, [0, 1], [4, 125]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.12, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: 0,
      shakeY: 0,
      clipPath: frame < introFrames ? `circle(${radius}% at 50% 48%)` : undefined,
      extraFilter: sec < 0.22 ? 'contrast(1.12) saturate(1.15)' : '',
      flashOpacity: interpolate(sec, [0, 0.12, 0.34], [0.24, 0.12, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'golden-portal') {
    const radius = interpolate(sp, [0, 1], [5, 130]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.34, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 0.5,
      shakeY: shakeY * 0.5,
      clipPath: frame < introFrames ? `ellipse(${radius}% ${radius * 1.18}% at 50% 50%)` : undefined,
      extraFilter: sec < 0.24 ? 'brightness(1.22) saturate(1.18)' : '',
      flashOpacity: interpolate(sec, [0, 0.1, 0.36], [0.38, 0.18, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'hologram-scan') {
    const revealPct = interpolate(sp, [0, 1], [0, 102]);
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.09, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: 0,
      shakeY: 0,
      clipPath: frame < introFrames ? `inset(0% 0% ${Math.max(0, 100 - revealPct)}% 0%)` : undefined,
      extraFilter: sec < 0.2 ? 'brightness(1.12) contrast(1.14)' : '',
      flashOpacity: interpolate(sec, [0, 0.1, 0.28], [0.24, 0.1, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  if (effect === 'hyper-warp') {
    return {
      scaleBoost: interpolate(sp, [0, 1], [1.42, 1]),
      translateX: 0,
      translateY: 0,
      shakeX: shakeX * 0.7,
      shakeY: shakeY * 0.7,
      extraFilter: sec < 0.22 ? 'brightness(1.24) contrast(1.18)' : '',
      flashOpacity: interpolate(sec, [0, 0.08, 0.3], [0.42, 0.18, 0], { extrapolateRight: 'clamp' }),
      progress: p,
    };
  }

  // shatter-reveal
  return {
    scaleBoost: interpolate(sp, [0, 1], [1.14, 1]),
    translateX: 0,
    translateY: interpolate(sp, [0, 1], [-22, 0]),
    shakeX: shakeX * 0.35,
    shakeY: shakeY * 0.35,
    extraFilter: sec < 0.18 ? 'contrast(1.12)' : '',
    flashOpacity: interpolate(sec, [0, 0.1, 0.28], [0.28, 0.12, 0], { extrapolateRight: 'clamp' }),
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
 * 高冲击院线级转折叠层（光刀、棱镜色散、激光扫描、冲击波光环、电影百叶窗与章节点标）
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
    config: { damping: 16, stiffness: 155 },
  });
  const fxAlpha = interpolate(frame, [0, 3, introFrames - 2, introFrames + 6], [0.95, 1, 0.55, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const isHistory = pillar === 'huaxia-history';
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  const headlineDur = Math.round(fps * 1.05);
  const headlineOpacity =
    !suppressHeadline && impactHeadline && frame < headlineDur
      ? interpolate(frame, [0, Math.round(fps * 0.12), Math.round(fps * 0.72), headlineDur], [0, 1, 1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;
  const headlineScale = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 180 },
  });

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 28, overflow: 'hidden' }}>
      {/* 1. 棱镜裂变斜切光刃（青/白/金三色棱镜折射 + 扫描残影） */}
      {effect === 'glitch-rip' && fxAlpha > 0.01 && (
        <>
          <div
            style={{
              position: 'absolute',
              top: '-18%',
              bottom: '-18%',
              left: `${interpolate(sp, [0, 1], [112, -14])}%`,
              width: 14,
              transform: 'rotate(14deg)',
              background: `linear-gradient(180deg, transparent, #38bdf8, #ffffff, ${accent}, transparent)`,
              boxShadow: `0 0 42px ${accent}, 0 0 80px #38bdf8`,
              opacity: fxAlpha,
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: '-18%',
              bottom: '-18%',
              left: `${interpolate(sp, [0, 1], [118, -8])}%`,
              width: 4,
              transform: 'rotate(14deg)',
              background: 'linear-gradient(180deg, transparent, #f43f5e, #fde68a, transparent)',
              boxShadow: '0 0 24px #f43f5e',
              opacity: fxAlpha * 0.85,
            }}
          />
        </>
      )}

      {/* 2. 双刃中分电影幕门撞击（从中心炸开双道发光刀锋） */}
      {effect === 'split-slam' && fxAlpha > 0.01 && (
        <>
          {[1, -1].map((dir) => {
            const offsetPct = interpolate(sp, [0, 1], [0, 54]) * dir;
            return (
              <div
                key={dir}
                style={{
                  position: 'absolute',
                  ...(isVertical
                    ? { top: `${50 + offsetPct}%`, left: 0, right: 0, height: 6, transform: 'translateY(-50%)' }
                    : { left: `${50 + offsetPct}%`, top: 0, bottom: 0, width: 6, transform: 'translateX(-50%)' }),
                  background: `linear-gradient(${isVertical ? '90deg' : '180deg'}, transparent, ${accent}, #ffffff, ${accent}, transparent)`,
                  boxShadow: `0 0 38px ${accent}, 0 0 70px ${accent}`,
                  opacity: fxAlpha,
                }}
              />
            );
          })}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              width: `${interpolate(sp, [0, 1], [10, 130])}%`,
              height: isVertical ? 26 : 18,
              transform: 'translate(-50%, -50%)',
              background: `radial-gradient(ellipse at center, rgba(255,255,255,0.9), ${accent}66 45%, transparent 75%)`,
              filter: 'blur(8px)',
              opacity: fxAlpha * 0.85,
            }}
          />
        </>
      )}

      {/* 3. 双层鎏金水墨扩散涟漪 */}
      {effect === 'ink-bleed' && fxAlpha > 0.01 && (
        <>
          {[0, 0.14].map((delayRatio, idx) => {
            const ringSp = Math.max(0, Math.min(1, (sp - delayRatio) / (1 - delayRatio)));
            return (
              <div
                key={idx}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '48%',
                  width: `${interpolate(ringSp, [0, 1], [12, 185])}%`,
                  aspectRatio: '1 / 1',
                  transform: 'translate(-50%, -50%)',
                  borderRadius: '47% 53% 45% 55% / 53% 46% 54% 47%',
                  border: `${idx === 0 ? 5 : 2.5}px solid rgba(251, 191, 36, ${idx === 0 ? 0.82 : 0.48})`,
                  boxShadow:
                    idx === 0
                      ? 'inset 0 0 56px rgba(217, 119, 6, 0.36), 0 0 56px rgba(251, 191, 36, 0.58)'
                      : '0 0 30px rgba(251, 191, 36, 0.35)',
                  opacity: fxAlpha,
                }}
              />
            );
          })}
        </>
      )}

      {/* 4. 时空曲率脉冲 & 鎏金星门（32道极速放射光束 + 三重冲击波光环 + 变形宽银幕光晕） */}
      {(effect === 'golden-portal' || effect === 'hyper-warp') && fxAlpha > 0.01 && (
        <>
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: fxAlpha * 0.85 }}
          >
            {Array.from({ length: 32 }).map((_, i) => {
              const angle = (i / 32) * Math.PI * 2;
              const inner = 90 + sp * 390;
              const outer = 720;
              return (
                <line
                  key={i}
                  x1={500 + Math.cos(angle) * inner}
                  y1={500 + Math.sin(angle) * inner}
                  x2={500 + Math.cos(angle) * outer}
                  y2={500 + Math.sin(angle) * outer}
                  stroke={effect === 'golden-portal' ? '#fde68a' : i % 2 === 0 ? '#7dd3fc' : '#ffffff'}
                  strokeWidth={i % 4 === 0 ? 4 : i % 2 === 0 ? 2.2 : 1.2}
                  strokeLinecap="round"
                  opacity={0.45 + (i % 4) * 0.14}
                />
              );
            })}
            {[0, 0.18, 0.35].map((delay, idx) => {
              const rSp = Math.max(0, Math.min(1, (sp - delay) / (1 - delay)));
              return (
                <circle
                  key={`ring-${idx}`}
                  cx={500}
                  cy={500}
                  r={40 + rSp * 540}
                  fill="none"
                  stroke={effect === 'golden-portal' ? '#fbbf24' : '#38bdf8'}
                  strokeWidth={idx === 0 ? 5 : 2.5}
                  opacity={(1 - rSp * 0.5) * 0.72}
                />
              );
            })}
          </svg>
          <div
            style={{
              position: 'absolute',
              top: '48%',
              left: '-12%',
              right: '-12%',
              height: 14,
              background: `linear-gradient(90deg, transparent, ${accent}, #ffffff, ${accent}, transparent)`,
              filter: 'blur(5px)',
              opacity: fxAlpha * 0.95,
            }}
          />
        </>
      )}

      {/* 5. 全息激光扫描（发光激光刃 + 半透明荧光余晖带 + 四角瞄准框闪现） */}
      {effect === 'hologram-scan' && fxAlpha > 0.01 && (
        <>
          <div
            style={{
              position: 'absolute',
              top: `${Math.max(0, interpolate(sp, [0, 1], [-14, 92]))}%`,
              left: 0,
              right: 0,
              height: '14%',
              background: `linear-gradient(180deg, transparent, ${accent}38 82%, #ffffffcc 100%)`,
              opacity: fxAlpha,
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: `${interpolate(sp, [0, 1], [0, 106])}%`,
              left: 0,
              right: 0,
              height: 6,
              background: `linear-gradient(90deg, transparent, ${accent}, #ffffff, ${accent}, transparent)`,
              boxShadow: `0 0 36px ${accent}, 0 0 64px #ffffff`,
              opacity: fxAlpha,
            }}
          />
        </>
      )}

      {/* 6. 八瓣电影金属百叶窗交错爆裂展开 */}
      {effect === 'shatter-reveal' && fxAlpha > 0.01 && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
          {Array.from({ length: 8 }).map((_, idx) => {
            const sliceSp = spring({
              frame: Math.max(0, frame - Math.round(idx * fps * 0.032)),
              fps,
              config: { damping: 16, stiffness: 175 },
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
                    background: 'linear-gradient(180deg, #060812, #0f172a)',
                    borderBottom: idx % 2 === 0 ? `3px solid ${accent}` : undefined,
                    borderTop: idx % 2 === 1 ? `3px solid ${accent}` : undefined,
                    boxShadow: `0 0 22px ${accent}88`,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* 能量闪白光晕 */}
      {flashOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            background:
              effect === 'golden-portal' || effect === 'ink-bleed'
                ? 'radial-gradient(circle, rgba(254,243,199,0.82), rgba(245,158,11,0.22))'
                : 'radial-gradient(circle, rgba(255,255,255,0.82), rgba(56,189,248,0.22))',
            opacity: flashOpacity,
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* 转折爆点大字冲击卡（带发光对称翼线，仅在实拍镜头转折瞬间炸裂浮现） */}
      {headlineOpacity > 0.01 && impactHeadline && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? '31%' : '35%',
            left: isVertical ? 56 : 150,
            right: isVertical ? 56 : 150,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity: headlineOpacity,
            transform: `scale(${interpolate(headlineScale, [0, 1], [1.22, 1])})`,
          }}
        >
          {twistLabel && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 14 }}>
              <div
                style={{
                  width: interpolate(headlineScale, [0, 1], [0, isVertical ? 90 : 120]),
                  height: 2,
                  background: `linear-gradient(90deg, transparent, ${accent})`,
                }}
              />
              <div
                style={{
                  padding: '6px 20px',
                  borderRadius: 999,
                  background: 'rgba(6, 10, 18, 0.88)',
                  border: `1.5px solid ${accent}`,
                  boxShadow: `0 0 26px ${accent}55`,
                  color: '#fde68a',
                  fontSize: isVertical ? 22 : 19,
                  fontWeight: 800,
                  letterSpacing: 5,
                  fontFamily: titleFont,
                }}
              >
                {twistLabel}
              </div>
              <div
                style={{
                  width: interpolate(headlineScale, [0, 1], [0, isVertical ? 90 : 120]),
                  height: 2,
                  background: `linear-gradient(90deg, ${accent}, transparent)`,
                }}
              />
            </div>
          )}
          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 72 : 66,
              fontWeight: 900,
              letterSpacing: isHistory ? 8 : 4,
              textAlign: 'center',
              fontFamily: titleFont,
              textShadow: `0 6px 32px rgba(0,0,0,0.96), 0 0 40px ${accent}55`,
              padding: '6px 24px',
            }}
          >
            {impactHeadline}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
