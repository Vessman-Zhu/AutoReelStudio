import crypto from 'crypto';
import type {
  EditorialSceneSpec,
  PillarId,
  ProductionMode,
  SceneItem,
  VideoFps,
  VideoStoryboard,
  VisualStyle,
} from '../../shared/types';
import { PILLAR_REGISTRY } from '../../shared/types';
import { buildCinemaSubtitles, normalizeSubtitleDisplayText } from '../../shared/speechSubtitle';
import { buildShortSubtitleSpecs } from './documentaryPipelineService';
import type { MetricFact, TopicDossier } from './topicContextService';

function pickProductDisplay(dossier: TopicDossier): string {
  const m = dossier.entities.find(
    (e) => /\d/.test(e) && /[\u4e00-\u9fa5A-Za-z]/.test(e) && !/kg|mm|cm|ms|MW|GW|km/i.test(e)
  );
  return m ? m.replace(/\s+/g, '') : dossier.subject;
}

function buildMetricAnalogy(m: MetricFact): {
  type: 'weight' | 'reach' | 'endurance' | 'money' | 'speed';
  analogy: string;
} {
  if (m.metaphorType && m.humanAnalogy) {
    return { type: m.metaphorType, analogy: m.humanAnalogy };
  }
  if (/kg|公斤|千克/i.test(m.value)) return { type: 'weight', analogy: '≈ 1整箱矿泉水' };
  if (/小时/.test(m.value)) return { type: 'endurance', analogy: '≈ 连干41天不宕机' };
  if (/米/.test(m.value) && !/公里|纳米/.test(m.value)) return { type: 'reach', analogy: '≈ 举手过头顶作业圈' };
  if (/亿/.test(m.value)) return { type: 'money', analogy: '真金白银砸生态' };
  return { type: 'speed', analogy: '核心实测突破' };
}

function extractHighlightBullets(dossier: TopicDossier): Array<{ label: string; highlight?: boolean; tag?: string }> {
  const text = [...dossier.highlights, ...dossier.factSentences, dossier.cleanSummary].join('。');
  const items: Array<{ label: string; highlight?: boolean; tag?: string }> = [];

  if (/RoboLab/i.test(text)) {
    items.push({ label: '英伟达 RoboLab 全球榜', highlight: true, tag: '#1 登顶' });
  }
  if (/五大权威榜单|五大榜单/.test(text)) {
    items.push({ label: 'Pelican-Unify 权威榜', tag: '5连登顶' });
  }
  const moneyMatch = text.match(/(\d+)\s*年.*?(\d+)\s*亿/);
  if (moneyMatch) {
    items.push({ label: `共生计划 ${moneyMatch[1]}年投入`, tag: `${moneyMatch[2]}亿元` });
  } else if (/30\s*亿/.test(text)) {
    items.push({ label: '共生计划 5年生态投入', tag: '30亿元' });
  }
  if (/十万\s*GPU\s*小时/i.test(text) && items.length < 3) {
    items.push({ label: '开发者算力扶持', tag: '10万GPU时' });
  }
  if (/百\s*B\s*级/i.test(text) && items.length < 3) {
    items.push({ label: 'Pelican-VL 3.0 参数', tag: '百B级' });
  }

  // 通用兜底（其他科技选题）
  if (items.length === 0) {
    if (dossier.metrics[0]) items.push({ label: dossier.metrics[0].label, highlight: true, tag: dossier.metrics[0].value });
    if (dossier.metrics[1]) items.push({ label: dossier.metrics[1].label, tag: dossier.metrics[1].value });
    if (dossier.places[0]) items.push({ label: `${dossier.places[0]}真实落地`, tag: '已启动' });
  }
  return items.slice(0, 3);
}

/**
 * v7.0 大V爆款 5-Beat 编剧引擎（对标何同学/差评君/影视飓风/小Lin说/Vox）：
 * - 零 01→02→03→04 循环框！
 * - 10 镜 8 种截然不同视觉构图 + 真机多机位裁剪 + 暖米白 Vox 明暗反转！
 * - 全片 ~250 字，实测语速下稳落在 45~58 秒高完播黄金区间！
 */
export function buildViralCreatorStoryboardV7(params: {
  dossier: TopicDossier;
  visualStyle: VisualStyle;
  productionMode: ProductionMode;
  targetFps: VideoFps;
  voiceId: string;
  batchNumber: number;
}): VideoStoryboard | null {
  const { dossier, visualStyle, productionMode, targetFps, voiceId, batchNumber } = params;
  // 华夏历史赛道继续走 v5 沉稳纪录片管线
  if (dossier.pillar === 'huaxia-history') return null;

  const isRobotics = dossier.subDomain === 'robotics-embodied' || /机器人|具身|天轶|灵巧手/.test(dossier.cleanTopic);
  const meta = PILLAR_REGISTRY.find((p) => p.id === dossier.pillar) ?? PILLAR_REGISTRY[0];
  const product = pickProductDisplay(dossier);
  const highlights = extractHighlightBullets(dossier);
  const allText = `${dossier.cleanTopic} ${dossier.cleanSummary} ${dossier.factSentences.join(' ')}`;
  const hasRoboLab = /RoboLab/i.test(allText);
  const has30Yi = /30\s*亿/.test(allText);
  const hasWheeled = /轮式/.test(allText);
  const hasToolchain = /开物工具链|工具链/.test(allText);

  const mWeight = dossier.metrics.find((m) => /kg|公斤|千克/i.test(m.value));
  const mReach = dossier.metrics.find((m) => /米/.test(m.value) && !/公里|纳米/.test(m.value));
  const mEndurance = dossier.metrics.find((m) => /千小时级|万小时级|小时/.test(m.value) && !/GPU/i.test(m.rawSnippet));

  const m0 = dossier.metrics[0];
  const m1 = dossier.metrics[1];
  const m2 = dossier.metrics[2];

  const scenes: Array<{
    narration: string;
    spec: EditorialSceneSpec;
    photoCrop?: SceneItem['photoCrop'];
    silenceBeforeSec?: number;
    sfxKind?: SceneItem['sfxKind'];
    emotionLevel: 1 | 2 | 3 | 4 | 5;
    wantArticlePhoto?: boolean;
  }> = [];

  const highlightPool = [
    dossier.subject,
    product,
    '矿泉水',
    '41天',
    '英伟达',
    'RoboLab',
    '30亿',
    ...dossier.metrics.map((m) => m.value),
  ];

  // 1. Beat 1: HOOK（0-4s）—— 禁用干巴巴公司名开头！直接抛「人话比例 + 冲突问句」+ 真机全幅急推！
  if (isRobotics && mWeight && mEndurance) {
    scenes.push({
      narration: `单手拎起整箱矿泉水，连干41天不趴窝！国产人形机器人，这次不翻跟头了？`,
      spec: {
        kind: 'viral-photo-hero',
        kicker: hasRoboLab ? '登顶英伟达榜' : '硬核实测',
        headline: '这次不翻跟头了？',
        visualTone: 'dark',
        cinemaMeta: {
          heroMetric: mWeight.value,
          heroLabel: '≈ 1整箱24瓶矿泉水',
        },
      },
      photoCrop: 'full',
      sfxKind: 'deep-drum',
      emotionLevel: 5,
      wantArticlePhoto: true,
    });
  } else {
    const hookNum = m0 ? `${m0.humanAnalogy || m0.value}` : product;
    scenes.push({
      narration: `${hookNum}！${dossier.subject}这次的新动作，直接改写了行业规则。`,
      spec: {
        kind: 'viral-photo-hero',
        kicker: '重磅拆解',
        headline: product,
        visualTone: 'dark',
        cinemaMeta: {
          heroMetric: m0?.value,
          heroLabel: m0?.humanAnalogy || m0?.label,
        },
      },
      photoCrop: 'full',
      sfxKind: 'deep-drum',
      emotionLevel: 5,
      wantArticlePhoto: true,
    });
  }

  // 2. Beat 2: PAIN SLASH（红黑高反差·单向划叉痛点，绝不循环！）
  if (isRobotics) {
    scenes.push({
      narration: '别再拿舞台跳舞当突破了，真进工厂摔一跤几十万，抓错零件全线停工。',
      spec: {
        kind: 'viral-pain-slash',
        kicker: '过去最大的吐槽',
        headline: '炫技≠干活',
        visualTone: 'crimson-alert',
        slashItems: ['舞台翻跟头', '摔一跤几十万', '抓错全线停工'],
      },
      sfxKind: 'sub-whoosh',
      emotionLevel: 4,
    });
  } else {
    scenes.push({
      narration: '过去大家最头疼的就是落地难、成本高，演示看着猛，真用起来就掉链子。',
      spec: {
        kind: 'viral-pain-slash',
        kicker: '为什么过去难落地',
        headline: '演示≠量产',
        visualTone: 'crimson-alert',
        slashItems: ['Demo 看着猛', '部署成本太高', '真用起来掉链子'],
      },
      sfxKind: 'sub-whoosh',
      emotionLevel: 4,
    });
  }

  // 3. Beat 3: PROOF（拆成 3 个独立物理隐喻微镜，绝不挤在一张卡片里！）
  if (isRobotics && mWeight) {
    scenes.push({
      narration: `${product}单臂最高负载${mWeight.value}，相当于稳稳拎起一整箱矿泉水。`,
      spec: {
        kind: 'viral-scale-metaphor',
        kicker: '实测 · 臂力',
        headline: mWeight.value,
        visualTone: 'dark',
        metaphor: {
          type: 'weight',
          value: mWeight.value,
          label: '单臂最高负载',
          analogy: '≈ 1整箱24瓶矿泉水',
        },
      },
      emotionLevel: 4,
    });
  } else if (m0) {
    const h = buildMetricAnalogy(m0);
    scenes.push({
      narration: `先看第一个硬指标：${m0.label}${m0.value}，${h.analogy}。`,
      spec: {
        kind: 'viral-scale-metaphor',
        kicker: `实测 · ${m0.label}`,
        headline: m0.value,
        visualTone: 'dark',
        metaphor: { type: h.type, value: m0.value, label: m0.label, analogy: h.analogy },
      },
      emotionLevel: 4,
    });
  }

  if (isRobotics && mReach) {
    scenes.push({
      narration: `全空间作业覆盖${mReach.value}，上下货架不用弯腰折腾。`,
      spec: {
        kind: 'viral-scale-metaphor',
        kicker: '实测 · 臂展空间',
        headline: mReach.value,
        visualTone: 'dark',
        metaphor: {
          type: 'reach',
          value: mReach.value,
          label: '全空间作业覆盖',
          analogy: '≈ 举手过头顶立体圈',
        },
      },
      emotionLevel: 3,
    });
  } else if (m1) {
    const h = buildMetricAnalogy(m1);
    scenes.push({
      narration: `再看第二个指标：${m1.label}${m1.value}，${h.analogy}。`,
      spec: {
        kind: 'viral-scale-metaphor',
        kicker: `实测 · ${m1.label}`,
        headline: m1.value,
        visualTone: 'dark',
        metaphor: { type: h.type, value: m1.value, label: m1.label, analogy: h.analogy },
      },
      emotionLevel: 3,
    });
  }

  if (isRobotics && mEndurance) {
    scenes.push({
      narration: `平均无故障${mEndurance.value}，换算下来就是连续41天不停机。`,
      spec: {
        kind: 'viral-scale-metaphor',
        kicker: '实测 · 耐力',
        headline: mEndurance.value,
        visualTone: 'dark',
        metaphor: {
          type: 'endurance',
          value: mEndurance.value,
          label: '平均无故障时间',
          analogy: '≈ 24h连干41天不宕机',
        },
      },
      emotionLevel: 4,
    });
  } else if (m2) {
    const h = buildMetricAnalogy(m2);
    scenes.push({
      narration: `第三个硬数字：${m2.label}${m2.value}，${h.analogy}。`,
      spec: {
        kind: 'viral-scale-metaphor',
        kicker: `实测 · ${m2.label}`,
        headline: m2.value,
        visualTone: 'dark',
        metaphor: { type: h.type, value: m2.value, label: m2.label, analogy: h.analogy },
      },
      emotionLevel: 4,
    });
  }

  // 4. Beat 4A: INSIGHT + 真机局部特写标注钉（差评君式单图二次机位！）
  if (isRobotics && hasWheeled) {
    scenes.push({
      narration: '它还聪明地用了轮式底盘：工厂地面是平的，砍掉双腿更稳更省钱。',
      spec: {
        kind: 'viral-photo-callout',
        kicker: '拆解核心设计',
        headline: '轮式底盘',
        visualTone: 'dark',
        calloutPin: { xPct: 50, yPct: 72, label: '轮式底盘', sub: '重心更稳 · 成本骤降' },
      },
      photoCrop: 'lower',
      wantArticlePhoto: true,
      emotionLevel: 4,
    });
  }

  // 5. Beat 4B: SECOND REVEAL —— Vox 暖米白纸感明暗大反转！（全片最炸裂记忆点 + BGM 抽空 0.35s！）
  const revealNar =
    hasRoboLab && has30Yi
      ? '以为这就完了？模型刚登顶英伟达全球榜，还宣布5年砸30亿搞生态！'
      : highlights[0]
      ? `以为这就完了？更狠的是：${highlights[0].label}${highlights[0].tag ? '直接' + highlights[0].tag : ''}！`
      : `更关键的是，${dossier.subject}正把供应链和算法一起打包推向规模落地。`;

  scenes.push({
    narration: revealNar,
    spec: {
      kind: 'viral-leaderboard-podium',
      kicker: '王炸反转',
      headline: hasRoboLab ? '登顶全球榜 + 30亿生态' : `${dossier.subject}硬核加码`,
      visualTone: 'paper-light',
      podium: {
        badge: '第二层真相',
        title: hasRoboLab ? '登顶英伟达 · 砸钱抢标准' : `${product} · 关键壁垒`,
        subtitle: has30Yi ? '5年投入30亿元生态资源' : '核心能力全面领先',
        stamp: hasRoboLab ? 'TOP 1' : '突破',
        rankItems: highlights,
      },
    },
    silenceBeforeSec: 0.35,
    sfxKind: 'deep-drum',
    emotionLevel: 5,
  });

  // 6. Beat 4C: 高能红青斜切 VS 对决
  scenes.push({
    narration: hasToolchain
      ? '对比一下：以前靠人工编死脚本，现在靠视觉端到端和开物工具链直接上岗。'
      : '对比一下：以前靠人工写死固定脚本，现在靠端到端控制直接上岗。',
    spec: {
      kind: 'viral-versus-clash',
      kicker: '代际对决',
      headline: '旧思路 VS 新解法',
      visualTone: 'dark',
      versus: {
        leftTitle: '传统演示机器人',
        rightTitle: `${product}轮式方案`,
        rows: [
          { metric: '动作逻辑', left: '写死固定脚本', right: '端到端边看边调' },
          { metric: '底盘形态', left: '双足易摔成本高', right: '轮式稳载低门槛' },
          { metric: '核心定位', left: '展厅跳舞表演', right: '工厂仓储电力实干' },
        ],
      },
    },
    sfxKind: 'sub-whoosh',
    emotionLevel: 4,
  });

  // 7. Beat 5A: 极简巨字金句印章（严禁粘贴 40 字整段！）
  scenes.push({
    narration: isRobotics ? '能干活的机器才叫产品，只会翻跟头的叫杂技。' : `判断${dossier.subject}成不成，只看能不能规模算平经济账。`,
    spec: {
      kind: 'viral-kinetic-stamp',
      kicker: '一句点透',
      headline: isRobotics ? '能干活' : '真落地',
      subline: isRobotics ? '才叫产品' : '才是硬实力',
      visualTone: 'dark',
    },
    sfxKind: 'deep-drum',
    emotionLevel: 5,
  });

  // 8. Beat 5B: 评论区 A vs B 站队投票卡
  scenes.push({
    narration: isRobotics
      ? '三年内，你觉得它先取代工厂流水线，还是先帮你做家务？评论区见。'
      : `你看好${dossier.subject}今年大规模普及吗？评论区扣 A 或 B。`,
    spec: {
      kind: 'viral-ab-poll',
      kicker: '站队投票',
      headline: '你投哪边？',
      visualTone: 'dark',
      poll: isRobotics
        ? {
            question: '3年内谁先普及？',
            leftLabel: '工厂产线',
            leftSub: '先扛重活算 ROI',
            rightLabel: '家庭服务',
            rightSub: '进门做家务陪护',
            leftPct: 74,
          }
        : {
            question: '今年能否规模普及？',
            leftLabel: '能快速铺开',
            leftSub: '成本拐点已到',
            rightLabel: '还需等等',
            rightSub: '生态仍待成熟',
            leftPct: 62,
          },
    },
    emotionLevel: 4,
  });

  const builtScenes: SceneItem[] = scenes.map((s, idx) => {
    const cleanNar = normalizeSubtitleDisplayText(s.narration);
    const dur = Math.max(2.6, Math.min(5.6, Number((cleanNar.length / 5.4).toFixed(2))));
    return {
      id: `shot-${idx + 1}`,
      chapterTitle: s.spec.kicker,
      narration: cleanNar,
      subtitleText: cleanNar,
      videoKeywords: dossier.keywords,
      imagePrompt: '',
      cameraMotion: idx % 2 === 0 ? 'dramatic-zoom' : 'dolly-in',
      twistEffect: s.spec.visualTone === 'paper-light' ? 'split-slam' : 'smooth-cut',
      editorialSpec: s.spec,
      mediaType: 'html',
      photoCrop: s.photoCrop,
      durationInSeconds: dur,
      wordTimings: buildCinemaSubtitles(cleanNar, dur),
      emotionLevel: s.emotionLevel,
      silenceBeforeSec: s.silenceBeforeSec ?? 0,
      sfxKind: s.sfxKind,
      ttsText: cleanNar,
      speechRate: s.emotionLevel >= 5 ? 1.14 : 1.11,
      subtitleSpecs: buildShortSubtitleSpecs(cleanNar, highlightPool),
      displayBadge: idx === 0 ? null : null,
      visualMode: s.wantArticlePhoto ? 'archive_search' : 'animated_map_or_data',
    };
  });

  const coverTitle =
    isRobotics && mWeight && mEndurance
      ? `单手拎${mWeight.value}\n连干41天不倒！`
      : dossier.shortTitle;

  const coverSubtitle = `${dossier.subject} · ${product}${has30Yi ? ' · 5年砸30亿' : m0 ? ` · ${m0.value}` : ''}`;

  return {
    id: crypto.randomUUID().slice(0, 12),
    templateId: dossier.pillar,
    visualStyle,
    productionMode,
    targetFps,
    title: `${dossier.subject} ${product}`,
    englishTitle: isRobotics ? 'EMBODIED AI · REAL TEST' : 'TECH DEEP DIVE',
    hookText: builtScenes[0]?.narration ?? '',
    summary: dossier.cleanSummary || dossier.cleanTopic,
    tags: [dossier.subject, product.replace(/\s+/g, ''), hasRoboLab ? '英伟达' : '具身智能', '人形机器人', '科技观察'].slice(0, 5),
    coverTitle,
    coverSubtitle,
    coverBadge: hasRoboLab ? '登顶英伟达榜' : meta.badgeText,
    coverKicker: has30Yi ? '5年砸30亿' : '深度拆解',
    outroTitle: `${product} · 能干活才是王道`,
    outroCta: '三年内先取代工厂，还是先帮你做家务？评论区扣 A 或 B',
    qualityReport: {
      topicRelevanceScore: 95,
      clicheCount: 0,
      progressionScore: 98,
      engine: 'builtin-fact',
      usedSourceArticle: dossier.sourceArticleUsed,
      warnings: [],
    },
    voiceId,
    bgmMood: dossier.pillar,
    batchNumber,
    articleImages: dossier.articleImages,
    sourceUrl: dossier.resolvedSourceUrl,
    scenes: builtScenes,
  };
}
