import React, { useState } from 'react';
import { FolderOpen, Image as ImageIcon, Play, Send, Trash2, X } from 'lucide-react';
import { PILLAR_REGISTRY, type PlatformId, type VideoProject } from '../../shared/types';

interface LibraryPageProps {
  projects: VideoProject[];
  onRefresh: () => Promise<void>;
  onPublish: (projectId: string, platform: PlatformId, mode: 'draft' | 'publish') => Promise<void>;
  onNotify: (msg: string) => void;
}

export const LibraryPage: React.FC<LibraryPageProps> = ({
  projects,
  onRefresh,
  onPublish,
  onNotify,
}) => {
  const [previewProject, setPreviewProject] = useState<VideoProject | null>(null);
  const [previewMode, setPreviewMode] = useState<'horizontal' | 'vertical' | 'comic'>('horizontal');

  const handleDelete = async (id: string) => {
    await window.autoReel.deleteProject(id);
    await onRefresh();
    onNotify('已移除任务记录');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">院线动态短视频成片库</h1>
        <p className="text-sm text-zinc-400 mt-1">
          16~20 镜头精编快节奏叙事 + 超清实拍与 1080p 电影级 HTML 动态奇观混剪 + 微软神经网络播音，支持一键预览与抖音/B站分发
        </p>
      </div>

      {/* 成片列表 */}
      {projects.length === 0 ? (
        <div className="rounded-2xl bg-[#13131a] border border-zinc-800/80 py-16 text-center text-zinc-500 text-sm">
          暂无院线成片，前往「电影与漫画工坊」或点击工作台「一键跑通今日三赛道大片」即可生成。
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {projects.map((p) => {
            const pMeta = PILLAR_REGISTRY.find((x) => x.id === p.templateId);
            const cover = p.outputs.horizontalCoverPath || p.outputs.verticalCoverPath;
            const hasVideo = Boolean(p.outputs.horizontalVideoPath || p.outputs.verticalVideoPath);
            return (
              <div
                key={p.id}
                className="rounded-2xl bg-[#13131a] border border-zinc-800/80 overflow-hidden flex flex-col"
              >
                <div className="h-44 bg-zinc-950 relative overflow-hidden flex items-center justify-center">
                  {cover ? (
                    <img
                      src={window.autoReel.toMediaUrl(cover)}
                      alt={p.storyboard.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-xs text-zinc-600">等待渲染电影海报封面...</div>
                  )}
                  <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                    <span
                      className="text-[11px] px-2.5 py-0.5 rounded-full font-bold text-white shadow"
                      style={{ backgroundColor: pMeta?.accent ?? '#f59e0b' }}
                    >
                      {pMeta?.shortName ?? p.templateId}
                    </span>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-black/80 text-amber-300 font-medium">
                      {p.status} · {p.progress}%
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="font-semibold text-sm text-white line-clamp-1">
                      {p.storyboard.title}
                    </div>
                    <div className="text-xs text-zinc-400 mt-1 line-clamp-1">
                      {p.statusMessage}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/80">
                    {hasVideo && (
                      <button
                        onClick={() => {
                          setPreviewProject(p);
                          setPreviewMode(
                            p.outputs.horizontalVideoPath ? 'horizontal' : 'vertical'
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold flex items-center gap-1"
                      >
                        <Play size={13} /> 播放大片
                      </button>
                    )}
                    {p.outputs.comicStripPath && (
                      <button
                        onClick={() => {
                          setPreviewProject(p);
                          setPreviewMode('comic');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs flex items-center gap-1"
                      >
                        <ImageIcon size={12} /> 4格漫画
                      </button>
                    )}
                    {hasVideo && (
                      <>
                        <button
                          onClick={() => onPublish(p.id, 'douyin', 'publish')}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-medium flex items-center gap-1"
                          title="自动上传视频、填充标题与标签并直接发布至抖音"
                        >
                          <Send size={12} /> 发布抖音
                        </button>
                        <button
                          onClick={() => onPublish(p.id, 'bilibili', 'draft')}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs flex items-center gap-1"
                        >
                          <Send size={12} /> B站草稿
                        </button>
                      </>
                    )}
                    {(p.outputs.horizontalVideoPath || p.outputs.verticalVideoPath) && (
                      <button
                        onClick={() =>
                          window.autoReel.openPathInExplorer(
                            (p.outputs.horizontalVideoPath || p.outputs.verticalVideoPath)!
                          )
                        }
                        className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                        title="在 F 盘打开文件目录"
                      >
                        <FolderOpen size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(p.id)}
                      className="p-1.5 rounded-lg bg-zinc-900 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 ml-auto"
                      title="删除记录"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 成片与 4 格漫画预览弹窗 */}
      {previewProject && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6">
          <div className="w-full max-w-5xl rounded-2xl bg-[#13131a] border border-zinc-700 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-white truncate pr-4">
                {previewProject.storyboard.title}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewProject.outputs.horizontalVideoPath && (
                  <button
                    onClick={() => setPreviewMode('horizontal')}
                    className={`px-3 py-1 rounded-lg text-xs font-medium ${
                      previewMode === 'horizontal'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    B站 2.39:1 宽银幕
                  </button>
                )}
                {previewProject.outputs.verticalVideoPath && (
                  <button
                    onClick={() => setPreviewMode('vertical')}
                    className={`px-3 py-1 rounded-lg text-xs font-medium ${
                      previewMode === 'vertical'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    抖音 9:16 影院版
                  </button>
                )}
                {previewProject.outputs.comicStripPath && (
                  <button
                    onClick={() => setPreviewMode('comic')}
                    className={`px-3 py-1 rounded-lg text-xs font-medium ${
                      previewMode === 'comic'
                        ? 'bg-rose-500 text-white font-bold'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    4 格 AI 漫画长图
                  </button>
                )}
                <button
                  onClick={() => setPreviewProject(null)}
                  className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="flex justify-center bg-black rounded-xl overflow-auto max-h-[72vh]">
              {previewMode === 'comic' && previewProject.outputs.comicStripPath ? (
                <img
                  src={window.autoReel.toMediaUrl(previewProject.outputs.comicStripPath)}
                  alt="4格AI漫画"
                  className="max-w-xl w-full object-contain"
                />
              ) : (
                <video
                  key={`${previewProject.id}-${previewMode}`}
                  controls
                  autoPlay
                  className="max-h-[70vh]"
                  src={window.autoReel.toMediaUrl(
                    previewMode === 'vertical'
                      ? previewProject.outputs.verticalVideoPath!
                      : previewProject.outputs.horizontalVideoPath!
                  )}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
