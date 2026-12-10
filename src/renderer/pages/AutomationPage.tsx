import React, { useEffect, useState } from 'react';
import { Clock, Play, Save, ShieldCheck } from 'lucide-react';
import { PILLAR_REGISTRY, type PillarId, type PlatformId, type ScheduleConfig } from '../../shared/types';

interface AutomationPageProps {
  schedule: ScheduleConfig | null;
  onSave: (patch: Partial<ScheduleConfig>) => Promise<void>;
  onRunBatchNow: () => Promise<void>;
  runningBatch: boolean;
}

export const AutomationPage: React.FC<AutomationPageProps> = ({
  schedule,
  onSave,
  onRunBatchNow,
  runningBatch,
}) => {
  const [form, setForm] = useState<ScheduleConfig | null>(schedule);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(schedule);
  }, [schedule]);

  if (!form) return null;

  const togglePillar = (id: PillarId) => {
    const exists = form.templates.includes(id);
    const next = exists ? form.templates.filter((t) => t !== id) : [...form.templates, id];
    setForm({ ...form, templates: next.length > 0 ? next : [id] });
  };

  const togglePlatform = (id: PlatformId) => {
    const exists = form.targetPlatforms.includes(id);
    const next = exists
      ? form.targetPlatforms.filter((p) => p !== id)
      : [...form.targetPlatforms, id];
    setForm({ ...form, targetPlatforms: next });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">三大赛道每日定时全自动日更</h1>
          <p className="text-sm text-zinc-400 mt-1">
            默认每天 07:00 自动轮换生产「欧美日韩深观察」「辉煌华夏历史」「中国当代科技」各 1 部大片与漫画
          </p>
        </div>
        <button
          onClick={onRunBatchNow}
          disabled={runningBatch}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black text-sm font-bold flex items-center gap-2"
        >
          <Play size={15} />
          {runningBatch ? '批量生产中...' : '立即执行一次三赛道日更'}
        </button>
      </div>

      <div className="rounded-2xl bg-[#13131a] border border-zinc-800/80 p-6 space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <Clock className="text-amber-400" size={20} />
            <div>
              <div className="font-semibold text-white text-sm">启用每日定时自动生产</div>
              <div className="text-xs text-zinc-400">
                电脑开机保持本桌面端在后台运行即可无人值守日更
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            className="w-5 h-5 accent-amber-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-5">
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">
              每日自动生产 Cron（默认 0 7 * * * 每天 07:00）
            </label>
            <input
              value={form.dailyGenerateCron}
              onChange={(e) => setForm({ ...form, dailyGenerateCron: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1.5">每日自动生产总数（推荐 3 部，三赛道各 1）</label>
            <input
              type="number"
              min={1}
              max={9}
              value={form.dailyCount}
              onChange={(e) => setForm({ ...form, dailyCount: Number(e.target.value) || 3 })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="text-xs text-zinc-400 block mb-2">每日轮换的三大正能量赛道</label>
          <div className="flex flex-wrap gap-3">
            {PILLAR_REGISTRY.map((p) => (
              <button
                key={p.id}
                onClick={() => togglePillar(p.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                  form.templates.includes(p.id)
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-zinc-800 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldCheck className="text-emerald-400" size={20} />
              <div>
                <div className="font-semibold text-white text-sm">启用定时自动发布到抖音与 B 站</div>
                <div className="text-xs text-zinc-400">
                  按设定的黄金流量时段自动将成片推送至平台（支持草稿箱预审防限流）
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={form.autoPublishEnabled}
              onChange={(e) => setForm({ ...form, autoPublishEnabled: e.target.checked })}
              className="w-5 h-5 accent-emerald-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-zinc-400 block mb-1.5">发布时段 Cron（12:00 / 18:00 / 21:00）</label>
              <input
                value={form.publishCron}
                onChange={(e) => setForm({ ...form, publishCron: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400 block mb-1.5">发布安全模式</label>
              <select
                value={form.publishMode}
                onChange={(e) =>
                  setForm({ ...form, publishMode: e.target.value as 'draft' | 'publish' })
                }
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
              >
                <option value="draft">草稿箱预审模式（新号强烈推荐）</option>
                <option value="publish">直接自动发布（成熟稳定号）</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-zinc-400 block mb-1.5">每日发布上限</label>
              <input
                type="number"
                min={1}
                max={12}
                value={form.dailyPublishCap}
                onChange={(e) => setForm({ ...form, dailyPublishCap: Number(e.target.value) || 6 })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-2">目标分发平台</label>
            <div className="flex gap-3">
              {[
                { id: 'douyin' as PlatformId, label: '抖音（9:16 影院竖屏）' },
                { id: 'bilibili' as PlatformId, label: 'B站（16:9 2.39:1 宽银幕）' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => togglePlatform(p.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-medium border transition ${
                    form.targetPlatforms.includes(p.id)
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between">
          <span className="text-xs text-zinc-500">
            上次自动运行：{form.lastRunAt ? new Date(form.lastRunAt).toLocaleString() : '尚未运行'}
          </span>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 text-white text-sm font-bold flex items-center gap-2"
          >
            <Save size={15} /> {saving ? '保存中...' : '保存三赛道日更策略'}
          </button>
        </div>
      </div>
    </div>
  );
};
