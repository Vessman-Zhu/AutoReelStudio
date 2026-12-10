import fs from 'fs';
import path from 'path';
import type { PillarId } from '../../shared/types';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

/**
 * 经本机实测 HTTP 200 验证的 Mixkit 影视级情绪精准原声曲库（彻底替代随机盲搜）
 * - huaxia-history: 宏大史诗管弦 (Mixkit Epic #322)
 * - china-tech:     燃向现代电影原声 (Mixkit Cinematic #614)
 * - west-insight:   冷峻悬疑纪实原声 (Mixkit Dramatic #493)
 */
const CURATED_MIXKIT_SCORES: Record<PillarId, string[]> = {
  'huaxia-history': [
    'https://assets.mixkit.co/music/322/322.mp3',
    'https://assets.mixkit.co/music/614/614.mp3',
  ],
  'china-tech': [
    'https://assets.mixkit.co/music/614/614.mp3',
    'https://assets.mixkit.co/music/871/871.mp3',
  ],
  'west-insight': [
    'https://assets.mixkit.co/music/493/493.mp3',
    'https://assets.mixkit.co/music/614/614.mp3',
  ],
};

// 经实测 HTTP 200 的好莱坞低频冲击音效 & 转场 Whoosh 音效
const SFX_URLS = {
  boom: 'https://assets.mixkit.co/active_storage/sfx/1492/1492-preview.mp3',
  whoosh: 'https://assets.mixkit.co/active_storage/sfx/1143/1143-preview.mp3',
};

async function downloadAudioIfMissing(url: string, localPath: string): Promise<string | null> {
  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 20_000) {
    return localPath;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 15_000) return null;
    fs.writeFileSync(localPath, buf);
    return localPath;
  } catch {
    return null;
  }
}

function synthesizeFallbackSubDrone(mood: PillarId, filePath: string, durationSeconds = 60): string {
  const sampleRate = 22050;
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const pcm = Buffer.alloc(44 + totalSamples * 2);

  pcm.write('RIFF', 0);
  pcm.writeUInt32LE(36 + totalSamples * 2, 4);
  pcm.write('WAVE', 8);
  pcm.write('fmt ', 12);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(sampleRate, 24);
  pcm.writeUInt32LE(sampleRate * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36);
  pcm.writeUInt32LE(totalSamples * 2, 40);

  const roots: Record<PillarId, number[]> = {
    'huaxia-history': [73.42, 82.41, 65.41, 73.42],
    'china-tech': [65.41, 87.31, 73.42, 98.0],
    'west-insight': [55.0, 58.27, 55.0, 49.0],
  };
  const prog = roots[mood] ?? roots['china-tech'];

  let lp = 0;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const root = prog[Math.floor(t / 4.0) % prog.length];
    let raw =
      Math.sin(2 * Math.PI * root * t) * 0.45 +
      Math.sin(2 * Math.PI * root * 1.5 * t) * 0.22;
    const beatPos = t % 2.0;
    if (beatPos < 0.28) {
      raw += Math.sin(2 * Math.PI * (85 * Math.exp(-beatPos * 5) + 38) * beatPos) * Math.exp(-beatPos * 12) * 0.38;
    }
    lp += 0.08 * (raw - lp);
    const val = Math.max(-1, Math.min(1, lp * 0.65));
    pcm.writeInt16LE(Math.round(val * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, pcm);
  return filePath;
}

export async function ensureCinemaAudioPack(
  mood: PillarId,
  outDir: string
): Promise<{ bgmPath: string; sfxBoomPath?: string; sfxWhooshPath?: string }> {
  fs.mkdirSync(outDir, { recursive: true });

  // 1. 情绪精准匹配的 Mixkit 影视原声 MP3
  let bgmPath: string | null = null;
  const scoreUrls = CURATED_MIXKIT_SCORES[mood] ?? CURATED_MIXKIT_SCORES['china-tech'];
  for (let i = 0; i < scoreUrls.length; i++) {
    const target = path.join(outDir, `mixkit_score_${mood}_${i}.mp3`);
    bgmPath = await downloadAudioIfMissing(scoreUrls[i], target);
    if (bgmPath) break;
  }

  if (!bgmPath) {
    const fallback = path.join(outDir, `drone_${mood}.wav`);
    bgmPath = fs.existsSync(fallback) ? fallback : synthesizeFallbackSubDrone(mood, fallback, 65);
  }

  // 2. 好莱坞片头低频冲击音效 + 转场 Whoosh 音效
  const [sfxBoomPath, sfxWhooshPath] = await Promise.all([
    downloadAudioIfMissing(SFX_URLS.boom, path.join(outDir, 'sfx_cinema_boom.mp3')),
    downloadAudioIfMissing(SFX_URLS.whoosh, path.join(outDir, 'sfx_cinema_whoosh.mp3')),
  ]);

  return {
    bgmPath,
    sfxBoomPath: sfxBoomPath ?? undefined,
    sfxWhooshPath: sfxWhooshPath ?? undefined,
  };
}
