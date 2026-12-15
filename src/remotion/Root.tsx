import React from 'react';
import { Composition, Still } from 'remotion';
import type { VideoStoryboard } from '../shared/types';
import { CinemaMasterTemplate } from './templates/CinemaMasterTemplate';
import { CoverTemplate } from './components/CoverTemplate';
import { FPS, computeTimeline } from './utils/timing';

export type CompositionProps = {
  storyboard: VideoStoryboard;
};

export const VideoRouter: React.FC<CompositionProps> = ({ storyboard }) => {
  return <CinemaMasterTemplate storyboard={storyboard} />;
};

const DEFAULT_STORYBOARD: VideoStoryboard = {
  id: 'cinema-preview-v3',
  templateId: 'china-tech',
  visualStyle: 'cinema-documentary',
  title: '从天宫空间站到嫦娥月背采样：中国航天的星辰征途',
  englishTitle: 'CHINA INNOVATION FRONTIER · IMAX SPECIAL',
  hookText: '当世界还在质疑时，中国工程师已经悄悄改写了人类科技版图。',
  summary: '8 镜头快节奏动态实拍呈现中国当代科技突破。',
  tags: ['中国科技', '大国重器', '中国智造', '正能量'],
  coverTitle: '中国航天 · 星辰征途',
  coverSubtitle: '从追赶到领跑 · 大国重器院线纪实',
  coverBadge: '大国重器',
  voiceId: 'zh-CN-YunyangNeural',
  bgmMood: 'china-tech',
  scenes: [
    {
      id: 'shot-1',
      chapterTitle: '第一幕 · 破壁升空',
      narration: '曾经有人断言，中国永远造不出顶级尖端科技重器。',
      subtitleText: '曾经有人断言，中国永远造不出顶级尖端重器',
      dataHighlight: { value: '100% 自主', label: '核心科技全链路突破' },
      videoKeywords: ['rocket launch', 'space'],
      imagePrompt: 'heavy rocket launch at night',
      cameraMotion: 'crane-up',
      durationInSeconds: 4,
    },
  ],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="AutoReelVertical"
        component={VideoRouter}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={240}
        defaultProps={{ storyboard: DEFAULT_STORYBOARD }}
        calculateMetadata={({ props }) => {
          const { totalFrames, fps } = computeTimeline((props as CompositionProps).storyboard);
          return { durationInFrames: totalFrames, fps };
        }}
      />
      <Composition
        id="AutoReelHorizontal"
        component={VideoRouter}
        width={1920}
        height={1080}
        fps={FPS}
        durationInFrames={240}
        defaultProps={{ storyboard: DEFAULT_STORYBOARD }}
        calculateMetadata={({ props }) => {
          const { totalFrames, fps } = computeTimeline((props as CompositionProps).storyboard);
          return { durationInFrames: totalFrames, fps };
        }}
      />
      <Still
        id="CoverVertical"
        component={CoverTemplate}
        width={1080}
        height={1920}
        defaultProps={{ storyboard: DEFAULT_STORYBOARD }}
      />
      <Still
        id="CoverHorizontal"
        component={CoverTemplate}
        width={1920}
        height={1080}
        defaultProps={{ storyboard: DEFAULT_STORYBOARD }}
      />
    </>
  );
};
