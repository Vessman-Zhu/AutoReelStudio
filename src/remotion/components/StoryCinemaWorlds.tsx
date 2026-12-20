import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditorialSceneSpec, PillarId } from '../../shared/types';

export function isStoryCinemaKind(kind?: string): boolean {
  return Boolean(kind && kind.startsWith('story-'));
}

interface StoryCinemaWorldProps {
  spec: EditorialSceneSpec;
  pillar: PillarId;
  title: string;
  isVertical: boolean;
}

/** 确定性伪随机生成器，保证 Remotion 逐帧渲染 100% 稳定无闪烁 */
function hash01(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** 精致多檐唐风/古建重檐宫殿剪影（含翘角飞檐、斗拱剪影、朱红柱廊、暖光灯窗） */
const TangPalaceHall: React.FC<{
  cx: number;
  baseY: number;
  scale: number;
  glowIntensity: number;
  silhouetteColor: string;
  roofHighlight: string;
  windowColor: string;
}> = ({ cx, baseY, scale, glowIntensity, silhouetteColor, roofHighlight, windowColor }) => {
  return (
    <g transform={`translate(${cx}, ${baseY}) scale(${scale})`}>
      {/* 汉白玉须弥座台基 */}
      <polygon points="-240,0 240,0 218,-36 -218,-36" fill={silhouetteColor} />
      <rect x="-215" y="-42" width="430" height="7" fill={roofHighlight} opacity="0.65" />
      {/* 一层主殿身与朱红柱廊 */}
      <rect x="-185" y="-128" width="370" height="88" fill={silhouetteColor} />
      {[-150, -100, -50, 0, 50, 100, 150].map((px, i) => (
        <rect
          key={i}
          x={px - 6}
          y="-124"
          width="12"
          height="82"
          fill="#9f1239"
          opacity="0.82"
        />
      ))}
      {/* 一层通明暖金灯窗 */}
      {[-125, -75, -25, 25, 75, 125].map((wx, i) => (
        <rect
          key={i}
          x={wx - 13}
          y="-104"
          width="26"
          height="42"
          rx="4"
          fill={windowColor}
          opacity={0.78 + Math.sin(glowIntensity + i * 0.9) * 0.18}
        />
      ))}
      {/* 一层庑殿飞檐（优雅反宇翘角曲线） */}
      <path
        d="M -258,-122 Q -185,-138 -152,-162 L 152,-162 Q 185,-138 258,-122 Q 210,-116 175,-124 L -175,-124 Q -210,-116 -258,-122 Z"
        fill={silhouetteColor}
      />
      <path
        d="M -255,-124 Q -185,-140 -150,-163 L 150,-163 Q 185,-140 255,-124"
        fill="none"
        stroke={roofHighlight}
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      {/* 二层重檐楼阁与暖光 */}
      <rect x="-126" y="-220" width="252" height="58" fill={silhouetteColor} />
      {[-84, -42, 0, 42, 84].map((wx, i) => (
        <rect
          key={i}
          x={wx - 11}
          y="-204"
          width="22"
          height="32"
          rx="3"
          fill={windowColor}
          opacity={0.85 + Math.cos(glowIntensity * 1.2 + i) * 0.14}
        />
      ))}
      {/* 二层大屋顶飞檐与鎏金鸱吻正脊 */}
      <path
        d="M -198,-216 Q -124,-238 -74,-282 L 74,-282 Q 124,-238 198,-216 Q 152,-208 118,-218 L -118,-218 Q -152,-208 -198,-216 Z"
        fill={silhouetteColor}
      />
      <path
        d="M -196,-218 Q -122,-240 -74,-284 L 74,-284 Q 122,-240 196,-218"
        fill="none"
        stroke={roofHighlight}
        strokeWidth="5"
        strokeLinecap="round"
      />
      {/* 鎏金正脊宝顶与左右鸱吻 */}
      <rect x="-74" y="-290" width="148" height="8" rx="3" fill={roofHighlight} />
      <path d="M -78,-286 C -90,-304 -76,-314 -66,-296 Z" fill={roofHighlight} />
      <path d="M 78,-286 C 90,-304 76,-314 66,-296 Z" fill={roofHighlight} />
      <circle cx="0" cy="-302" r="9" fill={roofHighlight} />
      <polygon points="0,-330 -6,-306 6,-306" fill={roofHighlight} />
    </g>
  );
};

/** 精致多级宝塔剪影（大雁塔/唐代楼阁式宝塔意象） */
const TangPagoda: React.FC<{
  cx: number;
  baseY: number;
  scale: number;
  color: string;
  trim: string;
}> = ({ cx, baseY, scale, color, trim }) => {
  const tiers = [0, 1, 2, 3, 4];
  return (
    <g transform={`translate(${cx}, ${baseY}) scale(${scale})`}>
      {tiers.map((t) => {
        const w = 92 - t * 13;
        const y = -t * 48;
        return (
          <g key={t}>
            <rect x={-w * 0.58} y={y - 44} width={w * 1.16} height="44" fill={color} />
            <rect x={-10} y={y - 34} width="20" height="22" rx="8" fill="#fef08a" opacity="0.82" />
            <path
              d={`M ${-w},${y - 42} Q ${-w * 0.5},${y - 54} ${-w * 0.45},${y - 60} L ${w * 0.45},${y - 60} Q ${w * 0.5},${y - 54} ${w},${y - 42} Z`}
              fill={color}
            />
            <path
              d={`M ${-w},${y - 43} Q ${-w * 0.5},${y - 55} ${-w * 0.45},${y - 60} L ${w * 0.45},${y - 60} Q ${w * 0.5},${y - 55} ${w},${y - 43}`}
              fill="none"
              stroke={trim}
              strokeWidth="2.8"
            />
          </g>
        );
      })}
      <polygon points="0,-328 -6,-296 6,-296" fill={trim} />
    </g>
  );
};

/** 振翅飞翔的动态白鹤（翅膀随时间优雅扇动） */
const FlyingCrane: React.FC<{
  x: number;
  y: number;
  scale: number;
  flapPhase: number;
  color?: string;
}> = ({ x, y, scale, flapPhase, color = '#fffbeb' }) => {
  const wingY = Math.sin(flapPhase) * 20;
  const wingTipY = Math.sin(flapPhase - 0.5) * 28;
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      {/* 鹤身与长颈 */}
      <path d="M -22,2 Q 0,-5 24,0 Q 34,-2 44,-6 L 49,-5 L 40,-1 Q 22,7 -12,7 Z" fill={color} />
      {/* 后翼 */}
      <path
        d={`M -4,-1 Q -18,${-16 + wingY * 0.7} -36,${-8 + wingTipY * 0.7} Q -16,${-2 + wingY * 0.4} 4,1 Z`}
        fill={color}
        opacity="0.72"
      />
      {/* 前翼（墨黑翼尖） */}
      <path
        d={`M -2,1 Q -14,${-24 + wingY} -42,${-16 + wingTipY} Q -20,${-4 + wingY * 0.5} 8,3 Z`}
        fill={color}
      />
      <path
        d={`M -28,${-15 + wingTipY * 0.8} L -42,${-16 + wingTipY} L -32,${-9 + wingTipY * 0.6} Z`}
        fill="#1e293b"
      />
      {/* 丹顶红点 */}
      <circle cx="38" cy="-4.5" r="2.2" fill="#ef4444" />
    </g>
  );
};

/** 绚丽多环烟花绽放组件（用于盛唐夜景与上元灯会） */
const FireworkBurst: React.FC<{
  cx: number;
  cy: number;
  sec: number;
  period: number;
  delay: number;
  maxRadius: number;
  primary: string;
  secondary: string;
}> = ({ cx, cy, sec, period, delay, maxRadius, primary, secondary }) => {
  const localT = ((sec + delay) % period) / period;
  if (localT < 0.05 || localT > 0.88) return null;
  const p = (localT - 0.05) / 0.83;
  const eased = 1 - Math.pow(1 - p, 2.6);
  const fade = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
  const rOuter = maxRadius * eased;
  const rInner = rOuter * 0.56;
  const rays = 16;

  return (
    <g opacity={fade}>
      <circle cx={cx} cy={cy} r={rOuter * 0.28} fill={primary} opacity={fade * 0.45} filter="url(#softGlow)" />
      {Array.from({ length: rays }).map((_, i) => {
        const ang = (i / rays) * Math.PI * 2;
        const x1 = cx + Math.cos(ang) * rOuter * 0.48;
        const y1 = cy + Math.sin(ang) * rOuter * 0.48 + p * p * 26;
        const x2 = cx + Math.cos(ang) * rOuter;
        const y2 = cy + Math.sin(ang) * rOuter + p * p * 42;
        const xi = cx + Math.cos(ang + 0.2) * rInner;
        const yi = cy + Math.sin(ang + 0.2) * rInner + p * p * 22;
        return (
          <g key={i}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={i % 2 === 0 ? primary : secondary}
              strokeWidth={3.2 * (1 - p * 0.5)}
              strokeLinecap="round"
            />
            <circle cx={x2} cy={y2} r={3.6 * (1 - p * 0.4)} fill="#ffffff" />
            <circle cx={xi} cy={yi} r={2.4 * (1 - p * 0.4)} fill={secondary} opacity="0.85" />
          </g>
        );
      })}
    </g>
  );
};

/** 漂浮发光孔明灯 */
const SkyLantern: React.FC<{
  x: number;
  y: number;
  scale: number;
  flicker: number;
  hue?: 'gold' | 'crimson' | 'jade';
}> = ({ x, y, scale, flicker, hue = 'gold' }) => {
  const bodyFill =
    hue === 'crimson'
      ? 'url(#lanternCrimson)'
      : hue === 'jade'
      ? 'url(#lanternJade)'
      : 'url(#lanternGold)';
  const glowColor = hue === 'crimson' ? '#fb7185' : hue === 'jade' ? '#34d399' : '#fbbf24';
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      <circle cx="0" cy="0" r="24" fill={glowColor} opacity={0.22 + flicker * 0.14} filter="url(#softGlow)" />
      <path d="M -12,-14 Q 0,-22 12,-14 L 9,12 Q 0,16 -9,12 Z" fill={bodyFill} />
      <ellipse cx="0" cy="12" rx="7" ry="3" fill="#fef08a" opacity={0.85 + flicker * 0.15} />
      <circle cx="0" cy="8" r={3.8 + flicker * 1.2} fill="#ffffff" opacity="0.95" />
    </g>
  );
};

/**
 * 12 大全幅电影级故事动画世界渲染引擎（100% 全屏鲜艳多彩动态剧场，绝无暗黑 PPT 方框与重复字幕卡片！）
 */
export const StoryCinemaWorld: React.FC<StoryCinemaWorldProps> = ({
  spec,
  pillar,
  title,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const W = isVertical ? 1080 : 1920;
  const H = isVertical ? 1920 : 1080;
  const meta = spec.cinemaMeta ?? {};
  const seed = meta.variantSeed ?? 0;

  const enterSp = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
  const isHistory =
    pillar === 'huaxia-history' ||
    [
      'story-palace-lanterns',
      'story-changan-avenue',
      'story-emerald-mountains',
      'story-silkroad-cosmos',
      'story-lantern-festival',
    ].includes(spec.kind);

  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';
  const bodyFont = '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  // 动态镜头推拉与视差缓移（每个分镜持续流畅运动）
  const camScale = interpolate(sec, [0, 10], [1.0, 1.075], { extrapolateRight: 'clamp' });
  const camPanX =
    (seed % 2 === 0 ? 1 : -1) * interpolate(sec, [0, 10], [-18, 18], { extrapolateRight: 'clamp' });
  const camPanY = interpolate(sec, [0, 10], [10, -14], { extrapolateRight: 'clamp' });

  // 顶部安全区严格留白，绝不裁切，绝不遮挡画面中央的故事动画主体
  const safeTop = isVertical ? 108 : 56;
  const safeX = isVertical ? 54 : 84;
  const horizonY = isVertical ? H * 0.64 : H * 0.66;

  // 清理避免截断的展示标题
  const displayHeadline = (spec.headline || title || '').trim();
  const showHeroStat =
    Boolean(meta.heroMetric) &&
    ['story-palace-lanterns', 'story-quantum-hyperway', 'story-aurora-energy', 'story-orbital-odyssey', 'story-geopolitics-horizon'].includes(
      spec.kind
    );

  // 根据场景选择顶部标牌主强调色
  const badgeColorMap: Record<string, { border: string; bg: string; text: string }> = {
    'story-palace-lanterns': { border: '#fbbf24', bg: 'rgba(159,18,57,0.52)', text: '#fef3c7' },
    'story-changan-avenue': { border: '#2dd4bf', bg: 'rgba(15,23,62,0.62)', text: '#ccfbf1' },
    'story-emerald-mountains': { border: '#34d399', bg: 'rgba(6,78,59,0.58)', text: '#d1fae5' },
    'story-silkroad-cosmos': { border: '#f472b6', bg: 'rgba(49,21,88,0.62)', text: '#fce7f3' },
    'story-craft-mechanism': { border: '#f59e0b', bg: 'rgba(23,37,84,0.64)', text: '#fef08a' },
    'story-epic-storm': { border: '#fb7185', bg: 'rgba(88,16,38,0.64)', text: '#ffe4e6' },
    'story-lantern-festival': { border: '#fde047', bg: 'rgba(88,28,135,0.58)', text: '#fef9c3' },
    'story-quantum-hyperway': { border: '#38bdf8', bg: 'rgba(8,28,68,0.64)', text: '#e0f2fe' },
    'story-aurora-energy': { border: '#10b981', bg: 'rgba(6,58,52,0.62)', text: '#d1fae5' },
    'story-orbital-odyssey': { border: '#a78bfa', bg: 'rgba(22,19,68,0.64)', text: '#ede9fe' },
    'story-geopolitics-horizon': { border: '#f87171', bg: 'rgba(56,12,24,0.66)', text: '#fee2e2' },
    'story-climax-apotheosis': { border: '#fbbf24', bg: 'rgba(24,20,58,0.66)', text: '#fef3c7' },
  };
  const badgeStyle = badgeColorMap[spec.kind] ?? badgeColorMap['story-palace-lanterns'];

  const renderAnimatedWorld = () => {
    switch (spec.kind) {
      /* ==================== 1. 盛唐朱雀门·万灯升空夜景 ==================== */
      case 'story-palace-lanterns': {
        const moonY = isVertical ? H * 0.34 - sec * 6 : H * 0.33 - sec * 4;
        const lanterns = Array.from({ length: 28 }, (_, i) => {
          const lx = hash01(i * 3.1 + 1) * W;
          const speed = 38 + hash01(i * 5.7 + 2) * 58;
          const startY = H * 0.85 + hash01(i * 7.3) * H * 0.6;
          const ly = ((startY - sec * speed) % (H * 1.15) + H * 1.15) % (H * 1.15) - H * 0.1;
          const sway = Math.sin(sec * (1.2 + (i % 4) * 0.4) + i) * 22;
          const sc = 0.65 + hash01(i * 9.2) * 1.05;
          const hue: 'gold' | 'crimson' | 'jade' = i % 5 === 0 ? 'crimson' : i % 7 === 0 ? 'jade' : 'gold';
          return { x: lx + sway, y: ly, sc, hue, flk: Math.sin(sec * 7 + i * 1.9) * 0.5 + 0.5 };
        });

        return (
          <g>
            {/* 瑰丽晚霞靛紫→绯红→流金渐变夜空 */}
            <rect width={W} height={H} fill="url(#tangNightSky)" />
            {/* 流光极光霞带 */}
            <path
              d={`M -100,${H * 0.25} Q ${W * 0.3},${H * 0.16 + Math.sin(sec * 0.9) * 36} ${W * 0.65},${H * 0.28} T ${W + 120},${H * 0.2}`}
              fill="none"
              stroke="url(#goldSilkRibbon)"
              strokeWidth={isVertical ? 140 : 110}
              opacity="0.28"
              filter="url(#heavyBlur)"
            />
            {/* 璀璨繁星 */}
            {Array.from({ length: 42 }).map((_, i) => (
              <circle
                key={i}
                cx={hash01(i * 11.3) * W}
                cy={hash01(i * 17.9) * H * 0.52}
                r={1.4 + (i % 3) * 1.1}
                fill={i % 3 === 0 ? '#fde68a' : '#ffffff'}
                opacity={0.35 + (Math.sin(sec * 3 + i) * 0.5 + 0.5) * 0.65}
              />
            ))}
            {/* 盛唐满月与金红霞晕 */}
            <circle cx={W * 0.5} cy={moonY} r={isVertical ? 230 : 185} fill="#fb923c" opacity="0.26" filter="url(#heavyBlur)" />
            <circle cx={W * 0.5} cy={moonY} r={isVertical ? 132 : 108} fill="url(#imperialMoon)" />
            {/* 慢速飘动彩云 */}
            <g transform={`translate(${(sec * 22) % (W + 400) - 200}, ${moonY + 46})`} opacity="0.45">
              <ellipse cx="0" cy="0" rx="180" ry="26" fill="#f43f5e" filter="url(#softGlow)" />
              <ellipse cx="110" cy="-12" rx="120" ry="20" fill="#fbbf24" filter="url(#softGlow)" />
            </g>
            {/* 绚丽烟花在宫阙上空绽放 */}
            <FireworkBurst cx={W * 0.22} cy={H * 0.28} sec={sec} period={4.2} delay={0.4} maxRadius={145} primary="#fbbf24" secondary="#fb7185" />
            <FireworkBurst cx={W * 0.78} cy={H * 0.24} sec={sec} period={4.8} delay={2.1} maxRadius={165} primary="#34d399" secondary="#fde047" />
            {/* 远景群山与大雁塔剪影 */}
            <path
              d={`M -60,${horizonY} Q ${W * 0.22},${horizonY - 170} ${W * 0.45},${horizonY - 65} T ${W + 60},${horizonY - 95} L ${W + 60},${H} L -60,${H} Z`}
              fill="#2e1042"
              opacity="0.88"
            />
            <TangPagoda cx={W * 0.17} baseY={horizonY - 22} scale={isVertical ? 0.92 : 0.78} color="#1f0a30" trim="#f59e0b" />
            <TangPagoda cx={W * 0.84} baseY={horizonY - 18} scale={isVertical ? 0.84 : 0.72} color="#1f0a30" trim="#fb7185" />
            {/* 远景层孔明灯 */}
            {lanterns.slice(0, 12).map((l, i) => (
              <SkyLantern key={`far-${i}`} x={l.x} y={l.y} scale={l.sc * 0.7} flicker={l.flk} hue={l.hue} />
            ))}
            {/* 中景壮丽朱雀宫殿主楼 */}
            <TangPalaceHall
              cx={W * 0.5}
              baseY={horizonY + 12}
              scale={isVertical ? 1.48 : 1.38}
              glowIntensity={sec * 3}
              silhouetteColor="#1a0924"
              roofHighlight="#fbbf24"
              windowColor="#fde047"
            />
            {/* 护城河翡翠金波倒影 */}
            <rect x="0" y={horizonY + 10} width={W} height={H - horizonY} fill="url(#tangWaterGrad)" />
            {Array.from({ length: 18 }).map((_, i) => {
              const ry = horizonY + 34 + i * ((H - horizonY - 60) / 18);
              const rw = 140 + ((i * 53) % 340) + Math.sin(sec * 3.5 + i) * 32;
              const rx = W * 0.5 - rw * 0.5 + Math.sin(sec * 2.2 + i * 1.4) * 55;
              return (
                <rect
                  key={i}
                  x={rx}
                  y={ry}
                  width={rw}
                  height={4.5}
                  rx="2.5"
                  fill={i % 3 === 0 ? '#34d399' : i % 2 === 0 ? '#fbbf24' : '#fb7185'}
                  opacity={Math.max(0.12, 0.65 - i * 0.03)}
                />
              );
            })}
            {/* 前景近大孔明灯缓缓掠过镜头 */}
            {lanterns.slice(12).map((l, i) => (
              <SkyLantern key={`near-${i}`} x={l.x} y={l.y} scale={l.sc * 1.25} flicker={l.flk} hue={l.hue} />
            ))}
          </g>
        );
      }

      /* ==================== 2. 长安一百零八坊·3D透视朱雀大街流光巡航 ==================== */
      case 'story-changan-avenue': {
        const vpX = W * 0.5;
        const vpY = isVertical ? H * 0.39 : H * 0.37;
        const roadBottomY = H * 0.96;
        const gridPhase = (sec * 0.65) % 1;

        return (
          <g>
            <rect width={W} height={H} fill="url(#changanAvenueSky)" />
            {/* 远景星河与烟花 */}
            <FireworkBurst cx={W * 0.25} cy={H * 0.22} sec={sec} period={4.0} delay={0.2} maxRadius={155} primary="#2dd4bf" secondary="#fde047" />
            <FireworkBurst cx={W * 0.76} cy={H * 0.24} sec={sec} period={4.5} delay={1.8} maxRadius={150} primary="#f472b6" secondary="#fbbf24" />
            {/* 消失点光晕与皇城金顶 */}
            <circle cx={vpX} cy={vpY} r={220} fill="#f59e0b" opacity="0.35" filter="url(#heavyBlur)" />
            <TangPalaceHall
              cx={vpX}
              baseY={vpY + 12}
              scale={isVertical ? 0.85 : 0.92}
              glowIntensity={sec * 4}
              silhouetteColor="#171238"
              roofHighlight="#fde047"
              windowColor="#34d399"
            />
            {/* 地平线下方 3D 透视棋盘城市底板 */}
            <rect x="0" y={vpY + 10} width={W} height={H - vpY} fill="url(#avenueGroundGrad)" />
            {/* 纵向透视坊市网格线（左右各 6 排坊块） */}
            {[-6, -4.5, -3.2, -2.1, -1.2, -0.55, 0.55, 1.2, 2.1, 3.2, 4.5, 6].map((col, idx) => {
              const bx = vpX + col * (W * 0.22);
              const isAvenueEdge = Math.abs(col) === 0.55;
              return (
                <line
                  key={idx}
                  x1={vpX + col * 14}
                  y1={vpY + 10}
                  x2={bx}
                  y2={roadBottomY + 120}
                  stroke={isAvenueEdge ? '#fde047' : '#2dd4bf'}
                  strokeWidth={isAvenueEdge ? 5 : 2}
                  opacity={isAvenueEdge ? 0.95 : 0.48}
                />
              );
            })}
            {/* 横向流动透视横街 + 108坊逐格点亮灯火光块 */}
            {Array.from({ length: 11 }).map((_, row) => {
              const t = Math.pow((row + gridPhase) / 11, 2.1);
              const y = vpY + 14 + t * (roadBottomY - vpY);
              const nextT = Math.pow(Math.min(1, (row + 0.72 + gridPhase) / 11), 2.1);
              const y2 = vpY + 14 + nextT * (roadBottomY - vpY);
              const spread = 0.08 + t * 1.15;
              return (
                <g key={row}>
                  <line
                    x1={0}
                    y1={y}
                    x2={W}
                    y2={y}
                    stroke="#38bdf8"
                    strokeWidth={1.5 + t * 2.5}
                    opacity={0.22 + t * 0.55}
                  />
                  {/* 左侧与右侧依次点亮的绚丽坊市灯火块 */}
                  {[-3, -2, -1, 1, 2, 3].map((slot) => {
                    const cx = vpX + slot * spread * (W * 0.26);
                    const blockW = spread * (W * 0.18);
                    const blockH = Math.max(8, (y2 - y) * 0.72);
                    const pulse = Math.sin(sec * 3.2 - row * 0.6 + Math.abs(slot)) * 0.5 + 0.5;
                    const color =
                      (row + Math.abs(slot)) % 3 === 0
                        ? '#fbbf24'
                        : (row + Math.abs(slot)) % 3 === 1
                        ? '#2dd4bf'
                        : '#fb7185';
                    return (
                      <rect
                        key={slot}
                        x={cx - blockW * 0.44}
                        y={y + 3}
                        width={blockW * 0.88}
                        height={blockH}
                        rx={4}
                        fill={color}
                        opacity={(0.22 + pulse * 0.45) * Math.min(1, t * 2.4)}
                      />
                    );
                  })}
                </g>
              );
            })}
            {/* 中轴朱雀大街双向流光车马光轨 */}
            {Array.from({ length: 14 }).map((_, i) => {
              const lane = i % 2 === 0 ? -1 : 1;
              const prog = ((sec * (0.45 + (i % 4) * 0.14) + i * 0.17) % 1);
              const z = lane < 0 ? Math.pow(prog, 2.2) : Math.pow(1 - prog, 2.2);
              const y = vpY + 16 + z * (roadBottomY - vpY);
              const x = vpX + lane * (10 + z * W * 0.085);
              const h = 14 + z * 86;
              return (
                <line
                  key={i}
                  x1={x}
                  y1={y}
                  x2={x + lane * z * 8}
                  y2={y + h}
                  stroke={lane < 0 ? '#fde047' : '#fb7185'}
                  strokeWidth={2.5 + z * 6}
                  strokeLinecap="round"
                  opacity={0.35 + z * 0.65}
                />
              );
            })}
          </g>
        );
      }

      /* ==================== 3. 千里江山·青绿山水活态长卷与仙鹤飞渡 ==================== */
      case 'story-emerald-mountains': {
        const scrollShift = sec * 28;
        const sunY = isVertical ? H * 0.31 - sec * 4 : H * 0.28 - sec * 3;
        return (
          <g>
            {/* 璀璨青绿朝阳天幕 */}
            <rect width={W} height={H} fill="url(#emeraldDawnSky)" />
            {/* 旋转万丈金霞光芒 */}
            <g transform={`translate(${W * 0.5}, ${sunY}) rotate(${sec * 5})`} opacity="0.28">
              {Array.from({ length: 14 }).map((_, i) => (
                <polygon
                  key={i}
                  points="0,0 -28,-620 28,-620"
                  fill="#fef08a"
                  transform={`rotate(${(i * 360) / 14})`}
                />
              ))}
            </g>
            {/* 矿彩金日 */}
            <circle cx={W * 0.5} cy={sunY} r={isVertical ? 148 : 118} fill="url(#mineralSun)" filter="url(#softGlow)" />
            {/* 远山石青峰峦（视差慢移） */}
            <g transform={`translate(${-scrollShift * 0.3}, 0)`}>
              <path
                d={`M -120,${horizonY + 20} L 120,${horizonY - 290} L 340,${horizonY - 120} L 590,${horizonY - 340} L 860,${horizonY - 140} L 1160,${horizonY - 310} L 1520,${horizonY - 130} L 1980,${horizonY - 320} L 2280,${horizonY + 40} L 2280,${H} L -120,${H} Z`}
                fill="url(#azuritePeak)"
              />
            </g>
            {/* 飘渺流动仙雾带 */}
            <ellipse
              cx={W * 0.45 + Math.sin(sec * 0.8) * 90}
              cy={horizonY - 40}
              rx={W * 0.72}
              ry={75}
              fill="#ecfdf5"
              opacity="0.34"
              filter="url(#heavyBlur)"
            />
            {/* 中景王希孟石绿金脊群峰（视差中速） */}
            <g transform={`translate(${-scrollShift * 0.65}, 0)`}>
              <path
                d={`M -140,${horizonY + 110} Q 80,${horizonY - 220} 260,${horizonY - 60} Q 460,${horizonY - 260} 720,${horizonY - 40} Q 980,${horizonY - 240} 1260,${horizonY - 30} Q 1580,${horizonY - 250} 1960,${horizonY + 40} L 2300,${H} L -140,${H} Z`}
                fill="url(#malachitePeak)"
              />
              {/* 金描山脊勾勒线 */}
              <path
                d={`M -140,${horizonY + 110} Q 80,${horizonY - 220} 260,${horizonY - 60} Q 460,${horizonY - 260} 720,${horizonY - 40} Q 980,${horizonY - 240} 1260,${horizonY - 30} Q 1580,${horizonY - 250} 1960,${horizonY + 40}`}
                fill="none"
                stroke="#fde047"
                strokeWidth="4.5"
                opacity="0.82"
              />
              {/* 悬崖流瀑 */}
              {[255, 715, 1255].map((wx, idx) => (
                <rect
                  key={idx}
                  x={wx}
                  y={horizonY - 62}
                  width="18"
                  height="260"
                  rx="9"
                  fill="url(#waterfallFlow)"
                  opacity={0.72 + Math.sin(sec * 6 + idx) * 0.2}
                />
              ))}
            </g>
            {/* 7只振翅翱翔的白鹤群 */}
            {Array.from({ length: 7 }).map((_, i) => {
              const cx = ((i * 195 + sec * (88 + (i % 3) * 24)) % (W + 260)) - 130;
              const cy = H * 0.28 + (i % 4) * 68 + Math.sin(sec * 2.2 + i) * 24;
              return (
                <FlyingCrane
                  key={i}
                  x={cx}
                  y={cy}
                  scale={0.78 + (i % 3) * 0.34}
                  flapPhase={sec * 10 + i * 1.4}
                />
              );
            })}
            {/* 近景碧波江面与倒影 */}
            <rect x="0" y={horizonY + 60} width={W} height={H - horizonY} fill="url(#jadeRiverGrad)" />
            {/* 飘落朱砂红叶/花瓣 */}
            {Array.from({ length: 22 }).map((_, i) => {
              const px = ((hash01(i * 4.3) * W + sec * (45 + (i % 4) * 18)) % (W + 80)) - 40;
              const py = ((hash01(i * 8.1) * H + sec * (60 + (i % 3) * 22)) % (H + 80)) - 40;
              return (
                <ellipse
                  key={i}
                  cx={px}
                  cy={py}
                  rx="7"
                  ry="4"
                  fill={i % 2 === 0 ? '#fb7185' : '#fde047'}
                  opacity="0.82"
                  transform={`rotate(${sec * 90 + i * 45} ${px} ${py})`}
                />
              );
            })}
          </g>
        );
      }

      /* ==================== 4. 大漠丝路·敦煌极光星河与驼队旌旗 ==================== */
      case 'story-silkroad-cosmos': {
        const caravanOffset = ((sec * 52) % (W + 460)) - 230;
        const duneY = isVertical ? H * 0.68 : H * 0.7;
        return (
          <g>
            <rect width={W} height={H} fill="url(#dunhuangCosmosSky)" />
            {/* 璀璨星空 */}
            {Array.from({ length: 55 }).map((_, i) => (
              <circle
                key={i}
                cx={hash01(i * 13.7) * W}
                cy={hash01(i * 19.3) * H * 0.6}
                r={1.3 + (i % 4) * 0.9}
                fill={i % 4 === 0 ? '#22d3ee' : i % 3 === 0 ? '#fde047' : '#ffffff'}
                opacity={0.35 + (Math.sin(sec * 3.4 + i) * 0.5 + 0.5) * 0.65}
              />
            ))}
            {/* 敦煌飞天极光流光丝带（3层波动彩虹丝绸） */}
            {[0, 1, 2].map((b) => {
              const yBase = H * (0.28 + b * 0.08);
              const wave = Math.sin(sec * 1.4 + b * 1.8) * 62;
              return (
                <path
                  key={b}
                  d={`M -120,${yBase} C ${W * 0.28},${yBase - 140 + wave} ${W * 0.68},${yBase + 130 - wave} ${W + 120},${yBase - 40}`}
                  fill="none"
                  stroke={b === 0 ? '#22d3ee' : b === 1 ? '#e879f9' : '#fbbf24'}
                  strokeWidth={b === 1 ? 36 : 24}
                  opacity={0.55 - b * 0.1}
                  filter="url(#softGlow)"
                />
              );
            })}
            {/* 远景大漠红日/月轮 */}
            <circle cx={W * 0.72} cy={H * 0.36} r={isVertical ? 112 : 95} fill="url(#desertSun)" filter="url(#softGlow)" />
            {/* 3层大漠赭红→鎏金沙丘视差 */}
            <path
              d={`M -80,${duneY - 20} Q ${W * 0.25},${duneY - 150} ${W * 0.56},${duneY - 35} T ${W + 80},${duneY - 95} L ${W + 80},${H} L -80,${H} Z`}
              fill="url(#duneFar)"
            />
            <path
              d={`M -80,${duneY + 40} Q ${W * 0.32},${duneY - 95} ${W * 0.68},${duneY + 10} T ${W + 80},${duneY - 40} L ${W + 80},${H} L -80,${H} Z`}
              fill="url(#duneMid)"
            />
            {/* 行进中的丝路商旅驼队与猎猎迎风大唐旌旗 */}
            <g transform={`translate(${caravanOffset}, ${duneY - 26})`}>
              {[0, 1, 2, 3, 4].map((c) => {
                const cx = c * 92;
                const bob = Math.sin(sec * 6 + c * 1.3) * 3.5;
                const flagWave = Math.sin(sec * 9 + c) * 9;
                return (
                  <g key={c} transform={`translate(${cx}, ${bob})`}>
                    {/* 骆驼剪影 */}
                    <path
                      d="M -26,22 L -20,-4 Q -10,-22 0,-8 Q 10,-24 20,-4 L 28,-16 L 34,-14 L 25,4 L 22,26 L 15,26 L 15,8 L -10,8 L -14,26 L -22,26 Z"
                      fill="#1c0d1f"
                    />
                    {/* 高扬飘动朱红旌旗 */}
                    {c % 2 === 0 && (
                      <g>
                        <line x1="6" y1="-12" x2="6" y2="-68" stroke="#fde047" strokeWidth="3" />
                        <path
                          d={`M 6,-66 Q 26,${-72 + flagWave} 48,${-60 - flagWave * 0.6} L 42,${-46 - flagWave * 0.5} Q 22,${-54 + flagWave} 6,-48 Z`}
                          fill="#f43f5e"
                        />
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
            {/* 近景暗红金边沙丘与流沙金尘 */}
            <path
              d={`M -80,${duneY + 115} Q ${W * 0.35},${duneY + 15} ${W * 0.72},${duneY + 95} T ${W + 80},${duneY + 35} L ${W + 80},${H} L -80,${H} Z`}
              fill="#190a1d"
            />
            <path
              d={`M -80,${duneY + 115} Q ${W * 0.35},${duneY + 15} ${W * 0.72},${duneY + 95} T ${W + 80},${duneY + 35}`}
              fill="none"
              stroke="#fbbf24"
              strokeWidth="4"
              opacity="0.72"
            />
          </g>
        );
      }

      /* ==================== 5. 天工开物·三维斗拱榫卯/浑天仪动态咬合 ==================== */
      case 'story-craft-mechanism': {
        const cx = W * 0.5;
        const cy = isVertical ? H * 0.5 : H * 0.53;
        const lockProgress = Math.min(1, sec / 1.5);
        const easedLock = 1 - Math.pow(1 - lockProgress, 3);
        const offsetOut = (1 - easedLock) * 240;
        const shockR = lockProgress >= 0.92 ? ((sec - 1.38) % 2.8) * 180 : 0;
        const shockOp = lockProgress >= 0.92 ? Math.max(0, 0.75 - shockR / 460) : 0;

        return (
          <g>
            <rect width={W} height={H} fill="url(#celestialCraftSky)" />
            {/* 璀璨星轨与浑天仪旋转金环 */}
            <g transform={`translate(${cx}, ${cy})`}>
              {[340, 275, 210].map((r, i) => (
                <g key={i} transform={`rotate(${sec * (i % 2 === 0 ? 16 : -22) + i * 35})`}>
                  <ellipse
                    cx="0"
                    cy="0"
                    rx={r}
                    ry={r * (0.42 + i * 0.16)}
                    fill="none"
                    stroke={i === 0 ? '#38bdf8' : i === 1 ? '#fbbf24' : '#f472b6'}
                    strokeWidth={i === 1 ? 4.5 : 2.5}
                    strokeDasharray={i === 0 ? '14 10' : undefined}
                    opacity="0.76"
                  />
                  <circle cx={r} cy="0" r="8" fill="#fde047" filter="url(#softGlow)" />
                </g>
              ))}
              {/* 榫卯/精密结构动态飞入咬合动画 */}
              {/* 底部主梁 */}
              <g transform={`translate(0, ${offsetOut * 0.6})`}>
                <rect x="-210" y="34" width="420" height="36" rx="8" fill="url(#goldMetalGrad)" />
                <rect x="-56" y="16" width="112" height="22" rx="4" fill="#b45309" />
              </g>
              {/* 左侧飞入榫臂 */}
              <g transform={`translate(${-offsetOut}, 0)`}>
                <polygon points="-240,-24 -42,-24 -18,16 -210,16" fill="url(#cyanGlassGrad)" stroke="#38bdf8" strokeWidth="3" />
                <rect x="-150" y="-58" width="118" height="34" rx="6" fill="url(#goldMetalGrad)" />
              </g>
              {/* 右侧飞入榫臂 */}
              <g transform={`translate(${offsetOut}, 0)`}>
                <polygon points="240,-24 42,-24 18,16 210,16" fill="url(#cyanGlassGrad)" stroke="#38bdf8" strokeWidth="3" />
                <rect x="32" y="-58" width="118" height="34" rx="6" fill="url(#goldMetalGrad)" />
              </g>
              {/* 顶部核心斗拱冠锁 */}
              <g transform={`translate(0, ${-offsetOut * 0.9})`}>
                <polygon points="-185,-96 185,-96 135,-56 -135,-56" fill="url(#crimsonGoldGrad)" stroke="#fde047" strokeWidth="3" />
                <circle cx="0" cy="-76" r="16" fill="#fef08a" filter="url(#softGlow)" />
              </g>
              {/* 咬合瞬间能量光波 */}
              {shockR > 0 && (
                <circle cx="0" cy="-16" r={shockR} fill="none" stroke="#fde047" strokeWidth="5" opacity={shockOp} />
              )}
            </g>
          </g>
        );
      }

      /* ==================== 6. 风云激荡·电闪雷鸣城楼与火凤余烬 ==================== */
      case 'story-epic-storm': {
        const flash = Math.sin(sec * 11) > 0.92 ? 0.55 : 0;
        const flagWave = Math.sin(sec * 10) * 18;
        return (
          <g>
            <rect width={W} height={H} fill="url(#epicStormSky)" />
            {/* 破云而出的万丈烈焰金光束 */}
            <g opacity="0.45">
              {[-2, -1, 0, 1, 2].map((idx) => (
                <polygon
                  key={idx}
                  points={`${W * 0.5 + idx * 90},0 ${W * 0.5 + idx * 240 - 70},${H} ${W * 0.5 + idx * 240 + 70},${H}`}
                  fill={idx % 2 === 0 ? '#f59e0b' : '#f43f5e'}
                  opacity={0.18 + Math.sin(sec * 2 + idx) * 0.08}
                />
              ))}
            </g>
            {/* 动态雷电光弧 */}
            <path
              d={`M ${W * 0.68},0 L ${W * 0.61},${H * 0.18} L ${W * 0.67},${H * 0.24} L ${W * 0.55},${H * 0.48}`}
              fill="none"
              stroke="#fef08a"
              strokeWidth={flash > 0 ? 7 : 2.5}
              opacity={flash > 0 ? 0.95 : 0.28}
              filter="url(#softGlow)"
            />
            {/* 翻涌暗紫绯红战云 */}
            {[0, 1, 2, 3].map((c) => {
              const cx = ((c * 380 + sec * (36 + c * 12)) % (W + 500)) - 250;
              return (
                <ellipse
                  key={c}
                  cx={cx}
                  cy={H * (0.24 + (c % 2) * 0.1)}
                  rx={260}
                  ry={68}
                  fill={c % 2 === 0 ? '#4c1d95' : '#881337'}
                  opacity="0.56"
                  filter="url(#heavyBlur)"
                />
              );
            })}
            {/* 雄浑关隘城墙与迎风猎猎战旗 */}
            <path
              d={`M 0,${horizonY + 80} L 0,${horizonY - 20} L ${W * 0.24},${horizonY - 20} L ${W * 0.28},${horizonY - 95} L ${W * 0.72},${horizonY - 95} L ${W * 0.76},${horizonY - 20} L ${W},${horizonY - 20} L ${W},${H} L 0,${H} Z`}
              fill="#19081c"
            />
            {/* 城垛金边火光反射 */}
            <line x1={W * 0.28} y1={horizonY - 95} x2={W * 0.72} y2={horizonY - 95} stroke="#fb923c" strokeWidth="5" opacity="0.85" />
            {/* 城头巨幅战旗 */}
            <g transform={`translate(${W * 0.5}, ${horizonY - 95})`}>
              <line x1="0" y1="0" x2="0" y2="-230" stroke="#fde047" strokeWidth="7" />
              <path
                d={`M 0,-225 Q 90,${-245 + flagWave} 185,${-205 - flagWave} L 160,${-135 - flagWave * 0.7} Q 80,${-160 + flagWave} 0,-145 Z`}
                fill="url(#crimsonGoldGrad)"
              />
            </g>
            {/* 漫天翻飞的炽热火星余烬 */}
            {Array.from({ length: 36 }).map((_, i) => {
              const ex = ((hash01(i * 6.1) * W + sec * (85 + (i % 4) * 35)) % (W + 80)) - 40;
              const ey = ((H - hash01(i * 9.7) * H - sec * (95 + (i % 5) * 30)) % H + H) % H;
              return (
                <circle
                  key={i}
                  cx={ex}
                  cy={ey}
                  r={2 + (i % 4) * 1.4}
                  fill={i % 2 === 0 ? '#fde047' : '#fb7185'}
                  opacity="0.88"
                  filter="url(#softGlow)"
                />
              );
            })}
            {flash > 0 && <rect width={W} height={H} fill="#fef9c3" opacity={flash * 0.22} />}
          </g>
        );
      }

      /* ==================== 7. 上元灯会·万灯齐飞百花烟火 ==================== */
      case 'story-lantern-festival': {
        return (
          <g>
            <rect width={W} height={H} fill="url(#festivalVioletSky)" />
            <FireworkBurst cx={W * 0.5} cy={H * 0.27} sec={sec} period={3.6} delay={0.1} maxRadius={195} primary="#fde047" secondary="#f472b6" />
            <FireworkBurst cx={W * 0.2} cy={H * 0.34} sec={sec} period={4.2} delay={1.3} maxRadius={145} primary="#34d399" secondary="#38bdf8" />
            <FireworkBurst cx={W * 0.8} cy={H * 0.32} sec={sec} period={4.5} delay={2.4} maxRadius={155} primary="#fb923c" secondary="#fde047" />
            {/* 水岸长桥与拱桥倒影 */}
            <path
              d={`M 0,${horizonY + 25} Q ${W * 0.25},${horizonY - 60} ${W * 0.5},${horizonY + 12} Q ${W * 0.75},${horizonY - 60} ${W},${horizonY + 25} L ${W},${horizonY + 55} L 0,${horizonY + 55} Z`}
              fill="#1e1038"
            />
            <path
              d={`M 0,${horizonY + 25} Q ${W * 0.25},${horizonY - 60} ${W * 0.5},${horizonY + 12} Q ${W * 0.75},${horizonY - 60} ${W},${horizonY + 25}`}
              fill="none"
              stroke="#fbbf24"
              strokeWidth="4.5"
            />
            <rect x="0" y={horizonY + 52} width={W} height={H - horizonY} fill="url(#festivalWaterGrad)" />
            {/* 34盏彩色祈福河灯与升空天灯 */}
            {Array.from({ length: 34 }).map((_, i) => {
              const lx = hash01(i * 4.7) * W + Math.sin(sec * 1.4 + i) * 28;
              const speed = 44 + hash01(i * 8.3) * 62;
              const ly = ((H * 0.95 - sec * speed + hash01(i * 2.9) * H) % (H * 1.1) + H * 1.1) % (H * 1.1) - 60;
              const hue: 'gold' | 'crimson' | 'jade' = i % 3 === 0 ? 'gold' : i % 3 === 1 ? 'crimson' : 'jade';
              return <SkyLantern key={i} x={lx} y={ly} scale={0.6 + (i % 4) * 0.28} flicker={Math.sin(sec * 8 + i) * 0.5 + 0.5} hue={hue} />;
            })}
          </g>
        );
      }

      /* ==================== 8. 算力光路·3D赛博神经光缆隧道 ==================== */
      case 'story-quantum-hyperway': {
        const cx = W * 0.5;
        const cy = isVertical ? H * 0.49 : H * 0.5;
        return (
          <g>
            <rect width={W} height={H} fill="url(#cyberNeonSky)" />
            {/* 3D 透视高速光环隧道不断迎面扑来 */}
            {Array.from({ length: 12 }).map((_, i) => {
              const prog = ((sec * 0.85 + i / 12) % 1);
              const s = Math.pow(prog, 2.3);
              const w = 80 + s * W * 1.15;
              const h = 80 + s * H * 0.85;
              const color = i % 3 === 0 ? '#06b6d4' : i % 3 === 1 ? '#ec4899' : '#facc15';
              return (
                <rect
                  key={i}
                  x={cx - w * 0.5}
                  y={cy - h * 0.5}
                  width={w}
                  height={h}
                  rx={24 * s + 6}
                  fill="none"
                  stroke={color}
                  strokeWidth={2 + s * 6}
                  opacity={Math.sin(prog * Math.PI) * 0.85}
                />
              );
            })}
            {/* 24道射线状高速光纤数据包飙射 */}
            {Array.from({ length: 24 }).map((_, i) => {
              const ang = (i / 24) * Math.PI * 2 + sec * 0.12;
              const p = ((sec * 1.4 + i * 0.13) % 1);
              const r1 = 60 + Math.pow(p, 2) * (W * 0.65);
              const r2 = r1 + 45 + p * 140;
              const col = i % 3 === 0 ? '#38bdf8' : i % 3 === 1 ? '#f472b6' : '#fde047';
              return (
                <line
                  key={i}
                  x1={cx + Math.cos(ang) * r1}
                  y1={cy + Math.sin(ang) * r1}
                  x2={cx + Math.cos(ang) * r2}
                  y2={cy + Math.sin(ang) * r2}
                  stroke={col}
                  strokeWidth={2 + p * 5}
                  strokeLinecap="round"
                  opacity={0.9 - p * 0.4}
                />
              );
            })}
            {/* 中央脉冲量子算力芯片核 */}
            <circle cx={cx} cy={cy} r={140 + Math.sin(sec * 5) * 18} fill="#06b6d4" opacity="0.28" filter="url(#heavyBlur)" />
            <g transform={`translate(${cx}, ${cy}) rotate(${sec * 18})`}>
              <polygon points="0,-115 100,-58 100,58 0,115 -100,58 -100,-58" fill="#082f49" stroke="#38bdf8" strokeWidth="5" />
              <polygon points="0,-78 68,-39 68,39 0,78 -68,39 -68,-39" fill="none" stroke="#ec4899" strokeWidth="3.5" />
              <circle cx="0" cy="0" r={30 + Math.sin(sec * 7) * 5} fill="#fde047" filter="url(#softGlow)" />
            </g>
          </g>
        );
      }

      /* ==================== 9. 极光能源·旋转风电、光伏海与特高压跨城闪电 ==================== */
      case 'story-aurora-energy': {
        const ridgeY = isVertical ? H * 0.65 : H * 0.68;
        const turbines = [
          { x: W * 0.2, y: ridgeY - 30, sc: 1.05, spd: 95 },
          { x: W * 0.48, y: ridgeY - 58, sc: 1.32, spd: 82 },
          { x: W * 0.78, y: ridgeY - 22, sc: 0.96, spd: 108 },
        ];
        return (
          <g>
            <rect width={W} height={H} fill="url(#auroraEnergySky)" />
            {/* 绚丽翡翠-天青极光帷幕 */}
            {[0, 1].map((a) => (
              <path
                key={a}
                d={`M -80,${H * (0.24 + a * 0.09)} Q ${W * 0.35},${H * 0.14 + Math.sin(sec * 1.3 + a) * 55} ${W * 0.72},${H * 0.3} T ${W + 80},${H * 0.22}`}
                fill="none"
                stroke={a === 0 ? '#10b981' : '#38bdf8'}
                strokeWidth={95}
                opacity="0.34"
                filter="url(#heavyBlur)"
              />
            ))}
            {/* 旭日橙金地平线光辉 */}
            <circle cx={W * 0.5} cy={ridgeY} r={260} fill="#fb923c" opacity="0.34" filter="url(#heavyBlur)" />
            {/* 远景新能源山岭与光伏波浪阵列 */}
            <path
              d={`M -60,${ridgeY + 20} Q ${W * 0.3},${ridgeY - 110} ${W * 0.58},${ridgeY - 35} T ${W + 60},${ridgeY - 65} L ${W + 60},${H} L -60,${H} Z`}
              fill="#064e3b"
            />
            {/* 动态旋转风力发电机群 */}
            {turbines.map((tb, idx) => (
              <g key={idx} transform={`translate(${tb.x}, ${tb.y}) scale(${tb.sc})`}>
                <polygon points="-8,180 8,180 4,0 -4,0" fill="#e2e8f0" />
                <g transform={`rotate(${sec * tb.spd + idx * 45})`}>
                  {[0, 120, 240].map((deg) => (
                    <path
                      key={deg}
                      d="M 0,0 L -6,-18 L -2,-112 L 3,-112 L 5,-14 Z"
                      fill="#ffffff"
                      transform={`rotate(${deg})`}
                    />
                  ))}
                  <circle cx="0" cy="0" r="9" fill="#34d399" />
                </g>
              </g>
            ))}
            {/* 特高压电网流光电流脉冲横贯全屏 */}
            <path
              d={`M 0,${ridgeY + 95} Q ${W * 0.25},${ridgeY + 45} ${W * 0.5},${ridgeY + 95} T ${W},${ridgeY + 85}`}
              fill="none"
              stroke="#fde047"
              strokeWidth="5"
              strokeDasharray="34 26"
              strokeDashoffset={-sec * 240}
              filter="url(#softGlow)"
            />
            <path
              d={`M 0,${ridgeY + 135} Q ${W * 0.3},${ridgeY + 90} ${W * 0.6},${ridgeY + 145} T ${W},${ridgeY + 125}`}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="4"
              strokeDasharray="24 22"
              strokeDashoffset={-sec * 190}
            />
          </g>
        );
      }

      /* ==================== 10. 星辰大海·弯曲地球大气层与火箭升空轨道 ==================== */
      case 'story-orbital-odyssey': {
        const rocketT = Math.min(1, sec / 5.5);
        const rx = interpolate(rocketT, [0, 1], [W * 0.16, W * 0.82]);
        const ry = interpolate(rocketT, [0, 0.5, 1], [H * 0.72, H * 0.36, H * 0.24]);
        return (
          <g>
            <rect width={W} height={H} fill="url(#orbitalCosmosSky)" />
            {Array.from({ length: 65 }).map((_, i) => (
              <circle
                key={i}
                cx={hash01(i * 15.1) * W}
                cy={hash01(i * 21.7) * H * 0.72}
                r={1.2 + (i % 3) * 1.1}
                fill={i % 4 === 0 ? '#a78bfa' : '#ffffff'}
                opacity={0.35 + (Math.sin(sec * 3 + i) * 0.5 + 0.5) * 0.65}
              />
            ))}
            {/* 璀璨弯曲地球大气层辉光 */}
            <circle cx={W * 0.5} cy={H * 1.24} r={W * 0.94} fill="url(#earthLimbGlow)" />
            <circle cx={W * 0.5} cy={H * 1.24} r={W * 0.88} fill="#07152e" stroke="#38bdf8" strokeWidth="7" filter="url(#softGlow)" />
            {/* 火箭烈焰弧形尾迹与飞行器 */}
            <path
              d={`M ${W * 0.12},${H * 0.78} Q ${W * 0.42},${H * 0.4} ${rx},${ry}`}
              fill="none"
              stroke="url(#rocketTrailGrad)"
              strokeWidth="12"
              strokeLinecap="round"
              filter="url(#softGlow)"
            />
            <circle cx={rx} cy={ry} r={22 + Math.sin(sec * 12) * 5} fill="#fde047" filter="url(#softGlow)" />
            <circle cx={rx} cy={ry} r="9" fill="#ffffff" />
          </g>
        );
      }

      /* ==================== 11. 大洋风云·霓虹都市/海防态势电影剧场 ==================== */
      case 'story-geopolitics-horizon': {
        const sweepAngle = -35 + Math.sin(sec * 1.2) * 32;
        return (
          <g>
            <rect width={W} height={H} fill="url(#geoNoirSky)" />
            {/* 跨洲态势全息光弧 */}
            {[0, 1, 2].map((arc) => {
              const yA = H * (0.34 + arc * 0.08);
              return (
                <path
                  key={arc}
                  d={`M ${W * 0.08},${yA + 120} Q ${W * 0.5},${yA - 120} ${W * 0.92},${yA + 90}`}
                  fill="none"
                  stroke={arc === 0 ? '#ef4444' : arc === 1 ? '#f59e0b' : '#38bdf8'}
                  strokeWidth={arc === 0 ? 4.5 : 3}
                  strokeDasharray="18 14"
                  strokeDashoffset={-sec * (120 + arc * 35)}
                  opacity="0.82"
                />
              );
            })}
            {/* 探照灯扫光 */}
            <g transform={`translate(${W * 0.25}, ${horizonY + 40}) rotate(${sweepAngle})`} opacity="0.26">
              <polygon points="0,0 -95,-760 95,-760" fill="#38bdf8" />
            </g>
            <g transform={`translate(${W * 0.76}, ${horizonY + 40}) rotate(${-sweepAngle * 0.8})`} opacity="0.24">
              <polygon points="0,0 -85,-720 85,-720" fill="#f59e0b" />
            </g>
            {/* 都市剪影与暖琥珀灯光 */}
            {Array.from({ length: 16 }).map((_, i) => {
              const bw = W / 16 + 8;
              const bh = 120 + hash01(i * 9.3) * 260;
              const bx = i * (W / 16) - 4;
              return (
                <g key={i}>
                  <rect x={bx} y={horizonY + 40 - bh} width={bw} height={bh + 180} fill="#0c1224" />
                  <rect
                    x={bx + 10}
                    y={horizonY + 40 - bh + 18}
                    width={bw - 20}
                    height="6"
                    fill={i % 3 === 0 ? '#ef4444' : i % 2 === 0 ? '#fbbf24' : '#38bdf8'}
                    opacity="0.78"
                  />
                </g>
              );
            })}
            {/* 斜向电影雨丝 */}
            {Array.from({ length: 38 }).map((_, i) => {
              const rx = hash01(i * 7.1) * W;
              const ry = ((hash01(i * 11.9) * H + sec * 680) % (H + 120)) - 60;
              return (
                <line
                  key={i}
                  x1={rx}
                  y1={ry}
                  x2={rx - 14}
                  y2={ry + 48}
                  stroke="#bae6fd"
                  strokeWidth="1.6"
                  opacity="0.32"
                />
              );
            })}
          </g>
        );
      }

      /* ==================== 12. 全片高潮·璀璨极光星幕收束 ==================== */
      case 'story-climax-apotheosis':
      default: {
        const cx = W * 0.5;
        const cy = isVertical ? H * 0.45 : H * 0.48;
        const verdict = (meta.quoteText || spec.subline || spec.headline || title).trim();
        return (
          <g>
            <rect width={W} height={H} fill="url(#apotheosisSky)" />
            {/* 璀璨极光光幕 */}
            <path
              d={`M -100,${H * 0.32} Q ${W * 0.32},${H * 0.16 + Math.sin(sec * 1.5) * 48} ${W * 0.68},${H * 0.36} T ${W + 100},${H * 0.24}`}
              fill="none"
              stroke="url(#rainbowAurora)"
              strokeWidth={150}
              opacity="0.4"
              filter="url(#heavyBlur)"
            />
            {/* 剧院顶部聚光灯 */}
            <polygon
              points={`${cx},0 ${cx - W * 0.42},${H} ${cx + W * 0.42},${H}`}
              fill="url(#spotlightBeam)"
              opacity="0.45"
            />
            {/* 旋转双金光星环 */}
            <g transform={`translate(${cx}, ${cy})`}>
              <circle cx="0" cy="0" r={isVertical ? 260 : 210} fill="none" stroke="#fbbf24" strokeWidth="3" strokeDasharray="16 14" opacity="0.55" transform={`rotate(${sec * 12})`} />
              <circle cx="0" cy="0" r={isVertical ? 210 : 170} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeDasharray="10 12" opacity="0.48" transform={`rotate(${-sec * 18})`} />
            </g>
            {/* 漫天上升璀璨金星 */}
            {Array.from({ length: 34 }).map((_, i) => {
              const sx = hash01(i * 5.3) * W;
              const sy = ((H - (sec * (55 + (i % 4) * 24) + hash01(i * 9.1) * H)) % H + H) % H;
              return (
                <circle
                  key={i}
                  cx={sx}
                  cy={sy}
                  r={2.2 + (i % 3) * 1.5}
                  fill={i % 3 === 0 ? '#fde047' : i % 3 === 1 ? '#f472b6' : '#38bdf8'}
                  opacity="0.88"
                />
              );
            })}
            {/* 高潮主旨金句（用 foreignObject 优雅居中排版，仅在高潮镜呈现） */}
            <foreignObject x={safeX} y={cy - 150} width={W - safeX * 2} height={320}>
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  padding: '28px 36px',
                  borderRadius: 28,
                  background: 'rgba(10, 12, 32, 0.56)',
                  border: '2px solid rgba(251, 191, 36, 0.55)',
                  boxShadow: '0 24px 70px rgba(0, 0, 0, 0.55)',
                  backdropFilter: 'blur(12px)',
                }}
              >
                <div
                  style={{
                    color: '#fde68a',
                    fontSize: isVertical ? 24 : 22,
                    fontWeight: 800,
                    letterSpacing: 6,
                    marginBottom: 18,
                    fontFamily: bodyFont,
                  }}
                >
                  {meta.stampText || '核心洞察 · 一句点透'}
                </div>
                <div
                  style={{
                    color: '#ffffff',
                    fontSize: isVertical ? 44 : 40,
                    fontWeight: 900,
                    lineHeight: 1.4,
                    textShadow: '0 6px 26px rgba(251, 191, 36, 0.45)',
                    fontFamily: titleFont,
                  }}
                >
                  “{verdict}”
                </div>
              </div>
            </foreignObject>
          </g>
        );
      }
    }
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#090a1a', overflow: 'hidden' }}>
      {/* 100% 全幅 1080p 动态动画世界（带电影级推拉平移摄影机） */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid slice"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          transform: `translate(${camPanX}px, ${camPanY}px) scale(${camScale})`,
          transformOrigin: '50% 48%',
        }}
      >
        <defs>
          <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="10" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="heavyBlur" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="36" />
          </filter>

          {/* 鲜艳绚丽的多彩天空与材质渐变库 */}
          <linearGradient id="tangNightSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#141342" />
            <stop offset="42%" stopColor="#4c1554" />
            <stop offset="76%" stopColor="#9f1d45" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <radialGradient id="imperialMoon" cx="45%" cy="42%" r="55%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="55%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#f97316" />
          </radialGradient>
          <linearGradient id="tangWaterGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2e1142" />
            <stop offset="48%" stopColor="#13224a" />
            <stop offset="100%" stopColor="#070a1c" />
          </linearGradient>
          <linearGradient id="goldSilkRibbon" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="50%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#2dd4bf" />
          </linearGradient>

          <linearGradient id="changanAvenueSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0d1b4c" />
            <stop offset="55%" stopColor="#2d1963" />
            <stop offset="100%" stopColor="#831843" />
          </linearGradient>
          <linearGradient id="avenueGroundGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1a1647" />
            <stop offset="45%" stopColor="#0d2240" />
            <stop offset="100%" stopColor="#050b1c" />
          </linearGradient>

          <linearGradient id="emeraldDawnSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#075985" />
            <stop offset="45%" stopColor="#0d9488" />
            <stop offset="82%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#fb7185" />
          </linearGradient>
          <radialGradient id="mineralSun" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#f97316" />
          </radialGradient>
          <linearGradient id="azuritePeak" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284c7" />
            <stop offset="55%" stopColor="#0f766e" />
            <stop offset="100%" stopColor="#064e3b" />
          </linearGradient>
          <linearGradient id="malachitePeak" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="48%" stopColor="#047857" />
            <stop offset="100%" stopColor="#052e2b" />
          </linearGradient>
          <linearGradient id="waterfallFlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="60%" stopColor="#a7f3d0" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="jadeRiverGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f766e" />
            <stop offset="55%" stopColor="#083344" />
            <stop offset="100%" stopColor="#04121c" />
          </linearGradient>

          <linearGradient id="dunhuangCosmosSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#172554" />
            <stop offset="48%" stopColor="#4a1d96" />
            <stop offset="82%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
          <radialGradient id="desertSun" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="65%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#e11d48" />
          </radialGradient>
          <linearGradient id="duneFar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ea580c" />
            <stop offset="100%" stopColor="#7c2d12" />
          </linearGradient>
          <linearGradient id="duneMid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#431407" />
          </linearGradient>

          <linearGradient id="celestialCraftSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0c1944" />
            <stop offset="55%" stopColor="#1e1b4b" />
            <stop offset="100%" stopColor="#090d22" />
          </linearGradient>
          <linearGradient id="goldMetalGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id="cyanGlassGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="rgba(56,189,248,0.55)" />
            <stop offset="100%" stopColor="rgba(14,116,144,0.85)" />
          </linearGradient>
          <linearGradient id="crimsonGoldGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#be123c" />
            <stop offset="55%" stopColor="#e11d48" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>

          <linearGradient id="epicStormSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e1038" />
            <stop offset="48%" stopColor="#701a4a" />
            <stop offset="82%" stopColor="#c2410c" />
            <stop offset="100%" stopColor="#19081c" />
          </linearGradient>
          <linearGradient id="festivalVioletSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="52%" stopColor="#581c87" />
            <stop offset="100%" stopColor="#9d174d" />
          </linearGradient>
          <linearGradient id="festivalWaterGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b0764" />
            <stop offset="60%" stopColor="#172554" />
            <stop offset="100%" stopColor="#070a1a" />
          </linearGradient>

          <linearGradient id="cyberNeonSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#08122f" />
            <stop offset="50%" stopColor="#18124a" />
            <stop offset="100%" stopColor="#05081a" />
          </linearGradient>
          <linearGradient id="auroraEnergySky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#062c3b" />
            <stop offset="48%" stopColor="#065f46" />
            <stop offset="84%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#041f1c" />
          </linearGradient>
          <linearGradient id="orbitalCosmosSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#05081c" />
            <stop offset="52%" stopColor="#1e1b4b" />
            <stop offset="100%" stopColor="#0c4a6e" />
          </linearGradient>
          <radialGradient id="earthLimbGlow" cx="50%" cy="20%" r="75%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.82" />
            <stop offset="40%" stopColor="#818cf8" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#05081c" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="rocketTrailGrad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.1" />
            <stop offset="55%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#fef08a" />
          </linearGradient>
          <linearGradient id="geoNoirSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0c1530" />
            <stop offset="55%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#450a1a" />
          </linearGradient>
          <linearGradient id="apotheosisSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#131138" />
            <stop offset="50%" stopColor="#2e1065" />
            <stop offset="100%" stopColor="#0a0c1f" />
          </linearGradient>
          <linearGradient id="rainbowAurora" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="35%" stopColor="#c084fc" />
            <stop offset="70%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#fbbf24" />
          </linearGradient>
          <linearGradient id="spotlightBeam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#fef08a" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="lanternGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="60%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#fef08a" />
          </linearGradient>
          <linearGradient id="lanternCrimson" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#be123c" />
            <stop offset="65%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#fde047" />
          </linearGradient>
          <linearGradient id="lanternJade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" />
            <stop offset="65%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#fef08a" />
          </linearGradient>
        </defs>

        {renderAnimatedWorld()}
      </svg>

      {/* 底部柔光影院渐隐遮罩（仅用于托底底部字幕清晰可读，绝不压暗画面中央动画！） */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: isVertical ? '29%' : '22%',
          background: 'linear-gradient(180deg, rgba(6,8,20,0) 0%, rgba(6,8,20,0.78) 62%, rgba(4,6,15,0.94) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 顶部极简透明电影标题标牌（严格安全区内绝不裁切，绝不在画面正中放重复字幕黑框！） */}
      {spec.kind !== 'story-climax-apotheosis' && (
        <div
          style={{
            position: 'absolute',
            top: safeTop,
            left: safeX,
            right: safeX,
            zIndex: 12,
            opacity: enterSp,
            transform: `translateY(${interpolate(enterSp, [0, 1], [14, 0])}px)`,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 18,
            pointerEvents: 'none',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: showHeroStat ? '72%' : '100%' }}>
            <span
              style={{
                alignSelf: 'flex-start',
                padding: '6px 18px',
                borderRadius: 999,
                background: badgeStyle.bg,
                border: `1.5px solid ${badgeStyle.border}`,
                boxShadow: `0 6px 24px rgba(0,0,0,0.35)`,
                color: badgeStyle.text,
                fontSize: isVertical ? 21 : 18,
                fontWeight: 800,
                letterSpacing: 3,
                fontFamily: bodyFont,
              }}
            >
              {spec.kicker}
            </span>
            <div
              style={{
                color: '#ffffff',
                fontSize: isVertical ? 44 : 38,
                fontWeight: 900,
                lineHeight: 1.24,
                fontFamily: titleFont,
                textShadow: '0 6px 28px rgba(0,0,0,0.72), 0 0 18px rgba(251,191,36,0.28)',
              }}
            >
              {displayHeadline}
            </div>
          </div>

          {showHeroStat && meta.heroMetric && (
            <div
              style={{
                padding: '10px 20px',
                borderRadius: 16,
                background: 'rgba(10, 14, 34, 0.56)',
                border: `1.5px solid ${badgeStyle.border}`,
                boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
                textAlign: 'right',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  color: '#fde047',
                  fontSize: isVertical ? 34 : 30,
                  fontWeight: 900,
                  lineHeight: 1.1,
                  fontFamily: titleFont,
                }}
              >
                {meta.heroMetric}
              </div>
              {meta.heroLabel && (
                <div
                  style={{
                    color: '#e2e8f0',
                    fontSize: 16,
                    fontWeight: 700,
                    marginTop: 4,
                    fontFamily: bodyFont,
                  }}
                >
                  {meta.heroLabel.slice(0, 10)}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
