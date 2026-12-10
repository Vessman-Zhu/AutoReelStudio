import fs from 'fs';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import type { PlatformId } from '../../../shared/types';
import { detectSystemBrowser, store } from '../../store/db';

const PLATFORM_URLS: Record<PlatformId, { home: string; upload: string; loginIndicators: string[] }> = {
  douyin: {
    home: 'https://creator.douyin.com/creator-micro/home',
    upload: 'https://creator.douyin.com/creator-micro/content/upload',
    loginIndicators: ['发布视频', '作品管理', '首页', '创作者服务平台'],
  },
  bilibili: {
    home: 'https://member.bilibili.com/platform/home',
    upload: 'https://member.bilibili.com/platform/upload/video/frame',
    loginIndicators: ['投稿', '内容管理', '数据中心', '创作首页'],
  },
};

export function resolveBrowserExecutable(): string {
  const configured = store.getSettings().browserExecutablePath;
  if (configured && fs.existsSync(configured)) return configured;
  const detected = detectSystemBrowser();
  if (detected) {
    store.updateSettings({ browserExecutablePath: detected });
    return detected;
  }
  throw new Error('未检测到 Chrome 或 Edge 浏览器，请在系统设置中指定浏览器路径');
}

export async function launchPlatformContext(platform: PlatformId): Promise<BrowserContext> {
  const account = store.getAccount(platform);
  fs.mkdirSync(account.profileDir, { recursive: true });
  const executablePath = resolveBrowserExecutable();

  return chromium.launchPersistentContext(account.profileDir, {
    executablePath,
    headless: false,
    viewport: { width: 1280, height: 860 },
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
}

export async function isPlatformLoggedIn(page: Page, platform: PlatformId): Promise<boolean> {
  const url = page.url();
  if (platform === 'douyin') {
    if (url.includes('login') || url.includes('passport')) return false;
    const text = await page.textContent('body').catch(() => '');
    return Boolean(text && !text.includes('扫码登录') && PLATFORM_URLS.douyin.loginIndicators.some((k) => text.includes(k)));
  }
  if (url.includes('passport.bilibili.com') || url.includes('login')) return false;
  const text = await page.textContent('body').catch(() => '');
  return Boolean(text && PLATFORM_URLS.bilibili.loginIndicators.some((k) => text.includes(k)));
}

/**
 * 检测是否出现验证码/滑块/短信校验。
 * 严格遵守合规原则：绝不自动绕过或破解验证码，发现后暂停并交由用户手动处理。
 */
export async function detectVerificationChallenge(page: Page): Promise<boolean> {
  try {
    const bodyText = (await page.textContent('body')) ?? '';
    const keywords = ['滑动拼图', '安全验证', '短信验证', '验证码', '拖动滑块', '请完成验证', '人机验证'];
    if (keywords.some((k) => bodyText.includes(k))) {
      return true;
    }
    const captchaSelectors = [
      'iframe[src*="captcha"]',
      '.secsdk-captcha-drag-wrapper',
      '.geetest_panel',
      '#captcha_container',
    ];
    for (const sel of captchaSelectors) {
      if ((await page.locator(sel).count()) > 0) return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export async function waitForHumanVerificationIfNeeded(
  page: Page,
  onNeedsHuman: (msg: string) => void
): Promise<void> {
  if (!(await detectVerificationChallenge(page))) return;

  await page.bringToFront().catch(() => {});
  onNeedsHuman('检测到平台安全验证/验证码，请在弹出的浏览器窗口中手动完成后程序将自动继续...');

  const maxWaitMs = 180_000;
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    await page.waitForTimeout(2000);
    if (!(await detectVerificationChallenge(page))) {
      return;
    }
  }
  throw new Error('等待人工安全验证超时，请稍后重试');
}

export async function openPlatformLogin(platform: PlatformId): Promise<{ loggedIn: boolean; message: string }> {
  const ctx = await launchPlatformContext(platform);
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto(PLATFORM_URLS[platform].home, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);

    if (await isPlatformLoggedIn(page, platform)) {
      store.updateAccount(platform, { loggedIn: true });
      await ctx.close();
      return { loggedIn: true, message: '账号已处于登录状态' };
    }

    // 等待用户扫码登录（最长 3 分钟，或用户主动关闭浏览器窗口）
    const deadline = Date.now() + 180_000;
    let loggedIn = false;
    while (Date.now() < deadline && !page.isClosed()) {
      await page.waitForTimeout(2500);
      if (await isPlatformLoggedIn(page, platform)) {
        loggedIn = true;
        break;
      }
    }

    store.updateAccount(platform, { loggedIn });
    await ctx.close().catch(() => {});
    return {
      loggedIn,
      message: loggedIn ? '扫码登录成功，登录态已安全保存到本地' : '未检测到登录完成，请重新扫码',
    };
  } catch (err) {
    await ctx.close().catch(() => {});
    const msg = err instanceof Error ? err.message : String(err);
    return { loggedIn: false, message: `打开登录窗口失败: ${msg}` };
  }
}

export { PLATFORM_URLS };
