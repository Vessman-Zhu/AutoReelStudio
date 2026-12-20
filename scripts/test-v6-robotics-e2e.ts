import assert from 'node:assert/strict';
import { buildTopicDossier } from '../src/main/services/topicContextService';
import { generateStoryboard } from '../src/main/services/llmService';
import { stripMediaEditorialNotes } from '../src/shared/speechSubtitle';

async function main() {
  const topic = '北京人形发布最新款轮式人形机器人天轶 3.0，平均无故障工作时间达千小时级';
  const summary =
    '12 月 19 日，以 “万物生” 为主题的北京人形全球生态伙伴大会暨品牌焕新发布在北京北人亦创国际会展中心开幕，最新款轮式人形机器人天轶 3.0 发布。 产品定位上，天轶 3.0 面向工业制造、物流仓储、电力运检、科研实验等真实产业场景，主打高可靠性、强操作能力、低部署门槛与规模化交付能力，被定位为支撑具身智能从演示验证走向常态化产业作业的核心本体产品。 IT之家查询获悉，该机单臂最高负载 11kg，全空间作业覆盖 2 米，平均无故障工作时间达千小时级。';

  // 1. 验证媒体编注彻底清洗
  const cleanedNote = stripMediaEditorialNotes('IT之家查询获悉，该机单臂最高负载 11kg。');
  assert.ok(!/IT之家/.test(cleanedNote), `Expected IT之家 stripped, got: ${cleanedNote}`);
  assert.ok(cleanedNote.includes('11kg'), `Expected 11kg preserved, got: ${cleanedNote}`);

  // 2. 验证主题档案抽取（绝不允许把 kg 当成主角！）
  const dossier = await buildTopicDossier({
    topic,
    summary,
    requestedPillar: 'china-tech',
    fetchWebArticle: false,
  });

  console.log('DOSSIER:', {
    subject: dossier.subject,
    entities: dossier.entities,
    metrics: dossier.metrics,
    keywords: dossier.keywords,
  });

  assert.equal(dossier.subject, '北京人形', `Expected subject 北京人形, got ${dossier.subject}`);
  assert.ok(
    !dossier.entities.some((e) => e.toLowerCase() === 'kg'),
    `kg must never be extracted as an entity: ${JSON.stringify(dossier.entities)}`
  );
  assert.ok(
    dossier.metrics.some((m) => /11\s*kg/i.test(m.value)),
    `Expected 11kg metric, got ${JSON.stringify(dossier.metrics)}`
  );
  assert.ok(
    dossier.metrics.some((m) => /2\s*米/.test(m.value)),
    `Expected 2米 metric, got ${JSON.stringify(dossier.metrics)}`
  );
  assert.ok(
    dossier.metrics.some((m) => /千小时级/.test(m.value)),
    `Expected 千小时级 metric, got ${JSON.stringify(dossier.metrics)}`
  );

  // 3. 验证剧本生成与质量门禁
  const { storyboard, engine } = await generateStoryboard({
    topic,
    summary,
    templateId: 'china-tech',
    productionMode: 'hybrid-editorial',
    targetFps: 30,
    fetchWebArticle: false,
  });

  const totalSec = storyboard.scenes.reduce((acc, s) => acc + (s.durationInSeconds || 0), 0);
  const sfxCount = storyboard.scenes.filter((s) => Boolean(s.sfxKind)).length;
  const htmlKinds = storyboard.scenes
    .filter((s) => s.mediaType === 'html' && s.editorialSpec)
    .map((s) => s.editorialSpec!.kind);
  const uniqueHtmlKinds = [...new Set(htmlKinds)];

  console.log('STORYBOARD SUMMARY:', {
    engine,
    scenes: storyboard.scenes.length,
    totalSec: Number(totalSec.toFixed(1)),
    coverTitle: storyboard.coverTitle,
    coverSubtitle: storyboard.coverSubtitle,
    sfxCount,
    htmlKinds,
    uniqueHtmlKinds,
    outroTitle: storyboard.outroTitle,
  });
  storyboard.scenes.forEach((s, i) => {
    console.log(
      `  #${i + 1} [${s.durationInSeconds}s] media=${s.mediaType} kind=${s.editorialSpec?.kind} sfx=${s.sfxKind ?? '-'} | ${s.narration}`
    );
  });

  // 硬断言
  assert.ok(storyboard.scenes.length >= 9 && storyboard.scenes.length <= 15, `Unexpected shot count: ${storyboard.scenes.length}`);
  assert.ok(totalSec >= 35 && totalSec <= 68, `Expected tight 35~68s runtime, got ${totalSec}`);
  assert.ok(!/\bkg\b(?!$)/i.test(storyboard.coverSubtitle) || /11kg/i.test(storyboard.coverSubtitle), `Bad coverSubtitle: ${storyboard.coverSubtitle}`);
  assert.ok(!/(?<!\d)kg\s*刚刚|被\s*kg|像\s*kg|关于\s*kg|(?<!\d)kg\s*·/i.test(JSON.stringify(storyboard)), 'Found kg used as subject!');
  assert.ok(!/IT之家/.test(storyboard.scenes.map((s) => s.narration).join(' ')), 'Found IT之家 leak in narration!');
  assert.ok(!/^[，,：:。]/.test(storyboard.scenes.map((s) => s.narration).join('\n')), 'Found dangling leading punctuation!');
  assert.ok(
    !storyboard.scenes.some((s) => /先把最核心的事件讲清楚|光听概念还不够直观|把新旧方案并排一比|表面上看像是一次/.test(s.narration)),
    'Found banned meta-filler sentence!'
  );
  assert.ok(sfxCount <= 4, `Expected <= 4 sparse SFX cues, got ${sfxCount}`);
  assert.ok(uniqueHtmlKinds.length >= 4, `Expected >= 4 distinct HTML kinds, got ${JSON.stringify(uniqueHtmlKinds)}`);
  assert.ok(!htmlKinds.includes('doc-nautical-map'), 'Tech topic must never use doc-nautical-map!');
  for (let i = 1; i < htmlKinds.length; i++) {
    assert.notEqual(htmlKinds[i], htmlKinds[i - 1], `Adjacent HTML scenes share same kind: ${htmlKinds[i]}`);
  }
  assert.equal(storyboard.coverTitle, '北京人形发布天轶3.0', `Expected clean coverTitle, got ${storyboard.coverTitle}`);
  assert.ok(!/(?<!机)器人天轶/.test(JSON.stringify(storyboard)), 'Found corrupted 器人天轶!');
  assert.ok(!/。。/.test(storyboard.scenes.map((s) => s.narration).join(' ')), 'Found double period!');
  assert.ok(!/机器$/.test(storyboard.coverTitle), `coverTitle appears truncated: ${storyboard.coverTitle}`);

  console.log('\nPASS: All v6.0 robotics E2E assertions passed!');
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
