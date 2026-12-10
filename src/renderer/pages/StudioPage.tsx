import React, { useMemo, useState } from 'react';
import { Player } from '@remotion/player';
import {
  Clapperboard,
  Flame,
  Loader2,
  Monitor,
  Palette,
  RefreshCw,
  Smartphone,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  PILLAR_REGISTRY,
  VOICE_OPTIONS,
  type AspectRatio,
  type PillarId,
  type TopicCandidate,
  type VideoProject,
  type VideoStoryboard,
  type VisualStyle,
} from '../../shared/types';
import { VideoRouter } from '../../remotion/Root';
import { FPS, computeTimeline } from '../../remotion/utils/timing';

interface StudioPageProps {
  topics: TopicCandidate[];
  onRefreshTopics: () => Promise<void>;
  onProjectUpdated: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const StudioPage: React.FC<StudioPageProps> = ({
  topics,
  onRefreshTopics,
  onProjectUpdated,
  onNotify,
}) => {
  const [pillarFilter, setPillarFilter] = useState<'all' | PillarId>('all');
  const [topicInput, setTopicInput] = useState('');
  const [summaryInput, setSummaryInput] = useState('');
  const [pillarId, setPillarId] = useState<PillarId>('huaxia-history');
  const [visualStyle, setVisualStyle] = useState<VisualStyle>('cinema-documentary');
  const [voiceId, setVoiceId] = useState('zh-CN-YunjianNeural');
  const [previewRatio, setPreviewRatio] = useState<AspectRatio>('16:9');
  const [refreshing, setRefreshing] = useState(false);
  const [generatingScript, setGeneratingScript] = useState(false);
  const [rendering, setRendering] = useState(false);

  const [draftProject, setDraftProject] = useState<VideoProject | null>(null);
  const [storyboard, setStoryboard] = useState<VideoStoryboard | null>(null);

  const filteredTopics = useMemo(() => {
    if (pillarFilter === 'all') return topics;
    return topics.filter((t) => t.category === pillarFilter);
  }, [topics, pillarFilter]);

  const timeline = useMemo(() => {
    if (!storyboard) return null;
    return computeTimeline(storyboard);
  }, [storyboard]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshTopics();
      onNotify('已刷新三大正能量赛道热点与爆款题库');
    } finally {
      setRefreshing(false);
    }
  };

  const handlePickTopic = (t: TopicCandidate) => {
    setTopicInput(t.title);
    setSummaryInput(t.summary);
    setPillarId(t.category);
    setVisualStyle(t.recommendedStyle);
    const meta = PILLAR_REGISTRY.find((p) => p.id === t.category);
    if (meta) setVoiceId(meta.defaultVoice);
  };

  const handleSelectPillar = (id: PillarId) => {
    setPillarId(id);
    const meta = PILLAR_REGISTRY.find((p) => p.id === id);
    if (meta) {
      setVoiceId(meta.defaultVoice);
      setVisualStyle(meta.defaultStyle);
    }
  };

  const handleGenerateScript = async () => {
    if (!topicInput.trim()) {
      onNotify('请先输入选题或从左侧三大赛道选题库选择一条');
      return;
    }
    setGeneratingScript(true);
    try {
      const proj = await window.autoReel.createDraftProject({
        topic: topicInput.trim(),
        summary: summaryInput.trim(),
        templateId: pillarId,
        visualStyle,
        voiceId,
      });
      setDraftProject(proj);
      setStoryboard(proj.storyboard);
      await onProjectUpdated();
      onNotify(proj.statusMessage);
    } catch (err) {
      onNotify(`脚本生成失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setGeneratingScript(false);
    }
  };

  const handleRenderVideo = async () => {
    if (!draftProject || !storyboard) return;
    setRendering(true);
    try {
      onNotify('已启动院线级全自动生产（FLUX.1原画 + 神经网络播音 + 交响原声 + 双比例成片 + 4格漫画）...');
      await window.autoReel.renderProject(draftProject.id, storyboard);
      await onProjectUpdated();
      onNotify('院线级成片、电影海报与 4 格 AI 漫画长图已全部渲染完成！');
    } catch (err) {
      onNotify(`渲染失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRendering(false);
    }
  };

  const updateScene = (idx: number, patch: Partial<VideoStoryboard['scenes'][number]>) => {
    if (!storyboard) return;
    const next = [...storyboard.scenes];
    next[idx] = { ...next[idx], ...patch };
    setStoryboard({ ...storyboard, scenes: next });
  };

  return (
    <div className="grid grid-cols-12 gap-5 h-full">
      {/* 左列：三大赛道选题库 */}
      <div className="col-span-3 rounded-2xl bg-[#13131a] border border-zinc-800/80 p-4 flex flex-col max-h-[calc(100vh-4rem)]">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2 font-semibold text-sm text-white">
            <Flame size={16} className="text-amber-400" />
            三大赛道选题库
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition"
            title="抓取最新热点"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* 赛道快速筛选 */}
        <div className="flex flex-wrap gap-1 mb-3">
          {[
            { id: 'all' as const, label: '全部' },
            { id: 'west-insight' as const, label: '欧美日韩' },
            { id: 'huaxia-history' as const, label: '华夏历史' },
            { id: 'china-tech' as const, label: '中国科技' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setPillarFilter(f.id)}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium transition ${
                pillarFilter === f.id
                  ? 'bg-amber-500 text-black font-bold'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto space-y-2.5 pr-1 flex-1">
          {filteredTopics.map((t) => {
            const pMeta = PILLAR_REGISTRY.find((p) => p.id === t.category);
            return (
              <button
                key={t.id}
                onClick={() => handlePickTopic(t)}
                className="w-full text-left p-3 rounded-xl bg-zinc-900/75 hover:bg-zinc-800/85 border border-zinc-800/80 transition space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                    style={{
                      backgroundColor: `${pMeta?.accent ?? '#f59e0b'}22`,
                      color: pMeta?.accent ?? '#f59e0b',
                    }}
                  >
                    {pMeta?.shortName ?? t.category}
                  </span>
                  <span className="text-[11px] text-emerald-400 font-semibold">热度 {t.score}</span>
                </div>
                <div className="text-xs font-medium text-zinc-100 line-clamp-2 leading-relaxed">
                  {t.title}
                </div>
                <div className="text-[11px] text-zinc-500 flex items-center justify-between">
                  <span>{t.source}</span>
                  <span>{t.recommendedStyle === 'satire-comic' ? '推荐漫画风' : '推荐电影风'}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 中列：导演控制台 & 分镜编辑 */}
      <div className="col-span-5 rounded-2xl bg-[#13131a] border border-zinc-800/80 p-5 flex flex-col max-h-[calc(100vh-4rem)] overflow-y-auto space-y-4">
        <h2 className="text-base font-semibold text-white">1. 赛道、院线画风与配音导演台</h2>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">选题主题</label>
            <input
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="点击左侧三大赛道选题，或输入自定义正能量选题..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700/80 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {PILLAR_REGISTRY.map((p) => {
              const active = pillarId === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => handleSelectPillar(p.id)}
                  className={`p-2.5 rounded-xl text-left border transition ${
                    active
                      ? 'bg-amber-500/15 border-amber-500/70'
                      : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-bold text-white">{p.shortName}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5 line-clamp-2">{p.badgeText}</div>
                </button>
              );
            })}
          </div>

          {/* 视觉风格切换：院线电影纪录片 vs AI 辛辣讽刺漫画 */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() => setVisualStyle('cinema-documentary')}
              className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                visualStyle === 'cinema-documentary'
                  ? 'bg-sky-500/15 border-sky-500/70 text-white'
                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400'
              }`}
            >
              <Clapperboard size={16} className="text-sky-400 shrink-0" />
              <div>
                <div className="text-xs font-semibold">IMAX 70mm 院线纪录片</div>
                <div className="text-[10px] text-zinc-400">2.39:1 宽银幕 · 电影质感</div>
              </div>
            </button>
            <button
              onClick={() => setVisualStyle('satire-comic')}
              className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                visualStyle === 'satire-comic'
                  ? 'bg-rose-500/15 border-rose-500/70 text-white'
                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400'
              }`}
            >
              <Palette size={16} className="text-rose-400 shrink-0" />
              <div>
                <div className="text-xs font-semibold">AI 正能量/讽刺漫画</div>
                <div className="text-[10px] text-zinc-400">手绘墨线视觉隐喻 · 同步出4格漫</div>
              </div>
            </button>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">免费微软神经网络纪录片音色</label>
            <select
              value={voiceId}
              onChange={(e) => setVoiceId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700/80 text-sm text-zinc-100"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.style}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleGenerateScript}
            disabled={generatingScript}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black text-sm font-bold flex items-center justify-center gap-2 transition"
          >
            {generatingScript ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
            {generatingScript ? '正在撰写 4 幕院线级分镜脚本...' : '生成 4 幕电影/漫画脚本 & 实时预览'}
          </button>
        </div>

        {/* 8 镜头快切分镜编辑区 */}
        {storyboard && (
          <div className="pt-3 border-t border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                2. {storyboard.scenes.length} 镜头快切脚本与动态素材关键词
              </h3>
              <span className="text-xs text-amber-400">
                24fps 真动态视频 · 预估 {timeline?.totalDurationSeconds ?? 0}s
              </span>
            </div>

            <div className="space-y-2.5">
              {storyboard.scenes.map((scene, idx) => (
                <div
                  key={scene.id}
                  className="p-3 rounded-xl bg-zinc-900/85 border border-zinc-800 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-amber-300">
                      镜头 0{idx + 1} {scene.chapterTitle ? `· ${scene.chapterTitle}` : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          const picked = await window.autoReel.pickLocalImage();
                          if (picked) {
                            updateScene(idx, {
                              imagePath: picked,
                              imageUrl: window.autoReel.toMediaUrl(picked),
                            });
                            onNotify(`镜头 0${idx + 1} 已导入自定义本地画面`);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px]"
                      >
                        {scene.imagePath ? '更换画面' : '导入本地画面'}
                      </button>
                      <span className="text-zinc-500 font-mono">{scene.durationInSeconds}s</span>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={scene.narration}
                    onChange={(e) => updateScene(idx, { narration: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
                    placeholder="单句精炼口播（14~26字）"
                  />
                  <input
                    value={(scene.videoKeywords ?? []).join(', ')}
                    onChange={(e) =>
                      updateScene(idx, {
                        videoKeywords: e.target.value
                          .split(/[,，]/)
                          .map((k) => k.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800/80 text-[11px] text-cyan-300 focus:outline-none"
                    placeholder="动态实拍视频英文检索词（逗号分隔，如 rocket launch, space）"
                  />
                </div>
              ))}
            </div>

            <button
              onClick={handleRenderVideo}
              disabled={rendering}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 via-rose-500 to-indigo-600 hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20"
            >
              {rendering ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              {rendering
                ? '正在拉取动态实拍视频、合成配音并渲染双端大片...'
                : '一键出片（8镜头真动态视频 + 神经网络配音 + 电影原声与音效）'}
            </button>
          </div>
        )}
      </div>

      {/* 右列：Remotion 24fps 院线实时预览 */}
      <div className="col-span-4 rounded-2xl bg-[#13131a] border border-zinc-800/80 p-4 flex flex-col items-center justify-between max-h-[calc(100vh-4rem)]">
        <div className="w-full flex items-center justify-between mb-3">
          <span className="text-sm font-semibold text-white">院线画布实时预览 (24fps)</span>
          <div className="flex rounded-lg bg-zinc-900 p-1 border border-zinc-800">
            <button
              onClick={() => setPreviewRatio('16:9')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1 ${
                previewRatio === '16:9' ? 'bg-amber-500 text-black font-bold' : 'text-zinc-400'
              }`}
            >
              <Monitor size={13} /> B站 2.39:1
            </button>
            <button
              onClick={() => setPreviewRatio('9:16')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1 ${
                previewRatio === '9:16' ? 'bg-amber-500 text-black font-bold' : 'text-zinc-400'
              }`}
            >
              <Smartphone size={13} /> 抖音 9:16
            </button>
          </div>
        </div>

        <div className="flex-1 w-full flex items-center justify-center overflow-hidden">
          {storyboard && timeline ? (
            <div
              className="rounded-xl overflow-hidden border border-zinc-700 shadow-2xl bg-black"
              style={
                previewRatio === '9:16'
                  ? { width: 276, height: 490 }
                  : { width: '100%', aspectRatio: '16 / 9' }
              }
            >
              <Player
                component={VideoRouter}
                inputProps={{ storyboard }}
                durationInFrames={timeline.totalFrames}
                fps={FPS}
                compositionWidth={previewRatio === '9:16' ? 1080 : 1920}
                compositionHeight={previewRatio === '9:16' ? 1920 : 1080}
                style={{ width: '100%', height: '100%' }}
                controls
              />
            </div>
          ) : (
            <div className="text-center text-zinc-500 space-y-2 px-6">
              <Clapperboard size={34} className="mx-auto text-zinc-700" />
              <div className="text-sm text-zinc-400">生成分镜脚本后，可在此预览院线宽银幕排版</div>
              <div className="text-xs text-zinc-600">
                点击「一键出片」时将自动调用 FLUX.1 为每幕绘制 70mm 电影剧照或讽刺漫画原画
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
