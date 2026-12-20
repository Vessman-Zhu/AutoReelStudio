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
  // 优先选用新闻原文实拍高清图做封面，其次首镜高清实拍视频
  const heroArticleImg = storyboard.scenes.find((s) => s.isArticlePhoto && s.imageUrl)?.imageUrl;
  const heroImage = heroArticleImg || storyboard.scenes.find((s) => s.imageUrl)?.imageUrl;
  const heroVideo = storyboard.scenes.find((s) => s.videoUrl)?.videoUrl;
  const coverTitleText = (storyboard.coverTitle || storyboard.title || '').replace(/…+|\.{2,}$/g, '').trim();
  const titleFontSize = isVertical
    ? coverTitleText.length > 10
      ? 72
      : 92
    : coverTitleText.length > 14
    ? 74
    : 88;
  // 防孤立版本号换行（避免「北京人形发布天轶」+「3.0」）
  const titleFormatted =
    isVertical && coverTitleText.length >= 9 && !coverTitleText.includes('\n')
      ? coverTitleText.replace(/([发布推出亮相宣布上线开源量产交付]{2})/, '$1\n')
      : coverTitleText;

  const fontFamily = isHistory
    ? '"STSong", "SimSun", "Noto Serif SC", serif'
    : '"Microsoft YaHei UI", "PingFang SC", sans-serif';

  return (
    <AbsoluteFill style={{ backgroundColor: '#060c18', fontFamily, overflow: 'hidden' }}>
      {heroImage ? (
        isVertical && heroArticleImg ? (
          <>
            <Img
              src={heroImage}
              style={{
                position: 'absolute',
                inset: -40,
                width: 'calc(100% + 80px)',
                height: 'calc(100% + 80px)',
                objectFit: 'cover',
                filter: 'blur(32px) brightness(0.45) saturate(1.18)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 250,
                left: 52,
                right: 52,
                height: 820,
                borderRadius: 28,
                overflow: 'hidden',
                border: `2px solid ${accent}88`,
                boxShadow: '0 28px 80px rgba(0,0,0,0.72)',
              }}
            >
              <Img
                src={heroImage}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  filter: 'contrast(1.08) saturate(1.06)',
                }}
              />
            </div>
          </>
        ) : (
          <Img
            src={heroImage}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'contrast(1.08) brightness(0.92)',
            }}
          />
        )
      ) : heroVideo ? (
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
            filter: 'contrast(1.12) brightness(0.9)',
          }}
        />
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at 30% 25%, #0f2c4c 0%, #071224 55%, #040914 100%)',
            overflow: 'hidden',
          }}
        >
          {/* 无原图/实拍时，生成院线科技感网格与核心指标视觉中心，绝不留空黑背景！ */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage:
                'linear-gradient(rgba(56,189,248,0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.09) 1px, transparent 1px)',
              backgroundSize: '72px 72px',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: isVertical ? 280 : 110,
              left: isVertical ? 68 : 'auto',
              right: isVertical ? 68 : 84,
              width: isVertical ? 'auto' : 620,
              display: 'flex',
              flexDirection: 'column',
              gap: 24,
            }}
          >
            {(storyboard.coverSubtitle || '').split(/\s*·\s*/).filter(Boolean).slice(0, 3).map((seg, i) => (
              <div
                key={i}
                style={{
                  padding: isVertical ? '30px 36px' : '24px 32px',
                  borderRadius: 22,
                  background: i === 0 ? 'rgba(14, 42, 74, 0.88)' : 'rgba(9, 22, 42, 0.78)',
                  border: `1.8px solid ${i === 0 ? '#f5b942' : accent}88`,
                  boxShadow: i === 0 ? '0 18px 48px rgba(0,0,0,0.48), 0 0 36px rgba(56,189,248,0.18)' : '0 12px 32px rgba(0,0,0,0.35)',
                  color: i === 0 ? '#fde68a' : '#f1f5f9',
                  fontSize: isVertical ? 54 : 44,
                  fontWeight: 900,
                  letterSpacing: 1.5,
                }}
              >
                {seg}
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.0) 35%, rgba(4,8,18,0.68) 72%, rgba(4,6,14,0.96) 100%)',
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
            borderRadius: 10,
            backgroundColor: '#dc2626',
            color: '#ffffff',
            fontSize: isVertical ? 32 : 28,
            fontWeight: 900,
            letterSpacing: 3,
            boxShadow: '0 10px 30px rgba(220,38,38,0.55)',
          }}
        >
          {storyboard.coverBadge}
        </div>
        <div
          style={{
            padding: '8px 20px',
            borderRadius: 10,
            backgroundColor: '#facc15',
            color: '#0b0f19',
            fontSize: isVertical ? 28 : 24,
            fontWeight: 900,
            letterSpacing: 2,
          }}
        >
          {storyboard.coverKicker || (isHistory ? '深度纪实' : '一分钟拆解')}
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
            fontSize: titleFontSize,
            fontWeight: 900,
            color: '#ffffff',
            lineHeight: 1.2,
            letterSpacing: isHistory ? 5 : 2,
            whiteSpace: 'pre-line',
            textShadow: '0 10px 44px rgba(0,0,0,0.95), 0 0 26px rgba(0,0,0,0.8)',
          }}
        >
          {titleFormatted.includes('\n') ? (
            <>
              <div>{titleFormatted.split('\n')[0]}</div>
              <div style={{ color: '#fde047' }}>{titleFormatted.split('\n').slice(1).join('')}</div>
            </>
          ) : (
            titleFormatted
          )}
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
