import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { DocumentaryStylePreset, EditorialSceneSpec, PillarId } from '../../shared/types';

export function isDocumentaryWorldKind(kind?: string): boolean {
  return Boolean(kind && kind.startsWith('doc-'));
}

interface DocumentaryWorldProps {
  spec: EditorialSceneSpec;
  pillar: PillarId;
  stylePreset?: DocumentaryStylePreset;
  isVertical: boolean;
}

const PALETTES: Record<
  DocumentaryStylePreset,
  {
    bgTop: string;
    bgMid: string;
    bgBot: string;
    brass: string;
    brassSoft: string;
    parchment: string;
    slate: string;
    grid: string;
    accentLine: string;
  }
> = {
  historical_cinema_dark_gold: {
    bgTop: '#08101e',
    bgMid: '#0e192b',
    bgBot: '#070b14',
    brass: '#d4a353',
    brassSoft: 'rgba(212, 163, 83, 0.22)',
    parchment: '#e7dec8',
    slate: '#64748b',
    grid: 'rgba(212, 163, 83, 0.10)',
    accentLine: '#eab664',
  },
  archival_ink_wash: {
    bgTop: '#101216',
    bgMid: '#181a1f',
    bgBot: '#0a0b0e',
    brass: '#c9a66b',
    brassSoft: 'rgba(201, 166, 107, 0.18)',
    parchment: '#eae4d5',
    slate: '#71717a',
    grid: 'rgba(234, 228, 213, 0.08)',
    accentLine: '#d6b47a',
  },
  modern_engineering_blueprint: {
    bgTop: '#06111f',
    bgMid: '#0b1c30',
    bgBot: '#050b14',
    brass: '#d8a64c',
    brassSoft: 'rgba(125, 178, 220, 0.18)',
    parchment: '#e2e8f0',
    slate: '#64748b',
    grid: 'rgba(125, 178, 220, 0.11)',
    accentLine: '#7cb5d9',
  },
};

/**
 * v5.0 统一视觉圣经纪录片动态画面组件：
 * - 彻底摒弃赛博紫粉、荧光黄球与儿童卡通山景，全片锁定“低饱和深靛蓝海雾 + 旧黄铜金 + 羊皮纸墨色”院线质感
 * - 纯画面层：绝不在此组件内叠加字幕/标题/章节槽位词（全部文字移交至 CinemaMasterTemplate 的非重叠硬切 HUD 轨）
 * - 严格遵守抖音 9:16 安全区（主体位于垂直 24%~68%、右侧避让 >=18%）
 */
export const DocumentaryWorld: React.FC<DocumentaryWorldProps> = ({
  spec,
  pillar,
  stylePreset,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const preset: DocumentaryStylePreset =
    stylePreset ??
    (pillar === 'china-tech' ? 'modern_engineering_blueprint' : 'historical_cinema_dark_gold');
  const pal = PALETTES[preset];

  const W = isVertical ? 1080 : 1920;
  const H = isVertical ? 1920 : 1080;

  // 严格安全绘制框（9:16 顶部留白 >= 240px，底部字幕区留白 >= 520px，右侧留白 >= 180px）
  const stageLeft = isVertical ? 64 : 140;
  const stageRight = isVertical ? W - 188 : W - 140;
  const stageTop = isVertical ? 320 : 160;
  const stageBottom = isVertical ? H - 560 : H - 200;
  const stageW = stageRight - stageLeft;
  const stageH = stageBottom - stageTop;
  const stageCx = stageLeft + stageW * 0.5;
  const stageCy = stageTop + stageH * 0.5;

  const slowScale = interpolate(sec, [0, 8], [1.0, 1.038], { extrapolateRight: 'clamp' });
  const drawProg = spring({ frame, fps, config: { damping: 24, stiffness: 65 } });
  const fontSerif = '"STSong", "SimSun", "Noto Serif SC", serif';
  const fontSans = '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  const renderCoreScene = () => {
    /* -------------------- 1. 仿古羊皮/暗金海图动态航线 -------------------- */
    if (spec.kind === 'doc-nautical-map') {
      const nodes = spec.mapRoute?.nodes ?? [
        { name: '起点', x: 78, y: 32, tag: '启程' },
        { name: '中转枢纽', x: 54, y: 55, tag: '补给' },
        { name: '远航终点', x: 24, y: 72, tag: '抵达' },
      ];

      const pts = nodes.map((n) => ({
        ...n,
        px: stageLeft + (n.x / 100) * stageW,
        py: stageTop + 60 + (n.y / 100) * (stageH - 110),
      }));

      let pathD = '';
      pts.forEach((p, i) => {
        if (i === 0) {
          pathD += `M ${p.px} ${p.py}`;
        } else {
          const prev = pts[i - 1];
          const midX = (prev.px + p.px) * 0.5;
          const midY = (prev.py + p.py) * 0.5 - 38;
          pathD += ` Q ${midX} ${midY} ${p.px} ${p.py}`;
        }
      });

      const approxLen = 1400;
      const dashOffset = interpolate(drawProg, [0, 1], [approxLen, 0]);

      return (
        <g>
          {/* 柔和海图经纬网格与等深海岸轮廓 */}
          {Array.from({ length: 7 }).map((_, i) => (
            <line
              key={`h-${i}`}
              x1={stageLeft - 20}
              y1={stageTop + (stageH / 6) * i}
              x2={stageRight + 20}
              y2={stageTop + (stageH / 6) * i}
              stroke={pal.grid}
              strokeWidth="1.2"
              strokeDasharray="6 8"
            />
          ))}
          {Array.from({ length: 6 }).map((_, i) => (
            <line
              key={`v-${i}`}
              x1={stageLeft + (stageW / 5) * i}
              y1={stageTop - 20}
              x2={stageLeft + (stageW / 5) * i}
              y2={stageBottom + 20}
              stroke={pal.grid}
              strokeWidth="1.2"
              strokeDasharray="6 8"
            />
          ))}

          {/* 右上角缓慢旋转的古黄铜罗盘玫瑰 */}
          <g transform={`translate(${stageRight - 72}, ${stageTop + 72}) rotate(${sec * 4.5})`} opacity="0.46">
            <circle cx="0" cy="0" r="54" fill="none" stroke={pal.brass} strokeWidth="1.5" />
            <circle cx="0" cy="0" r="42" fill="none" stroke={pal.brass} strokeWidth="1" strokeDasharray="3 5" />
            <polygon points="0,-48 7,-8 0,-14 -7,-8" fill={pal.brass} />
            <polygon points="0,48 6,8 0,14 -6,8" fill={pal.slate} />
            <polygon points="-48,0 -8,-6 -14,0 -8,6" fill={pal.slate} />
            <polygon points="48,0 8,-6 14,0 8,6" fill={pal.slate} />
          </g>

          {/* 柔和海岸水波等高线 */}
          <path
            d={`M ${stageLeft - 10},${stageBottom - 80} Q ${stageCx},${stageBottom - 165} ${stageRight + 10},${stageBottom - 110}`}
            fill="none"
            stroke={pal.brass}
            strokeWidth="1.2"
            opacity="0.22"
          />
          <path
            d={`M ${stageLeft - 10},${stageTop + 140} Q ${stageCx - 80},${stageTop + 70} ${stageRight + 10},${stageTop + 165}`}
            fill="none"
            stroke={pal.brass}
            strokeWidth="1.2"
            opacity="0.18"
          />

          {/* 航线阴影底轨 */}
          <path d={pathD} fill="none" stroke={pal.brassSoft} strokeWidth="7" strokeLinecap="round" />
          {/* 逐步绘制的鎏金历史航线 */}
          <path
            d={pathD}
            fill="none"
            stroke={pal.accentLine}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={approxLen}
            strokeDashoffset={dashOffset}
          />

          {/* 关键历史地标节点 */}
          {pts.map((p, idx) => {
            const nodeDelay = idx * 8;
            const nSp = spring({ frame: Math.max(0, frame - nodeDelay), fps, config: { damping: 18, stiffness: 120 } });
            const pulseR = 11 + Math.sin(sec * 2.6 + idx) * 4;
            const labelRight = p.px < stageCx;
            const labelX = labelRight ? p.px + 18 : p.px - 18;
            const anchor = labelRight ? 'start' : 'end';
            return (
              <g key={idx} opacity={nSp}>
                <circle cx={p.px} cy={p.py} r={pulseR} fill="none" stroke={pal.brass} strokeWidth="1.5" opacity="0.5" />
                <circle cx={p.px} cy={p.py} r="6.5" fill={pal.parchment} stroke={pal.brass} strokeWidth="2.5" />
                <text
                  x={labelX}
                  y={p.py - 4}
                  textAnchor={anchor}
                  fill={pal.parchment}
                  fontSize={isVertical ? 28 : 24}
                  fontWeight="700"
                  fontFamily={fontSerif}
                >
                  {p.name}
                </text>
                {p.tag && (
                  <text
                    x={labelX}
                    y={p.py + 24}
                    textAnchor={anchor}
                    fill={pal.brass}
                    fontSize={isVertical ? 20 : 18}
                    fontWeight="600"
                    fontFamily={fontSans}
                  >
                    {p.tag}
                  </text>
                )}
              </g>
            );
          })}

          {/* 左上角克制图例文字 */}
          {spec.mapRoute?.regionLabel && (
            <text
              x={stageLeft}
              y={stageTop + 18}
              fill={pal.brass}
              fontSize={isVertical ? 22 : 20}
              fontWeight="600"
              letterSpacing="2"
              fontFamily={fontSans}
              opacity="0.88"
            >
              {spec.mapRoute.regionLabel}
            </text>
          )}
        </g>
      );
    }

    /* -------------------- 2. 博物馆级历史/工程比例尺对比 -------------------- */
    if (spec.kind === 'doc-scale-compare') {
      const bars = spec.bars ?? [
        { label: '对照基准', value: 20, display: '4艘' },
        { label: '核心实测', value: 100, display: '200余艘', highlight: true },
      ];
      const rowHeight = Math.min(180, stageH / Math.max(2, bars.length + 0.6));
      const startY = stageCy - ((bars.length - 1) * rowHeight) * 0.5;

      return (
        <g>
          {/* 极细标尺刻度背景线 */}
          {[0, 0.25, 0.5, 0.75, 1].map((t, i) => (
            <line
              key={i}
              x1={stageLeft + t * stageW}
              y1={stageTop + 40}
              x2={stageLeft + t * stageW}
              y2={stageBottom - 40}
              stroke={pal.grid}
              strokeWidth="1.2"
            />
          ))}

          {bars.map((bar, idx) => {
            const y = startY + idx * rowHeight;
            const bSp = spring({
              frame: Math.max(0, frame - idx * 10),
              fps,
              config: { damping: 20, stiffness: 85 },
            });
            const barW = Math.max(24, (bar.value / 100) * stageW * bSp);
            const isHero = Boolean(bar.highlight);
            return (
              <g key={idx}>
                <text
                  x={stageLeft}
                  y={y - 24}
                  fill={isHero ? pal.parchment : '#94a3b8'}
                  fontSize={isVertical ? 28 : 24}
                  fontWeight={isHero ? '800' : '600'}
                  fontFamily={fontSerif}
                >
                  {bar.label}
                </text>
                <text
                  x={stageRight}
                  y={y - 24}
                  textAnchor="end"
                  fill={isHero ? pal.accentLine : '#cbd5e1'}
                  fontSize={isVertical ? 30 : 26}
                  fontWeight="800"
                  fontFamily={fontSans}
                >
                  {bar.display}
                </text>
                <rect
                  x={stageLeft}
                  y={y}
                  width={stageW}
                  height={isVertical ? 28 : 24}
                  rx="4"
                  fill="rgba(255,255,255,0.05)"
                />
                <rect
                  x={stageLeft}
                  y={y}
                  width={barW}
                  height={isVertical ? 28 : 24}
                  rx="4"
                  fill={isHero ? 'url(#docBrassBar)' : 'rgba(148, 163, 184, 0.45)'}
                />
              </g>
            );
          })}
        </g>
      );
    }

    /* -------------------- 3. 暗金工程剖面与器物机制蓝图 -------------------- */
    if (spec.kind === 'doc-mechanism-blueprint') {
      const specs = spec.specs ?? [
        { label: '核心结构稳固度', value: '多层锁止', percent: 95 },
        { label: '抗极端工况能力', value: '全链校验', percent: 92 },
        { label: '工程可持续表现', value: '长周期运行', percent: 94 },
      ];
      const diagramTop = stageTop + 20;
      const diagramH = stageH * 0.5;
      const hullY = diagramTop + diagramH * 0.54;
      const waveShift = Math.sin(sec * 2.8) * 14;
      const hullW = stageW * 0.88;
      const hullLeft = stageCx - hullW * 0.5;

      return (
        <g>
          {/* 细密古建筑/造船工程测绘网格 */}
          {Array.from({ length: 10 }).map((_, i) => (
            <line
              key={`bg-${i}`}
              x1={stageLeft}
              y1={diagramTop + (diagramH / 9) * i}
              x2={stageRight}
              y2={diagramTop + (diagramH / 9) * i}
              stroke={pal.grid}
              strokeWidth="1"
            />
          ))}

          {/* 动态剖面隔舱/承重桁架示意图（左侧模拟外力/水流涌入被首道隔板稳稳截断） */}
          <g opacity={drawProg}>
            {/* 外轮廓框架 */}
            <path
              d={`M ${hullLeft},${hullY - 75} L ${hullLeft + hullW},${hullY - 75} L ${hullLeft + hullW - 46},${hullY + 75} L ${hullLeft + 46},${hullY + 75} Z`}
              fill="rgba(12, 22, 38, 0.72)"
              stroke={pal.brass}
              strokeWidth="2.5"
            />
            {/* 首舱动态模拟冲击/进水波纹（被第 1 道实木隔板彻底挡住） */}
            <path
              d={`M ${hullLeft + 18},${hullY + 2 + waveShift * 0.4} Q ${hullLeft + hullW * 0.12},${hullY - 14 - waveShift * 0.5} ${hullLeft + hullW * 0.22},${hullY + 4} L ${hullLeft + hullW * 0.22},${hullY + 73} L ${hullLeft + 46},${hullY + 73} Z`}
              fill="rgba(56, 148, 198, 0.36)"
            />
            {/* 5 道坚固横向隔舱/斗拱承重分隔板 */}
            {[0.22, 0.4, 0.58, 0.76].map((ratio, i) => {
              const bx = hullLeft + hullW * ratio;
              const isPrimaryBarrier = i === 0;
              return (
                <g key={i}>
                  <line
                    x1={bx}
                    y1={hullY - 75}
                    x2={bx}
                    y2={hullY + 75}
                    stroke={isPrimaryBarrier ? '#fbbf24' : pal.brass}
                    strokeWidth={isPrimaryBarrier ? 6 : 3}
                  />
                  {/* 隔舱状态稳定点 */}
                  {i > 0 && (
                    <circle
                      cx={bx - hullW * 0.09}
                      cy={hullY}
                      r="5"
                      fill={pal.accentLine}
                      opacity={0.55 + Math.sin(sec * 3 + i) * 0.25}
                    />
                  )}
                </g>
              );
            })}
            {/* 尺寸标注虚线 */}
            <line
              x1={hullLeft}
              y1={hullY - 102}
              x2={hullLeft + hullW}
              y2={hullY - 102}
              stroke={pal.brass}
              strokeWidth="1.2"
              strokeDasharray="6 6"
              opacity="0.65"
            />
          </g>

          {/* 下半区 3 条克制工程参数条 */}
          {specs.slice(0, 3).map((sp, idx) => {
            const y = diagramTop + diagramH + 56 + idx * 96;
            const sSp = spring({
              frame: Math.max(0, frame - 8 - idx * 8),
              fps,
              config: { damping: 20, stiffness: 90 },
            });
            return (
              <g key={idx}>
                <text
                  x={stageLeft}
                  y={y}
                  fill={pal.parchment}
                  fontSize={isVertical ? 24 : 20}
                  fontWeight="600"
                  fontFamily={fontSans}
                >
                  {sp.label}
                </text>
                <text
                  x={stageRight}
                  y={y}
                  textAnchor="end"
                  fill={pal.accentLine}
                  fontSize={isVertical ? 24 : 20}
                  fontWeight="800"
                  fontFamily={fontSerif}
                >
                  {sp.value}
                </text>
                <rect x={stageLeft} y={y + 14} width={stageW} height="10" rx="3" fill="rgba(255,255,255,0.07)" />
                <rect
                  x={stageLeft}
                  y={y + 14}
                  width={Math.max(16, (sp.percent / 100) * stageW * sSp)}
                  height="10"
                  rx="3"
                  fill="url(#docBrassBar)"
                />
              </g>
            );
          })}
        </g>
      );
    }

    /* -------------------- 4. 暗金档案静帧氛围画布（极简克制兜底） -------------------- */
    return (
      <g>
        <circle
          cx={stageCx}
          cy={stageCy}
          r={Math.min(stageW, stageH) * 0.44}
          fill="none"
          stroke={pal.brass}
          strokeWidth="1.2"
          strokeDasharray="8 10"
          opacity="0.28"
          transform={`rotate(${sec * 3} ${stageCx} ${stageCy})`}
        />
        <rect
          x={stageLeft}
          y={stageTop}
          width={stageW}
          height={stageH}
          fill="none"
          stroke={pal.brass}
          strokeWidth="1"
          opacity="0.2"
        />
      </g>
    );
  };

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${pal.bgTop} 0%, ${pal.bgMid} 52%, ${pal.bgBot} 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* 柔和侧逆暖琥珀微光（替代刺眼的霓虹光团） */}
      <div
        style={{
          position: 'absolute',
          top: '14%',
          left: '10%',
          width: '68%',
          height: '44%',
          background: `radial-gradient(ellipse at center, ${pal.brassSoft}, transparent 72%)`,
          filter: 'blur(54px)',
          opacity: 0.65 + Math.sin(sec * 1.4) * 0.1,
          pointerEvents: 'none',
        }}
      />

      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid slice"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          transform: `scale(${slowScale})`,
          transformOrigin: '50% 48%',
        }}
      >
        <defs>
          <linearGradient id="docBrassBar" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8c6228" />
            <stop offset="55%" stopColor={pal.brass} />
            <stop offset="100%" stopColor={pal.parchment} />
          </linearGradient>
        </defs>
        {renderCoreScene()}
      </svg>

      {/* 统一电影暗角 + 底部字幕呼吸深色过渡遮罩 */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 48%, rgba(4,6,12,0.58) 100%)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: isVertical ? '32%' : '24%',
          background:
            'linear-gradient(180deg, rgba(6,9,18,0) 0%, rgba(6,9,18,0.82) 55%, rgba(4,6,12,0.96) 100%)',
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
