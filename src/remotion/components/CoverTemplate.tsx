import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo, useVideoConfig } from 'remotion';
import type { PillarId, VideoStoryboard } from '../../shared/types';

const ACCENTS: Record<PillarId, string> = {
  'huaxia-history': '#f59e0b',
  'china-tech': '#38bdf8',
  'west-insight': '#ef4444',
};

/**
 * 院线电影海报封面生成器（支持直接从首镜高清实拍 MP4 抽帧渲染电影级海报！）
 */
export const CoverTemplate: React.FC<{ storyboard: VideoStoryboard }> = ({ storyboard }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const pillar = storyboard.templateId;
  const accent = ACCENTS[pillar];
  const isHistory = pillar === 'huaxia-history';
  const heroVideo = storyboard.scenes.find((s) => s.videoUrl)?.videoUrl;
  const heroImage = storyboard.scenes.find((s) => s.imageUrl)?.imageUrl;

  const fontFamily = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  return (
    <AbsoluteFill style={{ backgroundColor: '#050508', fontFamily, overflow: 'hidden' }}>
      {heroVideo ? (
        <OffthreadVideo
          muted
          src={heroVideo}
          startFrom={24}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'contrast(1.18) brightness(0.76)',
          }}
        />
      ) : heroImage ? (
        <Img
          src={heroImage}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'contrast(1.18) brightness(0.76)',
          }}
        />
      ) : null}

      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.16) 38%, rgba(0,0,0,0.72) 72%, rgba(4,4,8,0.96) 100%)',
        }}
      />

      <div
        style={{
          position: 'absolute',
          top: isVertical ? 88 : 56,
          left: isVertical ? 68 : 76,
          display: 'flex',
          alignItems: 'center',
          gap: 16,
        }}
      >
        <div
          style={{
            padding: '10px 26px',
            backgroundColor: accent,
            color: '#ffffff',
            fontSize: isVertical ? 32 : 28,
            fontWeight: 900,
            letterSpacing: 4,
            boxShadow: `0 10px 30px ${accent}66`,
          }}
        >
          {storyboard.coverBadge}
        </div>
        <div
          style={{
            color: 'rgba(255,255,255,0.85)',
            fontSize: isVertical ? 24 : 22,
            letterSpacing: 4,
            fontFamily: 'Consolas, sans-serif',
          }}
        >
          IMAX DOCUMENTARY
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          bottom: isVertical ? 140 : 88,
          left: isVertical ? 68 : 84,
          right: isVertical ? 68 : 84,
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        <div
          style={{
            color: '#fde68a',
            fontSize: isVertical ? 26 : 22,
            letterSpacing: 5,
            fontFamily: 'Consolas, sans-serif',
          }}
        >
          {storyboard.englishTitle}
        </div>

        <div
          style={{
            fontSize: isVertical ? 96 : 94,
            fontWeight: 900,
            color: '#ffffff',
            lineHeight: 1.18,
            letterSpacing: isHistory ? 6 : 2,
            textShadow: '0 10px 44px rgba(0,0,0,0.95), 0 0 26px rgba(0,0,0,0.8)',
          }}
        >
          {storyboard.coverTitle || storyboard.title}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <div style={{ width: 64, height: 4, backgroundColor: accent }} />
          <div
            style={{
              color: '#f1f5f9',
              fontSize: isVertical ? 38 : 34,
              fontWeight: 700,
              textShadow: '0 4px 18px rgba(0,0,0,0.95)',
            }}
          >
            {storyboard.coverSubtitle}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
