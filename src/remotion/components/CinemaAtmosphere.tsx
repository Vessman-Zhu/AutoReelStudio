import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PillarId, VisualStyle } from '../../shared/types';

interface CinemaAtmosphereProps {
  pillar: PillarId;
  visualStyle: VisualStyle;
  totalFrames: number;
  badgeText: string;
}

const PILLAR_PALETTE: Record<
  PillarId,
  { flare: string; ember: string; accent: string; code: string }
> = {
  'huaxia-history': {
    flare: 'rgba(245, 180, 70, 0.22)',
    ember: '#fbbf24',
    accent: '#d97706',
    code: '24FPS · 2.39:1 · HUAXIA EPIC',
  },
  'china-tech': {
    flare: 'rgba(56, 189, 248, 0.24)',
    ember: '#38bdf8',
    accent: '#0ea5e9',
    code: '24FPS · IMAX GRADE · CHINA TECH',
  },
  'west-insight': {
    flare: 'rgba(239, 68, 68, 0.20)',
    ember: '#f59e0b',
    accent: '#ef4444',
    code: '24FPS · 35MM NOIR · GLOBAL REPORT',
  },
};

function formatTimecode(frame: number, fps: number): string {
  const totalSec = Math.floor(frame / fps);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  const rem = String(frame % fps).padStart(2, '0');
  return `00:${mins}:${secs}:${rem}`;
}

export const CinemaAtmosphere: React.FC<CinemaAtmosphereProps> = ({
  pillar,
  visualStyle,
  totalFrames,
  badgeText,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const palette = PILLAR_PALETTE[pillar] ?? PILLAR_PALETTE['china-tech'];

  const progressPct = Math.min(100, (frame / Math.max(1, totalFrames)) * 100);
  const flareX = interpolate(frame, [0, totalFrames], [-18, 22]);
  const grainSeed = (frame % 12) + 1;

  // 飘浮电影微尘/金箔粒子（华夏历史与大国重器极具史诗氛围）
  const particles = Array.from({ length: 18 }).map((_, i) => {
    const baseX = ((i * 73 + 11) % 100);
    const speedY = 0.08 + (i % 5) * 0.035;
    const y = (110 - ((frame * speedY + i * 17) % 120));
    const x = baseX + Math.sin(frame / 28 + i) * 2.2;
    const size = 2.5 + (i % 4) * 1.4;
    const op = 0.16 + ((i * 19) % 35) / 100;
    return { x, y, size, op };
  });

  const barHeight = isVertical ? 0 : 108;

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 20 }}>
      {/* 1. 电影暗角与上下柔光压暗（确保文字与主体视觉层次拉开） */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse at center, transparent 48%, rgba(0, 0, 0, 0.68) 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: isVertical
            ? 'linear-gradient(180deg, rgba(0,0,0,0.68) 0%, transparent 18%, transparent 56%, rgba(0,0,0,0.88) 100%)'
            : 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, transparent 20%, transparent 72%, rgba(0,0,0,0.72) 100%)',
        }}
      />

      {/* 2. 变形宽银幕横向光晕（Anamorphic Lens Flare） */}
      <div
        style={{
          position: 'absolute',
          top: isVertical ? '24%' : '22%',
          left: `${flareX}%`,
          width: '100%',
          height: 3,
          background: `linear-gradient(90deg, transparent 0%, ${palette.flare} 45%, rgba(255,255,255,0.28) 50%, ${palette.flare} 55%, transparent 100%)`,
          filter: 'blur(3px)',
          opacity: 0.55 + Math.sin(frame / 22) * 0.25,
        }}
      />

      {/* 3. 电影微尘 / 鎏金粒子 */}
      {visualStyle === 'cinema-documentary' &&
        particles.map((pt, idx) => (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: `${pt.x}%`,
              top: `${pt.y}%`,
              width: pt.size,
              height: pt.size,
              borderRadius: '50%',
              backgroundColor: palette.ember,
              opacity: pt.op,
              boxShadow: `0 0 ${pt.size * 3}px ${palette.ember}`,
            }}
          />
        ))}

      {/* 4. 漫画模式专属：手绘墨框与半调网点暗角 */}
      {visualStyle === 'satire-comic' && (
        <div
          style={{
            position: 'absolute',
            inset: isVertical ? 28 : 22,
            border: '4px solid rgba(250, 240, 215, 0.24)',
            boxShadow: 'inset 0 0 0 2px rgba(0,0,0,0.65)',
            borderRadius: 6,
          }}
        />
      )}

      {/* 5. 有机 35mm 胶片颗粒 */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0.055,
          mixBlendMode: 'overlay',
        }}
      >
        <filter id={`grain-${grainSeed}`}>
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.82"
            numOctaves={2}
            seed={grainSeed}
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter={`url(#grain-${grainSeed})`} />
      </svg>

      {/* 6. 16:9 横屏专属：2.39:1 院线宽银幕黑边与电影时间码 */}
      {!isVertical && (
        <>
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: barHeight,
              backgroundColor: '#040406',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 64px',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  backgroundColor: palette.accent,
                  boxShadow: `0 0 12px ${palette.accent}`,
                }}
              />
              <span
                style={{
                  color: '#e5e7eb',
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: 4,
                  fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
                }}
              >
                {badgeText}
              </span>
            </div>
            <div
              style={{
                color: 'rgba(229,231,235,0.52)',
                fontSize: 17,
                letterSpacing: 3,
                fontFamily: 'Consolas, "Courier New", monospace',
              }}
            >
              {palette.code} · {formatTimecode(frame, fps)}
            </div>
          </div>

          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: barHeight,
              backgroundColor: '#040406',
              borderTop: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            {/* 底部极细电影进度金线 */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: `${progressPct}%`,
                height: 2,
                background: `linear-gradient(90deg, ${palette.accent}, #fde68a)`,
              }}
            />
          </div>
        </>
      )}

      {/* 7. 9:16 竖屏顶部极细电影进度线 */}
      {isVertical && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 5,
            backgroundColor: 'rgba(255,255,255,0.1)',
          }}
        >
          <div
            style={{
              width: `${progressPct}%`,
              height: '100%',
              background: `linear-gradient(90deg, ${palette.accent}, #fde68a)`,
            }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
};
