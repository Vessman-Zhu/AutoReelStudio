import crypto from 'crypto';
import type { PlatformId, PublishEvent, PublishRecord, VideoProject } from '../../../shared/types';
import { store } from '../../store/db';
import { publishToDouyin } from './douyinPublisher';
import { publishToBilibili } from './bilibiliPublisher';

export type PublishListener = (event: PublishEvent) => void;
const listeners = new Set<PublishListener>();

export function onPublishEvent(fn: PublishListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emitPublish(event: PublishEvent): void {
  for (const fn of listeners) {
    try {
      fn(event);
    } catch {
      // ignore
    }
  }
}

export async function publishProjectToPlatform(params: {
  projectId: string;
  platform: PlatformId;
  mode: 'draft' | 'publish';
}): Promise<PublishRecord> {
  const project = store.getProject(params.projectId);
  if (!project) throw new Error('未找到目标视频任务');

  const now = new Date().toISOString();
  let record: PublishRecord = {
    id: `pub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    projectId: project.id,
    platform: params.platform,
    mode: params.mode,
    status: 'UPLOADING',
    message: '正在启动自动发布任务...',
    createdAt: now,
    updatedAt: now,
  };

  const saveRecord = (patch: Partial<PublishRecord>, projStatus?: VideoProject['status']) => {
    record = { ...record, ...patch, updatedAt: new Date().toISOString() };
    const latest = store.getProject(project.id);
    if (latest) {
      const records = [record, ...latest.publishRecords.filter((r) => r.id !== record.id)];
      store.upsertProject({
        ...latest,
        status: projStatus ?? latest.status,
        statusMessage: record.message,
        publishRecords: records,
      });
    }
    emitPublish({
      projectId: project.id,
      platform: params.platform,
      status: record.status,
      message: record.message,
    });
  };

  saveRecord({ status: 'UPLOADING' }, 'PUBLISHING');

  try {
    const runner = params.platform === 'douyin' ? publishToDouyin : publishToBilibili;
    const res = await runner({
      project,
      mode: params.mode,
      onStatus: (st, msg) => saveRecord({ status: st, message: msg }, st === 'NEEDS_HUMAN' ? 'NEEDS_HUMAN' : 'PUBLISHING'),
    });

    saveRecord(
      { status: res.success ? 'SUCCESS' : 'FAILED', message: res.message },
      res.success ? (params.mode === 'draft' ? 'DRAFT_SAVED' : 'PUBLISHED') : 'FAILED'
    );
    return record;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    saveRecord({ status: 'FAILED', message: `发布失败: ${msg}` }, 'READY');
    return record;
  }
}
