import fs from 'fs';
import path from 'path';
import type { PillarId } from '../../shared/types';
import { store } from '../store/db';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

/**
 * 经本机实测 HTTP 200 验证的多曲目影视级电影原声轮换池
 * 每个赛道自动轮换不同曲目，确保相邻视频和同选题多批次配乐不重样！
 */
const CURATED_MIXKIT_SCORE_POOLS: Record<PillarId, string[]> = {
  'huaxia-history': [
    'https://assets.mixkit.co/music/322/322.mp3',
    'https://assets.mixkit.co/music/676/676.mp3',
    'https://assets.mixkit.co/music/184/184.mp3',
    'https://assets.mixkit.co/music/671/671.mp3',
  ],
  'china-tech': [
    'https://assets.mixkit.co/music/614/614.mp3',
    'https://assets.mixkit.co/music/871/871.mp3',
    'https://assets.mixkit.co/music/188/188.mp3',
    'https://assets.mixkit.co/music/676/676.mp3',
  ],
  'west-insight': [
    'https://assets.mixkit.co/music/493/493.mp3',
    'https://assets.mixkit.co/music/671/671.mp3',
    'https://assets.mixkit.co/music/184/184.mp3',
    'https://assets.mixkit.co/music/871/871.mp3',
  ],
};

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

/**
 * 写入标准 44.1kHz 16-bit 立体声 PCM WAV（Remotion / FFmpeg 零损耗直接混音）
 */
function writeStereoWav(filePath: string, left: Float32Array, right: Float32Array, sampleRate = 44100): string {
  const numSamples = left.length;
  const dataSize = numSamples * 4;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(filePath, buf);
  return filePath;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

/**
 * 1.45s 丝滑绒面气流过渡音（Silky Velvet Swell）
 * 跨越切点前后柔和推起再自然消散，无任何刺耳高频或突然断尾！
 */
function ensureSilkyRiserWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 140_000) return filePath;
  const sr = 44100;
  const dur = 1.45;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202611);

  let lp1L = 0;
  let lp2L = 0;
  let lp1R = 0;
  let lp2R = 0;
  let padPhase1 = 0;
  let padPhase2 = 0;

  for (let i = 0; i < n; i++) {
    const p = i / n;
    // 峰值在 72% 处（精准对齐画面切点），前段缓升、后段丝滑淡出
    const env =
      p < 0.72
        ? Math.pow(Math.sin((p / 0.72) * (Math.PI / 2)), 1.7)
        : Math.pow(Math.cos(((p - 0.72) / 0.28) * (Math.PI / 2)), 1.5);

    const freq = 130 + 180 * Math.sin(p * Math.PI * 0.85);
    padPhase1 += (2 * Math.PI * freq) / sr;
    padPhase2 += (2 * Math.PI * (freq * 1.498)) / sr;

    // 二阶低通滤波柔化空气感（去除刺耳嘶嘶声）
    const alpha = 0.012 + 0.065 * Math.sin(p * Math.PI);
    lp1L += alpha * (rand() - lp1L);
    lp2L += alpha * (lp1L - lp2L);
    lp1R += alpha * (rand() - lp1R);
    lp2R += alpha * (lp1R - lp2R);

    const warmPad = Math.sin(padPhase1) * 0.28 + Math.sin(padPhase2) * 0.16;
    L[i] = Math.tanh((warmPad + lp2L * 1.35) * env) * 0.62;
    R[i] = Math.tanh((warmPad + lp2R * 1.35) * env) * 0.62;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 1.6s 温润影院低频托底（Silky Cinema Sub Cushion）
 * 28ms 柔缓起音 + 72Hz→34Hz 丝绒下潜，圆润厚重、零爆音零刺耳金属声！
 */
function ensureSilkySubDropWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 160_000) return filePath;
  const sr = 44100;
  const dur = 1.6;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202612);

  let phase = 0;
  let warmHarm = 0;
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    // 28ms 丝滑半正弦起音，杜绝瞬态“啪”声
    const attack = t < 0.028 ? Math.sin((t / 0.028) * (Math.PI / 2)) : 1;
    const tailFade = t > dur - 0.18 ? Math.max(0, (dur - t) / 0.18) : 1;
    const f = 34 + 38 * Math.exp(-t * 3.8);
    phase += (2 * Math.PI * f) / sr;
    warmHarm += (2 * Math.PI * (f * 2.0)) / sr;

    const env = Math.exp(-t * 2.0) * attack * tailFade;
    const sub = (Math.sin(phase) * 0.78 + Math.sin(warmHarm) * 0.16 * Math.exp(-t * 4.5)) * env;

    lpL += 0.035 * (rand() - lpL);
    lpR += 0.035 * (rand() - lpR);
    const airEnv = Math.exp(-t * 3.2) * attack * tailFade;

    L[i] = Math.tanh((sub + lpL * 0.45 * airEnv) * 1.1) * 0.76;
    R[i] = Math.tanh((sub + lpR * 0.45 * airEnv) * 1.1) * 0.76;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 0.9s 科技流光磁力扫屏音（Silky Cyber Shimmer Whoosh）
 * 取代刺耳方波电流，采用纯净滤波气流 + 晶莹泛音滑移，既具科技感又丝般顺滑！
 */
function ensureSilkyShimmerWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 90_000) return filePath;
  const sr = 44100;
  const dur = 0.9;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202613);

  let lp1L = 0;
  let lp2L = 0;
  let lp1R = 0;
  let lp2R = 0;
  let ph1 = 0;
  let ph2 = 0;

  for (let i = 0; i < n; i++) {
    const p = i / n;
    const t = i / sr;
    const env = Math.sin(p * Math.PI) * Math.exp(-t * 1.35);
    const sweepFreq = 320 + 520 * Math.sin(p * Math.PI);
    ph1 += (2 * Math.PI * sweepFreq) / sr;
    ph2 += (2 * Math.PI * (sweepFreq * 1.5)) / sr;

    const alpha = 0.02 + 0.08 * Math.sin(p * Math.PI);
    lp1L += alpha * (rand() - lp1L);
    lp2L += alpha * (lp1L - lp2L);
    lp1R += alpha * (rand() - lp1R);
    lp2R += alpha * (lp1R - lp2R);

    const tone = (Math.sin(ph1) * 0.25 + Math.sin(ph2) * 0.14) * env;
    const sub = Math.sin(2 * Math.PI * (62 + 24 * (1 - p)) * t) * Math.sin(p * Math.PI) * 0.32;

    L[i] = Math.tanh((tone + sub + lp2L * 1.2 * env) * 1.05) * 0.68;
    R[i] = Math.tanh((tone * 0.92 + sub + lp2R * 1.2 * env) * 1.05) * 0.68;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 1.5s 绒槌交响定音鼓（Silky Felt Timpani Swell）
 * 18ms 绒槌软起音 + 温暖大厅共鸣，宏大史诗且绝不突兀吓人！
 */
function ensureSilkyTimpaniWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 150_000) return filePath;
  const sr = 44100;
  const dur = 1.5;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202614);

  let phase = 0;
  let overtone = 0;
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const attack = t < 0.018 ? Math.sin((t / 0.018) * (Math.PI / 2)) : 1;
    const tailFade = t > dur - 0.18 ? Math.max(0, (dur - t) / 0.18) : 1;
    const freq = 65 + 24 * Math.exp(-t * 10);
    phase += (2 * Math.PI * freq) / sr;
    overtone += (2 * Math.PI * (freq * 1.5)) / sr;

    const env = Math.exp(-t * 2.2) * attack * tailFade;
    const skin = (Math.sin(phase) * 0.72 + Math.sin(overtone) * 0.22 * Math.exp(-t * 4.5)) * env;

    lpL += 0.05 * (rand() - lpL);
    lpR += 0.05 * (rand() - lpR);
    const feltEnv = Math.exp(-t * 14) * attack;
    const hall = Math.sin(2 * Math.PI * 130 * t + 0.35) * Math.exp(-t * 2.4) * 0.12 * attack * tailFade;

    L[i] = Math.tanh((skin + lpL * feltEnv * 0.5 + hall) * 1.1) * 0.74;
    R[i] = Math.tanh((skin + lpR * feltEnv * 0.5 - hall * 0.7) * 1.1) * 0.74;
  }
  return writeStereoWav(filePath, L, R, sr);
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
      raw +=
        Math.sin(2 * Math.PI * (85 * Math.exp(-beatPos * 5) + 38) * beatPos) *
        Math.exp(-beatPos * 12) *
        0.38;
    }
    lp += 0.08 * (raw - lp);
    const val = Math.max(-1, Math.min(1, lp * 0.65));
    pcm.writeInt16LE(Math.round(val * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, pcm);
  return filePath;
}

export interface CinemaAudioPack {
  bgmPath: string;
  sfxBoomPath?: string;
  sfxWhooshPath?: string;
  sfxRiserPath: string;
  sfxImpactPath: string;
  sfxGlitchPath: string;
  sfxDrumPath: string;
}

export async function ensureCinemaAudioPack(
  mood: PillarId,
  outDir: string
): Promise<CinemaAudioPack> {
  fs.mkdirSync(outDir, { recursive: true });

  const pool = CURATED_MIXKIT_SCORE_POOLS[mood] ?? CURATED_MIXKIT_SCORE_POOLS['china-tech'];
  const startIdx = store.nextBgmCursor(mood, pool.length);

  let bgmPath: string | null = null;
  for (let offset = 0; offset < pool.length; offset++) {
    const idx = (startIdx + offset) % pool.length;
    const url = pool[idx];
    const idMatch = url.match(/\/(\d+)\.mp3/);
    const trackId = idMatch ? idMatch[1] : String(idx);
    const target = path.join(outDir, `mixkit_score_${trackId}.mp3`);
    bgmPath = await downloadAudioIfMissing(url, target);
    if (bgmPath) break;
  }

  if (!bgmPath) {
    const fallback = path.join(outDir, `drone_${mood}.wav`);
    bgmPath = fs.existsSync(fallback) ? fallback : synthesizeFallbackSubDrone(mood, fallback, 65);
  }

  // v2 丝滑院线级转场音效包（柔化起音/消散尾音，彻底告别生硬断音与刺耳电流声）
  const sfxRiserPath = ensureSilkyRiserWav(path.join(outDir, 'sfx_riser_silky_v2.wav'));
  const sfxImpactPath = ensureSilkySubDropWav(path.join(outDir, 'sfx_sub_drop_silky_v2.wav'));
  const sfxGlitchPath = ensureSilkyShimmerWav(path.join(outDir, 'sfx_glitch_silky_v2.wav'));
  const sfxDrumPath = ensureSilkyTimpaniWav(path.join(outDir, 'sfx_drum_silky_v2.wav'));

  const [sfxBoomPath, sfxWhooshPath] = await Promise.all([
    downloadAudioIfMissing(SFX_URLS.boom, path.join(outDir, 'sfx_cinema_boom.mp3')),
    downloadAudioIfMissing(SFX_URLS.whoosh, path.join(outDir, 'sfx_cinema_whoosh.mp3')),
  ]);

  return {
    bgmPath,
    sfxBoomPath: sfxBoomPath ?? sfxImpactPath,
    sfxWhooshPath: sfxWhooshPath ?? undefined,
    sfxRiserPath,
    sfxImpactPath,
    sfxGlitchPath,
    sfxDrumPath,
  };
}
