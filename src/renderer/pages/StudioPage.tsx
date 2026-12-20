import React, { useMemo, useRef, useState } from 'react';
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
  Square,
  Wand2,
} from 'lucide-react';
import {
  PILLAR_REGISTRY,
  VOICE_OPTIONS,
  type AspectRatio,
  type EditorialVisualKind,
  type PillarId,
  type ProductionMode,
  type TopicCandidate,
  type TwistEffectType,
  type VideoFps,
  type VideoProject,
  type VideoStoryboard,
  type VisualStyle,
} from '../../shared/types';

const TWIST_OPTIONS: Array<{ id: TwistEffectType; label: string }> = [
  { id: 'smooth-cut', label: '平滑淡入快切' },
  { id: 'glitch-rip', label: '斜切撕屏转场' },
  { id: 'split-slam', label: '双屏对撞转场' },
  { id: 'ink-bleed', label: '水墨晕染展开' },
  { id: 'golden-portal', label: '鎏金光门穿越' },
  { id: 'hologram-scan', label: '全息激光扫描' },
  { id: 'hyper-warp', label: '极速拉镜跃迁' },
  { id: 'shatter-reveal', label: '百叶切片重组' },
];

const VISUAL_KIND_OPTIONS: Array<{ id: EditorialVisualKind; label: string }> = [
  { id: 'real-footage', label: '实景史料 / AI 电影静帧' },
  { id: 'doc-nautical-map', label: '纪实暗金 · 羊皮航线/路线图' },
  { id: 'doc-scale-compare', label: '纪实暗金 · 历史/工程比例尺' },
  { id: 'doc-mechanism-blueprint', label: '纪实暗金 · 器物/工程剖面蓝图' },
  { id: 'doc-archival-still', label: '纪实暗金 · 极简档案画布' },
  { id: 'editorial-chart', label: '数据柱图' },
  { id: 'editorial-map', label: '脉络节点图' },
];

const PURE_HTML_CYCLE: EditorialVisualKind[] = [
  'doc-nautical-map',
  'doc-scale-compare',
  'doc-mechanism-blueprint',
  'doc-archival-still',
];
import { VideoRouter } from '../../remotion/Root';
import { FPS, computeTimeline } from '../../remotion/utils/timing';

interface StudioPageProps {
  topics: TopicCandidate[];
  onRefreshTopics: () => Promise<TopicCandidate[]>;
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
  const [sourceUrlInput, setSourceUrlInput] = useState<string | undefined>(undefined);
  const [pillarId, setPillarId] = useState<PillarId>('huaxia-history');
  const [visualStyle, setVisualStyle] = useState<VisualStyle>('cinema-documentary');
  const [productionMode, setProductionMode] = useState<ProductionMode>('hybrid-editorial');
  const [targetFps, setTargetFps] = useState<VideoFps>(30);
  const [voiceId, setVoiceId] = useState('zh-CN-YunjianNeural');
  const [previewRatio, setPreviewRatio] = useState<AspectRatio>('16:9');
  const [refreshing, setRefreshing] = useState(false);
  const [generatingScript, setGeneratingScript] = useState(false);
  const [rendering, setRendering] = useState(false);

  const [draftProject, setDraftProject] = useState<VideoProject | null>(null);
  const [storyboard, setStoryboard] = useState<VideoStoryboard | null>(null);
  const [regenSceneIdx, setRegenSceneIdx] = useState<number | null>(null);
  const [auditingQa, setAuditingQa] = useState(false);
  const topicListRef = useRef<HTMLDivElement | null>(null);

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
      const fresh = await onRefreshTopics();
      if (topicListRef.current) {
        topicListRef.current.scrollTop = 0;
      }
      const liveCount = fresh.filter((t) => t.isLive).length;
      const timeLabel = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      onNotify(
        `已刷新换批（${timeLabel}）：共 ${fresh.length} 条三赛道选题，含 ${liveCount} 条全网实时热点`
      );
    } catch (err) {
      onNotify(`刷新题库失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRefreshing(false);
    }
  };

  const handlePickTopic = (t: TopicCandidate) => {
    setTopicInput(t.title);
    setSummaryInput(t.summary);
    setSourceUrlInput(t.url);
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

  const handleSwitchProductionMode = (nextMode: ProductionMode) => {
    setProductionMode(nextMode);
    if (!storyboard) return;
    const isHistory = storyboard.templateId === 'huaxia-history';
    const isWest = storyboard.templateId === 'west-insight';
    const htmlPalette: EditorialVisualKind[] = isHistory
      ? ['cinema-history-scroll', 'editorial-map', 'cinema-kinetic-opener', 'cinema-history-scroll']
      : isWest
      ? ['cinema-geopolitics-radar', 'cinema-industrial-clash', 'cinema-kinetic-opener', 'editorial-chart']
      : ['cinema-kinetic-opener', 'cinema-chip-neural', 'cinema-energy-grid', 'editorial-chart', 'cinema-deep-space'];
    const total = storyboard.scenes.length;
    let htmlSlot = 0;
    const nextScenes = storyboard.scenes.map((s, idx) => {
      const isClimax = idx === total - 2;
      const isTwist = Boolean(s.twistEffect && s.twistEffect !== 'smooth-cut');
      const isHybridHtml = idx > 0 && idx < total - 1 && (isClimax || isTwist || idx % 2 === 0);
      let nextKind: EditorialVisualKind = 'real-footage';
      if (nextMode === 'pure-html-motion') {
        nextKind =
          isClimax
            ? 'cinema-climax-verdict'
            : s.editorialSpec && s.editorialSpec.kind !== 'real-footage'
            ? s.editorialSpec.kind
            : htmlPalette[idx % htmlPalette.length];
      } else if (isHybridHtml) {
        nextKind = isClimax ? 'cinema-climax-verdict' : htmlPalette[htmlSlot++ % htmlPalette.length];
      }
      return {
        ...s,
        mediaType: nextKind === 'real-footage' ? ('video' as const) : ('html' as const),
        editorialSpec: s.editorialSpec
          ? { ...s.editorialSpec, kind: nextKind }
          : {
              kind: nextKind,
              kicker: s.chapterTitle || '深度专题',
              headline: s.impactHeadline || storyboard.title,
            },
      };
    });
    setStoryboard({
      ...storyboard,
      productionMode: nextMode,
      targetFps,
      scenes: nextScenes,
    });
    onNotify(
      nextMode === 'pure-html-motion'
        ? '已一键切换为「100% 纯 HTML 超清视觉大片」（右侧实时预览已同步）'
        : '已一键切换为「实拍 × 全屏 HTML 奇观混剪」（右侧实时预览已同步）'
    );
  };

  const handleSwitchFps = (nextFps: VideoFps) => {
    setTargetFps(nextFps);
    if (storyboard) {
      setStoryboard({ ...storyboard, targetFps: nextFps });
    }
    onNotify(`已切换输出帧率为 ${nextFps}fps`);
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
        sourceUrl: sourceUrlInput,
        templateId: pillarId,
        visualStyle,
        productionMode,
        voiceId,
      });
      setDraftProject(proj);
      setPillarId(proj.templateId);
      setVoiceId(proj.storyboard.voiceId);
      setStoryboard({ ...proj.storyboard, productionMode, targetFps });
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
      onNotify('已启动院线级全自动生产（16+ 精编快切多镜头 + 定制电影级 HTML 动态奇观 + 丝滑混音成片）...');
      const res = await window.autoReel.renderProject(draftProject.id, storyboard);
      await onProjectUpdated();
      if (res.status === 'READY') {
        onNotify('院线级双比例成片与电影海报封面已全部渲染完成！');
      } else {
        onNotify(res.statusMessage || '制作已停止');
      }
    } catch (err) {
      onNotify(`渲染失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRendering(false);
    }
  };

  const handleStopRender = async () => {
    if (!draftProject) return;
    await window.autoReel.cancelProduction(draftProject.id);
    onNotify('已发送停止制作指令，正在释放渲染进程...');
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
            className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 text-[11px] flex items-center gap-1 transition"
            title="抓取最新全网热点并换一批"
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            <span>{refreshing ? '刷新中' : '换一批'}</span>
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

        <div ref={topicListRef} className="overflow-y-auto space-y-2.5 pr-1 flex-1">
          {filteredTopics.map((t) => {
            const pMeta = PILLAR_REGISTRY.find((p) => p.id === t.category);
            return (
              <button
                key={t.id}
                onClick={() => handlePickTopic(t)}
                className={`w-full text-left p-3 rounded-xl border transition space-y-1.5 ${
                  t.used
                    ? 'bg-zinc-900/45 hover:bg-zinc-800/70 border-zinc-800/50 opacity-75'
                    : 'bg-zinc-900/75 hover:bg-zinc-800/85 border-zinc-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0"
                      style={{
                        backgroundColor: `${pMeta?.accent ?? '#f59e0b'}22`,
                        color: pMeta?.accent ?? '#f59e0b',
                      }}
                    >
                      {pMeta?.shortName ?? t.category}
                    </span>
                    {t.isLive ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-semibold shrink-0">
                        实时热点
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 shrink-0">
                        精选库
                      </span>
                    )}
                    {t.used && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 shrink-0">
                        已用
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-emerald-400 font-semibold shrink-0">热度 {t.score}</span>
                </div>
                <div className="text-xs font-medium text-zinc-100 line-clamp-2 leading-relaxed">
                  {t.title}
                </div>
                <div className="text-[11px] text-zinc-500 flex items-center justify-between gap-2">
                  <span className="truncate">{t.source}</span>
                  <span className="shrink-0">多镜精编</span>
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
              onChange={(e) => {
                setTopicInput(e.target.value);
                setSourceUrlInput(undefined);
              }}
              placeholder="点击左侧三大赛道选题，或输入自定义选题..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700/80 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-zinc-400">核心事实 / 背景资料（自动填充，可补充具体数据与细节）</label>
              {sourceUrlInput && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                  已关联原文自动抓事实
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={summaryInput}
              onChange={(e) => setSummaryInput(e.target.value)}
              placeholder="粘贴关键数据、型号参数或背景摘要，剧本与图表将 100% 围绕这些事实循序渐进展开..."
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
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

          {/* 双模式一键切换：实拍×全屏HTML奇观混剪 vs 100%纯HTML超清视觉大片 */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() => handleSwitchProductionMode('hybrid-editorial')}
              className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                productionMode === 'hybrid-editorial'
                  ? 'bg-sky-500/15 border-sky-400 text-white shadow-sm shadow-sky-500/20'
                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <Clapperboard size={16} className="text-sky-400 shrink-0" />
              <div>
                <div className="text-xs font-bold">实拍 × HTML 奇观混剪</div>
                <div className="text-[10px] text-zinc-400">百万粉大 V 推荐 · 1:1 超清画框 + 地图/数据</div>
              </div>
            </button>
            <button
              onClick={() => handleSwitchProductionMode('pure-html-motion')}
              className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                productionMode === 'pure-html-motion'
                  ? 'bg-amber-500/15 border-amber-400 text-white shadow-sm shadow-amber-500/20'
                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <Palette size={16} className="text-amber-400 shrink-0" />
              <div>
                <div className="text-xs font-bold">100% 纯 HTML 超清大片</div>
                <div className="text-[10px] text-zinc-400">原生 1080p 矢量地图/图表/时间轴 · 极速出片</div>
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
            {generatingScript ? '正在精编多镜头快切与摄影级提示词...' : '生成精编多镜头电影脚本（5~8s/镜）& 实时预览'}
          </button>
        </div>

        {/* 10 镜头深度分镜编辑区 */}
        {storyboard && (
          <div className="pt-3 border-t border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-white">
                2. {storyboard.scenes.length} 镜头循序渐进分镜脚本
              </h3>
              <div className="flex items-center gap-2 text-xs">
                {storyboard.qualityReport && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-medium">
                    紧扣度 {storyboard.qualityReport.topicRelevanceScore} · 套话 {storyboard.qualityReport.clicheCount}
                  </span>
                )}
                <span className="text-amber-400">
                  {timeline?.fps ?? targetFps}fps · 预估 {timeline?.totalDurationSeconds ?? 0}s
                </span>
              </div>
            </div>

            {/* 人工闸口 1：事实锚点 & QA Critic 铁面质检面板 */}
            {(storyboard.factAnchorPack || storyboard.qaCriticReport) && (
              <div className="p-3 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                      闸口 1 · 事实与质检
                    </span>
                    {storyboard.qaCriticReport && (
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold ${
                          storyboard.qaCriticReport.pass
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {storyboard.qaCriticReport.pass
                          ? `QA 通过 · ${storyboard.qaCriticReport.score_100}分`
                          : `QA 拦截 · ${storyboard.qaCriticReport.critical_issues.length}项致命问题`}
                      </span>
                    )}
                  </div>
                  <button
                    disabled={auditingQa}
                    onClick={async () => {
                      if (!storyboard) return;
                      setAuditingQa(true);
                      try {
                        const report = await window.autoReel.auditStoryboard(storyboard);
                        setStoryboard({ ...storyboard, qaCriticReport: report });
                        onNotify(
                          report.pass
                            ? `铁面质检通过（${report.score_100}分），无元语言/错朝代/截断穿帮`
                            : `质检拦截到 ${report.critical_issues.length} 项问题，请按提示修改`
                        );
                      } finally {
                        setAuditingQa(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[11px]"
                  >
                    {auditingQa ? '质检中...' : '重跑铁面质检'}
                  </button>
                </div>
                {storyboard.factAnchorPack && (
                  <div className="text-zinc-400 space-y-1">
                    <div>
                      <span className="text-zinc-500">时空坐标：</span>
                      <span className="text-zinc-200">{storyboard.factAnchorPack.era_and_geography}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500">违禁混淆黑名单：</span>
                      <span className="text-rose-300/90">
                        {storyboard.factAnchorPack.forbidden_confusions.slice(0, 10).join('、')}
                      </span>
                    </div>
                  </div>
                )}
                {storyboard.qaCriticReport && storyboard.qaCriticReport.critical_issues.length > 0 && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2 text-rose-200 space-y-0.5">
                    {storyboard.qaCriticReport.critical_issues.map((iss, i) => (
                      <div key={i}>
                        • 镜 {iss.scene_id} [{iss.stage_to_rerun}]：{iss.reason}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2.5">
              {storyboard.scenes.map((scene, idx) => (
                <div
                  key={scene.id}
                  className={`p-3 rounded-xl bg-zinc-900/85 border space-y-2 ${
                    scene.humanReviewRequired ? 'border-amber-500/60' : 'border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {scene.imagePath && (
                        <img
                          src={scene.imageUrl || window.autoReel.toMediaUrl(scene.imagePath)}
                          alt=""
                          className="w-8 h-12 rounded object-cover border border-zinc-700 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <span className="font-semibold text-amber-300">
                          镜 {String(idx + 1).padStart(2, '0')}
                        </span>
                        {scene.displayBadge && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 text-[10px]">
                            角标: {scene.displayBadge}
                          </span>
                        )}
                        {(scene.silenceBeforeSec ?? 0) >= 0.35 && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px]">
                            骤停留白 {scene.silenceBeforeSec}s
                          </span>
                        )}
                        {scene.humanReviewRequired && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                            闸口2建议复核: {scene.reviewReason || '史实细节'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        disabled={regenSceneIdx === idx}
                        onClick={async () => {
                          if (!storyboard) return;
                          setRegenSceneIdx(idx);
                          try {
                            const updatedScene = await window.autoReel.regenerateSceneVisual({
                              projectId: draftProject?.id || storyboard.id,
                              scene,
                              pillar: storyboard.templateId,
                              topic: topicInput || storyboard.title,
                              forbiddenConfusions:
                                storyboard.factAnchorPack?.forbidden_confusions ?? [],
                            });
                            updateScene(idx, {
                              ...updatedScene,
                              imageUrl: updatedScene.imagePath
                                ? window.autoReel.toMediaUrl(updatedScene.imagePath)
                                : undefined,
                            });
                            onNotify(`镜 ${String(idx + 1).padStart(2, '0')} 已单镜重生画面（不重跑整片）`);
                          } catch (err) {
                            onNotify(`单镜重生失败: ${err instanceof Error ? err.message : String(err)}`);
                          } finally {
                            setRegenSceneIdx(null);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[11px]"
                        title="仅按本镜提示词重新出图或切换新史料，不重跑整条视频"
                      >
                        {regenSceneIdx === idx ? '重生中...' : '单镜重生'}
                      </button>
                      <button
                        onClick={async () => {
                          const picked = await window.autoReel.pickLocalImage();
                          if (picked) {
                            updateScene(idx, {
                              mediaType: 'image',
                              imagePath: picked,
                              imageUrl: window.autoReel.toMediaUrl(picked),
                              humanReviewRequired: false,
                            });
                            onNotify(`镜 ${String(idx + 1).padStart(2, '0')} 已替换为本地图片`);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px]"
                      >
                        {scene.imagePath ? '换本地图' : '导入本地图'}
                      </button>
                      <span className="text-zinc-500 font-mono">{scene.durationInSeconds}s</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      value={scene.displayBadge ?? ''}
                      onChange={(e) =>
                        updateScene(idx, {
                          displayBadge: e.target.value.trim() ? e.target.value.slice(0, 8) : null,
                        })
                      }
                      className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-amber-200 focus:outline-none"
                      placeholder="史实角标（<=8字，如 1405·刘家港，留空隐藏）"
                    />
                    <input
                      value={scene.sfxCue ?? ''}
                      onChange={(e) => updateScene(idx, { sfxCue: e.target.value })}
                      className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-emerald-300/90 focus:outline-none"
                      placeholder="环境音效提示（如 木船吱呀+海浪）"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="1.2"
                      value={scene.silenceBeforeSec ?? 0}
                      onChange={(e) =>
                        updateScene(idx, { silenceBeforeSec: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-indigo-300 focus:outline-none"
                      placeholder="前留白秒数 (0~1.2)"
                      title="骤停留白秒数（>=0.4s 时自动抽空 BGM）"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={scene.narration}
                    onChange={(e) =>
                      updateScene(idx, {
                        narration: e.target.value,
                        subtitleText: e.target.value,
                        wordTimings: undefined,
                      })
                    }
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
                    placeholder="动态实拍视频英文检索词（逗号分隔，如 server, code, light）"
                  />
                  <input
                    value={scene.imagePrompt ?? ''}
                    onChange={(e) => updateScene(idx, { imagePrompt: e.target.value })}
                    className="w-full px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800/60 text-[11px] text-amber-200/85 focus:outline-none"
                    placeholder="摄影指导级分镜视觉提示词（景别 / 主体 / 光影 / 镜头焦段 / 运镜）"
                  />
                  <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                    <select
                      value={scene.editorialSpec?.kind ?? (productionMode === 'pure-html-motion' ? 'editorial-hook' : 'real-footage')}
                      onChange={(e) => {
                        const nextKind = e.target.value as EditorialVisualKind;
                        updateScene(idx, {
                          mediaType: nextKind === 'real-footage' ? 'video' : 'html',
                          editorialSpec: scene.editorialSpec
                            ? { ...scene.editorialSpec, kind: nextKind }
                            : {
                                kind: nextKind,
                                kicker: scene.chapterTitle || '深度专题',
                                headline: scene.impactHeadline || storyboard.title,
                              },
                        });
                      }}
                      className="px-2 py-1 rounded-lg bg-zinc-950 border border-sky-500/40 text-[11px] text-sky-200 focus:outline-none"
                      title="切换该镜头使用超清实拍画框或全屏 HTML 视觉奇观"
                    >
                      {VISUAL_KIND_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {idx > 0 && (
                      <select
                        value={scene.twistEffect ?? 'smooth-cut'}
                        onChange={(e) =>
                          updateScene(idx, { twistEffect: e.target.value as TwistEffectType })
                        }
                        className="px-2 py-1 rounded-lg bg-zinc-950 border border-amber-500/35 text-[11px] text-amber-200 focus:outline-none"
                        title="切换该镜头切入时的视觉转场效果（纯净无多余音效）"
                      >
                        {TWIST_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                    {idx > 0 && scene.twistEffect && scene.twistEffect !== 'smooth-cut' && (
                      <input
                        value={scene.impactHeadline ?? ''}
                        onChange={(e) => updateScene(idx, { impactHeadline: e.target.value })}
                        placeholder="转场章节点标（如：数据拆解）"
                        className="flex-1 min-w-[120px] px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-200 focus:outline-none"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={handleRenderVideo}
                disabled={rendering}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 via-rose-500 to-indigo-600 hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20"
              >
                {rendering ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {rendering
                  ? `正在母带级超清渲染（${targetFps}fps · PNG+CRF15）...`
                  : `一键出片（${productionMode === 'pure-html-motion' ? '100% 纯 HTML 超清大片' : '实拍 × HTML 奇观混剪'} · ${targetFps}fps 纯净原声）`}
              </button>
              {rendering && (
                <button
                  onClick={handleStopRender}
                  className="px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold flex items-center gap-1.5 shadow-lg shrink-0"
                >
                  <Square size={13} fill="currentColor" /> 停止制作
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 右列：Remotion 30/60fps 院线实时预览 */}
      <div className="col-span-4 rounded-2xl bg-[#13131a] border border-zinc-800/80 p-4 flex flex-col items-center justify-between max-h-[calc(100vh-4rem)]">
        <div className="w-full flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-white">超清实时预览</span>
            <div className="flex rounded-lg bg-zinc-900 p-0.5 border border-zinc-800">
              {([30, 60] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => handleSwitchFps(f)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                    targetFps === f ? 'bg-sky-500 text-black font-bold' : 'text-zinc-400'
                  }`}
                >
                  {f}fps
                </button>
              ))}
            </div>
          </div>
          <div className="flex rounded-lg bg-zinc-900 p-1 border border-zinc-800">
            <button
              onClick={() => setPreviewRatio('16:9')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1 ${
                previewRatio === '16:9' ? 'bg-amber-500 text-black font-bold' : 'text-zinc-400'
              }`}
            >
              <Monitor size={13} /> B站 16:9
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
                key={`${storyboard.id}-${storyboard.productionMode ?? productionMode}-${timeline.fps}`}
                component={VideoRouter}
                inputProps={{ storyboard }}
                durationInFrames={timeline.totalFrames}
                fps={timeline.fps}
                compositionWidth={previewRatio === '9:16' ? 1080 : 1920}
                compositionHeight={previewRatio === '9:16' ? 1920 : 1080}
                style={{ width: '100%', height: '100%' }}
                controls
              />
            </div>
          ) : (
            <div className="text-center text-zinc-500 space-y-2 px-6">
              <Clapperboard size={34} className="mx-auto text-zinc-700" />
              <div className="text-sm text-zinc-400">生成分镜脚本后，可在此实时切换双模式并预览</div>
              <div className="text-xs text-zinc-600">
                支持「实拍×HTML奇观混剪」与「100%纯HTML超清大片」一键切换，纯净无多余转场音效
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
