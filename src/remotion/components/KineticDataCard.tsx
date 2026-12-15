import React from 'react';
import { interpolate, spring } from 'remotion';
import type { CompareDataSpec, PillarId } from '../../shared/types';

interface KineticDataCardProps {
  dataHighlight?: { value: string; label: string };
  compareData?: CompareDataSpec;
  pillar: PillarId;
  accent: string;
  frame: number;
  fps: number;
  isVertical: boolean;
}

/**
 * 解析文本中的主数字并做弹簧狂飙计数动画（例如 "$1280亿"、"4.5万公里"、"100% 自主"、"5000年"）
 */
function animateNumericText(raw: string, progress: number): string {
  const m = raw.match(/^(.*?)(\d+(?:\.\d+)?)(.*)$/);
  if (!m) return raw;
  const [, prefix, numStr, suffix] = m;
  const target = parseFloat(numStr);
  if (!Number.isFinite(target) || target === 0) return raw;
  const decimals = numStr.includes('.') ? numStr.split('.')[1].length : 0;
  const cur = target * Math.max(0, Math.min(1, progress));
  const formatted = decimals > 0 ? cur.toFixed(decimals) : String(Math.round(cur));
  return `${prefix}${formatted}${suffix}`;
}

/**
 * 电影级动态数据卡片 + 暴涨/暴跌发光折线对比面板
 */
export const KineticDataCard: React.FC<KineticDataCardProps> = ({
  dataHighlight,
  compareData,
  pillar,
  accent,
  frame,
  fps,
  isVertical,
}) => {
  const isHistory = pillar === 'huaxia-history';
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  const hudSpring = spring({
    frame: Math.max(0, frame - 2),
    fps,
    config: { damping: 16, stiffness: 175 },
  });
  const countProgress = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 22, stiffness: 110 },
  });

  // 优先渲染强对比数据大屏（转折高潮专属：Before -> After + 发光趋势折线）
  if (compareData) {
    const isUp = compareData.trend === 'up';
    const lineColor = isUp ? '#34d399' : '#fb7185';
    const drawPct = interpolate(frame, [4, 26], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const pathD = isUp
      ? 'M 6 44 L 38 38 L 72 34 L 112 22 L 154 14 L 194 6'
      : 'M 6 10 L 42 16 L 82 22 L 118 32 L 158 38 L 194 46';
    const totalLen = 230;

    return (
      <div
        style={{
          position: 'absolute',
          top: isVertical ? 1168 : 136,
          right: isVertical ? 56 : 72,
          zIndex: 27,
          opacity: hudSpring,
          transform: `translateX(${interpolate(hudSpring, [0, 1], [34, 0])}px)`,
          width: isVertical ? 460 : 390,
          padding: '14px 18px',
          borderRadius: 14,
          background: 'linear-gradient(135deg, rgba(6,8,14,0.92), rgba(15,20,32,0.86))',
          border: `1.5px solid ${accent}aa`,
          boxShadow: `0 12px 34px rgba(0,0,0,0.78), 0 0 24px ${accent}44`,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ color: 'rgba(203,213,225,0.75)', fontSize: 15 }}>
              {compareData.beforeLabel}
            </div>
            <div
              style={{
                color: '#cbd5e1',
                fontSize: isVertical ? 28 : 24,
                fontWeight: 800,
                fontFamily: titleFont,
                marginTop: 2,
              }}
            >
              {compareData.beforeValue}
            </div>
          </div>

          <div
            style={{
              color: lineColor,
              fontSize: 28,
              fontWeight: 900,
              textShadow: `0 0 14px ${lineColor}`,
            }}
          >
            →
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ color: '#fde68a', fontSize: 15, fontWeight: 700 }}>
              {compareData.afterLabel}
            </div>
            <div
              style={{
                color: '#ffffff',
                fontSize: isVertical ? 34 : 30,
                fontWeight: 900,
                fontFamily: titleFont,
                marginTop: 2,
                textShadow: `0 0 18px ${lineColor}`,
              }}
            >
              {animateNumericText(compareData.afterValue, countProgress)}
            </div>
          </div>
        </div>

        {/* 动态发光趋势折线 */}
        <svg viewBox="0 0 200 52" style={{ width: '100%', height: 42, marginTop: 8 }}>
          <line x1="0" y1="48" x2="200" y2="48" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
          <path
            d={pathD}
            fill="none"
            stroke={lineColor}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={totalLen}
            strokeDashoffset={totalLen * (1 - drawPct)}
          />
          {drawPct > 0.85 && (
            <circle
              cx="194"
              cy={isUp ? 6 : 46}
              r="5"
              fill="#ffffff"
              stroke={lineColor}
              strokeWidth="3"
            />
          )}
        </svg>
      </div>
    );
  }

  if (!dataHighlight) return null;

  return (
    <div
      style={{
        position: 'absolute',
        top: isVertical ? 1174 : 134,
        right: isVertical ? 56 : 74,
        zIndex: 25,
        opacity: hudSpring,
        transform: `translateY(${interpolate(hudSpring, [0, 1], [14, 0])}px)`,
        textAlign: 'right',
        padding: '10px 20px',
        background: 'linear-gradient(90deg, transparent, rgba(0,0,0,0.68))',
        borderRight: `3px solid ${accent}`,
      }}
    >
      <div
        style={{
          color: '#ffffff',
          fontSize: isVertical ? 42 : 36,
          fontWeight: 900,
          lineHeight: 1.1,
          fontFamily: titleFont,
          textShadow: `0 0 22px ${accent}88, 0 2px 10px rgba(0,0,0,0.9)`,
        }}
      >
        {animateNumericText(dataHighlight.value, countProgress)}
      </div>
      <div
        style={{
          marginTop: 4,
          color: 'rgba(241,245,249,0.9)',
          fontSize: isVertical ? 19 : 17,
          fontFamily: '"Microsoft YaHei UI", sans-serif',
          textShadow: '0 1px 8px rgba(0,0,0,0.95)',
        }}
      >
        {dataHighlight.label}
      </div>
    </div>
  );
};
