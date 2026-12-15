import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PillarId, SceneItem } from '../../shared/types';
import { getActiveSubtitle } from '../utils/timing';

interface SubtitleOverlayProps {
  scene: SceneItem;
  pillar: PillarId;
  isVertical: boolean;
}

/**
 * 院线级无黑框电影字幕（居中对称 + 安全区防遮挡 + 防折行）
 * - 9:16 抖音竖屏：对称边距 left/right=92px、bottom=400px，视觉居中且完全避开右侧点赞栏与底部文案栏
 * - 16:9 B站横屏：精准置入 2.39:1 下方宽银幕黑边黄金视觉中心
 */
export const SubtitleOverlay: React.FC<SubtitleOverlayProps> = ({
  scene,
  pillar,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const text = getActiveSubtitle(scene, frame, fps);
  const opacity = interpolate(frame, [0, Math.round(fps * 0.2)], [0, 1], { extrapolateRight: 'clamp' });

  const isHistory = pillar === 'huaxia-history';
  const fontFamily = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", "FangSong", serif'
    : '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif';

  const color = isHistory ? '#fef3c7' : '#f8fafc';

  return (
    <div
      style={{
        position: 'absolute',
        bottom: isVertical ? 400 : 28,
        left: isVertical ? 92 : 140,
        right: isVertical ? 92 : 140,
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
          fontSize: isVertical ? 42 : 35,
          fontWeight: isHistory ? 700 : 800,
          lineHeight: 1.36,
          textAlign: 'center',
          letterSpacing: isHistory ? 3 : 1.5,
          fontFamily,
          textShadow:
            '0 2px 6px rgba(0,0,0,0.98), 0 4px 18px rgba(0,0,0,0.95), 0 0 28px rgba(0,0,0,0.88)',
          padding: isVertical ? '0 8px' : '0 24px',
        }}
      >
        {text}
      </div>
    </div>
  );
};
