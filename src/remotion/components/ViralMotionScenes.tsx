import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditorialSceneSpec, PillarId, SceneItem } from '../../shared/types';

export function isViralMotionKind(kind?: string): boolean {
  return Boolean(kind && kind.startsWith('viral-'));
}

interface ViralMotionSceneProps {
  spec: EditorialSceneSpec;
  scene: SceneItem;
  pillar: PillarId;
  title: string;
  isVertical: boolean;
  durationFrames: number;
}

const SANS = '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif';
const SERIF = '"STSong", "SimSun", "Noto Serif SC", serif';
const MONO = 'Consolas, "JetBrains Mono", monospace';

function animateNum(display: string, progress: number): string {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 0.985) return display;
  return display.replace(/\d+(?:\.\d+)?/, (s) => {
    const target = Number(s);
    if (!Number.isFinite(target) || target === 0) return s;
    const dec = s.includes('.') ? s.split('.')[1].length : 0;
    const v = target * p;
    return dec > 0 ? v.toFixed(dec) : String(Math.round(v));
  });
}

function getCropTransform(crop: SceneItem['photoCrop'], progress: number): {
  transform: string;
  transformOrigin: string;
} {
  switch (crop) {
    case 'lower':
      return {
        transformOrigin: '50% 82%',
        transform: `scale(${interpolate(progress, [0, 1], [1.62, 1.82])}) translateY(${interpolate(progress, [0, 1], [18, 28])}px)`,
      };
    case 'upper':
      return {
        transformOrigin: '50% 24%',
        transform: `scale(${interpolate(progress, [0, 1], [1.55, 1.72])}) translateY(${interpolate(progress, [0, 1], [-8, 6])}px)`,
      };
    case 'left':
      return {
        transformOrigin: '24% 48%',
        transform: `scale(${interpolate(progress, [0, 1], [1.52, 1.68])})`,
      };
    case 'right':
      return {
        transformOrigin: '76% 48%',
        transform: `scale(${interpolate(progress, [0, 1], [1.52, 1.68])})`,
      };
    case 'full':
    default:
      return {
        transformOrigin: '50% 50%',
        transform: `scale(${interpolate(progress, [0, 1], [1.14, 1.02])})`,
      };
  }
}

/**
 * v7.0 头部大V混剪 & 物理隐喻视觉引擎（彻底废除循环 01→02→03→04 黑框！）
 * - 支持三种强烈明暗对比色温：dark（深邃影院）、paper-light（Vox 浅米白编辑纸感）、crimson-alert（红黑警报反差）
 * - 每镜动画严格单向演进、定格清晰，绝不瞎循环！
 */
export const ViralMotionScene: React.FC<ViralMotionSceneProps> = ({
  spec,
  scene,
  isVertical,
  durationFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const progress = Math.min(1, frame / Math.max(1, durationFrames));

  const enterSp = spring({ frame, fps, config: { damping: 14, stiffness: 135 } });
  const impactSp = spring({ frame: Math.max(0, frame - 4), fps, config: { damping: 11, stiffness: 170 } });
  const lateSp = spring({ frame: Math.max(0, frame - Math.round(fps * 0.55)), fps, config: { damping: 14, stiffness: 130 } });

  const padX = isVertical ? 54 : 112;
  const padRight = isVertical ? 116 : 112;
  const padTop = isVertical ? 152 : 118;
  const padBottom = isVertical ? 410 : 128;

  /* 1. 真机全幅开场 + 巨大冲击钩子词（viral-photo-hero） */
  if (spec.kind === 'viral-photo-hero') {
    const heroMetric = spec.cinemaMeta?.heroMetric;
    const analogy = spec.cinemaMeta?.heroLabel || '';
    const hasPhoto = Boolean(scene.imageUrl);
    return (
      <AbsoluteFill style={{ backgroundColor: '#06080d', overflow: 'hidden', fontFamily: SANS }}>
        {hasPhoto ? (
          <>
            {/* 背景放大高斯暗底 */}
            <Img
              src={scene.imageUrl!}
              style={{
                position: 'absolute',
                inset: -50,
                width: 'calc(100% + 100px)',
                height: 'calc(100% + 100px)',
                objectFit: 'cover',
                filter: 'blur(30px) brightness(0.42) saturate(1.22)',
                transform: `scale(${1.08 + progress * 0.05})`,
              }}
            />
            {/* 前景真机急推卡片（前 15 帧冲击缩落） */}
            <div
              style={{
                position: 'absolute',
                top: isVertical ? 280 : 108,
                left: isVertical ? 36 : 96,
                right: isVertical ? 36 : 96,
                bottom: isVertical ? 510 : 140,
                borderRadius: 28,
                overflow: 'hidden',
                border: '2px solid rgba(255, 255, 255, 0.25)',
                boxShadow: '0 32px 90px rgba(0,0,0,0.78)',
                transform: `scale(${interpolate(enterSp, [0, 1], [1.14, 1])})`,
              }}
            >
              <Img
                src={scene.imageUrl!}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  ...getCropTransform('full', progress),
                  filter: 'contrast(1.08) saturate(1.06)',
                }}
              />
              {/* 电影级扫光 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(115deg, rgba(255,255,255,0) 35%, rgba(255,255,255,0.16) 50%, rgba(255,255,255,0) 65%)',
                  transform: `translateX(${interpolate(progress, [0, 0.55], [-100, 120], { extrapolateRight: 'clamp' })}%)`,
                }}
              />
            </div>
          </>
        ) : (
          <AbsoluteFill
            style={{
              background: 'radial-gradient(circle at 30% 30%, #2a0d14 0%, #0b0d14 55%, #05070c 100%)',
            }}
          />
        )}

        {/* 顶部高对比斜切警示条 + 人话冲击数据 */}
        <div
          style={{
            position: 'absolute',
            top: isVertical ? 112 : 68,
            left: isVertical ? 48 : 88,
            right: isVertical ? 120 : 88,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            transform: `translateY(${interpolate(impactSp, [0, 1], [-40, 0])}px)`,
            opacity: impactSp,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                padding: '8px 20px',
                backgroundColor: '#ef4444',
                color: '#ffffff',
                fontSize: isVertical ? 26 : 22,
                fontWeight: 900,
                letterSpacing: 2,
                transform: 'skewX(-8deg)',
                boxShadow: '0 8px 28px rgba(239, 68, 68, 0.5)',
              }}
            >
              {spec.kicker}
            </div>
            {heroMetric && (
              <div
                style={{
                  fontSize: isVertical ? 56 : 48,
                  fontWeight: 900,
                  color: '#fde047',
                  textShadow: '0 4px 20px rgba(0,0,0,0.9)',
                }}
              >
                {heroMetric}
              </div>
            )}
          </div>
          {analogy && (
            <div
              style={{
                fontSize: isVertical ? 42 : 34,
                fontWeight: 900,
                color: '#ffffff',
                textShadow: '0 6px 24px rgba(0,0,0,0.95)',
              }}
            >
              {analogy}
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  /* 2. 差评君式：真机局部特写 + 动态发光引线标注钉（viral-photo-callout） */
  if (spec.kind === 'viral-photo-callout') {
    const pin = spec.calloutPin ?? { xPct: 52, yPct: 58, label: spec.kicker, sub: spec.headline };
    const lineProg = spring({ frame: Math.max(0, frame - 8), fps, config: { damping: 16, stiffness: 110 } });
    const pinX = (pin.xPct / 100) * 100;
    const pinY = (pin.yPct / 100) * 100;
    const labelRight = pin.xPct < 55;
    return (
      <AbsoluteFill style={{ backgroundColor: '#05080f', overflow: 'hidden', fontFamily: SANS }}>
        {scene.imageUrl ? (
          <>
            <Img
              src={scene.imageUrl}
              style={{
                position: 'absolute',
                inset: -40,
                width: 'calc(100% + 80px)',
                height: 'calc(100% + 80px)',
                objectFit: 'cover',
                filter: 'blur(34px) brightness(0.32)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: isVertical ? 230 : 96,
                left: isVertical ? 34 : 84,
                right: isVertical ? 34 : 84,
                bottom: isVertical ? 460 : 124,
                borderRadius: 28,
                overflow: 'hidden',
                border: '2px solid rgba(56, 189, 248, 0.5)',
                boxShadow: '0 28px 80px rgba(0,0,0,0.8)',
              }}
            >
              <Img
                src={scene.imageUrl}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  ...getCropTransform(scene.photoCrop ?? 'lower', progress),
                  filter: 'contrast(1.1) brightness(0.9)',
                }}
              />
              {/* 暗化周边聚焦聚光灯 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: `radial-gradient(circle at ${pinX}% ${pinY}%, rgba(0,0,0,0) 20%, rgba(4,8,18,0.68) 72%)`,
                }}
              />
              {/* 精确发光圆钉 + 折线引线 + 短标签 */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
              >
                <polyline
                  points={`${pinX},${pinY} ${labelRight ? pinX + 12 : pinX - 12},${Math.max(18, pinY - 14)} ${labelRight ? Math.min(86, pinX + 34) : Math.max(14, pinX - 34)},${Math.max(18, pinY - 14)}`}
                  fill="none"
                  stroke="#facc15"
                  strokeWidth="0.6"
                  strokeDasharray="100"
                  strokeDashoffset={100 - lineProg * 100}
                />
              </svg>
              {/* 脉冲定位圆点 */}
              <div
                style={{
                  position: 'absolute',
                  left: `${pinX}%`,
                  top: `${pinY}%`,
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  backgroundColor: '#facc15',
                  transform: 'translate(-50%, -50%)',
                  boxShadow: `0 0 ${16 + Math.sin(sec * 8) * 10}px #facc15`,
                  border: '4px solid #ffffff',
                }}
              />
              {/* 引线末端短标注卡 */}
              <div
                style={{
                  position: 'absolute',
                  top: `${Math.max(12, pinY - 22)}%`,
                  left: labelRight ? `${Math.min(54, pinX + 14)}%` : undefined,
                  right: !labelRight ? `${Math.min(54, 100 - pinX + 14)}%` : undefined,
                  padding: '12px 22px',
                  borderRadius: 12,
                  backgroundColor: 'rgba(10, 14, 22, 0.9)',
                  borderLeft: '5px solid #facc15',
                  opacity: lineProg,
                  transform: `translateY(${interpolate(lineProg, [0, 1], [14, 0])}px)`,
                }}
              >
                <div style={{ fontSize: isVertical ? 34 : 28, fontWeight: 900, color: '#facc15', whiteSpace: 'nowrap' }}>
                  {pin.label}
                </div>
                {pin.sub && (
                  <div style={{ fontSize: isVertical ? 22 : 18, fontWeight: 700, color: '#e2e8f0', marginTop: 4, whiteSpace: 'nowrap' }}>
                    {pin.sub}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}

        <div
          style={{
            position: 'absolute',
            top: isVertical ? 128 : 50,
            left: padX,
            fontSize: isVertical ? 30 : 24,
            fontWeight: 900,
            color: '#38bdf8',
            letterSpacing: 3,
          }}
        >
          ● {spec.kicker}
        </div>
      </AbsoluteFill>
    );
  }

  /* 3. 红黑撕裂纸感·痛点红叉划掉（viral-pain-slash） */
  if (spec.kind === 'viral-pain-slash') {
    const items = (spec.slashItems ?? ['春晚翻跟头', '展厅跳街舞', '进厂就趴窝']).slice(0, 3);
    return (
      <AbsoluteFill
        style={{
          background: 'radial-gradient(circle at 80% 20%, #3b1015 0%, #161116 55%, #0c0a0e 100%)',
          overflow: 'hidden',
          fontFamily: SANS,
        }}
      >
        {/* 警示斜纹背景装饰 */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 22,
            backgroundImage: 'repeating-linear-gradient(-45deg, #ef4444 0px, #ef4444 26px, #111111 26px, #111111 52px)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: padTop,
            left: padX,
            right: padRight,
            bottom: padBottom,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: isVertical ? 40 : 28,
          }}
        >
          <div style={{ fontSize: isVertical ? 44 : 38, fontWeight: 900, color: '#fda4af', letterSpacing: 2 }}>
            {spec.kicker || '别被表面炫技骗了'}
          </div>
          {items.map((text, idx) => {
            const appear = spring({
              frame: Math.max(0, frame - idx * Math.round(fps * 0.45)),
              fps,
              config: { damping: 14, stiffness: 150 },
            });
            const slash = spring({
              frame: Math.max(0, frame - idx * Math.round(fps * 0.45) - Math.round(fps * 0.25)),
              fps,
              config: { damping: 16, stiffness: 200 },
            });
            return (
              <div
                key={idx}
                style={{
                  position: 'relative',
                  padding: isVertical ? '30px 38px' : '22px 34px',
                  borderRadius: 18,
                  backgroundColor: 'rgba(255, 255, 255, 0.06)',
                  border: '2px solid rgba(251, 113, 133, 0.4)',
                  opacity: appear,
                  transform: `translateX(${interpolate(appear, [0, 1], [-48, 0])}px)`,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    fontSize: isVertical ? 54 : 46,
                    fontWeight: 900,
                    color: slash > 0.6 ? '#94a3b8' : '#f8fafc',
                    letterSpacing: 1,
                  }}
                >
                  {text}
                </div>
                {/* 单向红色划掉斜线（演完定格，绝不循环！） */}
                <div
                  style={{
                    position: 'absolute',
                    left: -12,
                    top: '50%',
                    height: 11,
                    width: `${slash * 108}%`,
                    backgroundColor: '#ef4444',
                    boxShadow: '0 0 22px rgba(239,68,68,0.85)',
                    transform: 'translateY(-50%) rotate(-3deg)',
                    borderRadius: 6,
                  }}
                />
                {/* 右侧红叉徽章 */}
                <div
                  style={{
                    position: 'absolute',
                    right: 26,
                    top: '50%',
                    transform: `translateY(-50%) scale(${slash}) rotate(-8deg)`,
                    fontSize: isVertical ? 56 : 48,
                    fontWeight: 900,
                    color: '#ef4444',
                  }}
                >
                  ✕
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    );
  }

  /* 4. 何同学式：物理量级隐喻动画（viral-scale-metaphor：weight / reach / endurance / money / speed） */
  if (spec.kind === 'viral-scale-metaphor') {
    const m = spec.metaphor ?? {
      type: 'weight',
      value: '11kg',
      label: '单臂最高负载',
      analogy: '≈ 1整箱矿泉水',
    };
    const isLight = spec.visualTone === 'paper-light';
    const bg = isLight
      ? '#f3efe6'
      : 'radial-gradient(circle at 50% 35%, #102a43 0%, #07121f 58%, #040912 100%)';
    const fg = isLight ? '#111827' : '#f8fafc';
    const accent = m.type === 'weight' ? '#f59e0b' : m.type === 'reach' ? '#38bdf8' : m.type === 'endurance' ? '#22c55e' : '#ef4444';

    const renderSvgMetaphor = () => {
      if (m.type === 'weight') {
        const tilt = interpolate(impactSp, [0, 1], [-14, 4]);
        return (
          <svg viewBox="0 0 600 320" style={{ width: '100%', maxHeight: isVertical ? 380 : 300 }}>
            {/* 支点三角 */}
            <polygon points="300,200 256,285 344,285" fill={accent} opacity="0.9" />
            <line x1="160" y1="286" x2="440" y2="286" stroke={fg} strokeWidth="6" strokeLinecap="round" opacity="0.3" />
            {/* 倾斜横梁 */}
            <g transform={`rotate(${tilt} 300 200)`}>
              <line x1="90" y1="200" x2="510" y2="200" stroke={fg} strokeWidth="14" strokeLinecap="round" />
              {/* 左侧 11kg 砝码块 */}
              <rect x="82" y="102" width="116" height="92" rx="14" fill={accent} />
              <text x="140" y="158" textAnchor="middle" fill="#0b1220" fontSize="34" fontWeight="900">
                {m.value}
              </text>
              {/* 右侧一整箱矿泉水示意（24瓶抽象网格） */}
              <rect x="400" y="106" width="118" height="88" rx="12" fill="#0ea5e9" stroke="#e0f2fe" strokeWidth="4" />
              {[0, 1, 2, 3].map((c) =>
                [0, 1].map((r) => (
                  <rect
                    key={`${c}-${r}`}
                    x={414 + c * 24}
                    y={120 + r * 32}
                    width="18"
                    height="26"
                    rx="4"
                    fill="#e0f2fe"
                    opacity="0.9"
                  />
                ))
              )}
              <text x="459" y="88" textAnchor="middle" fill="#7dd3fc" fontSize="24" fontWeight="800">
                一整箱水
              </text>
            </g>
          </svg>
        );
      }
      if (m.type === 'reach') {
        const sweep = interpolate(enterSp, [0, 1], [0, 270]);
        return (
          <svg viewBox="0 0 600 340" style={{ width: '100%', maxHeight: isVertical ? 400 : 300 }}>
            {/* 2米立体覆盖圆环 */}
            <circle cx="300" cy="180" r="138" fill="rgba(56,189,248,0.12)" stroke={accent} strokeWidth="4" strokeDasharray="10 8" />
            <circle
              cx="300"
              cy="180"
              r="112"
              fill="none"
              stroke={accent}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 112}
              strokeDashoffset={2 * Math.PI * 112 * (1 - sweep / 360)}
              transform="rotate(-90 300 180)"
            />
            {/* 简笔轮式机器人剪影 */}
            <circle cx="300" cy="136" r="18" fill={fg} />
            <rect x="280" y="158" width="40" height="58" rx="10" fill={fg} />
            <line x1="280" y1="172" x2="210" y2="122" stroke="#fde047" strokeWidth="10" strokeLinecap="round" />
            <line x1="320" y1="172" x2="395" y2="122" stroke="#fde047" strokeWidth="10" strokeLinecap="round" />
            <rect x="272" y="218" width="56" height="22" rx="10" fill={accent} />
            {/* 标尺线 */}
            <line x1="162" y1="296" x2="438" y2="296" stroke="#fde047" strokeWidth="5" />
            <text x="300" y="328" textAnchor="middle" fill="#fde047" fontSize="30" fontWeight="900">
              {m.value} 全空间覆盖
            </text>
          </svg>
        );
      }
      // endurance (41天不宕机里程表) 或 money / speed
      const days = Math.round(interpolate(enterSp, [0, 1], [0, 41]));
      return (
        <svg viewBox="0 0 600 320" style={{ width: '100%', maxHeight: isVertical ? 380 : 300 }}>
          {/* 旧方案红线短条 */}
          <text x="50" y="76" fill="#fda4af" fontSize="24" fontWeight="700">旧样机：数小时就卡壳</text>
          <rect x="50" y="92" width="500" height="30" rx="15" fill="rgba(255,255,255,0.08)" />
          <rect x="50" y="92" width="46" height="30" rx="15" fill="#ef4444" />
          {/* 新方案爆表绿条 */}
          <text x="50" y="182" fill="#86efac" fontSize="26" fontWeight="900">
            {m.label}：{m.value}
          </text>
          <rect x="50" y="198" width="500" height="44" rx="22" fill="rgba(255,255,255,0.08)" />
          <rect
            x="50"
            y="198"
            width={Math.max(40, 500 * enterSp)}
            height="44"
            rx="22"
            fill={accent}
          />
          <text x="300" y="295" textAnchor="middle" fill="#fde047" fontSize="44" fontWeight="900" fontFamily={MONO}>
            {m.type === 'endurance' ? `≈ 连续 ${days} 天 0 故障` : animateNum(m.value, enterSp)}
          </text>
        </svg>
      );
    };

    return (
      <AbsoluteFill style={{ background: bg, overflow: 'hidden', fontFamily: SANS }}>
        <div
          style={{
            position: 'absolute',
            top: padTop,
            left: padX,
            right: padRight,
            bottom: padBottom,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            gap: isVertical ? 28 : 20,
          }}
        >
          <div style={{ fontSize: isVertical ? 28 : 22, fontWeight: 800, color: accent, letterSpacing: 4 }}>
            {spec.kicker}
          </div>
          <div
            style={{
              fontSize: isVertical ? 116 : 100,
              fontWeight: 900,
              color: fg,
              lineHeight: 1.0,
              textShadow: isLight ? 'none' : `0 0 40px ${accent}55`,
              transform: `scale(${interpolate(impactSp, [0, 1], [1.22, 1])})`,
            }}
          >
            {animateNum(m.value, enterSp)}
          </div>
          <div
            style={{
              padding: '12px 30px',
              borderRadius: 999,
              backgroundColor: accent,
              color: '#09111d',
              fontSize: isVertical ? 34 : 28,
              fontWeight: 900,
              opacity: impactSp,
            }}
          >
            {m.analogy}
          </div>
          <div style={{ width: '100%', marginTop: 12 }}>{renderSvgMetaphor()}</div>
        </div>
      </AbsoluteFill>
    );
  }

  /* 5. Vox / 回形针浅米白档案风反转：全球榜登顶 + 30亿印章（viral-leaderboard-podium） */
  if (spec.kind === 'viral-leaderboard-podium') {
    const pod = spec.podium ?? {
      badge: '王炸反转',
      title: spec.headline,
      subtitle: spec.subline || '',
      stamp: 'TOP 1',
      rankItems: [
        { label: '英伟达 RoboLab 全球榜', highlight: true, tag: '#1' },
        { label: 'Pelican-Unify 权威榜', tag: '5连登顶' },
        { label: '共生计划 5年投入', tag: '30亿元' },
      ],
    };
    const stampSp = spring({
      frame: Math.max(0, frame - Math.round(fps * 0.45)),
      fps,
      config: { damping: 10, stiffness: 200 },
    });
    return (
      <AbsoluteFill
        style={{
          background: 'linear-gradient(165deg, #f7f2e7 0%, #ebe3d0 100%)',
          overflow: 'hidden',
          fontFamily: SANS,
        }}
      >
        {/* 精致杂志点阵底纹 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: 'radial-gradient(rgba(17,24,39,0.09) 1.5px, transparent 1.5px)',
            backgroundSize: '28px 28px',
          }}
        />
        {/* 顶部朱红档案横条 */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 18, backgroundColor: '#c81e1e' }} />

        <div
          style={{
            position: 'absolute',
            top: padTop,
            left: padX,
            right: padRight,
            bottom: padBottom,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: isVertical ? 30 : 22,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span
              style={{
                padding: '6px 18px',
                backgroundColor: '#111827',
                color: '#f7f2e7',
                fontSize: isVertical ? 24 : 20,
                fontWeight: 900,
                letterSpacing: 2,
              }}
            >
              {pod.badge}
            </span>
            <span style={{ fontSize: isVertical ? 24 : 20, color: '#c81e1e', fontWeight: 900 }}>
              以为这就完了？
            </span>
          </div>

          <div
            style={{
              fontSize: isVertical ? 64 : 54,
              fontWeight: 900,
              color: '#111827',
              lineHeight: 1.18,
              fontFamily: SERIF,
            }}
          >
            {pod.title}
          </div>

          {/* 榜单项柱状冲顶 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: isVertical ? 22 : 16, marginTop: 8 }}>
            {(pod.rankItems ?? []).map((item, idx) => {
              const barSp = spring({
                frame: Math.max(0, frame - idx * 8),
                fps,
                config: { damping: 14, stiffness: 115 },
              });
              const isHero = Boolean(item.highlight || idx === 0);
              return (
                <div
                  key={idx}
                  style={{
                    padding: isVertical ? '22px 26px' : '18px 26px',
                    borderRadius: 12,
                    backgroundColor: isHero ? '#111827' : '#ffffff',
                    border: `2.5px solid ${isHero ? '#c81e1e' : '#111827'}`,
                    boxShadow: '6px 6px 0px rgba(17,24,39,0.9)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    transform: `translateX(${interpolate(barSp, [0, 1], [-40, 0])}px)`,
                    opacity: barSp,
                  }}
                >
                  <div
                    style={{
                      fontSize: isVertical ? 32 : 26,
                      fontWeight: 900,
                      color: isHero ? '#f7f2e7' : '#111827',
                    }}
                  >
                    {item.label}
                  </div>
                  {item.tag && (
                    <div
                      style={{
                        padding: '8px 18px',
                        borderRadius: 8,
                        backgroundColor: isHero ? '#c81e1e' : '#f59e0b',
                        color: isHero ? '#ffffff' : '#111827',
                        fontSize: isVertical ? 30 : 24,
                        fontWeight: 900,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.tag}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 旋转砸落的红色印泥章 */}
          <div
            style={{
              position: 'absolute',
              right: isVertical ? 12 : 40,
              top: isVertical ? 40 : 10,
              padding: '10px 24px',
              border: '6px solid #c81e1e',
              borderRadius: 14,
              color: '#c81e1e',
              fontSize: isVertical ? 44 : 40,
              fontWeight: 900,
              letterSpacing: 4,
              opacity: stampSp,
              transform: `rotate(-14deg) scale(${interpolate(stampSp, [0, 1], [2.2, 1])})`,
              backgroundColor: 'rgba(247, 242, 231, 0.85)',
            }}
          >
            {pod.stamp}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  /* 6. 高能双色斜切对决（viral-versus-clash） */
  if (spec.kind === 'viral-versus-clash') {
    const vs = spec.versus;
    const leftTitle = vs?.leftTitle || '传统双足';
    const rightTitle = vs?.rightTitle || '轮式人形';
    const rows = (vs?.rows ?? []).slice(0, 3);
    return (
      <AbsoluteFill style={{ backgroundColor: '#090d16', overflow: 'hidden', fontFamily: SANS }}>
        {/* 左侧暗红斜切底 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(150deg, #450a0a 0%, #1c0b10 100%)',
            clipPath: isVertical
              ? 'polygon(0 0, 100% 0, 100% 42%, 0 48%)'
              : 'polygon(0 0, 52% 0, 44% 100%, 0 100%)',
          }}
        />
        {/* 右侧电青斜切底 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(150deg, #0c4a6e 0%, #061b2e 100%)',
            clipPath: isVertical
              ? 'polygon(0 48%, 100% 42%, 100% 100%, 0 100%)'
              : 'polygon(52% 0, 100% 0, 100% 100%, 44% 100%)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: padTop,
            left: padX,
            right: padRight,
            bottom: padBottom,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 20,
          }}
        >
          {/* 上/左 旧方案 */}
          <div style={{ transform: `translateY(${interpolate(enterSp, [0, 1], [-30, 0])}px)` }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#fda4af', letterSpacing: 3 }}>PAST · 旧思路</div>
            <div style={{ fontSize: isVertical ? 54 : 46, fontWeight: 900, color: '#fff1f2', marginTop: 8 }}>
              {leftTitle}
            </div>
            <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {rows.map((r, i) => (
                <div key={i} style={{ fontSize: isVertical ? 30 : 24, color: '#fecdd3', fontWeight: 700 }}>
                  ✕ {r.left}
                </div>
              ))}
            </div>
          </div>

          {/* 中间撞击 VS 徽章 */}
          <div
            style={{
              alignSelf: 'center',
              width: isVertical ? 112 : 96,
              height: isVertical ? 112 : 96,
              borderRadius: '50%',
              backgroundColor: '#facc15',
              color: '#090d16',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: isVertical ? 44 : 38,
              fontWeight: 900,
              boxShadow: '0 0 44px rgba(250, 204, 21, 0.75)',
              transform: `scale(${interpolate(impactSp, [0, 1], [0.2, 1])}) rotate(-8deg)`,
            }}
          >
            VS
          </div>

          {/* 下/右 新方案 */}
          <div style={{ transform: `translateY(${interpolate(lateSp, [0, 1], [30, 0])}px)`, opacity: lateSp }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#7dd3fc', letterSpacing: 3 }}>NOW · 新解法</div>
            <div style={{ fontSize: isVertical ? 54 : 46, fontWeight: 900, color: '#f0f9ff', marginTop: 8 }}>
              {rightTitle}
            </div>
            <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {rows.map((r, i) => (
                <div key={i} style={{ fontSize: isVertical ? 32 : 25, color: '#bae6fd', fontWeight: 800 }}>
                  ✓ {r.right}
                </div>
              ))}
            </div>
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  /* 7. 极简巨字金句印章卡（viral-kinetic-stamp：绝不粘贴 40 字段落！） */
  if (spec.kind === 'viral-kinetic-stamp') {
    const line1 = spec.headline || '能干活';
    const line2 = spec.subline || '才叫产品';
    return (
      <AbsoluteFill
        style={{
          background: 'radial-gradient(circle at 50% 45%, #1e293b 0%, #090c14 70%)',
          overflow: 'hidden',
          fontFamily: SANS,
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: padTop,
            left: padX,
            right: padRight,
            bottom: padBottom,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            textAlign: 'center',
            gap: 24,
          }}
        >
          <div
            style={{
              fontSize: isVertical ? 96 : 88,
              fontWeight: 900,
              color: '#f8fafc',
              lineHeight: 1.12,
              letterSpacing: 3,
              transform: `scale(${interpolate(impactSp, [0, 1], [1.28, 1])})`,
            }}
          >
            {line1}
          </div>
          <div
            style={{
              padding: '12px 34px',
              backgroundColor: '#facc15',
              color: '#0b0f19',
              fontSize: isVertical ? 76 : 68,
              fontWeight: 900,
              letterSpacing: 3,
              transform: `rotate(-2deg) scale(${lateSp})`,
              boxShadow: '0 16px 46px rgba(250, 204, 21, 0.35)',
            }}
          >
            {line2}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  /* 8. 高互动评论区 A vs B 站队投票卡（viral-ab-poll） */
  const poll = spec.poll ?? {
    question: '3 年内先普及在哪？',
    leftLabel: '工厂产线',
    leftSub: '先扛重活算 ROI',
    rightLabel: '家庭服务',
    rightSub: '进门做家务陪护',
    leftPct: 72,
  };
  const barVal = Math.round(poll.leftPct * enterSp);
  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(170deg, #0b1526 0%, #060a14 100%)',
        overflow: 'hidden',
        fontFamily: SANS,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: padTop,
          left: padX,
          right: padRight,
          bottom: padBottom,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: isVertical ? 32 : 24,
        }}
      >
        <div
          style={{
            fontSize: isVertical ? 54 : 46,
            fontWeight: 900,
            color: '#f8fafc',
            textAlign: 'center',
          }}
        >
          {poll.question}
        </div>
        <div style={{ display: 'flex', gap: 22 }}>
          <div
            style={{
              flex: 1,
              padding: isVertical ? '38px 22px' : '34px 26px',
              borderRadius: 24,
              background: 'linear-gradient(160deg, #1d4ed8, #0f2a66)',
              border: '3px solid #60a5fa',
              textAlign: 'center',
              transform: `translateX(${interpolate(enterSp, [0, 1], [-30, 0])}px)`,
            }}
          >
            <div style={{ fontSize: 24, color: '#bfdbfe', fontWeight: 900 }}>选 A</div>
            <div style={{ fontSize: isVertical ? 46 : 40, color: '#ffffff', fontWeight: 900, marginTop: 10 }}>
              {poll.leftLabel}
            </div>
            <div style={{ fontSize: isVertical ? 22 : 19, color: '#dbeafe', marginTop: 10, fontWeight: 600 }}>
              {poll.leftSub}
            </div>
          </div>
          <div
            style={{
              flex: 1,
              padding: isVertical ? '38px 22px' : '34px 26px',
              borderRadius: 24,
              background: 'linear-gradient(160deg, #b45309, #4c2306)',
              border: '3px solid #fbbf24',
              textAlign: 'center',
              transform: `translateX(${interpolate(enterSp, [0, 1], [30, 0])}px)`,
            }}
          >
            <div style={{ fontSize: 24, color: '#fde68a', fontWeight: 900 }}>选 B</div>
            <div style={{ fontSize: isVertical ? 46 : 40, color: '#ffffff', fontWeight: 900, marginTop: 10 }}>
              {poll.rightLabel}
            </div>
            <div style={{ fontSize: isVertical ? 22 : 19, color: '#fef3c7', marginTop: 10, fontWeight: 600 }}>
              {poll.rightSub}
            </div>
          </div>
        </div>
        {/* 动态悬念比例条 */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, fontWeight: 900, marginBottom: 10 }}>
            <span style={{ color: '#60a5fa' }}>A · {barVal}%</span>
            <span style={{ color: '#fbbf24' }}>{100 - barVal}% · B</span>
          </div>
          <div style={{ height: 26, borderRadius: 99, backgroundColor: '#b45309', overflow: 'hidden' }}>
            <div
              style={{
                width: `${barVal}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #3b82f6, #60a5fa)',
                borderRight: '4px solid #ffffff',
              }}
            />
          </div>
        </div>
        <div
          style={{
            textAlign: 'center',
            fontSize: isVertical ? 32 : 26,
            fontWeight: 900,
            color: '#facc15',
            letterSpacing: 2,
          }}
        >
          评论区扣 A 或 B 👇
        </div>
      </div>
    </AbsoluteFill>
  );
};
