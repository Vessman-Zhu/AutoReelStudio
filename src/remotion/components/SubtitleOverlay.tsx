import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PillarId, SceneItem } from '../../shared/types';
import {
  estimateSpokenWeight,
  formatSubtitleIntoBalancedLines,
  measureVisualWidth,
} from '../../shared/speechSubtitle';
import { getActiveSubtitleCue } from '../utils/timing';

interface SubtitleOverlayProps {
  scene: SceneItem;
  pillar: PillarId;
  isVertical: boolean;
  /** 镜头开头骤停留白帧数：字幕严格等人声真正进入后再亮起 */
  silenceFrames?: number;
  /** 镜头非重叠有效帧数 */
  speechDurationFrames?: number;
  /** 画面明暗色温：paper-light 自动反色为墨黑字+朱红高亮 */
  visualTone?: 'dark' | 'paper-light' | 'crimson-alert';
}

/**
 * 渲染单行文本中的至多 1 个大V级放大高亮词（1.16x 放大 + 亮金/朱红）
 */
function renderWithSubtleHighlight(
  text: string,
  highlight: string | undefined,
  isLight: boolean
): React.ReactNode {
  if (!highlight) return text;
  const idx = text.indexOf(highlight);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span
        style={{
          color: isLight ? '#c81e1e' : '#fde047',
          fontWeight: 900,
          fontSize: '1.14em',
        }}
      >
        {highlight}
      </span>
      {text.slice(idx + highlight.length)}
    </>
  );
}

/**
 * v7.0 大V爆款无框弹跳短字幕：
 * - 彻底取消厚重黑色胶囊底衬，改为干净通透的「厚描边+柔投影」无框大字
 * - 浅米白 Vox 纸感镜头自动反色为墨黑字 + 朱红高亮
 */
export const SubtitleOverlay: React.FC<SubtitleOverlayProps> = ({
  scene,
  pillar,
  isVertical,
  silenceFrames = 0,
  speechDurationFrames,
  visualTone = 'dark',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // 骤停留白期间静默留白，不提前亮字幕
  if (frame < silenceFrames) return null;
  const spokenFrame = frame - silenceFrames;
  const totalSpokenFrames = Math.max(
    1,
    speechDurationFrames ?? Math.round(Math.max(2.4, scene.durationInSeconds || 3.8) * fps)
  );

  const isHistory = pillar === 'huaxia-history';
  const fontFamily = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", "FangSong", serif'
    : '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif';

  // 1. 优先消费 v5.0 精编短字幕规格（<=12字 + 单暗金高亮词）
  let displayText = '';
  let highlightTerm: string | undefined;
  let cueLocalFrame = spokenFrame;

  if (scene.subtitleSpecs && scene.subtitleSpecs.length > 0) {
    const specs = scene.subtitleSpecs;
    // v6.0 基于真实口播音节权重分配时长（准确估算 11kg / 3.0 / 千小时级 读音长度，根治音画漂移！）
    const weights = specs.map((s) => Math.max(2.5, estimateSpokenWeight(s.text)));
    const totalW = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    let pickedIdx = specs.length - 1;
    let cueStartF = 0;
    for (let i = 0; i < specs.length; i++) {
      const startF = Math.round((acc / totalW) * totalSpokenFrames);
      acc += weights[i];
      const endF = Math.round((acc / totalW) * totalSpokenFrames);
      if (spokenFrame < endF || i === specs.length - 1) {
        pickedIdx = i;
        cueStartF = startF;
        break;
      }
    }
    displayText = specs[pickedIdx].text.replace(/[。，,；;]+$/g, '').trim();
    highlightTerm = specs[pickedIdx].highlight;
    cueLocalFrame = Math.max(0, spokenFrame - cueStartF);
  } else {
    const cue = getActiveSubtitleCue(scene, spokenFrame, fps);
    displayText = cue.text.replace(/[。]+$/g, '').trim();
    const cueStartFrame = Math.round((cue.cueStartMs / 1000) * fps);
    cueLocalFrame = Math.max(0, spokenFrame - cueStartFrame);
  }

  if (!displayText) return null;

  // 至多 0.1s（3帧）柔和淡入，硬切退出零拖尾重影
  const fadeInFrames = Math.max(2, Math.round(fps * 0.1));
  const opacity = interpolate(cueLocalFrame, [0, fadeInFrames], [0.15, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const visualWidth = measureVisualWidth(displayText);
  const maxLineUnits = isVertical ? 13.5 : 28;
  const lines = formatSubtitleIntoBalancedLines(displayText, maxLineUnits);
  const maxRenderedLineWidth = Math.max(
    ...lines.map((line) => line.reduce((sum, tok) => sum + measureVisualWidth(tok.text), 0)),
    1
  );

  const isLight = visualTone === 'paper-light';
  const popScale = interpolate(cueLocalFrame, [0, fadeInFrames], [0.92, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const fontSize = isVertical
    ? maxRenderedLineWidth > 13.5 || visualWidth > 20
      ? 46
      : 54
    : maxRenderedLineWidth > 26
    ? 34
    : 40;

  return (
    <div
      style={{
        position: 'absolute',
        // 抖音 9:16 黄金中下安全区：无框居中大字，通透抓人！
        bottom: isVertical ? 348 : 34,
        left: isVertical ? 48 : 120,
        right: isVertical ? 116 : 120,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 40,
        opacity,
        transform: `scale(${popScale})`,
      }}
    >
      <div
        style={{
          color: isLight ? '#111827' : '#ffffff',
          fontSize,
          fontWeight: 900,
          lineHeight: 1.28,
          textAlign: 'center',
          letterSpacing: isHistory ? 2 : 1.5,
          fontFamily,
          WebkitTextStroke: isLight ? '0px transparent' : '2.5px rgba(4, 7, 14, 0.85)',
          paintOrder: 'stroke fill',
          textShadow: isLight
            ? '0 2px 0 rgba(255,255,255,0.85)'
            : '0 4px 16px rgba(0,0,0,0.95), 0 0 28px rgba(0,0,0,0.65)',
          maxWidth: '100%',
        }}
      >
        {lines.map((lineTokens, lineIdx) => {
          const lineStr = lineTokens.map((t) => t.text).join('');
          return (
            <div
              key={lineIdx}
              style={{
                display: 'block',
                wordBreak: 'keep-all',
                overflowWrap: 'normal',
              }}
            >
              {highlightTerm && lineStr.includes(highlightTerm)
                ? renderWithSubtleHighlight(lineStr, highlightTerm, isLight)
                : lineTokens.map((tok, tokIdx) =>
                    tok.atomic ? (
                      <span key={tokIdx} style={{ whiteSpace: 'nowrap', display: 'inline-block' }}>
                        {tok.text}
                      </span>
                    ) : (
                      <React.Fragment key={tokIdx}>{tok.text}</React.Fragment>
                    )
                  )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
