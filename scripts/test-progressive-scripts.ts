import { generateStoryboard } from '../src/main/services/llmService';
import type { PillarId } from '../src/shared/types';

interface TestCase {
  name: string;
  topic: string;
  summary: string;
  sourceUrl?: string;
  pillar: PillarId;
}

const CASES: TestCase[] = [
  {
    name: '华为昇腾950DT + DeepSeek-V4.1-Flash (真实IT之家热点)',
    topic: '单请求 1321 Token/s，清程极智首发华为昇腾 950DT + DeepSeek-V4.1-Flash 超高速推理方案',
    summary:
      'IT之家 12 月 16 日消息，华为昇腾官方今日宣布，清程极智联合昇腾发布基于昇腾 950DT 的 DeepSeek 超高速推理方案。该方案在一台搭载 8 张昇腾 950DT 加速卡的服务器上部署 DeepSeek-V4.1-Flash 大模型，面向单用户单请求提供推理服务。',
    sourceUrl: 'https://www.ithome.com/1/043/130.htm',
    pillar: 'china-tech',
  },
  {
    name: '安西白发军 (真实B站历史热点)',
    topic: '他们，是唐朝最大的遗憾！',
    summary:
      '安西白发军这段悲壮历史实在是比较小众，从安西都护府的建立、到安西兵的驻扎、到安西军纵横西域的鼎盛时期，再到那群白发老兵孤守五十年后的殉国。最后求观众老爷们给点三连，给点关注！',
    pillar: 'huaxia-history',
  },
  {
    name: '大唐鄂尔多斯绿电直连 (防误判历史 + 现代能源)',
    topic: '配置新能源1050MW！大唐鄂尔多斯鄂托克旗并网型绿电直连项目正式获批',
    summary:
      '内蒙古能源局核准中国大唐鄂尔多斯鄂托克旗新增负荷并网型绿电直连示范项目，总配置风电光伏新能源规模达1050MW，通过物理专线就近直供园区工业负荷，并依托国家电网主网实现柔性调峰稳压。',
    pillar: 'huaxia-history', // 故意传入错误赛道，验证自动纠偏
  },
  {
    name: '故宫六百年抗震密码 (古代工程技术)',
    topic: '故宫六百年抗震密码：不用一颗铁钉的榫卯斗拱，如何扛住两百余次地震屹立不倒？',
    summary:
      '紫禁城太和殿等古建采用以柔克刚的榫卯斗拱木构力学体系，配合柱础平摆浮搁与斗拱层层消能，在六百年间经历两百余次有感地震依然完好无损。',
    pillar: 'huaxia-history',
  },
  {
    name: '加州高铁十六年烂尾 (欧美基建观察)',
    topic: '斥资千亿却修不出百公里：美国加州高铁十六年烂尾背后的基建困局',
    summary:
      '从 2008 年立项至今，美国加州高铁预算从 330 亿美元飙升至 1280 亿美元，征地诉讼和环评扯皮导致干线被迫缩水至中央谷地孤段，十六年过去依然未能通车。',
    pillar: 'west-insight',
  },
  {
    name: '华龙一号核电机组并网 (防电头残句 + 防IT之家注 + 防风光外送串题)',
    topic: '单台年发电近100亿千瓦时！中核集团华龙一号新机组首次并网成功',
    summary:
      'IT之家 12 月 18 日消息，12月18日15时10分，中核集团华龙一号示范工程新机组首次并网成功，正式开始向电网送电。IT之家注：该机组单台装机容量达1200MW，采用我国完全自主知识产权的三代核电技术，具备双层安全壳与能动加非能动安全系统。投运后每年可提供清洁电力约100亿千瓦时，等效减少标准煤消耗312万吨。',
    pillar: 'china-tech',
  },
  {
    name: '日本再军事化历史镜鉴 (防"视频丨"栏目头泄漏 + 防标题复读 + 防地缘题材错配)',
    topic: '日本“再军事化”历史镜鉴：进击的“专守防卫”',
    summary: '视频丨日本“再军事化”历史镜鉴：进击的“专守防卫” 央视新闻',
    pillar: 'west-insight',
  },
  {
    name: '日本掩盖731历史罪证 (严禁立场颠倒成"像日本这样直面历史真相")',
    topic: '731部队罪证再曝光：日本右翼为何至今仍在掩盖侵略历史？',
    summary: '最新公开的原始档案与口述证言再次坐实731部队反人类罪行，但日本右翼势力仍试图在教科书与官方表态中淡化掩盖。',
    pillar: 'west-insight',
  },
  {
    name: '可再生能源4.2万亿千瓦时 (防RSS截断尾巴"，支撑...")',
    topic: '我国可再生能源发电量达4.2万亿千瓦时，绿色转型跑出加速度',
    summary: '国家能源局最新统计显示，我国可再生能源发电量达4.2万亿千瓦时，支撑...',
    pillar: 'china-tech',
  },
  {
    name: '大唐长安盛世 (防现代都市关键词串味 + 多彩故事动画不重复)',
    topic: '以史诗电影镜头重返盛唐巅峰，看见华夏文明包容自信的巅峰气象',
    summary:
      '一千三百年前的大唐长安，一百零八坊棋盘规整，朱雀大街灯火通明，东西两市汇聚丝绸之路万国商旅，成为同时代世界文明的巅峰都市。',
    pillar: 'huaxia-history',
  },
];

async function main() {
  let failed = false;
  for (const c of CASES) {
    console.log('\n============================================================');
    console.log(`CASE: ${c.name}`);
    console.log('============================================================');
    const { storyboard, engine } = await generateStoryboard({
      topic: c.topic,
      summary: c.summary,
      sourceUrl: c.sourceUrl,
      templateId: c.pillar,
      productionMode: 'hybrid-editorial',
      targetFps: 30,
      batchNumber: 1,
    });
    const qr = storyboard.qualityReport!;
    const totalSec = storyboard.scenes.reduce((acc, s) => acc + s.durationInSeconds, 0);
    const avgSec = totalSec / Math.max(1, storyboard.scenes.length);
    const maxSec = Math.max(...storyboard.scenes.map((s) => s.durationInSeconds));
    console.log(
      `Engine=${engine} | Pillar=${storyboard.templateId} | Shots=${storyboard.scenes.length} | EstDur=${totalSec.toFixed(1)}s | Avg=${avgSec.toFixed(1)}s/shot | Max=${maxSec.toFixed(1)}s | Relevance=${qr.topicRelevanceScore} | Cliches=${qr.clicheCount} | Progression=${qr.progressionScore}`
    );
    if (qr.warnings.length > 0) {
      console.log('Warnings:', qr.warnings.join('; '));
    }
    storyboard.scenes.forEach((s, i) => {
      console.log(
        `  [${String(i + 1).padStart(2, '0')}] ${s.chapterTitle.padEnd(13, ' ')} | ${s.durationInSeconds.toFixed(1)}s | (${s.editorialSpec?.kind} / ${s.twistEffect}) | ${s.narration}`
      );
      if (i < 2) {
        console.log(`       ↳ KWs: [${s.videoKeywords.join(', ')}] | Prompt: ${s.imagePrompt}`);
      }
    });
    console.log(`  Outro: ${storyboard.outroTitle}  ||  CTA: ${storyboard.outroCta}`);

    const joinedAll = storyboard.scenes.map((s) => s.narration).join('\n');
    if (/IT之家注|编者注|视频丨|视频\|/.test(joinedAll)) {
      failed = true;
      console.error(`  ❌ MEDIA NOTE OR COLUMN PREFIX LEAK in ${c.name}`);
    }
    if (/先看最核心的事实[：:]\s*\d{1,2}月\d{1,2}日/.test(joinedAll)) {
      failed = true;
      console.error(`  ❌ DATELINE FRAGMENT LEAK in ${c.name}`);
    }
    if (c.name.includes('华龙一号') && /风光发电面临一个老难题|远距离主网外送/.test(joinedAll)) {
      failed = true;
      console.error(`  ❌ OFF-TOPIC TEMPLATE MISMATCH in ${c.name}`);
    }
    if (/像(?:日本|731|日方).{0,10}直面历史|日本.{0,6}直面历史真相/.test(joinedAll)) {
      failed = true;
      console.error(`  ❌ STANCE INVERSION CONTRADICTION in ${c.name}`);
    }
    if (/[，,]支撑[。！？!?]?$/.test(joinedAll) || /，支撑。/.test(joinedAll)) {
      failed = true;
      console.error(`  ❌ DANGLING TRUNCATED TAIL LEAK in ${c.name}`);
    }
    if (storyboard.scenes.length < 14 || avgSec > 9.2 || maxSec > 11.8) {
      failed = true;
      console.error(`  ❌ SHOT PACING TOO SLOW in ${c.name}: shots=${storyboard.scenes.length}, avg=${avgSec.toFixed(1)}s, max=${maxSec.toFixed(1)}s`);
    }
    const weakPrompt = storyboard.scenes.find((s) => !s.imagePrompt || s.imagePrompt.length < 70 || s.videoKeywords.length < 3);
    if (weakPrompt) {
      failed = true;
      console.error(`  ❌ WEAK SHOT PROMPT in ${c.name}: ${weakPrompt.id} -> ${weakPrompt.imagePrompt}`);
    }
    for (let i = 1; i < storyboard.scenes.length; i++) {
      const prevK = storyboard.scenes[i - 1].editorialSpec?.kind;
      const curK = storyboard.scenes[i].editorialSpec?.kind;
      if (prevK && curK && prevK !== 'real-footage' && prevK === curK) {
        failed = true;
        console.error(`  ❌ CONSECUTIVE DUPLICATE HTML SCENE (${curK}) at shot ${i + 1} in ${c.name}`);
      }
    }
    const distinctHtmlWorlds = new Set(
      storyboard.scenes
        .map((s) => s.editorialSpec?.kind)
        .filter((k): k is NonNullable<typeof k> => Boolean(k && k !== 'real-footage'))
    );
    if (distinctHtmlWorlds.size < 5) {
      failed = true;
      console.error(`  ❌ TOO FEW DISTINCT HTML ANIMATION WORLDS (${distinctHtmlWorlds.size}) in ${c.name}`);
    }
    if (storyboard.templateId === 'huaxia-history') {
      const modernLeak = storyboard.scenes.find((s) =>
        s.videoKeywords.some((k) => /^(?:city|aerial|night|technology|server|factory|new-york|tokyo|london|train|construction|money)$/i.test(k))
      );
      if (modernLeak) {
        failed = true;
        console.error(`  ❌ MODERN KEYWORD LEAK IN HISTORY PILLAR in ${c.name}: ${modernLeak.videoKeywords.join(',')}`);
      }
    }
    if (qr.clicheCount > 0 || qr.topicRelevanceScore < 68) {
      failed = true;
      console.error(`  ❌ FAILED QUALITY GATE for ${c.name}`);
    }
  }
  if (failed) {
    process.exit(1);
  }
  console.log('\n✅ ALL PROGRESSIVE SCRIPT QUALITY GATES PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
