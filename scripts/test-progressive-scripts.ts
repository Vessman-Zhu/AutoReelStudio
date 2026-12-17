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
    console.log(
      `Engine=${engine} | Pillar=${storyboard.templateId} | CoverTitle="${storyboard.coverTitle}" | Relevance=${qr.topicRelevanceScore} | Cliches=${qr.clicheCount} | Progression=${qr.progressionScore} | WebArticle=${qr.usedSourceArticle}`
    );
    if (qr.warnings.length > 0) {
      console.log('Warnings:', qr.warnings.join('; '));
    }
    storyboard.scenes.forEach((s, i) => {
      console.log(
        `  [${i + 1}] ${s.chapterTitle.padEnd(10, ' ')} | (${s.editorialSpec?.kind}) | ${s.narration}`
      );
    });
    console.log(`  Outro: ${storyboard.outroTitle}  ||  CTA: ${storyboard.outroCta}`);
    const mapScene = storyboard.scenes.find((s) => s.editorialSpec?.kind === 'editorial-map');
    if (mapScene?.editorialSpec?.mapRoute) {
      console.log(
        `  Map Nodes: ${mapScene.editorialSpec.mapRoute.regionLabel} -> ${mapScene.editorialSpec.mapRoute.nodes
          .map((n) => `${n.name}(${n.tag ?? ''})`)
          .join(' -> ')}`
      );
    }

    if (qr.clicheCount > 0 || qr.topicRelevanceScore < 70 || storyboard.scenes.length !== 8) {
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
