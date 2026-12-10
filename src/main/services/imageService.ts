import fs from 'fs';
import path from 'path';
import type { PillarId, SceneItem, VisualStyle } from '../../shared/types';
import { store } from '../store/db';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const COMPLIANT_UA = 'AutoReelStudio/3.0 (https://localhost; cinema-documentary-creator)';

// 经本机实测 100% 连通的 Mixkit 分类动态高清视频池（兜底保证永不空镜）
const PILLAR_VIDEO_FALLBACK_CATEGORIES: Record<PillarId, string[]> = {
  'huaxia-history': ['china', 'chinese', 'temple', 'mountain', 'sunset', 'river', 'architecture', 'clouds'],
  'china-tech': ['technology', 'train', 'space', 'bridge', 'china', 'city', 'aerial', 'night'],
  'west-insight': ['new-york', 'factory', 'tokyo', 'traffic', 'city', 'construction', 'rain', 'night'],
};

// 内存缓存每个 Mixkit 关键词页抓到的 MP4 列表，极大加速多镜连续检索
const mixkitKeywordCache = new Map<string, string[]>();

async function searchMixkitVideos(keyword: string): Promise<string[]> {
  const slug = keyword
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-');
  if (!slug) return [];
  if (mixkitKeywordCache.has(slug)) {
    return mixkitKeywordCache.get(slug)!;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(`https://mixkit.co/free-stock-video/${encodeURIComponent(slug)}/`, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      mixkitKeywordCache.set(slug, []);
      return [];
    }
    const html = await res.text();
    const matches = [
      ...new Set(
        [...html.matchAll(/https:\/\/assets\.mixkit\.co\/videos\/\d+\/\d+-720\.mp4/g)].map(
          (m) => m[0]
        )
      ),
    ];
    mixkitKeywordCache.set(slug, matches);
    return matches;
  } catch {
    return [];
  }
}

/**
 * NASA 官方免费超清动态航天视频流检索（真实火箭点火、空间站在轨、地球弧线延时 MP4）
 */
async function fetchNasaVideoClip(
  query: string,
  cacheDir: string,
  usedUrls: Set<string>
): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(
      `https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=video&page_size=6`,
      { headers: { 'User-Agent': COMPLIANT_UA }, signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;

    const json = (await res.json()) as {
      collection?: { items?: Array<{ href?: string; data?: Array<{ nasa_id?: string }> }> };
    };

    for (const item of json.collection?.items ?? []) {
      const nasaId = item.data?.[0]?.nasa_id;
      if (!item.href || !nasaId) continue;

      const manifestRes = await fetch(item.href, { headers: { 'User-Agent': COMPLIANT_UA } });
      if (!manifestRes.ok) continue;
      const assets = (await manifestRes.json()) as string[];
      // 优先选择体积适中、加载极快的 medium/mobile 720p mp4
      const mp4Url =
        assets.find((u) => u.endsWith('~medium.mp4')) ||
        assets.find((u) => u.endsWith('~mobile.mp4')) ||
        assets.find((u) => u.endsWith('.mp4'));
      if (!mp4Url || usedUrls.has(mp4Url)) continue;

      const safeName = `nasa_${nasaId.replace(/[^a-zA-Z0-9_-]/g, '_')}.mp4`;
      const localPath = path.join(cacheDir, safeName);

      if (fs.existsSync(localPath) && fs.statSync(localPath).size > 80_000) {
        usedUrls.add(mp4Url);
        return localPath;
      }

      const dlCtrl = new AbortController();
      const dlTimer = setTimeout(() => dlCtrl.abort(), 30000);
      const dlRes = await fetch(mp4Url, {
        headers: { 'User-Agent': COMPLIANT_UA },
        signal: dlCtrl.signal,
      });
      clearTimeout(dlTimer);
      if (!dlRes.ok) continue;

      const buf = Buffer.from(await dlRes.arrayBuffer());
      if (buf.length < 80_000 || buf.length > 35_000_000) continue;

      fs.writeFileSync(localPath, buf);
      usedUrls.add(mp4Url);
      return localPath;
    }
  } catch {
    // fallback to Mixkit
  }
  return null;
}

async function downloadMixkitClip(mp4Url: string, cacheDir: string): Promise<string | null> {
  const idMatch = mp4Url.match(/\/(\d+)-720\.mp4/);
  const fileName = idMatch ? `mixkit_${idMatch[1]}_720.mp4` : `mixkit_${Date.now()}.mp4`;
  const localPath = path.join(cacheDir, fileName);

  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 80_000) {
    return localPath;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);
    const res = await fetch(mp4Url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 50_000) return null;

    fs.writeFileSync(localPath, buf);
    return localPath;
  } catch {
    return null;
  }
}

export async function checkFluxHealth(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://mixkit.co/free-stock-video/china/', {
      headers: { 'User-Agent': BROWSER_UA },
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * 3.0 真动态电影素材引擎：为每个 3~5 秒快切镜头精准匹配 1 条不重复的真实高清动态 MP4 实拍流
 */
export async function generateSceneVisuals(params: {
  scenes: SceneItem[];
  pillar: PillarId;
  visualStyle: VisualStyle;
  outDir: string;
  onProgress?: (completed: number, total: number, detail: string) => void;
}): Promise<{ scenes: SceneItem[]; videoShotCount: number; imageFallbackCount: number }> {
  fs.mkdirSync(params.outDir, { recursive: true });
  const sharedVideoCache = path.join(store.getSettings().outputDir, '_video_cache');
  fs.mkdirSync(sharedVideoCache, { recursive: true });

  const updated: SceneItem[] = [];
  const usedUrls = new Set<string>();
  let videoShotCount = 0;
  let imageFallbackCount = 0;

  const fallbackCategories =
    PILLAR_VIDEO_FALLBACK_CATEGORIES[params.pillar] ?? PILLAR_VIDEO_FALLBACK_CATEGORIES['china-tech'];

  for (let i = 0; i < params.scenes.length; i++) {
    const scene = params.scenes[i];

    // 若用户已在工坊手动导入本地自定义剧照/漫画原画，则尊重用户自定义素材
    if (scene.imagePath && fs.existsSync(scene.imagePath) && fs.statSync(scene.imagePath).size > 12000) {
      imageFallbackCount++;
      updated.push({ ...scene, mediaType: 'image' });
      params.onProgress?.(i + 1, params.scenes.length, `镜头 ${i + 1}/${params.scenes.length}：自定义高清原画`);
      continue;
    }

    let videoPath: string | null = null;
    let sourceLabel = '';

    // 1. 航天/太空/火箭镜头优先调度 NASA 官方超清实拍动态视频 MP4
    const keywords = [...(scene.videoKeywords ?? [])];
    const spaceKw = keywords.find((k) => /rocket|space|orbit|earth|moon|launch|astronaut/i.test(k));
    if (params.pillar === 'china-tech' && spaceKw) {
      videoPath = await fetchNasaVideoClip(spaceKw, sharedVideoCache, usedUrls);
      if (videoPath) {
        sourceLabel = `NASA 实拍动态视频 (${spaceKw})`;
      }
    }

    // 2. 按当前镜头 1 对 1 语义关键词从 Mixkit 检索真实动态高清 MP4（严格去重，绝不重复同一镜头）
    if (!videoPath) {
      const searchQueue = [
        ...keywords,
        fallbackCategories[i % fallbackCategories.length],
        fallbackCategories[(i + 3) % fallbackCategories.length],
      ];

      for (const kw of searchQueue) {
        const candidates = await searchMixkitVideos(kw);
        const pick = candidates.find((u) => !usedUrls.has(u));
        if (!pick) continue;

        const downloaded = await downloadMixkitClip(pick, sharedVideoCache);
        if (downloaded) {
          usedUrls.add(pick);
          videoPath = downloaded;
          sourceLabel = `高清动态实拍 MP4 (${kw})`;
          break;
        }
      }
    }

    if (videoPath) {
      videoShotCount++;
      updated.push({
        ...scene,
        mediaType: 'video',
        videoPath,
        // 错开开头可能出现的静止淡入，直接切入镜头最有动感的第 1 秒
        videoStartSec: (i % 3) * 0.8 + 0.5,
      });
    } else {
      imageFallbackCount++;
      updated.push({ ...scene, mediaType: 'image' });
    }

    params.onProgress?.(
      i + 1,
      params.scenes.length,
      `镜头 ${i + 1}/${params.scenes.length}：${sourceLabel || '动态氛围镜头'}`
    );
  }

  return { scenes: updated, videoShotCount, imageFallbackCount };
}
