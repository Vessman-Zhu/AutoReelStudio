import fs from 'fs';
import path from 'path';
import type { PillarId, SfxKind } from '../../shared/types';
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

/**
 * v5.0 历史纪实原声低频配乐生成器（彻底淘汰现代轻电音/科技评测风 BGM！）：
 * 低音大提琴五度铺底 + 柔和古琴/箫泛音点缀 + 极轻毛毡定音鼓呼吸感，44.1kHz 立体声无损 WAV
 */
function ensureHistoricalDocumentaryScoreWav(filePath: string, durationSeconds = 72): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 2_000_000) return filePath;
  const sr = 44100;
  const n = Math.floor(sr * durationSeconds);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  // D 小调中国五声音阶低沉弦乐和声行进（D2 - Bb1 - C2 - A1）
  const chordRoots = [73.42, 58.27, 65.41, 55.0];
  const pentatonicOvertones = [293.66, 329.63, 392.0, 440.0, 523.25];
  let phaseRoot = 0;
  let phaseFifth = 0;
  let phaseOct = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const chordIdx = Math.floor(t / 6.0) % chordRoots.length;
    const localBarT = t % 6.0;
    const root = chordRoots[chordIdx];

    phaseRoot += (2 * Math.PI * root) / sr;
    phaseFifth += (2 * Math.PI * (root * 1.498)) / sr;
    phaseOct += (2 * Math.PI * (root * 2.002)) / sr;

    // 柔和弓弦呼吸包络
    const swell = 0.72 + 0.28 * Math.sin((localBarT / 6.0) * Math.PI);
    const cello =
      (Math.sin(phaseRoot) * 0.42 +
        Math.sin(phaseFifth) * 0.22 +
        Math.sin(phaseOct) * 0.1) *
      swell;

    // 每 3 秒轻拨一声古琴/泛音共鸣
    const pluckT = t % 3.0;
    const noteFreq = pentatonicOvertones[(Math.floor(t / 3.0) * 3) % pentatonicOvertones.length];
    const pluckEnv = pluckT < 1.8 ? Math.exp(-pluckT * 2.8) * Math.min(1, pluckT / 0.025) : 0;
    const guqin =
      (Math.sin(2 * Math.PI * noteFreq * pluckT) * 0.14 +
        Math.sin(2 * Math.PI * noteFreq * 2 * pluckT) * 0.05) *
      pluckEnv;

    // 每 6 秒深沉毛毡定音鼓铺底
    const drumEnv = localBarT < 0.7 ? Math.exp(-localBarT * 5.2) * Math.min(1, localBarT / 0.02) : 0;
    const drum = Math.sin(2 * Math.PI * (56 + 18 * Math.exp(-localBarT * 9)) * localBarT) * drumEnv * 0.24;

    const fadeEnds =
      t < 1.0 ? t : t > durationSeconds - 1.5 ? Math.max(0, (durationSeconds - t) / 1.5) : 1;

    L[i] = Math.tanh((cello + guqin * 0.85 + drum) * 0.9) * 0.58 * fadeEnds;
    R[i] = Math.tanh((cello * 0.96 + guqin * 1.15 + drum) * 0.9) * 0.58 * fadeEnds;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 2.2s 低沉海浪与木船轻摇环境音效（ocean-waves）
 */
function ensureOceanWavesSfxWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 120_000) return filePath;
  const sr = 44100;
  const dur = 2.4;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202621);
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.sin((t / dur) * Math.PI);
    const alpha = 0.018 + 0.025 * Math.sin(t * 2.1);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    const sub = Math.sin(2 * Math.PI * 52 * t) * 0.14;
    L[i] = Math.tanh((lpL * 2.2 + sub) * env) * 0.52;
    R[i] = Math.tanh((lpR * 2.2 + sub) * env) * 0.52;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 1.2s 木构/造船敲击与榫卯稳固音效（wood-creak）
 */
function ensureWoodCreakSfxWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 80_000) return filePath;
  const sr = 44100;
  const dur = 1.2;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const hit1 = t < 0.35 ? Math.exp(-t * 14) * Math.sin(2 * Math.PI * (165 + 45 * Math.exp(-t * 20)) * t) : 0;
    const t2 = t - 0.28;
    const hit2 = t2 > 0 && t2 < 0.4 ? Math.exp(-t2 * 16) * Math.sin(2 * Math.PI * 210 * t2) * 0.7 : 0;
    const val = (hit1 + hit2) * 0.55;
    L[i] = val;
    R[i] = val * 0.94;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 1.1s 羊皮海图/古籍竹简翻页声（parchment-flip）
 */
function ensureParchmentFlipSfxWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 80_000) return filePath;
  const sr = 44100;
  const dur = 1.1;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202623);
  let lp = 0;
  let hp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const p = t / dur;
    const env = Math.sin(p * Math.PI) * Math.exp(-Math.abs(p - 0.38) * 5);
    const r = rand();
    lp += 0.14 * (r - lp);
    hp = lp - hp * 0.72;
    L[i] = Math.tanh(hp * env * 1.8) * 0.44;
    R[i] = Math.tanh(hp * env * 1.6) * 0.44;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 1.6s 古黄铜罗盘/编钟微鸣（brass-chime）
 */
function ensureBrassChimeSfxWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 100_000) return filePath;
  const sr = 44100;
  const dur = 1.6;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = Math.min(1, t / 0.012);
    const env = Math.exp(-t * 2.6) * atk;
    const s =
      Math.sin(2 * Math.PI * 587.33 * t) * 0.45 +
      Math.sin(2 * Math.PI * 880 * t) * 0.22 +
      Math.sin(2 * Math.PI * 1174.66 * t) * 0.1;
    L[i] = s * env * 0.42;
    R[i] = s * env * 0.45;
  }
  return writeStereoWav(filePath, L, R, sr);
}

export interface CinemaAudioPack {
  bgmPath: string;
  sfxBoomPath?: string;
  sfxWhooshPath?: string;
  sfxRiserPath: string;
  sfxImpactPath: string;
  sfxGlitchPath: string;
  sfxDrumPath: string;
  sfxByKind: Record<SfxKind, string>;
}

/**
 * v6.0 现代硬核科技脉冲配乐生成器（112 BPM，彻底告别缓慢哀伤的钢琴挽歌 614.mp3！）：
 * 温暖模拟低音脉冲 + 克制清脆电子节拍 + 宽广大气科技五度铺底，44.1kHz 立体声无损 WAV
 */
function ensureModernTechPulseScoreWav(filePath: string, durationSeconds = 72): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 2_000_000) return filePath;
  const sr = 44100;
  const n = Math.floor(sr * durationSeconds);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202660);

  const bpm = 112;
  const beatDur = 60 / bpm; // ~0.5357s
  const stepDur = beatDur / 2; // 8th note pulse
  // A 小调现代科技和声进行：Am - F - C - G (每 2 小节换一次)
  const bassRoots = [55.0, 43.65, 65.41, 49.0];
  const arpSets = [
    [220.0, 261.63, 329.63, 440.0],
    [174.61, 220.0, 261.63, 349.23],
    [196.0, 261.63, 329.63, 392.0],
    [196.0, 246.94, 293.66, 392.0],
  ];

  let padPh1 = 0;
  let padPh2 = 0;
  let hatHp = 0;
  let hatLp = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const barIdx = Math.floor(t / (beatDur * 8)) % bassRoots.length;
    const root = bassRoots[barIdx];
    const arp = arpSets[barIdx];

    // 1. 温暖宽广的合成器铺底（不抢人声中频）
    padPh1 += (2 * Math.PI * (root * 2)) / sr;
    padPh2 += (2 * Math.PI * (root * 3)) / sr;
    const padEnv = 0.78 + 0.22 * Math.sin(t * 0.65);
    const pad = (Math.sin(padPh1) * 0.14 + Math.sin(padPh2) * 0.08) * padEnv;

    // 2. 八分音符低频脉冲贝斯（轻盈推进节奏感）
    const stepIdx = Math.floor(t / stepDur);
    const stepT = t % stepDur;
    const bassEnv = Math.exp(-stepT * 7.5) * Math.min(1, stepT / 0.008);
    const bass = Math.sin(2 * Math.PI * (root * 2) * stepT) * bassEnv * 0.24;

    // 3. 克制柔和的四拍底鼓（心跳推进感）
    const beatT = t % beatDur;
    const kickEnv = beatT < 0.18 ? Math.exp(-beatT * 18) * Math.min(1, beatT / 0.006) : 0;
    const kick = Math.sin(2 * Math.PI * (52 + 64 * Math.exp(-beatT * 28)) * beatT) * kickEnv * 0.28;

    // 4. 柔和反拍微弱 Hi-hat（提神不吵耳）
    const offBeatT = (t + beatDur * 0.5) % beatDur;
    const rawN = rand();
    hatLp += 0.25 * (rawN - hatLp);
    hatHp = rawN - hatLp;
    const hatEnv = offBeatT < 0.045 ? Math.exp(-offBeatT * 75) : 0;
    const hat = hatHp * hatEnv * 0.032;

    // 5. 极克制的清透五度琶音点缀
    const arpFreq = arp[stepIdx % arp.length];
    const arpEnv = Math.exp(-stepT * 6.0) * Math.min(1, stepT / 0.01);
    const arpNote = Math.sin(2 * Math.PI * arpFreq * stepT) * arpEnv * 0.045;

    const fadeEnds =
      t < 0.8 ? t / 0.8 : t > durationSeconds - 1.5 ? Math.max(0, (durationSeconds - t) / 1.5) : 1;

    L[i] = Math.tanh((pad + bass + kick + hat + arpNote * 1.1) * 0.95) * 0.56 * fadeEnds;
    R[i] = Math.tanh((pad * 0.96 + bass + kick + hat * 0.9 + arpNote * 0.85) * 0.95) * 0.56 * fadeEnds;
  }
  return writeStereoWav(filePath, L, R, sr);
}

/**
 * 0.42s 极简克制转场微风声（彻底取代刺耳的 glitch 怪叫！）
 */
function ensureSubtleWhooshWav(filePath: string): string {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 40_000) return filePath;
  const sr = 44100;
  const dur = 0.42;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = makeRng(202661);
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const env = Math.pow(Math.sin(p * Math.PI), 1.8);
    const alpha = 0.025 + 0.09 * Math.sin(p * Math.PI);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    const sub = Math.sin(2 * Math.PI * (85 - 32 * p) * (i / sr)) * 0.22;
    L[i] = Math.tanh((lpL * 1.1 + sub) * env) * 0.36;
    R[i] = Math.tanh((lpR * 1.1 + sub) * env) * 0.36;
  }
  return writeStereoWav(filePath, L, R, sr);
}

export async function ensureCinemaAudioPack(
  mood: PillarId,
  outDir: string
): Promise<CinemaAudioPack> {
  fs.mkdirSync(outDir, { recursive: true });

  let bgmPath: string | null = null;

  // 华夏历史赛道：沉稳大提琴/古琴/定音鼓纪实配乐
  if (mood === 'huaxia-history') {
    bgmPath = ensureHistoricalDocumentaryScoreWav(
      path.join(outDir, 'doc_score_history_cello_v5.wav'),
      72
    );
  } else if (mood === 'china-tech') {
    // v6.0 硬核科技赛道强制使用 112 BPM 现代科技脉冲配乐（彻底淘汰哀伤钢琴 614.mp3！）
    bgmPath = ensureModernTechPulseScoreWav(
      path.join(outDir, 'tech_pulse_score_v6.wav'),
      72
    );
  } else {
    const pool = CURATED_MIXKIT_SCORE_POOLS[mood] ?? CURATED_MIXKIT_SCORE_POOLS['west-insight'];
    const startIdx = store.nextBgmCursor(mood, pool.length);
    for (let offset = 0; offset < pool.length; offset++) {
      const idx = (startIdx + offset) % pool.length;
      const url = pool[idx];
      const idMatch = url.match(/\/(\d+)\.mp3/);
      const trackId = idMatch ? idMatch[1] : String(idx);
      const target = path.join(outDir, `mixkit_score_${trackId}.mp3`);
      bgmPath = await downloadAudioIfMissing(url, target);
      if (bgmPath) break;
    }
  }

  if (!bgmPath) {
    const fallback = path.join(outDir, `drone_${mood}.wav`);
    bgmPath = fs.existsSync(fallback) ? fallback : synthesizeFallbackSubDrone(mood, fallback, 65);
  }

  const sfxRiserPath = ensureSilkyRiserWav(path.join(outDir, 'sfx_riser_silky_v2.wav'));
  const sfxImpactPath = ensureSilkySubDropWav(path.join(outDir, 'sfx_sub_drop_silky_v2.wav'));
  const sfxGlitchPath = ensureSubtleWhooshWav(path.join(outDir, 'sfx_subtle_whoosh_v6.wav'));
  const sfxDrumPath = ensureSilkyTimpaniWav(path.join(outDir, 'sfx_drum_silky_v2.wav'));

  // v6.0 克制环境与转场音效（科技赛道不再使用刺耳 glitch！）
  const oceanPath = ensureOceanWavesSfxWav(path.join(outDir, 'sfx_ocean_waves_v5.wav'));
  const woodPath = ensureWoodCreakSfxWav(path.join(outDir, 'sfx_wood_creak_v5.wav'));
  const parchmentPath = ensureParchmentFlipSfxWav(path.join(outDir, 'sfx_parchment_flip_v5.wav'));
  const brassPath = ensureBrassChimeSfxWav(path.join(outDir, 'sfx_brass_chime_v5.wav'));

  const sfxByKind: Record<SfxKind, string> = {
    'ocean-waves': oceanPath,
    'wood-creak': woodPath,
    'parchment-flip': parchmentPath,
    'brass-chime': brassPath,
    'deep-drum': sfxDrumPath,
    'wind-ambience': oceanPath,
    'sub-whoosh': sfxGlitchPath,
    'radar-pulse': sfxGlitchPath,
    'metal-lock': woodPath,
  };

  return {
    bgmPath,
    sfxBoomPath: sfxImpactPath,
    sfxWhooshPath: sfxRiserPath,
    sfxRiserPath,
    sfxImpactPath,
    sfxGlitchPath,
    sfxDrumPath,
    sfxByKind,
  };
}
