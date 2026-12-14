import fs from 'fs';
import path from 'path';
import http from 'http';
import type { AddressInfo } from 'net';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { generateStoryboard } from '../src/main/services/llmService';
import { ensureCinemaAudioPack } from '../src/main/services/bgmService';
import { synthesizeAllScenes } from '../src/main/services/ttsService';
import { generateSceneVisuals } from '../src/main/services/imageService';
import { renderStoryboardAssets } from '../src/main/services/renderService';
import { computeTimeline, isMajorTwist } from '../src/remotion/utils/timing';
import { store } from '../src/main/store/db';
import type { VideoStoryboard } from '../src/shared/types';

const ARTIFACT_DIR =
  'C:\\Users\\zys46320\\.gemini\\antigravity\\brain\\8dfcd61a-df0d-4b63-bc9f-62f27c983e3a';

async function main() {
  console.log('=== 1. Verify 44.1kHz PCM Cinema Foley Synth ===');
  const sfxDir = path.join('F:\\AutoReelStudio\\output', '_cinema_scores_v3');
  const audioPack = await ensureCinemaAudioPack('west-insight', sfxDir);
  for (const [label, p] of [
    ['BGM', audioPack.bgmPath],
    ['Riser', audioPack.sfxRiserPath],
    ['Sub-Drop', audioPack.sfxImpactPath],
    ['Glitch-Tear', audioPack.sfxGlitchPath],
    ['Epic-Drum', audioPack.sfxDrumPath],
  ] as const) {
    if (!p || !fs.existsSync(p)) throw new Error(`Missing audio: ${label}`);
    const sz = fs.statSync(p).size;
    console.log(`  OK ${label}: ${path.basename(p)} (${(sz / 1024).toFixed(1)} KB)`);
    if (p.endsWith('.wav')) {
      const hdr = fs.readFileSync(p).subarray(0, 12).toString('ascii');
      if (!hdr.startsWith('RIFF') || !hdr.includes('WAVE')) {
        throw new Error(`Invalid WAV header for ${label}`);
      }
    }
  }

  console.log('\n=== 2. Verify 3-Pillar Multi-Twist Choreography ===');
  const checks: Array<{ pillar: 'west-insight' | 'huaxia-history' | 'china-tech'; topic: string }> = [
    { pillar: 'west-insight', topic: '斥资千亿却修不出百公里：美国加州高铁十六年烂尾背后的基建困局' },
    { pillar: 'huaxia-history', topic: '大唐长安：一千三百年前百万人口的盛世不夜城，为何让万国心向往之？' },
    { pillar: 'china-tech', topic: '打破算力封锁！中国开源大模型与国产芯片如何掀起全球 AI 平权风暴？' },
  ];
  for (const c of checks) {
    const b1 = await generateStoryboard({ topic: c.topic, templateId: c.pillar, batchNumber: 1 });
    const b2 = await generateStoryboard({ topic: c.topic, templateId: c.pillar, batchNumber: 2 });
    const t1 = b1.storyboard.scenes.filter((s) => isMajorTwist(s.twistEffect)).map((s) => s.twistEffect);
    const t2 = b2.storyboard.scenes.filter((s) => isMajorTwist(s.twistEffect)).map((s) => s.twistEffect);
    const silences = b1.storyboard.scenes.filter((s) => s.beatDropSilence).length;
    const hasCompare = b1.storyboard.scenes.some((s) => Boolean(s.compareData));
    console.log(
      `  [${c.pillar}] B1 twists=${t1.join(',')} | B2 twists=${t2.join(',')} | silences=${silences} | compareData=${hasCompare}`
    );
    if (t1.length < 3) throw new Error(`${c.pillar} has fewer than 3 twists`);
    if (silences < 2) throw new Error(`${c.pillar} has fewer than 2 beatDropSilence beats`);
    if (!hasCompare) throw new Error(`${c.pillar} missing compareData`);
    if (t1.join(',') === t2.join(',')) throw new Error(`${c.pillar} B1 and B2 twist plans identical`);
  }

  console.log('\n=== 3. Full Real 9:16 Multi-Twist Video + Keyframe Render ===');
  const testDir = path.join('F:\\AutoReelStudio\\output', '_verify_v330_twist');
  fs.mkdirSync(testDir, { recursive: true });
  const { storyboard: rawSb } = await generateStoryboard({
    topic: '斥资千亿却修不出百公里：美国加州高铁十六年烂尾背后的基建困局',
    templateId: 'west-insight',
    batchNumber: 1,
  });

  const ttsRes = await synthesizeAllScenes(rawSb.scenes, rawSb.voiceId, path.join(testDir, 'audio'));
  const visRes = await generateSceneVisuals({
    scenes: ttsRes.scenes,
    pillar: 'west-insight',
    visualStyle: 'cinema-documentary',
    outDir: path.join(testDir, 'visuals'),
    topic: rawSb.title,
    projectId: '_verify_v330_twist',
    batchNumber: 1,
  });

  const readySb: VideoStoryboard = {
    ...rawSb,
    bgmPath: audioPack.bgmPath,
    sfxBoomPath: audioPack.sfxBoomPath,
    sfxWhooshPath: audioPack.sfxWhooshPath,
    sfxRiserPath: audioPack.sfxRiserPath,
    sfxImpactPath: audioPack.sfxImpactPath,
    sfxGlitchPath: audioPack.sfxGlitchPath,
    sfxDrumPath: audioPack.sfxDrumPath,
    scenes: visRes.scenes,
  };

  // Capture 3 exact twist frames in 9:16 so we can visually inspect Glitch-Rip, Split-Slam+CompareData, Shatter-Reveal!
  const fileMap = new Map<string, string>();
  let cnt = 0;
  const srv = http.createServer((req, res) => {
    const target = fileMap.get((req.url ?? '').split('?')[0]);
    if (!target || !fs.existsSync(target)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    const stat = fs.statSync(target);
    res.writeHead(200, { 'Content-Length': stat.size });
    fs.createReadStream(target).pipe(res);
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const baseUrl = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const reg = (p?: string) => {
    if (!p || !fs.existsSync(p)) return undefined;
    const key = `/f_${++cnt}${path.extname(p)}`;
    fileMap.set(key, p);
    return `${baseUrl}${key}`;
  };
  const hydrated: VideoStoryboard = {
    ...readySb,
    bgmUrl: reg(readySb.bgmPath),
    sfxBoomUrl: reg(readySb.sfxBoomPath),
    sfxWhooshUrl: reg(readySb.sfxWhooshPath),
    sfxRiserUrl: reg(readySb.sfxRiserPath),
    sfxImpactUrl: reg(readySb.sfxImpactPath),
    sfxGlitchUrl: reg(readySb.sfxGlitchPath),
    sfxDrumUrl: reg(readySb.sfxDrumPath),
    scenes: readySb.scenes.map((s) => ({
      ...s,
      audioUrl: reg(s.audioPath),
      videoUrl: reg(s.videoPath),
      imageUrl: reg(s.imagePath),
    })),
  };

  const timeline = computeTimeline(hydrated);
  const serveUrl = await bundle({ entryPoint: path.resolve('src/remotion/index.ts'), onProgress: () => {} });
  const browserExecutable = store.getSettings().browserExecutablePath || undefined;
  const comp = await selectComposition({
    serveUrl,
    id: 'AutoReelVertical',
    inputProps: { storyboard: hydrated },
    browserExecutable,
  });

  const keyFrames = [
    { name: 'v330_twist1_glitch_rip.png', frame: timeline.scenes[2].startFrame + 6 },
    { name: 'v330_twist2_split_compare.png', frame: timeline.scenes[4].startFrame + 8 },
    { name: 'v330_twist3_shatter_climax.png', frame: timeline.scenes[6].startFrame + 7 },
  ];
  for (const kf of keyFrames) {
    const outPng = path.join(ARTIFACT_DIR, kf.name);
    await renderStill({
      composition: comp,
      serveUrl,
      output: outPng,
      frame: kf.frame,
      inputProps: { storyboard: hydrated },
      browserExecutable,
    });
    console.log(`  Captured keyframe: ${kf.name} (frame=${kf.frame})`);
  }
  await new Promise<void>((r) => srv.close(() => r()));

  // Full 9:16 H.264 MP4 render timing test
  const t0 = Date.now();
  const outputs = await renderStoryboardAssets({
    storyboard: readySb,
    outputDir: testDir,
    renderBothRatios: false,
  });
  const renderSec = ((Date.now() - t0) / 1000).toFixed(1);
  const mp4SizeMB = outputs.verticalVideoPath
    ? (fs.statSync(outputs.verticalVideoPath).size / 1024 / 1024).toFixed(2)
    : '0';
  console.log(`\nFULL 9:16 RENDER SUCCESS in ${renderSec}s -> ${outputs.verticalVideoPath} (${mp4SizeMB} MB, ${outputs.durationInSeconds}s)`);
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
