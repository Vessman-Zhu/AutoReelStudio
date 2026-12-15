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
    flare: 'rgba(245, 180, 70, 0.16)',
    ember: '#fbbf24',
    accent: '#d97706',
    code: '1080P HD · HUAXIA CHRONICLES',
  },
  'china-tech': {
    flare: 'rgba(56, 189, 248, 0.18)',
    ember: '#38bdf8',
    accent: '#0ea5e9',
    code: '1080P HD · CHINA INNOVATION',
  },
  'west-insight': {
    flare: 'rgba(239, 68, 68, 0.16)',
    ember: '#f59e0b',
    accent: '#ef4444',
    code: '1080P HD · GLOBAL INSIGHT',
  },
};

function formatTimecode(frame: number, fps: number): string {
  const totalSec = Math.floor(frame / fps);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  const rem = String(frame % fps).padStart(2, '0');
  return `00:${mins}:${secs}:${rem}`;
}

/**
 * v4.0.0 超清通透氛围层：
 * - 彻底移除拖慢 CPU 且使画面发糊的软件 <feTurbulence> 全屏噪点滤镜
 * - 保留极克制的边缘暗角、柔和光晕与电影宽银幕进度金线，让画面每一像素保持锐利通透！
 */
export const CinemaAtmosphere: React.FC<CinemaAtmosphereProps> = ({
  pillar,
  totalFrames,
  badgeText,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const palette = PILLAR_PALETTE[pillar] ?? PILLAR_PALETTE['china-tech'];

  const progressPct = Math.min(100, (frame / Math.max(1, totalFrames)) * 100);
  const flareX = interpolate(frame, [0, totalFrames], [-14, 16]);
  const barHeight = isVertical ? 0 : 96;

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 20 }}>
      {/* 1. 轻度通透暗角（仅在极边缘收束，绝不压黑中心画面） */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse at center, transparent 62%, rgba(0, 0, 0, 0.42) 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: isVertical
            ? 'linear-gradient(180deg, rgba(0,0,0,0.42) 0%, transparent 15%, transparent 66%, rgba(0,0,0,0.72) 100%)'
            : 'linear-gradient(180deg, rgba(0,0,0,0.34) 0%, transparent 16%, transparent 78%, rgba(0,0,0,0.52) 100%)',
        }}
      />

      {/* 2. 极轻变形宽银幕横向柔光 */}
      <div
        style={{
          position: 'absolute',
          top: isVertical ? '16%' : '20%',
          left: `${flareX}%`,
          width: '100%',
          height: 2,
          background: `linear-gradient(90deg, transparent 0%, ${palette.flare} 45%, rgba(255,255,255,0.18) 50%, ${palette.flare} 55%, transparent 100%)`,
          filter: 'blur(2px)',
          opacity: 0.45 + Math.sin(frame / (fps * 0.9)) * 0.18,
        }}
      />

      {/* 3. 16:9 横屏专属：2.39:1 院线宽银幕黑边与高清时间码 */}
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: palette.accent,
                  boxShadow: `0 0 10px ${palette.accent}`,
                }}
              />
              <span
                style={{
                  color: '#f1f5f9',
                  fontSize: 21,
                  fontWeight: 700,
                  letterSpacing: 4,
                  fontFamily: '"Microsoft YaHei UI", "PingFang SC", sans-serif',
                }}
              >
                {badgeText}
              </span>
            </div>
            <div
              style={{
                color: 'rgba(226,232,240,0.58)',
                fontSize: 16,
                letterSpacing: 3,
                fontFamily: 'Consolas, "Courier New", monospace',
              }}
            >
              {fps}FPS · {palette.code} · {formatTimecode(frame, fps)}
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

      {/* 4. 9:16 竖屏顶部极细电影进度金线 */}
      {isVertical && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 4,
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
