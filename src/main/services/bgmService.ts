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
  const dataSize = numSamples * 4; // 2 channels * 2 bytes
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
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
 * 1.2s 好莱坞预告片蓄力爬升音（Tension Riser）
 * 在重大视觉转折前 28 帧触发，用扫频空气感 + 上升和声脉冲把期待感拉到极致！
 */
function ensureRiserWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 120_000) return filePath;
  const sr = 44100;
  const dur = 1.2;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202601);

  let lpL = 0;
  let lpR = 0;
  let phase1 = 0;
  let phase2 = 0;

  for (let i = 0; i < n; i++) {
    const p = i / n; // 0 -> 1
    const env = Math.pow(p, 2.3) * (p > 0.94 ? (1 - p) / 0.06 : 1);
    const freq = 90 + Math.pow(p, 2.2) * 1450;
    phase1 += (2 * Math.PI * freq) / sr;
    phase2 += (2 * Math.PI * (freq * 1.503)) / sr;

    const cutoff = 0.02 + Math.pow(p, 1.8) * 0.42;
    const nL = rand();
    const nR = rand();
    lpL += cutoff * (nL - lpL);
    lpR += cutoff * (nR - lpR);

    // 结尾前加速心跳脉冲
    const pulse = 0.72 + 0.28 * Math.sin(2 * Math.PI * (3 + p * 18) * (i / sr));
    const harmonic = (Math.sin(phase1) * 0.42 + Math.sin(phase2) * 0.22) * pulse;
    const airL = (nL - lpL) * 0.48;
    const airR = (nR - lpR) * 0.48;

    L[i] = Math.tanh((harmonic + airL) * env * 1.45) * 0.78;
    R[i] = Math.tanh((harmonic + airR) * env * 1.45) * 0.78;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 1.5s 影院级超低频重炮砸落（Trailer Sub-Bass Drop Impact）
 * 在 0.25s BGM 真空静默结束的精准瞬间砸落，制造震撼胸腔的电影反转冲击！
 */
function ensureSubDropWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 150_000) return filePath;
  const sr = 44100;
  const dur = 1.5;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202602);

  let phase = 0;
  let subPhase = 0;
  let noiseLpL = 0;
  let noiseLpR = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const attack = t < 0.004 ? t / 0.004 : 1;
    // 主低音 115Hz -> 27Hz 指数下潜
    const f = 27 + 88 * Math.exp(-t * 6.5);
    phase += (2 * Math.PI * f) / sr;
    subPhase += (2 * Math.PI * (f * 0.5)) / sr;

    const bodyEnv = Math.exp(-t * 2.15) * attack;
    const subBody = (Math.sin(phase) * 0.78 + Math.sin(subPhase) * 0.32) * bodyEnv;

    // 前 50ms 金属瞬态撞击 + 0.6s 影院回声尾音
    const hitEnv = Math.exp(-t * 36) * attack;
    const metallic =
      (Math.sin(2 * Math.PI * 420 * t) * 0.4 + Math.sin(2 * Math.PI * 1180 * t) * 0.25) * hitEnv;

    const tailEnv = Math.exp(-t * 4.2) * attack;
    noiseLpL += 0.14 * (rand() - noiseLpL);
    noiseLpR += 0.14 * (rand() - noiseLpR);

    L[i] = Math.tanh((subBody + metallic + noiseLpL * 0.55 * tailEnv) * 1.55) * 0.92;
    R[i] = Math.tanh((subBody + metallic + noiseLpR * 0.55 * tailEnv) * 1.55) * 0.92;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 0.7s 数字现实撕裂与故障电流音（Glitch Reality Tear）
 * 适配欧美日韩「故障撕裂」与中国科技「全息激光扫描」！
 */
function ensureGlitchTearWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 80_000) return filePath;
  const sr = 44100;
  const dur = 0.72;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202603);

  let holdL = 0;
  let holdR = 0;
  let fmPhase = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = (t < 0.005 ? t / 0.005 : 1) * Math.exp(-t * 4.4);
    // 阶梯降采样（Bit-crush / Sample-and-hold）营造真实数字撕裂感
    const holdStep = Math.max(4, Math.floor(14 + Math.sin(t * 75) * 10));
    if (i % holdStep === 0) {
      holdL = rand();
      holdR = rand();
    }
    const carrier = 260 + 1800 * Math.exp(-t * 9) + Math.sin(t * 190) * 320;
    fmPhase += (2 * Math.PI * carrier) / sr;
    const zzz = Math.sign(Math.sin(fmPhase)) * 0.35;
    // 撕裂瞬间加一层低频冲击
    const thump = Math.sin(2 * Math.PI * (75 * Math.exp(-t * 14) + 35) * t) * Math.exp(-t * 11) * 0.55;

    L[i] = Math.tanh((holdL * 0.45 + zzz + thump) * env * 1.35) * 0.82;
    R[i] = Math.tanh((holdR * 0.45 - zzz * 0.85 + thump) * env * 1.35) * 0.82;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 1.4s 史诗东方战鼓重击（Ancient Epic War Drum）
 * 适配华夏历史「水墨晕染 / 鎏金时空光门」与「双屏对立撞击」！
 */
function ensureEpicDrumWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 140_000) return filePath;
  const sr = 44100;
  const dur = 1.4;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202604);

  let phase = 0;
  let overtone = 0;
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const attack = t < 0.003 ? t / 0.003 : 1;
    // 鼓面张力微下弯 132Hz -> 58Hz
    const freq = 58 + 74 * Math.exp(-t * 18);
    phase += (2 * Math.PI * freq) / sr;
    overtone += (2 * Math.PI * (freq * 1.59)) / sr; // 鼓皮非谐振泛音

    const env = Math.exp(-t * 2.6) * attack;
    const skin = (Math.sin(phase) * 0.8 + Math.sin(overtone) * 0.28 * Math.exp(-t * 5.5)) * env;

    // 鼓槌木质击打感 + 大厅共鸣
    const malletEnv = Math.exp(-t * 48) * attack;
    lpL += 0.22 * (rand() - lpL);
    lpR += 0.22 * (rand() - lpR);
    const hall = Math.sin(2 * Math.PI * 116 * t + 0.4) * Math.exp(-t * 2.1) * 0.18;

    L[i] = Math.tanh((skin + lpL * malletEnv * 0.85 + hall) * 1.45) * 0.88;
    R[i] = Math.tanh((skin + lpR * malletEnv * 0.85 - hall * 0.7) * 1.45) * 0.88;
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

  // 本地 44.1kHz 立体声影视转折音效包（零外链依赖，毫秒级精准对齐）
  const sfxRiserPath = ensureRiserWav(path.join(outDir, 'sfx_riser_1200ms.wav'));
  const sfxImpactPath = ensureSubDropWav(path.join(outDir, 'sfx_sub_drop_1500ms.wav'));
  const sfxGlitchPath = ensureGlitchTearWav(path.join(outDir, 'sfx_glitch_rip_700ms.wav'));
  const sfxDrumPath = ensureEpicDrumWav(path.join(outDir, 'sfx_epic_drum_1400ms.wav'));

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
