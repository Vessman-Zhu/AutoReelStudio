import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTopicDossier } from '../src/main/services/topicContextService';
import { generateStoryboard } from '../src/main/services/llmService';

async function main() {
  const topic = '北京人形发布最新款轮式人形机器人天轶 3.0，平均无故障工作时间达千小时级';
  const summary =
    '12 月 19 日，以 “万物生” 为主题的北京人形全球生态伙伴大会暨品牌焕新发布在北京北人亦创国际会展中心开幕，最新款轮式人形机器人天轶 3.0 发布。 产品定位上，天轶 3.0 面向工业制造、物流仓储、电力运检、科研实验等真实产业场景，主打高可靠性、强操作能力、低部署门槛与规模化交付能力，被定位为支撑具身智能从演示验证走向常态化产业作业的核心本体产品。 IT之家查询获悉，该机单臂最高负载 11kg，全空间作业覆盖 2 米，平均无故障工作时间达千小时级。';

  // 1. 测试未传 sourceUrl 时自动反查 cachedTopics 并抓取真实 IT之家 P4/P5 干货 + 天轶3.0 真机图
  const dossier = await buildTopicDossier({
    topic,
    summary,
    requestedPillar: 'china-tech',
    fetchWebArticle: true,
  });

  console.log('V7 DOSSIER:', {
    subject: dossier.subject,
    resolvedSourceUrl: dossier.resolvedSourceUrl,
    sourceArticleUsed: dossier.sourceArticleUsed,
    articleImages: dossier.articleImages,
    highlightsCount: dossier.highlights.length,
    metrics: dossier.metrics.map((m) => `${m.value} (${m.label}) -> ${m.humanAnalogy}`),
  });

  assert.equal(dossier.subject, '北京人形');
  assert.ok(dossier.articleImages.length >= 1, 'Expected real product image scraped from IT之家!');
  assert.ok(
    dossier.highlights.some((h) => /RoboLab|30\s*亿|五大/i.test(h)),
    'Expected P4/P5 viral highlights (RoboLab / 30亿)!'
  );

  // 2. 测试生成 v7.0 大V爆款分镜
  const { storyboard } = await generateStoryboard({
    topic,
    summary,
    templateId: 'china-tech',
    productionMode: 'hybrid-editorial',
    targetFps: 30,
    voiceId: 'zh-CN-YunxiNeural',
    fetchWebArticle: true,
  });

  const totalSec = storyboard.scenes.reduce((s, x) => s + x.durationInSeconds, 0);
  const kinds = storyboard.scenes.map((s) => s.editorialSpec?.kind);
  const hasLightFlip = storyboard.scenes.some((s) => s.editorialSpec?.visualTone === 'paper-light');
  console.log('V7 STORYBOARD:', {
    scenes: storyboard.scenes.length,
    totalSec: Number(totalSec.toFixed(1)),
    coverTitle: storyboard.coverTitle,
    coverBadge: storyboard.coverBadge,
    coverKicker: storyboard.coverKicker,
    hasLightFlip,
    kinds,
  });
  storyboard.scenes.forEach((s, i) => {
    console.log(
      `  #${i + 1} [${s.durationInSeconds}s] ${s.editorialSpec?.kind} tone=${s.editorialSpec?.visualTone} crop=${s.photoCrop ?? '-'} pause=${s.silenceBeforeSec ?? 0}s | ${s.narration}`
    );
  });

  // 硬断言
  assert.ok(storyboard.scenes.length >= 8 && storyboard.scenes.length <= 12);
  assert.ok(hasLightFlip, 'Expected at least 1 dark->paper-light Vox contrast reversal!');
  assert.ok(kinds.includes('viral-photo-hero'), 'Expected real product photo hero opener!');
  assert.ok(kinds.includes('viral-photo-callout'), 'Expected detail crop callout pin!');
  assert.ok(kinds.includes('viral-leaderboard-podium'), 'Expected leaderboard/30亿 podium reveal!');
  assert.ok(kinds.includes('viral-ab-poll'), 'Expected A vs B comment poll ending!');
  assert.ok(!kinds.includes('tech-pipeline-flow'), 'Must not use looping tech-pipeline-flow!');
  assert.ok(!/^北京人形发布/.test(storyboard.scenes[0].narration), 'Hook must not open with dry company name!');
  assert.ok(storyboard.scenes[0].narration.includes('矿泉水') || storyboard.scenes[0].narration.includes('41天'), 'Hook must use human-scale analogy!');

  // 静态扫描：确认 TechMotionScenes.tsx 中不存在取模循环高亮 bug
  const techCode = fs.readFileSync('src/remotion/components/TechMotionScenes.tsx', 'utf8');
  assert.ok(!/activeIdx\s*=\s*Math\.floor\(sec\s*\*/.test(techCode), 'Looping activeIdx modulo bug still present!');

  console.log('\nPASS: All v7.0 viral creator assertions passed!');
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
