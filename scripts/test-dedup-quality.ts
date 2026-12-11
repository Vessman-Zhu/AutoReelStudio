import fs from 'fs';
import path from 'path';
import { generateStoryboard } from '../src/main/services/llmService';
import { generateSceneVisuals } from '../src/main/services/imageService';
import { ensureCinemaAudioPack } from '../src/main/services/bgmService';
import { store } from '../src/main/store/db';

async function runCase(label: string, topic: string) {
  const { storyboard } = await generateStoryboard({
    topic,
    templateId: 'china-tech',
    visualStyle: 'cinema-documentary',
  });
  const tmpDir = path.join(store.getSettings().outputDir, `_dedup_test_${label}`);
  const vis = await generateSceneVisuals({
    scenes: storyboard.scenes,
    pillar: 'china-tech',
    visualStyle: 'cinema-documentary',
    outDir: tmpDir,
    topic,
    projectId: `test_${label}_${Date.now()}`,
    batchNumber: storyboard.batchNumber,
    onProgress: (d, tot, msg) => console.log(`  [${label}] ${msg} (${d}/${tot})`),
  });
  const audio = await ensureCinemaAudioPack('china-tech', path.join(store.getSettings().outputDir, '_cinema_scores_v3'));
  const clips = vis.scenes.map((s) => path.basename(s.videoPath || 'MISSING'));
  const durations = vis.scenes.map((s) => `${s.clipDurationSec}s(start:${s.videoStartSec}s)`);

  console.log(`\n[${label}] Batch #${storyboard.batchNumber} | Hook: ${storyboard.hookText}`);
  console.log(`[${label}] BGM: ${path.basename(audio.bgmPath)}`);
  console.log(`[${label}] 8 Clips:`, clips);
  console.log(`[${label}] Durations:`, durations);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return { hook: storyboard.hookText, bgm: path.basename(audio.bgmPath), clips, scenes: vis.scenes };
}

function overlap(a: string[], b: string[]): string[] {
  const setA = new Set(a);
  return b.filter((x) => setA.has(x));
}

async function main() {
  console.log('=== AutoReel Studio 3.2 跨选题 & 跨批次 0 重复素材压力验收 ===');
  const topicSpace = '从天宫空间站到嫦娥月背采样：中国航天的星辰征途';
  const topicAI = '打破算力封锁！中国开源大模型与国产芯片突围';

  const A = await runCase('A_Space_Batch1', topicSpace);
  const B = await runCase('B_AI_DifferentTopic', topicAI);
  const C = await runCase('C_Space_Batch2', topicSpace);

  const ab = overlap(A.clips, B.clips);
  const ac = overlap(A.clips, C.clips);
  const bc = overlap(B.clips, C.clips);

  console.log('\n=== 严格断言核验 ===');
  console.log('同赛道不同选题重叠数 (A ∩ B):', ab.length, ab);
  console.log('同选题不同批次重叠数 (A ∩ C):', ac.length, ac);
  console.log('全局跨视频重叠数 (B ∩ C):', bc.length, bc);
  console.log('三部 BGM 曲目:', A.bgm, '|', B.bgm, '|', C.bgm);
  console.log('同选题两批次开场钩子是否差异化:', A.hook !== C.hook);
  console.log('同赛道不同选题开场钩子是否差异化:', A.hook !== B.hook);

  const allValid = [...A.scenes, ...B.scenes, ...C.scenes].every(
    (s) => s.videoPath && fs.existsSync(s.videoPath) && (s.clipDurationSec ?? 0) >= 2
  );
  console.log('全部 24 镜视频文件与 MP4 时长解析有效:', allValid);

  if (ab.length > 0 || ac.length > 0 || bc.length > 0 || !allValid || A.hook === C.hook || A.hook === B.hook || A.bgm === C.bgm) {
    console.error('❌ 验收断言未通过！');
    process.exit(1);
  }
  console.log('\n🎉 全部 24 镜（3 连发）0 重复素材、差异化剧本、轮换配乐与 MP4 防定格时长校验 100% 通过！');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
