import assert from 'assert';
import {
  buildCinemaSubtitles,
  formatSubtitleIntoBalancedLines,
  normalizeSubtitleDisplayText,
  prepareTextForTts,
  stripMediaEditorialNotes,
} from '../src/shared/speechSubtitle';
import { getActiveSubtitleCue } from '../src/remotion/utils/timing';
import type { SceneItem } from '../src/shared/types';

function runTests() {
  console.log('=== 1. 整句同帧字幕 & 小数/百分比/型号原子保护测试 ===');

  const casePercent = '去年新能源发电占比达到 54.9%，直接改写了整个行业的竞争格局。';
  const cuesPercent = buildCinemaSubtitles(casePercent, 5.2);
  console.log('Percent cues:', cuesPercent);
  assert.strictEqual(cuesPercent.length, 1, '30字以内的一句话应在同一帧完整显示，不得拆帧');
  assert.ok(cuesPercent[0].text.includes('54.9%'), '54.9% 必须完整保留在同一字幕帧');
  assert.ok(!cuesPercent.some((c) => c.text.endsWith('54') || c.text.startsWith('9%')), '绝不能拆成 54 和 9%');

  const caseShortPercent = '单月同比暴涨54.9%！';
  const cuesShortPercent = buildCinemaSubtitles(caseShortPercent, 2.8);
  console.log('Short percent cues:', cuesShortPercent);
  assert.strictEqual(cuesShortPercent.length, 1);
  assert.strictEqual(cuesShortPercent[0].text, '单月同比暴涨54.9%！');

  const caseDeepSeek =
    '往深一层拆解，该方案在一台搭载 8 张昇腾 950DT 加速卡的服务器上部署 DeepSeek-V4.1-Flash 大模型。';
  const cuesDeepSeek = buildCinemaSubtitles(caseDeepSeek, 6.0);
  console.log('DeepSeek cues:', cuesDeepSeek);
  assert.ok(
    cuesDeepSeek.some((c) => c.text.includes('DeepSeek-V4.1-Flash')),
    'DeepSeek-V4.1-Flash 绝不能在 V4.1 的小数点处被劈断'
  );
  assert.ok(
    cuesDeepSeek.some((c) => c.text.includes('8张昇腾950DT') || c.text.includes('8张昇腾 950DT')),
    '8张昇腾950DT 不应被拆散'
  );

  const caseTwoSentences = '单请求 1321 Token/s！清程极智与华为昇腾这次到底突破在哪些关键细节？';
  const cuesTwo = buildCinemaSubtitles(caseTwoSentences, 5.0);
  console.log('Two sentences cues:', cuesTwo);
  assert.strictEqual(cuesTwo.length, 2, '两个完整句子应各自作为独立完整帧展示');
  assert.ok(cuesTwo[0].text.includes('1321 Token/s！'));
  assert.strictEqual(cuesTwo[1].text, '清程极智与华为昇腾这次到底突破在哪些关键细节？');

  const caseLongSentence =
    '数字对比非常残酷：预算从 330 亿美元一路滚到 1,280 亿美元，钱花出去一大截，核心干线却依然停在图纸和零散桥墩上。';
  const cuesLong = buildCinemaSubtitles(caseLongSentence, 7.2);
  console.log('Long sentence cues:', cuesLong);
  assert.strictEqual(cuesLong.length, 2, '超长多子句应按自然逗号均衡拆成 2 条完整句');
  assert.ok(cuesLong[0].text.includes('1,280亿美元'), '千分位数字 1,280 不得被逗号劈开');

  console.log('\n=== 2. 同一帧内 1~2 行平衡换行防拆词测试 ===');
  const linesPercent = formatSubtitleIntoBalancedLines(cuesPercent[0].text, 17);
  console.log(
    'Balanced lines (percent):',
    linesPercent.map((l) => l.map((t) => t.text).join(''))
  );
  assert.ok(linesPercent.length <= 2, '同一帧最多 2 行');
  assert.ok(
    linesPercent.some((l) => l.some((t) => t.text === '54.9%' && t.atomic)),
    '54.9% 必须作为 atomic 单元完整落在同一行'
  );

  const linesDeepSeek = formatSubtitleIntoBalancedLines(
    '该方案在搭载8张昇腾950DT加速卡的服务器上部署DeepSeek-V4.1-Flash大模型',
    17
  );
  console.log(
    'Balanced lines (DeepSeek):',
    linesDeepSeek.map((l) => l.map((t) => t.text).join(''))
  );
  assert.ok(
    linesDeepSeek.some((l) => l.some((t) => t.text === 'DeepSeek-V4.1-Flash' && t.atomic)),
    'DeepSeek-V4.1-Flash 必须完整落在同一行'
  );

  console.log('\n=== 3. 口播分词与自然气口预处理测试 ===');
  const ttsSamples = [
    '去年新能源发电占比达到 54.9%，直接改写了整个行业的竞争格局。',
    '单请求 1321 Token/s！清程极智与华为昇腾这次到底突破在哪些关键细节？',
    '先看最核心的事实：内蒙古能源局核准中国大唐鄂尔多斯鄂托克旗新增负荷并网型绿电直连示范项目。',
    '往深一层拆解，该方案在一台搭载 8 张昇腾 950DT 加速卡的服务器上部署 DeepSeek-V4.1-Flash 大模型。',
    '配置新能源1050MW！大唐鄂尔多斯鄂托克旗并网型绿电直连项目正式获批。',
    '先看最核心的事实：紫禁城太和殿等古建采用以柔克刚的榫卯斗拱木构力学体系，配合柱础平摆浮搁与斗拱层层消能。',
    '比例达到 16:9，预算从 330~500 亿美元飙升至 1,280 亿美元，占比达到，54.9%。',
  ];

  for (const s of ttsSamples) {
    const out = prepareTextForTts(s);
    console.log('RAW:', s);
    console.log('TTS:', out);
    console.log('---');
  }

  const ttsDatang = prepareTextForTts(
    '先看最核心的事实：内蒙古能源局核准中国大唐鄂尔多斯鄂托克旗新增负荷并网型绿电直连示范项目。'
  );
  assert.ok(ttsDatang.includes('绿电直连'), '连贯词“绿电直连”绝不能被逗号劈开');
  assert.ok(ttsDatang.includes('鄂托克旗'), '专有名词“鄂托克旗”绝不能被逗号劈开');
  assert.ok(ttsDatang.includes('鄂尔多斯'), '专有名词“鄂尔多斯”绝不能被逗号劈开');
  assert.ok(ttsDatang.includes('示范项目'), '连贯词“示范项目”绝不能被逗号劈开');
  assert.ok(ttsDatang.includes('，'), '超过 30 字的无标点长句应在安全词元边界自动插入换气逗号');

  const ttsPercentFix = prepareTextForTts('占比达到，54.9%，单请求 1321 Token/s，配置 1050MW。');
  assert.ok(ttsPercentFix.includes('达到54.9%'), '应自动修复动词与 54.9% 之间的误插逗号');
  assert.ok(ttsPercentFix.includes('1321个Token每秒'), 'Token/s 应转为自然口播');
  assert.ok(ttsPercentFix.includes('1050兆瓦'), 'MW 应转为自然口播“兆瓦”');

  const ttsDeepSeek = prepareTextForTts(
    '往深一层拆解，该方案在一台搭载 8 张昇腾 950DT 加速卡的服务器上部署 DeepSeek-V4.1-Flash 大模型。'
  );
  assert.ok(ttsDeepSeek.includes('8张昇腾950DT加速卡'), '8张昇腾950DT加速卡 绝不能被拆成两口气');
  assert.ok(ttsDeepSeek.includes('DeepSeek V4.1 Flash大模型'), '模型名称与大模型应顺畅连读');

  const ttsPercentSmooth = prepareTextForTts('去年新能源发电占比达到 54.9%，直接改写了整个行业的竞争格局。');
  assert.strictEqual(
    ttsPercentSmooth,
    '去年新能源发电占比达到54.9%，直接改写了整个行业的竞争格局。',
    '自然短句不应被强行插入多余逗号'
  );

  console.log('\n=== 4. 旧版损坏 wordTimings（54 / 9%）自动自愈测试 ===');
  const legacyScene: SceneItem = {
    id: 'shot-legacy',
    chapterTitle: '测试',
    narration: '去年新能源发电占比达到54.9%，创下历史新高。',
    subtitleText: '去年新能源发电占比达到54.9%，创下历史新高。',
    videoKeywords: ['energy'],
    imagePrompt: 'energy',
    cameraMotion: 'dolly-in',
    durationInSeconds: 4.5,
    wordTimings: [
      { text: '去年新能源发电占比达到54', startMs: 60, endMs: 1800 },
      { text: '9%', startMs: 1800, endMs: 2200 },
      { text: '创下历史新高', startMs: 2200, endMs: 4200 },
    ],
  };
  const healed = getActiveSubtitleCue(legacyScene, 15, 30);
  console.log('Healed legacy cue:', healed);
  assert.ok(healed.text.includes('54.9%'), '旧项目遗留的 54/9% 断裂时间轴应在渲染时自动自愈');

  console.log('\n=== 5. normalizeSubtitleDisplayText 校验 ===');
  assert.strictEqual(normalizeSubtitleDisplayText('占比达 54 . 9 % ，突破 1,321 Token/s'), '占比达54.9%，突破1,321 Token/s');

  console.log('\n=== 6. 清除 IT之家注 / 媒体编注杂质测试 ===');
  assert.strictEqual(
    stripMediaEditorialNotes('往深一层拆解，IT之家注：该芯片采用最新工艺打造。'),
    '往深一层拆解，该芯片采用最新工艺打造。'
  );
  assert.strictEqual(stripMediaEditorialNotes('往深一层拆解，IT之家注'), '往深一层拆解');
  assert.strictEqual(
    stripMediaEditorialNotes('该方案售价999美元（IT之家注：现汇率约合7120元人民币），面向企业级部署。'),
    '该方案售价999美元，面向企业级部署。'
  );
  const cuesNoNote = buildCinemaSubtitles('往深一层拆解，IT之家注：单卡吞吐提升54.9%。', 4.0);
  console.log('No media note cues:', cuesNoNote);
  assert.ok(!cuesNoNote.some((c) => /IT之家注|编者注/i.test(c.text)), '字幕中绝不能出现 IT之家注');
  const ttsNoNote = prepareTextForTts('往深一层拆解，IT之家注：单卡吞吐提升54.9%。');
  console.log('No media note TTS:', ttsNoNote);
  assert.ok(!/IT之家注/i.test(ttsNoNote), '口播中绝不能念出 IT之家注');

  console.log('\n✅ ALL SPEECH & SUBTITLE TESTS PASSED!');
}

runTests();
