import fs from 'fs';
import path from 'path';
import type { PillarId, ProductionMode, SceneItem, VisualStyle } from '../../shared/types';
import { store, type MediaUsageRecord } from '../store/db';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const COMPLIANT_UA = 'AutoReelStudio/3.2 (https://localhost; cinema-documentary-creator)';

// v6.0 严格收紧扩展分类词（彻底移除 office/city/light/night/future/space 泛词兜底，宁缺毋滥！）
const PILLAR_EXPANDED_CATEGORIES: Record<PillarId, string[]> = {
  'huaxia-history': ['chinese', 'temple'],
  'china-tech': [
    'technology',
    'server',
    'robot',
    'solar',
    'train',
    'bridge',
    'circuit',
  ],
  'west-insight': [
    'factory',
    'industrial',
    'construction',
    'new-york',
    'tokyo',
    'london',
    'traffic',
  ],
};

interface MixkitCandidate {
  url: string;
  name: string;
}

// 历史题材严格禁止的现代/异域/泛风景/串题关键词（彻底封死瀑布、枫叶、林荫道、松树林、兵马俑错配、上海摩天楼、现代港口、喝茶！）
const HISTORY_MODERN_BLOCKLIST =
  /\b(shanghai|shenzhen|hong\s*kong|tokyo|kyoto|japan|japanese|osaka|seoul|korea|korean|egypt|egyptian|greece|greek|roman|rome|paris|london|new\s*york|manhattan|dubai|america|american|europe|european|alps|swiss|urban|city|cities|cityscape|skyline|skyscraper|skyscrapers|highway|freeway|traffic|car|cars|vehicle|road|street|port|harbor|harbour|cargo|container|cruise|ferry|yacht|tea|teacup|cup|coffee|mug|drink|pouring|restaurant|kitchen|food|cooking|flag|beach|palm|tropical|surfer|office|phone|smartphone|laptop|computer|subway|metro|train|airport|airplane|plane|tourist|tourists|tourism|crowd|modern|neon|apartment|billboard|elevator|factory|industrial|crane|dock|freight|mall|shop|store|hotel|dance|lion\s*dance|shrine|sensoji|business|meeting|selfie|wedding|party|fashion|dog|cat|waterfall|autumn|maple|leaf|leaves|forest|woods|pine|park|garden|meadow|grass|flower|flowers|lake|pond|river|stream|creek|snow|ski)\b/i;

const MODERN_IRRELEVANT_BLOCKLIST =
  /\b(beach|palm|tropical|tea|teacup|coffee|food|cooking|restaurant|flag\s+of|egypt|egyptian|wedding|party|dance|lion\s*dance|fashion|makeup|pet|dog|cat|surfer|bikini|pool|waterfall|autumn|maple|forest|nebula|galaxy|astronaut|meeting|businessman|businesswoman|presentation|whiteboard|chart|clipboard|hard\s*hat|helmet)\b/i;

function readImageDimensions(buf: Buffer): { width: number; height: number } | null {
  try {
    // PNG
    if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    // JPEG
    if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let off = 2;
      while (off + 9 < buf.length) {
        if (buf[off] !== 0xff) break;
        const marker = buf[off + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7) };
        }
        const len = buf.readUInt16BE(off + 2);
        if (len < 2) break;
        off += 2 + len;
      }
    }
    // WebP (VP8 / VP8L / VP8X)
    if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8X') {
        const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
        return { width: w, height: h };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function downloadValidatedArticleImages(
  urls: string[],
  outDir: string
): Promise<Array<{ localPath: string; mediaId: string; aspect: number; width: number; height: number }>> {
  const results: Array<{ localPath: string; mediaId: string; aspect: number; width: number; height: number }> = [];
  if (!urls || urls.length === 0) return results;

  for (let i = 0; i < Math.min(urls.length, 6); i++) {
    const url = urls[i];
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const res = await fetch(url, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'image/jpeg,image/png,image/webp,*/*',
        },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const ctype = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!ctype.includes('image/')) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 22_000 || buf.length > 12_000_000) continue;

      const dims = readImageDimensions(buf);
      if (!dims) continue;
      if (dims.width < 540 || dims.height < 320) continue;
      const aspect = dims.width / dims.height;
      // 剔除超宽横幅广告或超细长条图
      if (aspect < 0.45 || aspect > 2.4) continue;

      const ext = ctype.includes('png') ? '.png' : ctype.includes('webp') ? '.webp' : '.jpg';
      const localPath = path.join(outDir, `article_photo_${i + 1}${ext}`);
      fs.writeFileSync(localPath, buf);
      results.push({
        localPath,
        mediaId: `article_img_${path.basename(url.split('?')[0])}`,
        aspect: Number(aspect.toFixed(3)),
        width: dims.width,
        height: dims.height,
      });
    } catch {
      // skip unreachable image cleanly
    }
  }
  return results;
}

function matchesForbiddenConfusion(text: string, forbiddenConfusions: string[]): boolean {
  if (!text || forbiddenConfusions.length === 0) return false;
  const lower = text.toLowerCase();
  return forbiddenConfusions.some((bad) => {
    const token = bad.trim().toLowerCase();
    return token.length >= 2 && lower.includes(token);
  });
}

function isMixkitClipRelevant(
  name: string,
  pillar: PillarId,
  topic: string,
  forbiddenConfusions: string[] = []
): boolean {
  const cleanName = name.trim();
  // v6.0 硬门禁：无标题素材一律拒绝（彻底杜绝盲盒撞出老外开会、宇宙星云与无人机！）
  if (!cleanName) return false;
  if (matchesForbiddenConfusion(cleanName, forbiddenConfusions)) return false;
  if (pillar === 'huaxia-history') {
    if (HISTORY_MODERN_BLOCKLIST.test(cleanName)) return false;
    if (/郑和|下西洋|宝船|海航/.test(topic)) {
      return /\b(ocean|sea|wave|ship|sail|boat|lantern|night\s*sky|stars)\b/i.test(cleanName);
    }
    return /\b(great\s*wall|lantern|temple|pagoda|palace|ancient|fire|torch|desert)\b/i.test(cleanName);
  }
  if (MODERN_IRRELEVANT_BLOCKLIST.test(cleanName)) return false;
  if (pillar === 'china-tech') {
    if (/机器人|具身|灵巧手|机械臂|天轶/.test(topic)) {
      if (/\b(drone|quadcopter|space|planet|earth|star|office|city|street|road|car|train|ship|flag|temple|ancient|historical|pagoda|person|man|woman|worker|engineer\s+writing)\b/i.test(cleanName)) {
        return false;
      }
      return /\b(robot|robotic|humanoid|mechanical|arm|automation|actuator|factory|assembly|machine|industrial|circuit|chip|tech|lab|microchip)\b/i.test(cleanName);
    }
    if (/核电|芯片|算力|大模型|昇腾|高铁|电网|新能源/.test(topic)) {
      if (/\b(flag|temple|ancient|historical|pagoda|office|meeting|drone|space|nebula|planet)\b/i.test(cleanName)) return false;
    }
  }
  return true;
}

/**
 * 为华夏历史题材生成严苛分代、严禁串朝代的英文博物馆/古建/古画检索词
 * （彻底隔离：郑和明代海航 ≠ 秦朝兵马俑 ≠ 陆上沙漠丝路！）
 */
function buildHistoricalWikimediaQueries(
  topic: string,
  narration: string,
  sceneArchiveQueries?: string[]
): string[] {
  const queries: string[] = [];
  if (sceneArchiveQueries && sceneArchiveQueries.length > 0) {
    queries.push(...sceneArchiveQueries.filter((q) => q.trim().length >= 3));
  }

  const ctx = `${topic} ${narration}`;
  const isMaritime = /郑和|下西洋|宝船|牵星板|水密隔舱|满剌加|印度洋|海航/.test(ctx);

  if (isMaritime) {
    queries.push(
      'Zheng He nautical chart Mao Kun map',
      'Chinese junk ship Ming dynasty painting',
      'Ming dynasty Yongle blue and white porcelain museum',
      'Quanzhou Bay Song dynasty ship museum hull',
      'Zheng He treasure ship model museum',
      'Ming dynasty painting giraffe Shen Du'
    );
    return [...new Set(queries)];
  }

  if (/佛光寺|林徽因|梁思成|唐代木构|五台山/.test(ctx)) {
    queries.push(
      'Foguang Temple East Hall Shanxi',
      'Foguang Temple dougong bracket',
      'Tang dynasty wooden temple roof Shanxi',
      'Ancient Chinese wooden dougong architecture'
    );
    return [...new Set(queries)];
  }

  if (/长安|大唐|盛唐|唐朝|唐代|朱雀|一百零八坊|大明宫|大雁塔|开元/.test(ctx)) {
    queries.push(
      'Giant Wild Goose Pagoda Xian',
      'Tang Dynasty painting palace',
      'Xian City Wall ancient architecture',
      'Daming Palace Tang Dynasty',
      'Tang Dynasty mural Dunhuang'
    );
    return [...new Set(queries)];
  }

  if (/故宫|紫禁城|太和殿|榫卯|斗拱|明清/.test(ctx)) {
    queries.push(
      'Forbidden City Hall of Supreme Harmony',
      'Chinese dougong wooden bracket',
      'Forbidden City palace roof Beijing'
    );
    return [...new Set(queries)];
  }

  if (/安西|西域|敦煌|陆上丝路|丝绸之路|边塞|玉门关|阳关|大漠/.test(ctx)) {
    queries.push(
      'Jiayuguan Fortress Great Wall',
      'Dunhuang Mogao Caves architecture',
      'Silk Road desert mountains China'
    );
    return [...new Set(queries)];
  }

  if (/秦始皇|兵马俑|秦朝|始皇帝/.test(ctx)) {
    queries.push('Terracotta Army Xian museum');
    return [...new Set(queries)];
  }

  if (/宋|清明上河|汴京|杭州|江南/.test(ctx)) {
    queries.push(
      'Along the River During the Qingming Festival',
      'Ancient Chinese painting landscape Song'
    );
    return [...new Set(queries)];
  }

  queries.push(
    'Chinese ancient palace architecture roof',
    'Chinese landscape painting Tang Song'
  );
  return [...new Set(queries)];
}

/**
 * 调用用户配置的 OpenAI 兼容生图接口（如 SiliconFlow FLUX.1-schnell / OpenAI gpt-image-1 / 本地 ComfyUI），
 * 直接按 scene.imagePrompt 生成原生 9:16 电影感写实静帧！
 */
async function generateCinemaImageViaApi(
  prompt: string,
  negativePrompt: string | undefined,
  outPath: string
): Promise<boolean> {
  const settings = store.getSettings();
  const baseUrl = settings.imageApiBaseUrl?.trim().replace(/\/+$/, '');
  const apiKey = settings.imageApiKey?.trim();
  const model = settings.imageApiModel?.trim() || 'black-forest-labs/FLUX.1-schnell';
  if (!baseUrl || !apiKey || !prompt.trim()) return false;

  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 40_000) {
    return true;
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 55_000);
    const body: Record<string, unknown> = {
      model,
      prompt: prompt.trim(),
      image_size: '768x1344',
      size: '1024x1792',
      n: 1,
    };
    if (negativePrompt?.trim()) {
      body.negative_prompt = negativePrompt.trim();
    }

    const res = await fetch(`${baseUrl}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;

    const json = (await res.json()) as {
      data?: Array<{ url?: string; b64_json?: string }>;
      images?: Array<{ url?: string }>;
    };
    const b64 = json.data?.[0]?.b64_json;
    if (b64) {
      const buf = Buffer.from(b64, 'base64');
      if (buf.length > 30_000) {
        fs.writeFileSync(outPath, buf);
        return true;
      }
    }
    const imgUrl = json.data?.[0]?.url || json.images?.[0]?.url;
    if (imgUrl) {
      const dlCtrl = new AbortController();
      const dlTimer = setTimeout(() => dlCtrl.abort(), 25_000);
      const dlRes = await fetch(imgUrl, { signal: dlCtrl.signal });
      clearTimeout(dlTimer);
      if (dlRes.ok) {
        const buf = Buffer.from(await dlRes.arrayBuffer());
        if (buf.length > 30_000) {
          fs.writeFileSync(outPath, buf);
          return true;
        }
      }
    }
  } catch {
    // ignore and fallback cleanly
  }
  return false;
}

// 缓存 Mixkit 每页抓取到的 { url, name } 列表，避免重复抓取网页
const mixkitPageCache = new Map<string, MixkitCandidate[]>();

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

async function searchMixkitVideosPage(keyword: string, page = 1): Promise<MixkitCandidate[]> {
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
    const byUrl = new Map<string, MixkitCandidate>();

    // 1. 优先解析 Mixkit 页面内嵌的 application/ld+json VideoObject，拿到精准英文标题用于时代/主题相关性过滤
    const scripts = html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
    for (const s of scripts) {
      try {
        const parsed = JSON.parse(s[1]) as { '@graph'?: unknown[]; '@type'?: string; contentUrl?: string; name?: string };
        const nodes = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
        for (const node of nodes) {
          const item = node as { '@type'?: string; contentUrl?: string; name?: string };
          if (
            item['@type'] === 'VideoObject' &&
            typeof item.contentUrl === 'string' &&
            /https:\/\/assets\.mixkit\.co\/videos\/\d+\/\d+-720\.mp4/.test(item.contentUrl)
          ) {
            byUrl.set(item.contentUrl, {
              url: item.contentUrl,
              name: typeof item.name === 'string' ? item.name : '',
            });
          }
        }
      } catch {
        // ignore malformed ld+json
      }
    }

    // 2. 补充页面中未被 ld+json 收录的裸 URL（标记空标题，历史赛道会自动过滤无标题素材）
    for (const m of html.matchAll(/https:\/\/assets\.mixkit\.co\/videos\/\d+\/\d+-720\.mp4/g)) {
      if (!byUrl.has(m[0])) {
        byUrl.set(m[0], { url: m[0], name: '' });
      }
    }

    const candidates = Array.from(byUrl.values());
    mixkitPageCache.set(cacheKey, candidates);
    return candidates;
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
 * 华夏历史高精准视觉源：从 Wikimedia Commons 拉取真实高清古建实景、传世唐宋古画、博物馆珍藏（配合电影级 Ken Burns 运镜）
 * 彻底根治“讲大唐长安却配现代港口/摩天楼/喝茶”的违和问题！
 */
async function fetchUnusedWikimediaHistoricalImage(
  query: string,
  cacheDir: string,
  excludedIds: Set<string>,
  forbiddenConfusions: string[] = []
): Promise<{ localPath: string; mediaId: string } | null> {
  try {
    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime|dimensions&iiurlwidth=1600&format=json`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 11000);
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
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              size?: number;
              width?: number;
              height?: number;
              mime?: string;
            }>;
          }
        >;
      };
    };

    const BAD_WIKI_TITLE =
      /logo|icon|map|chart|diagram|stamp|coin|ticket|sign|plaque|subway|metro|bus|car|traffic|skyscraper|airport|modern|shopping|mall|selfie|group\s*photo|tour\s*group|black\s*and\s*white|scan|page\s*\d|book\s*cover|flag|emblem/i;

    const pages = shuffleArray(Object.values(json.query?.pages ?? {}));
    for (const p of pages) {
      const title = p.title ?? '';
      if (!title || BAD_WIKI_TITLE.test(title)) continue;
      if (matchesForbiddenConfusion(title, forbiddenConfusions)) continue;
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const mime = info.mime ?? '';
      if (mime !== 'image/jpeg' && mime !== 'image/png') continue;
      if ((info.width ?? 0) < 900 || (info.height ?? 0) < 600) continue;

      const downloadUrl = info.thumburl || info.url;
      if (!downloadUrl) continue;

      const ext = mime === 'image/png' ? '.png' : '.jpg';
      const mediaId = `wiki_img_${p.pageid ?? Date.now()}${ext}`;
      if (excludedIds.has(mediaId)) continue;

      const localPath = path.join(cacheDir, mediaId);
      if (fs.existsSync(localPath) && fs.statSync(localPath).size > 60_000) {
        return { localPath, mediaId };
      }

      const dlCtrl = new AbortController();
      const dlTimer = setTimeout(() => dlCtrl.abort(), 20000);
      const dlRes = await fetch(downloadUrl, {
        headers: { 'User-Agent': COMPLIANT_UA },
        signal: dlCtrl.signal,
      });
      clearTimeout(dlTimer);
      if (!dlRes.ok) continue;

      const buf = Buffer.from(await dlRes.arrayBuffer());
      if (buf.length < 60_000 || buf.length > 18_000_000) continue;

      fs.writeFileSync(localPath, buf);
      return { localPath, mediaId };
    }
  } catch {
    // ignore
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
  forbiddenConfusions?: string[];
  articleImages?: string[];
  subDomain?: string;
  onProgress?: (completed: number, total: number, detail: string) => void;
}): Promise<{ scenes: SceneItem[]; videoShotCount: number; htmlShotCount: number; imageFallbackCount: number }> {
  fs.mkdirSync(params.outDir, { recursive: true });
  const mode: ProductionMode = params.productionMode ?? 'hybrid-editorial';
  const forbiddenConfusions = params.forbiddenConfusions ?? [];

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

  // Tier 1：优先下载并校验新闻原文自带的高清实拍产品图（讲天轶3.0就真给看天轶3.0！）
  const articlePhotos = await downloadValidatedArticleImages(params.articleImages ?? [], params.outDir);
  let articlePhotoCursor = 0;

  // 若某个 real-footage 镜头既无原图也无强相关视频，兜底切入差异化科技/纪实动态图（严禁重复古风罗盘！）
  const techFallbackKinds: Array<NonNullable<SceneItem['editorialSpec']>['kind']> = [
    'tech-kpi-cards',
    'tech-pipeline-flow',
    'tech-scenario-grid',
    'tech-versus-split',
    'tech-verdict-spotlight',
  ];
  let fallbackKindCursor = 0;
  let lastHtmlFallbackKind: string | null = null;

  for (let i = 0; i < params.scenes.length; i++) {
    const scene = params.scenes[i];

    // v7.0 真机图多机位镜头（viral-photo-hero / viral-photo-callout）：注入真实原文高清图（可复用同一张做全景+局部特写！）并保持 html 渲染
    if (
      scene.editorialSpec &&
      (scene.editorialSpec.kind === 'viral-photo-hero' || scene.editorialSpec.kind === 'viral-photo-callout')
    ) {
      htmlShotCount++;
      const photo =
        articlePhotos.length > 0
          ? articlePhotos[Math.min(articlePhotoCursor, articlePhotos.length - 1)]
          : undefined;
      if (photo && scene.editorialSpec.kind === 'viral-photo-hero') {
        articlePhotoCursor = Math.min(articlePhotoCursor + 1, Math.max(0, articlePhotos.length - 1));
      }
      updated.push({
        ...scene,
        mediaType: 'html',
        ...(photo
          ? {
              imagePath: photo.localPath,
              imageAspect: photo.aspect,
              isArticlePhoto: true,
            }
          : {}),
      });
      params.onProgress?.(
        i + 1,
        params.scenes.length,
        `镜头 ${i + 1}/${params.scenes.length}：${photo ? `真机实拍多机位 (${scene.photoCrop ?? 'full'})` : scene.editorialSpec.kicker}`
      );
      continue;
    }

    // 混剪模式下：属于全屏 HTML 矢量奇观（地图/数据大屏/时间轴/对比矩阵/蓝图/爆款隐喻）的镜头直接跳过外网视频抓取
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
    let pickedType: 'video' | 'image' = 'video';
    let pickedAspect: number | undefined;
    let pickedIsArticlePhoto = false;
    let sourceLabel = '';

    const shotKeywords = [...(scene.videoKeywords ?? [])];
    const isHistoryPillar = params.pillar === 'huaxia-history';

    // 0. Tier 1 新闻原文高清产品图（优先用于首镜与核心产品镜，真机出镜抓牢黄金3秒！）
    if (!pickedPath && articlePhotos.length > 0 && articlePhotoCursor < articlePhotos.length) {
      const photo = articlePhotos[articlePhotoCursor++];
      pickedPath = photo.localPath;
      pickedMediaId = photo.mediaId;
      pickedType = 'image';
      pickedAspect = photo.aspect;
      pickedIsArticlePhoto = true;
      sourceLabel = `新闻原文实拍高清图 (${photo.width}×${photo.height})`;
    }

    // 0A. 若用户配置了 AI 生图接口且本镜路由为 ai_cinema_image，优先按原生 9:16 电影提示词直接出图！
    if (scene.visualMode === 'ai_cinema_image' && scene.imagePrompt) {
      const aiOut = path.join(params.outDir, `${scene.id}_ai.png`);
      const ok = await generateCinemaImageViaApi(scene.imagePrompt, scene.negativePromptEn, aiOut);
      if (ok) {
        pickedPath = aiOut;
        pickedMediaId = `ai_${projectId}_${scene.id}`;
        pickedType = 'image';
        sourceLabel = '原生 9:16 电影感 AI 生图';
      }
    }

    // 0B. 华夏历史赛道或显式 archive_search：严格按分代检索词 + forbiddenConfusions 过滤抓取博物馆/古画/古建实景
    if (!pickedPath && (isHistoryPillar || scene.visualMode === 'archive_search')) {
      const histQueries = buildHistoricalWikimediaQueries(topic, scene.narration, scene.archiveQueries);
      const qOrder = [
        histQueries[(i + batchNumber) % histQueries.length],
        histQueries[(i + batchNumber + 1) % histQueries.length],
        histQueries[(i + batchNumber + 2) % histQueries.length],
      ].filter((v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx);
      for (const hq of qOrder) {
        const imgHit = await fetchUnusedWikimediaHistoricalImage(
          hq,
          sharedVideoCache,
          excludedIds,
          forbiddenConfusions
        );
        if (imgHit) {
          pickedPath = imgHit.localPath;
          pickedMediaId = imgHit.mediaId;
          pickedType = 'image';
          sourceLabel = `博物馆/史料实景 (${hq.slice(0, 28)})`;
          break;
        }
      }
    }

    // 1. 航天/太空/火箭/地球类镜头优先调度 NASA 多页未用超清动态 MP4
    const spaceKw = !isHistoryPillar
      ? shotKeywords.find((k) =>
          /rocket|space|orbit|earth|moon|launch|astronaut|satellite|mars/i.test(k)
        )
      : undefined;
    if (!pickedPath && spaceKw) {
      const nasaHit = await fetchUnusedNasaVideoClip(spaceKw, sharedVideoCache, excludedIds, batchNumber + i);
      if (nasaHit) {
        pickedPath = nasaHit.localPath;
        pickedMediaId = nasaHit.mediaId;
        pickedType = 'video';
        sourceLabel = `NASA 独享动态 MP4 (${spaceKw})`;
      }
    }

    // 2. Mixkit 严格时代/领域正向白名单校验（宁缺毋滥，彻底杜绝无关素材！）
    if (!pickedPath && !isHistoryPillar) {
      const isRobotics = /机器人|具身|灵巧手|机械臂|天轶/.test(topic);
      const kwQueue = isRobotics
        ? ['robot', 'robotics', 'factory', 'automation']
        : [...new Set([...shotKeywords, ...expandedPool])].slice(0, 6);
      for (const kw of kwQueue) {
        if (pickedPath) break;
        const page1 = await searchMixkitVideosPage(kw, 1);
        const validP1 = shuffleArray(page1).filter(
          (c) =>
            !excludedIds.has(getMixkitMediaId(c.url)) &&
            isMixkitClipRelevant(c.name, params.pillar, topic, forbiddenConfusions)
        );
        let chosen: MixkitCandidate | undefined = validP1[0];
        if (!chosen && page1.length >= 5) {
          const page2 = shuffleArray(await searchMixkitVideosPage(kw, 2));
          chosen = page2.find(
            (c) =>
              !excludedIds.has(getMixkitMediaId(c.url)) &&
              isMixkitClipRelevant(c.name, params.pillar, topic, forbiddenConfusions)
          );
        }
        if (!chosen) continue;

        const downloaded = await downloadMixkitClip(chosen.url, sharedVideoCache);
        if (downloaded) {
          pickedPath = downloaded;
          pickedMediaId = getMixkitMediaId(chosen.url);
          pickedType = 'video';
          sourceLabel = `Mixkit 精选匹配 MP4 (${kw}: ${chosen.name.slice(0, 28)})`;
          break;
        }
      }
    }

    // 3. 若配置了生图 API 且史料检索无命中，用本镜专属 imagePrompt 生成 9:16 电影静帧兜底（绝不塞无关风景！）
    if (!pickedPath && scene.imagePrompt) {
      const aiFallbackOut = path.join(params.outDir, `${scene.id}_fallback_ai.png`);
      const ok = await generateCinemaImageViaApi(scene.imagePrompt, scene.negativePromptEn, aiFallbackOut);
      if (ok) {
        pickedPath = aiFallbackOut;
        pickedMediaId = `ai_fb_${projectId}_${scene.id}`;
        pickedType = 'image';
        sourceLabel = '专属提示词 9:16 AI 电影生图';
      }
    }

    // 4. 非历史赛道扩容兜底：Wikimedia Commons 真实动态纪录片视频库（机器人赛道跳过泛词，避免拉出无关素材）
    if (!pickedPath && !isHistoryPillar && !/机器人|具身|灵巧手|机械臂|天轶/.test(topic)) {
      const wikiQuery = shotKeywords[0] || expandedPool[i % expandedPool.length] || 'technology';
      const wikiHit = await fetchUnusedWikimediaVideoClip(wikiQuery, sharedVideoCache, excludedIds);
      if (wikiHit) {
        pickedPath = wikiHit.localPath;
        pickedMediaId = wikiHit.mediaId;
        pickedType = 'video';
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

      if (pickedType === 'image') {
        imageFallbackCount++;
        updated.push({
          ...scene,
          mediaType: 'image',
          imagePath: pickedPath,
          imageAspect: pickedAspect,
          isArticlePhoto: pickedIsArticlePhoto,
          videoPath: undefined,
        });
      } else {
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
      }
    } else {
      // 宁缺毋滥：若无强相关实拍或原图，切入差异化科技/纪实动态信息图（同时避让前后相邻镜，相邻绝不重复！）
      htmlShotCount++;
      let fallbackDocKind: NonNullable<SceneItem['editorialSpec']>['kind'];
      if (params.pillar === 'huaxia-history') {
        fallbackDocKind = scene.editorialSpec?.bars?.length
          ? 'doc-scale-compare'
          : scene.editorialSpec?.mapRoute
          ? 'doc-nautical-map'
          : 'doc-mechanism-blueprint';
      } else if (i === 0) {
        fallbackDocKind = 'tech-hook-banner';
      } else {
        const prevKind = updated[i - 1]?.editorialSpec?.kind;
        const nextRaw = params.scenes[i + 1]?.editorialSpec?.kind;
        const nextKind = nextRaw && nextRaw !== 'real-footage' ? nextRaw : null;
        let picked: NonNullable<SceneItem['editorialSpec']>['kind'] | null = null;
        for (let offset = 0; offset < techFallbackKinds.length; offset++) {
          const cand = techFallbackKinds[(fallbackKindCursor + offset) % techFallbackKinds.length];
          if (cand !== prevKind && cand !== nextKind) {
            picked = cand;
            fallbackKindCursor = (fallbackKindCursor + offset + 1) % techFallbackKinds.length;
            break;
          }
        }
        fallbackDocKind = picked ?? techFallbackKinds[fallbackKindCursor++ % techFallbackKinds.length];
      }
      lastHtmlFallbackKind = fallbackDocKind;
      updated.push({
        ...scene,
        mediaType: 'html',
        editorialSpec: {
          ...(scene.editorialSpec ?? {
            kind: fallbackDocKind,
            kicker: scene.displayBadge || '核心解析',
            headline: scene.displayBadge || topic.slice(0, 14),
          }),
          kind: fallbackDocKind,
          kicker:
            fallbackDocKind === 'tech-hook-banner'
              ? scene.editorialSpec?.kicker || '重磅发布'
              : fallbackDocKind === 'tech-kpi-cards'
              ? '核心参数实测'
              : fallbackDocKind === 'tech-pipeline-flow'
              ? '技术架构链路'
              : fallbackDocKind === 'tech-scenario-grid'
              ? '四大落地场景'
              : fallbackDocKind === 'tech-versus-split'
              ? '新旧方案对照'
              : fallbackDocKind === 'tech-verdict-spotlight'
              ? '核心判断'
              : scene.displayBadge || '核心解析',
        },
      });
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

/**
 * 人工闸口 2 专用：单镜快速重生画面（不重跑整条片子，仅按本镜最新 imagePrompt / archiveQueries 重新出图或拉取新史料）
 */
export async function regenerateSingleSceneVisual(params: {
  scene: SceneItem;
  pillar: PillarId;
  topic: string;
  outDir: string;
  projectId: string;
  forbiddenConfusions?: string[];
}): Promise<SceneItem> {
  fs.mkdirSync(params.outDir, { recursive: true });
  const sharedVideoCache = path.join(store.getSettings().outputDir, '_video_cache');
  fs.mkdirSync(sharedVideoCache, { recursive: true });
  const forbidden = params.forbiddenConfusions ?? [];

  // 1. 优先用用户修改后的 imagePrompt 调用生图 API
  if (params.scene.imagePrompt) {
    const aiOut = path.join(params.outDir, `${params.scene.id}_regen_${Date.now()}.png`);
    const ok = await generateCinemaImageViaApi(
      params.scene.imagePrompt,
      params.scene.negativePromptEn,
      aiOut
    );
    if (ok) {
      return {
        ...params.scene,
        mediaType: 'image',
        imagePath: aiOut,
        videoPath: undefined,
        humanReviewRequired: false,
      };
    }
  }

  // 2. 其次按本镜 archiveQueries 拉取未用过的历史实景图（主动排除当前旧图）
  const { allUsed } = store.getUsedMediaIds(params.pillar, params.topic);
  const excludedIds = new Set<string>(allUsed);
  if (params.scene.imagePath) {
    excludedIds.add(path.basename(params.scene.imagePath));
  }
  const queries = buildHistoricalWikimediaQueries(
    params.topic,
    params.scene.narration,
    params.scene.archiveQueries
  );
  for (const q of shuffleArray(queries).slice(0, 5)) {
    const hit = await fetchUnusedWikimediaHistoricalImage(q, sharedVideoCache, excludedIds, forbidden);
    if (hit) {
      store.recordMediaUsage([
        {
          mediaId: hit.mediaId,
          pillar: params.pillar,
          topic: params.topic,
          projectId: params.projectId,
          usedAt: new Date().toISOString(),
        },
      ]);
      return {
        ...params.scene,
        mediaType: 'image',
        imagePath: hit.localPath,
        videoPath: undefined,
        humanReviewRequired: false,
      };
    }
  }

  // 3. 兜底切换到暗金纪录片蓝图/航线动效
  const fallbackKind =
    params.scene.editorialSpec?.mapRoute
      ? 'doc-nautical-map'
      : params.scene.editorialSpec?.bars && params.scene.editorialSpec.bars.length > 0
      ? 'doc-scale-compare'
      : 'doc-mechanism-blueprint';
  return {
    ...params.scene,
    mediaType: 'html',
    imagePath: undefined,
    videoPath: undefined,
    editorialSpec: {
      ...(params.scene.editorialSpec ?? {
        kind: fallbackKind,
        kicker: params.scene.displayBadge || '纪实档案',
        headline: params.scene.displayBadge || params.topic.slice(0, 12),
      }),
      kind: fallbackKind,
    },
    humanReviewRequired: false,
  };
}
