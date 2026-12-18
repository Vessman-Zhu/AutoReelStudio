import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PillarId, SceneItem } from '../../shared/types';
import {
  formatSubtitleIntoBalancedLines,
  measureVisualWidth,
} from '../../shared/speechSubtitle';
import { getActiveSubtitleCue } from '../utils/timing';

interface SubtitleOverlayProps {
  scene: SceneItem;
  pillar: PillarId;
  isVertical: boolean;
}

/**
 * 院线级无黑框电影字幕（整句同帧完整显示 + 语义均衡分行 + 防拆词/防拆数字）
 * - 一句话在同一帧内完整出现，绝不出现 54.9% 先显示 54 后显示 9% 的断裂现象
 * - 9:16 抖音竖屏：对称边距 left/right=84px、bottom=396px，视觉居中且完全避开右侧点赞栏与底部文案栏
 * - 16:9 B站横屏：精准置入 2.39:1 下方宽银幕黑边黄金视觉中心
 */
export const SubtitleOverlay: React.FC<SubtitleOverlayProps> = ({
  scene,
  pillar,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cue = getActiveSubtitleCue(scene, frame, fps);
  const text = cue.text;
  if (!text) return null;

  const cueStartFrame = Math.round((cue.cueStartMs / 1000) * fps);
  const framesSinceCue = Math.max(0, frame - cueStartFrame);
  const opacity = interpolate(framesSinceCue, [0, Math.max(2, Math.round(fps * 0.1))], [0.25, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const isHistory = pillar === 'huaxia-history';
  const fontFamily = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", "FangSong", serif'
    : '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif';

  const color = isHistory ? '#fef3c7' : '#f8fafc';

  const visualWidth = measureVisualWidth(text);
  const maxLineUnits = isVertical ? 17 : 30;
  const lines = formatSubtitleIntoBalancedLines(text, maxLineUnits);
  const maxRenderedLineWidth = Math.max(
    ...lines.map((line) => line.reduce((sum, tok) => sum + measureVisualWidth(tok.text), 0)),
    1
  );

  // 根据整句长度与最长单行宽度自适应字号，确保整句在 1~2 行内舒展完整显示
  const fontSize = isVertical
    ? maxRenderedLineWidth > 17.5 || visualWidth > 30
      ? 34
      : maxRenderedLineWidth > 14.5 || visualWidth > 22
      ? 38
      : 42
    : maxRenderedLineWidth > 28
    ? 31
    : 35;

  return (
    <div
      style={{
        position: 'absolute',
        bottom: isVertical ? 396 : 26,
        left: isVertical ? 84 : 132,
        right: isVertical ? 84 : 132,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 40,
        opacity,
      }}
    >
      <div
        style={{
          color,
          fontSize,
          fontWeight: isHistory ? 700 : 800,
          lineHeight: 1.38,
          textAlign: 'center',
          letterSpacing: isHistory ? 2.5 : 1.2,
          fontFamily,
          textShadow:
            '0 2px 6px rgba(0,0,0,0.98), 0 4px 18px rgba(0,0,0,0.95), 0 0 28px rgba(0,0,0,0.88)',
          padding: isVertical ? '0 8px' : '0 24px',
          maxWidth: '100%',
        }}
      >
        {lines.map((lineTokens, lineIdx) => (
          <div
            key={lineIdx}
            style={{
              display: 'block',
              wordBreak: 'keep-all',
              overflowWrap: 'normal',
            }}
          >
            {lineTokens.map((tok, tokIdx) =>
              tok.atomic ? (
                <span key={tokIdx} style={{ whiteSpace: 'nowrap', display: 'inline-block' }}>
                  {tok.text}
                </span>
              ) : (
                <React.Fragment key={tokIdx}>{tok.text}</React.Fragment>
              )
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
