import cron, { type ScheduledTask } from 'node-cron';
import type { PillarId, ScheduleConfig } from '../../shared/types';
import { store } from '../store/db';
import { fetchDailyTopics, pickNextTopic } from './topicService';
import { cancelProjectProduction, generateAndRenderFromTopic } from './pipelineService';
import { publishProjectToPlatform } from './publish/publishManager';

class SchedulerService {
  private generateJob: ScheduledTask | null = null;
  private publishJob: ScheduledTask | null = null;
  private isGeneratingBatch = false;
  private isPublishingBatch = false;
  private batchCancelRequested = false;

  cancelBatchGeneration(): { cancelled: number } {
    this.batchCancelRequested = true;
    return cancelProjectProduction();
  }

  start(): void {
    this.reload();
  }

  stop(): void {
    this.generateJob?.stop();
    this.publishJob?.stop();
    this.generateJob = null;
    this.publishJob = null;
  }

  reload(): void {
    this.stop();
    const cfg = store.getSchedule();
    if (!cfg.enabled) return;

    if (cron.validate(cfg.dailyGenerateCron)) {
      this.generateJob = cron.schedule(cfg.dailyGenerateCron, () => {
        void this.runDailyGenerationBatch();
      });
    }

    if (cfg.autoPublishEnabled && cron.validate(cfg.publishCron)) {
      this.publishJob = cron.schedule(cfg.publishCron, () => {
        void this.runScheduledPublishBatch();
      });
    }
  }

  async runDailyGenerationBatch(): Promise<{ generated: number; errors: string[] }> {
    if (this.isGeneratingBatch) {
      return { generated: 0, errors: ['已有批量生产任务正在运行中'] };
    }
    this.isGeneratingBatch = true;
    this.batchCancelRequested = false;
    const errors: string[] = [];
    let generated = 0;

    try {
      const cfg = store.getSchedule();
      await fetchDailyTopics().catch(() => {});
      const pillars: PillarId[] =
        cfg.templates.length > 0
          ? cfg.templates
          : ['west-insight', 'huaxia-history', 'china-tech'];

      for (let i = 0; i < cfg.dailyCount; i++) {
        if (this.batchCancelRequested) {
          errors.push('已手动停止批量制作');
          break;
        }
        const pillarId = pillars[i % pillars.length];
        try {
          const topic = await pickNextTopic(pillarId);
          const proj = await generateAndRenderFromTopic({
            topic: topic.title,
            summary: topic.summary,
            source: `三赛道定时日更 · ${topic.source}`,
            sourceUrl: topic.url,
            templateId: pillarId,
            visualStyle: topic.recommendedStyle,
          });
          if (proj.status === 'READY') {
            generated++;
          }
          if (this.batchCancelRequested) {
            errors.push('已手动停止批量制作');
            break;
          }
        } catch (err) {
          errors.push(err instanceof Error ? err.message : String(err));
        }
      }

      store.updateSchedule({ lastRunAt: new Date().toISOString() });
    } finally {
      this.isGeneratingBatch = false;
      this.batchCancelRequested = false;
    }

    return { generated, errors };
  }

  async runScheduledPublishBatch(): Promise<{ published: number }> {
    if (this.isPublishingBatch) return { published: 0 };
    this.isPublishingBatch = true;
    let published = 0;

    try {
      const cfg = store.getSchedule();
      const todayPrefix = new Date().toISOString().slice(0, 10);
      const projects = store.getProjects();

      const publishedToday = projects.reduce((count, p) => {
        return (
          count +
          p.publishRecords.filter(
            (r) => r.status === 'SUCCESS' && r.createdAt.startsWith(todayPrefix)
          ).length
        );
      }, 0);

      if (publishedToday >= cfg.dailyPublishCap) {
        return { published: 0 };
      }

      const readyProject = projects.find((p) => p.status === 'READY');
      if (!readyProject) return { published: 0 };

      for (const platform of cfg.targetPlatforms) {
        if (publishedToday + published >= cfg.dailyPublishCap) break;
        const alreadyDone = readyProject.publishRecords.some(
          (r) => r.platform === platform && r.status === 'SUCCESS'
        );
        if (alreadyDone) continue;

        const res = await publishProjectToPlatform({
          projectId: readyProject.id,
          platform,
          mode: cfg.publishMode,
        });
        if (res.status === 'SUCCESS') published++;
      }
    } finally {
      this.isPublishingBatch = false;
    }

    return { published };
  }

  updateConfig(patch: Partial<ScheduleConfig>): ScheduleConfig {
    const updated = store.updateSchedule(patch);
    this.reload();
    return updated;
  }
}

export const schedulerService = new SchedulerService();
