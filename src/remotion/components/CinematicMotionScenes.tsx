import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CinemaArtTheme, EditorialSceneSpec, PillarId } from '../../shared/types';

export interface ArtPalette {
  bg: string;
  accent: string;
  secondary: string;
  glow: string;
  surface: string;
  stroke: string;
  danger: string;
}

const ART_PALETTES: Record<CinemaArtTheme, ArtPalette> = {
  'obsidian-cyber-cyan': {
    bg: 'radial-gradient(circle at 50% 30%, #092540 0%, #040d1c 56%, #02050c 100%)',
    accent: '#38bdf8',
    secondary: '#a5f3fc',
    glow: 'rgba(56, 189, 248, 0.34)',
    surface: 'rgba(6, 18, 36, 0.78)',
    stroke: 'rgba(56, 189, 248, 0.45)',
    danger: '#f43f5e',
  },
  'emerald-aurora-grid': {
    bg: 'radial-gradient(circle at 50% 26%, #06312a 0%, #04161a 56%, #02090d 100%)',
    accent: '#10b981',
    secondary: '#a7f3d0',
    glow: 'rgba(16, 185, 129, 0.34)',
    surface: 'rgba(5, 24, 24, 0.8)',
    stroke: 'rgba(52, 211, 153, 0.48)',
    danger: '#fbbf24',
  },
  'imperial-ink-gold': {
    bg: 'radial-gradient(circle at 50% 28%, #2d1b0a 0%, #140c06 58%, #070503 100%)',
    accent: '#f59e0b',
    secondary: '#fef3c7',
    glow: 'rgba(245, 158, 11, 0.32)',
    surface: 'rgba(28, 18, 9, 0.82)',
    stroke: 'rgba(251, 191, 36, 0.48)',
    danger: '#dc2626',
  },
  'crimson-dossier-noir': {
    bg: 'radial-gradient(circle at 50% 28%, #300a14 0%, #12080d 56%, #060407 100%)',
    accent: '#ef4444',
    secondary: '#fde68a',
    glow: 'rgba(239, 68, 68, 0.36)',
    surface: 'rgba(24, 10, 16, 0.84)',
    stroke: 'rgba(248, 113, 113, 0.5)',
    danger: '#ef4444',
  },
  'cobalt-orbital-violet': {
    bg: 'radial-gradient(circle at 50% 26%, #1e1348 0%, #0a0920 56%, #03030c 100%)',
    accent: '#818cf8',
    secondary: '#e0e7ff',
    glow: 'rgba(129, 140, 248, 0.36)',
    surface: 'rgba(14, 12, 38, 0.82)',
    stroke: 'rgba(165, 180, 252, 0.48)',
    danger: '#f472b6',
  },
  'amber-industrial-steel': {
    bg: 'radial-gradient(circle at 50% 26%, #2c1808 0%, #121014 58%, #070709 100%)',
    accent: '#fb923c',
    secondary: '#fde68a',
    glow: 'rgba(251, 146, 60, 0.34)',
    surface: 'rgba(22, 18, 20, 0.84)',
    stroke: 'rgba(251, 146, 60, 0.48)',
    danger: '#ef4444',
  },
};

const STARS = Array.from({ length: 34 }, (_, i) => ({
  x: ((i * 67 + 19) % 96) + 2,
  y: ((i * 43 + 11) % 92) + 4,
  size: 1.2 + (i % 4) * 0.9,
  speed: 6 + (i % 6) * 5,
  phase: i * 0.77,
}));

function resolveArtPalette(spec: EditorialSceneSpec, pillar: PillarId): ArtPalette {
  const explicit = spec.cinemaMeta?.artTheme;
  if (explicit && ART_PALETTES[explicit]) return ART_PALETTES[explicit];
  if (pillar === 'huaxia-history') return ART_PALETTES['imperial-ink-gold'];
  if (pillar === 'west-insight') return ART_PALETTES['crimson-dossier-noir'];
  return ART_PALETTES['obsidian-cyber-cyan'];
}

function animateRollingText(display: string, progress: number): string {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 0.985) return display;
  return display.replace(/\d+(?:,\d{3})*(?:\.\d+)?/, (numStr) => {
    const clean = numStr.replace(/,/g, '');
    const target = Number(clean);
    if (!Number.isFinite(target) || target === 0) return numStr;
    const decMatch = clean.match(/\.(\d+)/);
    const decimals = decMatch ? decMatch[1].length : 0;
    const val = target * p;
    const out = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
    if (numStr.includes(',')) {
      const [intP, fracP] = out.split('.');
      const commaInt = intP.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return fracP ? `${commaInt}.${fracP}` : commaInt;
    }
    return out;
  });
}

export function isCinematicMotionKind(kind?: string): boolean {
  return Boolean(kind && kind.startsWith('cinema-'));
}

interface CinematicMotionSceneProps {
  spec: EditorialSceneSpec;
  pillar: PillarId;
  title: string;
  isVertical: boolean;
}

/**
 * 电影级 1080p 原生 HTML/SVG 动态视觉奇观引擎（非 PPT 表格，8 大主题实景化动态剧场）
 */
export const CinematicMotionScene: React.FC<CinematicMotionSceneProps> = ({
  spec,
  pillar,
  title,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const palette = resolveArtPalette(spec, pillar);
  const meta = spec.cinemaMeta ?? {};
  const isHistory = pillar === 'huaxia-history' || spec.kind === 'cinema-history-scroll';

  const titleFont = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';
  const bodyFont = '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  const enterSp = spring({ frame, fps, config: { damping: 16, stiffness: 135 } });
  const slowPush = interpolate(sec, [0, 9], [1.0, 1.045], { extrapolateRight: 'clamp' });
  const lightSweepX = ((sec * 32) % 170) - 35;

  // 严格安全区：9:16 底部留足 475px 给字幕与抖音 UI，16:9 底部留 125px
  const pad = isVertical
    ? { top: 112, bottom: 472, left: 48, right: 48 }
    : { top: 108, bottom: 122, left: 84, right: 84 };

  return (
    <AbsoluteFill style={{ background: palette.bg, overflow: 'hidden' }}>
      {/* 动态环境光雾与斜向体积光束 */}
      <div
        style={{
          position: 'absolute',
          top: '-18%',
          left: '8%',
          right: '8%',
          height: '52%',
          background: `radial-gradient(ellipse at center, ${palette.glow}, transparent 72%)`,
          filter: 'blur(52px)',
          opacity: 0.78 + Math.sin(sec * 2.1) * 0.2,
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: '-30%',
          bottom: '-30%',
          left: `${lightSweepX}%`,
          width: '24%',
          transform: 'rotate(20deg)',
          background: `linear-gradient(90deg, transparent, ${palette.accent}1f 48%, rgba(255,255,255,0.09) 50%, ${palette.accent}16 52%, transparent)`,
          filter: 'blur(16px)',
          pointerEvents: 'none',
        }}
      />

      {/* 漂浮星尘 / 粒子景深层 */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      >
        {STARS.map((s, idx) => {
          const py = (s.y - (sec * s.speed * 0.22) % 100 + 100) % 100;
          const px = s.x + Math.sin(sec * 0.8 + s.phase) * 1.2;
          const op = 0.14 + (Math.sin(sec * 2.6 + s.phase) * 0.5 + 0.5) * 0.4;
          return (
            <circle
              key={idx}
              cx={px}
              cy={py}
              r={s.size * 0.14}
              fill={idx % 3 === 0 ? '#ffffff' : idx % 2 === 0 ? palette.secondary : palette.accent}
              opacity={op}
            />
          );
        })}
      </svg>

      {/* 主电影舞台容器 */}
      <div
        style={{
          position: 'absolute',
          top: pad.top,
          bottom: pad.bottom,
          left: pad.left,
          right: pad.right,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          zIndex: 10,
          transform: `scale(${slowPush})`,
          transformOrigin: '50% 48%',
        }}
      >
        {/* 精炼顶部视觉标牌（不占过大空间，把 78% 舞台留给动态视觉奇观！） */}
        <div
          style={{
            opacity: enterSp,
            transform: `translateY(${interpolate(enterSp, [0, 1], [16, 0])}px)`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: spec.kind === 'cinema-climax-verdict' || spec.kind === 'cinema-kinetic-opener' ? 'center' : 'flex-start',
            textAlign: spec.kind === 'cinema-climax-verdict' || spec.kind === 'cinema-kinetic-opener' ? 'center' : 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <span
              style={{
                padding: '5px 16px',
                borderRadius: 999,
                background: `${palette.accent}24`,
                border: `1.5px solid ${palette.accent}`,
                boxShadow: `0 0 22px ${palette.accent}44`,
                color: palette.secondary,
                fontSize: isVertical ? 21 : 18,
                fontWeight: 800,
                letterSpacing: 3,
                fontFamily: bodyFont,
              }}
            >
              {spec.kicker}
            </span>
          </div>
          <div
            style={{
              color: '#ffffff',
              fontSize: isVertical ? 48 : 42,
              fontWeight: 900,
              lineHeight: 1.18,
              letterSpacing: isHistory ? 5 : 2,
              fontFamily: titleFont,
              textShadow: `0 4px 24px rgba(0,0,0,0.85), 0 0 28px ${palette.accent}33`,
            }}
          >
            {spec.headline}
          </div>
        </div>

        {/* 8 大定制动态视觉舞台 */}
        <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 14 }}>
          {spec.kind === 'cinema-kinetic-opener' && (
            <KineticOpenerStage
              title={title}
              heroMetric={meta.heroMetric}
              heroLabel={meta.heroLabel || spec.subline}
              tags={meta.calloutTags}
              palette={palette}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'cinema-chip-neural' && (
            <ChipNeuralStage
              heroMetric={meta.heroMetric || 'AI COMPUTE'}
              heroLabel={meta.heroLabel || spec.headline}
              tags={meta.calloutTags}
              palette={palette}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'cinema-energy-grid' && (
            <EnergyGridStage
              heroMetric={meta.heroMetric || 'CLEAN GRID'}
              heroLabel={meta.heroLabel || spec.subline}
              tags={meta.calloutTags}
              palette={palette}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'cinema-history-scroll' && (
            <HistoryScrollStage
              heroMetric={meta.heroMetric}
              quoteText={meta.quoteText || spec.subline || title}
              stampText={meta.stampText || '华夏史鉴'}
              tags={meta.calloutTags}
              palette={palette}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'cinema-geopolitics-radar' && (
            <GeopoliticsRadarStage
              leftTag={meta.leftTag || '既有底线'}
              rightTag={meta.rightTag || '突破红线'}
              stampText={meta.stampText || '高度警惕'}
              tags={meta.calloutTags}
              palette={palette}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'cinema-industrial-clash' && (
            <IndustrialClashStage
              leftTag={meta.leftTag || '最初承诺'}
              rightTag={meta.rightTag || '现实失衡'}
              heroMetric={meta.heroMetric}
              tags={meta.calloutTags}
              palette={palette}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'cinema-deep-space' && (
            <DeepSpaceStage
              heroMetric={meta.heroMetric || 'ORBITAL'}
              heroLabel={meta.heroLabel || spec.subline}
              tags={meta.calloutTags}
              palette={palette}
              frame={frame}
              fps={fps}
              isVertical={isVertical}
              titleFont={titleFont}
              bodyFont={bodyFont}
            />
          )}

          {spec.kind === 'cinema-climax-verdict' && (
            <ClimaxVerdictStage
              quoteText={meta.quoteText || spec.subline || title}
              heroMetric={meta.heroMetric}
              tags={meta.calloutTags}
              palette={palette}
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

/* ==================== 1. 巨幕动能开场 / 破题大字撞击 ==================== */
const KineticOpenerStage: React.FC<{
  title: string;
  heroMetric?: string;
  heroLabel?: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ title, heroMetric, heroLabel, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const slamSp = spring({ frame: Math.max(0, frame - 3), fps, config: { damping: 13, stiffness: 155 } });
  const shockR = interpolate(sec, [0, 1.4], [40, 440], { extrapolateRight: 'clamp' });
  const shockOp = interpolate(sec, [0, 0.25, 1.4], [0.9, 0.7, 0], { extrapolateRight: 'clamp' });
  const displayVal = heroMetric ? animateRollingText(heroMetric, slamSp) : '';

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <svg viewBox="0 0 800 800" style={{ position: 'absolute', width: isVertical ? 820 : 620, height: isVertical ? 820 : 620, opacity: 0.9 }}>
        {/* 旋转星盘几何轨道 */}
        <g transform={`rotate(${(sec * 18) % 360} 400 400)`}>
          <circle cx={400} cy={400} r={310} fill="none" stroke={`${palette.accent}44`} strokeWidth={2} strokeDasharray="18 14" />
          <circle cx={400} cy={400} r={250} fill="none" stroke={`${palette.secondary}33`} strokeWidth={1.5} />
          {[0, 90, 180, 270].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return <circle key={deg} cx={400 + Math.cos(rad) * 310} cy={400 + Math.sin(rad) * 310} r={7} fill={palette.secondary} />;
          })}
        </g>
        <g transform={`rotate(${-(sec * 28) % 360} 400 400)`}>
          <circle cx={400} cy={400} r={190} fill="none" stroke={`${palette.accent}77`} strokeWidth={3} strokeDasharray="70 30" />
        </g>
        {/* 撞击冲击波环 */}
        <circle cx={400} cy={400} r={shockR} fill="none" stroke={palette.secondary} strokeWidth={4} opacity={shockOp} />
        <circle cx={400} cy={400} r={shockR * 0.72} fill="none" stroke={palette.accent} strokeWidth={2} opacity={shockOp * 0.8} />
      </svg>

      <div style={{ zIndex: 5, textAlign: 'center', transform: `scale(${interpolate(slamSp, [0, 1], [1.35, 1])})`, opacity: slamSp, padding: '0 24px' }}>
        {displayVal ? (
          <>
            <div
              style={{
                fontSize: isVertical ? 112 : 98,
                fontWeight: 900,
                lineHeight: 1.05,
                color: '#ffffff',
                fontFamily: titleFont,
                textShadow: `0 0 48px ${palette.accent}, 0 8px 30px rgba(0,0,0,0.9)`,
              }}
            >
              {displayVal}
            </div>
            <div
              style={{
                marginTop: 18,
                fontSize: isVertical ? 32 : 26,
                fontWeight: 700,
                color: palette.secondary,
                letterSpacing: 3,
                fontFamily: bodyFont,
              }}
            >
              {heroLabel || title}
            </div>
          </>
        ) : (
          <div
            style={{
              fontSize: isVertical ? 64 : 56,
              fontWeight: 900,
              lineHeight: 1.24,
              color: '#ffffff',
              fontFamily: titleFont,
              textShadow: `0 0 42px ${palette.accent}88, 0 8px 28px rgba(0,0,0,0.92)`,
            }}
          >
            {title}
          </div>
        )}

        {tags && tags.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 14, marginTop: 34 }}>
            {tags.slice(0, 3).map((tag, idx) => {
              const tSp = spring({ frame: Math.max(0, frame - Math.round((0.45 + idx * 0.16) * fps)), fps, config: { damping: 16, stiffness: 150 } });
              return (
                <span
                  key={tag}
                  style={{
                    opacity: tSp,
                    transform: `translateY(${interpolate(tSp, [0, 1], [20, 0])}px)`,
                    padding: '9px 22px',
                    borderRadius: 10,
                    background: palette.surface,
                    border: `1.5px solid ${palette.stroke}`,
                    color: '#f8fafc',
                    fontSize: isVertical ? 24 : 20,
                    fontWeight: 700,
                    fontFamily: bodyFont,
                  }}
                >
                  {tag}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

/* ==================== 2. 芯片算力 / AI 神经网络立体光路奇观 ==================== */
const ChipNeuralStage: React.FC<{
  heroMetric: string;
  heroLabel: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ heroMetric, heroLabel, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const sp = spring({ frame, fps, config: { damping: 16, stiffness: 130 } });
  const W = 900;
  const H = isVertical ? 820 : 540;
  const cx = W / 2;
  const cy = H * 0.44;
  const chipSize = isVertical ? 210 : 170;

  // 12 条从芯片核心向四周神经网络发射的光路总线
  const circuitRays = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2 + 0.14;
    const x1 = cx + Math.cos(angle) * (chipSize * 0.56);
    const y1 = cy + Math.sin(angle) * (chipSize * 0.56);
    const midR = isVertical ? 245 : 205;
    const endR = isVertical ? 360 : 320;
    const xm = cx + Math.cos(angle) * midR;
    const ym = cy + Math.sin(angle) * midR;
    const x2 = cx + Math.cos(angle + (i % 2 === 0 ? 0.14 : -0.14)) * endR;
    const y2 = cy + Math.sin(angle + (i % 2 === 0 ? 0.14 : -0.14)) * endR;
    return { x1, y1, xm, ym, x2, y2, d: `M ${x1} ${y1} L ${xm} ${ym} L ${x2} ${y2}` };
  });

  // 底部实时高速算力示波器波形
  const wavePoints = Array.from({ length: 46 }, (_, i) => {
    const x = 60 + (i / 45) * (W - 120);
    const amp = 26 + Math.sin(sec * 3 + i * 0.25) * 14;
    const y = H - 78 + Math.sin(i * 0.55 - sec * 11) * amp * Math.sin((i / 45) * Math.PI);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const displayMetric = animateRollingText(heroMetric, sp);

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%' }}>
        <defs>
          <radialGradient id="chipCoreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={palette.secondary} stopOpacity="0.95" />
            <stop offset="50%" stopColor={palette.accent} stopOpacity="0.45" />
            <stop offset="100%" stopColor={palette.accent} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 外围神经网络互联暗网 */}
        {circuitRays.map((r, i) => {
          const next = circuitRays[(i + 1) % circuitRays.length];
          return (
            <line
              key={`mesh-${i}`}
              x1={r.x2}
              y1={r.y2}
              x2={next.x2}
              y2={next.y2}
              stroke={`${palette.accent}28`}
              strokeWidth={1.5}
              strokeDasharray="6 6"
            />
          );
        })}

        {/* 12 条发光高速电路总线 + 循环脉冲数据包 */}
        {circuitRays.map((r, i) => {
          const dashOff = 420 - ((sec * 240 + i * 38) % 420);
          const nodePulse = 1 + Math.sin(sec * 5 + i) * 0.25;
          return (
            <g key={`ray-${i}`}>
              <path d={r.d} fill="none" stroke={`${palette.accent}44`} strokeWidth={3} />
              <path
                d={r.d}
                fill="none"
                stroke="#ffffff"
                strokeWidth={4.5}
                strokeLinecap="round"
                strokeDasharray="34 386"
                strokeDashoffset={dashOff}
              />
              <circle cx={r.x2} cy={r.y2} r={11 * nodePulse} fill={`${palette.accent}35`} />
              <circle cx={r.x2} cy={r.y2} r={5.5} fill={palette.secondary} />
            </g>
          );
        })}

        {/* 中央全息脉冲光晕 */}
        <circle cx={cx} cy={cy} r={chipSize * 0.95} fill="url(#chipCoreGlow)" opacity={0.6 + Math.sin(sec * 4) * 0.2} />

        {/* 旋转外光环 */}
        <g transform={`rotate(${(sec * 30) % 360} ${cx} ${cy})`}>
          <circle cx={cx} cy={cy} r={chipSize * 0.78} fill="none" stroke={palette.accent} strokeWidth={2.5} strokeDasharray="48 24" />
        </g>

        {/* 中央 AI 算力硅晶芯片本体 */}
        <g transform={`translate(${cx - chipSize / 2}, ${cy - chipSize / 2})`}>
          <rect
            width={chipSize}
            height={chipSize}
            rx={22}
            fill="rgba(4, 14, 30, 0.94)"
            stroke={palette.secondary}
            strokeWidth={3.5}
          />
          <rect
            x={16}
            y={16}
            width={chipSize - 32}
            height={chipSize - 32}
            rx={14}
            fill={`${palette.accent}18`}
            stroke={`${palette.accent}88`}
            strokeWidth={1.5}
          />
          {/* 内部矩阵晶格 */}
          {[0.28, 0.5, 0.72].map((f) => (
            <React.Fragment key={f}>
              <line x1={26} y1={chipSize * f} x2={chipSize - 26} y2={chipSize * f} stroke={`${palette.accent}44`} strokeWidth={1.5} />
              <line x1={chipSize * f} y1={26} x2={chipSize * f} y2={chipSize - 26} stroke={`${palette.accent}44`} strokeWidth={1.5} />
            </React.Fragment>
          ))}
        </g>

        {/* 芯片核心指标大字 */}
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          fill="#ffffff"
          fontSize={displayMetric.length > 9 ? 34 : 44}
          fontWeight={900}
          fontFamily={titleFont}
        >
          {displayMetric}
        </text>
        <text
          x={cx}
          y={cy + 42}
          textAnchor="middle"
          fill={palette.secondary}
          fontSize={20}
          fontWeight={700}
          fontFamily={bodyFont}
        >
          {heroLabel.slice(0, 14)}
        </text>

        {/* 底部高速算力吞吐示波器 */}
        <polyline points={wavePoints} fill="none" stroke={palette.accent} strokeWidth={4} strokeLinecap="round" />
        <polyline points={wavePoints} fill="none" stroke="#ffffff" strokeWidth={1.6} opacity={0.8} />
      </svg>

      {/* 悬浮算力特性胶囊 */}
      {tags && tags.length > 0 && (
        <div style={{ position: 'absolute', bottom: 8, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
          {tags.slice(0, 3).map((tag, idx) => {
            const active = Math.floor(sec / 1.8) % Math.max(1, tags.slice(0, 3).length) === idx;
            return (
              <span
                key={tag}
                style={{
                  padding: '8px 18px',
                  borderRadius: 10,
                  background: active ? `${palette.accent}33` : palette.surface,
                  border: `1.5px solid ${active ? palette.secondary : palette.stroke}`,
                  color: '#ffffff',
                  fontSize: isVertical ? 22 : 19,
                  fontWeight: 700,
                  fontFamily: bodyFont,
                  boxShadow: active ? `0 0 22px ${palette.accent}66` : 'none',
                }}
              >
                {tag}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ==================== 3. 超级电网 / 核电 / 风光绿电物理动态沙盘 ==================== */
const EnergyGridStage: React.FC<{
  heroMetric: string;
  heroLabel?: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ heroMetric, heroLabel, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const sp = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const W = 920;
  const H = isVertical ? 800 : 520;
  const groundY = H * 0.72;
  const bladeAngle = (sec * 95) % 360;
  const energyPulse = ((sec * 340) % 600);
  const displayMetric = animateRollingText(heroMetric, sp);

  const buildings = [
    { x: 645, w: 46, h: 150 },
    { x: 700, w: 58, h: 215 },
    { x: 766, w: 48, h: 175 },
    { x: 822, w: 56, h: 130 },
  ];

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%' }}>
        {/* 远山与地平线 */}
        <path
          d={`M 0 ${groundY} Q 180 ${groundY - 90} 360 ${groundY - 20} T 720 ${groundY - 40} L ${W} ${groundY} L ${W} ${H} L 0 ${H} Z`}
          fill={`${palette.accent}12`}
        />
        <line x1={20} y1={groundY} x2={W - 20} y2={groundY} stroke={`${palette.accent}66`} strokeWidth={2.5} />

        {/* 左侧：两座旋转巨型风电机组 + 清洁核能/储能发光核心 */}
        {[125, 225].map((tx, idx) => {
          const hubY = groundY - (idx === 0 ? 220 : 175);
          const r = idx === 0 ? 78 : 62;
          return (
            <g key={tx}>
              <line x1={tx} y1={groundY} x2={tx} y2={hubY} stroke={palette.secondary} strokeWidth={idx === 0 ? 7 : 5} />
              <g transform={`rotate(${bladeAngle + idx * 45} ${tx} ${hubY})`}>
                {[0, 120, 240].map((deg) => (
                  <path
                    key={deg}
                    d={`M ${tx} ${hubY} L ${tx - 5} ${hubY - r * 0.45} L ${tx} ${hubY - r} L ${tx + 4} ${hubY - r * 0.45} Z`}
                    fill="#ffffff"
                    transform={`rotate(${deg} ${tx} ${hubY})`}
                    opacity={0.92}
                  />
                ))}
              </g>
              <circle cx={tx} cy={hubY} r={8} fill={palette.accent} stroke="#ffffff" strokeWidth={2.5} />
            </g>
          );
        })}

        {/* 发光清洁能源穹顶反应堆/变电站 */}
        <g transform={`translate(285, ${groundY - 96})`}>
          <path d="M 10 96 L 10 42 A 42 42 0 0 1 94 42 L 94 96 Z" fill={palette.surface} stroke={palette.accent} strokeWidth={3} />
          <circle cx={52} cy={52} r={18 + Math.sin(sec * 5) * 4} fill={palette.accent} opacity={0.75} />
          <circle cx={52} cy={52} r={9} fill="#ffffff" />
        </g>

        {/* 中央：特高压输电铁塔 */}
        <g stroke={palette.secondary} strokeWidth={3} fill="none" opacity={0.9}>
          <path d={`M 470 ${groundY} L 495 ${groundY - 210} L 520 ${groundY}`} />
          <line x1={452} y1={groundY - 165} x2={538} y2={groundY - 165} />
          <line x1={462} y1={groundY - 120} x2={528} y2={groundY - 120} />
          <line x1={478} y1={groundY - 60} x2={512} y2={groundY - 60} />
        </g>

        {/* 高压发光输电弧线 + 奔涌的能量光束 */}
        {[
          `M 125 ${groundY - 140} Q 310 ${groundY - 230} 495 ${groundY - 165} Q 590 ${groundY - 190} 700 ${groundY - 160}`,
          `M 337 ${groundY - 82} Q 415 ${groundY - 140} 495 ${groundY - 120} Q 595 ${groundY - 145} 670 ${groundY - 110}`,
        ].map((d, i) => (
          <g key={i}>
            <path d={d} fill="none" stroke={`${palette.accent}55`} strokeWidth={4} />
            <path
              d={d}
              fill="none"
              stroke="#ffffff"
              strokeWidth={6}
              strokeLinecap="round"
              strokeDasharray="68 532"
              strokeDashoffset={600 - ((energyPulse + i * 220) % 600)}
            />
          </g>
        ))}

        {/* 右侧：被清洁电力依次点亮的未来城市 & 智算中心天际线 */}
        {buildings.map((b, bIdx) => {
          const lit = interpolate(sec, [0.4 + bIdx * 0.25, 1.2 + bIdx * 0.25], [0.25, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          return (
            <g key={b.x}>
              <rect
                x={b.x}
                y={groundY - b.h}
                width={b.w}
                height={b.h}
                rx={5}
                fill={palette.surface}
                stroke={palette.accent}
                strokeWidth={2}
              />
              {Array.from({ length: Math.floor(b.h / 28) }).map((_, rIdx) => (
                <rect
                  key={rIdx}
                  x={b.x + 10}
                  y={groundY - b.h + 16 + rIdx * 24}
                  width={b.w - 20}
                  height={9}
                  rx={2}
                  fill={rIdx % 2 === 0 ? palette.secondary : palette.accent}
                  opacity={lit * (0.55 + Math.sin(sec * 3 + bIdx + rIdx) * 0.3)}
                />
              ))}
            </g>
          );
        })}

        {/* 顶部巨幕能源实测数字浮雕 */}
        <text
          x={W / 2}
          y={112}
          textAnchor="middle"
          fill="#ffffff"
          fontSize={isVertical ? 84 : 74}
          fontWeight={900}
          fontFamily={titleFont}
        >
          {displayMetric}
        </text>
        {heroLabel && (
          <text x={W / 2} y={156} textAnchor="middle" fill={palette.secondary} fontSize={26} fontWeight={700} fontFamily={bodyFont}>
            {heroLabel.slice(0, 22)}
          </text>
        )}
      </svg>

      {tags && tags.length > 0 && (
        <div style={{ position: 'absolute', bottom: 10, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              style={{
                padding: '8px 18px',
                borderRadius: 999,
                background: palette.surface,
                border: `1.5px solid ${palette.stroke}`,
                color: palette.secondary,
                fontSize: isVertical ? 22 : 19,
                fontWeight: 700,
                fontFamily: bodyFont,
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/* ==================== 4. 华夏东方美学水墨山河动态卷轴 ==================== */
const HistoryScrollStage: React.FC<{
  heroMetric?: string;
  quoteText: string;
  stampText: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ heroMetric, quoteText, stampText, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const sunSp = spring({ frame, fps, config: { damping: 20, stiffness: 90 } });
  const sealSp = spring({ frame: Math.max(0, frame - Math.round(fps * 0.55)), fps, config: { damping: 12, stiffness: 200 } });
  const W = 920;
  const H = isVertical ? 820 : 520;
  const mistShift = (sec * 22) % 180;

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%' }}>
        <defs>
          <radialGradient id="crimsonSun" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#f59e0b" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#92400e" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="inkMount1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#78350f" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#140c06" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="inkMount2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b45309" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#090604" stopOpacity="0.98" />
          </linearGradient>
        </defs>

        {/* 东方金乌红日缓升 */}
        <circle cx={W * 0.5} cy={H * 0.38 + interpolate(sunSp, [0, 1], [65, 0])} r={175} fill="url(#crimsonSun)" />

        {/* 三层视差千里江山水墨山峦 */}
        <path
          d={`M -60 ${H * 0.72} Q ${W * 0.22} ${H * 0.38} ${W * 0.45} ${H * 0.6} T ${W + 60} ${H * 0.52} L ${W + 60} ${H} L -60 ${H} Z`}
          fill="url(#inkMount1)"
          transform={`translate(${-sec * 6}, 0)`}
        />
        <path
          d={`M -80 ${H * 0.8} Q ${W * 0.34} ${H * 0.48} ${W * 0.62} ${H * 0.7} T ${W + 80} ${H * 0.62} L ${W + 80} ${H} L -80 ${H} Z`}
          fill="url(#inkMount2)"
          transform={`translate(${sec * 9}, 0)`}
        />

        {/* 古建飞檐剪影（居中端庄） */}
        <g transform={`translate(${W * 0.5 - 150}, ${H * 0.56})`} opacity={0.9}>
          <path d="M 10 42 Q 150 -8 290 42 L 265 54 Q 150 18 35 54 Z" fill="#fef3c7" opacity={0.85} />
          <path d="M 48 64 Q 150 32 252 64 L 238 74 L 62 74 Z" fill={palette.accent} opacity={0.9} />
          {[88, 128, 172, 212].map((px) => (
            <rect key={px} x={px} y={74} width={8} height={66} fill="#fde68a" opacity={0.75} />
          ))}
        </g>

        {/* 流动金色云气丝带 */}
        <path
          d={`M -120 ${H * 0.7} Q ${W * 0.25} ${H * 0.64} ${W * 0.55} ${H * 0.72} T ${W + 180} ${H * 0.68}`}
          fill="none"
          stroke="rgba(254, 243, 199, 0.34)"
          strokeWidth={14}
          strokeLinecap="round"
          transform={`translate(${mistShift - 90}, 0)`}
        />

        {/* 卷轴上下鎏金装裱框线 */}
        <line x1={32} y1={28} x2={W - 32} y2={28} stroke={`${palette.accent}88`} strokeWidth={2.5} />
        <line x1={32} y1={H - 28} x2={W - 32} y2={H - 28} stroke={`${palette.accent}88`} strokeWidth={2.5} />
      </svg>

      {/* 中央典籍金句与数字 + 朱红落印 */}
      <div
        style={{
          position: 'absolute',
          inset: '40px 44px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          pointerEvents: 'none',
        }}
      >
        {heroMetric ? (
          <div
            style={{
              fontSize: isVertical ? 96 : 82,
              fontWeight: 900,
              color: '#fef3c7',
              fontFamily: titleFont,
              letterSpacing: 6,
              textShadow: '0 6px 30px rgba(0,0,0,0.9), 0 0 36px rgba(245,158,11,0.65)',
            }}
          >
            {heroMetric}
          </div>
        ) : (
          <div />
        )}

        <div
          style={{
            padding: '18px 28px',
            borderRadius: 14,
            background: 'rgba(18, 11, 6, 0.84)',
            border: '1.5px solid rgba(251, 191, 36, 0.55)',
            color: '#fef3c7',
            fontSize: isVertical ? 32 : 26,
            fontWeight: 700,
            lineHeight: 1.45,
            textAlign: 'center',
            fontFamily: titleFont,
            letterSpacing: 3,
            maxWidth: '92%',
          }}
        >
          {quoteText.slice(0, 44)}
        </div>

        {tags && tags.length > 0 && (
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
            {tags.slice(0, 3).map((t) => (
              <span
                key={t}
                style={{
                  padding: '6px 16px',
                  border: '1px solid rgba(251, 191, 36, 0.55)',
                  background: 'rgba(20, 12, 6, 0.86)',
                  color: '#fde68a',
                  fontSize: isVertical ? 21 : 18,
                  fontFamily: bodyFont,
                }}
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 砸落朱红印章 */}
      <div
        style={{
          position: 'absolute',
          top: 46,
          right: 46,
          width: 78,
          height: 78,
          borderRadius: 10,
          border: '3.5px solid #ef4444',
          background: 'rgba(185, 28, 28, 0.28)',
          color: '#fecaca',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          fontSize: 25,
          fontWeight: 900,
          lineHeight: 1.15,
          fontFamily: titleFont,
          transform: `scale(${interpolate(sealSp, [0, 1], [1.9, 1])}) rotate(-6deg)`,
          opacity: sealSp,
          boxShadow: '0 0 26px rgba(239, 68, 68, 0.45)',
        }}
      >
        {stampText.slice(0, 2)}
        <br />
        {stampText.slice(2, 4) || '纪实'}
      </div>
    </div>
  );
};

/* ==================== 5. 地缘博弈 / 红线突破 / 历史警钟战术大屏 ==================== */
const GeopoliticsRadarStage: React.FC<{
  leftTag: string;
  rightTag: string;
  stampText: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ leftTag, rightTag, stampText, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const W = 900;
  const H = isVertical ? 820 : 520;
  const cx = W / 2;
  const cy = H * 0.45;
  const R = isVertical ? 250 : 195;

  // 第 1.6s 红线剧烈受压撕裂转折！
  const breachProgress = interpolate(sec, [1.3, 2.1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const stampSp = spring({ frame: Math.max(0, frame - Math.round(fps * 1.5)), fps, config: { damping: 12, stiffness: 210 } });
  const sonarAngle = (sec * 72) % 360;

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%' }}>
        {/* 旋转 3D 经纬战术地球仪 */}
        <circle cx={cx} cy={cy} r={R} fill="rgba(22, 8, 14, 0.8)" stroke={`${palette.accent}77`} strokeWidth={2.5} />
        <circle cx={cx} cy={cy} r={R * 1.18} fill="none" stroke={`${palette.accent}2c`} strokeWidth={1.5} strokeDasharray="10 10" />
        {/* 纬线 */}
        {[-0.55, -0.25, 0, 0.25, 0.55].map((f) => {
          const ry = Math.sqrt(Math.max(0, 1 - f * f)) * R;
          return <line key={f} x1={cx - ry} y1={cy + f * R} x2={cx + ry} y2={cy + f * R} stroke={`${palette.accent}33`} strokeWidth={1.2} />;
        })}
        {/* 动态旋转经线椭圆 */}
        {[0, 0.25, 0.5, 0.75].map((offset) => {
          const phase = ((sec * 0.22 + offset) % 1) * Math.PI;
          const rx = Math.abs(Math.cos(phase)) * R;
          return <ellipse key={offset} cx={cx} cy={cy} rx={Math.max(4, rx)} ry={R} fill="none" stroke={`${palette.accent}44`} strokeWidth={1.4} />;
        })}

        {/* 红色战术雷达扫描扇面 */}
        <g transform={`rotate(${sonarAngle} ${cx} ${cy})`}>
          <path
            d={`M ${cx} ${cy} L ${cx} ${cy - R} A ${R} ${R} 0 0 1 ${cx + R * 0.65} ${cy - R * 0.76} Z`}
            fill="rgba(239, 68, 68, 0.24)"
          />
          <line x1={cx} y1={cy} x2={cx} y2={cy - R} stroke="#f87171" strokeWidth={2.5} />
        </g>

        {/* 三个脉冲警报坐标信标 */}
        {[
          { x: cx + R * 0.38, y: cy - R * 0.24 },
          { x: cx - R * 0.32, y: cy + R * 0.18 },
          { x: cx + R * 0.14, y: cy + R * 0.34 },
        ].map((pt, idx) => {
          const p = ((sec * 1.2 + idx * 0.33) % 1);
          return (
            <g key={idx}>
              <circle cx={pt.x} cy={pt.y} r={10 + p * 44} fill="none" stroke="#ef4444" strokeWidth={2.5} opacity={1 - p} />
              <circle cx={pt.x} cy={pt.y} r={7} fill="#fde68a" stroke="#ef4444" strokeWidth={3} />
            </g>
          );
        })}

        {/* 核心视觉隐喻：战后底线/红线在画面中段被撕裂突破 */}
        <line
          x1={70}
          y1={cy}
          x2={cx - breachProgress * 46}
          y2={cy}
          stroke="#fde68a"
          strokeWidth={4}
          strokeDasharray="12 8"
        />
        <line
          x1={cx + breachProgress * 46}
          y1={cy}
          x2={W - 70}
          y2={cy}
          stroke="#ef4444"
          strokeWidth={4}
          strokeDasharray="12 8"
        />
        {breachProgress > 0.05 && (
          <path
            d={`M ${cx - 38} ${cy - 48} L ${cx - 8} ${cy - 8} L ${cx - 26} ${cy + 12} L ${cx + 28} ${cy + 58}`}
            fill="none"
            stroke="#ffffff"
            strokeWidth={5}
            opacity={breachProgress}
          />
        )}
      </svg>

      {/* 左右对照标签 */}
      <div
        style={{
          position: 'absolute',
          top: isVertical ? '42%' : '40%',
          left: 16,
          padding: '10px 18px',
          borderRadius: 10,
          background: 'rgba(15, 23, 42, 0.9)',
          border: '1.5px solid rgba(253, 230, 138, 0.7)',
          color: '#fde68a',
          fontSize: isVertical ? 24 : 21,
          fontWeight: 800,
          fontFamily: bodyFont,
        }}
      >
        {leftTag}
      </div>
      <div
        style={{
          position: 'absolute',
          top: isVertical ? '42%' : '40%',
          right: 16,
          padding: '10px 18px',
          borderRadius: 10,
          background: 'rgba(127, 29, 29, 0.9)',
          border: '1.5px solid #ef4444',
          color: '#ffffff',
          fontSize: isVertical ? 24 : 21,
          fontWeight: 900,
          fontFamily: bodyFont,
          boxShadow: '0 0 28px rgba(239,68,68,0.65)',
        }}
      >
        {rightTag}
      </div>

      {/* 红色警戒档案印章（1.5s 重击砸落！） */}
      <div
        style={{
          position: 'absolute',
          bottom: isVertical ? 96 : 64,
          left: '50%',
          transform: `translateX(-50%) scale(${interpolate(stampSp, [0, 1], [2.1, 1])}) rotate(-4deg)`,
          opacity: stampSp,
          padding: '10px 34px',
          borderRadius: 10,
          border: '4px solid #ef4444',
          background: 'rgba(127, 29, 29, 0.42)',
          color: '#fecaca',
          fontSize: isVertical ? 40 : 34,
          fontWeight: 900,
          letterSpacing: 8,
          fontFamily: titleFont,
          boxShadow: '0 0 38px rgba(239, 68, 68, 0.55)',
          whiteSpace: 'nowrap',
        }}
      >
        {stampText}
      </div>

      {tags && tags.length > 0 && (
        <div style={{ position: 'absolute', bottom: 8, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              style={{
                padding: '6px 16px',
                borderRadius: 8,
                background: palette.surface,
                border: `1px solid ${palette.stroke}`,
                color: '#f8fafc',
                fontSize: isVertical ? 20 : 18,
                fontWeight: 700,
                fontFamily: bodyFont,
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/* ==================== 6. 产业失衡 / 巨轮碰撞视觉隐喻剧场 ==================== */
const IndustrialClashStage: React.FC<{
  leftTag: string;
  rightTag: string;
  heroMetric?: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ leftTag, rightTag, heroMetric, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const tiltSp = spring({ frame: Math.max(0, frame - Math.round(fps * 0.4)), fps, config: { damping: 11, stiffness: 90 } });
  const tiltDeg = interpolate(tiltSp, [0, 1], [0, 14]) + Math.sin(sec * 2.5) * 1.4;
  const W = 900;
  const H = isVertical ? 800 : 520;
  const cx = W / 2;
  const pivotY = H * 0.56;

  // 心电图式剧烈震荡失衡曲线
  const ecgPts = Array.from({ length: 42 }, (_, i) => {
    const x = 60 + (i / 41) * (W - 120);
    const trend = i < 20 ? -i * 1.6 : (i - 20) * 4.5 - 32;
    const spike = i === 20 ? -55 : i === 22 ? 62 : Math.sin(i * 1.3 - sec * 6) * 8;
    return `${x.toFixed(1)},${(H * 0.25 + trend + spike).toFixed(1)}`;
  }).join(' ');

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%' }}>
        {/* 顶部剧烈断层走势曲线 */}
        <polyline points={ecgPts} fill="none" stroke={palette.danger} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
        <polyline points={ecgPts} fill="none" stroke="#fde68a" strokeWidth={1.6} opacity={0.8} />

        {/* 中央失衡钢铁天平支柱 */}
        <polygon points={`${cx - 34},${pivotY + 125} ${cx + 34},${pivotY + 125} ${cx},${pivotY}`} fill={palette.surface} stroke={palette.accent} strokeWidth={3} />
        <circle cx={cx} cy={pivotY} r={14} fill={palette.secondary} stroke={palette.accent} strokeWidth={4} />

        {/* 倾斜横梁与两端筹码 */}
        <g transform={`rotate(${tiltDeg} ${cx} ${pivotY})`}>
          <rect x={cx - 320} y={pivotY - 7} width={640} height={14} rx={7} fill={`linear-gradient(90deg, #94a3b8, ${palette.accent})`} stroke={palette.secondary} strokeWidth={2} />
          {/* 左侧：轻飘飘的最初承诺 */}
          <rect x={cx - 300} y={pivotY - 82} width={175} height={68} rx={12} fill="rgba(30, 41, 59, 0.9)" stroke="#94a3b8" strokeWidth={2} />
          <text x={cx - 212} y={pivotY - 40} textAnchor="middle" fill="#cbd5e1" fontSize={26} fontWeight={800} fontFamily={bodyFont}>
            {leftTag.slice(0, 7)}
          </text>
          {/* 右侧：沉重下坠的现实代价 */}
          <rect x={cx + 110} y={pivotY - 120} width={205} height={106} rx={14} fill="rgba(127, 29, 29, 0.88)" stroke={palette.danger} strokeWidth={3} />
          <text x={cx + 212} y={pivotY - 74} textAnchor="middle" fill="#fde68a" fontSize={24} fontWeight={800} fontFamily={bodyFont}>
            {rightTag.slice(0, 8)}
          </text>
          {heroMetric && (
            <text x={cx + 212} y={pivotY - 34} textAnchor="middle" fill="#ffffff" fontSize={32} fontWeight={900} fontFamily={titleFont}>
              {heroMetric.slice(0, 10)}
            </text>
          )}
        </g>
      </svg>

      {tags && tags.length > 0 && (
        <div style={{ position: 'absolute', bottom: 10, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              style={{
                padding: '8px 18px',
                borderRadius: 10,
                background: palette.surface,
                border: `1.5px solid ${palette.stroke}`,
                color: '#f8fafc',
                fontSize: isVertical ? 22 : 19,
                fontWeight: 700,
                fontFamily: bodyFont,
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/* ==================== 7. 深空航天 / 量子核聚变星穹奇观 ==================== */
const DeepSpaceStage: React.FC<{
  heroMetric: string;
  heroLabel?: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ heroMetric, heroLabel, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const sp = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const W = 900;
  const H = isVertical ? 820 : 520;
  const cx = W / 2;
  const cy = H * 0.44;
  const orbitDeg = (sec * 54) % 360;
  const satRad = (orbitDeg * Math.PI) / 180;
  const satX = cx + Math.cos(satRad) * 290;
  const satY = cy + Math.sin(satRad) * 115;

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%' }}>
        <defs>
          <radialGradient id="planetRim" cx="50%" cy="20%" r="70%">
            <stop offset="0%" stopColor={palette.secondary} stopOpacity="0.9" />
            <stop offset="35%" stopColor={palette.accent} stopOpacity="0.35" />
            <stop offset="100%" stopColor="#02030c" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 底部发光星球大气层弧面 */}
        <circle cx={cx} cy={H + 260} r={490} fill="url(#planetRim)" />
        <circle cx={cx} cy={H + 278} r={490} fill="#040512" stroke={palette.accent} strokeWidth={3} />

        {/* 多层交叉量子/托卡马克磁约束星环 */}
        <g transform={`rotate(-18 ${cx} ${cy})`}>
          <ellipse cx={cx} cy={cy} rx={290} ry={115} fill="none" stroke={`${palette.accent}88`} strokeWidth={3} />
          <ellipse cx={cx} cy={cy} rx={220} ry={84} fill="none" stroke={`${palette.secondary}55`} strokeWidth={2} strokeDasharray="16 10" />
        </g>
        <g transform={`rotate(24 ${cx} ${cy})`}>
          <ellipse cx={cx} cy={cy} rx={255} ry={96} fill="none" stroke={`${palette.danger}66`} strokeWidth={2.5} />
        </g>

        {/* 环绕核心高速飞行的发光航天器/能量粒子 */}
        <g transform={`rotate(-18 ${cx} ${cy})`}>
          <circle cx={satX} cy={satY} r={22} fill={`${palette.accent}44`} />
          <circle cx={satX} cy={satY} r={9} fill="#ffffff" />
        </g>

        {/* 核心聚变/突破指标 */}
        <circle cx={cx} cy={cy} r={88 + Math.sin(sec * 4) * 6} fill={`${palette.accent}22`} stroke={palette.secondary} strokeWidth={2} />
        <text x={cx} y={cy + 8} textAnchor="middle" fill="#ffffff" fontSize={heroMetric.length > 8 ? 38 : 52} fontWeight={900} fontFamily={titleFont}>
          {animateRollingText(heroMetric, sp)}
        </text>
        {heroLabel && (
          <text x={cx} y={cy + 48} textAnchor="middle" fill={palette.secondary} fontSize={22} fontWeight={700} fontFamily={bodyFont}>
            {heroLabel.slice(0, 18)}
          </text>
        )}
      </svg>

      {tags && tags.length > 0 && (
        <div style={{ position: 'absolute', bottom: 14, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              style={{
                padding: '8px 18px',
                borderRadius: 999,
                background: palette.surface,
                border: `1.5px solid ${palette.stroke}`,
                color: '#ffffff',
                fontSize: isVertical ? 22 : 19,
                fontWeight: 700,
                fontFamily: bodyFont,
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/* ==================== 8. 全片高潮「一句点透」聚光灯金句剧场 ==================== */
const ClimaxVerdictStage: React.FC<{
  quoteText: string;
  heroMetric?: string;
  tags?: string[];
  palette: ArtPalette;
  frame: number;
  fps: number;
  isVertical: boolean;
  titleFont: string;
  bodyFont: string;
}> = ({ quoteText, heroMetric, tags, palette, frame, fps, isVertical, titleFont, bodyFont }) => {
  const sec = frame / fps;
  const slamSp = spring({ frame: Math.max(0, frame - 4), fps, config: { damping: 14, stiffness: 145 } });
  const underlinePct = interpolate(sec, [0.45, 1.35], [0, 100], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      {/* 顶部电影聚光灯体积锥光 */}
      <div
        style={{
          position: 'absolute',
          top: -80,
          left: '50%',
          width: isVertical ? 760 : 960,
          height: '120%',
          transform: 'translateX(-50%)',
          background: `conic-gradient(from 180deg at 50% 0%, transparent 145deg, ${palette.accent}2c 175deg, rgba(255,255,255,0.12) 180deg, ${palette.accent}2c 185deg, transparent 215deg)`,
          filter: 'blur(14px)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          zIndex: 5,
          maxWidth: '94%',
          textAlign: 'center',
          transform: `scale(${interpolate(slamSp, [0, 1], [1.14, 1])})`,
          opacity: slamSp,
        }}
      >
        {heroMetric && (
          <div
            style={{
              display: 'inline-block',
              padding: '8px 26px',
              marginBottom: 26,
              borderRadius: 999,
              background: `${palette.accent}28`,
              border: `2px solid ${palette.secondary}`,
              color: palette.secondary,
              fontSize: isVertical ? 32 : 28,
              fontWeight: 900,
              fontFamily: titleFont,
              boxShadow: `0 0 32px ${palette.accent}55`,
            }}
          >
            {heroMetric}
          </div>
        )}

        <div
          style={{
            color: '#ffffff',
            fontSize: isVertical ? 50 : 44,
            fontWeight: 900,
            lineHeight: 1.38,
            letterSpacing: 2,
            fontFamily: titleFont,
            textShadow: `0 6px 32px rgba(0,0,0,0.95), 0 0 34px ${palette.accent}44`,
          }}
        >
          “{quoteText.slice(0, 56)}”
        </div>

        {/* 动态扫光激光金句下划线 */}
        <div
          style={{
            margin: '28px auto 0',
            width: `${underlinePct * 0.72}%`,
            height: 5,
            borderRadius: 99,
            background: `linear-gradient(90deg, transparent, ${palette.accent}, #ffffff, ${palette.secondary}, transparent)`,
            boxShadow: `0 0 24px ${palette.accent}`,
          }}
        />

        {tags && tags.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap', marginTop: 34 }}>
            {tags.slice(0, 3).map((tag, idx) => {
              const tSp = spring({ frame: Math.max(0, frame - Math.round((0.55 + idx * 0.15) * fps)), fps, config: { damping: 16, stiffness: 150 } });
              return (
                <span
                  key={tag}
                  style={{
                    opacity: tSp,
                    transform: `translateY(${interpolate(tSp, [0, 1], [18, 0])}px)`,
                    padding: '8px 20px',
                    borderRadius: 10,
                    background: palette.surface,
                    border: `1.5px solid ${palette.stroke}`,
                    color: palette.secondary,
                    fontSize: isVertical ? 23 : 20,
                    fontWeight: 700,
                    fontFamily: bodyFont,
                  }}
                >
                  {tag}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
