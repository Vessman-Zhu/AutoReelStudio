import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import type { PillarId, SceneItem } from '../../shared/types';
import { getActiveSubtitle } from '../utils/timing';

interface SubtitleOverlayProps {
  scene: SceneItem;
  pillar: PillarId;
  isVertical: boolean;
}

/**
 * 院线级无黑框电影字幕：
 * - 华夏历史采用宋体/衬线体 + 暖金微光，致敬《河西走廊》/《国家宝藏》
 * - 当代科技与国际观察采用干净锐利无衬线电影字幕，零臃肿黑框
 * - 抖音 9:16 严格避开底部 370px 文案栏与右侧 130px 按钮区
 * - B站 16:9 精准落于 2.39:1 下方黑边黄金视觉中心
 */
export const SubtitleOverlay: React.FC<SubtitleOverlayProps> = ({
  scene,
  pillar,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const text = getActiveSubtitle(scene, frame);
  const opacity = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' });

  const isHistory = pillar === 'huaxia-history';
  const fontFamily = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", "FangSong", serif'
    : '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif';

  const color = isHistory ? '#fef3c7' : '#f8fafc';

  return (
    <div
      style={{
        position: 'absolute',
        // B站横屏精准置入底部宽银幕黑边内；抖音竖屏位于黄金安全区
        bottom: isVertical ? 385 : 28,
        left: isVertical ? 54 : 140,
        right: isVertical ? 140 : 140,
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
          fontSize: isVertical ? 44 : 36,
          fontWeight: isHistory ? 700 : 800,
          lineHeight: 1.38,
          textAlign: 'center',
          letterSpacing: isHistory ? 3 : 1.5,
          fontFamily,
          textShadow:
            '0 2px 6px rgba(0,0,0,0.98), 0 4px 18px rgba(0,0,0,0.95), 0 0 28px rgba(0,0,0,0.85)',
          padding: isVertical ? '0 10px' : '0 24px',
        }}
      >
        {text}
      </div>
    </div>
  );
};
