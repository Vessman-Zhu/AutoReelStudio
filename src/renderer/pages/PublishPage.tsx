import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, LogIn, Send, XCircle } from 'lucide-react';
import type { PlatformAccountStatus, PlatformId, VideoProject } from '../../shared/types';

interface PublishPageProps {
  accounts: PlatformAccountStatus[];
  projects: VideoProject[];
  onRefreshAccounts: () => Promise<void>;
  onPublish: (projectId: string, platform: PlatformId, mode: 'draft' | 'publish') => Promise<void>;
  onNotify: (msg: string) => void;
}

export const PublishPage: React.FC<PublishPageProps> = ({
  accounts,
  projects,
  onRefreshAccounts,
  onPublish,
  onNotify,
}) => {
  const [loggingIn, setLoggingIn] = useState<PlatformId | null>(null);

  const handleLogin = async (platform: PlatformId) => {
    setLoggingIn(platform);
    onNotify(`正在打开 ${platform === 'douyin' ? '抖音' : 'B站'} 创作者平台，请在弹出窗口扫码登录...`);
    try {
      const res = await window.autoReel.openPlatformLogin(platform);
      await onRefreshAccounts();
      onNotify(res.message);
    } finally {
      setLoggingIn(null);
    }
  };

  const readyProjects = projects.filter(
    (p) => p.outputs.verticalVideoPath || p.outputs.horizontalVideoPath
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">多平台账号与自动发布中心</h1>
        <p className="text-sm text-zinc-400 mt-1">
          通过本地独立浏览器配置保存登录态，无需开放平台企业 API Key，一键分发抖音与 B 站
        </p>
      </div>

      {/* 安全合规提示 */}
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-3 text-xs text-amber-200/90">
        <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
        <div>
          <strong>人工安全验证接管机制：</strong>
          若发布过程中平台触发滑块拼图或短信风控验证，系统不会尝试绕过，而是自动暂停任务并弹出桌面通知，待您在浏览器窗口手动验证完成后自动继续上传。
        </div>
      </div>

      {/* 平台账号卡片 */}
      <div className="grid grid-cols-2 gap-4">
        {accounts.map((acc) => (
          <div
            key={acc.platform}
            className="rounded-2xl bg-[#13131a] border border-zinc-800/80 p-5 flex items-center justify-between"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white">{acc.name}</span>
                {acc.loggedIn ? (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 flex items-center gap-1">
                    <CheckCircle2 size={12} /> 已登录
                  </span>
                ) : (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 flex items-center gap-1">
                    <XCircle size={12} /> 未绑定
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-500">
                配置目录：{acc.profileDir}
              </div>
            </div>
            <button
              onClick={() => handleLogin(acc.platform)}
              disabled={loggingIn !== null}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <LogIn size={14} />
              {loggingIn === acc.platform ? '等待扫码...' : acc.loggedIn ? '检查/重新登录' : '扫码登录绑定'}
            </button>
          </div>
        ))}
      </div>

      {/* 待发布成片队列 */}
      <div className="rounded-2xl bg-[#13131a] border border-zinc-800/80 p-5 space-y-3">
        <h2 className="text-base font-semibold text-white">可发布成片队列（{readyProjects.length}）</h2>
        {readyProjects.length === 0 ? (
          <div className="py-10 text-center text-zinc-500 text-sm">
            还没有已渲染完成的视频，请先去「创作工坊」生成一条视频。
          </div>
        ) : (
          <div className="space-y-3">
            {readyProjects.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm text-white truncate">
                    {p.storyboard.title}
                  </div>
                  <div className="text-xs text-zinc-400 mt-1">
                    标签：{p.storyboard.tags.map((t) => `#${t}`).join(' ')}
                  </div>
                  {p.publishRecords.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {p.publishRecords.slice(0, 4).map((r) => (
                        <span
                          key={r.id}
                          className={`text-[11px] px-2 py-0.5 rounded-md ${
                            r.status === 'SUCCESS'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : r.status === 'FAILED'
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {r.platform === 'douyin' ? '抖音' : 'B站'} · {r.message}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => onPublish(p.id, 'douyin', 'publish')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1"
                    title="自动上传 9:16 成片并直接点击「发布」提交至抖音作品管理"
                  >
                    <Send size={12} /> 抖音直发
                  </button>
                  <button
                    onClick={() => onPublish(p.id, 'douyin', 'draft')}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs flex items-center gap-1"
                    title="点击抖音网页端「暂存离开」（网页端仅保留单条本地暂存提示，不进手机草稿箱）"
                  >
                    <Send size={12} /> 抖音暂存
                  </button>
                  <button
                    onClick={() => onPublish(p.id, 'bilibili', 'draft')}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs flex items-center gap-1"
                  >
                    <Send size={12} /> B站存草稿
                  </button>
                  <button
                    onClick={() => onPublish(p.id, 'bilibili', 'publish')}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600/90 hover:bg-cyan-500 text-white text-xs flex items-center gap-1"
                  >
                    <Send size={12} /> B站直发
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
