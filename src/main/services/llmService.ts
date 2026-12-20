import crypto from 'crypto';
import { z } from 'zod';
import {
  PILLAR_REGISTRY,
  type CameraMotion,
  type CinemaArtTheme,
  type CompareDataSpec,
  type EditorialSceneSpec,
  type EditorialVisualKind,
  type PillarId,
  type ProductionMode,
  type SceneItem,
  type SceneMoodShift,
  type StoryboardQualityReport,
  type TwistEffectType,
  type VideoFps,
  type VideoStoryboard,
  type VisualStyle,
} from '../../shared/types';
import { normalizeSubtitleDisplayText, stripMediaEditorialNotes } from '../../shared/speechSubtitle';
import { store } from '../store/db';
import {
  buildTopicDossier,
  hasRealQuantitativeMetric,
  makeSafeShortTitle,
  stripLeadingTimestamp,
  trimDanglingTruncatedClause,
  type FineSubDomain,
  type TopicDossier,
} from './topicContextService';
import {
  craftMasterShotDirectives,
  expandBeatsIntoCrispShots,
  getBalancedCameraMotion,
  refineLlmScenesPacingAndPrompts,
} from './shotDirectorService';
import {
  generateDocumentaryStoryboardV5,
  sanitizeAndUpgradeStoryboardToV5,
} from './documentaryPipelineService';
import { buildViralCreatorStoryboardV7 } from './viralScriptService';

const CameraMotionSchema = z.enum([
  'dolly-in',
  'dolly-out',
  'pan-left',
  'pan-right',
  'crane-up',
  'dramatic-zoom',
]);

const EditorialKitSchema = z
  .object({
    sourceNote: z.string().optional(),
    mapRoute: z
      .object({
        regionLabel: z.string(),
        nodes: z
          .array(
            z.object({
              name: z.string(),
              x: z.number(),
              y: z.number(),
              tag: z.string().optional(),
            })
          )
          .min(2)
          .max(5),
      })
      .optional(),
    bars: z
      .array(
        z.object({
          label: z.string(),
          value: z.number(),
          display: z.string(),
          highlight: z.boolean().optional(),
        })
      )
      .min(3)
      .max(5)
      .optional(),
    milestones: z
      .array(
        z.object({
          year: z.string(),
          title: z.string(),
          detail: z.string(),
        })
      )
      .min(3)
      .max(4)
      .optional(),
    versus: z
      .object({
        leftTitle: z.string(),
        rightTitle: z.string(),
        rows: z
          .array(
            z.object({
              metric: z.string(),
              left: z.string(),
              right: z.string(),
            })
          )
          .min(2)
          .max(4),
      })
      .optional(),
    specs: z
      .array(
        z.object({
          label: z.string(),
          value: z.string(),
          percent: z.number(),
        })
      )
      .min(2)
      .max(4)
      .optional(),
  })
  .optional();

const SceneSchema = z.object({
  chapterTitle: z.string().min(0),
  narration: z.string().min(8),
  subtitleText: z.string().min(6),
  impactHeadline: z.string().optional(),
  dataHighlight: z
    .object({
      value: z.string(),
      label: z.string(),
    })
    .optional(),
  videoKeywords: z.array(z.string()).min(1),
  imagePrompt: z.string().optional(),
  cameraMotion: CameraMotionSchema.optional(),
});

const StoryboardSchema = z.object({
  title: z.string().min(4),
  englishTitle: z.string().min(3),
  hookText: z.string().min(6),
  summary: z.string().min(4),
  tags: z.array(z.string()).min(2),
  coverTitle: z.string().min(2),
  coverSubtitle: z.string().min(2),
  coverBadge: z.string().optional(),
  outroTitle: z.string().optional(),
  outroCta: z.string().optional(),
  compareData: z
    .object({
      beforeValue: z.string(),
      beforeLabel: z.string(),
      afterValue: z.string(),
      afterLabel: z.string(),
      trend: z.enum(['up', 'down']),
    })
    .optional(),
  editorialKit: EditorialKitSchema,
  scenes: z.array(SceneSchema).min(10).max(24),
});

/**
 * 反套话黑名单：任何脚本命中这些空洞口号/万金油套话都会被质量门禁扣分并触发修正
 */
const CLICHE_PHRASES = [
  '曾几何时',
  '历史一再证明',
  '星辰大海',
  '震撼全球',
  '硬核答卷',
  '实干兴邦',
  '不可阻挡',
  '史诗级逆袭',
  '十四亿人',
  '点赞转发',
  '致敬每一位',
  '让世界看见',
  '共赴星辰',
  '百年变局',
  '不靠空谈口号',
  '正能量',
  '久久为功',
  '厚积薄发',
  '势不可挡',
  '刮目相看',
  '热泪盈眶',
  '骄傲自豪',
  '东方答卷',
  '时代传奇',
  '高光时刻',
  '书写新篇章',
  '踏实走好',
];

export async function checkOllamaHealth(): Promise<{ online: boolean; models: string[] }> {
  const { ollamaBaseUrl } = store.getSettings();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${ollamaBaseUrl.replace(/\/$/, '')}/api/tags`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { online: false, models: [] };
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    return {
      online: true,
      models: (data.models ?? []).map((m) => m.name),
    };
  } catch {
    return { online: false, models: [] };
  }
}

/**
 * 剧本质量门禁（主题紧扣度 + 反套话检测 + 循序渐进结构 + 完整性校验）
 */
export function auditStoryboardQuality(
  scenes: SceneItem[],
  dossier: TopicDossier,
  engine: StoryboardQualityReport['engine']
): StoryboardQualityReport {
  const warnings: string[] = [];

  // 1. 提取当前主题的“强锚点词”用于衡量每一镜与主题的真实关联度
  const rawTokens = [
    ...dossier.entities,
    ...dossier.orgs,
    ...dossier.places,
    ...dossier.metrics.map((m) => m.value),
    ...(dossier.cleanTopic.match(/[\u4e00-\u9fa5]{2,4}|[A-Za-z0-9._/-]{3,}/g) ?? []),
  ];
  const stopWords = new Set([
    '如何', '为何', '为什么', '背后', '最新', '正式', '宣布', '发布', '消息', '今天',
    '今日', '成为', '已经', '正在', '一个', '这个', '我们', '他们', '中国', '全球', '世界',
  ]);
  const anchorTerms = [
    ...new Set(
      rawTokens
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !stopWords.has(t))
    ),
  ].slice(0, 18);

  let anchoredSceneCount = 0;
  let clicheCount = 0;
  let truncatedCount = 0;
  const normalizedSet = new Set<string>();
  let duplicateCount = 0;

  for (let i = 0; i < scenes.length; i++) {
    const text = scenes[i].narration.trim();
    const lower = text.toLowerCase();

    if (anchorTerms.some((term) => lower.includes(term.toLowerCase()))) {
      anchoredSceneCount++;
    }

    for (const phrase of CLICHE_PHRASES) {
      if (text.includes(phrase)) {
        clicheCount++;
        warnings.push(`镜头${i + 1}命中套话「${phrase}」`);
      }
    }

    // 检测英文/数字截断或无标点戛然而止
    if (/[A-Za-z0-9]\s*[！!]$/.test(text) && !/(?:MW|GW|km|nm|s|%|倍|亿|万|年|号|DT|Flash)$/i.test(text.replace(/[！!]+$/, ''))) {
      truncatedCount++;
      warnings.push(`镜头${i + 1}疑似存在截断词`);
    }

    const norm = text.replace(/[\s，,。！？!?：:]/g, '');
    if (normalizedSet.has(norm)) {
      duplicateCount++;
    }
    normalizedSet.add(norm);
  }

  // 检查是否出现了与本主题无关的典型串题词
  const fullNarration = scenes.map((s) => s.narration).join(' ');
  const topicText = `${dossier.cleanTopic} ${dossier.cleanSummary}`;
  const offTopicGuards: Array<{ word: string; check: RegExp }> = [
    { word: '人形机器人', check: /机器人|具身/ },
    { word: '西部光伏', check: /光伏|绿电|新能源|风电|电价/ },
    { word: '加州高铁', check: /加州|高铁|铁路|基建/ },
    { word: '月背采样', check: /月球|月背|嫦娥|航天|空间站/ },
    { word: '安西', check: /安西|西域|唐朝|唐代/ },
  ];
  let offTopicPenalty = 0;
  for (const g of offTopicGuards) {
    if (fullNarration.includes(g.word) && !g.check.test(topicText)) {
      offTopicPenalty += 15;
      warnings.push(`疑似串入无关题材词「${g.word}」`);
    }
  }

  // 检查是否存在立场颠倒或前后矛盾（如批评日本掩盖历史/再军事化时错用“直面历史真相”夸赞句）
  const contradictionGuards: Array<{ pattern: RegExp; reason: string }> = [
    {
      pattern: /像(?:日本|731|日方).{0,10}直面历史|日本.{0,6}直面历史真相|731.{0,10}直面历史/,
      reason: '严重立场颠倒：出现美化日本或731直面历史真相的矛盾表述',
    },
    {
      pattern: /烂尾.{0,30}转进了现实|造假.{0,30}转进了现实/,
      reason: '前后矛盾：负面失效事件中出现正面落地夸赞',
    },
  ];
  let contradictionPenalty = 0;
  for (const cg of contradictionGuards) {
    if (cg.pattern.test(fullNarration)) {
      contradictionPenalty += 40;
      warnings.push(cg.reason);
    }
  }

  const coverageRatio = scenes.length > 0 ? anchoredSceneCount / scenes.length : 0;
  // 按叙事章节聚合计算主题锚点覆盖率（避免 16~24 镜快切剧本中的 4 秒承上启下衔接镜误伤相关度评分）
  const chapterAnchorMap = new Map<string, boolean>();
  for (const sc of scenes) {
    const baseChapter = sc.chapterTitle
      .replace(/^\d+\s*[·.]\s*/, '')
      .replace(/\s*·\s*深化$/, '')
      .trim() || sc.id;
    const lower = sc.narration.toLowerCase();
    const hit = anchorTerms.some((term) => lower.includes(term.toLowerCase()));
    chapterAnchorMap.set(baseChapter, Boolean(chapterAnchorMap.get(baseChapter)) || hit);
  }
  const anchoredChapters = Array.from(chapterAnchorMap.values()).filter(Boolean).length;
  const chapterCoverage =
    chapterAnchorMap.size > 0 ? anchoredChapters / chapterAnchorMap.size : coverageRatio;
  const effectiveCoverageScore = Math.max(coverageRatio * 105, chapterCoverage * 90);
  const topicRelevanceScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        effectiveCoverageScore +
          (dossier.primaryMetric && fullNarration.includes(dossier.primaryMetric.value) ? 8 : 4) -
          offTopicPenalty -
          contradictionPenalty
      )
    )
  );

  // 检查循序渐进结构：镜头数与时长匹配（每镜 4~9 秒，不拖沓）、无新闻电头孤句、结尾有互动问题、无重复句
  const lastText = scenes[scenes.length - 1]?.narration ?? '';
  const hasQuestionOutro = /[？?]/.test(lastText) || /评论区|聊聊|看法|觉得/.test(lastText);
  const distinctChapters = new Set(scenes.map((s) => s.chapterTitle.trim()).filter(Boolean)).size;
  let datelineFragmentCount = 0;
  let overlyLongShotCount = 0;
  for (let i = 0; i < scenes.length; i++) {
    const t = scenes[i].narration.trim();
    if (/先看最核心的事实[：:]\s*\d{1,2}月\d{1,2}日(?:\d{1,2}[时点]\d{0,2}分?)?$/.test(t)) {
      datelineFragmentCount++;
      warnings.push(`镜头${i + 1}出现无意义时间戳残句`);
    }
    if (scenes[i].durationInSeconds > 12) {
      overlyLongShotCount++;
    }
  }
  let progressionScore = 70;
  if (scenes.length >= 12 && scenes.length <= 28) progressionScore += 10;
  if (distinctChapters >= 6) progressionScore += 8;
  if (hasQuestionOutro) progressionScore += 7;
  if (duplicateCount === 0) progressionScore += 5;
  progressionScore -=
    clicheCount * 8 +
    truncatedCount * 10 +
    duplicateCount * 15 +
    datelineFragmentCount * 20 +
    overlyLongShotCount * 4;
  progressionScore = Math.max(0, Math.min(100, progressionScore));

  return {
    topicRelevanceScore,
    clicheCount,
    progressionScore,
    engine,
    usedSourceArticle: dossier.sourceArticleUsed,
    warnings: warnings.slice(0, 6),
  };
}

/**
 * 构建百万粉运营+短视频产品专家级 8 镜递进式导演 Prompt
 */
function buildProgressiveDirectorPrompt(
  dossier: TopicDossier,
  batchNumber: number,
  revisionFeedback?: string
): string {
  const personaMap: Record<PillarId, string> = {
    'west-insight':
      '你是拥有 500 万粉丝的国际经济与产业深度拆解博主，擅长用冷静克制的事实链、具体数据与因果逻辑讲透欧美日韩产业、基建与金融结构问题，绝不喊空洞口号。',
    'huaxia-history':
      '你是高完播历史科普纪录片编剧，擅长围绕具体历史事件、人物或考古实证层层剥笋：先抛细节悬念，再还原脉络、拆解制度或工艺原理，最后给出令人回味的历史洞察，绝不堆砌空泛赞美词。',
    'china-tech':
      '你是头部硬核科技与产业深度短视频主编（类似差评君/影视飓风/何同学的叙事信息密度），擅长把复杂的技术参数、工程架构和产业突破拆成普通人一听就懂、层层递进的 45 秒高密度干货，绝不写宏大空洞套话。',
  };

  const batchAngle =
    batchNumber <= 1
      ? '切入视角：从最抓眼球的核心数据/反差细节直接破题，沿「现象→事实→痛点→原理→对比→影响→判断→互动」逐镜递进。'
      : batchNumber === 2
      ? '切入视角（第2版差异化视角）：从具体用户/一线从业者或关键痛点切入，保留全部真实事实，但换一套叙事顺序与金句。'
      : `切入视角（第${batchNumber}版视角）：从行业演进或对比参照切入，全程保持高信息密度，严禁复用套话。`;

  const factBlock =
    dossier.factSentences.length > 0
      ? dossier.factSentences.map((s, i) => `  ${i + 1}. ${s}`).join('\n')
      : `  1. ${dossier.cleanSummary || dossier.cleanTopic}`;

  const metricsBlock =
    dossier.metrics.length > 0
      ? dossier.metrics.map((m) => `${m.value}（${m.label}）`).join('、')
      : '暂无显式数字，请紧扣主题中的核心结构与事实对比，严禁杜撰虚假数字';

  const entityBlock =
    dossier.entities.length > 0 ? dossier.entities.join('、') : dossier.subject;

  return `${personaMap[dossier.pillar]}

【本次选题档案（必须 100% 紧扣以下事实，严禁跑题或胡编无关案例）】
- 选题标题：${dossier.cleanTopic}
- 核心主角：${dossier.subject}
- 核心实体与型号：${entityBlock}
- 真实数据指标：${metricsBlock}
- 关键背景与正文事实：
${factBlock}
- ${batchAngle}

【深度纪录片「16~18 镜精编快节奏」强制结构（scenes 必须输出 16~18 条，总时长 95~140 秒，单镜严格 4.5~7.5 秒切镜，彻底杜绝 15 秒不换画面！】
按以下 10 大叙事章节展开，并将内容密集的章节自然拆分为 2 个承上启下的短镜（共 16~18 镜）：
- 开篇破题（1~2镜）：5 秒内讲清“到底发生了什么重磅事件 + 核心数字/反差”。
- 事件全景与悬念（2镜）：镜头A把时间地点人物与核心事件讲完整；镜头B抛出悬念反问自然引出下文。
- 痛点反转（2镜）：承接上文悬念，讲透此前真实卡点或矛盾（必须紧扣本主题，严禁硬套无关行业痛点）。
- 破局思路与落地细节（3~4镜）：逐镜拆解核心方案、关键架构/具体部署细节，每镜只聚焦 1 个画面意象。
- 数据实锤与新旧对照（3镜）：先亮硬核指标/档案铁证，再用前后对比揭示被颠覆的旧规则。
- 连锁反应与一句点透（2~3镜）：讲清上下游/地缘连锁影响，并在倒数第 2 镜用一句话彻底复盘全片唯一中心思想。
- 回扣互动（1镜）：回扣开头核心主角与指标，抛出一个犀利的评论区讨论问题。

【铁律红线（违反即废稿）】
0. 唯一中心思想与立场锁定（最高铁律）：全片只能有【一个主题、一个明确的中心思想和一致立场】，所有镜头必须 100% 围绕同一个论点层层推进，严禁前后矛盾或主客体颠倒（例如揭露日本掩盖侵略历史或推进再军事化时，全片立场必须始终清醒批判，绝不可出现任何“日本直面历史真相”之类自相矛盾的错位表述）！
1. 严禁套话与空泛口号：绝对禁止出现「${CLICHE_PHRASES.slice(0, 14).join('、')}」等万金油套话！
2. 严禁拼凑无关题材与新闻编注：绝对禁止出现“IT之家注”“编者按”或孤立发稿时间戳；严禁串题！
3. 严禁截断英文型号或数字单位（如 54.9%、Token/s、950DT、DeepSeek-V4.1-Flash 必须完整准确，数字与小数/百分号/中文单位间不加空格）。
4. 单镜节奏铁律：每镜 narration 严格控制在 22~44 个中文字（约 4.5~7.5 秒换一次镜头！），口播断句符合中文自然气口，每个逗号分句 7~16 字，严禁 20 字以上无标点长句，且每一镜开头必须与上一镜形成清晰逻辑承接！
5. 精挑细选的摄影级分镜提示词铁律：每镜的 imagePrompt 必须用英文写出摄影指导级画面描述（含：景别 Shot Scale + 与本镜口播 1对1 绑定的具体画面主体与动作 + 光影与色彩影调 + 镜头焦段与运镜 + 8K documentary realism），每镜的 videoKeywords 必须精准匹配该镜具体视觉意象（3~4 个英文高命中词），严禁敷衍复制标题！
6. editorialKit 里的图表/节点/对比行/参数指标必须 100% 源自本选题真实事实，严禁使用通用模板词！
7. 只输出合法 JSON，不要输出 Markdown 围栏或解释文字。
${revisionFeedback ? `\n【上一版质检未通过，请务必修正以下问题后重新输出】\n${revisionFeedback}\n` : ''}
JSON 输出格式：
{
  "title": "精准吸引人的中文主标题（紧扣主题）",
  "englishTitle": "UPPERCASE ENGLISH SUBTITLE",
  "hookText": "镜头1开场口播",
  "summary": "60字内高信息密度视频简介",
  "tags": ["核心实体标签1", "细分领域标签2", "主题标签3", "赛道标签4"],
  "coverTitle": "海报主标题（6~14字，不截断英文型号）",
  "coverSubtitle": "海报副标题（点出核心数据或反差）",
  "coverBadge": "4字专题角标",
  "outroTitle": "10~16字本主题专属收束金句（无套话）",
  "outroCta": "12~22字与本主题强相关的评论区互动提问",
  "compareData": {
    "beforeValue": "旧瓶颈/旧数据",
    "beforeLabel": "此前痛点简述",
    "afterValue": "本次核心数据/突破",
    "afterLabel": "本次方案结果",
    "trend": "up"
  },
  "editorialKit": {
    "sourceNote": "信息参考来源简注",
    "mapRoute": {
      "regionLabel": "本主题空间/架构推演标题",
      "nodes": [
        { "name": "节点1", "x": 18, "y": 28, "tag": "说明" },
        { "name": "节点2", "x": 45, "y": 46, "tag": "说明" },
        { "name": "节点3", "x": 68, "y": 60, "tag": "说明" },
        { "name": "节点4", "x": 82, "y": 78, "tag": "说明" }
      ]
    },
    "bars": [
      { "label": "阶段/对象1", "value": 30, "display": "展示值1" },
      { "label": "阶段/对象2", "value": 60, "display": "展示值2" },
      { "label": "阶段/对象3", "value": 85, "display": "展示值3" },
      { "label": "本次亮点", "value": 100, "display": "核心值", "highlight": true }
    ],
    "milestones": [
      { "year": "阶段1", "title": "起势", "detail": "贴合主题事实" },
      { "year": "阶段2", "title": "痛点", "detail": "贴合主题事实" },
      { "year": "阶段3", "title": "突破", "detail": "贴合主题事实" },
      { "year": "阶段4", "title": "影响", "detail": "贴合主题事实" }
    ],
    "versus": {
      "leftTitle": "传统模式/此前状态",
      "rightTitle": "本次方案/最新实证",
      "rows": [
        { "metric": "对比维度1", "left": "旧状态", "right": "新状态" },
        { "metric": "对比维度2", "left": "旧状态", "right": "新状态" },
        { "metric": "对比维度3", "left": "旧状态", "right": "新状态" }
      ]
    },
    "specs": [
      { "label": "核心指标1", "value": "具体值", "percent": 95 },
      { "label": "核心指标2", "value": "具体值", "percent": 90 },
      { "label": "核心指标3", "value": "具体值", "percent": 88 }
    ]
  },
  "scenes": [
    {
      "chapterTitle": "01 · 核心破题",
      "narration": "20~38字紧扣主题的精炼口播",
      "subtitleText": "与narration一致的字幕",
      "impactHeadline": "4~8字本镜核心大字",
      "dataHighlight": { "value": "真实指标", "label": "指标说明" },
      "videoKeywords": ["server", "technology"],
      "cameraMotion": "dolly-in"
    }
  ]
}`;
}

interface SubDomainBlueprint {
  englishTitle: string;
  badge: string;
  tags: string[];
  /** 痛点/背景句（镜头3） */
  painPoint: (d: TopicDossier, vIdx: number) => string;
  /** 核心原理/机制拆解（镜头4，若无足够原文句时补充） */
  mechanism: (d: TopicDossier, vIdx: number) => string;
  /** 数据与对比深化（镜头5） */
  evidenceContrast: (d: TopicDossier, vIdx: number) => string;
  /** 连锁影响（镜头6） */
  downstreamImpact: (d: TopicDossier, vIdx: number) => string;
  /** 深层洞察（镜头7） */
  coreInsight: (d: TopicDossier, vIdx: number) => string;
  /** 互动结尾问题（镜头8） */
  closingQuestion: (d: TopicDossier, vIdx: number) => { narration: string; outroTitle: string; outroCta: string };
  /** 专属对比数据 */
  compare: (d: TopicDossier) => CompareDataSpec;
  /** 专属可视化拓扑与对照维度 */
  editorialBuilder: (d: TopicDossier, scenes: SceneItem[]) => EditorialTopicKit;
}

interface EditorialTopicKit {
  mapRoute: NonNullable<EditorialSceneSpec['mapRoute']>;
  bars: NonNullable<EditorialSceneSpec['bars']>;
  milestones: NonNullable<EditorialSceneSpec['milestones']>;
  versus: NonNullable<EditorialSceneSpec['versus']>;
  specs: NonNullable<EditorialSceneSpec['specs']>;
  sourceNote: string;
}

/**
 * 将抓取/摘要中的原始事实句改写为自然流畅、高信息密度的口播短句
 * - 自动剥离「xx今日宣布，」「xx介绍，」「xx称，」等新闻发话套壳
 * - 绝不在第一个短逗号处截成残句；若有效信息不足 14 字则返回空串交给上游兜底
 */
function polishFactForNarration(raw: string, prefix: string, maxLen = 84): string {
  let s = stripLeadingTimestamp(stripMediaEditorialNotes(raw))
    .replace(/[（(][^）)]{1,40}[）)]/g, '')
    .replace(/\s+/g, ' ')
    .replace(
      /^(?:[\u4e00-\u9fa5A-Za-z0-9]{2,10}(?:官方|方面|团队)?(?:今日|日前|近日|最新)?(?:宣布|介绍|称|表示|透露|指出|强调|公布|发布称|统计显示)|数据显示|据悉|据介绍|报道称)[，,：:]\s*/i,
      ''
    )
    .replace(/^从\s*(?:19|20)\d{2}\s*年(?:立项|启动|开始)?至今[，,]\s*/, '')
    .replace(/^[\u4e00-\u9fa5]{2,12}这段.{0,12}(?:小众|故事|往事)[，,]\s*/, '')
    .replace(/^[，,。；;：:\s]+/, '')
    .replace(/[，,；;：:\s]+$/, '')
    .trim();

  // 再次剥离残余时间戳开头，防止 "12月18日15时10分" 单独冒头
  s = stripLeadingTimestamp(s);
  if (s.length < 14) return '';

  // 偏长时按逗号组句，避免落在「在...中」「...时」等半截状语或纯时间短语上
  if (prefix.length + s.length > maxLen) {
    const clauses = s
      .split(/[，,；;]/)
      .map((c) => c.trim())
      .filter((c) => c.length >= 4);

    let picked = '';
    for (let i = 0; i < clauses.length; i++) {
      const c = clauses[i];
      const next = picked ? `${picked}，${c}` : c;
      const endsDangling = /(?:中|里|时|分|日|月|年|后|前|的|而|并|与|及|时期)$/.test(picked);
      if (prefix.length + next.length <= maxLen || (endsDangling && prefix.length + next.length <= maxLen + 18)) {
        picked = next;
      } else if (!picked) {
        picked = c.length <= maxLen - prefix.length + 14 ? c : makeSafeShortTitle(c, maxLen - prefix.length);
        break;
      } else {
        break;
      }
    }
    s = picked;
  }

  // 最终残句守卫：自动剥离末尾被截断的悬空尾巴（如 "，支撑"），若仍为残句则直接丢弃
  s = trimDanglingTruncatedClause(s);
  if (s.length < 14 || /^\d{1,2}月\d{1,2}日(?:\d{1,2}[时点]\d{0,2}分?)?$/.test(s)) {
    return '';
  }

  const endChar = /[。！？!?]$/.test(s) ? '' : '。';
  return `${prefix}${s}${endChar}`;
}

function makeShortLabel(text: string, maxLen = 10): string {
  return makeSafeShortTitle(text, maxLen);
}

/**
 * 从 8 镜脚本和事实档案动态构造 100% 同步的 Timeline（不再硬编码 2020/2023/2025/2026）
 */
function buildProgressMilestonesFromDossier(
  d: TopicDossier,
  scenes: SceneItem[],
  stepTitles: [string, string, string, string]
): NonNullable<EditorialSceneSpec['milestones']> {
  const cleanLead = (txt: string) =>
    txt.replace(/^(?:为什么这么说[？?]|原因其实很现实[：:]|为了彻底啃下这块硬骨头[，,]|顺着这个思路继续往下拆[，,]|而这种变化一旦形成规模[，,]|而这个口子一旦撕开[，,])/, '').trim();
  const s1 = makeSafeShortTitle(cleanLead(scenes[0]?.narration ?? d.cleanTopic), 22);
  const s3 = makeSafeShortTitle(cleanLead(scenes[2]?.narration ?? d.cleanSummary), 22);
  const s4 = makeSafeShortTitle(cleanLead(scenes[3]?.narration ?? d.eventAction), 22);
  const sEnd = makeSafeShortTitle(
    cleanLead(scenes[Math.min(7, Math.max(0, scenes.length - 2))]?.narration ?? d.cleanTopic),
    22
  );
  return [
    { year: 'STEP 01', title: stepTitles[0], detail: s1 },
    { year: 'STEP 02', title: stepTitles[1], detail: s3 },
    { year: 'STEP 03', title: stepTitles[2], detail: s4 },
    { year: 'STEP 04', title: stepTitles[3], detail: sEnd },
  ];
}

/**
 * 根据主题实体和指标动态构建 3 条核心参数蓝图
 */
function buildDynamicSpecs(
  d: TopicDossier,
  fallbackRows: Array<{ label: string; value: string; percent: number }>
): NonNullable<EditorialSceneSpec['specs']> {
  const specs: Array<{ label: string; value: string; percent: number }> = [];
  for (let i = 0; i < Math.min(2, d.metrics.length); i++) {
    const m = d.metrics[i];
    specs.push({
      label: m.label.length >= 3 ? m.label : `${makeShortLabel(d.subject, 8)}核心指标`,
      value: m.value,
      percent: i === 0 ? 96 : 90,
    });
  }
  if (specs.length < 3 && d.entities[0]) {
    specs.push({
      label: '核心技术/事件主角',
      value: makeShortLabel(d.entities[0], 14),
      percent: 92,
    });
  }
  for (const fb of fallbackRows) {
    if (specs.length >= 3) break;
    specs.push(fb);
  }
  return specs.slice(0, 3);
}

/**
 * 20 个精细子领域的专业递进推理包（全部参数化紧扣 TopicDossier，零套话、零串题）
 */
const SUBDOMAIN_BLUEPRINTS: Record<FineSubDomain, SubDomainBlueprint> = {
  'ai-inference-model': {
    englishTitle: 'AI INFERENCE ARCHITECTURE · DEEP DIVE',
    badge: '算力实测',
    tags: ['大模型推理', '国产算力', 'AI工程优化', '科技拆解'],
    painPoint: (d, v) =>
      v % 2 === 0
        ? `为什么大家都在盯紧单请求速度？因为进入多步思考和实时写代码时代，模型吐字一慢，用户就得干等十几秒。`
        : `过去跑大模型最头疼的不是能不能答出来，而是单用户推理延迟太高，复杂 Agent 连续调用几轮就会卡顿。`,
    mechanism: (d, v) => {
      const m = d.primaryMetric?.value ?? '超高吞吐';
      return v % 2 === 0
        ? `${d.subject}这次把软硬件协同抠到了极致，从算子融合、显存带宽调度到多卡并行通信全链路压低延迟。`
        : `要跑出${m}，单靠堆硬件远远不够，必须针对模型架构重写底层推理引擎和 KV Cache 显存复用。`;
    },
    evidenceContrast: (d, v) => {
      const m1 = d.metrics[0];
      const m2 = d.metrics[1];
      if (m1 && m2) {
        return `把参数摆到台面上看：${m2.value}${m2.label}直接托起${m1.value}的${m1.label}，相当于一秒钟刷出上千字。`;
      }
      if (m1) {
        return `按人类每分钟阅读几百字换算，${d.subject}跑出的${m1.value}意味着长段推理几乎瞬间吐完，彻底消除等待感。`;
      }
      return `对比传统云端排队推理，${d.subject}把响应延迟压缩到一个新量级，单用户交互体验发生了质变。`;
    },
    downstreamImpact: (d, v) =>
      v % 2 === 0
        ? `推理速度跨过这个门槛后，实时语音对话、复杂代码补全和多智能体协作，都能在国产算力上流畅落地。`
        : `更关键的是，这意味着国产硬件不仅能把大模型跑起来，还能在最吃延迟的高并发和实时场景里打硬仗。`,
    coreInsight: (d) =>
      `说到底，大模型下半场拼的不再是参数谁更大，而是像${d.subject}这样，谁能把单位算力的推理速度和成本做到极致。`,
    closingQuestion: (d) => {
      const m = d.primaryMetric?.value ? `跑出${d.primaryMetric.value}` : '把推理速度提上来';
      return {
        narration: `当${d.subject}把大模型推理${m}，你最期待先用在写代码、做视频还是私人助理上？评论区聊聊。`,
        outroTitle: `${makeShortLabel(d.subject, 12)} · 推理提速临界点`,
        outroCta: `推理速度突破后，你最想拿它跑什么实时应用？`,
      };
    },
    compare: (d) => ({
      beforeValue: '几十 Token/s',
      beforeLabel: '常规单请求推理延迟瓶颈',
      afterValue: d.primaryMetric?.value ?? '极速直出',
      afterLabel: `${makeShortLabel(d.subject, 10)}实测表现`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => {
      const m1 = d.primaryMetric?.value ?? '1000+ Token/s';
      const cardMetric = d.metrics.find((m) => /张|卡|台/.test(m.value))?.value ?? '多卡并行集群';
      const modelEntity = d.entities.find((e) => /DeepSeek|Qwen|Flash|V\d|大模型/i.test(e)) ?? '高速推理模型';
      const chipEntity = d.entities.find((e) => /昇腾|950|910|芯片|GPU|NPU/i.test(e)) ?? makeShortLabel(d.subject, 10);
      return {
        sourceNote: d.sourceLabel,
        mapRoute: {
          regionLabel: `${makeShortLabel(d.subject, 14)} · 端到端极速推理链路`,
          nodes: [
            { name: '单用户高并发请求', x: 18, y: 26, tag: '实时低延迟触发' },
            { name: chipEntity, x: 44, y: 44, tag: cardMetric },
            { name: modelEntity, x: 68, y: 60, tag: '算子与显存优化' },
            { name: m1, x: 82, y: 78, tag: '瞬时吐字输出' },
          ],
        },
        bars: [
          { label: '人眼阅读', value: 15, display: '~15字/秒' },
          { label: '常规云端', value: 80, display: '~80 tok/s' },
          { label: '优化推理', value: 350, display: '~350 tok/s' },
          { label: '本次实测', value: 1000, display: m1, highlight: true },
        ],
        milestones: buildProgressMilestonesFromDossier(d, scenes, [
          '核心突破亮相',
          '推理延迟痛点',
          '软硬协同优化',
          '实时场景落地',
        ]),
        versus: {
          leftTitle: '常规大模型推理瓶颈',
          rightTitle: `${makeShortLabel(d.subject, 10)}本次方案`,
          rows: [
            { metric: '单请求吐字速度', left: '等待明显、易卡顿', right: `${m1} 瞬时响应` },
            { metric: '软硬件协同', left: '通用框架显存冗余', right: `${chipEntity} 深度适配` },
            { metric: '复杂 Agent 体验', left: '多轮调用耗时翻倍', right: '低延迟流畅连续执行' },
          ],
        },
        specs: buildDynamicSpecs(d, [
          { label: '核心硬件算力底座', value: `${chipEntity} (${cardMetric})`, percent: 94 },
          { label: '部署目标模型架构', value: modelEntity, percent: 92 },
          { label: '单用户实时响应体验', value: '毫秒级首字直出', percent: 96 },
        ]),
      };
    },
  },

  'chip-semiconductor': {
    englishTitle: 'SEMICONDUCTOR & COMPUTE · TECHNICAL BREAKDOWN',
    badge: '芯片深剖',
    tags: ['国产芯片', '半导体架构', '算力底座', '硬核拆解'],
    painPoint: () =>
      '长期以来，高端算力芯片不仅卡在制程工艺上，更难的是配套编译器、互联带宽和软件生态难以形成闭环。',
    mechanism: (d) =>
      `${d.subject}这次的思路很务实：不盲目照搬旧架构，而是围绕实际计算负载重构片间互联、缓存命中与底层算子库。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `实测数据最能说明问题：${d.subject}直接交出${m.value}的${m.label}，证明架构创新完全能弥补工艺代差。`
        : `从单卡效率到整机集群吞吐，${d.subject}把过去纸面上的替代方案真正拉进了可商用区间。`;
    },
    downstreamImpact: (d) =>
      `当底层芯片和上层模型打通双向优化，下游云厂商和企业采购国产算力时，迁移成本和运维风险都会明显下降。`,
    coreInsight: (d) =>
      `芯片自主化从来不是买几台设备就结束了，而是像${d.subject}这样，在真实业务跑通里一点点磨出完整生态。`,
    closingQuestion: (d) => ({
      narration: `围绕${d.subject}这次的算力突破，你觉得国产芯片接下来最该补齐的是制程还是软件生态？评论区说说。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 生态破局关键`,
      outroCta: '国产算力下一步更该死磕制程，还是软件生态？',
    }),
    compare: (d) => ({
      beforeValue: '生态割裂',
      beforeLabel: '算力适配难迁移贵',
      afterValue: d.primaryMetric?.value ?? '全栈打通',
      afterLabel: `${makeShortLabel(d.subject, 10)}实测落地`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 软硬全栈链路`,
        nodes: [
          { name: '底层计算核心', x: 20, y: 28, tag: makeShortLabel(d.subject, 10) },
          { name: '高速片间互联', x: 45, y: 45, tag: '突破带宽瓶颈' },
          { name: '编译器与算子库', x: 68, y: 60, tag: '降低迁移门槛' },
          { name: '规模商用集群', x: 82, y: 78, tag: d.primaryMetric?.value ?? '高吞吐输出' },
        ],
      },
      bars: [
        { label: '单点兼容', value: 30, display: '能跑通' },
        { label: '框架适配', value: 58, display: '降门槛' },
        { label: '集群互联', value: 82, display: '提吞吐' },
        { label: '本次突破', value: 100, display: d.primaryMetric?.value ?? '商用级', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '关键进展发布',
        '生态与带宽痛点',
        '软硬底层拆解',
        '产业替代加速',
      ]),
      versus: {
        leftTitle: '过去国产算力痛点',
        rightTitle: `${makeShortLabel(d.subject, 10)}新突破`,
        rows: [
          { metric: '软件适配成本', left: '重写代码周期长', right: '主流模型开箱即用' },
          { metric: '集群有效算力', left: '通信损耗拉低效率', right: '系统级调优释放吞吐' },
          { metric: '商业落地场景', left: '局限于测试验证', right: '直面高强度生产推理' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '系统级软硬协同效率', value: '显著跃升', percent: 94 },
        { label: '主流模型生态兼容度', value: '深度打通', percent: 91 },
        { label: '生产环境可部署成熟度', value: '商用就绪', percent: 89 },
      ]),
    }),
  },

  'green-grid-power': {
    englishTitle: 'NEW POWER SYSTEM · DEEP BREAKDOWN',
    badge: '能源拆解',
    tags: ['新型电力系统', '清洁能源', '电网升级', '能源观察'],
    painPoint: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/绿电直连|新增负荷|并网型/.test(full)) {
        return '过去风光发电面临一个老难题：发出来的电得先并入远距离主网外送，过网费高、线损大，还常遇通道拥堵。';
      }
      if (/核电|机组|水电|抽水蓄能|电站/.test(full)) {
        return `过去大型清洁电源建设最难啃的骨头，在于既要保证超大规模稳定出力，又要兼顾严苛的安全标准与跨区域电网调峰。`;
      }
      if (/储能|电池|调峰|虚拟电厂/.test(full)) {
        return '过去新能源装机越建越多，却一直被“发得多、存不下、并网难”卡住脖子，用电高峰和发电高峰总是错位。';
      }
      return `在新型电力系统升级之前，围绕${d.subject}这类大型能源工程一直卡在核心瓶颈上。如何同时兼顾稳定并网、降低输电损耗与控制成本，始终是行业最大难题。`;
    },
    mechanism: (d) => {
      const cap = d.primaryMetric?.value ?? '大规模';
      const place = d.places[0] ?? '当地';
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/绿电直连|新增负荷|并网型/.test(full)) {
        return `所谓并网型绿电直连，就是让${place}这${cap}风光电源走专线直供新增工业负荷，同时保留主网柔性调峰兜底。`;
      }
      if (/核电|机组|水电|抽水蓄能/.test(full)) {
        return `${d.subject}这次突破的核心，在于从核心装备自主制造到并网调度全链条打通，让${cap}级清洁电力稳稳送进大电网。`;
      }
      return `${d.subject}通过源网荷储深度协同，把${place}的清洁电力高效接入系统，并靠智能电网调度抹平出力波动。`;
    },
    evidenceContrast: (d) => {
      const cap = d.primaryMetric?.value ?? '高量级';
      const place = d.places.slice(0, 2).join('') || d.subject;
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/绿电直连|新增负荷|并网型/.test(full)) {
        return `落到账本上很直观：${place}配置${cap}绿电后，不仅省下了长距输电损耗，还给高载能产业拿到了可溯源的物理绿电凭证。`;
      }
      return `落到实际效益上非常直观：${d.subject}交出的${cap}硬核规模，不仅大幅提升了清洁电力供给能力，更直接增强了电网顶峰保供的底气。`;
    },
    downstreamImpact: (d) => {
      const place = d.places[0] ?? '区域';
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/绿电直连|新增负荷|并网型/.test(full)) {
        return `这种模式一旦跑通，${place}就能用更低、更稳的绿电成本，把高耗能制造、绿氢和智算中心直接吸引到能源产地落地。`;
      }
      return `项目落地带来的连锁效应同样明显：更稳定、更低碳的电力底座，将直接支撑${place}的先进制造、算力中心和产业绿色转型。`;
    },
    coreInsight: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/绿电直连|新增负荷|并网型/.test(full)) {
        return `新能源下半场拼的早就不只是谁装机多，而是像${d.subject}这样，谁能先把“就地消纳+稳定并网”的商业闭环跑顺。`;
      }
      return `能源竞争的本质从来不只是比谁喊口号响，而是像${d.subject}这样，把每一度稳定低碳的电力实打实变成工业与算力的底牌。`;
    },
    closingQuestion: (d) => {
      const place = d.places[0] ?? '国内';
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/绿电直连|新增负荷|并网型/.test(full)) {
        return {
          narration: `你看好${place}这种“绿电直连工业和算力负荷”的新玩法吗？它会不会改写工业布局？评论区聊聊。`,
          outroTitle: `${makeShortLabel(d.shortTitle, 13)} · 就地消纳新范式`,
          outroCta: '绿电直连园区和算力中心，会如何改写工业版图？',
        };
      }
      return {
        narration: `看完${d.subject}这次的能源突破，你觉得未来十年中国最关键的能源王牌会是风光储能、核电还是特高压电网？评论区聊聊。`,
        outroTitle: `${makeShortLabel(d.shortTitle, 13)} · 能源底座跃升`,
        outroCta: '未来十年，你最看好哪条清洁能源技术路线？',
      };
    },
    compare: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/绿电直连|新增负荷|并网型/.test(full)) {
        return {
          beforeValue: '远距外送',
          beforeLabel: '过网费高且易弃风弃光',
          afterValue: d.primaryMetric?.value ?? '专线直连',
          afterLabel: '就近直供与主网柔性兜底',
          trend: 'up',
        };
      }
      if (/核电|机组|水电|抽水蓄能/.test(full)) {
        return {
          beforeValue: '传统化石煤电',
          beforeLabel: '高碳排放与燃料波动压力',
          afterValue: d.primaryMetric?.value ?? '稳定清洁基荷',
          afterLabel: '自主安全技术与持续零碳送电',
          trend: 'up',
        };
      }
      return {
        beforeValue: '传统粗放供电',
        beforeLabel: '调峰吃紧且损耗偏高',
        afterValue: d.primaryMetric?.value ?? '高效清洁并网',
        afterLabel: '源网荷储协同稳压保供',
        trend: 'up',
      };
    },
    editorialBuilder: (d, scenes) => {
      const place1 = d.places[0] || '能源基地';
      const place2 = d.places[1] || place1;
      const cap = d.primaryMetric?.value || '吉瓦级';
      const capNum = parseFloat(cap.replace(/[^0-9.]/g, '')) || 1000;
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      const isDirect = /绿电直连|新增负荷|并网型/.test(full);
      const isNuclearOrHydro = /核电|机组|水电|抽水蓄能/.test(full);

      if (!isDirect) {
        return {
          sourceNote: d.sourceLabel,
          mapRoute: {
            regionLabel: isNuclearOrHydro
              ? `${makeShortLabel(d.subject, 12)} · ${cap} 清洁电力并网链路`
              : `${makeShortLabel(d.subject, 12)} · ${cap} 能源转型链路`,
            nodes: isNuclearOrHydro
              ? [
                  { name: `${makeShortLabel(d.subject, 8)}核心机组`, x: 18, y: 26, tag: '自主核心装备' },
                  { name: '多重安全屏障', x: 44, y: 46, tag: '严苛安全标准' },
                  { name: '首次并网送电', x: 68, y: 62, tag: `出力 ${cap}` },
                  { name: '区域大电网主网', x: 82, y: 80, tag: '零碳基荷稳供' },
                ]
              : [
                  { name: '风光水清洁电源', x: 18, y: 26, tag: `规模 ${cap}` },
                  { name: '特高压与智能电网', x: 44, y: 46, tag: '跨区高效调配' },
                  { name: '储能与柔性调峰', x: 68, y: 62, tag: '平滑出力波动' },
                  { name: '绿色制造与算力', x: 82, y: 80, tag: '低碳能源底座' },
                ],
          },
          bars: [
            { label: '常规火电', value: 300, display: '高碳排放' },
            { label: '小型电站', value: 520, display: '波动出力' },
            { label: '常规机组', value: 780, display: '标准基荷' },
            { label: '本次新机组', value: Math.max(960, Math.min(1400, capNum)), display: cap, highlight: true },
          ],
          milestones: buildProgressMilestonesFromDossier(d, scenes, [
            '关键并网突破',
            '安全与调峰难点',
            '自主技术破局',
            '零碳底座落地',
          ]),
          versus: {
            leftTitle: '传统化石能源供电',
            rightTitle: `${makeShortLabel(d.subject, 10)}新机组`,
            rows: [
              { metric: '年度减碳效益', left: '高煤耗与高碳排', right: `${cap} 稳定零碳电力` },
              { metric: '核心技术掌控', left: '外部依赖度较高', right: '全链条自主知识产权' },
              { metric: '电网顶峰保供', left: '受气候燃料波动大', right: '全天候稳定基荷输出' },
            ],
          },
          specs: buildDynamicSpecs(d, [
            { label: '核心清洁电力规模', value: cap, percent: 96 },
            { label: '关键装备与安全体系', value: '全链条自主可控', percent: 95 },
            { label: '电网零碳保供价值', value: '全天候稳定基荷', percent: 94 },
          ]),
        };
      }

      return {
        sourceNote: d.sourceLabel,
        mapRoute: {
          regionLabel: `${place1}${place2 !== place1 ? `·${place2}` : ''} ${cap} 绿电直连拓扑`,
          nodes: [
            { name: `${place2}风光电源`, x: 18, y: 26, tag: `核准配置 ${cap}` },
            { name: '绿电物理专线', x: 44, y: 46, tag: '就近直供降线损' },
            { name: `${place1}新增负荷`, x: 68, y: 62, tag: '工业/算力直用' },
            { name: '大电网主网', x: 82, y: 80, tag: '柔性并网稳压兜底' },
          ],
        },
        bars: [
          { label: '常规风场', value: 200, display: '200MW' },
          { label: '区域光伏', value: 500, display: '500MW' },
          { label: '大型电站', value: 800, display: '800MW' },
          { label: '本项目', value: Math.max(950, capNum), display: cap, highlight: true },
        ],
        milestones: buildProgressMilestonesFromDossier(d, scenes, [
          '项目核准落地',
          '外送消纳瓶颈',
          '直连并网机制',
          '产业降本外溢',
        ]),
        versus: {
          leftTitle: '传统远距外送模式',
          rightTitle: `${place1}并网型绿电直连`,
          rows: [
            { metric: '输电损耗与费用', left: '跨区过网成本偏高', right: `${cap} 就近直供降本` },
            { metric: '供电稳定性', left: '纯离网波动风险高', right: '专线直供 + 主网兜底' },
            { metric: '碳足迹溯源', left: '绿证交易链路繁琐', right: '物理直连清晰可溯源' },
          ],
        },
        specs: buildDynamicSpecs(d, [
          { label: `${place2}绿电配置规模`, value: cap, percent: 96 },
          { label: '工业负荷物理直供比例', value: '高比例就地消纳', percent: 92 },
          { label: '主网协同调峰保障', value: '并网柔性兜底', percent: 95 },
        ]),
      };
    },
  },

  'robotics-embodied': {
    englishTitle: 'HUMANOID ROBOTICS & EMBODIED AI',
    badge: '具身智能',
    tags: ['人形机器人', '具身智能', '核心零部件', '科技观察'],
    painPoint: () =>
      '前几年机器人表演看着热闹，但一进真实工厂就卡壳：关节成本居高不下，复杂抓取动作泛化能力跟不上。',
    mechanism: (d) =>
      `${d.subject}的关键变化，是把国产减速器、灵巧手硬件和端到端视觉运动控制拧到了一起，让机器人能边看边调整动作。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `配合${m.value}的${m.label}，整机从实验室样机走向小批量产线的经济账正在快速打平。`
        : `随着核心关节模组和传感器全部国产化，整机 BOM 成本被压低一大截，量产交付周期明显缩短。`;
    },
    downstreamImpact: () =>
      '这意味着机器人正从舞台演示转向汽车装配、仓储分拣等标准工业工位，真正开始按小时创造生产力。',
    coreInsight: (d) =>
      `判断${d.subject}这类项目能不能跑出来，别只看翻跟头有多炫，核心看它在真实工位连续干八小时稳不稳。`,
    closingQuestion: (d) => ({
      narration: `你觉得像${d.subject}这样的人形机器人，最快会在工厂产线还是家庭服务里先普及？评论区聊聊。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 量产落地拐点`,
      outroCta: '人形机器人会先在工厂普及，还是先走进家庭？',
    }),
    compare: (d) => ({
      beforeValue: '实验室样机',
      beforeLabel: '成本高、只能跑固定脚本',
      afterValue: d.primaryMetric?.value ?? '产线量产',
      afterLabel: '端到端控制和供应链降本',
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 具身智能技术闭环`,
        nodes: [
          { name: '多模态视觉感知', x: 18, y: 28, tag: '实时理解环境' },
          { name: '端到端运控模型', x: 45, y: 45, tag: '泛化动作规划' },
          { name: '国产关节与灵巧手', x: 68, y: 60, tag: '核心硬件降本' },
          { name: '工业工位实战', x: 82, y: 78, tag: '连续稳定作业' },
        ],
      },
      bars: [
        { label: '脚本演示', value: 25, display: '固定动作' },
        { label: '硬件国产', value: 60, display: '成本骤降' },
        { label: '端到端AI', value: 84, display: '自主泛化' },
        { label: '产线实测', value: 100, display: d.primaryMetric?.value ?? '批量落地', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '关键动态发布',
        '成本与泛化痛点',
        '硬件与算法闭环',
        '真实工位落地',
      ]),
      versus: {
        leftTitle: '早期演示型机器人',
        rightTitle: `${makeShortLabel(d.subject, 10)}新一代方案`,
        rows: [
          { metric: '控制逻辑', left: '人工编死固定轨迹', right: '视觉端到端实时适应' },
          { metric: '整机供应链', left: '进口部件贵且交期长', right: '国产模组规模化降本' },
          { metric: '落地定位', left: '展厅表演为主', right: '切入产线与物流工位' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '核心关节与灵巧手国产率', value: '高度自主', percent: 93 },
        { label: '复杂任务泛化适应能力', value: '端到端驱动', percent: 88 },
        { label: '规模量产经济性趋势', value: '快速下降', percent: 91 },
      ]),
    }),
  },

  'ev-battery-auto': {
    englishTitle: 'EV & BATTERY TECH · INDUSTRY INSIGHT',
    badge: '智驾三电',
    tags: ['新能源汽车', '电池技术', '智能驾驶', '产业拆解'],
    painPoint: () =>
      '新能源车普及到今天，消费者最在意的依然是三件事：长途补能速度、冬季续航衰减，以及电池安全与成本。',
    mechanism: (d) =>
      `${d.subject}这次直击核心痛点，从电芯材料体系、高压快充架构到整车热管理做系统级重构，不再只做表面配置堆砌。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `看实打实的参数变化：${m.value}的${m.label}，直接拉开了与传统燃油车和上一代纯电平台的体验代差。`
        : `从三电效率到智驾算法迭代周期，${d.subject}背后拼的是完整本土供应链的协同提速。`;
    },
    downstreamImpact: () =>
      '技术指标一旦实现规模装车，不仅会倒逼同级车型加速洗牌，还会进一步巩固中国三电产业链的全球定价权。',
    coreInsight: (d) =>
      `汽车电动化的淘汰赛已经进入深水区，像${d.subject}这样把三电底子打厚的玩家，才真正握有穿越周期的筹码。`,
    closingQuestion: (d) => ({
      narration: `针对${d.subject}这次的新突破，换车时你更看重超快充补能，还是更长续航和高阶智驾？评论区聊聊。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 三电迭代加速`,
      outroCta: '买新能源车，你最看重补能、续航还是智驾？',
    }),
    compare: (d) => ({
      beforeValue: '补能与衰减',
      beforeLabel: '上一代纯电体验痛点',
      afterValue: d.primaryMetric?.value ?? '全栈升级',
      afterLabel: `${makeShortLabel(d.subject, 10)}新代差`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 三电与智驾链路`,
        nodes: [
          { name: '正负极与电芯材料', x: 18, y: 28, tag: '能量密度与安全' },
          { name: '高压快充平台', x: 45, y: 45, tag: '缩短补能时间' },
          { name: '整车热管理', x: 68, y: 60, tag: '改善低温续航' },
          { name: '规模装车交付', x: 82, y: 78, tag: d.primaryMetric?.value ?? '产业链领跑' },
        ],
      },
      bars: [
        { label: '初代纯电', value: 30, display: '里程焦虑' },
        { label: '常规快充', value: 60, display: '半小时补能' },
        { label: '高压平台', value: 85, display: '快速迭代' },
        { label: '本次升级', value: 100, display: d.primaryMetric?.value ?? '代差领先', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '重磅进展亮相',
        '用户核心痛点',
        '三电底层拆解',
        '市场格局洗牌',
      ]),
      versus: {
        leftTitle: '传统燃油与旧电平台',
        rightTitle: `${makeShortLabel(d.subject, 10)}新架构`,
        rows: [
          { metric: '核心体验', left: '补能慢或能耗偏高', right: '效率与补能双向提速' },
          { metric: '研发迭代节奏', left: '数年一次小改款', right: '供应链协同年度换代' },
          { metric: '成本控制力', left: '关键部件外采溢价', right: '垂直整合规模降本' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '三电核心技术自主化', value: '全链掌控', percent: 95 },
        { label: '整车补能与能耗效率', value: '代际提升', percent: 91 },
        { label: '规模量产成本优势', value: '持续扩大', percent: 93 },
      ]),
    }),
  },

  'aerospace-deepsea': {
    englishTitle: 'AEROSPACE & EXTREME FRONTIER · BRIEFING',
    badge: '空天深潜',
    tags: ['中国航天', '深空深海', '工程极限', '硬核科普'],
    painPoint: () =>
      '在极端真空、超远通信延迟或万米高压环境里，任何一颗螺丝、一套测控算法出微米级偏差，都会导致整次任务失败。',
    mechanism: (d) =>
      `${d.subject}最难得的地方在于全系统自主闭环——从精密测控、特种耐压耐高温材料到自动采样与轨道控制全部自己啃下来。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `看关键工程指标：${m.value}的${m.label}，把人类在极端空间边界的实测能力又往前推了一大步。`
        : `从方案论证到零窗口精准执行，${d.subject}靠的是严密的地面模拟验证与全链条工业精度。`;
    },
    downstreamImpact: () =>
      '这类极限工程沉淀下来的精密传感、特种材料与通信导航技术，最终都会逐步反哺民用通信、高端制造与科研探索。',
    coreInsight: (d) =>
      `极端探索没有捷径可走，${d.subject}之所以能一次次拿稳高难度任务，靠的正是把可靠性写进每一道工艺细节里。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}这次的极限突破，你最期待下一阶段看到载人登月、深空探测还是万米深海开发？评论区说说。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 极限精度标尺`,
      outroCta: '载人登月与深海探测，你更期待哪一项先传捷报？',
    }),
    compare: (d) => ({
      beforeValue: '外部封锁',
      beforeLabel: '核心系统曾受制于人',
      afterValue: d.primaryMetric?.value ?? '自主突破',
      afterLabel: `${makeShortLabel(d.subject, 10)}极限实测`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 任务测控空间轨迹`,
        nodes: [
          { name: d.places[0] ?? '母港/发射场', x: 22, y: 72, tag: '精密总装启航' },
          { name: '中继测控链路', x: 46, y: 52, tag: '毫厘级轨迹修正' },
          { name: makeShortLabel(d.subject, 10), x: 66, y: 36, tag: d.primaryMetric?.value ?? '极限环境作业' },
          { name: '数据与样本回传', x: 82, y: 22, tag: '闭环科研突破' },
        ],
      },
      bars: [
        { label: '技术起步', value: 25, display: '从零攻关' },
        { label: '系统验证', value: 58, display: '全栈国产' },
        { label: '任务执行', value: 86, display: '零窗精准' },
        { label: '核心纪录', value: 100, display: d.primaryMetric?.value ?? '世界前列', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '任务节点聚焦',
        '极端环境挑战',
        '自主技术拆解',
        '科研民用外溢',
      ]),
      versus: {
        leftTitle: '极端任务固有风险',
        rightTitle: `${makeShortLabel(d.subject, 10)}工程应对`,
        rows: [
          { metric: '核心器件供给', left: '外部禁运断供风险', right: '关键分系统 100% 自主' },
          { metric: '通信与测控', left: '超远距离盲区延迟', right: '中继组网精准闭环' },
          { metric: '工程可靠性', left: '容错窗口极其狭窄', right: '全周期冗余仿真验证' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '核心分系统自主研发率', value: '100% 自主', percent: 100 },
        { label: '极端工况精准控制度', value: '毫厘级精度', percent: 97 },
        { label: '前沿技术民用转化潜力', value: '高价值外溢', percent: 92 },
      ]),
    }),
  },

  'rail-bridge-infra': {
    englishTitle: 'SUPER INFRASTRUCTURE · ENGINEERING STUDY',
    badge: '工程拆解',
    tags: ['超级工程', '基建技术', '中国制造', '工程科普'],
    painPoint: () =>
      '在复杂地质、跨海狂风或高寒冻土区修超级工程，最难的从来不是画图纸，而是如何解决沉降、抗风和毫米级合龙。',
    mechanism: (d) =>
      `${d.subject}背后有一整套专用装备和施工工法支撑：从全自主核心系统到智能监测施工，把高风险作业变成了标准化流水线。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `看最硬核的工程数字：${m.value}的${m.label}，把原本需要绕行几小时甚至半天的天堑，直接压缩成日常通勤圈。`
        : `对比动辄延期十几年、预算翻倍的海外同类工程，${d.subject}的工期控制和全产业链配套优势极其明显。`;
    },
    downstreamImpact: () =>
      '一条超级通道打通之后，带动的绝不只是出行提速，更是沿线物流成本骤降、产业要素重组和区域经济深度联通。',
    coreInsight: (d) =>
      `${d.subject}这样的工程之所以难以被简单复制，是因为它背后站着从特种钢材、盾构装备到施工组织的全套工业能力。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}的施工硬实力，你亲身体验过最震撼的一项超级工程是什么？评论区分享一下。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 工业体系实力`,
      outroCta: '你亲身体验过最震撼的一项基建工程是哪一个？',
    }),
    compare: (d) => ({
      beforeValue: '天堑阻隔',
      beforeLabel: '复杂地质与长时绕行',
      afterValue: d.primaryMetric?.value ?? '全线贯通',
      afterLabel: `${makeShortLabel(d.subject, 10)}工程落地`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 工程联通路径`,
        nodes: [
          { name: d.places[0] ?? '起点枢纽', x: 20, y: 30, tag: '区域节点' },
          { name: '极限地质攻坚段', x: 46, y: 48, tag: '核心施工突破' },
          { name: makeShortLabel(d.subject, 10), x: 68, y: 62, tag: d.primaryMetric?.value ?? '毫米级合龙' },
          { name: d.places[1] ?? '沿线经济圈', x: 82, y: 78, tag: '时空大幅压缩' },
        ],
      },
      bars: [
        { label: '传统绕行', value: 25, display: '耗时漫长' },
        { label: '技术引进', value: 52, display: '消化吸收' },
        { label: '自主攻坚', value: 82, display: '全栈装备' },
        { label: '建成通车', value: 100, display: d.primaryMetric?.value ?? '世界标杆', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '超级工程聚焦',
        '地质施工难题',
        '自主装备破局',
        '区域经济联动',
      ]),
      versus: {
        leftTitle: '施工前地理瓶颈',
        rightTitle: `${makeShortLabel(d.subject, 10)}建成后`,
        rows: [
          { metric: '通行效率', left: '山海阻隔绕行耗时长', right: '直线贯通成倍提速' },
          { metric: '核心装备', left: '高难工况依赖外援', right: '专用装备与标准自主化' },
          { metric: '综合造价控制', left: '工期拉长预算失控', right: '全产业链协同可控高效' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '关键施工精度与安全标准', value: '毫米级管控', percent: 98 },
        { label: '核心装备国产化程度', value: '全产业链自主', percent: 96 },
        { label: '区域物流通勤提速效益', value: '显著跃升', percent: 94 },
      ]),
    }),
  },

  'quantum-fusion-science': {
    englishTitle: 'FRONTIER PHYSICS · SCIENTIFIC BREAKTHROUGH',
    badge: '前沿科学',
    tags: ['前沿科研', '终极能源', '量子计算', '科学拆解'],
    painPoint: () =>
      '这类前沿物理赛道之所以几十年难啃，是因为微观相干态或上亿度高温等离子体极不稳定，稍有扰动就会瞬间失控。',
    mechanism: (d) =>
      `${d.subject}的关键突破，在于把极端精密控制、超导磁约束或纠错编码往前推进了一格，把“瞬时现象”拉向“稳态运行”。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `这次拿出的${m.value}（${m.label}）不是实验室噱头，而是迈向工程化验证必须跨过的关键指标线。`
        : `在全球顶尖实验室的竞速里，${d.subject}已经从早年跟跑文献，走到了主动定义实验纪录的第一梯队。`;
    },
    downstreamImpact: () =>
      '虽然距离大规模商业普及还有工程爬坡期，但谁先掌握核心装置数据和专利标准，谁就锁定了下一代算力或能源的话语权。',
    coreInsight: (d) =>
      `基础科研最怕急功近利，${d.subject}能持续刷纪录，恰恰说明长期稳定投入和工程实验积累正在进入收获期。`,
    closingQuestion: (d) => ({
      narration: `你觉得像${d.subject}这样的前沿科技，未来十年内最有希望先在哪个实际行业看到商用落地？评论区预测一下。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 迈向工程验证`,
      outroCta: '未来十年，这项前沿突破最可能先落地哪个场景？',
    }),
    compare: (d) => ({
      beforeValue: '瞬态难控',
      beforeLabel: '长期受限于稳定运行瓶颈',
      afterValue: d.primaryMetric?.value ?? '刷新纪录',
      afterLabel: `${makeShortLabel(d.subject, 10)}最新验证`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 科研工程转化路径`,
        nodes: [
          { name: '理论物理模型', x: 18, y: 28, tag: '底层原理解码' },
          { name: '大科学实验装置', x: 45, y: 45, tag: makeShortLabel(d.subject, 10) },
          { name: '关键稳态突破', x: 68, y: 60, tag: d.primaryMetric?.value ?? '刷新运行纪录' },
          { name: '工程示范应用', x: 82, y: 78, tag: '迈向未来商用' },
        ],
      },
      bars: [
        { label: '理论验证', value: 28, display: '原理可行' },
        { label: '装置建成', value: 56, display: '自主实验' },
        { label: '稳态提升', value: 82, display: '控制进阶' },
        { label: '最新纪录', value: 100, display: d.primaryMetric?.value ?? '前沿领跑', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '科学纪录发布',
        '物理稳定性难题',
        '实验控制拆解',
        '远期产业格局',
      ]),
      versus: {
        leftTitle: '传统实验瓶颈',
        rightTitle: `${makeShortLabel(d.subject, 10)}最新进展`,
        rows: [
          { metric: '运行稳定性', left: '易退相干或瞬时失稳', right: '精确控制大幅延长窗口' },
          { metric: '核心装置能力', left: '关键部件依赖进口', right: '全自主搭建与持续迭代' },
          { metric: '科研阶段', left: '单点原理探索', right: '向工程示范堆/机迈进' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '核心实验指标突破度', value: d.primaryMetric?.value ?? '世界前列', percent: 95 },
        { label: '大科学装置自主程度', value: '全栈自研', percent: 97 },
        { label: '长期战略技术壁垒', value: '第一梯队', percent: 93 },
      ]),
    }),
  },

  'archaeology-ruins': {
    englishTitle: 'ARCHAEOLOGY & CIVILIZATION · FIELD REPORT',
    badge: '考古实证',
    tags: ['中国考古', '遗址发现', '早期城址', '历史实证'],
    painPoint: (d) => {
      const place = d.places[0] ?? '这一区域';
      return `在此之前，关于${place}早期城市格局的认识大多依赖零散文献和单点遗址，始终缺一块能把空间脉络串起来的实证拼图。`;
    },
    mechanism: (d) => {
      const place = d.places[0] ?? '当地';
      const ref = d.places[1] ?? '周边已知遗址';
      return `随着考古探方层层清理，夯土城垣、沟渠布局与出土器物依次显现，把新发现和${ref}连成了完整的区域聚落网络。`;
    },
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      const place = d.places[0] ?? d.subject;
      return m
        ? `最关键的坐标数据在于「${m.value}」：它直接证实早在${d.eraOrTime || '数千年前'}，${place}就不是零星村落，而是有规划的城市重镇。`
        : `从器物形制到营建规制，这批地下实物与传世文献形成双重互证，让${place}的早期建城史有了扎实落点。`;
    },
    downstreamImpact: (d) => {
      const place = d.places[0] ?? '区域';
      return `这一发现不仅改写了${place}的早期城市时间轴，也让我们更直观地看清商周以来中央与地方礼制网络是如何运转的。`;
    },
    coreInsight: (d) =>
      `考古的价值从来不只是挖出几件珍宝，而是像${d.subject}这样，用一寸寸地层把模糊的古史还原成清晰的空间现场。`,
    closingQuestion: (d) => {
      const place = d.places[0] ?? '这次考古发现';
      return {
        narration: `看完${place}这项最新考古实证，你最想去现场或博物馆亲眼看看哪一类出土文物？评论区聊聊。`,
        outroTitle: `${makeShortLabel(d.shortTitle, 13)} · 地下实证链`,
        outroCta: '如果去博物馆，你最想亲眼看哪类商周/古代文物？',
      };
    },
    compare: (d) => ({
      beforeValue: '单点推演',
      beforeLabel: '此前文献简略缺实证',
      afterValue: d.primaryMetric?.value ?? '城址实锤',
      afterLabel: `${d.places[0] ?? '当地'}早期格局确证`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => {
      const city = d.places[0] || makeShortLabel(d.subject, 8);
      const refSite = d.places[1] || '周边核心遗址';
      const dist = d.primaryMetric?.value || '三千余年';
      return {
        sourceNote: d.sourceLabel,
        mapRoute: {
          regionLabel: `${city}与${refSite}空间考古关联图`,
          nodes: [
            { name: `${city}新发现遗址`, x: 24, y: 34, tag: `${d.eraOrTime || '早期'}城垣遗存` },
            { name: refSite, x: 52, y: 46, tag: `空间实证 ${dist}` },
            { name: '区域聚落体系', x: 74, y: 60, tag: '手工业与礼制网络' },
            { name: '中华文明主干', x: 30, y: 76, tag: '文献与实物互证' },
          ],
        },
        bars: [
          { label: '文献线索', value: 30, display: '记载简略' },
          { label: '单点发掘', value: 58, display: refSite },
          { label: '空间联动', value: 84, display: dist },
          { label: '城址确证', value: 100, display: '建城史实锤', highlight: true },
        ],
        milestones: buildProgressMilestonesFromDossier(d, scenes, [
          '遗迹重见天日',
          '原有认知空白',
          '空间格局互证',
          '建城史新坐标',
        ]),
        versus: {
          leftTitle: '此前历史认知',
          rightTitle: '本次考古实证',
          rows: [
            { metric: '聚落形态', left: '孤立单点推测', right: `${city}与${refSite}双点联动` },
            { metric: '证据类型', left: '以传世简略记载为主', right: '城垣、器物地层实物确证' },
            { metric: '时间纵深', left: '早期脉络模糊', right: `${d.eraOrTime || '三千年前'}坐标清晰落定` },
          ],
        },
        specs: buildDynamicSpecs(d, [
          { label: `${city}早期城址实证度`, value: '重大确证', percent: 96 },
          { label: `与${refSite}空间关联`, value: dist, percent: 94 },
          { label: '文献与地下实物互证度', value: '高度吻合', percent: 95 },
        ]),
      };
    },
  },

  'ancient-architecture-tech': {
    englishTitle: 'ANCIENT CHINESE ENGINEERING · MECHANICS',
    badge: '古代黑科技',
    tags: ['古代科技', '东方工程学', '匠心原理', '硬核历史'],
    painPoint: (d) => {
      const t = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/故宫|紫禁城|榫卯|斗拱|抗震|古建/.test(t)) {
        return '在没有钢筋混凝土和现代橡胶隔震支座的古代，高层木构大殿一旦遭遇强震，刚性硬扛极易整体坍塌。';
      }
      if (/都江堰|大运河|水利|鱼嘴|飞沙堰/.test(t)) {
        return '面对汛期泥沙俱下的汹涌江水，古代既没有大型水泵也没有钢筋拦河坝，堵得越死反而越容易溃堤成灾。';
      }
      return '在没有现代电力和精密机床的古代，想兼顾高精度、高效率与大规模耐用性，单靠人力堆砌根本行不通。';
    },
    mechanism: (d) => {
      const t = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/故宫|紫禁城|榫卯|斗拱|抗震|古建/.test(t)) {
        return `${d.subject}最绝的是“以柔克刚”：立柱平摆浮搁在柱础上，加上斗拱层层咬合微动，把强震能量在摩擦摇晃中逐级卸掉。`;
      }
      if (/都江堰|大运河|水利|鱼嘴|飞沙堰/.test(t)) {
        return `${d.subject}最绝的是“顺势分导”：借地形弯道环流自动分水排沙，枯水期保灌溉、丰水期自动泄洪，不跟江水硬碰硬。`;
      }
      return `${d.subject}最绝的地方在于精密的机械与工艺巧思，用模块化构件和科学流程把生产与运行效率推向同时代巅峰。`;
    },
    evidenceContrast: (d) => {
      const t = `${d.cleanTopic} ${d.cleanSummary}`;
      const m0 = d.metrics[0];
      const m1 = d.metrics[1];
      if (m0 && m1) {
        return `时间给出了最硬核的验收单：${d.subject}历经${m0.value}与${m1.value}考验依然稳固，很多现代刚性工程都难以企及。`;
      }
      if (m0) {
        return `最直观的检验就是「${m0.value}」：经历如此漫长的实战考验，${d.subject}的每一处力学细节都经受住了极限验证。`;
      }
      if (/故宫|紫禁城|榫卯|斗拱|抗震/.test(t)) {
        return `现代抗震实验室曾按比例复刻斗拱模型做十级地震测试，墙体开裂而主体木构架依然屹立不倒。`;
      }
      return `从底层力学原理到日常维护便利性，${d.subject}的每一处细节都精准踩在工程学最优解上。`;
    },
    downstreamImpact: (d) => {
      const t = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/故宫|紫禁城|榫卯|斗拱|抗震|古建/.test(t)) {
        return '直到今天，现代高层建筑的柔性隔震层与阻尼消能设计，底层力学思想依然和六百年前的榫卯斗拱遥相呼应。';
      }
      if (/都江堰|大运河|水利|鱼嘴|飞沙堰/.test(t)) {
        return '两千多年过去，这套无坝生态水利体系至今仍在正常灌溉千万亩良田，成了世界水利史上罕见的活标本。';
      }
      return '这套古代技术范式不仅领先同时代数百年，至今仍能为现代工程与材料设计提供直接灵感。';
    },
    coreInsight: (d) =>
      `真正顶级的工程智慧不分古今，${d.subject}之所以穿越百年仍能经受考验，本质上是古人真正吃透了自然力学规律。`,
    closingQuestion: (d) => {
      const t = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/故宫|紫禁城|榫卯|斗拱|抗震|古建/.test(t)) {
        return {
          narration: `看完${d.subject}不用一颗铁钉的抗震原理，你觉得现代建筑最该从古建里借鉴哪一点？评论区聊聊。`,
          outroTitle: `${makeShortLabel(d.subject, 12)} · 以柔克刚的力学`,
          outroCta: '故宫不用铁钉扛过两百次地震，你最佩服哪处结构？',
        };
      }
      if (/都江堰|大运河|水利|鱼嘴|飞沙堰/.test(t)) {
        return {
          narration: `看完${d.subject}顺势治水的底层逻辑，你觉得哪一处分水排沙设计最让你拍案叫绝？评论区说说。`,
          outroTitle: `${makeShortLabel(d.subject, 12)} · 顺势治水的智慧`,
          outroCta: '这套运转千年的水利设计，哪一环最让你惊叹？',
        };
      }
      return {
        narration: `看完${d.subject}背后的工程巧思，古代发明里还有哪一项最值得单独拆一期？评论区点题。`,
        outroTitle: `${makeShortLabel(d.subject, 12)} · 穿越千年的力学`,
        outroCta: '中国古代工程奇迹里，你还想看哪一项深度拆解？',
      };
    },
    compare: (d) => ({
      beforeValue: '刚性硬扛',
      beforeLabel: '传统堆料遇灾易损',
      afterValue: d.primaryMetric?.value ?? '百年稳固',
      afterLabel: `${makeShortLabel(d.subject, 10)}柔性消能`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => {
      const t = `${d.cleanTopic} ${d.cleanSummary}`;
      const isQuake = /故宫|紫禁城|榫卯|斗拱|抗震|古建/.test(t);
      const isWater = /都江堰|大运河|水利|鱼嘴|飞沙堰/.test(t);
      return {
        sourceNote: d.sourceLabel,
        mapRoute: {
          regionLabel: `${makeShortLabel(d.subject, 14)} · 工程力学拆解`,
          nodes: isQuake
            ? [
                { name: '强震横向冲击', x: 18, y: 28, tag: '破坏性地震波' },
                { name: '柱础平摆浮搁', x: 44, y: 46, tag: '底部滑动隔震' },
                { name: '榫卯斗拱咬合', x: 68, y: 60, tag: '层层摩擦消能' },
                { name: d.primaryMetric?.value ?? '六百年稳固', x: 82, y: 78, tag: d.metrics[1]?.value ?? '扛住百余次地震' },
              ]
            : isWater
            ? [
                { name: '汛期汹涌来水', x: 18, y: 28, tag: '夹带大量泥沙' },
                { name: '鱼嘴弯道分水', x: 44, y: 46, tag: '四六自动分流' },
                { name: '飞沙堰排沙泄洪', x: 68, y: 60, tag: '借环流自动清淤' },
                { name: d.primaryMetric?.value ?? '两千余年', x: 82, y: 78, tag: '旱涝保收至今' },
              ]
            : [
                { name: '古代工艺难题', x: 18, y: 28, tag: '无现代动力机床' },
                { name: makeShortLabel(d.subject, 10), x: 45, y: 46, tag: '核心力学巧思' },
                { name: '精密结构协同', x: 68, y: 60, tag: '高效稳定运转' },
                { name: d.primaryMetric?.value ?? '领先时代', x: 82, y: 78, tag: '跨越百年验证' },
              ],
        },
        bars: isQuake
          ? [
              { label: '普通砖石', value: 28, display: '易裂坍塌' },
              { label: '刚性铁钉', value: 48, display: '受力折断' },
              { label: '斗拱消能', value: 86, display: '柔性缓冲' },
              { label: '故宫实测', value: 100, display: d.metrics[1]?.value ?? d.primaryMetric?.value ?? '六百年稳固', highlight: true },
            ]
          : [
              { label: '传统堆料', value: 30, display: '易损难维' },
              { label: '刚性拦截', value: 52, display: '维护昂贵' },
              { label: '结构巧思', value: 86, display: '顺势分导' },
              { label: '实战验证', value: 100, display: d.primaryMetric?.value ?? '历代不废', highlight: true },
            ],
        milestones: buildProgressMilestonesFromDossier(d, scenes, [
          '工程奇迹破题',
          '古代极限难题',
          '力学原理解码',
          '现代设计启示',
        ]),
        versus: {
          leftTitle: isQuake ? '传统刚性硬抗建筑' : '传统硬抗思路',
          rightTitle: `${makeShortLabel(d.subject, 10)}东方力学`,
          rows: isQuake
            ? [
                { metric: '连接方式', left: '刚性铆接/死锁易断裂', right: '榫卯斗拱柔性咬合微动' },
                { metric: '柱基设计', left: '深埋死固直传震波', right: '平摆浮搁自动滑动卸力' },
                { metric: '抗震实绩', left: '遇强震结构性损毁', right: `${d.primaryMetric?.value ?? '六百年'}历经强震屹立` },
              ]
            : [
                { metric: '应对外力方式', left: '死堵硬扛易崩裂', right: '柔性消能与顺势分导' },
                { metric: '维修与寿命', left: '损毁后大修耗资巨', right: '模块化易修运转百年' },
                { metric: '工程哲学', left: '短期压制自然', right: '与自然规律长期共生' },
              ],
        },
        specs: buildDynamicSpecs(d, [
          { label: '核心结构力学合理性', value: '教科书级', percent: 98 },
          { label: '跨越世纪实战耐久度', value: d.primaryMetric?.value ?? '百年验证', percent: 97 },
          { label: '对现代设计启发价值', value: '持续沿用', percent: 94 },
        ]),
      };
    },
  },

  'historical-military-figure': {
    englishTitle: 'HISTORICAL CHRONICLE · UNTOLD STORY',
    badge: '历史深描',
    tags: ['历史人物', '边塞风云', '深度史话', '历史纪实'],
    painPoint: (d) =>
      `${d.subject}之所以令人唏嘘，是因为在政局骤变、后援断绝的绝境里，前线守土者往往连一条退路都没有。`,
    mechanism: (d) =>
      `顺着时间线往回看，从最初设府立军、鼎盛经略，到孤悬域外仍苦撑不退，每一步转折背后都是时代大势的剧烈拉扯。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `最戳人心窝的数字是「${m.value}」：在音讯全无的漫长岁月里，他们硬是靠着一面旗、一口气守住了最后的体面。`
        : `一边是中原战乱自顾不暇，一边是边塞孤城死守不降，这种跨越千里的强烈反差，才让这段往事格外沉重。`;
    },
    downstreamImpact: () =>
      '虽然战局最终被历史车轮改写，但那份明知无援依然守土到底的风骨，却成了史书里最令人动容的一页。',
    coreInsight: (d) =>
      `读懂${d.subject}，才会明白历史从来不是冷冰冰的年号表，而是无数具体的人在至暗时刻做出的真实抉择。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}这段鲜为人知的往事，中国历史上还有哪一段“意难平”最让你久久难忘？评论区聊聊。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 史书里的滚烫一页`,
      outroCta: '中国历史上，哪一段“意难平”最让你难以释怀？',
    }),
    compare: (d) => ({
      beforeValue: '鼎盛经略',
      beforeLabel: '全盛时期威震一方',
      afterValue: d.primaryMetric?.value ?? '孤军苦守',
      afterLabel: '绝境之下的坚守抉择',
      trend: 'down',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 历史空间脉络`,
        nodes: [
          { name: d.places[0] ?? '中原都城', x: 76, y: 38, tag: '政局风云变幻' },
          { name: '万里补给线', x: 54, y: 46, tag: '战乱阻断援军' },
          { name: d.places[1] ?? makeShortLabel(d.subject, 8), x: 28, y: 54, tag: d.primaryMetric?.value ?? '孤城坚守' },
          { name: '千年史册回响', x: 46, y: 76, tag: '气节长存后世' },
        ],
      },
      bars: [
        { label: '初设建制', value: 45, display: '开疆立府' },
        { label: '鼎盛时期', value: 100, display: '威震四方' },
        { label: '变局断援', value: 40, display: '孤悬域外' },
        { label: '最终坚守', value: 92, display: d.primaryMetric?.value ?? '守土至终', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '悬念引出主角',
        '绝境背景还原',
        '坚守脉络拆解',
        '悲壮历史回响',
      ]),
      versus: {
        leftTitle: '时代大势剧变',
        rightTitle: `${makeShortLabel(d.subject, 10)}真实抉择`,
        rows: [
          { metric: '后方支援', left: '战乱阻隔音讯断绝', right: '自力更生坚持守御' },
          { metric: '现实处境', left: '强敌环伺兵力悬殊', right: '白发披甲仍不弃旗帜' },
          { metric: '历史留名', left: '小众冷门鲜被提及', right: '铁骨忠魂震动后人' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '历史真实文献可考度', value: '史料有载', percent: 94 },
        { label: '绝境坚守时间跨度', value: d.primaryMetric?.value ?? '数十载春秋', percent: 98 },
        { label: '人物风骨后世共鸣度', value: '极高共鸣', percent: 96 },
      ]),
    }),
  },

  'silkroad-maritime': {
    englishTitle: 'SILK ROAD & MARITIME VOYAGES · HISTORY',
    badge: '丝路海史',
    tags: ['丝绸之路', '古代航海', '中外交流', '历史科普'],
    painPoint: () =>
      '在缺乏现代卫星导航、天气预报和钢铁船体的年代，横穿万里大漠或远航印度洋，每走一步都是对组织力与技术的极限考验。',
    mechanism: (d) =>
      `${d.subject}能打通跨越万里的通道，靠的不只是胆量，还有水密隔舱、牵星导航、驿站补给和外交互信一整套硬实力。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `把历史账本翻开看：${m.value}的${m.label}，在同时代世界航海与商贸史上都处在绝对领先的量级。`
        : `对比后来西方大航海伴随的殖民掠夺，${d.subject}带去的是丝绸、瓷器、历法与平等贸易。`;
    },
    downstreamImpact: () =>
      '这些陆海商路彻底重塑了沿线物种、手工艺、货币与天文知识的双向流通，奠定了古代欧亚非跨区域互联的雏形。',
    coreInsight: (d) =>
      `回望${d.subject}，真正决定文明辐射力的从来不是武力征服，而是开放交流的视野与领先时代的组织技术。`,
    closingQuestion: (d) => ({
      narration: `陆上丝路与海上远航，你觉得${d.subject}当年最令人惊叹的是航海造船术，还是跨国通商的格局？评论区聊聊。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 万里通商智慧`,
      outroCta: '陆上丝路与海上远航，哪一段历史最让你着迷？',
    }),
    compare: (d) => ({
      beforeValue: '山海阻隔',
      beforeLabel: '古代远行补给导航极难',
      afterValue: d.primaryMetric?.value ?? '万里贯通',
      afterLabel: `${makeShortLabel(d.subject, 10)}和平通商`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 跨洋/丝路航线图`,
        nodes: [
          { name: d.places[0] ?? '启航枢纽', x: 78, y: 34, tag: '造船与物资集结' },
          { name: d.places[1] ?? '咽喉商港', x: 58, y: 48, tag: '季风/驿站补给' },
          { name: '跨区域交汇带', x: 38, y: 62, tag: '瓷器丝绸互通' },
          { name: '远方邦交终点', x: 18, y: 74, tag: d.primaryMetric?.value ?? '和平交流典范' },
        ],
      },
      bars: [
        { label: '区域商船', value: 30, display: '近海往来' },
        { label: '导航技术', value: 72, display: '牵星过洋' },
        { label: '船队规模', value: 90, display: '远洋巨舰' },
        { label: '历史跨度', value: 100, display: d.primaryMetric?.value ?? '领先百年', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '远航壮举破题',
        '远行技术难关',
        '造船通商拆解',
        '跨文明深远影响',
      ]),
      versus: {
        leftTitle: '殖民掠夺型大航海',
        rightTitle: `${makeShortLabel(d.subject, 10)}丝路逻辑`,
        rows: [
          { metric: '核心携带物资', left: '火炮与殖民武装', right: '丝绸、瓷器与历法工艺' },
          { metric: '航海工程水准', left: '早期百吨级木帆船', right: '水密隔舱与精密天文导航' },
          { metric: '沿线文明记忆', left: '冲突与资源榨取', right: '商贸互鉴与长期友好' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '古代航海与组织技术水准', value: '同时代巅峰', percent: 96 },
        { label: '跨海陆通商覆盖广度', value: '联通欧亚非', percent: 94 },
        { label: '文明互鉴历史影响', value: '绵延至今', percent: 95 },
      ]),
    }),
  },

  'dynasty-culture': {
    englishTitle: 'CHINESE CIVILIZATION · HISTORICAL DEPTH',
    badge: '史料深读',
    tags: ['中国历史', '制度文化', '古今对照', '历史科普'],
    painPoint: () =>
      '很多人看古代盛世只记得诗词歌赋，却忽略了支撑百万级都市运转背后的规划、财政、交通与治理系统有多精密。',
    mechanism: (d) =>
      `拆开${d.subject}的运行细节就会发现：从城市坊市布局、标准化制度到工艺典籍记录，每一环都藏着极高的管理效率。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `放进同时代世界坐标里对照：${m.value}的${m.label}，在当时几乎是独一档的城市与文明体量。`
        : `正是因为有了稳固的制度底座和开放的人才流动，${d.subject}才把文化、科技与商贸同时推上了高峰。`;
    },
    downstreamImpact: () =>
      '这些制度设计与审美范式并没有随着朝代更替消失，而是演化成汉字、建筑和日常生活的底层基因延续至今。',
    coreInsight: (d) =>
      `细看${d.subject}就会明白，真正持久的文化吸引力，背后一定是实打实的制度效率、生产力与包容心态。`,
    closingQuestion: (d) => ({
      narration: `如果能穿越回${d.subject}所处的年代体验一天，你最想先去逛市集、看工坊还是听诗会？评论区说说。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 制度与文明底座`,
      outroCta: '如果能穿越回这个时代一天，你最想去体验什么？',
    }),
    compare: (d) => ({
      beforeValue: '零散城邦',
      beforeLabel: '同时代多数地区规模有限',
      afterValue: d.primaryMetric?.value ?? '盛世高峰',
      afterLabel: `${makeShortLabel(d.subject, 10)}文明高度`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 历史核心辐射图`,
        nodes: [
          { name: d.places[0] ?? '核心都城', x: 46, y: 38, tag: d.eraOrTime || '制度中心' },
          { name: '工坊与商贸带', x: 66, y: 50, tag: '手工业与市集繁荣' },
          { name: '典籍与礼乐传承', x: 34, y: 62, tag: '文化持续沉淀' },
          { name: '跨区域文明辐射', x: 74, y: 74, tag: d.primaryMetric?.value ?? '影响深远' },
        ],
      },
      bars: [
        { label: '制度奠基', value: 45, display: '秩序成型' },
        { label: '商贸兴盛', value: 72, display: '坊市繁华' },
        { label: '科技艺文', value: 90, display: '群星璀璨' },
        { label: '文明标杆', value: 100, display: d.primaryMetric?.value ?? '同时代巅峰', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '历史切片切入',
        '背后治理难题',
        '制度细节拆解',
        '千年基因延续',
      ]),
      versus: {
        leftTitle: '浅层印象误区',
        rightTitle: `${makeShortLabel(d.subject, 10)}真实底色`,
        rows: [
          { metric: '支撑核心', left: '只看到诗词浪漫表象', right: '精密规划、财政与治理体系' },
          { metric: '开放程度', left: '误以为古代封闭保守', right: '商贸文化双向包容互鉴' },
          { metric: '历史价值', left: '尘封在课本里的名词', right: '深刻塑造至今的文化底色' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '制度与城市规划水准', value: '同时代领先', percent: 96 },
        { label: '文化艺术与典籍留存', value: '体系完备', percent: 95 },
        { label: '对后世文明延续影响', value: '绵延至今', percent: 98 },
      ]),
    }),
  },

  'west-infra-project': {
    englishTitle: 'WESTERN INFRASTRUCTURE · REALITY CHECK',
    badge: '基建剖析',
    tags: ['基建困局', '预算超支', '治理效率', '深度观察'],
    painPoint: () =>
      '重大公共基建最怕三件事：审批层层扯皮、征地环评无休止诉讼，以及换一届政府就推倒重来。',
    mechanism: (d) =>
      `顺着${d.subject}的账单往下拆，大量财政拨款并没有变成铁轨和桥梁，而是消耗在了咨询费、律师费和延期通胀里。`,
    evidenceContrast: (d) => {
      const moneyMetrics = d.metrics.filter((m) => /亿美元|万美元|亿元|万亿|千亿/.test(m.value));
      if (moneyMetrics.length >= 2) {
        return `数字对比非常残酷：预算从${moneyMetrics[0].value}一路滚到${moneyMetrics[1].value}，钱花出去一大截，核心干线却依然停在图纸和零散桥墩上。`;
      }
      const m1 = moneyMetrics[0] ?? d.metrics[0];
      if (m1) {
        return `摆在桌面上的${m1.value}（${m1.label}），直接暴露了项目从立项预算到落地执行之间的巨大黑洞。`;
      }
      return `预算年年上调、工期一拖再拖，原本用来提振区域经济的工程，反而变成了持续失血的财政包袱。`;
    },
    downstreamImpact: () =>
      '基建长期滞后带来的不只是通勤不便，更会拉高物流成本、吓退制造业投资，让区域竞争力在无形中被一点点拖垮。',
    coreInsight: (d) =>
      `拆完${d.subject}就会发现，基建落不下来往往不是缺钱或没技术，而是利益碎片化和缺乏跨周期执行力的结构顽疾。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}十几年磨不出来的账单，你觉得西方基建卡壳最致命的原因是征地诉讼还是党派博弈？评论区聊聊。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 执行力照妖镜`,
      outroCta: '欧美大基建频频烂尾，最核心的症结究竟在哪里？',
    }),
    compare: (d) => {
      const money = d.metrics.filter((m) => /亿美元|万美元|亿元|万亿/.test(m.value));
      return {
        beforeValue: money[0]?.value ?? d.metrics[0]?.value ?? '最初预算',
        beforeLabel: '高调立项时的承诺',
        afterValue: money[1]?.value ?? '成倍超支',
        afterLabel: '漫长拉锯后的现实',
        trend: 'down',
      };
    },
    editorialBuilder: (d, scenes) => {
      const money = d.metrics.filter((m) => /亿美元|万美元|亿元|万亿/.test(m.value));
      const b0 = money[0]?.value ?? d.metrics[0]?.value ?? '基准 1x';
      const b1 = money[1]?.value ?? '严重超支';
      return {
        sourceNote: d.sourceLabel,
        mapRoute: {
          regionLabel: `${makeShortLabel(d.subject, 14)} · 项目受阻链路`,
          nodes: [
            { name: d.places[0] ?? '高调立项', x: 18, y: 26, tag: b0 },
            { name: '征地与环评诉讼', x: 44, y: 46, tag: '工期反复延误' },
            { name: '咨询法务成本激增', x: 66, y: 62, tag: b1 },
            { name: d.places[1] ?? '干线缩水现状', x: 82, y: 80, tag: '通车遥遥无期' },
          ],
        },
        bars: [
          { label: '立项预算', value: 30, display: b0 },
          { label: '中期追加', value: 58, display: '翻倍预警' },
          { label: '通胀拉锯', value: 84, display: '干线缩水' },
          { label: '最新估算', value: 100, display: b1, highlight: true },
        ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '高调规划立项',
        '诉讼审批拉锯',
        '预算翻倍失控',
        '竞争力受损',
      ]),
      versus: {
        leftTitle: '立项承诺愿景',
        rightTitle: `${makeShortLabel(d.subject, 10)}落地现实`,
        rows: [
          { metric: '预算控制', left: '可控财政投入', right: '咨询法务与通胀吞噬资金' },
          { metric: '推进效率', left: '按期贯通核心干线', right: '审批拉锯干线一再缩水' },
          { metric: '产业外溢', left: '拉动就业与制造回流', right: '供应链断档反成财政包袱' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '预算超支与失控程度', value: '严重偏离', percent: 93 },
        { label: '审批法务等非工程损耗', value: '占比偏高', percent: 85 },
        { label: '跨周期政策连续性', value: '反复摇摆', percent: 32 },
      ]),
    };
    },
  },

  'west-finance-debt': {
    englishTitle: 'MACRO FINANCE & INFLATION · DATA BRIEF',
    badge: '宏观数据',
    tags: ['宏观经济', '通胀债务', '金融观察', '数据拆解'],
    painPoint: (d) =>
      `${d.subject}释放的信号非常直接：物价和债务压力一旦超出央行警戒线，普通家庭的真实购买力就会被悄无声息地稀释。`,
    mechanism: (d) =>
      `背后的传导链很清晰：财政持续透支或输入性成本抬升，会直接推高借贷利率和日常食品能源价格，让货币政策陷入两难。`,
    evidenceContrast: (d) => {
      const m1 = d.metrics[0];
      const m2 = d.metrics[1];
      if (m1 && m2) {
        return `把最新数据摆在一起看：${m1.value}对比${m2.value}，说明压力不仅没有缓解，反而还在往更偏离目标的方向走。`;
      }
      if (m1) {
        return `盯紧「${m1.value}」这个关键数字：它已经清晰反映出账面金融繁荣与民生体感之间的巨大裂痕。`;
      }
      return `账面名义数字看似还在增长，但扣掉通胀和利息负担后，真正落到实体和居民手里的余粮越来越薄。`;
    },
    downstreamImpact: () =>
      '如果高利率与高通胀继续胶着，企业融资扩张会更谨慎，财政利息账单也会越滚越大，进一步挤压民生与基建投入。',
    coreInsight: (d) =>
      `看懂${d.subject}这组数字就会明白，金融手段只能把问题往后推，缺少扎实实体产业支撑的信用终究要面对现实账单。`,
    closingQuestion: (d) => ({
      narration: `面对${d.subject}反映出来的通胀和债务压力，你觉得接下来利率会硬扛还是被迫转向？评论区说说你的判断。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 宏观警戒信号`,
      outroCta: '面对持续的通胀与债务压力，你看好后续如何破局？',
    }),
    compare: (d) => ({
      beforeValue: d.metrics[1]?.value ?? '目标警戒线',
      beforeLabel: '此前基准或调控目标',
      afterValue: d.metrics[0]?.value ?? '高位承压',
      afterLabel: `${makeShortLabel(d.subject, 10)}最新读数`,
      trend: 'down',
    }),
    editorialBuilder: (d, scenes) => {
      const m1 = d.metrics[0]?.value ?? '高位走升';
      const m2 = d.metrics[1]?.value ?? '前期水平';
      const m3 = d.metrics[2]?.value ?? '目标中枢';
      return {
        sourceNote: d.sourceLabel,
        mapRoute: {
          regionLabel: `${makeShortLabel(d.subject, 14)} · 宏观传导链条`,
          nodes: [
            { name: d.places[0] ?? '财政/货币端', x: 18, y: 28, tag: '赤字与成本抬升' },
            { name: '核心价格指标', x: 45, y: 46, tag: m1 },
            { name: '央行调控两难', x: 68, y: 60, tag: `偏离 ${m3}` },
            { name: '居民与实体承压', x: 82, y: 78, tag: '购买力与融资收紧' },
          ],
        },
        bars: [
          { label: '目标基准', value: 45, display: m3 },
          { label: '前期读数', value: 72, display: m2 },
          { label: '压力累积', value: 86, display: '持续偏离' },
          { label: '最新实测', value: 100, display: m1, highlight: true },
        ],
        milestones: buildProgressMilestonesFromDossier(d, scenes, [
          '最新数据爆出',
          '通胀债务痛点',
          '政策传导机制',
          '民生实体承压',
        ]),
        versus: {
          leftTitle: '政策预期目标',
          rightTitle: `${makeShortLabel(d.subject, 10)}最新现实`,
          rows: [
            { metric: '核心指标读数', left: `${m3} 温和可控`, right: `${m1} 明显承压` },
            { metric: '利率与融资环境', left: '低息稳定刺激投资', right: '高成本挤压企业与财政' },
            { metric: '居民体感', left: '收入跑赢日常开支', right: '生活成本与物价压力上升' },
          ],
        },
        specs: buildDynamicSpecs(d, [
          { label: '最新公开核心指标', value: m1, percent: 94 },
          { label: '政策调控空间受限度', value: '高位紧绷', percent: 88 },
          { label: '实体经济与民生传导压力', value: '持续显现', percent: 86 },
        ]),
      };
    },
  },

  'west-industry-energy': {
    englishTitle: 'WESTERN INDUSTRY & ENERGY · STRUCTURAL SHIFT',
    badge: '产业拆解',
    tags: ['欧美制造', '能源成本', '产业外迁', '深度观察'],
    painPoint: () =>
      '制造业的底层逻辑其实非常朴素：一旦廉价稳定的能源没了、核心供应链断了，再老牌的百年巨头也扛不住成本倒挂。',
    mechanism: (d) =>
      `拆解${d.subject}的处境就能看到两记重拳：一边是能源与合规成本飙升，另一边是在电动化与新技术路线上的转型迟缓。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `看着「${m.value}」这组冰冷变化，关厂、裁员、外迁就不再是偶然新闻，而是资本算完成本账后的必然选择。`
        : `当本土建厂成本比海外高出一大截，财务报表导向的巨头就会用脚投票，把最值钱的产线和研发岗位搬离本土。`;
    },
    downstreamImpact: () =>
      '核心产线一旦外迁，带走的不只是几万个高薪蓝领岗位，更是几十年攒下来的上下游配套供应商与工程人才土壤。',
    coreInsight: (d) =>
      `${d.subject}给所有工业国家提了个醒：能源自主权和实体制造根基一旦失守，靠金融技巧和关税壁垒根本救不回来。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}面临的转型阵痛，你觉得老牌欧美制造巨头还有机会靠砸钱补贴重振本土产线吗？评论区聊聊。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 制造根基警钟`,
      outroCta: '高成本与转型慢夹击，老牌工业巨头还能翻盘吗？',
    }),
    compare: (d) => ({
      beforeValue: '工业标杆',
      beforeLabel: '廉价能源与技术领先期',
      afterValue: d.primaryMetric?.value ?? '关厂外迁',
      afterLabel: '成本飙升与转型承压',
      trend: 'down',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 产业成本与外迁路径`,
        nodes: [
          { name: d.places[0] ?? '传统工业腹地', x: 24, y: 30, tag: '百年制造底座' },
          { name: '能源与供应链冲击', x: 48, y: 46, tag: '生产成本激增' },
          { name: '巨头收缩裁员', x: 68, y: 60, tag: d.primaryMetric?.value ?? '利润承压' },
          { name: '产能外流重构', x: 82, y: 78, tag: '去工业化加速' },
        ],
      },
      bars: [
        { label: '黄金时期', value: 100, display: '全球领跑' },
        { label: '成本抬升', value: 74, display: '利润压缩' },
        { label: '转型迟缓', value: 50, display: '份额流失' },
        { label: '当下困局', value: 32, display: d.primaryMetric?.value ?? '收缩外迁', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '危机信号浮现',
        '能源成本痛点',
        '巨头裁员外迁',
        '工业空心警钟',
      ]),
      versus: {
        leftTitle: '昔日工业优势',
        rightTitle: `${makeShortLabel(d.subject, 10)}当下困局`,
        rows: [
          { metric: '能源供给成本', left: '稳定廉价管道供给', right: '外部依赖导致成本飙升' },
          { metric: '新技术路线', left: '燃油/化工专利垄断', right: '电动化与新赛道明显掉队' },
          { metric: '本土制造留存', left: '上下游集群完整', right: '资本用脚投票加速外迁' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '能源与运营成本压力', value: '高位承压', percent: 91 },
        { label: '新技术路径转型速度', value: '明显滞后', percent: 42 },
        { label: '本土制造产能外流风险', value: '持续升高', percent: 86 },
      ]),
    }),
  },

  'east-asia-industry-society': {
    englishTitle: 'EAST ASIA OBSERVATION · REALITY REPORT',
    badge: '东亚观察',
    tags: ['日韩观察', '地缘与历史', '深度纪实', '清醒视角'],
    painPoint: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保|航母|导弹/.test(full)) {
        return '为什么外界高度警惕这一动向？因为二战后日本宪法原本明确确立了“专守防卫”底线，可近些年相关限制正被一步步松绑架空。';
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return '为什么这类历史铁证至今仍让人无比警醒？因为战后几十年来，日本右翼势力一直在淡化、粉饰甚至系统性掩盖侵略史实，企图靠时间抹平罪责。';
      }
      return '掀开东京、首尔的繁华街景就会看到，日韩社会正同时被产业转型放缓、阶层固化与人口结构老龄化三股力量夹击。';
    },
    mechanism: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保|航母|导弹/.test(full)) {
        return '从大幅拉高防卫预算、研发采购远程打击导弹，到将护卫舰实质改装为轻型航母，所谓“防卫”正悄然向具备进攻能力的军事松绑演变。';
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return '从修改教科书措辞、政客屡次参拜靖国神社，到极力淡化731部队等战争罪行，刻意回避与掩盖真相从来不是偶然失言，而是长期弱化侵略责任的叙事操作。';
      }
      return `在${d.subject}背后，一边是财阀或老牌巨头路径依赖严重、创新魄力下降，另一边是物价汇率波动直接压向普通人生活。`;
    },
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (m) {
        return `「${m.value}」这组真实数字背后，折射出的不是短期波动，而是积累多年的深层结构矛盾。`;
      }
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保/.test(full)) {
        return '把战后和平宪法的白纸黑字与如今连续攀升的防卫开支、远程武器部署摆在一起对照，日本政策转向的轨迹已经非常清晰。';
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return `把原始档案铁证、受害者证言和日本右翼轻描淡写的官方表态摆在一起对照，围绕${d.subject}谁在还原史实、谁在刻意掩盖罪责，一眼就能看清。`;
      }
      return '把光鲜宣传和真实一线反馈放在一起对照，过去被过度美化的滤镜正在一点点回归真实底色。';
    },
    downstreamImpact: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保|航母|导弹/.test(full)) {
        return '这种军备松绑不仅会直接推高东北亚地区的安全焦虑与军备博弈风险，也会反过来透支日本自身的财政空间与和平发展红利。';
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return `一旦日本侵略记忆被刻意稀释甚至洗白，危险的军国主义思潮和对外冒进倾向就会借机抬头，直接动摇整个东亚地区的和平与互信。`;
      }
      return '这种结构性压力正在持续外溢到青年就业、婚育意愿与出口竞争力上，短期内很难靠单一刺激政策彻底扭转。';
    },
    coreInsight: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保|航母|导弹/.test(full)) {
        return '历史反复证明，任何打着“防卫”旗号突破战后国际秩序底线的举动，最终都只会把地区拖入更危险的信任危机，唯有正视历史才能守住和平。';
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return `围绕${d.subject}这段沉重历史，最不能动摇的中心思想只有一句话：掩盖与美化抹不掉白纸黑字的罪证，唯有牢记真相、保持清醒警惕，才能防止历史悲剧重演。`;
      }
      return `看透${d.subject}就会发现，任何经济体如果陷入路径依赖和阶层固化，曾经的先发红利都会迅速变成转型包袱。`;
    },
    closingQuestion: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保|航母|导弹/.test(full)) {
        return {
          narration: '看着日本一步步突破“专守防卫”红线，你认为东亚各国最该警惕哪一步动向？评论区聊聊你的看法。',
          outroTitle: `${makeShortLabel(d.shortTitle, 13)} · 守住战后和平底线`,
          outroCta: '面对防卫政策持续松绑，你认为最值得警惕的是什么？',
        };
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return {
          narration: `面对日本右翼至今仍在不断上演的历史掩盖企图，你觉得我们最该用什么方式把${d.subject}的铁证和真相牢牢传给下一代？评论区说说。`,
          outroTitle: `${makeShortLabel(d.shortTitle, 13)} · 铁证不容掩盖`,
          outroCta: '面对掩盖历史的企图，如何把铁证与真相传给下一代？',
        };
      }
      return {
        narration: `看完${d.subject}折射出的日韩现实，你觉得他们最大的死结是产业掉队、财阀固化还是人口老龄化？评论区聊聊。`,
        outroTitle: `${makeShortLabel(d.subject, 12)} · 滤镜之外的真相`,
        outroCta: '日韩当下最难解的结构困局，你认为是哪一个？',
      };
    },
    compare: (d) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保/.test(full)) {
        return {
          beforeValue: '专守防卫',
          beforeLabel: '战后宪法确立的防御底线',
          afterValue: '进攻松绑',
          afterLabel: '预算激增与远程打击扩张',
          trend: 'down',
        };
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return {
          beforeValue: '铁证如山',
          beforeLabel: '不容篡改的历史档案与证言',
          afterValue: '刻意掩盖',
          afterLabel: '淡化粉饰侵略责任的企图',
          trend: 'down',
        };
      }
      return {
        beforeValue: '表面滤镜',
        beforeLabel: '外界长期美化的刻板印象',
        afterValue: d.primaryMetric?.value ?? '现实底色',
        afterLabel: `${makeShortLabel(d.subject, 10)}真实一面`,
        trend: 'down',
      };
    },
    editorialBuilder: (d, scenes) => {
      const full = `${d.cleanTopic} ${d.cleanSummary}`;
      if (/再军事化|专守防卫|防卫|军费|军事|军工|自卫队|安保/.test(full)) {
        return {
          sourceNote: d.sourceLabel,
          mapRoute: {
            regionLabel: '日本“专守防卫”逐步松绑演进脉络',
            nodes: [
              { name: '战后和平宪法', x: 18, y: 26, tag: '确立专守防卫底线' },
              { name: '防卫预算激增', x: 44, y: 45, tag: '突破传统开支上限' },
              { name: '进攻装备扩张', x: 68, y: 62, tag: '远程导弹与准航母' },
              { name: '地区安全承压', x: 82, y: 78, tag: '历史镜鉴不容忘却' },
            ],
          },
          bars: [
            { label: '战后底线', value: 28, display: '专守防卫' },
            { label: '解禁集体', value: 56, display: '政策松绑' },
            { label: '军费攀升', value: 82, display: '预算创新高' },
            { label: '进攻转型', value: 100, display: '突破红线', highlight: true },
          ],
          milestones: buildProgressMilestonesFromDossier(d, scenes, [
            '再军事化动向',
            '突破防御底线',
            '进攻军备扩张',
            '守住和平镜鉴',
          ]),
          versus: {
            leftTitle: '战后“专守防卫”承诺',
            rightTitle: '当下现实军事转向',
            rows: [
              { metric: '武力定位', left: '仅限本土被动防御', right: '发展远程反击与进攻能力' },
              { metric: '军费约束', left: '严守和平开支红线', right: '防卫预算连年大幅攀升' },
              { metric: '历史态度', left: '反省侵略守住和平', right: '不断试探突破战后秩序' },
            ],
          },
          specs: buildDynamicSpecs(d, [
            { label: '和平宪法约束架空程度', value: '持续加剧', percent: 91 },
            { label: '远程打击与进攻能力倾向', value: '明显扩张', percent: 88 },
            { label: '对东北亚安全互信冲击', value: '高度警惕', percent: 94 },
          ]),
        };
      }
      if (/731|历史|战争|展厅|公祭|侵略|篡改|否认|教科书|靖国|掩盖/.test(full)) {
        return {
          sourceNote: d.sourceLabel,
          mapRoute: {
            regionLabel: '历史铁证与反掩盖真相脉络',
            nodes: [
              { name: '原始档案铁证', x: 18, y: 28, tag: '白纸黑字不容否认' },
              { name: '右翼掩盖企图', x: 45, y: 46, tag: '篡改淡化战争责任' },
              { name: '真相持续揭露', x: 68, y: 62, tag: '证言与实证相互印证' },
              { name: '守护和平底线', x: 82, y: 78, tag: '铭记历史防止重演' },
            ],
          },
          bars: [
            { label: '刻意淡化', value: 30, display: '回避责任' },
            { label: '篡改叙事', value: 52, display: '粉饰史实' },
            { label: '档案实证', value: 88, display: '铁证如山' },
            { label: '历史公论', value: 100, display: '真相永存', highlight: true },
          ],
          milestones: buildProgressMilestonesFromDossier(d, scenes, [
            '铁证再次引发警醒',
            '长期掩盖史实手法',
            '档案证言击穿谎言',
            '铭记历史守住和平',
          ]),
          versus: {
            leftTitle: '右翼掩盖与淡化叙事',
            rightTitle: '历史档案与铁证真相',
            rows: [
              { metric: '史实态度', left: '回避侵略责任与罪证', right: '原始档案与证言铁证如山' },
              { metric: '教育导向', left: '删改淡化侵略历史', right: '正视历史守住和平记忆' },
              { metric: '现实后果', left: '助长军国主义冒进倾向', right: '以史为鉴筑牢地区和平' },
            ],
          },
          specs: buildDynamicSpecs(d, [
            { label: '历史罪证与档案完备度', value: '铁证如山', percent: 98 },
            { label: '日方右翼回避掩盖倾向', value: '长期存在', percent: 90 },
            { label: '以史为鉴守护和平必要性', value: '不可动摇', percent: 96 },
          ]),
        };
      }
      return {
        sourceNote: d.sourceLabel,
        mapRoute: {
          regionLabel: `${makeShortLabel(d.subject, 14)} · 深度现场脉络`,
          nodes: [
            { name: d.places[0] ?? '核心现场', x: 24, y: 32, tag: '事件焦点' },
            { name: '深层结构成因', x: 48, y: 48, tag: '长期矛盾积累' },
            { name: d.primaryMetric?.value ?? '真实数据印证', x: 70, y: 62, tag: '打破单一滤镜' },
            { name: '现实镜鉴启示', x: 82, y: 78, tag: '客观清醒审视' },
          ],
        },
        bars: [
          { label: '表层印象', value: 85, display: '滤镜光环' },
          { label: '矛盾累积', value: 65, display: '隐患显现' },
          { label: '核心变量', value: 48, display: d.primaryMetric?.value ?? '现实承压' },
          { label: '深度本质', value: 92, display: '真相还原', highlight: true },
        ],
        milestones: buildProgressMilestonesFromDossier(d, scenes, [
          '焦点事件切入',
          '深层矛盾揭示',
          '事实证据拆解',
          '清醒现实镜鉴',
        ]),
        versus: {
          leftTitle: '常见刻板印象',
          rightTitle: `${makeShortLabel(d.subject, 10)}真实剖面`,
          rows: [
            { metric: '信息视角', left: '停留在表层宣传光环', right: '回归具体现场与真实数据' },
            { metric: '核心症结', left: '归因于偶然短期事件', right: '直指深层结构与历史脉络' },
            { metric: '观察价值', left: '情绪化单边判断', right: '客观对比获得清醒镜鉴' },
          ],
        },
        specs: buildDynamicSpecs(d, [
          { label: '核心事实与现场依据', value: '有据可查', percent: 94 },
          { label: '深层结构矛盾显性化', value: '高度凸显', percent: 89 },
          { label: '对现实发展的镜鉴价值', value: '值得深思', percent: 92 },
        ]),
      };
    },
  },

  'general-china-tech': {
    englishTitle: 'CHINA TECH DEEP DIVE · ANALYSIS',
    badge: '科技拆解',
    tags: ['中国科技', '工程突破', '产业链拆解', '硬核观察'],
    painPoint: (d) =>
      `在这项突破出现之前，${d.subject}所在领域长期受限于效率、成本和核心环节自主可控三重瓶颈。`,
    mechanism: (d) =>
      `${d.subject}的做法很清晰：从底层技术架构到工程化落地全链路打通，而不是只停留在论文或概念演示阶段。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `最直接的成果体现在「${m.value}」（${m.label}）上，它标志着方案已经迈入可量化验证的实战阶段。`
        : `对比过去同类方案的高成本与低效率，${d.subject}把关键瓶颈往实用化方向推了一大步。`;
    },
    downstreamImpact: (d) =>
      `随着${d.subject}进入规模应用，上下游配套厂商的成本曲线和产品迭代速度都会被同步拉快。`,
    coreInsight: (d) =>
      `真正有壁垒的技术进步，一定是像${d.subject}这样能算清经济账、并在真实场景里经得起检验的工程突破。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}的最新进展，你觉得它最快会在哪个具体行业带来肉眼可见的改变？评论区聊聊。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 实用化拐点`,
      outroCta: '这项技术突破，你最期待先落地在哪个场景？',
    }),
    compare: (d) => ({
      beforeValue: '传统瓶颈',
      beforeLabel: '效率与成本受限',
      afterValue: d.primaryMetric?.value ?? '工程突破',
      afterLabel: `${makeShortLabel(d.subject, 10)}最新进展`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 技术落地链路`,
        nodes: [
          { name: '核心痛点瓶颈', x: 18, y: 28, tag: '效率与成本受限' },
          { name: makeShortLabel(d.subject, 10), x: 45, y: 46, tag: '底层架构攻坚' },
          { name: d.primaryMetric?.value ?? '关键实测指标', x: 68, y: 60, tag: '实战性能验证' },
          { name: '产业规模应用', x: 82, y: 78, tag: '上下游协同提速' },
        ],
      },
      bars: [
        { label: '传统方案', value: 32, display: '效率受限' },
        { label: '原型验证', value: 58, display: '实验室跑通' },
        { label: '工程调优', value: 84, display: '降本增效' },
        { label: '本次成果', value: 100, display: d.primaryMetric?.value ?? '落地突破', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '核心进展亮相',
        '行业固有瓶颈',
        '关键机制拆解',
        '下游应用前景',
      ]),
      versus: {
        leftTitle: '原有行业瓶颈',
        rightTitle: `${makeShortLabel(d.subject, 10)}本次方案`,
        rows: [
          { metric: '核心性能', left: '受制于旧架构上限', right: d.primaryMetric?.value ?? '关键指标显著跃升' },
          { metric: '落地成熟度', left: '停留在概念演示', right: '面向真实场景工程部署' },
          { metric: '生态掌控力', left: '关键环节依赖外部', right: '自主可控便于持续迭代' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '核心技术自主度', value: '全栈可控', percent: 94 },
        { label: '工程化落地进度', value: '加速商用', percent: 90 },
        { label: '产业链带动效应', value: '持续释放', percent: 88 },
      ]),
    }),
  },

  'general-history': {
    englishTitle: 'HISTORICAL INVESTIGATION · ARCHIVE',
    badge: '史料拆解',
    tags: ['历史揭秘', '中华史话', '细节还原', '深度科普'],
    painPoint: (d) =>
      `提起${d.subject}，大多数人只听过一句笼统的结论，却很少顺着当年的真实处境去拆解前因后果。`,
    mechanism: (d) =>
      `把史料细节拼回现场就能看清，${d.subject}的每一次关键转折，背后都是地理条件、制度安排与人性博弈的叠加结果。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `结合「${m.value}」这个具体尺度回看，当年做到这一步所付出的代价与智慧，远比课本上几行字来得震撼。`
        : `把正史记载和具体物证互相印证后，这段历史不再模糊抽象，而是充满了可触摸的细节逻辑。`;
    },
    downstreamImpact: () =>
      '顺着这条脉络往下看，当年的选择直接塑造了后世数百年的版图、文化习惯乃至集体记忆。',
    coreInsight: (d) =>
      `重读${d.subject}最大的意义，是跳出事后诸葛亮的滤镜，真正看懂古人在具体约束下的智慧与局限。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}的这段真实脉络，你对这段历史有没有产生新的看法？评论区聊聊你的理解。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 还原真实脉络`,
      outroCta: '关于这段历史，你最想进一步了解哪一个细节？',
    }),
    compare: (d) => ({
      beforeValue: '笼统印象',
      beforeLabel: '课本里的简略一行字',
      afterValue: d.primaryMetric?.value ?? '细节还原',
      afterLabel: `${makeShortLabel(d.subject, 10)}真实脉络`,
      trend: 'up',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 历史现场脉络`,
        nodes: [
          { name: d.places[0] ?? '历史起点', x: 22, y: 30, tag: d.eraOrTime || '时代背景' },
          { name: makeShortLabel(d.subject, 10), x: 48, y: 46, tag: '核心转折事件' },
          { name: '关键史料物证', x: 70, y: 60, tag: d.primaryMetric?.value ?? '细节互证' },
          { name: '深远历史影响', x: 82, y: 78, tag: '塑造后世格局' },
        ],
      },
      bars: [
        { label: '背景铺垫', value: 40, display: d.eraOrTime || '时代开端' },
        { label: '核心转折', value: 78, display: '关键抉择' },
        { label: '实物互证', value: 90, display: d.primaryMetric?.value ?? '史料确凿' },
        { label: '历史回响', value: 100, display: '影响深远', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '焦点破题引入',
        '时代背景还原',
        '细节脉络拆解',
        '深远历史启示',
      ]),
      versus: {
        leftTitle: '常见简略认知',
        rightTitle: `${makeShortLabel(d.subject, 10)}深度还原`,
        rows: [
          { metric: '叙事颗粒度', left: '一句话带过结论', right: '还原人物、地理与制度约束' },
          { metric: '证据支撑', left: '模糊传闻与印象', right: '具体史料与实物相互印证' },
          { metric: '历史启示', left: '标签化情绪评价', right: '理解因果看清时代逻辑' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '历史脉络完整度', value: '环环相扣', percent: 94 },
        { label: '史料与细节可考性', value: '扎实严谨', percent: 93 },
        { label: '古今对照启发价值', value: '耐人寻味', percent: 91 },
      ]),
    }),
  },

  'general-world': {
    englishTitle: 'GLOBAL AFFAIRS · FACTUAL BREAKDOWN',
    badge: '国际观察',
    tags: ['国际观察', '地缘经济', '事实拆解', '深度剖析'],
    painPoint: (d) =>
      `${d.subject}看似是一条孤立的国际动态，实则背后牵扯着区域安全、资源流向和经济博弈的多重算计。`,
    mechanism: (d) =>
      `顺着各方利益诉求往下剥，谁在出钱出力、谁在抢占规则主导权、谁又在承担外溢代价，格局一下子就清晰了。`,
    evidenceContrast: (d) => {
      const m = d.primaryMetric;
      return m
        ? `结合「${m.value}」这组具体指标看，外部博弈的真实成本已经实实在在落在了数据账面上。`
        : `把公开声明和实际落地动作放在一起对照，口头承诺与真实利益导向之间的温差一目了然。`;
    },
    downstreamImpact: () =>
      '这类变动不会只停留在外交辞令层面，很快会传导到当地供应链安全、贸易成本与地区格局的重新洗牌。',
    coreInsight: (d) =>
      `观察${d.subject}这类国际事件，最靠谱的方法就是绕开情绪化表态，直接盯紧资源、成本和长期执行力。`,
    closingQuestion: (d) => ({
      narration: `看完${d.subject}背后的利益博弈，你觉得这件事接下来会朝着哪个方向演进？评论区留下你的判断。`,
      outroTitle: `${makeShortLabel(d.subject, 12)} · 看清利益底牌`,
      outroCta: '围绕这一国际动向，你预测后续会出现什么变化？',
    }),
    compare: (d) => ({
      beforeValue: '表态声明',
      beforeLabel: '外界看到的公开话术',
      afterValue: d.primaryMetric?.value ?? '利益底牌',
      afterLabel: `${makeShortLabel(d.subject, 10)}真实动因`,
      trend: 'down',
    }),
    editorialBuilder: (d, scenes) => ({
      sourceNote: d.sourceLabel,
      mapRoute: {
        regionLabel: `${makeShortLabel(d.subject, 14)} · 国际动因拆解`,
        nodes: [
          { name: d.places[0] ?? '核心发生地', x: 22, y: 32, tag: '事件触发点' },
          { name: '多方利益博弈', x: 48, y: 48, tag: '资源与安全权衡' },
          { name: d.primaryMetric?.value ?? '关键数据信号', x: 70, y: 62, tag: '现实成本显现' },
          { name: '区域格局外溢', x: 82, y: 78, tag: '连锁影响扩散' },
        ],
      },
      bars: [
        { label: '公开表态', value: 45, display: '外交辞令' },
        { label: '实际投入', value: 70, display: '资源调动' },
        { label: '传导风险', value: 85, display: d.primaryMetric?.value ?? '压力显现' },
        { label: '格局影响', value: 96, display: '深度重塑', highlight: true },
      ],
      milestones: buildProgressMilestonesFromDossier(d, scenes, [
        '热点动态切入',
        '背后博弈痛点',
        '利益链条拆解',
        '后续趋势研判',
      ]),
      versus: {
        leftTitle: '表面新闻动态',
        rightTitle: `${makeShortLabel(d.subject, 10)}底层逻辑`,
        rows: [
          { metric: '关注焦点', left: '单次突发声明或数据', right: '长期利益与结构性博弈' },
          { metric: '传导路径', left: '看似局限于当地事件', right: '牵动供应链与区域格局' },
          { metric: '判断维度', left: '跟随情绪化标题', right: '紧盯成本、资源与执行力' },
        ],
      },
      specs: buildDynamicSpecs(d, [
        { label: '核心事件事实清晰度', value: '多维拆解', percent: 94 },
        { label: '背后利益博弈复杂度', value: '多方交织', percent: 89 },
        { label: '对区域格局外溢影响', value: '持续发酵', percent: 91 },
      ]),
    }),
  },
};

function getSubDomainBlueprint(subDomain: FineSubDomain): SubDomainBlueprint {
  return SUBDOMAIN_BLUEPRINTS[subDomain] ?? SUBDOMAIN_BLUEPRINTS['general-china-tech'];
}

/**
 * 为 8 镜头编排视觉节奏与情绪转场（严格保留主题专属 impactHeadline 与 compareData，绝不用泛化套话覆盖！）
 */
function applyCinemaTwistChoreography(
  rawScenes: SceneItem[],
  dossier: TopicDossier,
  batchNumber: number,
  customCompareData?: CompareDataSpec
): SceneItem[] {
  const b = Math.max(0, batchNumber - 1);
  const bp = getSubDomainBlueprint(dossier.subDomain);
  const compareData = customCompareData ?? bp.compare(dossier);

  const openingMood: SceneMoodShift =
    dossier.pillar === 'huaxia-history'
      ? 'epic-gold'
      : dossier.pillar === 'west-insight'
      ? 'warm-illusion'
      : 'cyber-surge';

  const midMood: SceneMoodShift =
    dossier.pillar === 'west-insight'
      ? 'cold-reality'
      : dossier.pillar === 'huaxia-history'
      ? 'epic-gold'
      : 'cyber-surge';

  const twistCycleByPillar: Record<PillarId, TwistEffectType[]> = {
    'west-insight':
      b % 2 === 0
        ? ['glitch-rip', 'split-slam', 'hyper-warp', 'shatter-reveal', 'glitch-rip', 'golden-portal']
        : ['shatter-reveal', 'glitch-rip', 'hyper-warp', 'split-slam', 'hologram-scan', 'shatter-reveal'],
    'huaxia-history':
      b % 2 === 0
        ? ['ink-bleed', 'golden-portal', 'split-slam', 'shatter-reveal', 'ink-bleed', 'golden-portal']
        : ['golden-portal', 'ink-bleed', 'shatter-reveal', 'golden-portal', 'split-slam', 'ink-bleed'],
    'china-tech':
      b % 2 === 0
        ? ['hologram-scan', 'hyper-warp', 'split-slam', 'glitch-rip', 'golden-portal', 'shatter-reveal']
        : ['glitch-rip', 'hyper-warp', 'hologram-scan', 'split-slam', 'shatter-reveal', 'golden-portal'],
  };
  const twistCycle = twistCycleByPillar[dossier.pillar];
  const twistLabels = ['痛点反转', '深层破局', '硬核实锤', '规则改写', '格局震动', '一句点透'];

  const total = rawScenes.length;
  // 按总镜头数按比例均匀布设 5~6 处高冲击视觉转折（每 3 镜左右出现一次大转折，绝不连续堆砌）
  const twistRatios = total >= 15 ? [0.16, 0.34, 0.52, 0.68, 0.84] : [0.22, 0.5, 0.72, 0.85];
  const twistSlotMap = new Map<number, number>();
  twistRatios.forEach((ratio, order) => {
    let idx = Math.max(2, Math.min(total - 2, Math.round(ratio * (total - 1))));
    while (twistSlotMap.has(idx) || twistSlotMap.has(idx - 1)) {
      idx++;
    }
    if (idx < total - 1) {
      twistSlotMap.set(idx, order);
    }
  });
  const compareIdx = Math.max(2, Math.min(total - 2, Math.round(0.52 * (total - 1))));

  return rawScenes.map((scene, idx) => {
    const cleanChapter = scene.chapterTitle.replace(/^\d+\s*[·.]\s*/, '').trim();
    const fallbackHeadline = cleanChapter || makeShortLabel(dossier.shortTitle, 10);
    const twistOrder = twistSlotMap.get(idx);

    if (idx === 0) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? 'smooth-cut',
        moodShift: scene.moodShift ?? openingMood,
        impactHeadline:
          scene.impactHeadline ||
          (dossier.primaryMetric ? `${dossier.primaryMetric.value} 破题` : makeShortLabel(dossier.shortTitle, 10)),
      };
    }

    if (twistOrder !== undefined) {
      const isClimaxTwist = twistOrder >= twistRatios.length - 1 || idx === compareIdx;
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? twistCycle[twistOrder % twistCycle.length],
        twistLabel: scene.twistLabel ?? twistLabels[twistOrder % twistLabels.length],
        impactHeadline: scene.impactHeadline || fallbackHeadline,
        moodShift: scene.moodShift ?? (isClimaxTwist ? 'climax-burn' : midMood),
        beatDropSilence: scene.beatDropSilence ?? isClimaxTwist,
        compareData: idx === compareIdx ? scene.compareData ?? compareData : scene.compareData,
      };
    }

    return {
      ...scene,
      twistEffect: scene.twistEffect ?? 'smooth-cut',
      moodShift:
        scene.moodShift ?? (idx >= compareIdx ? 'climax-burn' : idx >= 2 ? midMood : openingMood),
    };
  });
}

function resolveArtThemeForDossier(dossier: TopicDossier): CinemaArtTheme {
  const full = `${dossier.cleanTopic} ${dossier.cleanSummary}`;
  if (dossier.subDomain === 'green-grid-power' || dossier.subDomain === 'ev-battery-auto') {
    return 'emerald-aurora-grid';
  }
  if (dossier.subDomain === 'aerospace-deepsea' || dossier.subDomain === 'quantum-fusion-science') {
    return 'cobalt-orbital-violet';
  }
  if (
    dossier.subDomain === 'ai-inference-model' ||
    dossier.subDomain === 'chip-semiconductor' ||
    dossier.subDomain === 'robotics-embodied'
  ) {
    return 'obsidian-cyber-cyan';
  }
  if (dossier.pillar === 'huaxia-history') {
    return 'imperial-ink-gold';
  }
  if (
    /再军事化|专守防卫|731|侵略|掩盖|军事|防卫|战争|靖国|制裁|霸权/.test(full) ||
    dossier.subDomain === 'general-world'
  ) {
    return 'crimson-dossier-noir';
  }
  if (
    dossier.subDomain === 'west-infra-project' ||
    dossier.subDomain === 'west-finance-debt' ||
    dossier.subDomain === 'west-industry-energy' ||
    dossier.subDomain === 'rail-bridge-infra'
  ) {
    return 'amber-industrial-steel';
  }
  return dossier.pillar === 'west-insight' ? 'crimson-dossier-noir' : 'obsidian-cyber-cyan';
}

function resolveCinemaScenePlan(
  dossier: TopicDossier
): {
  hybridByIdx: Record<number, EditorialVisualKind>;
  pureOrder: EditorialVisualKind[];
  stampText: string;
} {
  const full = `${dossier.cleanTopic} ${dossier.cleanSummary}`;

  // 1. 芯片 / AI 大模型 / 机器人：全息立体硅晶光路 + 算力波形 + 巨幕数字 + 聚光灯金句
  if (
    dossier.subDomain === 'ai-inference-model' ||
    dossier.subDomain === 'chip-semiconductor' ||
    dossier.subDomain === 'robotics-embodied'
  ) {
    return {
      hybridByIdx: {
        2: 'story-quantum-hyperway',
        3: 'story-craft-mechanism',
        4: 'story-orbital-odyssey',
        5: 'story-aurora-energy',
        6: 'story-epic-storm',
        7: 'story-changan-avenue',
        8: 'story-climax-apotheosis',
      },
      pureOrder: [
        'story-quantum-hyperway',
        'story-craft-mechanism',
        'story-orbital-odyssey',
        'story-epic-storm',
        'story-aurora-energy',
        'story-changan-avenue',
        'story-geopolitics-horizon',
        'story-quantum-hyperway',
        'story-climax-apotheosis',
        'story-orbital-odyssey',
      ],
      stampText: '算力破壁',
    };
  }

  // 2. 能源 / 核电 / 绿电 / 新能源车：极光电网、旋转风电、千里绿水青山与城市能量流光
  if (dossier.subDomain === 'green-grid-power' || dossier.subDomain === 'ev-battery-auto') {
    return {
      hybridByIdx: {
        2: 'story-aurora-energy',
        3: 'story-emerald-mountains',
        4: 'story-craft-mechanism',
        5: 'story-quantum-hyperway',
        6: 'story-epic-storm',
        7: 'story-orbital-odyssey',
        8: 'story-climax-apotheosis',
      },
      pureOrder: [
        'story-aurora-energy',
        'story-emerald-mountains',
        'story-craft-mechanism',
        'story-epic-storm',
        'story-quantum-hyperway',
        'story-orbital-odyssey',
        'story-changan-avenue',
        'story-aurora-energy',
        'story-climax-apotheosis',
        'story-emerald-mountains',
      ],
      stampText: '绿色跃升',
    };
  }

  // 3. 航天 / 量子 / 核聚变 / 深海：弯曲蔚蓝地球火箭升空 + 量子神经隧道 + 浑天仪机械星轨
  if (dossier.subDomain === 'aerospace-deepsea' || dossier.subDomain === 'quantum-fusion-science') {
    return {
      hybridByIdx: {
        2: 'story-orbital-odyssey',
        3: 'story-quantum-hyperway',
        4: 'story-craft-mechanism',
        5: 'story-silkroad-cosmos',
        6: 'story-epic-storm',
        7: 'story-aurora-energy',
        8: 'story-climax-apotheosis',
      },
      pureOrder: [
        'story-orbital-odyssey',
        'story-quantum-hyperway',
        'story-craft-mechanism',
        'story-silkroad-cosmos',
        'story-epic-storm',
        'story-aurora-energy',
        'story-orbital-odyssey',
        'story-quantum-hyperway',
        'story-climax-apotheosis',
        'story-craft-mechanism',
      ],
      stampText: '星穹突破',
    };
  }

  // 4. 华夏历史 / 盛唐长安 / 古建 / 丝路：7 大完全不同的绚丽故事电影动画世界（零暗黑 PPT 图表循环！）
  if (dossier.pillar === 'huaxia-history') {
    return {
      hybridByIdx: {
        1: 'story-palace-lanterns',
        2: 'story-changan-avenue',
        3: 'story-emerald-mountains',
        4: 'story-craft-mechanism',
        5: 'story-silkroad-cosmos',
        6: 'story-epic-storm',
        7: 'story-lantern-festival',
        8: 'story-climax-apotheosis',
      },
      pureOrder: [
        'story-palace-lanterns',
        'story-changan-avenue',
        'story-emerald-mountains',
        'story-craft-mechanism',
        'story-silkroad-cosmos',
        'story-epic-storm',
        'story-lantern-festival',
        'story-palace-lanterns',
        'story-climax-apotheosis',
        'story-emerald-mountains',
      ],
      stampText: '华夏史鉴',
    };
  }

  // 5. 地缘 / 军事 / 历史镜鉴 / 731 反掩盖：大洋态势探照灯 + 雷电战旗风云 + 跨洲光弧 + 城市夜雨
  if (
    /再军事化|专守防卫|731|侵略|掩盖|军事|防卫|战争|靖国|制裁|霸权/.test(full) ||
    dossier.subDomain === 'general-world'
  ) {
    const stampText = /731|掩盖|侵略/.test(full) ? '铁证如山' : /再军事化|专守防卫|防卫/.test(full) ? '突破红线' : '高度警惕';
    return {
      hybridByIdx: {
        2: 'story-geopolitics-horizon',
        3: 'story-epic-storm',
        4: 'story-craft-mechanism',
        5: 'story-orbital-odyssey',
        6: 'story-silkroad-cosmos',
        7: 'story-quantum-hyperway',
        8: 'story-climax-apotheosis',
      },
      pureOrder: [
        'story-geopolitics-horizon',
        'story-epic-storm',
        'story-craft-mechanism',
        'story-orbital-odyssey',
        'story-silkroad-cosmos',
        'story-geopolitics-horizon',
        'story-epic-storm',
        'story-quantum-hyperway',
        'story-climax-apotheosis',
        'story-geopolitics-horizon',
      ],
      stampText,
    };
  }

  // 6. 欧美基建 / 金融债务 / 制造外迁 / 通用科技：多彩故事剧场轮播 + 高潮极光星幕
  return {
    hybridByIdx: {
      2: 'story-geopolitics-horizon',
      3: 'story-epic-storm',
      4: 'story-craft-mechanism',
      5: 'story-changan-avenue',
      6: 'story-aurora-energy',
      7: 'story-orbital-odyssey',
      8: 'story-climax-apotheosis',
    },
    pureOrder: [
      'story-geopolitics-horizon',
      'story-epic-storm',
      'story-craft-mechanism',
      'story-changan-avenue',
      'story-aurora-energy',
      'story-orbital-odyssey',
      'story-quantum-hyperway',
      'story-epic-storm',
      'story-climax-apotheosis',
      'story-geopolitics-horizon',
    ],
    stampText: dossier.pillar === 'west-insight' ? '现实警钟' : '硬核突围',
  };
}

/**
 * 为 8~12 镜头注入与当前主题 100% 同步的定制电影级 HTML/SVG 视觉奇观配置
 * 彻底告别千篇一律的 PPT 表格/柱状图，每个题材按专属艺术配色与动态视觉世界编排！
 */
function extractScenarioCardsFromDossier(dossier: TopicDossier): Array<{ title: string; detail: string; tag?: string }> {
  const combined = `${dossier.cleanTopic} ${dossier.cleanSummary} ${dossier.factSentences.join(' ')}`;
  const scenarioMatch = combined.match(/面向([^。！？；]+?)(?:等(?:真实)?(?:产业|应用|落地)?场景|领域)/);
  if (scenarioMatch?.[1]) {
    const items = scenarioMatch[1]
      .split(/[、，,和及]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 10)
      .slice(0, 4);
    if (items.length >= 2) {
      const tagMap = ['CORE', 'SCALE', 'FIELD', 'R&D'];
      return items.map((title, i) => ({
        title,
        detail:
          /制造|工厂|产线/.test(title)
            ? '连续稳定装配与搬运'
            : /物流|仓储/.test(title)
            ? '高频分拣与跨区转运'
            : /电力|运检|能源/.test(title)
            ? '高危巡检与精准作业'
            : /科研|实验/.test(title)
            ? '开放接口与算法验证'
            : '常态化真实工位落地',
        tag: tagMap[i % tagMap.length],
      }));
    }
  }
  if (dossier.subDomain === 'robotics-embodied') {
    return [
      { title: '工业制造', detail: '连续稳定装配与搬运', tag: 'CORE' },
      { title: '物流仓储', detail: '高频分拣与跨区转运', tag: 'SCALE' },
      { title: '电力运检', detail: '高危巡检与精准作业', tag: 'FIELD' },
      { title: '科研实验', detail: '开放接口与算法验证', tag: 'R&D' },
    ];
  }
  return [
    { title: '核心产线', detail: '替代高强度重复劳动', tag: '01' },
    { title: '规模部署', detail: '显著降低综合部署成本', tag: '02' },
    { title: '复杂工况', detail: '高可靠长周期稳定运行', tag: '03' },
    { title: '生态开放', detail: '加速上下游协同落地', tag: '04' },
  ];
}

function attachEditorialSpecs(
  scenes: SceneItem[],
  dossier: TopicDossier,
  productionMode: ProductionMode,
  llmKit?: z.infer<typeof EditorialKitSchema>
): SceneItem[] {
  const bp = getSubDomainBlueprint(dossier.subDomain);
  const dynamicKit = bp.editorialBuilder(dossier, scenes);
  const cmp = bp.compare(dossier);
  const artTheme = resolveArtThemeForDossier(dossier);
  const isModernTech = dossier.pillar === 'china-tech' || dossier.pillar === 'west-insight';
  const total = scenes.length;

  const kit: EditorialTopicKit = {
    sourceNote: llmKit?.sourceNote || dynamicKit.sourceNote,
    mapRoute: llmKit?.mapRoute ?? dynamicKit.mapRoute,
    bars: llmKit?.bars ?? dynamicKit.bars,
    milestones: llmKit?.milestones ?? dynamicKit.milestones,
    versus: llmKit?.versus ?? dynamicKit.versus,
    specs: llmKit?.specs ?? dynamicKit.specs,
  };

  // 为现代科技/国际观察定制 6 大高颜值且互不重复的动态视觉角色
  const techKindRotation: EditorialVisualKind[] = [
    'tech-kpi-cards',
    'tech-pipeline-flow',
    'tech-scenario-grid',
    'tech-versus-split',
  ];
  const historyKindRotation: EditorialVisualKind[] = [
    'doc-scale-compare',
    'doc-mechanism-blueprint',
    'doc-nautical-map',
  ];

  // 精准挑选 4~5 个最适合做信息图/奇观卡的关键镜，其余全部留给真图/实拍视频交替呈现！
  const metricIdx = scenes.findIndex(
    (s, i) => i > 0 && (/来看硬指标|核心参数/.test(s.narration) || Boolean(s.dataHighlight))
  );
  const scenarioIdx = (() => {
    const best = scenes.findIndex(
      (s, i) => i > 0 && i !== metricIdx && /面向|场景|仓储|电力|物流|科研/.test(s.narration)
    );
    return best >= 0
      ? best
      : scenes.findIndex((s, i) => i > 0 && i !== metricIdx && /工厂|产线|工位/.test(s.narration));
  })();
  const versusIdx = scenes.findIndex(
    (s, i) => i > 0 && i !== metricIdx && i !== scenarioIdx && /过去|旧|对比|传统|样机/.test(s.narration)
  );
  const flowIdx = scenes.findIndex(
    (s, i) =>
      i > 0 &&
      i !== metricIdx &&
      i !== scenarioIdx &&
      i !== versusIdx &&
      /工具链|标定|控制|感知|架构|减速器|灵巧手|机制|闭环|步骤/.test(s.narration)
  );
  const climaxIdx = Math.max(1, total - 2);

  const assignedKindByIdx = new Map<number, EditorialVisualKind>();
  if (isModernTech) {
    if (metricIdx > 0) assignedKindByIdx.set(metricIdx, 'tech-kpi-cards');
    if (flowIdx > 0 && flowIdx !== climaxIdx) assignedKindByIdx.set(flowIdx, 'tech-pipeline-flow');
    if (scenarioIdx > 0 && scenarioIdx !== climaxIdx) assignedKindByIdx.set(scenarioIdx, 'tech-scenario-grid');
    if (versusIdx > 0 && versusIdx !== climaxIdx) assignedKindByIdx.set(versusIdx, 'tech-versus-split');
    assignedKindByIdx.set(climaxIdx, 'tech-verdict-spotlight');
    // 若纯 HTML 模式，则补齐其余镜头并保证相邻不重复
    if (productionMode === 'pure-html-motion') {
      let rot = 0;
      let prev: EditorialVisualKind | null = null;
      for (let i = 0; i < total; i++) {
        if (i === 0) {
          assignedKindByIdx.set(i, 'tech-hook-banner');
          prev = 'tech-hook-banner';
          continue;
        }
        const existing = assignedKindByIdx.get(i);
        if (existing && existing !== prev) {
          prev = existing;
          continue;
        }
        let next = techKindRotation[rot % techKindRotation.length];
        if (next === prev) next = techKindRotation[(rot + 1) % techKindRotation.length];
        rot++;
        assignedKindByIdx.set(i, next);
        prev = next;
      }
    }
  } else {
    // 历史赛道：克制分布 3 个纪实图解镜
    if (metricIdx > 0) assignedKindByIdx.set(metricIdx, 'doc-scale-compare');
    if (flowIdx > 0) assignedKindByIdx.set(flowIdx, 'doc-mechanism-blueprint');
    if (scenarioIdx > 0 && scenarioIdx !== metricIdx) assignedKindByIdx.set(scenarioIdx, 'doc-nautical-map');
    if (productionMode === 'pure-html-motion') {
      let rot = 0;
      for (let i = 0; i < total; i++) {
        if (!assignedKindByIdx.has(i)) {
          assignedKindByIdx.set(i, historyKindRotation[rot % historyKindRotation.length]);
          rot++;
        }
      }
    }
  }

  const scenarioCards = extractScenarioCardsFromDossier(dossier);
  const flowNodes = (kit.mapRoute?.nodes ?? []).map((n, i) => ({
    step: `0${i + 1}`,
    title: n.name,
    detail: n.tag || '关键技术环节',
  }));
  const kpiCards =
    dossier.metrics.length > 0
      ? dossier.metrics.slice(0, 3).map((m, i) => ({
          label: m.label || `核心指标 ${i + 1}`,
          value: m.value,
          percent: i === 0 ? 96 : i === 1 ? 89 : 93,
        }))
      : kit.specs ?? [];

  const calloutPool = [
    ...dossier.entities.slice(0, 3),
    ...dossier.places.slice(0, 2),
    ...bp.tags.slice(0, 3),
  ]
    .map((t) => makeSafeShortTitle(t, 10))
    .filter((v, i, arr) => v.length >= 2 && arr.indexOf(v) === i);

  const kindSpecData = (k: EditorialVisualKind) => ({
    ...(k === 'doc-nautical-map' ? { mapRoute: kit.mapRoute } : {}),
    ...(k === 'doc-scale-compare' ? { bars: kit.bars } : {}),
    ...(k === 'tech-kpi-cards' || k === 'doc-mechanism-blueprint' ? { specs: kpiCards } : {}),
    ...(k === 'tech-versus-split' ? { versus: kit.versus } : {}),
    ...(k === 'tech-scenario-grid' ? { scenarios: scenarioCards } : {}),
    ...(k === 'tech-pipeline-flow' ? { flowNodes } : {}),
  });

  return scenes.map((scene, idx) => {
    const kind: EditorialVisualKind = assignedKindByIdx.get(idx) ?? 'real-footage';
    const isHtml = kind !== 'real-footage';

    // 关键修复：即使当前镜标记为 real-footage，也预置对应的 tech-* 数据字段，以便在无实拍兜底时直接渲染满血信息图（绝不出现空卡片！）
    const editorialSpec: EditorialSceneSpec = {
      kind,
      kicker:
        kind === 'tech-kpi-cards'
          ? '核心参数实测'
          : kind === 'tech-versus-split'
          ? '新旧方案对照'
          : kind === 'tech-pipeline-flow'
          ? '技术架构链路'
          : kind === 'tech-scenario-grid'
          ? '四大落地场景'
          : kind === 'tech-verdict-spotlight'
          ? '核心判断'
          : kind === 'tech-hook-banner'
          ? bp.badge
          : scene.displayBadge || bp.badge,
      headline:
        kind === 'tech-verdict-spotlight'
          ? makeSafeShortTitle(scene.narration, 26)
          : scene.impactHeadline || dossier.shortTitle,
      subline: scene.dataHighlight
        ? `${scene.dataHighlight.value} · ${scene.dataHighlight.label}`
        : makeSafeShortTitle(scene.narration, 26),
      sourceNote: kit.sourceNote,
      cinemaMeta: {
        artTheme,
        heroMetric: scene.dataHighlight?.value || dossier.primaryMetric?.value,
        heroLabel: scene.dataHighlight?.label || dossier.primaryMetric?.label || dossier.subject,
        calloutTags: calloutPool.slice(0, 3),
        stampText: bp.badge,
        quoteText: scene.narration,
        leftTag: cmp.beforeValue,
        rightTag: cmp.afterValue,
        variantSeed: idx,
      },
      ...(isHtml
        ? kindSpecData(kind)
        : isModernTech
        ? { specs: kpiCards, versus: kit.versus, scenarios: scenarioCards, flowNodes }
        : { bars: kit.bars, mapRoute: kit.mapRoute, specs: kpiCards }),
    };

    return {
      ...scene,
      editorialSpec,
      mediaType: isHtml ? 'html' : scene.mediaType ?? 'video',
    };
  });
}

/**
 * 构建完整且绝不硬截断的短封面标题（如「北京人形发布最新款轮式人形机器人天轶3.0」→「北京人形发布天轶3.0」）
 */
function buildCleanCoverTitle(dossier: TopicDossier): string {
  const clean = dossier.cleanTopic.replace(/[？！?!。…]+$/g, '').trim();
  if (clean.length <= 14) return clean;
  // 若识别到中文+数字型号（如 天轶 3.0），优先组合「主语 + 发布/推出 + 型号」
  const productModel = dossier.entities.find((e) => /\d/.test(e) && /[\u4e00-\u9fa5A-Za-z]/.test(e) && !/kg|mm|cm|ms|MW|GW/i.test(e));
  const verbMatch = clean.match(/(发布|推出|宣布|上线|开源|量产|交付|亮相|建成|突破|刷新)/);
  if (productModel && dossier.subject && dossier.subject.length <= 8 && verbMatch?.[1]) {
    const compact = `${dossier.subject}${verbMatch[1]}${productModel.replace(/\s+/g, '')}`;
    if (compact.length >= 6 && compact.length <= 16) return compact;
  }
  return makeSafeShortTitle(clean, 14);
}

/**
 * v6.0 零 API Key 高完播事实精编引擎（科技 45~60s / 历史 55~72s，10~13 镜，零废话、零注水）
 */
function buildFactDrivenProgressiveStoryboard(
  dossier: TopicDossier,
  visualStyle: VisualStyle,
  productionMode: ProductionMode,
  targetFps: VideoFps,
  voiceId: string,
  batchNumber: number
): VideoStoryboard {
  const id = crypto.randomUUID().slice(0, 12);
  const meta = PILLAR_REGISTRY.find((p) => p.id === dossier.pillar) ?? PILLAR_REGISTRY[0];
  const bp = getSubDomainBlueprint(dossier.subDomain);
  const bIdx = Math.max(0, batchNumber - 1);

  const m0 = dossier.metrics[0];
  const m1 = dossier.metrics[1];
  const m2 = dossier.metrics[2];
  const productModel = dossier.entities.find(
    (e) => /\d/.test(e) && /[\u4e00-\u9fa5A-Za-z]/.test(e) && !/kg|mm|cm|ms|MW|GW|km/i.test(e)
  );
  const displayProduct = productModel ? productModel.replace(/\s+/g, '') : dossier.subject;
  const isTechFast = dossier.pillar === 'china-tech' || dossier.pillar === 'west-insight';

  // 从原文事实句中精炼去噪（剔除新闻电头与 IT之家查询获悉 等杂质），按短句粒度拆解
  const polishedFacts = dossier.factSentences
    .map((f) => polishFactForNarration(f, '', 90))
    .map((f) => f.replace(/^[，,：:；;。\s]+/, '').trim())
    .filter((f) => f.length >= 12);

  // 将长事实句按句内主分号/关键逗号拆分出紧凑单镜句（16~34字），严禁把整段堆在一个镜头里
  const shortFactUnits: string[] = [];
  for (const pf of polishedFacts) {
    if (pf.length <= 36) {
      shortFactUnits.push(pf);
      continue;
    }
    const parts = pf.split(/[；;，,]/).map((p) => p.trim()).filter(Boolean);
    let buf = '';
    for (const part of parts) {
      const next = buf ? `${buf}，${part}` : part;
      if (next.length > 32 && buf.length >= 12) {
        shortFactUnits.push(buf);
        buf = part;
      } else {
        buf = next;
      }
    }
    if (buf.length >= 10) shortFactUnits.push(buf);
  }

  const usedUnits = new Set<number>();
  const takeFact = (preferMetric = false, regexHint?: RegExp): string => {
    let idx = -1;
    if (regexHint) {
      idx = shortFactUnits.findIndex((u, i) => !usedUnits.has(i) && regexHint.test(u));
    }
    if (idx < 0 && preferMetric) {
      idx = shortFactUnits.findIndex((u, i) => !usedUnits.has(i) && hasRealQuantitativeMetric(u));
    }
    if (idx < 0) {
      idx = shortFactUnits.findIndex((_, i) => !usedUnits.has(i));
    }
    if (idx < 0) return '';
    usedUnits.add(idx);
    return shortFactUnits[idx].replace(/[，,；;。！？!?]+$/, '') + '。';
  };

  // 1. 黄金 3 秒钩子（零废话、完整上下文、反差/硬指标直接炸开！）
  const metricLead =
    m0 && m1
      ? `${m0.label}${m0.value}、${m1.label}${m1.value}`
      : m0
      ? `${m0.label}高达${m0.value}`
      : '';
  let shot1Text = '';
  if (dossier.pillar === 'huaxia-history') {
    shot1Text = metricLead
      ? `${metricLead}，这就是${dossier.subject}当年留下的真实记录。`
      : `${makeSafeShortTitle(dossier.cleanTopic, 28)}，背后藏着一段鲜为人知的关键历史。`;
  } else if (isTechFast && metricLead) {
    shot1Text = `${metricLead}，${dossier.subject}刚发布了${displayProduct}。`;
  } else {
    shot1Text = `${makeSafeShortTitle(dossier.cleanTopic, 30)}。`;
  }

  // 2. 精编 10~12 镜高信息密度叙事链（总字数约 230~290 字 → 45~58 秒黄金完播时长！）
  const factLaunch = takeFact(false, /开幕|大会|亮相|正式/);
  const factScenario = takeFact(false, /面向|定位|制造|仓储|电力|物流|科研|场景/);
  const factMetric = takeFact(true, /负载|覆盖|无故障|千小时|kg|米|%|Token\/s|MW|GW/);
  const factToolchain = takeFact(false, /工具链|标定|部署|可靠性|操作能力|交付|开源|算法/);
  const factExtra = takeFact(false);

  const shotSpecs: Array<{
    chapterTitle: string;
    narration: string;
    impactHeadline: string;
    dataHighlight?: { value: string; label: string };
  }> = [];

  // 镜 1：黄金 3 秒钩子（精炼短促 ~24 字 → 约 4.2s）
  shotSpecs.push({
    chapterTitle: m0 ? `${m0.value}` : bp.badge,
    narration: shot1Text,
    impactHeadline: buildCleanCoverTitle(dossier),
    dataHighlight: m0 ? { value: m0.value, label: m0.label } : undefined,
  });

  // 镜 2：真痛点反差（压到 ~24 字）
  const rawPain = bp
    .painPoint(dossier, bIdx)
    .replace(/^为什么这么说[？?]\s*/, '')
    .replace(/表演看着热闹，但一进真实工厂就卡壳：/, '看着热闹，进厂就卡壳：')
    .trim();
  shotSpecs.push({
    chapterTitle: '行业难题',
    narration: rawPain,
    impactHeadline: '进厂就卡壳？',
  });

  // 镜 3：硬核数据实锤（触发 KPI 动态大屏，~24 字）
  const metricsSummary =
    dossier.metrics.length >= 2
      ? `核心数据：${dossier.metrics
          .slice(0, 3)
          .map((m) => `${m.label.replace(/最高|全空间|平均/, '')}${m.value}`)
          .join('，')}。`
      : factMetric || bp.evidenceContrast(dossier, bIdx);
  shotSpecs.push({
    chapterTitle: m0 ? m0.value : '核心参数',
    narration: metricsSummary,
    impactHeadline: m0 ? m0.value : '关键实测',
    dataHighlight: m0 ? { value: m0.value, label: m0.label } : undefined,
  });

  // 镜 4：核心技术链路（触发 Pipeline 架构流图，~24 字）
  shotSpecs.push({
    chapterTitle: '技术链路',
    narration: bp
      .mechanism(dossier, bIdx)
      .replace(/的关键变化，是把/, '把')
      .replace(/拧到了一起，让机器人能边看边调整动作/, '打通，边看边调动作'),
    impactHeadline: '软硬协同',
  });

  // 镜 5：真实落地场景（触发 2x2 场景卡片网格，~24 字）
  if (factScenario) {
    shotSpecs.push({
      chapterTitle: '落地场景',
      narration: factScenario.replace(/^产品定位上，/, '').replace(/等真实产业场景/, '四大场景'),
      impactHeadline: '真实工业工位',
    });
  }

  // 镜 6：工程部署能力（~20 字）
  if (factToolchain) {
    shotSpecs.push({
      chapterTitle: '工程部署',
      narration: factToolchain.replace(/高可靠性、强操作能力、低部署门槛与规模化交付能力/, '高可靠、低门槛、可规模化交付'),
      impactHeadline: '开箱即用',
    });
  }

  // 镜 7：新旧对比冲击（触发 Versus 分屏对照，~24 字）
  const cmp = bp.compare(dossier);
  const cleanAfterLabel = cmp.afterLabel.startsWith(dossier.subject)
    ? cmp.afterLabel.slice(dossier.subject.length).replace(/^的/, '').trim() || cmp.afterLabel
    : cmp.afterLabel;
  shotSpecs.push({
    chapterTitle: '新旧对照',
    narration: `过去${cmp.beforeValue}只跑脚本，现在靠${cleanAfterLabel}算平经济账。`,
    impactHeadline: `${cmp.beforeValue} → ${cmp.afterValue}`,
  });

  // 镜 8：产业意义（~22 字）
  shotSpecs.push({
    chapterTitle: '产业拐点',
    narration: bp
      .downstreamImpact(dossier, bIdx)
      .replace(/^这意味着机器人正从舞台演示转向/, '它正从展厅走向'),
    impactHeadline: '按小时算价值',
  });

  // 镜 9：高光一句判断（触发 Verdict Spotlight，~24 字）
  shotSpecs.push({
    chapterTitle: '核心判断',
    narration: bp
      .coreInsight(dossier, bIdx)
      .replace(/这类项目能不能跑出来，/, '能不能跑出来，'),
    impactHeadline: '稳不稳才是关键',
  });

  // 镜 10：紧扣本品的评论区二选一互动（~22 字）
  const closing = bp.closingQuestion(dossier, bIdx);
  shotSpecs.push({
    chapterTitle: '互动讨论',
    narration: closing.narration
      .replace(/^你觉得像/, '')
      .replace(/这样的人形机器人，最快会在/, '最快在')
      .replace(/先普及？评论区聊聊。/, '普及？评论区聊聊。'),
    impactHeadline: '你怎么看？',
  });

  const artTheme = resolveArtThemeForDossier(dossier);
  const rawScenes: SceneItem[] = shotSpecs.map((s, idx) => {
    const cleanNarration = normalizeSubtitleDisplayText(s.narration);
    const cameraMotion = getBalancedCameraMotion(idx);
    const directives = craftMasterShotDirectives({
      narration: cleanNarration,
      chapterTitle: s.chapterTitle,
      shotIndex: idx,
      totalShots: shotSpecs.length,
      dossier,
      artTheme,
      cameraMotion,
      batchNumber,
    });
    const speedDivisor = isTechFast ? 6.0 : 4.8;
    return {
      id: `shot-${idx + 1}`,
      chapterTitle: s.chapterTitle,
      narration: cleanNarration,
      subtitleText: cleanNarration,
      impactHeadline: s.impactHeadline,
      dataHighlight: s.dataHighlight,
      videoKeywords: directives.videoKeywords,
      imagePrompt: directives.imagePrompt,
      cameraMotion,
      durationInSeconds: Math.max(2.6, Math.min(6.2, Number((cleanNarration.length / speedDivisor).toFixed(2)))),
    };
  });

  const choreographed = attachEditorialSpecs(
    applyCinemaTwistChoreography(rawScenes, dossier, batchNumber),
    dossier,
    productionMode
  );

  const qualityReport = auditStoryboardQuality(choreographed, dossier, 'builtin-fact');

  const dynamicTags = [
    dossier.subject,
    ...dossier.entities.filter((e) => e !== dossier.subject).slice(0, 2).map((e) => e.replace(/\s+/g, '')),
    ...bp.tags,
  ]
    .filter((v, i, arr) => v && v.length >= 2 && arr.indexOf(v) === i)
    .slice(0, 5);

  const coverTitle = buildCleanCoverTitle(dossier);
  const coverSubtitle =
    dossier.metrics.length >= 2
      ? dossier.metrics
          .slice(0, 3)
          .map((m) => (m.value.length <= 6 && m.label.length <= 6 ? `${m.label}${m.value}` : m.value))
          .join(' · ')
      : m0
      ? `${dossier.subject} · ${m0.label}${m0.value}`
      : `${dossier.subject} · 核心突破拆解`;

  return {
    id,
    templateId: dossier.pillar,
    visualStyle,
    productionMode,
    targetFps,
    title: coverTitle,
    englishTitle: bp.englishTitle,
    hookText: shot1Text,
    summary:
      dossier.cleanSummary ||
      `${dossier.cleanTopic}：围绕${dossier.subject}拆解核心事实、技术亮点与真实落地进展。`,
    tags: dynamicTags,
    coverTitle,
    coverSubtitle,
    coverBadge: bp.badge || meta.badgeText,
    outroTitle: `${displayProduct} · ${isTechFast ? '落地拐点' : '深度纪实'}`,
    outroCta: closing.outroCta,
    qualityReport,
    voiceId,
    bgmMood: dossier.pillar,
    batchNumber,
    articleImages: dossier.articleImages,
    scenes: choreographed,
  };
}

function parseJsonFromLlmText(raw: string): unknown {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('LLM output is not valid JSON');
  }
}

async function callCloudOpenAICompatible(
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature: number
): Promise<string | null> {
  const endpoint = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 65000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content ?? null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function callLocalOllama(
  baseUrl: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature: number
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        options: { temperature },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { message?: { content?: string } };
    return json.message?.content ?? null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function tryGenerateWithLlmProvider(params: {
  engine: 'cloud-llm' | 'ollama';
  invoke: (userPrompt: string, temperature: number) => Promise<string | null>;
  dossier: TopicDossier;
  visualStyle: VisualStyle;
  productionMode: ProductionMode;
  targetFps: VideoFps;
  voiceId: string;
  batchNumber: number;
}): Promise<VideoStoryboard | null> {
  const { engine, invoke, dossier, visualStyle, productionMode, targetFps, voiceId, batchNumber } = params;
  const meta = PILLAR_REGISTRY.find((p) => p.id === dossier.pillar) ?? PILLAR_REGISTRY[0];
  const bp = getSubDomainBlueprint(dossier.subDomain);

  let revisionFeedback: string | undefined;
  let bestCandidate: { storyboard: VideoStoryboard; score: number } | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = buildProgressiveDirectorPrompt(dossier, batchNumber, revisionFeedback);
    const temp = attempt === 0 ? (batchNumber > 1 ? 0.72 : 0.58) : 0.45;
    const raw = await invoke(prompt, temp);
    if (!raw) break;

    try {
      const parsed = StoryboardSchema.safeParse(parseJsonFromLlmText(raw));
      if (!parsed.success) {
        revisionFeedback = '上一次输出缺少必要字段或 scenes 数量不足，请严格按 JSON Schema 返回 14~20 镜精编连贯脚本。';
        continue;
      }

      const data = parsed.data;
      const artTheme = resolveArtThemeForDossier(dossier);
      const initialLlmScenes: SceneItem[] = data.scenes.map((s, idx) => {
        const cleanNarration = normalizeSubtitleDisplayText(s.narration);
        const cleanSubtitle = normalizeSubtitleDisplayText(s.subtitleText || s.narration);
        return {
          ...s,
          id: `shot-${idx + 1}`,
          narration: cleanNarration,
          subtitleText: cleanSubtitle,
          imagePrompt: s.imagePrompt ?? '',
          cameraMotion: s.cameraMotion ?? getBalancedCameraMotion(idx),
          durationInSeconds: Math.max(3.8, Number((cleanNarration.length / 4.8).toFixed(2))),
        };
      });
      const rawScenes = refineLlmScenesPacingAndPrompts(
        initialLlmScenes,
        dossier,
        artTheme,
        batchNumber
      );

      const choreographed = attachEditorialSpecs(
        applyCinemaTwistChoreography(rawScenes, dossier, batchNumber, data.compareData),
        dossier,
        productionMode,
        data.editorialKit
      );

      const quality = auditStoryboardQuality(choreographed, dossier, engine);
      const storyboard: VideoStoryboard = {
        id: crypto.randomUUID().slice(0, 12),
        templateId: dossier.pillar,
        visualStyle,
        productionMode,
        targetFps,
        title: data.title || dossier.cleanTopic,
        englishTitle: data.englishTitle || bp.englishTitle,
        hookText: data.hookText || choreographed[0]?.narration || dossier.cleanTopic,
        summary: data.summary || dossier.cleanSummary || dossier.cleanTopic,
        tags: data.tags.slice(0, 6),
        coverTitle: makeSafeShortTitle(data.coverTitle || dossier.shortTitle, 15),
        coverSubtitle: data.coverSubtitle,
        coverBadge: data.coverBadge ?? bp.badge ?? meta.badgeText,
        outroTitle: data.outroTitle || `${dossier.shortTitle} · 深度拆解`,
        outroCta: data.outroCta || bp.closingQuestion(dossier, 0).outroCta,
        qualityReport: quality,
        voiceId,
        bgmMood: dossier.pillar,
        batchNumber,
        scenes: choreographed,
      };

      const totalScore = quality.topicRelevanceScore + quality.progressionScore - quality.clicheCount * 20;
      if (!bestCandidate || totalScore > bestCandidate.score) {
        bestCandidate = { storyboard, score: totalScore };
      }

      // 质量达标（零套话 + 主题紧扣度 >= 65 + 8~12 镜完整结构）直接通过！
      if (quality.clicheCount === 0 && quality.topicRelevanceScore >= 65 && choreographed.length >= 8) {
        return storyboard;
      }

      // 否则进入 1 轮自动改写修正
      revisionFeedback = [
        quality.clicheCount > 0 ? `- 检测到空洞套话，必须彻底删除：${quality.warnings.join('；')}` : '',
        quality.topicRelevanceScore < 65
          ? `- 主题紧扣度仅 ${quality.topicRelevanceScore} 分，请让至少 7 个镜头直接引用核心实体（${dossier.entities.slice(0, 4).join('、') || dossier.subject}）和真实数据（${dossier.primaryMetric?.value ?? '原文事实'}）！`
          : '',
        choreographed.length !== 8 ? `- 必须恰好输出 8 个镜头（当前为 ${choreographed.length} 个）。` : '',
      ]
        .filter(Boolean)
        .join('\n');
    } catch {
      revisionFeedback = '上一次输出不是合法 JSON，请只输出严格 JSON 对象，不要包含解释文字。';
    }
  }

  return bestCandidate?.storyboard ?? null;
}

export async function generateStoryboard(params: {
  topic: string;
  summary?: string;
  sourceUrl?: string;
  templateId: PillarId;
  visualStyle?: VisualStyle;
  productionMode?: ProductionMode;
  targetFps?: VideoFps;
  voiceId?: string;
  batchNumber?: number;
  fetchWebArticle?: boolean;
}): Promise<{ storyboard: VideoStoryboard; engine: 'cloud-llm' | 'ollama' | 'builtin-fact' }> {
  const settings = store.getSettings();
  const dossier = await buildTopicDossier({
    topic: params.topic,
    summary: params.summary,
    sourceUrl: params.sourceUrl,
    requestedPillar: params.templateId,
    fetchWebArticle: params.fetchWebArticle,
  });

  const meta = PILLAR_REGISTRY.find((p) => p.id === dossier.pillar) ?? PILLAR_REGISTRY[0];
  const visualStyle = params.visualStyle ?? meta.defaultStyle;
  const productionMode: ProductionMode = params.productionMode ?? settings.productionMode ?? 'hybrid-editorial';
  const targetFps: VideoFps = params.targetFps ?? settings.targetFps ?? 30;
  const batchNumber = params.batchNumber ?? store.nextBatchForTopic(params.topic);
  const voiceId =
    params.voiceId ??
    (dossier.pillar === 'huaxia-history'
      ? settings.historyVoiceId
      : dossier.pillar === 'china-tech'
      ? settings.techVoiceId
      : settings.defaultVoiceId);

  // 0. 优先启用 v5.0 五段式纪录片状态机（prompts/01~05 + 标杆题材高密度蓝本 + 铁面 QA Critic）
  const v5Result = await generateDocumentaryStoryboardV5({
    topic: params.topic,
    summary: params.summary,
    sourceUrl: params.sourceUrl,
    templateId: params.templateId,
    visualStyle,
    productionMode,
    targetFps,
    voiceId,
    batchNumber,
  });
  if (v5Result) {
    v5Result.storyboard.articleImages = v5Result.storyboard.articleImages ?? dossier.articleImages;
    v5Result.storyboard.sourceUrl = v5Result.storyboard.sourceUrl ?? params.sourceUrl;
    return v5Result;
  }

  const systemPrompt =
    '你是拥有百万粉丝的深度短视频总导演，擅长围绕具体主题做高密度纪实拆解，坚决杜绝元语言废话与研报槽位词，严格输出合法 JSON。';

  // 1. 优先尝试用户配置的 OpenAI 兼容云端大模型（如 DeepSeek / 通义千问 / 豆包 / OpenAI）
  if (settings.llmApiKey?.trim() && settings.llmApiBaseUrl?.trim()) {
    const model = settings.llmApiModel?.trim() || 'deepseek-chat';
    const cloudSb = await tryGenerateWithLlmProvider({
      engine: 'cloud-llm',
      invoke: (prompt, temp) =>
        callCloudOpenAICompatible(
          settings.llmApiBaseUrl!.trim(),
          settings.llmApiKey!.trim(),
          model,
          systemPrompt,
          prompt,
          temp
        ),
      dossier,
      visualStyle,
      productionMode,
      targetFps,
      voiceId,
      batchNumber,
    });
    if (cloudSb) {
      return { engine: 'cloud-llm', storyboard: sanitizeAndUpgradeStoryboardToV5(cloudSb, dossier) };
    }
  }

  // 2. 其次尝试本地 Ollama 模型
  const health = await checkOllamaHealth();
  if (health.online && health.models.length > 0) {
    const modelToUse = health.models.includes(settings.ollamaModel)
      ? settings.ollamaModel
      : health.models[0];

    const ollamaSb = await tryGenerateWithLlmProvider({
      engine: 'ollama',
      invoke: (prompt, temp) =>
        callLocalOllama(settings.ollamaBaseUrl, modelToUse, systemPrompt, prompt, temp),
      dossier,
      visualStyle,
      productionMode,
      targetFps,
      voiceId,
      batchNumber,
    });
    if (ollamaSb) {
      return { engine: 'ollama', storyboard: sanitizeAndUpgradeStoryboardToV5(ollamaSb, dossier) };
    }
  }

  // 3. v7.0 大V爆款 5-Beat 引擎（科技/商业赛道优先启用：零循环框、人话翻译、真机多机位、Vox 浅米白反转！）
  const viralV7 = buildViralCreatorStoryboardV7({
    dossier,
    visualStyle,
    productionMode,
    targetFps,
    voiceId,
    batchNumber,
  });
  if (viralV7) {
    return { engine: 'builtin-fact', storyboard: viralV7 };
  }

  // 4. 兜底通用事实引擎（华夏历史或特殊未覆盖赛道）
  const built = buildFactDrivenProgressiveStoryboard(
    dossier,
    visualStyle,
    productionMode,
    targetFps,
    voiceId,
    batchNumber
  );
    return {
    engine: 'builtin-fact',
    storyboard: {
      ...sanitizeAndUpgradeStoryboardToV5(built, dossier),
      articleImages: dossier.articleImages,
      sourceUrl: params.sourceUrl,
    },
  };
}
