import { generateStoryboard } from '../src/main/services/llmService';
import {
  HARD_FORBIDDEN_PHRASES,
  SLOT_LABEL_FORBIDDEN,
  runQaCritic,
} from '../src/main/services/documentaryPipelineService';
import { computeTimeline } from '../src/remotion/utils/timing';
import { prepareTextForTts } from '../src/shared/speechSubtitle';
import type { PillarId } from '../src/shared/types';

interface BenchmarkCase {
  name: string;
  topic: string;
  summary: string;
  pillar: PillarId;
  mustNotContain: RegExp;
}

const BENCHMARKS: BenchmarkCase[] = [
  {
    name: '标准回归 1：郑和七下西洋（严禁兵马俑/沙漠骆驼/陆上驿站/瀑布枫叶/200余艘复读）',
    topic: '郑和七下西洋：领先西方近百年的庞大宝船舰队，为何带去的是丝绸而非炮火？',
    summary: '明代1405至1433年郑和率庞大船队七下西洋，凭水密隔舱与过洋牵星板远航印度洋与东非。',
    pillar: 'huaxia-history',
    mustNotContain: /兵马俑|terracotta|沙漠|desert|骆驼|camel|驿站|瀑布|waterfall|枫叶|autumn|forest/i,
  },
  {
    name: '标准回归 2：林徽因与梁思成发现佛光寺（唐代木构铁证）',
    topic: '林徽因与梁思成发现佛光寺：改写中国没有唐代木构的铁证',
    summary: '1937年梁思成林徽因凭敦煌五台山壁画线索在山西五台山发现公元857年唐代木构佛光寺东大殿。',
    pillar: 'huaxia-history',
    mustNotContain: /兵马俑|沙漠|骆驼|海洋|帆船|瀑布|枫叶/i,
  },
  {
    name: '标准回归 3：两弹一星与青海221厂（算盘九次计算）',
    topic: '两弹一星与青海221厂：没有超算如何用算盘算出原子弹？',
    summary: '1959年苏联撤走专家后，邓稼先王淦昌团队在青海221厂用算盘与手摇计算器完成九次计算。',
    pillar: 'china-tech',
    mustNotContain: /兵马俑|帆船|枫叶|瀑布|赛博紫/i,
  },
];

async function main() {
  let failed = false;

  console.log('=== 阶段 1~4：3 大标准纪录片选题全链路回归测试 ===');
  for (const b of BENCHMARKS) {
    console.log(`\n--- ${b.name} ---`);
    const { storyboard, engine } = await generateStoryboard({
      topic: b.topic,
      summary: b.summary,
      templateId: b.pillar,
      productionMode: 'hybrid-editorial',
      targetFps: 30,
      batchNumber: 1,
    });

    const critic = runQaCritic(storyboard);
    const tl = computeTimeline(storyboard);
    console.log(
      `Engine=${engine} | Style=${storyboard.stylePreset} | Shots=${storyboard.scenes.length} | Dur=${tl.totalDurationSeconds}s | QA=${critic.pass ? 'PASS' : 'FAIL'}(${critic.score_100})`
    );
    console.log(`Title: ${storyboard.title}`);

    // 1. 铁面 QA 必须通过
    if (!critic.pass) {
      failed = true;
      console.error('  ❌ QA CRITIC FAILED:', critic.critical_issues);
    }

    // 2. 标题与角标禁止省略号和槽位词
    if (/…|\.\.\./.test(storyboard.title) || /…|\.\.\./.test(storyboard.coverTitle)) {
      failed = true;
      console.error('  ❌ TITLE TRUNCATED WITH ELLIPSIS:', storyboard.title);
    }

    // 3. 逐镜检查禁用词、违禁混淆元素、短字幕、非重叠 HUD 时间轴
    for (let i = 0; i < storyboard.scenes.length; i++) {
      const sc = storyboard.scenes[i];
      const allText = [
        sc.narration,
        sc.displayBadge ?? '',
        sc.imagePrompt ?? '',
        ...(sc.archiveQueries ?? []),
        ...(sc.videoKeywords ?? []),
      ].join(' ');

      if (HARD_FORBIDDEN_PHRASES.test(sc.narration)) {
        failed = true;
        console.error(`  ❌ FORBIDDEN META PHRASE in shot ${i + 1}: ${sc.narration}`);
      }
      if (sc.displayBadge && (sc.displayBadge.length > 8 || SLOT_LABEL_FORBIDDEN.test(sc.displayBadge))) {
        failed = true;
        console.error(`  ❌ INVALID BADGE in shot ${i + 1}: ${sc.displayBadge}`);
      }
      if (b.mustNotContain.test(allText)) {
        failed = true;
        console.error(`  ❌ CONFUSION ELEMENT LEAK in shot ${i + 1}: ${allText.match(b.mustNotContain)?.[0]}`);
      }
      if (!sc.sfxKind) {
        failed = true;
        console.error(`  ❌ MISSING SFX KIND in shot ${i + 1}`);
      }
      if (!sc.subtitleSpecs || sc.subtitleSpecs.length === 0) {
        failed = true;
        console.error(`  ❌ MISSING SHORT SUBTITLE SPECS in shot ${i + 1}`);
      }

      // 校验轨道 2 严格零帧重叠（彻底根治 01:20 / 01:28 双图层重影）
      if (i > 0) {
        const prev = tl.scenes[i - 1];
        const cur = tl.scenes[i];
        if (cur.hardStartFrame !== prev.hardStartFrame + prev.hardDurationFrames) {
          failed = true;
          console.error(
            `  ❌ HUD LAYER OVERLAP DETECTED between shot ${i} and ${i + 1}: prevEnd=${prev.hardStartFrame + prev.hardDurationFrames}, curStart=${cur.hardStartFrame}`
          );
        }
      }

      console.log(
        `  [${String(i + 1).padStart(2, '0')}] badge=${(sc.displayBadge ?? '-').padEnd(8, ' ')} | pause=${sc.silenceBeforeSec ?? 0}s | sfx=${sc.sfxKind} | subs=${(sc.subtitleSpecs ?? []).map((x) => x.text).join(' / ')}`
      );
    }

    // 4. 至少包含 1 处 >=0.4s 骤停留白
    const hasDramaticPause = storyboard.scenes.some((s) => (s.silenceBeforeSec ?? 0) >= 0.4);
    if (!hasDramaticPause) {
      failed = true;
      console.error('  ❌ MISSING DRAMATIC SILENCE PAUSE (>=0.4s)');
    }
  }

  console.log('\n=== 阶段 5：对抗样本验证（故意塞入“兵马俑配郑和”与“痛点/底层逻辑/省略号”）===');
  const { storyboard: zhengheSb } = await generateStoryboard({
    topic: BENCHMARKS[0].topic,
    summary: BENCHMARKS[0].summary,
    templateId: 'huaxia-history',
    batchNumber: 1,
  });

  // 故意污染：把兵马俑塞进镜 1，把“痛点/底层逻辑”塞进镜 2，把省略号塞进标题
  const poisoned = structuredClone(zhengheSb);
  poisoned.title = '郑和七下西洋：领先西方近百年的庞大船舰队，为何带去…';
  poisoned.scenes[0].archiveQueries = ['Terracotta Army Xian'];
  poisoned.scenes[1].narration = '今天带你深挖郑和的痛点与底层逻辑，把历史账本翻开看。';
  poisoned.scenes[1].displayBadge = '痛点卡在哪里';

  const poisonedReport = runQaCritic(poisoned);
  console.log('Adversarial QA Report:', JSON.stringify(poisonedReport, null, 2));
  const caughtTerracotta = poisonedReport.critical_issues.some(
    (i) => i.stage_to_rerun === '03_visual_router' && /terracotta/i.test(i.reason)
  );
  const caughtMeta = poisonedReport.critical_issues.some(
    (i) => i.stage_to_rerun === '02_director_script'
  );
  const caughtEllipsis = poisonedReport.critical_issues.some((i) => /省略号/.test(i.reason));
  if (poisonedReport.pass || !caughtTerracotta || !caughtMeta || !caughtEllipsis) {
    failed = true;
    console.error('❌ ADVERSARIAL QA CRITIC FAILED TO CATCH INJECTED BUGS!');
  } else {
    console.log('✅ 对抗样本全部被铁面 QA Critic 精准拦截并指明打回阶段！');
  }

  console.log('\n=== 阶段 6：TTS 防错断词验证（手工艺 / 驿站补给 / 天气预报 / 水密隔舱 / 过洋牵星板）===');
  const ttsSample =
    '在缺乏现代天气预报和卫星定位的年代，郑和船队靠水密隔舱与过洋牵星板远航印度洋，带去丝绸和手工艺品，绝不是靠沙漠里的驿站补给。';
  const ttsPrepared = prepareTextForTts(ttsSample);
  console.log('TTS Prepared:', ttsPrepared);
  for (const term of ['天气预报', '卫星定位', '水密隔舱', '过洋牵星板', '手工艺品', '驿站补给']) {
    if (!ttsPrepared.includes(term)) {
      failed = true;
      console.error(`❌ TTS BROKEN COMPOUND TERM: "${term}" split in -> ${ttsPrepared}`);
    }
  }

  if (failed) {
    process.exit(1);
  }
  console.log('\n✅ ALL V5.0 DOCUMENTARY PIPELINE REGRESSION TESTS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
