import fs from 'fs';
import { createDraftProject, onPipelineProgress, runProjectRenderPipeline } from '../src/main/services/pipelineService';
import { store } from '../src/main/store/db';

async function main() {
  console.log('=== AutoReel Studio 3.0 真动态高清实拍院线短视频实测 ===');

  onPipelineProgress((ev) => {
    console.log(`[${ev.projectId}] ${ev.status} (${ev.progress}%) - ${ev.message}`);
  });

  // 渲染「中国当代科技」8 镜头全动态高清实拍大片（9:16 抖音 + 16:9 2.39:1 B站宽银幕 + 电影海报）
  store.updateSettings({ renderBothRatios: true, generateComicStrip: false });
  const draft = await createDraftProject({
    topic: '从天宫空间站到嫦娥月背采样：中国航天的星辰征途',
    summary: '独立建成天宫空间站、复兴号驰骋四万五千公里、国产开源大模型突围，见证当代中国科技史诗。',
    source: '3.0 真动态实测',
    templateId: 'china-tech',
    visualStyle: 'cinema-documentary',
    voiceId: 'zh-CN-YunyangNeural',
  });

  const done = await runProjectRenderPipeline(draft.id, draft.storyboard);

  console.log('\n=== 3.0 真动态短视频产物校验 ===');
  console.log('总时长 (秒):', done.outputs.durationInSeconds);
  console.log(
    '各镜头动态实拍素材:',
    done.storyboard.scenes.map((s, i) => `#${i + 1}[${s.mediaType} ${s.durationInSeconds}s] ${s.videoPath ?? s.imagePath}`)
  );
  console.log('电影原声 BGM:', done.storyboard.bgmPath);
  console.log('片头/转场 SFX:', done.storyboard.sfxBoomPath, '|', done.storyboard.sfxWhooshPath);

  const files = [
    done.outputs.verticalVideoPath,
    done.outputs.horizontalVideoPath,
    done.outputs.verticalCoverPath,
    done.outputs.horizontalCoverPath,
  ];

  let allOk = true;
  for (const f of files) {
    if (!f || !fs.existsSync(f)) {
      console.error('❌ 缺失文件:', f);
      allOk = false;
      continue;
    }
    const sizeKB = Math.round(fs.statSync(f).size / 1024);
    console.log(`✅ ${f} (${sizeKB} KB)`);
    if (sizeKB < 20) allOk = false;
  }

  if (!allOk) process.exit(1);
  console.log('\n🎉 AutoReel Studio 3.0 真动态院线短视频端到端实测全部通过！');
}

main().catch((err) => {
  console.error('❌ 3.0 实测失败:', err);
  process.exit(1);
});
