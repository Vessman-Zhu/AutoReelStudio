import fs from 'fs';
import path from 'path';
import type { PillarId, ProductionMode, SceneItem, VisualStyle } from '../../shared/types';
import { store, type MediaUsageRecord } from '../store/db';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const COMPLIANT_UA = 'AutoReelStudio/3.2 (https://localhost; cinema-documentary-creator)';

// 经实测连通的大容量多分类动态视频池（每个赛道 18+ 细分关键词 × 多页分页 = 数百条不重复实拍素材）
const PILLAR_EXPANDED_CATEGORIES: Record<PillarId, string[]> = {
  'huaxia-history': [
    'china',
    'chinese',
    'temple',
    'river',
    'mountain',
    'sunset',
    'clouds',
    'sunrise',
    'forest',
    'architecture',
    'water',
    'sky',
    'lantern',
    'fire',
    'fog',
    'lake',
    'nature',
    'night',
  ],
  'china-tech': [
    'technology',
    'server',
    'robot',
    'solar',
    'train',
    'space',
    'bridge',
    'china',
    'city',
    'aerial',
    'night',
    'light',
    'building',
    'highway',
    'office',
    'future',
    'sky',
    'stars',
  ],
  'west-insight': [
    'new-york',
    'factory',
    'tokyo',
    'construction',
    'rain',
    'office',
    'london',
    'traffic',
    'city',
    'night',
    'street',
    'building',
    'industrial',
    'clouds',
    'crowd',
    'bridge',
    'money',
    'work',
  ],
};

// 缓存 Mixkit 每页抓取到的 MP4 链接，避免重复抓取网页
const mixkitPageCache = new Map<string, string[]>();

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 纯 Node.js 解析 MP4 二进制 mvhd 盒获取精确时长（秒），彻底根治短素材末尾画面定格！
 */
export function measureMp4DurationSeconds(filePath: string): number {
  try {
    const stat = fs.statSync(filePath);
    const fd = fs.openSync(filePath, 'r');
    try {
      // moov/mvhd 通常在文件头部或尾部，读取头 256KB 和尾 256KB 进行搜索
      const scanSize = Math.min(stat.size, 262144);
      const chunks: Buffer[] = [];
      const head = Buffer.alloc(scanSize);
      fs.readSync(fd, head, 0, scanSize, 0);
      chunks.push(head);
      if (stat.size > scanSize) {
        const tailStart = Math.max(0, stat.size - scanSize);
        const tail = Buffer.alloc(stat.size - tailStart);
        fs.readSync(fd, tail, 0, tail.length, tailStart);
        chunks.push(tail);
      }

      const mvhdTag = Buffer.from('mvhd', 'ascii');
      for (const buf of chunks) {
        const idx = buf.indexOf(mvhdTag);
        if (idx >= 4 && idx + 24 <= buf.length) {
          const version = buf[idx + 4];
          if (version === 0 && idx + 24 <= buf.length) {
            const timescale = buf.readUInt32BE(idx + 16);
            const duration = buf.readUInt32BE(idx + 20);
            if (timescale > 0 && duration > 0) {
              const sec = duration / timescale;
              if (sec >= 1 && sec <= 600) return Number(sec.toFixed(2));
            }
          } else if (version === 1 && idx + 36 <= buf.length) {
            const timescale = buf.readUInt32BE(idx + 24);
            const duration = Number(buf.readBigUInt64BE(idx + 28));
            if (timescale > 0 && duration > 0) {
              const sec = duration / timescale;
              if (sec >= 1 && sec <= 600) return Number(sec.toFixed(2));
            }
          }
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // ignore
  }
  return 10;
}

function getMixkitMediaId(mp4Url: string): string {
  const m = mp4Url.match(/\/(\d+)-720\.mp4/);
  return m ? `mixkit_${m[1]}_720.mp4` : path.basename(mp4Url);
}

async function searchMixkitVideosPage(keyword: string, page = 1): Promise<string[]> {
  const slug = keyword
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-');
  if (!slug) return [];

  const cacheKey = `${slug}::p${page}`;
  if (mixkitPageCache.has(cacheKey)) {
    return mixkitPageCache.get(cacheKey)!;
  }

  try {
    const url =
      page <= 1
        ? `https://mixkit.co/free-stock-video/${encodeURIComponent(slug)}/`
        : `https://mixkit.co/free-stock-video/${encodeURIComponent(slug)}/?page=${page}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      mixkitPageCache.set(cacheKey, []);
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
    mixkitPageCache.set(cacheKey, matches);
    return matches;
  } catch {
    return [];
  }
}

async function downloadMixkitClip(mp4Url: string, cacheDir: string): Promise<string | null> {
  const hdUrl = mp4Url.replace(/-720\.mp4$/i, '-1080.mp4');
  const hdId = getMixkitMediaId(mp4Url).replace('_720.mp4', '_1080.mp4');
  const hdLocalPath = path.join(cacheDir, hdId);

  if (fs.existsSync(hdLocalPath) && fs.statSync(hdLocalPath).size > 200_000) {
    return hdLocalPath;
  }

  // 优先探测 1080p 原片（存在且体积 <= 45MB 时直接拉取超清 1080p，大幅提升画面清晰度）
  if (hdUrl !== mp4Url) {
    try {
      const hCtrl = new AbortController();
      const hTimer = setTimeout(() => hCtrl.abort(), 4500);
      const headRes = await fetch(hdUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': BROWSER_UA },
        signal: hCtrl.signal,
      });
      clearTimeout(hTimer);
      const len = Number(headRes.headers.get('content-length') ?? '0');
      if (headRes.ok && len > 200_000 && len <= 45_000_000) {
        const dlCtrl = new AbortController();
        const dlTimer = setTimeout(() => dlCtrl.abort(), 32000);
        const dlRes = await fetch(hdUrl, {
          headers: { 'User-Agent': BROWSER_UA },
          signal: dlCtrl.signal,
        });
        clearTimeout(dlTimer);
        if (dlRes.ok) {
          const buf = Buffer.from(await dlRes.arrayBuffer());
          if (buf.length > 200_000) {
            fs.writeFileSync(hdLocalPath, buf);
            return hdLocalPath;
          }
        }
      }
    } catch {
      // 平滑回退 720p
    }
  }

  const fileName = getMixkitMediaId(mp4Url);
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

// 严格过滤 NASA 发布会、人物采访、演讲讲话类出戏视频，只保留纯视觉空镜/发射/轨道/延时大片
const NASA_TALKING_HEAD_FILTER =
  /speak|speech|interview|symposium|briefing|press|remarks|panel|lecture|asknasa|podcast|town.?hall|conference|hearing|testimony|administrator|director|postreview|honeycutt|meet_|profile|commentary|explainer/i;

/**
 * NASA 官方免费超清动态航天视频流（支持多页随机化 + 全局严格排重 + 过滤采访演讲镜头）
 */
async function fetchUnusedNasaVideoClip(
  query: string,
  cacheDir: string,
  excludedIds: Set<string>,
  batchNumber: number
): Promise<{ localPath: string; mediaId: string } | null> {
  const pages = [((batchNumber - 1) % 5) + 1, (batchNumber % 5) + 1, ((batchNumber + 1) % 5) + 1];

  for (const page of pages) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(
        `https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=video&page=${page}&page_size=15`,
        { headers: { 'User-Agent': COMPLIANT_UA }, signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) continue;

      const json = (await res.json()) as {
        collection?: {
          items?: Array<{
            href?: string;
            data?: Array<{ nasa_id?: string; title?: string; description?: string }>;
          }>;
        };
      };
      const items = shuffleArray(json.collection?.items ?? []);

      let checked = 0;
      for (const item of items) {
        if (checked >= 5) break;
        const meta = item.data?.[0];
        const nasaId = meta?.nasa_id;
        if (!item.href || !nasaId) continue;

        // 过滤人物讲话/采访/发布会，避免出戏
        const metaText = `${nasaId} ${meta?.title ?? ''}`;
        if (NASA_TALKING_HEAD_FILTER.test(metaText)) continue;

        const mediaId = `nasa_${nasaId.replace(/[^a-zA-Z0-9_-]/g, '_')}.mp4`;
        if (excludedIds.has(mediaId)) continue;
        checked++;

        const localPath = path.join(cacheDir, mediaId);
        if (fs.existsSync(localPath) && fs.statSync(localPath).size > 80_000) {
          return { localPath, mediaId };
        }

        const mCtrl = new AbortController();
        const mTimer = setTimeout(() => mCtrl.abort(), 7000);
        const manifestRes = await fetch(item.href, {
          headers: { 'User-Agent': COMPLIANT_UA },
          signal: mCtrl.signal,
        });
        clearTimeout(mTimer);
        if (!manifestRes.ok) continue;
        const assets = (await manifestRes.json()) as string[];
        // 严格优先 1080p 超清版本（~large / ~orig / ~medium），彻底淘汰低清 ~mobile / ~small！
        const mp4Url =
          assets.find((u) => u.endsWith('~large.mp4')) ||
          assets.find((u) => u.endsWith('~medium.mp4')) ||
          assets.find((u) => u.endsWith('~orig.mp4')) ||
          assets.find((u) => u.endsWith('.mp4') && !/~(mobile|small)\.mp4$/i.test(u));
        if (!mp4Url) continue;

        const dlCtrl = new AbortController();
        const dlTimer = setTimeout(() => dlCtrl.abort(), 24000);
        const dlRes = await fetch(mp4Url, {
          headers: { 'User-Agent': COMPLIANT_UA },
          signal: dlCtrl.signal,
        });
        clearTimeout(dlTimer);
        if (!dlRes.ok) continue;

        const buf = Buffer.from(await dlRes.arrayBuffer());
        if (buf.length < 150_000 || buf.length > 45_000_000) continue;

        fs.writeFileSync(localPath, buf);
        return { localPath, mediaId };
      }
    } catch {
      // try next page
    }
  }
  return null;
}

/**
 * 无限扩容兜底：Wikimedia Commons 真实动态纪录片视频库（WebM/MP4，数千条免费高清实拍）
 */
async function fetchUnusedWikimediaVideoClip(
  query: string,
  cacheDir: string,
  excludedIds: Set<string>
): Promise<{ localPath: string; mediaId: string } | null> {
  try {
    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      `${query} filetype:video`
    )}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime&format=json`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': COMPLIANT_UA },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid?: number;
            title?: string;
            imageinfo?: Array<{ url?: string; size?: number; mime?: string }>;
          }
        >;
      };
    };

    const pages = shuffleArray(Object.values(json.query?.pages ?? {}));
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info?.url || !info.size) continue;
      if (info.size < 400_000 || info.size > 28_000_000) continue;
      const ext = info.url.toLowerCase().endsWith('.mp4')
        ? '.mp4'
        : info.url.toLowerCase().endsWith('.webm')
        ? '.webm'
        : '';
      if (!ext) continue;

      const mediaId = `wiki_${p.pageid ?? Date.now()}${ext}`;
      if (excludedIds.has(mediaId)) continue;

      const localPath = path.join(cacheDir, mediaId);
      if (fs.existsSync(localPath) && fs.statSync(localPath).size > 200_000) {
        return { localPath, mediaId };
      }

      const dlCtrl = new AbortController();
      const dlTimer = setTimeout(() => dlCtrl.abort(), 28000);
      const dlRes = await fetch(info.url, {
        headers: { 'User-Agent': COMPLIANT_UA },
        signal: dlCtrl.signal,
      });
      clearTimeout(dlTimer);
      if (!dlRes.ok) continue;

      const buf = Buffer.from(await dlRes.arrayBuffer());
      if (buf.length < 200_000) continue;

      fs.writeFileSync(localPath, buf);
      return { localPath, mediaId };
    }
  } catch {
    // ignore
  }
  return null;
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
 * 3.2 全球持久化零重复动态视频引擎：
 * - 同赛道不同选题：严格 0 重复素材
 * - 同选题不同批次：严格 0 重复素材
 * - 每镜自动解析真实 MP4 时长，计算防定格安全裁剪起点
 */
export async function generateSceneVisuals(params: {
  scenes: SceneItem[];
  pillar: PillarId;
  visualStyle: VisualStyle;
  productionMode?: ProductionMode;
  outDir: string;
  topic?: string;
  projectId?: string;
  batchNumber?: number;
  onProgress?: (completed: number, total: number, detail: string) => void;
}): Promise<{ scenes: SceneItem[]; videoShotCount: number; htmlShotCount: number; imageFallbackCount: number }> {
  fs.mkdirSync(params.outDir, { recursive: true });
  const mode: ProductionMode = params.productionMode ?? 'hybrid-editorial';

  // 100% 纯 HTML 超清视觉大片模式：零外网视频下载，全部镜头由原生 1080p 矢量 HTML/SVG 奇观驱动
  if (mode === 'pure-html-motion') {
    const htmlScenes: SceneItem[] = params.scenes.map((scene, idx) => {
      params.onProgress?.(
        idx + 1,
        params.scenes.length,
        `镜头 ${idx + 1}/${params.scenes.length}：纯 HTML 1080p 矢量奇观就绪`
      );
      return {
        ...scene,
        mediaType: 'html',
      };
    });
    return {
      scenes: htmlScenes,
      videoShotCount: 0,
      htmlShotCount: htmlScenes.length,
      imageFallbackCount: 0,
    };
  }

  const sharedVideoCache = path.join(store.getSettings().outputDir, '_video_cache');
  fs.mkdirSync(sharedVideoCache, { recursive: true });

  const topic = params.topic ?? '';
  const projectId = params.projectId ?? `proj_${Date.now()}`;
  const batchNumber = params.batchNumber ?? 1;

  // 加载全局跨视频、跨批次已用素材台账（严格禁止与历史任意视频撞车！）
  const { allUsed } = store.getUsedMediaIds(params.pillar, topic);
  const excludedIds = new Set<string>(allUsed);
  const newlyUsedRecords: MediaUsageRecord[] = [];

  const updated: SceneItem[] = [];
  let videoShotCount = 0;
  let htmlShotCount = 0;
  let imageFallbackCount = 0;

  // 打乱赛道扩展关键词池，让每个视频与每个批次探索不同分类维度
  const expandedPool = shuffleArray(
    PILLAR_EXPANDED_CATEGORIES[params.pillar] ?? PILLAR_EXPANDED_CATEGORIES['china-tech']
  );

  for (let i = 0; i < params.scenes.length; i++) {
    const scene = params.scenes[i];

    // 混剪模式下：属于全屏 HTML 矢量奇观（地图/数据大屏/时间轴/对比矩阵/蓝图）的镜头直接跳过外网视频抓取
    if (scene.editorialSpec && scene.editorialSpec.kind !== 'real-footage') {
      htmlShotCount++;
      updated.push({ ...scene, mediaType: 'html' });
      params.onProgress?.(
        i + 1,
        params.scenes.length,
        `镜头 ${i + 1}/${params.scenes.length}：全屏超清 HTML 奇观（${scene.editorialSpec.kicker}）`
      );
      continue;
    }

    // 若用户已在工坊手动导入本地自定义画面，直接尊重
    if (scene.imagePath && fs.existsSync(scene.imagePath) && fs.statSync(scene.imagePath).size > 12000) {
      imageFallbackCount++;
      updated.push({ ...scene, mediaType: 'image' });
      params.onProgress?.(i + 1, params.scenes.length, `镜头 ${i + 1}/${params.scenes.length}：自定义本地画面`);
      continue;
    }

    let pickedPath: string | null = null;
    let pickedMediaId: string | null = null;
    let sourceLabel = '';

    const shotKeywords = [...(scene.videoKeywords ?? [])];

    // 1. 航天/太空/火箭/地球类镜头优先调度 NASA 多页未用超清动态 MP4
    const spaceKw = shotKeywords.find((k) =>
      /rocket|space|orbit|earth|moon|launch|astronaut|satellite|mars/i.test(k)
    );
    if (spaceKw) {
      const nasaHit = await fetchUnusedNasaVideoClip(spaceKw, sharedVideoCache, excludedIds, batchNumber + i);
      if (nasaHit) {
        pickedPath = nasaHit.localPath;
        pickedMediaId = nasaHit.mediaId;
        sourceLabel = `NASA 独享动态 MP4 (${spaceKw})`;
      }
    }

    // 2. Mixkit 多关键词 × 智能分页严格筛选全局未用素材
    if (!pickedPath) {
      const kwQueue = [...new Set([...shotKeywords, ...expandedPool])].slice(0, 10);
      for (const kw of kwQueue) {
        if (pickedPath) break;
        const page1 = await searchMixkitVideosPage(kw, 1);
        const pageCandidates: string[] = [...shuffleArray(page1)];
        // 仅当第 1 页满载（>=5条）且全已被用光时，才去翻第 2 页
        const unusedP1 = pageCandidates.find((u) => !excludedIds.has(getMixkitMediaId(u)));
        let chosenUrl = unusedP1;
        if (!chosenUrl && page1.length >= 5) {
          const page2 = shuffleArray(await searchMixkitVideosPage(kw, 2));
          chosenUrl = page2.find((u) => !excludedIds.has(getMixkitMediaId(u)));
        }
        if (!chosenUrl) continue;

        const downloaded = await downloadMixkitClip(chosenUrl, sharedVideoCache);
        if (downloaded) {
          pickedPath = downloaded;
          pickedMediaId = getMixkitMediaId(chosenUrl);
          sourceLabel = `Mixkit 独享高清 MP4 (${kw})`;
          break;
        }
      }
    }

    // 3. 无限扩容兜底：Wikimedia Commons 真实动态纪录片视频库（永不耗尽、绝不复用旧素材）
    if (!pickedPath) {
      const wikiQuery = shotKeywords[0] || expandedPool[i % expandedPool.length] || 'city';
      const wikiHit = await fetchUnusedWikimediaVideoClip(wikiQuery, sharedVideoCache, excludedIds);
      if (wikiHit) {
        pickedPath = wikiHit.localPath;
        pickedMediaId = wikiHit.mediaId;
        sourceLabel = `Wikimedia 独享实拍视频 (${wikiQuery})`;
      }
    }

    if (pickedPath && pickedMediaId) {
      excludedIds.add(pickedMediaId);
      newlyUsedRecords.push({
        mediaId: pickedMediaId,
        pillar: params.pillar,
        topic,
        projectId,
        usedAt: new Date().toISOString(),
      });

      // 解析真实 MP4 时长并计算防定格安全起播点
      const clipDurationSec = measureMp4DurationSeconds(pickedPath);
      const neededSec = (scene.durationInSeconds || 4.2) + 0.4;
      const maxSafeStart = Math.max(0, clipDurationSec - neededSec);
      const preferredStart = Math.min(1.2, maxSafeStart * 0.4);
      const videoStartSec = Number(Math.max(0, Math.min(preferredStart, maxSafeStart)).toFixed(2));

      videoShotCount++;
      updated.push({
        ...scene,
        mediaType: 'video',
        videoPath: pickedPath,
        clipDurationSec,
        videoStartSec,
        videoFlipX: false,
      });
    } else {
      imageFallbackCount++;
      updated.push({ ...scene, mediaType: 'image' });
    }

    params.onProgress?.(
      i + 1,
      params.scenes.length,
      `镜头 ${i + 1}/${params.scenes.length}：${sourceLabel || '氛围镜头'}`
    );
  }

  // 立即落盘记录本次全部已用素材，保证下一条视频或下一批次绝对 0 重复！
  store.recordMediaUsage(newlyUsedRecords);

  return { scenes: updated, videoShotCount, htmlShotCount, imageFallbackCount };
}
