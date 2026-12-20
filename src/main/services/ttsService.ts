import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { VOICE_OPTIONS, type SceneItem, type WordTiming } from '../../shared/types';
import {
  buildCinemaSubtitles,
  normalizeSubtitleDisplayText,
  prepareTextForTts,
} from '../../shared/speechSubtitle';

const EDGE_TTS_SPACE = 'https://innoai-edge-tts-text-to-speech.hf.space';

function measureMp3DurationSeconds(filePath: string, fallbackTextLength: number): number {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 128) return Math.max(2.6, fallbackTextLength / 5.0);

    let offset = 0;
    if (buf.toString('ascii', 0, 3) === 'ID3' && buf.length > 10) {
      const size =
        ((buf[6] & 0x7f) << 21) |
        ((buf[7] & 0x7f) << 14) |
        ((buf[8] & 0x7f) << 7) |
        (buf[9] & 0x7f);
      offset = 10 + size;
    }

    const bitratesV1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
    const bitratesV2L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
    const sampleRatesV1 = [44100, 48000, 32000];
    const sampleRatesV2 = [22050, 24000, 16000];
    const sampleRatesV25 = [11025, 12000, 8000];

    let totalSeconds = 0;
    let frameCount = 0;

    while (offset + 4 <= buf.length) {
      if (buf[offset] === 0xff && (buf[offset + 1] & 0xe0) === 0xe0) {
        const versionBits = (buf[offset + 1] >> 3) & 0x03;
        const layerBits = (buf[offset + 1] >> 1) & 0x03;
        const bitrateIdx = (buf[offset + 2] >> 4) & 0x0f;
        const sampleIdx = (buf[offset + 2] >> 2) & 0x03;
        const padding = (buf[offset + 2] >> 1) & 0x01;

        if (versionBits !== 1 && layerBits === 1 && bitrateIdx > 0 && bitrateIdx < 15 && sampleIdx < 3) {
          const isV1 = versionBits === 3;
          const bitrate = (isV1 ? bitratesV1L3[bitrateIdx] : bitratesV2L3[bitrateIdx]) * 1000;
          const sampleRate =
            versionBits === 3
              ? sampleRatesV1[sampleIdx]
              : versionBits === 2
              ? sampleRatesV2[sampleIdx]
              : sampleRatesV25[sampleIdx];
          const samplesPerFrame = isV1 ? 1152 : 576;
          const frameLen = Math.floor(((isV1 ? 144 : 72) * bitrate) / sampleRate) + padding;

          if (frameLen > 4 && offset + frameLen <= buf.length) {
            totalSeconds += samplesPerFrame / sampleRate;
            frameCount++;
            offset += frameLen;
            continue;
          }
        }
      }
      offset++;
    }

    // v6.0 紧凑 0.10s 快节奏气口，告别冷场拖沓
    if (frameCount > 5 && totalSeconds >= 1 && totalSeconds <= 180) {
      return Number((totalSeconds + 0.1).toFixed(2));
    }
    const approx = buf.length / 6000;
    if (approx >= 1.2 && approx <= 120) {
      return Number((approx + 0.1).toFixed(2));
    }
  } catch {
    // ignore
  }
  return Math.max(2.8, Number((fallbackTextLength / 5.0).toFixed(2)));
}

function readWavDurationSeconds(filePath: string, fallbackTextLength: number): number {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF') {
      let offset = 12;
      let byteRate = 0;
      let dataSize = 0;
      while (offset + 8 <= buf.length) {
        const chunkId = buf.toString('ascii', offset, offset + 4);
        const chunkSize = buf.readUInt32LE(offset + 4);
        if (chunkId === 'fmt ' && offset + 20 <= buf.length) {
          byteRate = buf.readUInt32LE(offset + 16);
        } else if (chunkId === 'data') {
          dataSize = chunkSize;
          break;
        }
        offset += 8 + chunkSize + (chunkSize % 2);
      }
      if (byteRate > 0 && dataSize > 0) {
        const sec = dataSize / byteRate;
        if (sec >= 0.5 && sec <= 180) {
          return Number((sec + 0.18).toFixed(2));
        }
      }
    }
  } catch {
    // ignore
  }
  return Math.max(2.8, Number((fallbackTextLength / 5.0).toFixed(2)));
}

function resolveGradioVoiceLabel(voiceId: string): string {
  const found = VOICE_OPTIONS.find((v) => v.id === voiceId || v.gradioLabel === voiceId);
  if (found) return found.gradioLabel;
  if (voiceId.includes(' - ')) return voiceId;
  return 'zh-CN-YunjianNeural - zh-CN (Male)';
}

async function synthesizeWithNeuralSpace(
  text: string,
  voiceId: string,
  mp3Path: string,
  rate = 6
): Promise<boolean> {
  const voiceLabel = resolveGradioVoiceLabel(voiceId);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const postRes = await fetch(`${EDGE_TTS_SPACE}/gradio_api/call/tts_interface`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AutoReelStudio/3.0',
        },
        body: JSON.stringify({ data: [text, voiceLabel, rate, 0] }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!postRes.ok) continue;

      const { event_id } = (await postRes.json()) as { event_id?: string };
      if (!event_id) continue;

      const sseController = new AbortController();
      const sseTimer = setTimeout(() => sseController.abort(), 30000);
      const sseRes = await fetch(`${EDGE_TTS_SPACE}/gradio_api/call/tts_interface/${event_id}`, {
        headers: { 'User-Agent': 'AutoReelStudio/3.0' },
        signal: sseController.signal,
      });
      const sseText = await sseRes.text();
      clearTimeout(sseTimer);

      const dataLine = sseText
        .split('\n')
        .reverse()
        .find((line) => line.startsWith('data: '));
      if (!dataLine) continue;

      const payload = JSON.parse(dataLine.slice(6)) as Array<{ url?: string } | null>;
      const audioUrl = payload?.[0]?.url;
      if (!audioUrl) continue;

      const dlController = new AbortController();
      const dlTimer = setTimeout(() => dlController.abort(), 25000);
      const audioRes = await fetch(audioUrl, {
        headers: { 'User-Agent': 'AutoReelStudio/3.0' },
        signal: dlController.signal,
      });
      clearTimeout(dlTimer);
      if (!audioRes.ok) continue;

      const arr = await audioRes.arrayBuffer();
      if (arr.byteLength < 1024) continue;

      fs.writeFileSync(mp3Path, Buffer.from(arr));
      return true;
    } catch {
      // retry once
    }
  }
  return false;
}

async function synthesizeWithWindowsSpeech(text: string, wavPath: string): Promise<boolean> {
  if (process.platform !== 'win32') return false;

  const textFile = `${wavPath}.txt`;
  const psFile = `${wavPath}.ps1`;
  fs.writeFileSync(textFile, text, 'utf-8');

  const psScript = `param([string]$TextPath, [string]$OutWav)
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$zhVoice = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'zh*' } | Select-Object -First 1
if ($zhVoice) { $synth.SelectVoice($zhVoice.VoiceInfo.Name) }
$synth.Rate = 2
$synth.Volume = 100
$synth.SetOutputToWaveFile($OutWav)
$content = [System.IO.File]::ReadAllText($TextPath, [System.Text.Encoding]::UTF8)
$synth.Speak($content)
$synth.Dispose()
`;
  fs.writeFileSync(psFile, psScript, 'utf-8');

  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', psFile, textFile, wavPath],
        { timeout: 30000 },
        (err) => (err ? reject(err) : resolve())
      );
    });
    return fs.existsSync(wavPath) && fs.statSync(wavPath).size > 2048;
  } catch {
    return false;
  } finally {
    fs.rmSync(textFile, { force: true });
    fs.rmSync(psFile, { force: true });
  }
}

async function synthesizeWithMacSpeech(text: string, wavPath: string): Promise<boolean> {
  if (process.platform !== 'darwin') return false;
  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        'say',
        ['-v', 'Tingting', '-r', '210', '-o', wavPath, '--data-format=LEI16@22050', text],
        { timeout: 30000 },
        (err) => (err ? reject(err) : resolve())
      );
    });
    return fs.existsSync(wavPath) && fs.statSync(wavPath).size > 2048;
  } catch {
    return false;
  }
}

export async function synthesizeSceneAudio(params: {
  text: string;
  ttsText?: string;
  subtitleText?: string;
  speechRate?: number;
  emotionLevel?: number;
  voiceId: string;
  outDir: string;
  fileStem: string;
}): Promise<{
  audioPath: string;
  durationInSeconds: number;
  wordTimings: WordTiming[];
  usedNeuralTts: boolean;
  engine: 'neural-edge-tts' | 'windows-speech' | 'mac-speech' | 'silent';
}> {
  fs.mkdirSync(params.outDir, { recursive: true });
  const mp3Path = path.join(params.outDir, `${params.fileStem}.mp3`);

  // 严禁在词组内部把短 [pause] 转成逗号！仅 >= 0.45s 停顿保留句号，其余直接平滑去除
  const rawForTts = (params.ttsText || params.text)
    .replace(/\[pause\s*=\s*([0-9.]+)s?\]/gi, (_m, secStr) => {
      const s = Number(secStr);
      return Number.isFinite(s) && s >= 0.45 ? '。' : '';
    })
    .replace(/[，,]{2,}/g, '，')
    .replace(/，。/g, '。');

  const spokenText = prepareTextForTts(rawForTts) || params.text;
  const displayText = normalizeSubtitleDisplayText(params.subtitleText || params.text) || params.text;

  // 短视频爽利网感语速（默认 +8%~+14%，历史赛道保持稳重 +1%~+5%）
  const dynamicRate =
    typeof params.speechRate === 'number'
      ? Math.max(-2, Math.min(16, Math.round((params.speechRate - 1) * 100) + 2))
      : (params.emotionLevel ?? 3) >= 4
      ? 10
      : (params.emotionLevel ?? 3) <= 2
      ? 2
      : 6;

  const neuralOk = await synthesizeWithNeuralSpace(spokenText, params.voiceId, mp3Path, dynamicRate);
  if (neuralOk) {
    const durationInSeconds = measureMp3DurationSeconds(mp3Path, spokenText.length);
    return {
      audioPath: mp3Path,
      durationInSeconds,
      wordTimings: buildCinemaSubtitles(displayText, durationInSeconds),
      usedNeuralTts: true,
      engine: 'neural-edge-tts',
    };
  }

  const wavPath = path.join(params.outDir, `${params.fileStem}.wav`);
  if (process.platform === 'darwin') {
    const macOk = await synthesizeWithMacSpeech(spokenText, wavPath);
    if (macOk) {
      const durationInSeconds = readWavDurationSeconds(wavPath, spokenText.length);
      return {
        audioPath: wavPath,
        durationInSeconds,
        wordTimings: buildCinemaSubtitles(displayText, durationInSeconds),
        usedNeuralTts: false,
        engine: 'mac-speech',
      };
    }
  } else {
    const winOk = await synthesizeWithWindowsSpeech(spokenText, wavPath);
    if (winOk) {
      const durationInSeconds = readWavDurationSeconds(wavPath, spokenText.length);
      return {
        audioPath: wavPath,
        durationInSeconds,
        wordTimings: buildCinemaSubtitles(displayText, durationInSeconds),
        usedNeuralTts: false,
        engine: 'windows-speech',
      };
    }
  }

  const durationInSeconds = Math.max(3.0, Number((spokenText.length / 5.0).toFixed(2)));
  return {
    audioPath: '',
    durationInSeconds,
    wordTimings: buildCinemaSubtitles(displayText, durationInSeconds),
    usedNeuralTts: false,
    engine: 'silent',
  };
}

export async function synthesizeAllScenes(
  scenes: SceneItem[],
  voiceId: string,
  outDir: string,
  onProgress?: (completed: number, total: number) => void
): Promise<{ scenes: SceneItem[]; usedNeuralTts: boolean; engine: string }> {
  const updated: SceneItem[] = [];
  let neuralCount = 0;
  let lastEngine = 'windows-speech';

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const cleanSubtitle = normalizeSubtitleDisplayText(scene.subtitleText || scene.narration);
    const result = await synthesizeSceneAudio({
      text: scene.narration,
      ttsText: scene.ttsText,
      subtitleText: cleanSubtitle,
      speechRate: scene.speechRate,
      emotionLevel: scene.emotionLevel,
      voiceId,
      outDir,
      fileStem: `shot_${i + 1}`,
    });
    if (result.usedNeuralTts) neuralCount++;
    lastEngine = result.engine;
    updated.push({
      ...scene,
      subtitleText: cleanSubtitle,
      audioPath: result.audioPath || undefined,
      durationInSeconds: result.durationInSeconds,
      wordTimings: result.wordTimings,
    });
    onProgress?.(i + 1, scenes.length);
  }

  return { scenes: updated, usedNeuralTts: neuralCount > 0, engine: lastEngine };
}

export async function testEdgeTtsConnectivity(tempDir: string): Promise<boolean> {
  const res = await synthesizeSceneAudio({
    text: '影院级神经网络播音正常',
    voiceId: 'zh-CN-YunjianNeural',
    outDir: tempDir,
    fileStem: 'health_check_v3',
  });
  return res.usedNeuralTts;
}
