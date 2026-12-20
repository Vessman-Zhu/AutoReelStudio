import { contextBridge, ipcRenderer } from 'electron';
import type { AutoReelAPI } from '../shared/ipc';
import type { PipelineProgressEvent, PublishEvent, UpdateState } from '../shared/types';

const api: AutoReelAPI = {
  getEnvironmentHealth: () => ipcRenderer.invoke('app:health'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),

  getUpdateState: () => ipcRenderer.invoke('updater:getState'),
  checkForUpdates: (customFeedUrl) => ipcRenderer.invoke('updater:check', customFeedUrl),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('updater:install'),
  onUpdateEvent: (cb) => {
    const handler = (_: unknown, payload: UpdateState) => cb(payload);
    ipcRenderer.on('updater:state', handler);
    return () => ipcRenderer.removeListener('updater:state', handler);
  },

  getSchedule: () => ipcRenderer.invoke('schedule:get'),
  updateSchedule: (patch) => ipcRenderer.invoke('schedule:update', patch),
  runDailyBatchNow: () => ipcRenderer.invoke('schedule:runNow'),

  getTopics: () => ipcRenderer.invoke('topics:get'),
  refreshTopics: () => ipcRenderer.invoke('topics:refresh'),

  getProjects: () => ipcRenderer.invoke('projects:list'),
  createDraftProject: (params) => ipcRenderer.invoke('projects:createDraft', params),
  renderProject: (projectId, storyboard) => ipcRenderer.invoke('projects:render', projectId, storyboard),
  auditStoryboard: (storyboard) => ipcRenderer.invoke('projects:auditStoryboard', storyboard),
  regenerateSceneVisual: (params) => ipcRenderer.invoke('projects:regenerateSceneVisual', params),
  cancelProduction: (projectId) => ipcRenderer.invoke('projects:cancel', projectId),
  deleteProject: (projectId) => ipcRenderer.invoke('projects:delete', projectId),

  getAccounts: () => ipcRenderer.invoke('accounts:list'),
  openPlatformLogin: (platform) => ipcRenderer.invoke('accounts:login', platform),
  publishProject: (params) => ipcRenderer.invoke('publish:run', params),

  openPathInExplorer: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  pickLocalImage: () => ipcRenderer.invoke('dialog:pickImage'),
  toMediaUrl: (absPath: string) => `autoreel-media://local?path=${encodeURIComponent(absPath)}`,

  onPipelineProgress: (cb) => {
    const handler = (_: unknown, payload: PipelineProgressEvent) => cb(payload);
    ipcRenderer.on('pipeline:progress', handler);
    return () => ipcRenderer.removeListener('pipeline:progress', handler);
  },
  onPublishEvent: (cb) => {
    const handler = (_: unknown, payload: PublishEvent) => cb(payload);
    ipcRenderer.on('publish:event', handler);
    return () => ipcRenderer.removeListener('publish:event', handler);
  },
};

contextBridge.exposeInMainWorld('autoReel', api);
