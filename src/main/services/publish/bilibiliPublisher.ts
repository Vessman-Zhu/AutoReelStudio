import fs from 'fs';
import type { VideoProject } from '../../../shared/types';
import { store } from '../../store/db';
import {
  PLATFORM_URLS,
  isPlatformLoggedIn,
  launchPlatformContext,
  waitForHumanVerificationIfNeeded,
} from './browserManager';

export async function publishToBilibili(params: {
  project: VideoProject;
  mode: 'draft' | 'publish';
  onStatus: (status: 'UPLOADING' | 'NEEDS_HUMAN', message: string) => void;
}): Promise<{ success: boolean; message: string }> {
  const videoPath = params.project.outputs.horizontalVideoPath || params.project.outputs.verticalVideoPath;
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('找不到可上传的 B 站成片文件，请先完成视频渲染');
  }

  const ctx = await launchPlatformContext('bilibili');
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    params.onStatus('UPLOADING', '正在打开 B 站创作中心投稿页...');
    await page.goto(PLATFORM_URLS.bilibili.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await page.waitForTimeout(3000);

    if (!(await isPlatformLoggedIn(page, 'bilibili'))) {
      store.updateAccount('bilibili', { loggedIn: false });
      params.onStatus('NEEDS_HUMAN', 'B 站登录态已过期，请在浏览器窗口中扫码登录...');
      const deadline = Date.now() + 180_000;
      while (Date.now() < deadline && !(await isPlatformLoggedIn(page, 'bilibili'))) {
        await page.waitForTimeout(2500);
      }
      if (!(await isPlatformLoggedIn(page, 'bilibili'))) {
        throw new Error('B 站未完成登录');
      }
      store.updateAccount('bilibili', { loggedIn: true });
      await page.goto(PLATFORM_URLS.bilibili.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await page.waitForTimeout(2500);
    }

    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    // 上传视频（兼容 iframe 内嵌或直接挂载的上传控件）
    params.onStatus('UPLOADING', '正在上传 16:9 横屏视频至 B 站...');
    const targetFrame = page.frames().find((f) => f.url().includes('video/frame')) ?? page.mainFrame();
    const fileInput = targetFrame.locator('input[type="file"][accept*="video"], input[type="file"]').first();
    await fileInput.waitFor({ state: 'attached', timeout: 25000 });
    await fileInput.setInputFiles(videoPath);

    await page.waitForTimeout(6000);
    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    // 填写标题
    params.onStatus('UPLOADING', '正在填充 B 站标题、简介与标签...');
    const titleInput = targetFrame.locator('input[placeholder*="标题"], input.input-val').first();
    if ((await titleInput.count()) > 0) {
      await titleInput.fill(params.project.storyboard.title.slice(0, 75));
    }

    // 填写标签
    const tagInput = targetFrame.locator('input[placeholder*="回车"], input[placeholder*="标签"]').first();
    if ((await tagInput.count()) > 0) {
      for (const tag of params.project.storyboard.tags.slice(0, 5)) {
        await tagInput.fill(tag.replace(/^#/, ''));
        await tagInput.press('Enter');
        await page.waitForTimeout(300);
      }
    }

    // 填写简介
    const descBox = targetFrame.locator('textarea, .ql-editor').first();
    if ((await descBox.count()) > 0) {
      await descBox.click();
      await page.keyboard.type(params.project.storyboard.summary.slice(0, 200));
    }

    await page.waitForTimeout(4000);
    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    if (params.mode === 'draft') {
      const draftBtn = targetFrame.locator('button:has-text("存草稿"), span:has-text("存草稿")').first();
      if ((await draftBtn.count()) > 0) {
        await draftBtn.click();
        await page.waitForTimeout(3000);
        return { success: true, message: '已自动上传并保存至 B 站草稿箱' };
      }
      return { success: true, message: '视频与信息已填入 B 站投稿页（请确认后手动存草稿）' };
    }

    const submitBtn = targetFrame.locator('button:has-text("立即投稿"), span:has-text("立即投稿")').first();
    if ((await submitBtn.count()) > 0) {
      await submitBtn.click();
      await page.waitForTimeout(4000);
      await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));
      return { success: true, message: '已提交投稿至 B 站创作中心' };
    }

    throw new Error('未定位到 B 站投稿按钮，可能视频仍在上传或页面结构有变化');
  } finally {
    await ctx.close().catch(() => {});
  }
}
