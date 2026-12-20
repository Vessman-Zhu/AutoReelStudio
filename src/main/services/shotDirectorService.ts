import {
  normalizeSubtitleDisplayText,
  splitIntoCompleteSentences,
} from '../../shared/speechSubtitle';
import type { CameraMotion, CinemaArtTheme, PillarId, SceneItem } from '../../shared/types';
import { makeSafeShortTitle, type TopicDossier } from './topicContextService';

export interface RawBeatSpec {
  chapterTitle: string;
  narration: string;
  impactHeadline: string;
  dataHighlight?: { value: string; label: string };
}

interface VisualCluster {
  pattern: RegExp;
  keywords: string[];
  subjectScene: (subject: string, metric?: string) => string;
}

const VISUAL_CLUSTERS: VisualCluster[] = [
  {
    pattern: /算子|显存|芯片|加速卡|昇腾|GPU|NPU|服务器|集群|并行通信|单请求|Token|大模型|推理|代码|智能体/i,
    keywords: ['server', 'code', 'technology', 'light', 'data'],
    subjectScene: (s, m) =>
      `ultra-detailed liquid-cooled AI compute server cluster and luminous silicon accelerator die representing ${s}${m ? ` surging at ${m}` : ''}, glowing fiber-optic data streams racing across dark brushed metal racks`,
  },
  {
    pattern: /核电|核机组|华龙一号|安全壳|反应堆|核能|标准煤/i,
    keywords: ['energy', 'industrial', 'aerial', 'clouds', 'city'],
    subjectScene: (s, m) =>
      `monumental coastal clean-energy nuclear power dome and precision turbine hall for ${s}${m ? ` delivering ${m}` : ''}, crisp morning mist rising beside high-voltage substation towers`,
  },
  {
    pattern: /风电|光伏|绿电|可再生能源|新能源|储能|特高压|调峰|并网|专线|电网|线损|千瓦时/i,
    keywords: ['solar', 'wind', 'energy', 'aerial', 'sunset'],
    subjectScene: (s, m) =>
      `vast golden-hour renewable wind turbines and geometric photovoltaic solar arrays linked to high-voltage transmission towers for ${s}${m ? ` scaling ${m}` : ''}, dramatic sweeping clouds overhead`,
  },
  {
    pattern: /航母|导弹|防卫|军费|再军事化|自卫队|安保|军备|军事|东亚|东北亚/i,
    keywords: ['ocean', 'night', 'tokyo', 'clouds', 'rain'],
    subjectScene: (s) =>
      `moody geopolitical documentary shot of dark storm-swept Pacific waters, naval horizon silhouette and glowing tactical radar console symbolizing ${s}, tense cold atmospheric fog`,
  },
  {
    pattern: /731|侵略|教科书|靖国|罪证|罪行|铁证|掩盖|受害者|证言|军国主义/i,
    keywords: ['rain', 'fog', 'night', 'tokyo', 'architecture'],
    subjectScene: (s) =>
      `solemn monochrome-tinted archival memorial hall with spotlight illuminating weathered historical documents and rain-streaked glass representing ${s}, stark high-contrast shadows`,
  },
  {
    pattern: /高铁|铁路|桥墩|干线|征地|环评|基建|桥梁|隧道|通车|烂尾/i,
    keywords: ['train', 'bridge', 'construction', 'aerial', 'clouds'],
    subjectScene: (s, m) =>
      `sweeping aerial documentary view of unfinished concrete viaduct piers and sprawling railway corridor symbolizing ${s}${m ? ` amid ${m} cost escalation` : ''}, overcast steel-gray horizon`,
  },
  {
    pattern: /预算|美元|通胀|利率|美债|华尔街|金融|账单|财政|成本|律师费|咨询费/i,
    keywords: ['new-york', 'money', 'office', 'night', 'traffic'],
    subjectScene: (s, m) =>
      `cinematic twilight financial district glass skyscrapers and tense trading-floor reflections tied to ${s}${m ? ` highlighting ${m}` : ''}, rain-slicked avenue bokeh`,
  },
  {
    pattern: /工厂|制造业|裁员|关厂|外迁|产线|供应链|巨头|工业/i,
    keywords: ['factory', 'industrial', 'london', 'rain', 'night'],
    subjectScene: (s) =>
      `atmospheric wide shot of a cavernous steel manufacturing hall with dormant robotic assembly lines and shafts of cold skylight reflecting ${s}, dramatic industrial chiaroscuro`,
  },
  {
    pattern: /长安|大唐|盛唐|唐朝|唐代|朱雀|一百零八坊|坊市|大明宫|丝绸之路|丝路|开元|盛世|古代都市/i,
    keywords: ['chinese', 'temple', 'mountains', 'clouds', 'sunset'],
    subjectScene: (s, m) =>
      `sweeping golden-crimson cinematic panorama of Tang Dynasty Chang'an imperial palace eaves, lantern-lit Zhuque Avenue and 108 orderly wards representing ${s}${m ? ` across ${m}` : ''}, floating warm Kongming lanterns against an indigo twilight sky`,
  },
  {
    pattern: /故宫|紫禁城|太和殿|榫卯|斗拱|木构|柱础|隔震|地震|古建|铁钉/i,
    keywords: ['temple', 'chinese', 'mountains', 'sunrise', 'clouds'],
    subjectScene: (s, m) =>
      `golden-hour architectural close-up of interlocking imperial wooden dougong brackets and sweeping glazed palace eaves of ${s}${m ? ` enduring ${m}` : ''}, warm shafts of dawn sunlight through incense mist`,
  },
  {
    pattern: /安西|西域|白发|老兵|孤守|边塞|都护府|殉国|军旗|玉门关|阳关/i,
    keywords: ['desert', 'mountains', 'sunset', 'fire', 'clouds'],
    subjectScene: (s, m) =>
      `epic wind-swept western frontier desert fortress silhouette at crimson dusk with tattered Tang banner and distant snow-capped mountains evoking ${s}${m ? ` across ${m}` : ''}, drifting amber dust`,
  },
  {
    pattern: /火箭|航天|空间站|月球|月背|卫星|轨道|量子|核聚变|托卡马克|深海/i,
    keywords: ['rocket', 'space', 'earth', 'stars', 'light'],
    subjectScene: (s, m) =>
      `breathtaking orbital deep-space cinematography showing Earth's glowing blue atmospheric limb and precision spacecraft trajectory for ${s}${m ? ` achieving ${m}` : ''}, crisp starfield parallax`,
  },
  {
    pattern: /机器人|具身智能|灵巧手|关节|减速器|装配/i,
    keywords: ['robot', 'factory', 'technology', 'industrial', 'office'],
    subjectScene: (s) =>
      `sleek next-generation humanoid robotic actuator and dexterous mechanical hand operating inside a dark precision engineering lab for ${s}, crisp cyan rim lighting`,
  },
  {
    pattern: /智算中心|算力中心|下游|格局|产业|布局|城市|应用|私人助理|写代码/i,
    keywords: ['city', 'aerial', 'night', 'light', 'technology'],
    subjectScene: (s) =>
      `sweeping night aerial panorama of an illuminated hyper-modern Chinese metropolis and glowing tech-park skyline shaped by ${s}, flowing golden highway light trails`,
  },
];

const SHOT_FRAMING_CYCLE: Array<{ scale: string; lens: string }> = [
  { scale: 'Establishing ultra-wide aerial hero shot', lens: '24mm anamorphic wide lens, deep dramatic horizon' },
  { scale: 'Documentary medium tracking shot', lens: '50mm cinema prime lens, crisp foreground depth' },
  { scale: 'High-tension low-angle architectural shot', lens: '35mm anamorphic lens, imposing perspective' },
  { scale: 'Extreme close-up macro detail shot', lens: '85mm macro prime f/1.4, razor-thin focus plane' },
  { scale: 'Dramatic overhead top-down reveal', lens: '28mm cinema wide lens, geometric symmetry' },
  { scale: 'Atmospheric backlit silhouette shot', lens: '65mm cinema lens, rich volumetric light rays' },
];

const CAMERA_MOTION_PROMPT_MAP: Record<CameraMotion, string> = {
  'dramatic-zoom': 'purposeful dramatic push-in zoom building visual intensity',
  'dolly-in': 'silky slow forward dolly-in revealing intricate focal detail',
  'dolly-out': 'contemplative slow pull-out unveiling broader cinematic context',
  'pan-right': 'measured smooth lateral pan right across the scene',
  'pan-left': 'fluid cinematic lateral pan left with parallax depth',
  'crane-up': 'majestic upward crane rise opening onto the full skyline',
};

const THEME_LIGHTING_MAP: Record<CinemaArtTheme, string> = {
  'obsidian-cyber-cyan': 'deep obsidian shadows, electric cyan volumetric rim lighting, crisp specular highlights',
  'emerald-aurora-grid': 'clean emerald-gold sunrise illumination, glowing turquoise power accents, crisp atmospheric clarity',
  'imperial-ink-gold': 'warm imperial amber chiaroscuro lighting, drifting golden dust motes, classical ink-wash depth',
  'crimson-dossier-noir': 'tense crimson-obsidian noir lighting, stark directional spotlight beams, cold steel reflections',
  'cobalt-orbital-violet': 'deep cobalt starlight, luminous violet-blue atmospheric rim glow, high-contrast cosmic clarity',
  'amber-industrial-steel': 'moody overcast steel-gray atmosphere accented by warm sodium-vapor amber highlights',
};

const CAMERA_MOTION_SEQUENCE: CameraMotion[] = [
  'dramatic-zoom',
  'pan-right',
  'dolly-in',
  'pan-left',
  'crane-up',
  'dolly-out',
  'dolly-in',
  'dramatic-zoom',
  'pan-left',
  'crane-up',
  'pan-right',
  'dolly-out',
];

/**
 * 在自然逗号/冒号边界处将超长单句拆成 2 个均衡、语义完整的分镜口播（绝不拆 54.9%、DeepSeek-V4.1 等原子词，也绝不把“说到底”留在句尾）
 */
function splitLongSentenceAtNaturalBreak(sentence: string): [string, string] | null {
  const clean = sentence.trim();
  if (clean.length < 42) return null;

  const breakIndices: number[] = [];
  let quoteDepth = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (/[「『“《（(]/.test(ch)) {
      quoteDepth++;
      continue;
    }
    if (/[」』”》）)]/.test(ch)) {
      quoteDepth = Math.max(0, quoteDepth - 1);
      continue;
    }
    if (quoteDepth > 0) continue;
    const prev = i > 0 ? clean[i - 1] : '';
    const next = i + 1 < clean.length ? clean[i + 1] : '';
    const isCjkBreak = /[，；：]/.test(ch);
    const isSafeComma = ch === ',' && !(/\d/.test(prev) && /\d/.test(next));
    if (isCjkBreak || isSafeComma) {
      breakIndices.push(i);
    }
  }
  if (breakIndices.length === 0) return null;

  const target = clean.length * 0.5;
  const strictForbiddenTail =
    /(?:说到底|其实|换句话说|简单来说|也就是说|更进一步看|随着[^，]{1,14}|围绕[^，]{1,18}|之前|之后|因为|虽然|尽管|不仅|而且)$/;
  const minimalForbiddenTail =
    /(?:说到底|其实|换句话说|简单来说|也就是说|因为|虽然|尽管|不仅|而且|围绕|关于)$/;

  let bestIdx = -1;
  let bestScore = -Infinity;
  for (const idx of breakIndices) {
    const leftRaw = clean.slice(0, idx).trim();
    const rightRaw = clean.slice(idx + 1).trim();
    const leftLen = leftRaw.length;
    const rightLen = rightRaw.length;
    if (leftLen < 12 || rightLen < 14) continue;
    // 禁止在悬空过渡词/从句状语处切出残句（如 "...：说到底。" 或 "...升级之前。"）
    if (strictForbiddenTail.test(leftRaw)) {
      continue;
    }

    let score = -Math.abs(leftLen - target);
    // 优先在完整引导冒号处干净分镜（如 "回头把...串起来看，核心其实非常清晰：" + "说到底，..."）
    if (clean[idx] === '：' && leftLen >= 14) {
      score += 14;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  // 安全兜底：超长单句（>=48字）若全部被严格条件过滤，放宽至最小语义保护，杜绝 12~14 秒单镜拖沓
  if (bestIdx < 0 && clean.length >= 48) {
    for (const idx of breakIndices) {
      const leftRaw = clean.slice(0, idx).trim();
      const rightRaw = clean.slice(idx + 1).trim();
      const leftLen = leftRaw.length;
      const rightLen = rightRaw.length;
      if (leftLen < 10 || rightLen < 12) continue;
      if (minimalForbiddenTail.test(leftRaw)) continue;
      const score = -Math.abs(leftLen - target) + (clean[idx] === '：' ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
  }
  if (bestIdx < 0) return null;

  let left = clean.slice(0, bestIdx).trim();
  const right = clean.slice(bestIdx + 1).trim();
  if (left.length < 10 || right.length < 12) return null;
  if (!/[。！？!?]$/.test(left)) left += '。';
  return [left, right];
}

function splitChunkToTargetLength(text: string, maxLen = 46, depth = 0): string[] {
  if (text.length <= maxLen || depth >= 2) return [text];
  const pair = splitLongSentenceAtNaturalBreak(text);
  if (!pair) return [text];
  return [
    ...splitChunkToTargetLength(pair[0], maxLen, depth + 1),
    ...splitChunkToTargetLength(pair[1], maxLen, depth + 1),
  ];
}

/**
 * 将长叙事章节自动精分为黄金节奏分镜（每镜 4.5~8.5 秒 / 20~44 字），
 * 让 2~3 分钟视频拥有 16~24 个紧凑镜头切换，彻底消除 15 秒不换画面的单调感，
 * 同时 100% 保持原有完整叙事连贯度与唯一中心思想！
 */
export function expandBeatsIntoCrispShots(
  beats: RawBeatSpec[],
  maxCharsPerShot = 44
): RawBeatSpec[] {
  const expanded: RawBeatSpec[] = [];

  for (let beatIdx = 0; beatIdx < beats.length; beatIdx++) {
    const beat = beats[beatIdx];
    const isFinalOutro = beatIdx === beats.length - 1;
    const cleanNarration = normalizeSubtitleDisplayText(beat.narration);
    // 50 字以内末镜互动保持完整；超过 50 字则按意群精分为「情境铺垫 + 互动提问与评论区呼唤」，避免单镜拖长超过 11 秒
    if (cleanNarration.length <= maxCharsPerShot || (isFinalOutro && cleanNarration.length <= 50)) {
      expanded.push({ ...beat, narration: cleanNarration });
      continue;
    }

    const rawSentences = splitIntoCompleteSentences(cleanNarration);
    // 先将末尾极短互动收尾句（如 "评论区聊聊。" / "评论区说说。"）并入前一句，绝不单独切出孤立碎镜
    const sentences: string[] = [];
    for (const s of rawSentences) {
      if (sentences.length > 0 && s.length <= 12 && /评论区|聊聊|说说|留言|看法/.test(s)) {
        sentences[sentences.length - 1] += s;
      } else {
        sentences.push(s);
      }
    }
    let chunks: string[] = [];

    if (sentences.length >= 2) {
      let buf = '';
      for (const sent of sentences) {
        const cand = buf ? `${buf}${sent}` : sent;
        if (!buf) {
          buf = sent;
        } else if (cand.length <= maxCharsPerShot) {
          buf = cand;
        } else if (buf.length < 14 && cand.length <= maxCharsPerShot + 10) {
          buf = cand;
        } else {
          chunks.push(buf);
          buf = sent;
        }
      }
      if (buf) {
        if (chunks.length > 0 && buf.length < 14 && chunks[chunks.length - 1].length + buf.length <= maxCharsPerShot + 12) {
          chunks[chunks.length - 1] += buf;
        } else {
          chunks.push(buf);
        }
      }
    } else {
      chunks = [cleanNarration];
    }

    // 递归精切（最多 2 层）：确保每个单镜都严格落在 4.5~9.5 秒黄金切镜区间
    const refined: string[] = [];
    for (const c of chunks) {
      refined.push(...splitChunkToTargetLength(c, 46, 0));
    }

    const baseChapterName = beat.chapterTitle.replace(/^\d+\s*[·.]\s*/, '').trim() || '深度推进';
    refined.forEach((chunk, subIdx) => {
      const cleanedClause = chunk
        .replace(/^(?:表面上看|可把时间线|更进一步看|而这种变化|把对比摆在台面上|顺着这个思路|顺着这条现实脉络|回头把今天关于[^，,：:]{1,18}的整件事从头到尾串起来看)[，,：:]?/, '')
        .split(/[，,：:。！？!?]/)[0]
        .trim();
      const subHeadline =
        cleanedClause.length >= 4 && cleanedClause.length <= 14
          ? cleanedClause
          : beat.impactHeadline || baseChapterName;
      expanded.push({
        chapterTitle: subIdx === 0 ? baseChapterName : `${baseChapterName} · 深化`,
        narration: chunk,
        impactHeadline: subIdx === 0 ? beat.impactHeadline : subHeadline,
        dataHighlight: subIdx === 0 ? beat.dataHighlight : undefined,
      });
    });
  }

  // 重新赋予清晰连续的 01..NN 镜头章节编号
  return expanded.map((item, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const titleBody = item.chapterTitle.replace(/^\d+\s*[·.]\s*/, '').trim();
    return {
      ...item,
      chapterTitle: `${num} · ${titleBody}`,
    };
  });
}

/**
 * 为每一个分镜精挑细选专属的：
 * 1. 强语义匹配的实拍素材检索词（videoKeywords，精准命中 Mixkit/NASA/Wikimedia）
 * 2. 电影摄影指导级画面提示词（imagePrompt：景别 + 本镜具体视觉主体 + 艺术光影配色 + 镜头规格 + 运镜方式）
 */
export function craftMasterShotDirectives(params: {
  narration: string;
  chapterTitle: string;
  shotIndex: number;
  totalShots: number;
  dossier: TopicDossier;
  artTheme: CinemaArtTheme;
  cameraMotion: CameraMotion;
  batchNumber: number;
}): { videoKeywords: string[]; imagePrompt: string } {
  const { narration, shotIndex, dossier, artTheme, cameraMotion, batchNumber } = params;
  const combinedShotContext = `${narration} ${dossier.cleanTopic}`;

  // 1. 优先匹配当前分镜口播自身触发的画面意象集群，并防止核电/历史罪证等高专属性题材被泛化关键词串味
  const isNuclearContext = /核电|核机组|华龙一号|安全壳|反应堆|核能/.test(combinedShotContext);
  const mentionsWindSolarInShot = /风电|光伏|风光|太阳能/.test(narration);
  const isHistoricalAtrocityContext = /731|侵略|教科书|靖国|罪证|罪行|军国主义/.test(combinedShotContext);

  const filterClusters = (list: VisualCluster[]): VisualCluster[] => {
    let filtered = list;
    // 历史赛道无条件剔除现代摩天楼/服务器/工厂/金融街/高铁集群，确保落回古建与山水意象
    if (dossier.pillar === 'huaxia-history') {
      filtered = filtered.filter(
        (c) =>
          !c.keywords.includes('city') &&
          !c.keywords.includes('server') &&
          !c.keywords.includes('new-york') &&
          !c.keywords.includes('factory') &&
          !c.keywords.includes('train')
      );
    }
    if (isNuclearContext && !mentionsWindSolarInShot) {
      const noSolar = filtered.filter((c) => !c.keywords.includes('solar'));
      if (noSolar.length > 0) filtered = noSolar;
    }
    if (isHistoricalAtrocityContext) {
      const atrocity = filtered.filter((c) => c.keywords.includes('rain') || c.keywords.includes('ocean'));
      if (atrocity.length > 0) filtered = atrocity;
    }
    return filtered;
  };

  const directHits = filterClusters(VISUAL_CLUSTERS.filter((c) => c.pattern.test(narration)));
  const topicHits =
    directHits.length > 0
      ? directHits
      : filterClusters(VISUAL_CLUSTERS.filter((c) => c.pattern.test(combinedShotContext)));
  const chosenCluster =
    topicHits.length > 0 ? topicHits[(shotIndex + Math.max(0, batchNumber - 1)) % topicHits.length] : null;

  const fallbackPool =
    dossier.pillar === 'huaxia-history'
      ? ['chinese', 'temple', 'mountains', 'river', 'waterfall', 'clouds', 'sunset', 'forest']
      : dossier.keywords.length >= 4
      ? dossier.keywords
      : dossier.pillar === 'west-insight'
      ? ['city', 'night', 'rain', 'office', 'industrial', 'street']
      : ['technology', 'server', 'aerial', 'city', 'light', 'future'];

  const mergedKws = [
    ...(chosenCluster ? chosenCluster.keywords : []),
    ...fallbackPool,
  ].filter((v, i, arr) => arr.indexOf(v) === i);

  // 按分镜序号错位轮转首选关键词，保证相邻实拍镜头视觉不撞车
  const offset = (shotIndex + Math.max(0, batchNumber - 1)) % Math.max(1, mergedKws.length);
  const videoKeywords = [
    mergedKws[offset],
    mergedKws[(offset + 1) % mergedKws.length],
    mergedKws[(offset + 2) % mergedKws.length],
    mergedKws[(offset + 3) % mergedKws.length],
  ].filter((v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i);

  // 2. 生成电影摄影指导级 imagePrompt（精确绑定本镜叙事、景别、光影与运镜）
  const framing = SHOT_FRAMING_CYCLE[shotIndex % SHOT_FRAMING_CYCLE.length];
  const lighting = THEME_LIGHTING_MAP[artTheme];
  const motionDesc = CAMERA_MOTION_PROMPT_MAP[cameraMotion];
  const shotMetricMatch = narration.match(
    /\d+(?:\.\d+)?\s*(?:%|％|Token\/s|MW|GW|万亿千瓦时|亿千瓦时|亿美元|亿元|万吨|倍|年|张)/i
  );
  const shotMetric = shotMetricMatch?.[0] || dossier.primaryMetric?.value;

  const subjectVisual = chosenCluster
    ? chosenCluster.subjectScene(dossier.subject, shotMetric)
    : dossier.pillar === 'huaxia-history'
    ? `evocative historical cinema tableau of ${dossier.subject} amidst misty classical Chinese architecture and dramatic mountain light`
    : dossier.pillar === 'west-insight'
    ? `gritty investigative documentary scene examining ${dossier.subject} with stark architectural contrast and realistic urban atmosphere`
    : `high-tech cinematic documentary scene showcasing ${dossier.subject}${shotMetric ? ` achieving ${shotMetric}` : ''} in a sleek engineering environment`;

  const imagePrompt = [
    `${framing.scale} of ${subjectVisual}`,
    lighting,
    framing.lens,
    motionDesc,
    '8K cinema documentary realism, ultra-sharp editorial composition, zero embedded text',
  ].join(', ');

  return { videoKeywords, imagePrompt };
}

export function getBalancedCameraMotion(shotIndex: number): CameraMotion {
  return CAMERA_MOTION_SEQUENCE[shotIndex % CAMERA_MOTION_SEQUENCE.length];
}

/**
 * 同步对 LLM 生成的镜头做精编兜底：若存在超过 50 字的过长单镜自动精分，并补全摄影级 imagePrompt
 */
export function refineLlmScenesPacingAndPrompts(
  scenes: SceneItem[],
  dossier: TopicDossier,
  artTheme: CinemaArtTheme,
  batchNumber: number
): SceneItem[] {
  const needsSplit = scenes.some((s) => s.narration.length > 52) || scenes.length < 14;
  const rawBeats: RawBeatSpec[] = scenes.map((s) => ({
    chapterTitle: s.chapterTitle,
    narration: s.narration,
    impactHeadline: s.impactHeadline || makeSafeShortTitle(s.chapterTitle, 10),
    dataHighlight: s.dataHighlight,
  }));
  const paced = needsSplit ? expandBeatsIntoCrispShots(rawBeats, 46) : rawBeats;

  return paced.map((beat, idx) => {
    const orig = scenes[Math.min(idx, scenes.length - 1)];
    const cameraMotion = getBalancedCameraMotion(idx);
    const directives = craftMasterShotDirectives({
      narration: beat.narration,
      chapterTitle: beat.chapterTitle,
      shotIndex: idx,
      totalShots: paced.length,
      dossier,
      artTheme,
      cameraMotion,
      batchNumber,
    });
    const hasRichPrompt = Boolean(orig?.imagePrompt && orig.imagePrompt.length >= 65 && !orig.imagePrompt.includes('cinematic documentary shot'));
    return {
      ...orig,
      id: `shot-${idx + 1}`,
      chapterTitle: beat.chapterTitle,
      narration: beat.narration,
      subtitleText: beat.narration,
      impactHeadline: beat.impactHeadline,
      dataHighlight: beat.dataHighlight,
      videoKeywords:
        orig?.videoKeywords && orig.videoKeywords.length >= 3 && !needsSplit
          ? orig.videoKeywords
          : directives.videoKeywords,
      imagePrompt: hasRichPrompt && !needsSplit ? orig.imagePrompt : directives.imagePrompt,
      cameraMotion,
      durationInSeconds: Math.max(3.8, Number((beat.narration.length / 4.8).toFixed(2))),
    };
  });
}
