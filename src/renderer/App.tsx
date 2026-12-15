import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, RotateCw, Square } from 'lucide-react';
import type {
  AppSettings,
  PlatformAccountStatus,
  PlatformId,
  ScheduleConfig,
  TopicCandidate,
  UpdateState,
  VideoProject,
} from '../shared/types';
import { Sidebar, type NavTab } from './components/Sidebar';
import { DashboardPage } from './pages/DashboardPage';
import { StudioPage } from './pages/StudioPage';
import { LibraryPage } from './pages/LibraryPage';
import { AutomationPage } from './pages/AutomationPage';
import { PublishPage } from './pages/PublishPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [topics, setTopics] = useState<TopicCandidate[]>([]);
  const [accounts, setAccounts] = useState<PlatformAccountStatus[]>([]);
  const [schedule, setSchedule] = useState<ScheduleConfig | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [runningBatch, setRunningBatch] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const loadAll = useCallback(async () => {
    const [projs, tops, accs, sched, setts, upd] = await Promise.all([
      window.autoReel.getProjects(),
      window.autoReel.getTopics(),
      window.autoReel.getAccounts(),
      window.autoReel.getSchedule(),
      window.autoReel.getSettings(),
      window.autoReel.getUpdateState(),
    ]);
    setProjects(projs);
    setTopics(tops);
    setAccounts(accs);
    setSchedule(sched);
    setSettings(setts);
    setUpdateState(upd);
  }, []);

  useEffect(() => {
    void loadAll();
    const unsubProgress = window.autoReel.onPipelineProgress((ev) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === ev.projectId
            ? { ...p, status: ev.status, progress: ev.progress, statusMessage: ev.message }
            : p
        )
      );
      if (ev.status === 'READY' || ev.status === 'FAILED') {
        void window.autoReel.getProjects().then(setProjects);
      }
    });
    const unsubPublish = window.autoReel.onPublishEvent((ev) => {
      notify(`[${ev.platform === 'douyin' ? '抖音' : 'B站'}] ${ev.message}`);
      void window.autoReel.getProjects().then(setProjects);
    });
    const unsubUpdate = window.autoReel.onUpdateEvent((st) => {
      setUpdateState(st);
    });
    return () => {
      unsubProgress();
      unsubPublish();
      unsubUpdate();
    };
  }, [loadAll, notify]);

  const handleRunBatchNow = async () => {
    setRunningBatch(true);
    notify('已启动今日批量全自动生产任务，请稍候...');
    try {
      const res = await window.autoReel.runDailyBatchNow();
      await loadAll();
      notify(
        res.errors.length > 0
          ? `完成 ${res.generated} 条视频，部分出错：${res.errors[0]}`
          : `批量生产完成！本次共生成 ${res.generated} 条双端视频`
      );
    } finally {
      setRunningBatch(false);
    }
  };

  const handlePublish = async (
    projectId: string,
    platform: PlatformId,
    mode: 'draft' | 'publish'
  ) => {
    notify(
      `正在启动 ${platform === 'douyin' ? '抖音' : 'B站'} 自动上传（${mode === 'draft' ? '草稿模式' : '直发模式'}）...`
    );
    const res = await window.autoReel.publishProject({ projectId, platform, mode });
    await window.autoReel.getProjects().then(setProjects);
    notify(res.message);
  };

  const handleCancelProduction = async (projectId?: string) => {
    await window.autoReel.cancelProduction(projectId);
    setRunningBatch(false);
    await window.autoReel.getProjects().then(setProjects);
    notify('已发送停止制作指令，正在中止当前渲染与队列...');
  };

  const activeTasksCount = projects.filter(
    (p) =>
      p.status === 'GENERATING_AUDIO' ||
      p.status === 'GENERATING_VISUALS' ||
      p.status === 'RENDERING_VIDEO' ||
      p.status === 'PUBLISHING'
  ).length;

  const showUpdateBanner =
    updateState &&
    (updateState.status === 'available' ||
      updateState.status === 'downloading' ||
      updateState.status === 'downloaded');

  return (
    <div className="h-screen w-screen flex bg-[#09090b] text-zinc-100 overflow-hidden">
      <Sidebar active={tab} onChange={setTab} activeTasksCount={activeTasksCount} />

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* 应用内全局更新提示条 */}
        {showUpdateBanner && updateState && (
          <div className="px-6 py-2.5 bg-gradient-to-r from-amber-500/20 via-rose-500/15 to-indigo-500/20 border-b border-amber-500/30 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 text-xs text-amber-100 min-w-0">
              <RefreshCw
                size={14}
                className={updateState.status === 'downloading' ? 'animate-spin text-amber-400' : 'text-amber-400'}
              />
              <span className="truncate font-medium">{updateState.message}</span>
              {updateState.status === 'downloading' && (
                <div className="w-36 h-1.5 rounded-full bg-zinc-800 overflow-hidden shrink-0">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${updateState.progressPercent ?? 0}%` }}
                  />
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {updateState.status === 'available' && (
                <button
                  onClick={() => void window.autoReel.downloadUpdate()}
                  className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold flex items-center gap-1.5"
                >
                  <Download size={13} /> 立即下载更新
                </button>
              )}
              {updateState.status === 'downloaded' && (
                <button
                  onClick={() => void window.autoReel.quitAndInstallUpdate()}
                  className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5"
                >
                  <RotateCw size={13} /> 立即重启并安装
                </button>
              )}
            </div>
          </div>
        )}

        {/* 正在制作时的全局紧急「停止制作」状态条 */}
        {(runningBatch || activeTasksCount > 0) && (
          <div className="px-6 py-2 bg-rose-500/15 border-b border-rose-500/35 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-2.5 text-xs text-rose-100">
              <RefreshCw size={14} className="animate-spin text-rose-400" />
              <span className="font-medium">
                {runningBatch
                  ? `三赛道批量生产进行中（活跃任务 ${Math.max(1, activeTasksCount)} 个）`
                  : `当前有 ${activeTasksCount} 个视频正在制作渲染中`}
              </span>
            </div>
            <button
              onClick={() => void handleCancelProduction()}
              className="px-3.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow"
            >
              <Square size={11} fill="currentColor" /> 停止制作
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-6 relative">
          {tab === 'dashboard' && (
            <DashboardPage
              projects={projects}
              accounts={accounts}
              schedule={schedule}
              settings={settings}
              onNavigate={setTab}
              onRunBatchNow={handleRunBatchNow}
              onCancelProduction={() => void handleCancelProduction()}
              runningBatch={runningBatch}
            />
          )}
          {tab === 'studio' && (
            <StudioPage
              topics={topics}
              onRefreshTopics={async () => {
                const fresh = await window.autoReel.refreshTopics();
                setTopics(fresh);
                return fresh;
              }}
              onProjectUpdated={async () => setProjects(await window.autoReel.getProjects())}
              onNotify={notify}
            />
          )}
          {tab === 'library' && (
            <LibraryPage
              projects={projects}
              onRefresh={async () => setProjects(await window.autoReel.getProjects())}
              onPublish={handlePublish}
              onNotify={notify}
            />
          )}
          {tab === 'automation' && (
            <AutomationPage
              schedule={schedule}
              onSave={async (patch) => {
                setSchedule(await window.autoReel.updateSchedule(patch));
                notify('每日定时生产与发布策略已生效');
              }}
              onRunBatchNow={handleRunBatchNow}
              runningBatch={runningBatch}
            />
          )}
          {tab === 'publish' && (
            <PublishPage
              accounts={accounts}
              projects={projects}
              onRefreshAccounts={async () => setAccounts(await window.autoReel.getAccounts())}
              onPublish={handlePublish}
              onNotify={notify}
            />
          )}
          {tab === 'settings' && (
            <SettingsPage
              settings={settings}
              updateState={updateState}
              onSave={async (patch) => setSettings(await window.autoReel.updateSettings(patch))}
              onNotify={notify}
            />
          )}

          {toast && (
            <div className="fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-xl bg-zinc-900 border border-amber-500/50 text-zinc-100 text-xs shadow-2xl">
              {toast}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
