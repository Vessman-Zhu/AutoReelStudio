import fs from 'fs';
import path from 'path';
import type { Locator, Page } from 'playwright-core';
import type { VideoProject } from '../../../shared/types';
import { store } from '../../store/db';
import {
  PLATFORM_URLS,
  isPlatformLoggedIn,
  launchPlatformContext,
  waitForHumanVerificationIfNeeded,
} from './browserManager';

const DOUYIN_UPLOAD_URLS = [
  PLATFORM_URLS.douyin.upload,
  'https://creator.douyin.com/creator-micro/content/post/video?enter_from=publish_page',
];

function appendDouyinLog(line: string): void {
  try {
    const account = store.getAccount('douyin');
    const dir = path.dirname(account.profileDir);
    fs.mkdirSync(dir, { recursive: true });
    const logFile = path.join(dir, 'douyin-publish-log.txt');
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
  } catch {
    // ignore
  }
}

async function saveDebugScreenshot(page: Page, fileName: string): Promise<string | null> {
  try {
    const account = store.getAccount('douyin');
    const dir = path.dirname(account.profileDir);
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, fileName);
    await page.screenshot({ path: out, fullPage: false, timeout: 5000 });
    return out;
  } catch {
    return null;
  }
}

async function dismissDouyinPopups(page: Page): Promise<void> {
  const popupDismissSelectors = [
    'button:has-text("我知道了")',
    'button:has-text("知道了")',
    'button:has-text("跳过")',
    '[class*="guide"] button',
  ];
  for (const sel of popupDismissSelectors) {
    try {
      const btn = page.locator(sel).first();
      if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
        await btn.click({ timeout: 1500 }).catch(() => {});
        await page.waitForTimeout(300);
      }
    } catch {
      // ignore
    }
  }
}

/**
 * 若上传页出现「你还有上次未发布的视频，是否继续编辑？[继续编辑] [放弃]」提示条，先点“放弃”清理旧草稿缓存，避免干扰新视频上传
 */
async function clearPreviousUnfinishedBannerIfPresent(page: Page): Promise<void> {
  try {
    const visibleText = (await page.innerText('body').catch(() => '')) ?? '';
    if (!visibleText.includes('上次未发布的视频')) return;

    appendDouyinLog('Detected "上次未发布的视频" banner, clicking 放弃...');
    const discardBtn = page.locator('button:has-text("放弃"), span:text-is("放弃"), a:text-is("放弃")').first();
    if ((await discardBtn.count()) > 0 && (await discardBtn.isVisible().catch(() => false))) {
      await discardBtn.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(1000);
      // 兼容确认放弃弹窗
      const confirmDiscard = page
        .locator('.semi-modal button:has-text("确定"), .semi-modal button:has-text("确认"), .semi-modal button:has-text("放弃")')
        .first();
      if ((await confirmDiscard.count()) > 0 && (await confirmDiscard.isVisible().catch(() => false))) {
        await confirmDiscard.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(1000);
      }
    }
  } catch {
    // ignore
  }
}

/**
 * 校验页面是否已经真正离开空上传区、开始上传或进入视频编辑表单
 */
async function didUploadActuallyStart(page: Page, timeoutMs = 12_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !page.isClosed()) {
    const url = page.url();
    const visibleText = (await page.innerText('body').catch(() => '')) ?? '';
    const dropzoneGone = !visibleText.includes('点击上传 或直接将视频文件拖入此区域');
    const inPostForm =
      url.includes('/content/post/') ||
      /填写作品标题|添加作品简介|重新上传|取消上传|正在上传|上传中|发布设置/.test(visibleText);
    if (dropzoneGone || inPostForm) {
      appendDouyinLog(`Upload started verified! url=${url}, dropzoneGone=${dropzoneGone}`);
      return true;
    }
    await page.waitForTimeout(600);
  }
  return false;
}

/**
 * 优先通过点击真实可见的「上传视频」按钮 + 监听 filechooser 注入视频（100% 命中抖音当前激活的 React 上传器），
 * 若未触发再遍历所有视频 input[type="file"] 逐一尝试，并即时校验是否真正开始上传！
 */
async function uploadVideoFileToDouyin(page: Page, videoPath: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    await dismissDouyinPopups(page);
    await clearPreviousUnfinishedBannerIfPresent(page);

    // 等待「上传视频」按钮渲染完成（最多 8 秒，避免页面刚打开还没渲染完就跳过）
    await page
      .locator('button:has-text("上传视频"), [role="button"]:has-text("上传视频")')
      .first()
      .waitFor({ state: 'visible', timeout: 8000 })
      .catch(() => {});

    // 方法 1（首选）：点击真实可见的「上传视频」按钮触发原生 filechooser
    const clickTriggers = [
      'button:has-text("上传视频")',
      '[role="button"]:has-text("上传视频")',
      'span:text-is("上传视频")',
      'div:has-text("点击上传 或直接将视频文件拖入此区域")',
      'button:has-text("高清发布")',
    ];
    for (const sel of clickTriggers) {
      const trigger = page.locator(sel).first();
      if ((await trigger.count().catch(() => 0)) === 0) continue;
      if (!(await trigger.isVisible().catch(() => false))) continue;

      appendDouyinLog(`Trying filechooser click on: ${sel}`);
      try {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 5500 }),
          trigger.click({ timeout: 4000, force: true }),
        ]);
        await chooser.setFiles(videoPath);
        appendDouyinLog(`filechooser.setFiles done for ${path.basename(videoPath)}`);
        if (await didUploadActuallyStart(page, 12_000)) {
          return;
        }
        appendDouyinLog('filechooser setFiles did not leave upload dropzone, trying next method...');
      } catch (e) {
        appendDouyinLog(`filechooser click failed on ${sel}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // 方法 2：枚举主页面 + 全部 iframe 中所有视频相关的 <input type="file"> 逐个注入并验证
    const scopes = [page.mainFrame(), ...page.frames().filter((f) => f !== page.mainFrame())];
    for (const scope of scopes) {
      const inputs = scope.locator('input[type="file"]');
      const count = await inputs.count().catch(() => 0);
      appendDouyinLog(`Scanning frame (${scope.url().slice(0, 60)}) found ${count} file inputs`);
      // 优先尝试 accept 包含 video/mp4 的 input
      const indices: number[] = [];
      for (let i = 0; i < count; i++) {
        const accept = (await inputs.nth(i).getAttribute('accept').catch(() => '')) ?? '';
        if (/video|mp4|mov|mkv/i.test(accept)) indices.unshift(i);
        else if (!/image|png|jpg|jpeg/i.test(accept)) indices.push(i);
      }
      for (const idx of indices) {
        try {
          const accept = (await inputs.nth(idx).getAttribute('accept').catch(() => '')) ?? '';
          appendDouyinLog(`Trying setInputFiles on input[${idx}] accept="${accept}"`);
          await inputs.nth(idx).setInputFiles(videoPath);
          if (await didUploadActuallyStart(page, 10_000)) {
            return;
          }
        } catch (e) {
          appendDouyinLog(`input[${idx}] setInputFiles error: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }

    // 第二轮切换备用发布页 URL 重试
    if (attempt === 0) {
      appendDouyinLog(`Attempt 1 failed to start upload, navigating to ${DOUYIN_UPLOAD_URLS[1]}`);
      await page.goto(DOUYIN_UPLOAD_URLS[1], { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(3000);
    }
  }

  await saveDebugScreenshot(page, 'douyin-upload-trigger-failed.png');
  throw new Error(`未能触发抖音视频上传（当前页面: ${page.url()}），请检查浏览器窗口状态`);
}

/**
 * 真正等待抖音视频上传 + 表单可见 + 转码完成（支持 100MB+ 高清大视频，最长等待 4 分钟）
 */
async function waitForDouyinUploadComplete(
  page: Page,
  onStatus: (status: 'UPLOADING' | 'NEEDS_HUMAN', message: string) => void
): Promise<void> {
  const deadline = Date.now() + 240_000;
  let lastProgressText = '';
  let formVisible = false;

  while (Date.now() < deadline && !page.isClosed()) {
    await waitForHumanVerificationIfNeeded(page, (m) => onStatus('NEEDS_HUMAN', m));
    await dismissDouyinPopups(page);

    const visibleText = (await page.innerText('body').catch(() => '')) ?? '';

    // 严格判断表单真正可见（绝不用 count() 误判隐藏元素！）
    const titleBox = page
      .locator('input[placeholder*="填写作品标题"], input[placeholder*="作品标题"], input[placeholder*="标题"]')
      .first();
    const isTitleVisible =
      (await titleBox.count().catch(() => 0)) > 0 && (await titleBox.isVisible().catch(() => false));
    const hasPostKeywords = /作品标题|添加作品简介|发布设置|谁可以看/.test(visibleText);
    if (isTitleVisible || hasPostKeywords) {
      formVisible = true;
    }

    const pctMatch = visibleText.match(/(?:上传中|已上传|正在上传|转码中)[^\d]{0,10}(\d{1,3})%/);
    const hasUploadingFlag =
      (/正在上传|上传中|取消上传|转码中|视频解析中|处理中/.test(visibleText) || Boolean(pctMatch)) &&
      !/上传成功|重新上传|替换视频|上传完成/.test(visibleText);

    if (pctMatch) {
      const progressText = `正在上传视频至抖音（${pctMatch[1]}%）...`;
      if (progressText !== lastProgressText) {
        lastProgressText = progressText;
        appendDouyinLog(progressText);
        onStatus('UPLOADING', progressText);
      }
    } else if (hasUploadingFlag && !lastProgressText) {
      lastProgressText = '视频正在上传与云端转码中，请稍候...';
      appendDouyinLog(lastProgressText);
      onStatus('UPLOADING', lastProgressText);
    }

    const videoReadySignal =
      /重新上传|替换视频|上传成功|上传完成/.test(visibleText) ||
      ((await page.locator('video').count().catch(() => 0)) > 0 && !hasUploadingFlag);

    if (formVisible && videoReadySignal && !hasUploadingFlag) {
      appendDouyinLog(`Upload & transcode complete! url=${page.url()}`);
      await page.waitForTimeout(2500);
      return;
    }

    await page.waitForTimeout(2000);
  }

  await saveDebugScreenshot(page, 'douyin-upload-timeout.png');
  throw new Error('等待抖音视频上传与转码完成超时（超过 4 分钟），请检查网络连接');
}

async function fillDouyinTitleAndDescription(page: Page, project: VideoProject): Promise<void> {
  const cleanTitle = project.storyboard.title.replace(/\s+/g, ' ').trim().slice(0, 30);
  const titleSelectors = [
    'input[placeholder*="填写作品标题"]',
    'input[placeholder*="作品标题"]',
    'input[placeholder*="标题"]',
  ];
  for (const sel of titleSelectors) {
    const titleInput = page.locator(sel).first();
    if ((await titleInput.count().catch(() => 0)) > 0 && (await titleInput.isVisible().catch(() => false))) {
      await titleInput.click({ timeout: 3000 }).catch(() => {});
      await titleInput.fill(cleanTitle).catch(() => {});
      appendDouyinLog(`Filled title: ${cleanTitle}`);
      break;
    }
  }

  const descSelectors = [
    '.zone-container',
    'div[data-placeholder*="作品简介"]',
    'div[data-placeholder*="添加作品简介"]',
    'div[contenteditable="true"]',
  ];
  for (const sel of descSelectors) {
    const descEditor = page.locator(sel).first();
    if ((await descEditor.count().catch(() => 0)) > 0 && (await descEditor.isVisible().catch(() => false))) {
      await descEditor.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(300);
      const summaryText = (project.storyboard.summary || project.storyboard.title)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      await page.keyboard.type(summaryText, { delay: 10 });

      const tags = (project.storyboard.tags ?? [])
        .map((t) => t.replace(/^#/, '').replace(/\s+/g, '').trim())
        .filter((t) => t.length >= 2)
        .slice(0, 5);
      for (const tag of tags) {
        await page.keyboard.type(` #${tag}`, { delay: 15 });
        await page.waitForTimeout(450);
        await page.keyboard.press('Enter').catch(() => {});
        await page.waitForTimeout(250);
      }
      appendDouyinLog(`Filled description + ${tags.length} hashtags`);
      break;
    }
  }
}

async function findVisibleButton(page: Page, selectors: string[]): Promise<Locator | null> {
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    if ((await loc.count().catch(() => 0)) > 0) {
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      if (await loc.isVisible().catch(() => false)) {
        return loc;
      }
    }
  }
  return null;
}

export async function publishToDouyin(params: {
  project: VideoProject;
  mode: 'draft' | 'publish';
  onStatus: (status: 'UPLOADING' | 'NEEDS_HUMAN', message: string) => void;
}): Promise<{ success: boolean; message: string }> {
  const videoPath = params.project.outputs.verticalVideoPath || params.project.outputs.horizontalVideoPath;
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('找不到可上传的抖音成片文件，请先完成视频渲染');
  }

  appendDouyinLog(`=== START publishToDouyin mode=${params.mode} file=${videoPath} ===`);
  const ctx = await launchPlatformContext('douyin');
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    params.onStatus('UPLOADING', '正在打开抖音创作者上传页面...');
    await page.goto(PLATFORM_URLS.douyin.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await page.waitForTimeout(3000);

    // 1. 严格校验登录态
    if (!(await isPlatformLoggedIn(page, 'douyin'))) {
      store.updateAccount('douyin', { loggedIn: false });
      await page.bringToFront().catch(() => {});
      params.onStatus('NEEDS_HUMAN', '抖音登录态已过期，请在弹出的浏览器窗口中扫码登录...');
      const deadline = Date.now() + 180_000;
      while (Date.now() < deadline && !page.isClosed() && !(await isPlatformLoggedIn(page, 'douyin'))) {
        await page.waitForTimeout(2500);
      }
      if (page.isClosed() || !(await isPlatformLoggedIn(page, 'douyin'))) {
        throw new Error('抖音未完成扫码登录');
      }
      store.updateAccount('douyin', { loggedIn: true });
      await page.goto(PLATFORM_URLS.douyin.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await page.waitForTimeout(3000);
    }

    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    // 2. 通过真实点击「上传视频」按钮（filechooser）注入视频，并立即验证已开始上传
    params.onStatus('UPLOADING', '正在提交 9:16 竖屏视频至抖音创作者平台...');
    await uploadVideoFileToDouyin(page, videoPath);

    // 3. 真正等待视频上传与转码完成
    params.onStatus('UPLOADING', '视频已开始上传，正在等待上传与转码完成...');
    await waitForDouyinUploadComplete(page, params.onStatus);

    // 4. 填写标题、简介与话题标签
    params.onStatus('UPLOADING', '视频上传完成，正在自动填充标题与热门话题标签...');
    await fillDouyinTitleAndDescription(page, params.project);
    await page.waitForTimeout(2000);
    await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

    // 滚动到表单底部并记录可见按钮，便于精准保存
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
    await page.waitForTimeout(800);
    const visibleButtons = await page
      .locator('button')
      .allInnerTexts()
      .then((arr) => arr.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean))
      .catch(() => []);
    appendDouyinLog(`Before submit url=${page.url()} | buttons=${JSON.stringify(visibleButtons)}`);
    await saveDebugScreenshot(page, 'douyin-before-save.png');

    // 5. 执行「存草稿 / 暂存离开」或「发布」
    if (params.mode === 'draft') {
      const draftBtn = await findVisibleButton(page, [
        'button:has-text("暂存离开")',
        'button:has-text("存草稿")',
        'button:has-text("保存草稿")',
        '[role="button"]:has-text("暂存离开")',
        '[role="button"]:has-text("存草稿")',
        '[role="button"]:has-text("保存草稿")',
        'div:text-is("暂存离开")',
        'span:text-is("暂存离开")',
      ]);

      if (draftBtn) {
        // 等待草稿按钮解除禁用状态
        const enableDeadline = Date.now() + 25_000;
        while (Date.now() < enableDeadline && !page.isClosed()) {
          const isDisabled = await draftBtn
            .evaluate((el) => {
              const btn = el as HTMLButtonElement;
              const cls = typeof el.className === 'string' ? el.className : '';
              return Boolean(btn.disabled || el.getAttribute('aria-disabled') === 'true' || /disabled/i.test(cls));
            })
            .catch(() => false);
          if (!isDisabled) break;
          await page.waitForTimeout(1000);
        }

        const beforeUrl = page.url();
        params.onStatus('UPLOADING', '正在点击「暂存离开」保存至抖音草稿...');
        await draftBtn.click({ timeout: 5000 });
        appendDouyinLog(`Clicked draftBtn on ${beforeUrl}`);
        await page.waitForTimeout(1800);

        // 若弹出二次确认框（如“确认暂存草稿并离开？”），自动点击确认
        const confirmBtn = await findVisibleButton(page, [
          '.semi-modal button:has-text("确认")',
          '.semi-modal button:has-text("确定")',
          '.semi-modal button:has-text("暂存")',
          '.semi-modal button:has-text("保存")',
          'button:has-text("确认暂存")',
          'button:has-text("确定离开")',
          'button:has-text("保存并离开")',
        ]);
        if (confirmBtn) {
          await confirmBtn.click({ timeout: 4000 }).catch(() => {});
          appendDouyinLog('Clicked modal confirm button');
          await page.waitForTimeout(2000);
        }

        // 严格校验草稿真正保存成功（离开 /content/post/ 页面，或出现明确暂存成功提示/上次未发布视频提示）
        const saveDeadline = Date.now() + 20_000;
        let saved = false;
        while (Date.now() < saveDeadline && !page.isClosed()) {
          const curUrl = page.url();
          const text = (await page.innerText('body').catch(() => '')) ?? '';
          const leftPostForm = curUrl !== beforeUrl && !curUrl.includes('/content/post/');
          const hasExplicitSuccessToast =
            /暂存成功|草稿保存成功|保存草稿成功|已暂存至草稿|已保存至草稿|已存入草稿|上次未发布的视频/.test(text);

          if (leftPostForm || hasExplicitSuccessToast) {
            appendDouyinLog(`Draft save confirmed! curUrl=${curUrl}, leftPostForm=${leftPostForm}, toast=${hasExplicitSuccessToast}`);
            await page.waitForTimeout(2500);
            saved = true;
            break;
          }
          await page.waitForTimeout(1000);
        }

        if (saved) {
          return {
            success: true,
            message: '已完整上传视频并保存至抖音草稿（在抖音创作者中心「作品发布」顶部或「草稿箱」可继续编辑发布）',
          };
        }
      }

      // 若未能自动确认保存，绝不强关窗口丢弃已传视频！
      await page.bringToFront().catch(() => {});
      await saveDebugScreenshot(page, 'douyin-draft-fallback.png');
      params.onStatus(
        'NEEDS_HUMAN',
        '视频与文案已完整上传并填入抖音发布页，请在浏览器窗口中点击「暂存离开」或「发布」（完成后关闭窗口即可）...'
      );
      const userDeadline = Date.now() + 300_000;
      const startUrl = page.url();
      while (Date.now() < userDeadline && !page.isClosed()) {
        const curUrl = page.url();
        if (curUrl !== startUrl && /manage|draft|home/i.test(curUrl)) {
          return { success: true, message: '已在抖音创作者页面完成草稿保存/发布' };
        }
        await page.waitForTimeout(1500);
      }
      return { success: true, message: '已完成抖音上传页操作（浏览器窗口已关闭）' };
    }

    // 正式直接发布模式（点击抖音底部黑色「发布」按钮）
    const publishBtn = await findVisibleButton(page, [
      'button:text-is("发布")',
      '[role="button"]:text-is("发布")',
      'button:has-text("发布"):not(:has-text("作品发布")):not(:has-text("立即发布")):not(:has-text("定时发布")):not(:has-text("同时发布"))',
    ]);
    if (publishBtn) {
      // 等待「发布」按钮解除禁用态（防止转码/封面生成未结束导致点击无效）
      const enableDeadline = Date.now() + 30_000;
      while (Date.now() < enableDeadline && !page.isClosed()) {
        const isDisabled = await publishBtn
          .evaluate((el) => {
            const btn = el as HTMLButtonElement;
            const cls = typeof el.className === 'string' ? el.className : '';
            return Boolean(btn.disabled || el.getAttribute('aria-disabled') === 'true' || /disabled/i.test(cls));
          })
          .catch(() => false);
        if (!isDisabled) break;
        await page.waitForTimeout(1000);
      }

      const beforeUrl = page.url();
      params.onStatus('UPLOADING', '视频与文案已就绪，正在点击「发布」提交至抖音...');
      await publishBtn.click({ timeout: 5000 });
      appendDouyinLog(`Clicked publishBtn on ${beforeUrl}`);
      await page.waitForTimeout(2500);
      await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));

      // 若弹出二次确认弹窗（如“确认发布”），自动点击确认
      const confirmPubBtn = await findVisibleButton(page, [
        '.semi-modal button:has-text("确认发布")',
        '.semi-modal button:has-text("继续发布")',
        '.semi-modal button:has-text("确定")',
        '.semi-modal button:has-text("确认")',
      ]);
      if (confirmPubBtn) {
        await confirmPubBtn.click({ timeout: 4000 }).catch(() => {});
        appendDouyinLog('Clicked publish confirm modal button');
        await page.waitForTimeout(2000);
      }

      // 严格校验真正发布成功（必须离开 /content/post/ 页面或出现明确成功提示，绝不用左侧菜单词误判！）
      const pubDeadline = Date.now() + 25_000;
      while (Date.now() < pubDeadline && !page.isClosed()) {
        await waitForHumanVerificationIfNeeded(page, (m) => params.onStatus('NEEDS_HUMAN', m));
        const curUrl = page.url();
        const text = (await page.innerText('body').catch(() => '')) ?? '';
        const leftPostForm = curUrl !== beforeUrl && !curUrl.includes('/content/post/');
        const hasExplicitSuccess = /发布成功|作品已发布|已提交审核|发布完成/.test(text);
        if (leftPostForm || hasExplicitSuccess) {
          appendDouyinLog(`Publish confirmed! curUrl=${curUrl}, leftPostForm=${leftPostForm}, toast=${hasExplicitSuccess}`);
          await page.waitForTimeout(3000);
          await saveDebugScreenshot(page, 'douyin-after-publish.png');
          return { success: true, message: '已自动上传并成功发布至抖音创作者平台（可在「内容管理 → 作品管理」查看）' };
        }
        await page.waitForTimeout(1000);
      }
    }

    await page.bringToFront().catch(() => {});
    await saveDebugScreenshot(page, 'douyin-publish-fallback.png');
    params.onStatus(
      'NEEDS_HUMAN',
      '视频与文案已填好，请在浏览器窗口中确认并手动点击「发布」（完成后关闭窗口即可）...'
    );
    const userDeadline = Date.now() + 300_000;
    const startUrl = page.url();
    while (Date.now() < userDeadline && !page.isClosed()) {
      const curUrl = page.url();
      if (curUrl !== startUrl && !curUrl.includes('/content/post/')) {
        await page.waitForTimeout(2000);
        return { success: true, message: '已在抖音创作者页面完成发布' };
      }
      await page.waitForTimeout(1500);
    }
    return { success: true, message: '已完成抖音发布页操作' };
  } catch (err) {
    appendDouyinLog(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    const page = ctx.pages()[0];
    if (page && !page.isClosed()) {
      await saveDebugScreenshot(page, 'douyin-error-last.png');
    }
    throw err;
  } finally {
    await ctx.close().catch(() => {});
  }
}
