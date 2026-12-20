import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  CheckCircle2,
  Cpu,
  Download,
  RefreshCw,
  RotateCw,
  Save,
  XCircle,
} from 'lucide-react';
import type { AppSettings, EnvironmentHealth, UpdateState } from '../../shared/types';

interface SettingsPageProps {
  settings: AppSettings | null;
  updateState: UpdateState | null;
  onSave: (patch: Partial<AppSettings>) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  updateState,
  onSave,
  onNotify,
}) => {
  const [form, setForm] = useState<AppSettings | null>(settings);
  const [health, setHealth] = useState<EnvironmentHealth | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const runCheck = async () => {
    setChecking(true);
    try {
      const res = await window.autoReel.getEnvironmentHealth();
      setHealth(res);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void runCheck();
  }, []);

  if (!form) return null;

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const st = await window.autoReel.checkForUpdates(form.updateFeedUrl);
      onNotify(st.message);
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">院线级引擎体检、设置与在线升级</h1>
          <p className="text-sm text-zinc-400 mt-1">
            管理应用内热更新源、动态实拍流、神经网络播音、本地 Ollama 与输出目录
          </p>
        </div>
        <button
          onClick={runCheck}
          disabled={checking}
          className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs flex items-center gap-2"
        >
          <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
          重新体检
        </button>
      </div>

      {/* 应用版本与在线自动升级面板 */}
      <div className="rounded-2xl bg-[#13131a] border border-amber-500/30 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ArrowUpCircle className="text-amber-400" size={22} />
            <div>
              <div className="font-semibold text-white text-sm flex items-center gap-2">
                应用内自动升级
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-mono">
                  v{updateState?.currentVersion ?? '3.0.0'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 text-[10px]">
                  {updateState?.isPackaged ? '安装版（支持一键覆盖升级）' : '开发运行态'}
                </span>
              </div>
              <div className="text-xs text-zinc-400 mt-0.5">
                {updateState?.message ?? '配置更新源地址后，可在应用内一键检测、增量下载并重启完成升级'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {updateState?.status === 'available' && (
              <button
                onClick={() => void window.autoReel.downloadUpdate()}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold flex items-center gap-1.5"
              >
                <Download size={14} /> 下载 v{updateState.latestVersion}
              </button>
            )}
            {updateState?.status === 'downloaded' && (
              <button
                onClick={() => void window.autoReel.quitAndInstallUpdate()}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5"
              >
                <RotateCw size={14} /> 立即重启安装
              </button>
            )}
            <button
              onClick={handleCheckUpdate}
              disabled={checkingUpdate || updateState?.status === 'downloading'}
              className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw size={14} className={checkingUpdate ? 'animate-spin' : ''} />
              {checkingUpdate ? '检查中...' : '检查更新'}
            </button>
          </div>
        </div>

        {updateState?.status === 'downloading' && (
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all"
                style={{ width: `${updateState.progressPercent ?? 0}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-4 items-end">
          <div className="col-span-2">
            <label className="text-xs text-zinc-400 block mb-1.5">
              更新源地址（支持局域网 HTTP、阿里云 OSS、GitHub Releases 或静态服务器目录）
            </label>
            <input
              value={form.updateFeedUrl}
              onChange={(e) => setForm({ ...form, updateFeedUrl: e.target.value })}
              placeholder="例如 http://127.0.0.1:8787 或 https://your-domain.com/autoreel-updates"
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer pb-2">
            <input
              type="checkbox"
              checked={form.autoCheckUpdates}
              onChange={(e) => setForm({ ...form, autoCheckUpdates: e.target.checked })}
              className="w-4 h-4 accent-amber-500"
            />
            每次启动自动检查新版本
          </label>
        </div>

        <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 px-3.5 py-2.5 text-[11px] text-zinc-400 leading-relaxed">
          <strong className="text-zinc-200">后续发版升级步骤：</strong>
          改完代码提升 <code className="text-amber-300">package.json</code> 版本号 → 运行{' '}
          <code className="text-amber-300">npm run dist:win</code>（Mac 上跑{' '}
          <code className="text-amber-300">npm run dist:mac</code>）→ 将{' '}
          <code className="text-amber-300">release/</code> 中的{' '}
          <code className="text-amber-300">latest.yml</code>、安装包与{' '}
          <code className="text-amber-300">.blockmap</code> 放到更新源（或运行{' '}
          <code className="text-amber-300">npm run serve:updates</code>）→ 客户端点「检查更新」即可一键覆盖升级，所有 F 盘成片与账号登录态自动保留。
        </div>
      </div>

      {/* 环境状态卡片 */}
      <div className="grid grid-cols-5 gap-3">
        {[
          {
            label: '高清动态实拍库',
            ok: health?.fluxAiReady,
            detail: health?.fluxAiReady ? 'Mixkit/NASA 在线' : '检查网络',
          },
          {
            label: '神经网络纪录片播音',
            ok: health?.edgeTtsReady,
            detail: health?.edgeTtsReady ? '云健/云扬在线' : '本地人声兜底',
          },
          {
            label: '剧本大模型引擎',
            ok: Boolean(health?.cloudLlmConfigured || health?.ollamaOnline),
            detail: health?.cloudLlmConfigured
              ? '云端 LLM 已就绪'
              : health?.ollamaOnline
              ? `Ollama ${health.ollamaModels.length} 模型`
              : '事实递进引擎',
          },
          {
            label: '发布浏览器内核',
            ok: health?.browserFound,
            detail: health?.browserFound ? 'Chrome/Edge就绪' : '未找到',
          },
          {
            label: '母带渲染规格',
            ok: true,
            detail: `${health?.cpuCount ?? '-'} 线程 · ${form.targetFps ?? 30}fps PNG+CRF15`,
          },
        ].map((item, idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-[#13131a] border border-zinc-800/80 p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-400">{item.label}</span>
              {item.ok ? (
                <CheckCircle2 size={15} className="text-emerald-400" />
              ) : (
                <XCircle size={15} className="text-amber-400" />
              )}
            </div>
            <div className="text-xs font-semibold text-zinc-100">{item.detail}</div>
          </div>
        ))}
      </div>

      {health && !health.ollamaOnline && !health.cloudLlmConfigured && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 text-xs text-amber-100 space-y-1.5">
          <div className="font-semibold flex items-center gap-2">
            <Cpu size={15} /> 可选升级：接入云端大模型（DeepSeek/千问等）或本地 Ollama 进一步提升深度原创度
          </div>
          <p className="text-amber-100/80">
            未配置 API Key 时已默认启用「原文事实抓取 + 16~20 镜精编快切引擎」；若在下方填写兼容 OpenAI 格式的 API Key（或运行
            <code className="mx-1 px-2 py-0.5 rounded bg-black/50 text-amber-300">
              ollama pull qwen2.5:7b
            </code>
            ），将自动启用大模型联合生成专属分镜文案与同步可视化图表。
          </p>
        </div>
      )}

      <div className="rounded-2xl bg-[#13131a] border border-zinc-800/80 p-6 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">成片与素材输出目录（默认 F 盘）</label>
            <input
              value={form.outputDir}
              onChange={(e) => setForm({ ...form, outputDir: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">Chrome / Edge 浏览器路径</label>
            <input
              value={form.browserExecutablePath}
              onChange={(e) => setForm({ ...form, browserExecutablePath: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">Ollama 接口地址</label>
            <input
              value={form.ollamaBaseUrl}
              onChange={(e) => setForm({ ...form, ollamaBaseUrl: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">Ollama 默认模型</label>
            <input
              value={form.ollamaModel}
              onChange={(e) => setForm({ ...form, ollamaModel: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
          <div className="text-xs font-semibold text-zinc-200">
            可选：云端 OpenAI 兼容大模型（优先用于深度原创 16~18 镜精编脚本与摄影级分镜提示词，留空则走 Ollama / 零 API 事实引擎）
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">API Base URL</label>
              <input
                value={form.llmApiBaseUrl ?? ''}
                onChange={(e) => setForm({ ...form, llmApiBaseUrl: e.target.value })}
                placeholder="https://api.deepseek.com/v1"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">API Key（本地保存）</label>
              <input
                type="password"
                value={form.llmApiKey ?? ''}
                onChange={(e) => setForm({ ...form, llmApiKey: e.target.value })}
                placeholder="sk-...（留空不启用）"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">模型名称</label>
              <input
                value={form.llmApiModel ?? ''}
                onChange={(e) => setForm({ ...form, llmApiModel: e.target.value })}
                placeholder="deepseek-chat / qwen-plus"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
            </div>
          </div>
        </div>

        {/* 可选：9:16 电影感写实 AI 生图接口配置（OpenAI Images / SiliconFlow FLUX 兼容） */}
        <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-sky-300">
              原生 9:16 电影感写实 AI 生图接口（可选 · 兼容 SiliconFlow FLUX / OpenAI Images）
            </div>
            <span className="text-[11px] text-zinc-500">留空则走精准史料检索 + 暗金海图/蓝图动效（零泛风景兜底）</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">生图 API Base URL</label>
              <input
                value={form.imageApiBaseUrl ?? ''}
                onChange={(e) => setForm({ ...form, imageApiBaseUrl: e.target.value })}
                placeholder="https://api.siliconflow.cn/v1"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">生图 API Key</label>
              <input
                type="password"
                value={form.imageApiKey ?? ''}
                onChange={(e) => setForm({ ...form, imageApiKey: e.target.value })}
                placeholder="sk-...（留空不启用）"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">生图模型名称</label>
              <input
                value={form.imageApiModel ?? ''}
                onChange={(e) => setForm({ ...form, imageApiModel: e.target.value })}
                placeholder="black-forest-labs/FLUX.1-schnell"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2">
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">默认视频制片模式（可在工坊一键切换）</label>
            <select
              value={form.productionMode ?? 'hybrid-editorial'}
              onChange={(e) =>
                setForm({
                  ...form,
                  productionMode: e.target.value as AppSettings['productionMode'],
                })
              }
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            >
              <option value="hybrid-editorial">实拍 × 全屏 HTML 奇观混剪（百万粉大 V 推荐）</option>
              <option value="pure-html-motion">100% 纯 HTML 超清视觉大片（零外网素材 · 极速）</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">默认视频输出帧率（PNG 无损帧 + CRF 15）</label>
            <select
              value={form.targetFps ?? 30}
              onChange={(e) =>
                setForm({
                  ...form,
                  targetFps: Number(e.target.value) === 60 ? 60 : 30,
                })
              }
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            >
              <option value={30}>30fps · 抖音/B站黄金流畅标准（推荐）</option>
              <option value={60}>60fps · 丝绸级极致高刷（纯 HTML 模式极佳）</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2">
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">
              CPU 渲染并发线程：{form.renderConcurrency} 线程
            </label>
            <input
              type="range"
              min={1}
              max={8}
              value={form.renderConcurrency}
              onChange={(e) => setForm({ ...form, renderConcurrency: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
          </div>
          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.renderBothRatios}
                onChange={(e) => setForm({ ...form, renderBothRatios: e.target.checked })}
                className="w-4 h-4 accent-amber-500"
              />
              同时输出 9:16 抖音影院竖屏 + 16:9 B站 2.39:1 宽银幕
            </label>
          </div>
        </div>

        <div className="pt-3 flex justify-end">
          <button
            onClick={async () => {
              await onSave(form);
              onNotify('系统与更新配置已保存');
            }}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 text-white text-sm font-bold flex items-center gap-2"
          >
            <Save size={15} /> 保存配置
          </button>
        </div>
      </div>
    </div>
  );
};
