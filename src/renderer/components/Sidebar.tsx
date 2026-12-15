import React from 'react';
import {
  Clapperboard,
  Clock,
  Film,
  LayoutDashboard,
  Send,
  Settings,
  Sparkles,
} from 'lucide-react';

export type NavTab = 'dashboard' | 'studio' | 'library' | 'automation' | 'publish' | 'settings';

interface SidebarProps {
  active: NavTab;
  onChange: (tab: NavTab) => void;
  activeTasksCount: number;
}

const ITEMS: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: '三赛道工作台', icon: <LayoutDashboard size={18} /> },
  { id: 'studio', label: '院线短视频工坊', icon: <Clapperboard size={18} /> },
  { id: 'library', label: '院线成片库', icon: <Film size={18} /> },
  { id: 'automation', label: '每日定时日更', icon: <Clock size={18} /> },
  { id: 'publish', label: '抖音/B站发布中心', icon: <Send size={18} /> },
  { id: 'settings', label: '影院引擎体检', icon: <Settings size={18} /> },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onChange, activeTasksCount }) => {
  return (
    <aside className="w-60 shrink-0 border-r border-zinc-800/80 bg-[#0c0c10] flex flex-col justify-between p-4">
      <div>
        <div className="flex items-center gap-2.5 px-2 py-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 via-rose-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
            <Sparkles size={19} className="text-white" />
          </div>
          <div>
            <div className="font-bold text-sm tracking-wide text-white">AutoReel 4.0</div>
            <div className="text-[11px] text-amber-300/90">百万粉超清 · 双模式工场</div>
          </div>
        </div>

        <nav className="space-y-1">
          {ITEMS.map((item) => {
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onChange(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  {item.icon}
                  {item.label}
                </span>
                {item.id === 'library' && activeTasksCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-500 text-black font-bold">
                    {activeTasksCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-3 text-xs text-zinc-400 space-y-1.5">
        <div className="flex items-center justify-between text-zinc-200 font-semibold">
          <span>母带超清零成本管线</span>
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
        </div>
        <p className="leading-relaxed text-[11px]">
          实拍×HTML 奇观混剪 / 100% 纯 HTML 大片一键切换 · 30/60fps · PNG+CRF15 · 纯净无杂音。
        </p>
      </div>
    </aside>
  );
};
