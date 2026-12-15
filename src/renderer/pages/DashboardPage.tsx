import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Film,
  FolderOpen,
  Play,
  Sparkles,
  Square,
  TrendingUp,
} from 'lucide-react';
import {
  PILLAR_REGISTRY,
  type AppSettings,
  type PlatformAccountStatus,
  type ScheduleConfig,
  type VideoProject,
} from '../../shared/types';
import type { NavTab } from '../components/Sidebar';

interface DashboardProps {
  projects: VideoProject[];
  accounts: PlatformAccountStatus[];
  schedule: ScheduleConfig | null;
  settings: AppSettings | null;
  onNavigate: (tab: NavTab) => void;
  onRunBatchNow: () => void;
  onCancelProduction?: () => void;
  runningBatch: boolean;
}

const PILLAR_LABELS: Record<string, string> = {
  'west-insight': '欧美日韩深观察',
  'huaxia-history': '辉煌华夏历史',
  'china-tech': '中国当代科技',
};

export const DashboardPage: React.FC<DashboardProps> = ({
  projects,
  accounts,
  schedule,
  settings,
  onNavigate,
  onRunBatchNow,
  onCancelProduction,
  runningBatch,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = projects.filter((p) => p.createdAt.startsWith(today)).length;
  const readyCount = projects.filter(
    (p) => p.status === 'READY' || p.status === 'PUBLISHED' || p.status === 'DRAFT_SAVED'
  ).length;
  const comicCount = projects.filter((p) => Boolean(p.outputs.comicStripPath)).length;
  const onlineAccounts = accounts.filter((a) => a.loggedIn).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">三赛道正能量院线级全自动工作台</h1>
          <p className="text-sm text-zinc-400 mt-1">
            欧美日韩深观察 + 辉煌华夏历史 + 中国当代科技 · 30/60fps 母带超清 · 支持实拍混剪与纯 HTML 大片一键切换
          </p>
        </div>
        <div className="flex items-center gap-3">
          {settings && (
            <button
              onClick={() => window.autoReel.openPathInExplorer(settings.outputDir)}
              className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm flex items-center gap-2 transition"
            >
              <FolderOpen size={16} />
              打开 F 盘成片库
            </button>
          )}
          {runningBatch && onCancelProduction && (
            <button
              onClick={onCancelProduction}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-rose-600/25 transition"
            >
              <Square size={13} fill="currentColor" />
              停止制作
            </button>
          )}
          <button
            onClick={onRunBatchNow}
            disabled={runningBatch}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 via-rose-500 to-indigo-600 hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-amber-500/20 transition"
          >
            <Sparkles size={16} />
            {runningBatch ? '三赛道批量生产中...' : '一键跑通今日三赛道大片'}
          </button>
        </div>
      </div>

      {/* 三大核心正能量赛道矩阵 */}
      <div className="grid grid-cols-3 gap-4">
        {PILLAR_REGISTRY.map((pillar, idx) => (
          <div
            key={pillar.id}
            className="rounded-2xl bg-[#13131a] border border-zinc-800/90 p-5 flex flex-col justify-between relative overflow-hidden"
          >
            <div
              className="absolute top-0 left-0 right-0 h-1"
              style={{
                background: `linear-gradient(90deg, ${pillar.accent}, ${pillar.secondaryAccent})`,
              }}
            />
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-500">PILLAR 0{idx + 1}</span>
                <span
                  className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold"
                  style={{ backgroundColor: `${pillar.accent}22`, color: pillar.accent }}
                >
                  {pillar.badgeText}
                </span>
              </div>
              <div className="text-lg font-bold text-white mt-2">{pillar.name}</div>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">{pillar.tagline}</p>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-4">
              {pillar.bestFor.map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* KPI 卡片 */}
      <div className="grid grid-cols-4 gap-4">
        {[
          {
            label: '今日产出大片',
            value: `${todayCount} 部`,
            sub: `日更目标 ${schedule?.dailyCount ?? 3} 部（三赛道各 1）`,
            icon: <Film className="text-amber-400" size={20} />,
          },
          {
            label: '成片 / AI 漫画长图',
            value: `${readyCount} / ${comicCount}`,
            sub: '9:16 抖音 + 16:9 宽银幕 + 4格漫画',
            icon: <CheckCircle2 className="text-emerald-400" size={20} />,
          },
          {
            label: '已绑定发布平台',
            value: `${onlineAccounts} / ${accounts.length}`,
            sub: '抖音 + B站本地持久化登录',
            icon: <TrendingUp className="text-cyan-400" size={20} />,
          },
          {
            label: '定时无人值守',
            value: schedule?.enabled ? '运行中' : '未开启',
            sub: schedule?.enabled ? `每日 ${schedule.dailyGenerateCron}` : '前往定时页一键启用',
            icon: <Clock className="text-rose-400" size={20} />,
          },
        ].map((card, i) => (
          <div
            key={i}
            className="rounded-2xl bg-[#13131a] border border-zinc-800/80 p-4 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-400">{card.label}</span>
              {card.icon}
            </div>
            <div className="text-2xl font-bold text-white mt-2.5">{card.value}</div>
            <div className="text-[11px] text-zinc-500 mt-1">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* 最近任务 */}
      <div className="rounded-2xl bg-[#13131a] border border-zinc-800/80 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-white">最近院线级生产任务</h2>
          <div className="flex items-center gap-4">
            <button
              onClick={() => onNavigate('studio')}
              className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1"
            >
              <Play size={13} /> 新建电影/漫画
            </button>
            <button
              onClick={() => onNavigate('library')}
              className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
            >
              查看成片库 <ArrowRight size={14} />
            </button>
          </div>
        </div>
        {projects.length === 0 ? (
          <div className="py-10 text-center text-zinc-500 space-y-3">
            <p className="text-sm">点击右上角「一键跑通今日三赛道大片」，或去创作工坊挑选选题开始制作！</p>
          </div>
        ) : (
          <div className="space-y-3">
            {projects.slice(0, 5).map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-zinc-100 truncate">
                      {p.storyboard.title}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 shrink-0">
                      {PILLAR_LABELS[p.templateId] ?? p.templateId}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 shrink-0">
                      {p.visualStyle === 'satire-comic' ? 'AI讽刺漫画' : '院线纪录片'}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-1 truncate">{p.statusMessage}</div>
                </div>
                <div className="w-28 shrink-0">
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>{p.status}</span>
                    <span>{p.progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-rose-500 transition-all"
                      style={{ width: `${p.progress}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
