import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditorialSceneSpec, PillarId } from '../../shared/types';
import { CinematicMotionScene, isCinematicMotionKind } from './CinematicMotionScenes';
import { StoryCinemaWorld, isStoryCinemaKind } from './StoryCinemaWorlds';
import { DocumentaryWorld, isDocumentaryWorldKind } from './DocumentaryWorld';
import { TechMotionScene, isTechMotionKind } from './TechMotionScenes';
import { ViralMotionScene, isViralMotionKind } from './ViralMotionScenes';
import type { DocumentaryStylePreset, SceneItem } from '../../shared/types';

interface EditorialHtmlSceneProps {
  spec: EditorialSceneSpec;
  scene?: SceneItem;
  pillar: PillarId;
  title: string;
  isVertical: boolean;
  stylePreset?: DocumentaryStylePreset;
  durationFrames?: number;
}

const THEME_PALETTES: Record<
  PillarId,
  {
    bg: string;
    cardBg: string;
    accent: string;
    secondary: string;
    grid: string;
    softGlow: string;
    badgeBg: string;
  }
> = {
  'huaxia-history': {
    bg: 'radial-gradient(circle at 50% 25%, #231509 0%, #100a06 55%, #070504 100%)',
    cardBg: 'rgba(22, 15, 9, 0.86)',
    accent: '#f59e0b',
    secondary: '#fde68a',
    grid: 'rgba(245, 158, 11, 0.08)',
    softGlow: 'rgba(245, 158, 11, 0.22)',
    badgeBg: 'rgba(245, 158, 11, 0.14)',
  },
  'china-tech': {
    bg: 'radial-gradient(circle at 50% 22%, #071e34 0%, #050d1a 56%, #030712 100%)',
    cardBg: 'rgba(8, 18, 34, 0.86)',
    accent: '#38bdf8',
    secondary: '#7dd3fc',
    grid: 'rgba(56, 189, 248, 0.09)',
    softGlow: 'rgba(56, 189, 248, 0.22)',
    badgeBg: 'rgba(56, 189, 248, 0.14)',
  },
  'west-insight': {
    bg: 'radial-gradient(circle at 50% 24%, #200d12 0%, #0d0c12 56%, #060609 100%)',
    cardBg: 'rgba(17, 15, 22, 0.88)',
    accent: '#ef4444',
    secondary: '#fbbf24',
    grid: 'rgba(248, 113, 113, 0.08)',
    softGlow: 'rgba(239, 68, 68, 0.2)',
    badgeBg: 'rgba(239, 68, 68, 0.14)',
  },
};

const AMBIENT_PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  x: ((i * 73 + 17) % 94) + 3,
  y: ((i * 41 + 23) % 88) + 6,
  r: 2 + (i % 4) * 1.4,
  speed: 10 + (i % 5) * 6,
  phase: i * 0.9,
}));

/**
 * 动态数字滚屏计数器：把 "1321 Token/s" / "1050MW" / "54.9%" 在入场弹簧阶段从 0 滚动到真实值
 */
function animateMetricDisplay(display: string, progress: number): string {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 0.985) return display;
  return display.replace(/\d+(?:,\d{3})*(?:\.\d+)?/, (numStr) => {
    const clean = numStr.replace(/,/g, '');
    const target = Number(clean);
    if (!Number.isFinite(target) || target === 0) return numStr;
    const decMatch = clean.match(/\.(\d+)/);
    const decimals = decMatch ? decMatch[1].length : 0;
    const current = target * p;
    const formatted = decimals > 0 ? current.toFixed(decimals) : String(Math.round(current));
    if (numStr.includes(',')) {
      const [intPart, fracPart] = formatted.split('.');
      const withComma = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return fracPart ? `${withComma}.${fracPart}` : withComma;
    }
    return formatted;
  });
}

/**
 * 百万粉头部知识/时政/历史大 V 级全屏超清 HTML/SVG 视觉奇观引擎（原生 1080p 矢量锐利度）
 * 严格遵循抖音 9:16 防遮挡安全区（底部保留 480px 给字幕与抖音 UI）及 B站 16:9 宽银幕构图
 */
export const EditorialHtmlScene: React.FC<EditorialHtmlSceneProps> = ({
  spec,
  scene,
  pillar,
  title,
  isVertical,
  stylePreset,
  durationFrames = 150,
}) => {
  // v7.0 大V爆款混剪 & 物理隐喻引擎（彻底废除循环 1234 黑框，支持真机多机位+Vox浅米白反转！）
  if (isViralMotionKind(spec.kind) && scene) {
    return (
      <ViralMotionScene
        spec={spec}
        scene={scene}
        pillar={pillar}
        title={title}
        isVertical={isVertical}
        durationFrames={durationFrames}
      />
    );
  }

  // v6.0 现代硬核科技差异化动态信息图组件
  if (isTechMotionKind(spec.kind)) {
    return (
      <TechMotionScene
        spec={spec}
        pillar={pillar}
        title={title}
        isVertical={isVertical}
      />
    );
  }

  // v5.0 统一视觉圣经纪录片动态画面（暗金海图 / 比例尺 / 工程剖面蓝图）
  if (isDocumentaryWorldKind(spec.kind)) {
    return (
      <DocumentaryWorld
        spec={spec}
        pillar={pillar}
        stylePreset={stylePreset}
        isVertical={isVertical}
      />
    );
  }

  // 仅对历史赛道启用统一暗金纪录片世界，绝不劫持科技赛道强行画古风罗盘海图！
  if (stylePreset && pillar === 'huaxia-history') {
    const mappedKind: EditorialSceneSpec['kind'] =
      spec.bars && spec.bars.length > 0
        ? 'doc-scale-compare'
        : spec.specs && spec.specs.length > 0
        ? 'doc-mechanism-blueprint'
        : spec.mapRoute
        ? 'doc-nautical-map'
        : 'doc-archival-still';
    return (
      <DocumentaryWorld
        spec={{ ...spec, kind: mappedKind }}
        pillar={pillar}
        stylePreset={stylePreset}
        isVertical={isVertical}
      />
    );
  }

  // 最新一代 12 大全幅电影级故事动画世界（绚丽多彩、会讲故事、无暗黑 PPT 方框）
  if (isStoryCinemaKind(spec.kind)) {
    return <StoryCinemaWorld spec={spec} pillar={pillar} title={title} isVertical={isVertical} />;
  }

  // 兼容旧项目 cinema-* 映射至全新绚丽故事动画世界
  if (isCinematicMotionKind(spec.kind)) {
    const legacyUpgradeMap: Partial<Record<EditorialSceneSpec['kind'], EditorialSceneSpec['kind']>> = {
      'cinema-history-scroll': 'story-palace-lanterns',
      'cinema-kinetic-opener': pillar === 'huaxia-history' ? 'story-emerald-mountains' : pillar === 'west-insight' ? 'story-geopolitics-horizon' : 'story-quantum-hyperway',
      'cinema-chip-neural': 'story-quantum-hyperway',
      'cinema-energy-grid': 'story-aurora-energy',
      'cinema-deep-space': 'story-orbital-odyssey',
      'cinema-geopolitics-radar': 'story-geopolitics-horizon',
      'cinema-industrial-clash': 'story-epic-storm',
      'cinema-climax-verdict': 'story-climax-apotheosis',
    };
    const upgradedKind = legacyUpgradeMap[spec.kind];
    if (upgradedKind) {
      return (
        <StoryCinemaWorld
          spec={{ ...spec, kind: upgradedKind }}
          pillar={pillar}
          title={title}
          isVertical={isVertical}
        />
      );
    }
    return <CinematicMotionScene spec={spec} pillar={pillar} title={title} isVertical={isVertical} />;
  }

  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const theme = THEME_PALETTES[pillar] ?? THEME_PALETTES['china-tech'];
  const isHistory = pillar === 'huaxia-history';
  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';
  const bodyFont = '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  const enterSp = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 128 },
  });
  const gridShift = sec * 18;
  // 长镜头内持续微推运镜（6~9 秒内始终保持高级电影动势，绝不僵死）
  const cameraScale = interpolate(sec, [0, 8], [1.0, 1.036], { extrapolateRight: 'clamp' });
  const sweepPos = ((sec * 28) % 160) - 30;
  const auraPulse = 0.72 + Math.sin(sec * 2.2) * 0.22;

  // 安全区画布内边距：确保所有信息可视化内容绝不与底部字幕重叠
  const containerPad = isVertical
    ? { top: 126, bottom: 482, left: 56, right: 56 }
    : { top: 122, bottom: 126, left: 92, right: 92 };

  return (
    <AbsoluteFill style={{ background: theme.bg, overflow: 'hidden' }}>
      {/* 3D 透视纵深矢量地平网格（营造空间景深与科技/史诗大屏质感） */}
      <div
        style={{
          position: 'absolute',
          inset: -90,
          backgroundImage: `linear-gradient(${theme.grid} 1px, transparent 1px), linear-gradient(90deg, ${theme.grid} 1px, transparent 1px)`,
          backgroundSize: '64px 64px',
          transform: `perspective(960px) rotateX(18deg) translate(${-(gridShift % 64)}px, ${-(gridShift * 0.6) % 64}px) scale(1.18)`,
          opacity: 0.9,
        }}
      />

      {/* 动态对角体积光扫束（每隔数秒优雅扫过画面，制造电影质感高光） */}
      <div
        style={{
          position: 'absolute',
          top: '-30%',
          bottom: '-30%',
          left: `${sweepPos}%`,
          width: '26%',
          transform: 'rotate(22deg)',
          background: `linear-gradient(90deg, transparent, ${theme.accent}18 45%, rgba(255,255,255,0.08) 50%, ${theme.accent}14 55%, transparent)`,
          filter: 'blur(18px)',
          pointerEvents: 'none',
        }}
      />

      {/* 顶部呼吸式动态环境光晕 */}
      <div
        style={{
          position: 'absolute',
          top: '-14%',
          left: '10%',
          right: '10%',
          height: '42%',
          background: `radial-gradient(ellipse at center, ${theme.softGlow}, transparent 70%)`,
          filter: 'blur(42px)',
          opacity: auraPulse,
        }}
      />

      {/* 18 枚确定性漂浮微光粒子（无噪点、零闪烁、持续向上视差漂移） */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      >
        {AMBIENT_PARTICLES.map((pt, idx) => {
          const py = (pt.y - (sec * pt.speed * 0.28) % 100 + 100) % 100;
          const px = pt.x + Math.sin(sec * 0.9 + pt.phase) * 1.4;
          const op = 0.16 + (Math.sin(sec * 2.4 + pt.phase) * 0.5 + 0.5) * 0.34;
          return (
            <circle
              key={idx}
              cx={px}
              cy={py}
              r={pt.r * 0.18}
              fill={idx % 3 === 0 ? '#ffffff' : idx % 2 === 0 ? theme.secondary : theme.accent}
              opacity={op}
            />
          );
        })}
      </svg>

      {/* 编辑部主内容区（带微推 3D 镜头动势） */}
      <div
        style={{
          position: 'absolute',
          top: containerPad.top,
          bottom: containerPad.bottom,
          left: containerPad.left,
          right: containerPad.right,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          zIndex: 10,
          transform: `scale(${cameraScale})`,
          transformOrigin: '50% 48%',
        }}
      >
        {/* 统一杂志刊头（极简高级，无廉价装饰） */}
        <div
          style={{
            opacity: enterSp,
            transform: `translateY(${interpolate(enterSp, [0, 1], [18, 0])}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <div
              style={{
                padding: '6px 16px',
                borderRadius: 6,
                background: theme.badgeBg,
                border: `1px solid ${theme.accent}77`,
                color: theme.secondary,
                fontSize: isVertical ? 22 : 19,
                fontWeight: 700,
                letterSpacing: 3,
                fontFamily: bodyFont,
              }}
            >
              {spec.kicker}
            </div>
            <div
              style={{
                flex: 1,
                height: 1,
                background: `linear-gradient(90deg, ${theme.accent}66, transparent)`,
              }}
            />
          </div>

          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 54 : 48,
              fontWeight: 900,
              lineHeight: 1.2,
              letterSpacing: isHistory ? 5 : 2,
              fontFamily: titleFont,
              textShadow: '0 4px 20px rgba(0,0,0,0.6)',
            }}
          >
            {spec.headline}
          </div>

          {spec.subline && (
            <div
              style={{
                marginTop: 10,
                color: 'rgba(226, 232, 240, 0.84)',
                fontSize: isVertical ? 25 : 22,
                lineHeight: 1.4,
                fontFamily: bodyFont,
              }}
            >
              {spec.subline}
            </div>
          )}
        </div>

        {/* 核心全屏可视化主体（按 6 种大 V 视觉模板渲染） */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '22px 0' }}>
          {spec.kind === 'editorial-map' && spec.mapRoute && (
            <EditorialMapWidget
              route={spec.mapRoute}
              theme={theme}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'editorial-chart' && spec.bars && (
            <EditorialChartWidget
              bars={spec.bars}
              theme={theme}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'editorial-timeline' && spec.milestones && (
            <EditorialTimelineWidget
              milestones={spec.milestones}
              theme={theme}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'editorial-versus' && spec.versus && (
            <EditorialVersusWidget
              versus={spec.versus}
              theme={theme}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'editorial-blueprint' && spec.specs && (
            <EditorialBlueprintWidget
              specs={spec.specs}
              pillar={pillar}
              title={title}
              theme={theme}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {(spec.kind === 'editorial-hook' ||
            (spec.kind === 'editorial-map' && !spec.mapRoute) ||
            (spec.kind === 'editorial-chart' && !spec.bars) ||
            (spec.kind === 'editorial-timeline' && !spec.milestones) ||
            (spec.kind === 'editorial-versus' && !spec.versus) ||
            (spec.kind === 'editorial-blueprint' && !spec.specs)) && (
            <EditorialHookWidget
              title={title}
              subline={spec.subline}
              pillar={pillar}
              theme={theme}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ==================== 1. 动态地缘/丝路/高铁矢量地图 ==================== */
const EditorialMapWidget: React.FC<{
  route: NonNullable<EditorialSceneSpec['mapRoute']>;
  theme: (typeof THEME_PALETTES)['china-tech'];
  frame: number;
  fps: number;
  isVertical: boolean;
  bodyFont: string;
}> = ({ route, theme, frame, fps, isVertical, bodyFont }) => {
  const drawProgress = interpolate(frame, [Math.round(fps * 0.15), Math.round(fps * 1.9)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const nodes = route.nodes;
  const W = 960;
  const H = isVertical ? 680 : 480;
  const pts = nodes.map((n) => ({
    ...n,
    px: (n.x / 100) * W,
    py: (n.y / 100) * H,
  }));

  // 构造平滑贝塞尔航线路径
  let pathD = '';
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) {
      pathD += `M ${pts[i].px} ${pts[i].py}`;
    } else {
      const prev = pts[i - 1];
      const cur = pts[i];
      const cx = (prev.px + cur.px) / 2;
      const cy = (prev.py + cur.py) / 2 - 42;
      pathD += ` Q ${cx} ${cy} ${cur.px} ${cur.py}`;
    }
  }
  const approxLen = 1400;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        borderRadius: 20,
        background: theme.cardBg,
        border: `1.5px solid ${theme.accent}44`,
        padding: 24,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          color: theme.secondary,
          fontSize: isVertical ? 23 : 20,
          fontWeight: 700,
          fontFamily: bodyFont,
        }}
      >
        <span>{route.regionLabel}</span>
        <span style={{ fontFamily: 'Consolas, monospace', fontSize: 18, opacity: 0.7 }}>
          GEO-VECTOR TRACKING
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', flex: 1 }}>
        {/* 经纬辅助线与等高圆环 */}
        {[0.2, 0.4, 0.6, 0.8].map((r) => (
          <React.Fragment key={r}>
            <line x1={0} y1={H * r} x2={W} y2={H * r} stroke="rgba(255,255,255,0.07)" strokeDasharray="6 8" />
            <line x1={W * r} y1={0} x2={W * r} y2={H} stroke="rgba(255,255,255,0.07)" strokeDasharray="6 8" />
          </React.Fragment>
        ))}
        <circle cx={W * 0.5} cy={H * 0.5} r={Math.min(W, H) * 0.42} fill="none" stroke={`${theme.accent}28`} strokeWidth={1.5} />
        <circle cx={W * 0.5} cy={H * 0.5} r={Math.min(W, H) * 0.25} fill="none" stroke={`${theme.accent}1f`} strokeWidth={1.2} />

        {/* 旋转全息雷达扫描扇面 */}
        <g transform={`rotate(${((frame / fps) * 48) % 360} ${W * 0.5} ${H * 0.5})`}>
          <path
            d={`M ${W * 0.5} ${H * 0.5} L ${W * 0.5} ${H * 0.5 - Math.min(W, H) * 0.42} A ${Math.min(W, H) * 0.42} ${Math.min(W, H) * 0.42} 0 0 1 ${W * 0.5 + Math.min(W, H) * 0.24} ${H * 0.5 - Math.min(W, H) * 0.34} Z`}
            fill={`${theme.accent}1c`}
          />
          <line
            x1={W * 0.5}
            y1={H * 0.5}
            x2={W * 0.5}
            y2={H * 0.5 - Math.min(W, H) * 0.42}
            stroke={`${theme.secondary}88`}
            strokeWidth={2}
          />
        </g>

        {/* 底层暗轨 + 动态推进发光主航线 + 循环高速能量脉冲 */}
        <path d={pathD} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={4} strokeDasharray="10 10" />
        <path
          d={pathD}
          fill="none"
          stroke={theme.accent}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={approxLen}
          strokeDashoffset={approxLen * (1 - drawProgress)}
        />
        {drawProgress > 0.85 && (
          <path
            d={pathD}
            fill="none"
            stroke="#ffffff"
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray={`52 ${approxLen}`}
            strokeDashoffset={approxLen - (((frame / fps) * 460) % (approxLen + 120))}
            opacity={0.92}
          />
        )}

        {/* 坐标节点与高亮标牌（随镜头时长依次点亮聚焦环，持续抓住视线） */}
        {pts.map((pt, idx) => {
          const threshold = idx / Math.max(1, pts.length - 1);
          const nodeSp = spring({
            frame: Math.max(0, frame - Math.round(threshold * fps * 1.25)),
            fps,
            config: { damping: 15, stiffness: 155 },
          });
          const activeIdx = Math.floor((frame / fps) / 1.45) % Math.max(1, pts.length);
          const isFocused = idx === activeIdx;
          const pulse = 1 + Math.sin((frame / fps) * 5 + idx) * (isFocused ? 0.34 : 0.18);
          const labelRight = pt.px < W * 0.65;
          return (
            <g key={pt.name} opacity={nodeSp}>
              <circle cx={pt.px} cy={pt.py} r={(isFocused ? 30 : 20) * pulse} fill={`${theme.accent}${isFocused ? '3b' : '22'}`} />
              {isFocused && (
                <circle
                  cx={pt.px}
                  cy={pt.py}
                  r={36 * pulse}
                  fill="none"
                  stroke={theme.secondary}
                  strokeWidth={2}
                  opacity={0.75}
                />
              )}
              <circle cx={pt.px} cy={pt.py} r={isFocused ? 12 : 10} fill="#ffffff" stroke={theme.accent} strokeWidth={4} />
              <g transform={`translate(${labelRight ? pt.px + 20 : pt.px - 236}, ${pt.py - 32})`}>
                <rect
                  width={216}
                  height={64}
                  rx={10}
                  fill={isFocused ? 'rgba(12, 20, 36, 0.96)' : 'rgba(7, 10, 18, 0.92)'}
                  stroke={isFocused ? theme.secondary : `${theme.accent}88`}
                  strokeWidth={isFocused ? 2.5 : 1.5}
                />
                <text
                  x={14}
                  y={28}
                  fill="#ffffff"
                  fontSize={22}
                  fontWeight={800}
                  fontFamily={bodyFont}
                >
                  {pt.name}
                </text>
                {pt.tag && (
                  <text
                    x={14}
                    y={52}
                    fill={theme.secondary}
                    fontSize={16}
                    fontWeight={600}
                    fontFamily={bodyFont}
                  >
                    {pt.tag}
                  </text>
                )}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* ==================== 2. 百万粉爆款多柱冲顶数据大屏 ==================== */
const EditorialChartWidget: React.FC<{
  bars: NonNullable<EditorialSceneSpec['bars']>;
  theme: (typeof THEME_PALETTES)['china-tech'];
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ bars, theme, frame, fps, isVertical, titleFont, bodyFont }) => {
  const maxVal = Math.max(1, ...bars.map((b) => b.value));

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        borderRadius: 20,
        background: theme.cardBg,
        border: `1.5px solid ${theme.accent}44`,
        padding: isVertical ? '36px 32px 28px' : '28px 44px 24px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
      }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-around',
          gap: isVertical ? 24 : 44,
          paddingTop: 44,
          paddingBottom: 18,
          borderBottom: '2px solid rgba(255,255,255,0.16)',
        }}
      >
        {bars.map((bar, idx) => {
          const sp = spring({
            frame: Math.max(0, frame - Math.round(idx * fps * 0.16)),
            fps,
            config: { damping: 15, stiffness: 118 },
          });
          const heightPct = Math.max(12, (bar.value / maxVal) * 86) * sp;
          const isHot = Boolean(bar.highlight);
          const hotPulse = isHot ? 1 + Math.sin((frame / fps) * 4.2) * 0.035 : 1;
          const shimmerY = ((frame / fps) * 75) % 140;
          const animatedDisplay = animateMetricDisplay(bar.display, sp);
          return (
            <div
              key={bar.label}
              style={{
                flex: 1,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                alignItems: 'center',
              }}
            >
              <div
                style={{
                  marginBottom: 14,
                  color: isHot ? theme.secondary : '#f8fafc',
                  fontSize: isVertical ? (isHot ? 36 : 30) : isHot ? 34 : 28,
                  fontWeight: 900,
                  fontFamily: titleFont,
                  opacity: sp,
                  transform: `scale(${hotPulse})`,
                  textShadow: isHot ? `0 0 28px ${theme.accent}, 0 4px 16px rgba(0,0,0,0.8)` : 'none',
                  textAlign: 'center',
                }}
              >
                {animatedDisplay}
              </div>
              <div
                style={{
                  width: '100%',
                  maxWidth: isVertical ? 148 : 180,
                  height: `${heightPct}%`,
                  borderRadius: '14px 14px 0 0',
                  position: 'relative',
                  overflow: 'hidden',
                  background: isHot
                    ? `linear-gradient(180deg, ${theme.secondary}, ${theme.accent})`
                    : 'linear-gradient(180deg, rgba(148,163,184,0.55), rgba(51,65,85,0.45))',
                  border: isHot ? `2.5px solid ${theme.secondary}` : '1px solid rgba(255,255,255,0.18)',
                  boxShadow: isHot ? `0 0 44px ${theme.accent}77, inset 0 2px 12px rgba(255,255,255,0.45)` : 'none',
                }}
              >
                {isHot && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: `${shimmerY - 25}%`,
                      height: '28%',
                      background: 'linear-gradient(180deg, transparent, rgba(255,255,255,0.52), transparent)',
                    }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-around',
          gap: isVertical ? 24 : 44,
          paddingTop: 18,
        }}
      >
        {bars.map((bar) => (
          <div
            key={bar.label}
            style={{
              flex: 1,
              textAlign: 'center',
              color: bar.highlight ? '#ffffff' : 'rgba(203,213,225,0.8)',
              fontSize: isVertical ? 24 : 22,
              fontWeight: bar.highlight ? 800 : 600,
              fontFamily: bodyFont,
            }}
          >
            {bar.label}
          </div>
        ))}
      </div>
    </div>
  );
};

/* ==================== 3. 历史/产业大事记动态推进时间轴 ==================== */
const EditorialTimelineWidget: React.FC<{
  milestones: NonNullable<EditorialSceneSpec['milestones']>;
  theme: (typeof THEME_PALETTES)['china-tech'];
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ milestones, theme, frame, fps, isVertical, titleFont, bodyFont }) => {
  const spinePct = interpolate(frame, [0, Math.round(fps * 1.4)], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        justifyContent: 'space-between',
        gap: isVertical ? 22 : 24,
        position: 'relative',
      }}
    >
      {/* 发光进度脊柱线 */}
      <div
        style={{
          position: 'absolute',
          ...(isVertical
            ? { left: 26, top: 20, bottom: 20, width: 4 }
            : { left: 20, right: 20, top: 34, height: 4 }),
          background: 'rgba(255,255,255,0.12)',
          borderRadius: 4,
        }}
      >
        <div
          style={{
            ...(isVertical
              ? { width: '100%', height: `${spinePct}%` }
              : { height: '100%', width: `${spinePct}%` }),
            background: `linear-gradient(${isVertical ? '180deg' : '90deg'}, ${theme.accent}, ${theme.secondary})`,
            boxShadow: `0 0 18px ${theme.accent}`,
            borderRadius: 4,
          }}
        />
      </div>

      {milestones.map((m, idx) => {
        const sp = spring({
          frame: Math.max(0, frame - Math.round(idx * fps * 0.25)),
          fps,
          config: { damping: 16, stiffness: 130 },
        });
        const activeStep = Math.floor((frame / fps) / 1.4) % Math.max(1, milestones.length);
        const isLit = idx === activeStep || idx === milestones.length - 1;
        const isLast = idx === milestones.length - 1;
        return (
          <div
            key={m.year + m.title}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: isVertical ? 'row' : 'column',
              alignItems: isVertical ? 'center' : 'flex-start',
              gap: isVertical ? 24 : 20,
              paddingLeft: isVertical ? 8 : 0,
              paddingTop: isVertical ? 0 : 18,
              opacity: sp,
              transform: isVertical
                ? `translateX(${interpolate(sp, [0, 1], [36, 0])}px) scale(${idx === activeStep ? 1.025 : 1})`
                : `translateY(${interpolate(sp, [0, 1], [30, 0])}px) scale(${idx === activeStep ? 1.025 : 1})`,
              zIndex: 2,
            }}
          >
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                background: isLit ? theme.accent : '#0b0e17',
                border: `4px solid ${isLit ? theme.secondary : theme.accent}`,
                boxShadow: isLit ? `0 0 28px ${theme.accent}, 0 0 12px #ffffff88` : `0 0 16px ${theme.accent}88`,
                flexShrink: 0,
              }}
            />
            <div
              style={{
                flex: 1,
                width: '100%',
                padding: isVertical ? '22px 26px' : '24px 22px',
                borderRadius: 16,
                background: idx === activeStep ? 'rgba(18, 28, 48, 0.94)' : theme.cardBg,
                border: `1.5px solid ${idx === activeStep ? theme.secondary : isLast ? theme.accent : 'rgba(255,255,255,0.12)'}`,
                boxShadow: idx === activeStep ? `0 14px 42px ${theme.accent}48` : isLast ? `0 12px 36px ${theme.accent}33` : '0 10px 28px rgba(0,0,0,0.4)',
              }}
            >
              <div
                style={{
                  color: theme.secondary,
                  fontSize: isVertical ? 28 : 26,
                  fontWeight: 900,
                  fontFamily: 'Consolas, "Microsoft YaHei UI", monospace',
                }}
              >
                {m.year}
              </div>
              <div
                style={{
                  color: '#ffffff',
                  fontSize: isVertical ? 30 : 25,
                  fontWeight: 800,
                  marginTop: 6,
                  fontFamily: titleFont,
                }}
              >
                {m.title}
              </div>
              <div
                style={{
                  color: 'rgba(203,213,225,0.88)',
                  fontSize: isVertical ? 22 : 19,
                  lineHeight: 1.45,
                  marginTop: 8,
                  fontFamily: bodyFont,
                }}
              >
                {m.detail}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ==================== 4. 爆款红蓝/金青双栏深度对比矩阵 ==================== */
const EditorialVersusWidget: React.FC<{
  versus: NonNullable<EditorialSceneSpec['versus']>;
  theme: (typeof THEME_PALETTES)['china-tech'];
  frame: number;
  fps: number;
  isVertical: boolean;
  bodyFont: string;
}> = ({ versus, theme, frame, fps, isVertical, bodyFont }) => {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 20,
      }}
    >
      {/* 双阵营表头 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div
          style={{
            padding: '16px 24px',
            borderRadius: 14,
            background: 'rgba(100, 116, 139, 0.22)',
            border: '1.5px solid rgba(148, 163, 184, 0.35)',
            color: '#cbd5e1',
            fontSize: isVertical ? 28 : 26,
            fontWeight: 800,
            textAlign: 'center',
            fontFamily: bodyFont,
          }}
        >
          {versus.leftTitle}
        </div>
        <div
          style={{
            padding: '16px 24px',
            borderRadius: 14,
            background: theme.badgeBg,
            border: `1.5px solid ${theme.accent}`,
            color: theme.secondary,
            fontSize: isVertical ? 28 : 26,
            fontWeight: 900,
            textAlign: 'center',
            fontFamily: bodyFont,
            boxShadow: `0 0 28px ${theme.accent}33`,
          }}
        >
          {versus.rightTitle}
        </div>
      </div>

      {/* 逐行弹簧对比维度（带依次高亮扫光与脉冲 VS 徽章） */}
      {versus.rows.map((row, idx) => {
        const sp = spring({
          frame: Math.max(0, frame - Math.round(idx * fps * 0.24)),
          fps,
          config: { damping: 16, stiffness: 138 },
        });
        const focusIdx = Math.floor((frame / fps) / 1.7) % Math.max(1, versus.rows.length);
        const isRowActive = idx === focusIdx;
        const vsPulse = 1 + Math.sin((frame / fps) * 5 + idx) * (isRowActive ? 0.14 : 0.05);
        return (
          <div
            key={row.metric}
            style={{
              opacity: sp,
              transform: `translateY(${interpolate(sp, [0, 1], [28, 0])}px) scale(${isRowActive ? 1.02 : 1})`,
              borderRadius: 16,
              background: isRowActive ? 'rgba(18, 28, 48, 0.94)' : theme.cardBg,
              border: `1.5px solid ${isRowActive ? theme.accent : 'rgba(255,255,255,0.12)'}`,
              boxShadow: isRowActive ? `0 12px 36px ${theme.accent}38` : '0 8px 24px rgba(0,0,0,0.35)',
              padding: isVertical ? '22px 24px' : '18px 28px',
            }}
          >
            <div
              style={{
                color: isRowActive ? theme.secondary : 'rgba(148,163,184,0.9)',
                fontSize: isVertical ? 21 : 18,
                fontWeight: 700,
                letterSpacing: 2,
                marginBottom: 12,
                textAlign: 'center',
                fontFamily: bodyFont,
              }}
            >
              {row.metric}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 56px 1fr', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  color: '#94a3b8',
                  fontSize: isVertical ? 28 : 25,
                  fontWeight: 700,
                  textAlign: 'center',
                  fontFamily: bodyFont,
                }}
              >
                {row.left}
              </div>
              <div
                style={{
                  color: '#ffffff',
                  background: `radial-gradient(circle, ${theme.accent}, ${theme.accent}44)`,
                  border: `1.5px solid ${theme.secondary}`,
                  borderRadius: 999,
                  padding: '6px 0',
                  fontSize: 22,
                  fontWeight: 900,
                  textAlign: 'center',
                  fontFamily: 'Consolas, monospace',
                  transform: `scale(${vsPulse})`,
                  boxShadow: `0 0 20px ${theme.accent}77`,
                }}
              >
                VS
              </div>
              <div
                style={{
                  color: '#ffffff',
                  fontSize: isVertical ? 30 : 27,
                  fontWeight: 900,
                  textAlign: 'center',
                  fontFamily: bodyFont,
                  textShadow: `0 0 24px ${theme.accent}88`,
                }}
              >
                {row.right}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ==================== 5. 典籍卷轴 / 工程蓝图 / 调查档案面板 ==================== */
const EditorialBlueprintWidget: React.FC<{
  specs: NonNullable<EditorialSceneSpec['specs']>;
  pillar: PillarId;
  title: string;
  theme: (typeof THEME_PALETTES)['china-tech'];
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ specs, pillar, theme, frame, fps, isVertical, titleFont, bodyFont }) => {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        borderRadius: 22,
        background: theme.cardBg,
        border: `1.5px solid ${theme.accent}55`,
        padding: isVertical ? '38px 34px' : '32px 44px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-around',
        position: 'relative',
        boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
      }}
    >
      {/* 华夏历史朱红印章微标 */}
      {pillar === 'huaxia-history' && (
        <div
          style={{
            position: 'absolute',
            top: 24,
            right: 28,
            width: 64,
            height: 64,
            borderRadius: 10,
            border: '3px solid #dc2626',
            background: 'rgba(185, 28, 28, 0.22)',
            color: '#fca5a5',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 24,
            fontWeight: 900,
            fontFamily: titleFont,
            lineHeight: 1.1,
            textAlign: 'center',
          }}
        >
          华夏
          <br />
          纪实
        </div>
      )}

      {specs.map((item, idx) => {
        const sp = spring({
          frame: Math.max(0, frame - Math.round(idx * fps * 0.22)),
          fps,
          config: { damping: 18, stiffness: 115 },
        });
        return (
          <div key={item.label} style={{ opacity: sp }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: 14,
                gap: 16,
              }}
            >
              <span
                style={{
                  color: '#e2e8f0',
                  fontSize: isVertical ? 28 : 25,
                  fontWeight: 700,
                  fontFamily: bodyFont,
                }}
              >
                {item.label}
              </span>
              <span
                style={{
                  color: theme.secondary,
                  fontSize: isVertical ? 36 : 32,
                  fontWeight: 900,
                  fontFamily: titleFont,
                  textShadow: `0 0 22px ${theme.accent}77`,
                }}
              >
                {item.value}
              </span>
            </div>
            <div
              style={{
                width: '100%',
                height: isVertical ? 18 : 16,
                borderRadius: 999,
                background: 'rgba(255,255,255,0.09)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, item.percent) * sp}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: `linear-gradient(90deg, ${theme.accent}, ${theme.secondary})`,
                  boxShadow: `0 0 22px ${theme.accent}`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ==================== 6. 杂志封面动力学大字开场 / 升华 ==================== */
const EditorialHookWidget: React.FC<{
  title: string;
  subline?: string;
  pillar: PillarId;
  theme: (typeof THEME_PALETTES)['china-tech'];
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ title, subline, theme, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sp = spring({ frame, fps, config: { damping: 18, stiffness: 115 } });
  const ringScale = 1 + Math.sin((frame / fps) * 1.4) * 0.03;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        borderRadius: 24,
        background: theme.cardBg,
        border: `1.5px solid ${theme.accent}55`,
        padding: isVertical ? '52px 42px' : '40px 64px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        textAlign: 'center',
        position: 'relative',
        overflow: 'hidden',
        boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
      }}
    >
      {/* 几何同心光环背景 */}
      <div
        style={{
          position: 'absolute',
          width: isVertical ? 640 : 520,
          height: isVertical ? 640 : 520,
          borderRadius: '50%',
          border: `1.5px solid ${theme.accent}33`,
          transform: `scale(${ringScale})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: isVertical ? 440 : 360,
          height: isVertical ? 440 : 360,
          borderRadius: '50%',
          border: `1px dashed ${theme.accent}44`,
          transform: `rotate(${frame * 0.25}deg)`,
        }}
      />

      <div
        style={{
          width: 110,
          height: 4,
          background: `linear-gradient(90deg, transparent, ${theme.accent}, transparent)`,
          marginBottom: 32,
          opacity: sp,
        }}
      />
      <div
        style={{
          color: '#ffffff',
          fontSize: isVertical ? 60 : 54,
          fontWeight: 900,
          lineHeight: 1.32,
          letterSpacing: 3,
          fontFamily: titleFont,
          opacity: sp,
          transform: `scale(${interpolate(sp, [0, 1], [0.92, 1])})`,
          zIndex: 2,
        }}
      >
        {title}
      </div>
      {subline && (
        <div
          style={{
            marginTop: 28,
            padding: '12px 26px',
            borderRadius: 999,
            background: theme.badgeBg,
            border: `1px solid ${theme.accent}77`,
            color: theme.secondary,
            fontSize: isVertical ? 26 : 22,
            fontWeight: 700,
            fontFamily: bodyFont,
            opacity: sp,
            zIndex: 2,
          }}
        >
          {subline}
        </div>
      )}
    </div>
  );
};
