import fs from 'fs';
import type { VideoProject } from '../../../shared/types';
import { store } from '../../store/db';
import {
  PLATFORM_URLS,
  isPlatformLoggedIn,
  launchPlatformContext,
  waitForHumanVerificationIfNeeded,
} from './browserManager';

export async function publishToDouyin(params: {
  project: VideoProject;
  mode: 'draft' | 'publish';
  onStatus: (status: 'UPLOADING' | 'NEEDS_HUMAN', message: string) => void;
}): Promise<{ success: boolean; message: string }> {
  const videoPath = params.project.outputs.verticalVideoPath || params.project.outputs.horizontalVideoPath;
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('找不到可上传的抖音成片文件，请先完成视频渲染');
  }

  const ctx = await launchPlatformContext('douyin');
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    params.onStatus('UPLOADING', '正在打开抖音创作者上传页面...');
    await page.goto(PLATFORM_URLS.douyin.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await page.waitForTimeout(3000);

    if (!(await isPlatformLoggedIn(page, 'douyin'))) {
      store.updateAccount('douyin', { loggedIn: false });
      params.onStatus('NEEDS_HUMAN', '抖音登录态已过期，请在浏览器窗口中扫码登录...');
      const deadline = Date.now() + 180_000;
      while (Date.now() < deadline && !(await isPlatformLoggedIn(page, 'douyin'))) {
        await page.waitForTimeout(2500);
      }
      if (!(await isPlatformLoggedIn(page, 'douyin'))) {
        throw new Error('抖音未完成登录');
      }
      store.updateAccount('douyin', { loggedIn: true });
      await page.goto(PLATFORM_URLS.douyin.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await page.waitForTimeout(2500);
    }

    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    // 上传视频文件
    params.onStatus('UPLOADING', '正在上传 9:16 竖屏视频至抖音...');
    const fileInput = page.locator('input[type="file"][accept*="video"], input[type="file"]').first();
    await fileInput.waitFor({ state: 'attached', timeout: 25000 });
    await fileInput.setInputFiles(videoPath);

    // 等待视频上传与表单加载
    await page.waitForTimeout(6000);
    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    // 填写标题与话题标签
    params.onStatus('UPLOADING', '正在填充抖音标题与热门话题标签...');
    const titleInput = page
      .locator('input[placeholder*="标题"], input[placeholder*="填写作品标题"]')
      .first();
    if ((await titleInput.count()) > 0) {
      await titleInput.fill(params.project.storyboard.title.slice(0, 30));
    }

    const descEditor = page.locator('.zone-container, div[contenteditable="true"]').first();
    if ((await descEditor.count()) > 0) {
      await descEditor.click();
      const hashtags = params.project.storyboard.tags
        .slice(0, 5)
        .map((t) => `#${t.replace(/^#/, '')}`)
        .join(' ');
      await page.keyboard.type(`${params.project.storyboard.summary.slice(0, 80)} ${hashtags}`);
    }

    // 等待转码进度稳定
    await page.waitForTimeout(5000);
    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    if (params.mode === 'draft') {
      const draftBtn = page.getByRole('button', { name: /存草稿|保存草稿/ }).first();
      if ((await draftBtn.count()) > 0) {
        await draftBtn.click();
        await page.waitForTimeout(3000);
        return { success: true, message: '已自动上传并保存至抖音草稿箱，可随时人工复核发布' };
      }
      return { success: true, message: '视频与文案已填入抖音发布页（未找到草稿按钮，请确认后手动保存）' };
    }

    const publishBtn = page.getByRole('button', { name: /^发布$/ }).first();
    if ((await publishBtn.count()) > 0) {
      await publishBtn.click();
      await page.waitForTimeout(4000);
      await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));
      return { success: true, message: '已提交发布至抖音创作者平台' };
    }

    throw new Error('未定位到抖音发布按钮，可能页面结构更新或视频仍在转码中');
  } finally {
    await ctx.close().catch(() => {});
  }
}
