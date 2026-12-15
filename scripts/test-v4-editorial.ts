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
import { computeTimeline } from '../src/remotion/utils/timing';
import { store } from '../src/main/store/db';
import type { VideoStoryboard } from '../src/shared/types';

const ARTIFACT_DIR =
  'C:\\Users\\zys46320\\.gemini\\antigravity\\brain\\8dfcd61a-df0d-4b63-bc9f-62f27c983e3a';

async function main() {
  console.log('=== 1. Verify Dual Mode & 30/60fps Timeline Math ===');
  const hybridRes = await generateStoryboard({
    topic: '斥资千亿却修不出百公里：美国加州高铁十六年烂尾背后的基建困局',
    templateId: 'west-insight',
    productionMode: 'hybrid-editorial',
    targetFps: 30,
    batchNumber: 1,
  });
  const pureRes = await generateStoryboard({
    topic: '斥资千亿却修不出百公里：美国加州高铁十六年烂尾背后的基建困局',
    templateId: 'west-insight',
    productionMode: 'pure-html-motion',
    targetFps: 60,
    batchNumber: 1,
  });
  const t30 = computeTimeline(hybridRes.storyboard);
  const t60 = computeTimeline(pureRes.storyboard);
  console.log(`  Hybrid 30fps: fps=${t30.fps}, frames=${t30.totalFrames}, sec=${t30.totalDurationSeconds}`);
  console.log(`  PureHTML 60fps: fps=${t60.fps}, frames=${t60.totalFrames}, sec=${t60.totalDurationSeconds}`);
  if (t30.fps !== 30 || t60.fps !== 60) throw new Error('Dynamic FPS mismatch!');

  const hybridKinds = hybridRes.storyboard.scenes.map((s) => s.editorialSpec?.kind);
  const pureKinds = pureRes.storyboard.scenes.map((s) => s.editorialSpec?.kind);
  console.log('  Hybrid kinds:', hybridKinds.join(', '));
  console.log('  PureHTML kinds:', pureKinds.join(', '));
  if (!hybridKinds.includes('real-footage') || !hybridKinds.includes('editorial-map')) {
    throw new Error('Hybrid mode missing real-footage or editorial-map');
  }
  if (pureKinds.includes('real-footage')) {
    throw new Error('PureHTML mode must not contain real-footage');
  }

  console.log('\n=== 2. Prepare Hybrid Keyframes (Real 1:1 Frame + Map + Chart + Versus) ===');
  const testDir = path.join('F:\\AutoReelStudio\\output', '_verify_v400_editorial');
  fs.mkdirSync(testDir, { recursive: true });
  const audioPack = await ensureCinemaAudioPack('west-insight', path.join('F:\\AutoReelStudio\\output', '_cinema_scores_v3'));
  const ttsRes = await synthesizeAllScenes(
    hybridRes.storyboard.scenes,
    hybridRes.storyboard.voiceId,
    path.join(testDir, 'audio')
  );
  // Fetch ONLY 1 real clip for shot-1 quickly + skip external downloads for HTML scenes
  const visHybrid = await generateSceneVisuals({
    scenes: ttsRes.scenes.map((s, idx) =>
      idx === 5
        ? { ...s, mediaType: 'html', editorialSpec: { ...s.editorialSpec!, kind: 'editorial-versus', kicker: '深度对照 · 格局高下' } }
        : idx === 0
        ? s
        : { ...s, mediaType: 'html', editorialSpec: s.editorialSpec?.kind === 'real-footage' ? { ...s.editorialSpec, kind: 'editorial-blueprint' } : s.editorialSpec }
    ),
    pillar: 'west-insight',
    visualStyle: 'cinema-documentary',
    productionMode: 'hybrid-editorial',
    outDir: path.join(testDir, 'visuals'),
    topic: hybridRes.storyboard.title,
    projectId: '_verify_v400_editorial',
    batchNumber: 1,
  });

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

  const hydratedHybrid: VideoStoryboard = {
    ...hybridRes.storyboard,
    productionMode: 'hybrid-editorial',
    targetFps: 30,
    bgmPath: audioPack.bgmPath,
    bgmUrl: reg(audioPack.bgmPath),
    scenes: visHybrid.scenes.map((s) => ({
      ...s,
      audioUrl: reg(s.audioPath),
      videoUrl: reg(s.videoPath),
      imageUrl: reg(s.imagePath),
    })),
  };

  const tl = computeTimeline(hydratedHybrid);
  const serveUrl = await bundle({ entryPoint: path.resolve('src/remotion/index.ts'), onProgress: () => {} });
  const browserExecutable = store.getSettings().browserExecutablePath || undefined;
  const comp = await selectComposition({
    serveUrl,
    id: 'AutoReelVertical',
    inputProps: { storyboard: hydratedHybrid },
    browserExecutable,
  });

  const captures = [
    { name: 'v400_frame1_hybrid_real_hd.png', frame: tl.scenes[0].startFrame + 60 },
    { name: 'v400_frame2_editorial_map.png', frame: tl.scenes[2].startFrame + 55 },
    { name: 'v400_frame3_editorial_chart.png', frame: tl.scenes[4].startFrame + 55 },
    { name: 'v400_frame4_editorial_versus.png', frame: tl.scenes[5].startFrame + 55 },
  ];
  for (const c of captures) {
    await renderStill({
      composition: comp,
      serveUrl,
      output: path.join(ARTIFACT_DIR, c.name),
      frame: c.frame,
      inputProps: { storyboard: hydratedHybrid },
      browserExecutable,
    });
    console.log(`  Captured 1080x1920 lossless PNG: ${c.name} (frame=${c.frame})`);
  }
  await new Promise<void>((r) => srv.close(() => r()));

  console.log('\n=== 3. Full 30fps PNG+CRF15 Pure-HTML 9:16 Video Render Benchmark ===');
  const pureDir = path.join('F:\\AutoReelStudio\\output', '_verify_v400_pure_html');
  fs.mkdirSync(pureDir, { recursive: true });
  const pureSb: VideoStoryboard = {
    ...pureRes.storyboard,
    productionMode: 'pure-html-motion',
    targetFps: 30,
    bgmPath: audioPack.bgmPath,
    scenes: pureRes.storyboard.scenes.map((s, idx) => ({
      ...s,
      mediaType: 'html',
      audioPath: ttsRes.scenes[idx]?.audioPath,
      durationInSeconds: ttsRes.scenes[idx]?.durationInSeconds ?? s.durationInSeconds,
      wordTimings: ttsRes.scenes[idx]?.wordTimings,
    })),
  };

  const t0 = Date.now();
  const out = await renderStoryboardAssets({
    storyboard: pureSb,
    outputDir: pureDir,
    renderBothRatios: false,
  });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  const mb = out.verticalVideoPath ? (fs.statSync(out.verticalVideoPath).size / 1024 / 1024).toFixed(2) : '0';
  console.log(`\nPURE-HTML 30FPS PNG+CRF15 RENDER SUCCESS in ${elapsed}s -> ${out.verticalVideoPath} (${mb} MB, ${out.durationInSeconds}s)`);
}

main().catch((err) => {
  console.error('V4 TEST FAILED:', err);
  process.exit(1);
});
