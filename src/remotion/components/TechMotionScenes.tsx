import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditorialSceneSpec, PillarId } from '../../shared/types';

export function isTechMotionKind(kind?: string): boolean {
  return Boolean(kind && kind.startsWith('tech-'));
}

interface TechMotionSceneProps {
  spec: EditorialSceneSpec;
  pillar: PillarId;
  title: string;
  isVertical: boolean;
}

const FONT_SANS = '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif';
const FONT_MONO = 'Consolas, "JetBrains Mono", "SFMono-Regular", monospace';

function animateNumber(display: string, progress: number): string {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 0.985) return display;
  return display.replace(/\d+(?:\.\d+)?/, (numStr) => {
    const val = Number(numStr);
    if (!Number.isFinite(val) || val === 0) return numStr;
    const dec = numStr.includes('.') ? numStr.split('.')[1].length : 0;
    const cur = val * p;
    return dec > 0 ? cur.toFixed(dec) : String(Math.round(cur));
  });
}

function getPalette(pillar: PillarId) {
  if (pillar === 'west-insight') {
    return {
      bg: 'radial-gradient(circle at 22% 18%, #1e1318 0%, #0b0e17 55%, #06080f 100%)',
      accent: '#f97316',
      accentSoft: 'rgba(249, 115, 22, 0.16)',
      accentGlow: 'rgba(249, 115, 22, 0.34)',
      secondary: '#fbbf24',
      grid: 'rgba(249, 115, 22, 0.08)',
      danger: '#ef4444',
      ok: '#38bdf8',
    };
  }
  return {
    bg: 'radial-gradient(circle at 20% 18%, #0c223c 0%, #071222 52%, #040914 100%)',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.15)',
    accentGlow: 'rgba(56, 189, 248, 0.35)',
    secondary: '#f5b942',
    grid: 'rgba(56, 189, 248, 0.08)',
    danger: '#fb7185',
    ok: '#34d399',
  };
}

/**
 * 现代硬核科技 6 大 1080p 动态信息图组件：
 * - tech-hook-banner: 开篇 3 秒巨幅数据/标题冲击卡
 * - tech-kpi-cards: 硬核实测指标滚屏卡片 + 环形进度弧
 * - tech-versus-split: 新旧方案高对比撕裂对照卡
 * - tech-pipeline-flow: 模块化技术链路流图（光脉冲逐级点亮，绝无古风航海罗盘！）
 * - tech-scenario-grid: 2x2 落地场景玻璃态矩阵
 * - tech-verdict-spotlight: 核心判断大字聚光灯金句卡
 */
export const TechMotionScene: React.FC<TechMotionSceneProps> = ({
  spec,
  pillar,
  title,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const pal = getPalette(pillar);

  const enterSp = spring({ frame, fps, config: { damping: 16, stiffness: 115 } });
  const slowZoom = interpolate(sec, [0, 6], [1.0, 1.032], { extrapolateRight: 'clamp' });
  const sweepX = ((sec * 34) % 180) - 40;

  // 严格遵守抖音 9:16 安全区（避开顶部系统栏、底部字幕+文案、右侧点赞栏）
  const padTop = isVertical ? 210 : 124;
  const padBottom = isVertical ? 490 : 148;
  const padLeft = isVertical ? 58 : 112;
  const padRight = isVertical ? 164 : 112;

  const renderBody = () => {
    /* 1. 开篇巨幅数据/标题冲击卡 */
    if (spec.kind === 'tech-hook-banner') {
      const hero = spec.cinemaMeta?.heroMetric;
      const heroLabel = spec.cinemaMeta?.heroLabel || spec.kicker;
      const headlineText =
        spec.headline && spec.headline.trim() !== hero?.trim() ? spec.headline : title;
      return (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: isVertical ? 34 : 26,
          }}
        >
          {hero && (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 20 }}>
              <div
                style={{
                  fontSize: isVertical ? 132 : 122,
                  fontWeight: 900,
                  lineHeight: 0.95,
                  color: pal.secondary,
                  letterSpacing: -2,
                  textShadow: `0 0 42px ${pal.accentGlow}`,
                  transform: `translateY(${interpolate(enterSp, [0, 1], [34, 0])}px)`,
                }}
              >
                {animateNumber(hero, enterSp)}
              </div>
              <div
                style={{
                  fontSize: isVertical ? 32 : 28,
                  fontWeight: 700,
                  color: '#cbd5e1',
                  letterSpacing: 1,
                }}
              >
                {heroLabel}
              </div>
            </div>
          )}
          <div
            style={{
              fontSize: isVertical ? 64 : 62,
              fontWeight: 900,
              lineHeight: 1.24,
              color: '#f8fafc',
              letterSpacing: 1.5,
              transform: `translateY(${interpolate(enterSp, [0, 1], [28, 0])}px)`,
            }}
          >
            {headlineText}
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 14,
              opacity: spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 18 } }),
            }}
          >
            {(spec.cinemaMeta?.calloutTags ?? []).slice(0, 3).map((tag, i) => (
              <div
                key={i}
                style={{
                  padding: isVertical ? '10px 22px' : '8px 20px',
                  borderRadius: 999,
                  background: pal.accentSoft,
                  border: `1.5px solid ${pal.accent}88`,
                  color: '#e2e8f0',
                  fontSize: isVertical ? 26 : 22,
                  fontWeight: 700,
                }}
              >
                {tag}
              </div>
            ))}
          </div>
        </div>
      );
    }

    /* 2. 硬核实测指标滚屏卡片矩阵 */
    if (spec.kind === 'tech-kpi-cards') {
      const items = (spec.specs ?? []).slice(0, 3);
      return (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: isVertical ? 'column' : 'row',
            justifyContent: 'center',
            alignItems: 'stretch',
            gap: isVertical ? 26 : 30,
          }}
        >
          {items.map((item, idx) => {
            const sp = spring({
              frame: Math.max(0, frame - idx * 6),
              fps,
              config: { damping: 15, stiffness: 120 },
            });
            const pct = Math.max(25, Math.min(100, item.percent || 90));
            const r = isVertical ? 48 : 54;
            const circ = 2 * Math.PI * r;
            const dashOff = circ * (1 - (pct / 100) * sp);
            const isHero = idx === 0;
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: isVertical ? 'row' : 'column',
                  alignItems: 'center',
                  justifyContent: isVertical ? 'space-between' : 'center',
                  gap: isVertical ? 24 : 20,
                  padding: isVertical ? '28px 34px' : '38px 30px',
                  borderRadius: 24,
                  background: isHero
                    ? `linear-gradient(135deg, rgba(14, 34, 60, 0.92), rgba(10, 22, 42, 0.88))`
                    : 'rgba(11, 22, 39, 0.78)',
                  border: `1.5px solid ${isHero ? pal.secondary : pal.accent}66`,
                  boxShadow: isHero
                    ? `0 18px 44px rgba(0,0,0,0.45), 0 0 30px ${pal.accentSoft}`
                    : '0 14px 32px rgba(0,0,0,0.35)',
                  opacity: sp,
                  transform: `translateY(${interpolate(sp, [0, 1], [30, 0])}px) scale(${interpolate(sp, [0, 1], [0.96, 1])})`,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: isVertical ? 'left' : 'center' }}>
                  <div
                    style={{
                      fontSize: isVertical ? 25 : 22,
                      fontWeight: 600,
                      color: '#94a3b8',
                      letterSpacing: 1,
                    }}
                  >
                    {item.label}
                  </div>
                  <div
                    style={{
                      fontSize: isVertical ? 66 : 62,
                      fontWeight: 900,
                      color: isHero ? pal.secondary : '#f8fafc',
                      lineHeight: 1.05,
                      textShadow: isHero ? `0 0 28px rgba(245, 185, 66, 0.35)` : 'none',
                    }}
                  >
                    {animateNumber(item.value, sp)}
                  </div>
                </div>
                <svg width={(r + 12) * 2} height={(r + 12) * 2} style={{ flexShrink: 0 }}>
                  <circle
                    cx={r + 12}
                    cy={r + 12}
                    r={r}
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.16)"
                    strokeWidth="9"
                  />
                  <circle
                    cx={r + 12}
                    cy={r + 12}
                    r={r}
                    fill="none"
                    stroke={isHero ? pal.secondary : pal.accent}
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={dashOff}
                    transform={`rotate(-90 ${r + 12} ${r + 12})`}
                  />
                  <text
                    x={r + 12}
                    y={r + 19}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize="22"
                    fontWeight="800"
                    fontFamily={FONT_MONO}
                  >
                    {Math.round(pct * sp)}%
                  </text>
                </svg>
              </div>
            );
          })}
        </div>
      );
    }

    /* 3. 新旧方案高对比撕裂对照卡 */
    if (spec.kind === 'tech-versus-split') {
      const vs = spec.versus;
      const rows = (vs?.rows ?? []).slice(0, 3);
      return (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: isVertical ? 26 : 24,
          }}
        >
          <div style={{ display: 'flex', gap: 20 }}>
            <div
              style={{
                flex: 1,
                padding: isVertical ? '18px 22px' : '16px 26px',
                borderRadius: 16,
                background: 'rgba(127, 29, 29, 0.34)',
                border: `1.5px solid ${pal.danger}88`,
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 18, color: '#fda4af', letterSpacing: 2, fontWeight: 700 }}>PAST</div>
              <div style={{ fontSize: isVertical ? 28 : 26, color: '#ffe4e6', fontWeight: 900, marginTop: 4 }}>
                {vs?.leftTitle || '传统旧方案'}
              </div>
            </div>
            <div
              style={{
                flex: 1,
                padding: isVertical ? '18px 22px' : '16px 26px',
                borderRadius: 16,
                background: 'rgba(12, 74, 110, 0.45)',
                border: `1.5px solid ${pal.accent}aa`,
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 18, color: '#7dd3fc', letterSpacing: 2, fontWeight: 700 }}>NOW</div>
              <div style={{ fontSize: isVertical ? 28 : 26, color: '#f0f9ff', fontWeight: 900, marginTop: 4 }}>
                {vs?.rightTitle || '新一代方案'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: isVertical ? 22 : 18 }}>
            {rows.map((r, idx) => {
              const sp = spring({
                frame: Math.max(0, frame - 5 - idx * 7),
                fps,
                config: { damping: 16, stiffness: 120 },
              });
              return (
                <div
                  key={idx}
                  style={{
                    borderRadius: 18,
                    background: 'rgba(10, 20, 36, 0.82)',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    padding: isVertical ? '20px 24px' : '18px 28px',
                    opacity: sp,
                    transform: `translateX(${interpolate(sp, [0, 1], [idx % 2 === 0 ? -26 : 26, 0])}px)`,
                  }}
                >
                  <div
                    style={{
                      fontSize: isVertical ? 21 : 19,
                      color: pal.secondary,
                      fontWeight: 800,
                      marginBottom: 10,
                      letterSpacing: 1,
                    }}
                  >
                    {r.metric}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ flex: 1, fontSize: isVertical ? 24 : 23, color: '#cbd5e1', fontWeight: 600 }}>
                      {r.left}
                    </div>
                    <div style={{ fontSize: 28, color: pal.accent, fontWeight: 900 }}>→</div>
                    <div style={{ flex: 1, fontSize: isVertical ? 25 : 24, color: '#f8fafc', fontWeight: 800 }}>
                      {r.right}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    /* 4. 模块化技术架构链路图（v7.0 已彻底根除盲目取模死循环 01→02→03→04！） */
    if (spec.kind === 'tech-pipeline-flow') {
      const nodes = (spec.flowNodes ?? []).slice(0, 4);
      // 单向渐进点亮并保持全部亮起，绝不脱离口播无限循环跳动！
      const litCount = Math.min(nodes.length, Math.max(1, Math.floor(sec * 1.1) + 1));
      const activeIdx = litCount - 1;
      return (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: isVertical ? 'column' : 'row',
            justifyContent: 'center',
            alignItems: 'stretch',
            gap: isVertical ? 18 : 22,
          }}
        >
          {nodes.map((node, idx) => {
            const sp = spring({
              frame: Math.max(0, frame - idx * 7),
              fps,
              config: { damping: 16, stiffness: 120 },
            });
            const isActive = idx === activeIdx;
            return (
              <React.Fragment key={idx}>
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: isVertical ? 'row' : 'column',
                    alignItems: isVertical ? 'center' : 'flex-start',
                    justifyContent: isVertical ? 'flex-start' : 'space-between',
                    gap: isVertical ? 24 : 16,
                    padding: isVertical ? '26px 30px' : '30px 24px',
                    borderRadius: 20,
                    background: isActive
                      ? 'linear-gradient(135deg, rgba(14, 48, 82, 0.92), rgba(10, 26, 48, 0.92))'
                      : 'rgba(9, 19, 34, 0.78)',
                    border: `1.8px solid ${isActive ? pal.secondary : `${pal.accent}55`}`,
                    boxShadow: isActive ? `0 0 32px ${pal.accentSoft}` : '0 10px 24px rgba(0,0,0,0.3)',
                    opacity: sp,
                    transform: `translateY(${interpolate(sp, [0, 1], [24, 0])}px)`,
                  }}
                >
                  <div
                    style={{
                      width: isVertical ? 68 : 56,
                      height: isVertical ? 68 : 56,
                      borderRadius: 16,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isActive ? pal.secondary : pal.accentSoft,
                      color: isActive ? '#06101f' : pal.accent,
                      fontSize: isVertical ? 28 : 24,
                      fontWeight: 900,
                      fontFamily: FONT_MONO,
                      flexShrink: 0,
                    }}
                  >
                    {node.step}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div
                      style={{
                        fontSize: isVertical ? 32 : 26,
                        fontWeight: 900,
                        color: '#f8fafc',
                        lineHeight: 1.2,
                      }}
                    >
                      {node.title}
                    </div>
                    <div
                      style={{
                        fontSize: isVertical ? 23 : 20,
                        fontWeight: 600,
                        color: isActive ? '#fde68a' : '#94a3b8',
                      }}
                    >
                      {node.detail}
                    </div>
                  </div>
                </div>
                {idx < nodes.length - 1 && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: isActive ? pal.secondary : pal.accent,
                      fontSize: isVertical ? 28 : 30,
                      fontWeight: 900,
                      opacity: 0.78,
                    }}
                  >
                    {isVertical ? '↓' : '→'}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      );
    }

    /* 5. 2x2 落地场景玻璃态卡片网格 */
    if (spec.kind === 'tech-scenario-grid') {
      const cards = (spec.scenarios ?? []).slice(0, 4);
      return (
        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: isVertical ? '1fr 1fr' : 'repeat(4, 1fr)',
            gap: isVertical ? 24 : 26,
            alignContent: 'center',
          }}
        >
          {cards.map((card, idx) => {
            const sp = spring({
              frame: Math.max(0, frame - idx * 6),
              fps,
              config: { damping: 16, stiffness: 120 },
            });
            const pulse = 0.55 + Math.sin(sec * 3.5 + idx * 1.4) * 0.45;
            return (
              <div
                key={idx}
                style={{
                  minHeight: isVertical ? 250 : 280,
                  padding: isVertical ? '30px 26px' : '34px 28px',
                  borderRadius: 24,
                  background: 'linear-gradient(160deg, rgba(14, 30, 52, 0.88), rgba(7, 16, 30, 0.9))',
                  border: `1.5px solid ${idx === 0 ? pal.secondary : pal.accent}66`,
                  boxShadow: '0 16px 36px rgba(0,0,0,0.4)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: sp,
                  transform: `translateY(${interpolate(sp, [0, 1], [28, 0])}px) scale(${interpolate(sp, [0, 1], [0.95, 1])})`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      fontSize: 18,
                      fontWeight: 800,
                      letterSpacing: 2,
                      color: pal.accent,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    {card.tag || `0${idx + 1}`}
                  </span>
                  <span
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      backgroundColor: idx === 0 ? pal.secondary : pal.ok,
                      boxShadow: `0 0 14px ${idx === 0 ? pal.secondary : pal.ok}`,
                      opacity: pulse,
                    }}
                  />
                </div>
                <div>
                  <div
                    style={{
                      fontSize: isVertical ? 38 : 34,
                      fontWeight: 900,
                      color: '#f8fafc',
                      marginBottom: 12,
                    }}
                  >
                    {card.title}
                  </div>
                  <div
                    style={{
                      fontSize: isVertical ? 23 : 20,
                      color: '#cbd5e1',
                      lineHeight: 1.45,
                      fontWeight: 600,
                    }}
                  >
                    {card.detail}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    /* 6. 高光金句聚光灯卡 (tech-verdict-spotlight) */
    const quote = spec.cinemaMeta?.quoteText || spec.headline || title;
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center',
          gap: 32,
          padding: isVertical ? '0 10px' : '0 80px',
        }}
      >
        <div
          style={{
            width: 84,
            height: 5,
            borderRadius: 99,
            background: `linear-gradient(90deg, ${pal.accent}, ${pal.secondary})`,
          }}
        />
        <div
          style={{
            fontSize: isVertical ? 54 : 52,
            fontWeight: 900,
            lineHeight: 1.42,
            color: '#f8fafc',
            letterSpacing: 1.5,
            textShadow: '0 8px 34px rgba(0,0,0,0.65)',
            opacity: enterSp,
            transform: `scale(${interpolate(enterSp, [0, 1], [0.94, 1])})`,
          }}
        >
          {quote}
        </div>
        {spec.cinemaMeta?.heroMetric && (
          <div
            style={{
              padding: '12px 28px',
              borderRadius: 999,
              background: 'rgba(245, 185, 66, 0.16)',
              border: '1.5px solid rgba(245, 185, 66, 0.65)',
              color: '#fde68a',
              fontSize: isVertical ? 28 : 24,
              fontWeight: 800,
            }}
          >
            {spec.cinemaMeta.heroMetric} · {spec.cinemaMeta.heroLabel}
          </div>
        )}
      </div>
    );
  };

  return (
    <AbsoluteFill style={{ background: pal.bg, overflow: 'hidden', fontFamily: FONT_SANS }}>
      {/* 科技感微透视网格背景 */}
      <div
        style={{
          position: 'absolute',
          inset: -60,
          backgroundImage: `linear-gradient(${pal.grid} 1px, transparent 1px), linear-gradient(90deg, ${pal.grid} 1px, transparent 1px)`,
          backgroundSize: '68px 68px',
          transform: `translate(${-(sec * 14) % 68}px, ${-(sec * 10) % 68}px)`,
        }}
      />
      {/* 动态斜向高光扫束 */}
      <div
        style={{
          position: 'absolute',
          top: '-30%',
          bottom: '-30%',
          left: `${sweepX}%`,
          width: '24%',
          transform: 'rotate(20deg)',
          background: `linear-gradient(90deg, transparent, ${pal.accent}18, rgba(255,255,255,0.06), transparent)`,
          filter: 'blur(22px)',
          pointerEvents: 'none',
        }}
      />
      {/* 顶部环境光晕 */}
      <div
        style={{
          position: 'absolute',
          top: '-12%',
          left: '10%',
          right: '10%',
          height: '38%',
          background: `radial-gradient(ellipse at center, ${pal.accentGlow}, transparent 70%)`,
          filter: 'blur(48px)',
          opacity: 0.68,
        }}
      />

      {/* 安全区主内容容器 */}
      <div
        style={{
          position: 'absolute',
          top: padTop,
          bottom: padBottom,
          left: padLeft,
          right: padRight,
          display: 'flex',
          flexDirection: 'column',
          gap: isVertical ? 26 : 22,
          transform: `scale(${slowZoom})`,
          transformOrigin: '50% 48%',
        }}
      >
        {/* 精致章节微标头（无重复废话标题） */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            opacity: enterSp,
          }}
        >
          <div
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              backgroundColor: pal.secondary,
              boxShadow: `0 0 12px ${pal.secondary}`,
            }}
          />
          <div
            style={{
              fontSize: isVertical ? 24 : 20,
              fontWeight: 800,
              letterSpacing: 3,
              color: pal.accent,
            }}
          >
            {spec.kicker}
          </div>
          <div
            style={{
              flex: 1,
              height: 1.5,
              background: `linear-gradient(90deg, ${pal.accent}77, transparent)`,
            }}
          />
        </div>

        {renderBody()}
      </div>
    </AbsoluteFill>
  );
};
