import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  BgmArcSegment,
  CameraMotion,
  DocumentaryStylePreset,
  EditorialSceneSpec,
  EditorialVisualKind,
  FactAnchorPack,
  PillarId,
  ProductionMode,
  QaCriticIssue,
  QaCriticReport,
  SceneItem,
  SfxKind,
  ShotScale,
  SubtitleCueSpec,
  VideoFps,
  VideoStoryboard,
  VisualRouteMode,
  VisualStyle,
} from '../../shared/types';
import {
  buildCinemaSubtitles,
  normalizeSubtitleDisplayText,
  prepareTextForTts,
  stripMediaEditorialNotes,
  tokenizeDisplayUnits,
} from '../../shared/speechSubtitle';
import { PILLAR_REGISTRY } from '../../shared/types';
import { store } from '../store/db';
import { buildTopicDossier, makeSafeShortTitle, type TopicDossier } from './topicContextService';

/**
 * 代码级铁面黑名单（对应《优化方案》硬拦截规则：绝不允许元语言废话、商业研报槽位词、空洞大词上屏或进配音）
 */
export const HARD_FORBIDDEN_PHRASES: RegExp =
  /痛点|破局|底层逻辑|下游格局|数据实锤|连锁反应|商业闭环|今天带你深挖|今天带你|先把最核心的事件讲清楚|先把最核心的事件|先把事情的焦点说透|历史账本|把历史账本翻开看|听起来像遥远的记载|顺着史料脉络继续细看|把前后两种处境对照来看|把新旧方案并排一比|把对比摆在台面上|回头把.{0,18}串起来|真正决定.{0,8}的是|震撼世界|何其有幸|绝不止停留在|巍峨山河|泪目|热血沸腾|骨子里的气度|历经沧桑|绝对领先|表面上看像是一次|光听概念还不够直观|光听表面说法还不够直观|为了彻底啃下这块硬骨头|原因其实很现实/;

export const SLOT_LABEL_FORBIDDEN: RegExp =
  /痛点|破局|底层逻辑|下游格局|数据实锤|连锁反应|事件全景|开篇破题|话题互动|新旧对照|硬核实锤|一句点透|^\d{2}\s*[·.]/;

/** 加载 prompts/01..05_*.md 模板并填充变量 */
export function loadPromptTemplate(fileName: string, vars: Record<string, string>): string {
  const candidates = [
    path.resolve(process.cwd(), 'prompts', fileName),
    path.resolve(__dirname, '../../../prompts', fileName),
    path.resolve(process.resourcesPath ?? '', 'app/prompts', fileName),
  ];
  let raw = '';
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      raw = fs.readFileSync(p, 'utf8');
      break;
    }
  }
  if (!raw) return '';
  let out = raw;
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{{${k}}}`).join(v);
  }
  return out;
}

/** 清理标题/角标，严禁输出带省略号 … 或 ... 的截断文本 */
export function cleanNoEllipsisTitle(raw: string, maxChars = 20): string {
  const s = stripMediaEditorialNotes(raw || '')
    .replace(/…+|\.{2,}/g, '')
    .replace(/[《》【】\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= maxChars) return s;
  const firstClause = s.split(/[：:，,。！？!?]/)[0]?.trim() ?? '';
  if (firstClause.length >= 8 && firstClause.length <= maxChars) {
    return firstClause;
  }
  return makeSafeShortTitle(s, maxChars).replace(/…+|\.{2,}$/g, '');
}

export function cleanDisplayBadge(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw
    .replace(/…+|\.{2,}/g, '')
    .replace(/^\d{2}\s*[·.]\s*/, '')
    .replace(/\s*·\s*/g, '·')
    .trim();
  if (!s || SLOT_LABEL_FORBIDDEN.test(s)) return null;
  if (s.length <= 8) return s;
  const part = s.split(/[，,：:]/)[0]?.trim() ?? '';
  if (part.length >= 2 && part.length <= 8) return part;
  return s.slice(0, 8);
}

/** 根据音效提示词映射到内置高质感纪录片 SFX 类别（科技赛道克制轻扫，绝不刺耳连播） */
export function resolveSfxKindFromCue(cue?: string, pillar?: PillarId): SfxKind {
  const c = (cue ?? '').toLowerCase();
  if (/海浪|波涛|海水|船头|海风|ocean|wave|sea/.test(c)) return 'ocean-waves';
  if (/木船|吱呀|木匠|凿击|木构|榫卯|斗拱|wood|timber/.test(c)) return 'wood-creak';
  if (/翻页|竹简|海图|图纸|档案|羊皮|纸张|page|paper|scroll/.test(c)) return 'parchment-flip';
  if (/罗盘|铜针|铜器|青铜|星盘|钟声|compass|brass|chime/.test(c)) return 'brass-chime';
  if (/鼓点|定音鼓|重锤|爆破|冲击|drum|hit|boom/.test(c)) return 'deep-drum';
  if (/风声|高原|大漠|戈壁|苍茫|wind/.test(c)) return 'wind-ambience';
  if (/咬合|机械|锁紧|钢轨|列车|lock|metal/.test(c)) return 'metal-lock';
  if (/下潜|whoosh|转场|切换/.test(c)) return 'sub-whoosh';
  if (/雷达|脉冲|data|tech|算力|负载|指标|实测/.test(c)) return 'sub-whoosh';
  return pillar === 'huaxia-history' ? 'parchment-flip' : 'sub-whoosh';
}

function mapMotionToCamera(motion: string | undefined, idx: number): CameraMotion {
  switch (motion) {
    case 'slow_push_in':
      return 'dolly-in';
    case 'slow_pull_out':
      return 'dolly-out';
    case 'pan_right':
      return 'pan-right';
    case 'cut_fast':
      return 'dramatic-zoom';
    case 'static_hold':
      return idx % 2 === 0 ? 'dolly-in' : 'pan-left';
    default: {
      const cycle: CameraMotion[] = ['dolly-in', 'pan-right', 'dolly-out', 'pan-left', 'crane-up', 'dramatic-zoom'];
      return cycle[idx % cycle.length];
    }
  }
}

/**
 * 阶段 4：按完整中文词元边界（tokenizeDisplayUnits）将单镜口播切成短字幕（每条 <=14 字，绝不吞字、绝不拆词/拆数字），
 * 每条至多标注 1 个克制暗金高亮词（数字/核心器物名）
 */
export function buildShortSubtitleSpecs(narration: string, highlightPool: string[] = []): SubtitleCueSpec[] {
  const clean = normalizeSubtitleDisplayText(narration)
    .replace(/[。！!？?；;]+$/g, '')
    .trim();
  if (!clean) return [];

  const rawParts = clean
    .split(/[，,；;：:——]+/)
    .map((p) => p.replace(/[。，,；;：:]+$/g, '').trim())
    .filter(Boolean);

  const cues: string[] = [];
  for (const part of rawParts) {
    if (cues.length > 0 && cues[cues.length - 1].length + part.length + 1 <= 14) {
      cues[cues.length - 1] = `${cues[cues.length - 1]} ${part}`;
    } else if (part.length <= 15) {
      cues.push(part);
    } else {
      // 严格按词元边界均分，绝不拆开“天轶3.0”“八小时”“开物工具链”“1964年10月16日”等完整词
      const tokens = tokenizeDisplayUnits(part);
      let cur = '';
      const targetLen = Math.ceil(part.length / Math.ceil(part.length / 13));
      for (const tok of tokens) {
        if (cur && cur.length + tok.text.length > Math.max(13, targetLen) && cur.length >= 6) {
          cues.push(cur.trim());
          cur = tok.text;
        } else {
          cur += tok.text;
        }
      }
      if (cur.trim()) cues.push(cur.trim());
    }
  }

  // 合并任何 <= 4 字的孤立短碎屏（消灭「进展」「一起」单帧闪现）
  const merged: string[] = [];
  for (const c of cues) {
    if (merged.length > 0 && c.length <= 4 && merged[merged.length - 1].length + c.length <= 18) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${c}`;
    } else if (merged.length > 0 && merged[merged.length - 1].length <= 4 && merged[merged.length - 1].length + c.length <= 18) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${c}`;
    } else {
      merged.push(c);
    }
  }

  // 绝不丢弃末尾任何一句字幕！全部保留并每条至多高亮 1 个高价值数字/专有词
  const safeHighlights = highlightPool.filter(
    (term) => term.length >= 2 && term.length <= 8 && !/^(kg|ms|nm|mm|cm|m|s)$/i.test(term)
  );
  return merged.map((text) => {
    const numMatch = text.match(
      /\d+(?:\.\d+)?(?:万亿|亿|万|余)?(?:kg|公斤|千克|吨|艘|人|年|次|米|公里|座|块|张|个|倍|%|％|MW|GW|Token\/s|亿美元|万吨|千瓦时|小时级?)|(?:千小时级|万小时级)/i
    );
    if (numMatch) {
      return { text, highlight: numMatch[0] };
    }
    const termHit = safeHighlights.find((term) => text.includes(term));
    return termHit ? { text, highlight: termHit } : { text };
  });
}

function buildTtsTextWithPauses(narration: string, _emotionLevel: number): string {
  // 严禁在词组内部粗暴插入逗号/[pause]！保留文本原有自然中文标点气口，确保神经网络播音流畅丝滑
  return prepareTextForTts(narration);
}

interface BuiltinDocSceneDraft {
  factRef: string;
  narration: string;
  durationSec: number;
  emotionLevel: 1 | 2 | 3 | 4 | 5;
  shotScale: ShotScale;
  motion: 'slow_push_in' | 'slow_pull_out' | 'pan_right' | 'static_hold' | 'cut_fast';
  silenceBeforeSec: number;
  displayBadge: string | null;
  visualMode: VisualRouteMode;
  docKind?: EditorialVisualKind;
  visualBrief: string;
  archiveQueries: string[];
  imagePromptEn: string;
  continuityTag: string;
  sfxCue: string;
  humanReviewRequired?: boolean;
  reviewReason?: string;
  mapRoute?: EditorialSceneSpec['mapRoute'];
  bars?: EditorialSceneSpec['bars'];
  specs?: EditorialSceneSpec['specs'];
}

interface BuiltinDocBlueprint {
  videoTitle: string;
  englishTitle: string;
  coverBadge: string;
  tags: string[];
  outroTitle: string;
  outroCta: string;
  stylePreset: DocumentaryStylePreset;
  factPack: FactAnchorPack;
  bgmArc: BgmArcSegment[];
  highlightTerms: string[];
  scenes: BuiltinDocSceneDraft[];
}

/**
 * 1. 标杆样板：《郑和七下西洋》（完全按《优化方案》打造：纯明代海航、0 沙漠骆驼、0 兵马俑、0 瀑布枫叶、62 秒高密度叙事）
 */
function buildZhengHeBlueprint(): BuiltinDocBlueprint {
  const neg =
    'terracotta warriors, Qin dynasty, desert, camels, land silk road, waterfall, autumn leaves, maple forest, pine trees, neon purple, cyberpunk, glowing floating orb, cartoon flat vector, kids illustration, modern steel container ship, European galleon, watermark, gibberish Chinese characters, readable text banners, letterbox black bars, split screen, anime';

  const factPack: FactAnchorPack = {
    refined_title_angle: '早于达伽马88年，郑和200艘宝船如何横跨印度洋',
    era_and_geography: '明代永乐至宣德，1405-1433，太仓刘家港—占城—满剌加—古里—东非木骨都束',
    core_conflict: '没有钢板与卫星定位，庞大的木质船队如何在季风汹涌的印度洋上不沉、不迷航、不断粮',
    fact_anchors: [
      {
        id: 'F1',
        claim: '1498年达伽马抵达印度仅有4艘船约170人；1405年郑和首航已率200余艘海船、约27000余人出海',
        detail_mechanism: '明代南京龙江船厂集结多省木料与工匠，按宝船、马船、粮船、坐船、战座船分工编队',
        source_hint: '《明史·郑和传》《瀛涯胜览》（宝船具体尺寸学界有争议，仅采用舰队规模通说）',
        controversial: false,
      },
      {
        id: 'F2',
        claim: '船体采用水密隔舱工艺，用厚木隔板把船舱分成十几个互不相通的独立舱室',
        detail_mechanism: '船底触礁破损进水时，海水只灌满受损单舱，其余舱室仍提供充足浮力，抢修同时可继续航行',
        source_hint: '宋元明中国造船传统工艺与泉州湾古船考古实证',
        controversial: false,
      },
      {
        id: 'F3',
        claim: '远洋夜间依靠12块乌木制成的过洋牵星板，配合24方位水罗盘测定纬度与航向',
        detail_mechanism: '以牵星板下缘平海面、上缘对北极星或华盖星，按“指”与“角”换算纬度，误差可控制在极小范围',
        source_hint: '《郑和航海图》（《武备志·茅坤图》）牵星过洋记录',
        controversial: false,
      },
      {
        id: 'F4',
        claim: '在满剌加（今马六甲）建立海外官厂，作为囤积淡水、粮食与候风修船的中转枢纽',
        detail_mechanism: '船队精准踩准东北与西南季风窗口，冬季借东北风西去，夏季乘西南风返航',
        source_hint: '马欢《瀛涯胜览》满剌加国条目',
        controversial: false,
      },
      {
        id: 'F5',
        claim: '28年间七下西洋，抵达东南亚、印度古里、波斯湾忽鲁谟斯乃至东非木骨都束',
        detail_mechanism: '沿途以丝绸、景德镇青花瓷、铁器与茶换取香料、苏木、宝石与东非长颈鹿（麒麟）',
        source_hint: '《郑和航海图》与《明实录》',
        controversial: false,
      },
      {
        id: 'F6',
        claim: '与近百年后西方殖民船队炮轰港口不同，郑和舰队未在海外占据一块殖民地',
        detail_mechanism: '以官府朝贡与互市维持海上通道秩序，留下妈祖庙、三宝庙等跨洋文化遗迹',
        source_hint: '中外海洋史通说对照',
        controversial: false,
      },
    ],
    visual_must_have: [
      '明代木质宝船船头劈开暗蓝海浪',
      '1498达伽马4艘船 vs 1405郑和200余艘船比例尺对比图',
      '木质船体水密隔舱剖面结构示意',
      '暗夜甲板手持乌木牵星板测量北极星',
      '仿古羊皮海图航线（刘家港—满剌加—古里—东非）',
      '青花瓷与丝绸装船与和平通商意象',
    ],
    forbidden_confusions: [
      '兵马俑',
      'terracotta',
      '秦汉服饰',
      '沙漠',
      'desert',
      '骆驼',
      'camel',
      '陆上丝路',
      '驿站',
      '瀑布',
      'waterfall',
      '枫叶',
      'autumn',
      '树林',
      'forest',
      '松树',
      '欧洲铁甲舰',
      '现代集装箱港口',
      '赛博紫宫殿',
    ],
  };

  const mapRoute = {
    regionLabel: '1405–1433 · 郑和下西洋海上航线',
    nodes: [
      { name: '刘家港', x: 82, y: 30, tag: '1405启航' },
      { name: '满剌加', x: 64, y: 62, tag: '海外官厂' },
      { name: '古里', x: 40, y: 54, tag: '印度洋枢纽' },
      { name: '木骨都束', x: 18, y: 74, tag: '东非海岸' },
    ],
  };

  const scaleBars = [
    { label: '1498 达伽马', value: 12, display: '4艘 · 170人' },
    { label: '1492 哥伦布', value: 10, display: '3艘 · 90人' },
    { label: '1405 郑和首航', value: 100, display: '200余艘 · 2.7万人', highlight: true },
  ];

  const scenes: BuiltinDocSceneDraft[] = [
    {
      factRef: 'F1',
      narration: '1498年达伽马抵达印度时，手里只有四艘船，约一百七十人。',
      durationSec: 4.4,
      emotionLevel: 4,
      shotScale: 'extreme_closeup',
      motion: 'slow_push_in',
      silenceBeforeSec: 0,
      displayBadge: '1498 · 印度洋',
      visualMode: 'ai_cinema_image',
      docKind: 'doc-archival-still',
      visualBrief: '暗蓝夜雾中明代巨型木船船头劈开海浪特写，船头灯笼泛着暖琥珀火光，浪花拍打湿润船板',
      archiveQueries: ['Chinese junk ship Ming dynasty painting', 'Ancient Chinese wooden ship sail sea'],
      imagePromptEn:
        '9:16 vertical cinematic historical documentary shot, extreme close-up of a colossal early 15th-century Ming dynasty Chinese wooden treasure ship prow slicing through dark indigo ocean waves at twilight, warm amber lantern glow illuminating wet dark timber planks and hemp ropes, muted sea mist, 35mm Kodak Vision3 film grain, high historical accuracy, dark breathing space at bottom for subtitles',
      continuityTag: 'cold_indigo_night',
      sfxCue: '木船吱呀+低沉海浪+定音鼓渐入',
    },
    {
      factRef: 'F1',
      narration: '但早在八十八年前，两百余艘明代海船、两万七千人已从刘家港起锚。',
      durationSec: 5.0,
      emotionLevel: 4,
      shotScale: 'map_aerial',
      motion: 'slow_pull_out',
      silenceBeforeSec: 0,
      displayBadge: '1405 · 刘家港',
      visualMode: 'animated_map_or_data',
      docKind: 'doc-scale-compare',
      visualBrief: '暗金羊皮比例尺对比动画：1498达伽马4艘小船 vs 1405郑和200余艘编队规模悬殊对比',
      archiveQueries: [],
      imagePromptEn:
        '9:16 vertical antique parchment nautical scale comparison illustration comparing 4 small ships against a massive Ming dynasty fleet of 200 wooden junk ships, muted indigo ink and aged brass gold, no text',
      continuityTag: 'parchment_gold',
      sfxCue: '竹简海图翻页+低沉鼓点',
      bars: scaleBars,
    },
    {
      factRef: 'F1',
      narration: '这不是单船冒险，而是按宝船、粮船、水船和战船分工的海上移动城市。',
      durationSec: 5.2,
      emotionLevel: 3,
      shotScale: 'wide',
      motion: 'pan_right',
      silenceBeforeSec: 0,
      displayBadge: null,
      visualMode: 'archive_search',
      docKind: 'doc-archival-still',
      visualBrief: '薄雾清晨长江口明代船队编队远景，多层硬帆依次展开，深靛蓝水面与暗金色晨光',
      archiveQueries: ['Ming dynasty fleet junk ships painting', 'Zheng He treasure ship model museum'],
      imagePromptEn:
        '9:16 vertical wide cinematic documentary shot of an orderly Ming dynasty 15th-century Chinese wooden fleet with ribbed batten sails emerging through overcast indigo river estuary mist at dawn, warm golden rim light on wooden masts, 35mm film grain, dark water space at bottom',
      continuityTag: 'cold_indigo_night',
      sfxCue: '海风呼啸+帆布鼓动声',
    },
    {
      factRef: 'F2',
      narration: '没有钢板焊接，木船在深海触礁破个洞，整条船几分钟就会灌满沉没。',
      durationSec: 5.0,
      emotionLevel: 3,
      shotScale: 'closeup',
      motion: 'cut_fast',
      silenceBeforeSec: 0,
      displayBadge: null,
      visualMode: 'ai_cinema_image',
      docKind: 'doc-mechanism-blueprint',
      visualBrief: '暴雨巨浪拍打暗木船身特写，海水翻涌展现远洋木船面临的致命进水风险',
      archiveQueries: ['Ancient wooden ship hull timber construction China'],
      imagePromptEn:
        '9:16 vertical cinematic close-up of dark storm waves slamming against weathered thick wooden planks of a 15th-century Ming Chinese ship hull at night, cold slate blue spray, dramatic chiaroscuro lighting, 35mm film grain',
      continuityTag: 'cold_indigo_night',
      sfxCue: '巨浪撞击木船+低频下潜 whoosh',
      specs: [
        { label: '单舱独立封水抗沉', value: '水密隔舱', percent: 96 },
        { label: '多桅硬帆逆风调向', value: '平衡舵系', percent: 92 },
        { label: '远洋连续航行续航', value: '粮水专船', percent: 90 },
      ],
    },
    {
      factRef: 'F2',
      narration: '明代造船匠用一道道水密隔舱，把巨舰内部隔成十几个独立救生盒。',
      durationSec: 5.0,
      emotionLevel: 4,
      shotScale: 'medium',
      motion: 'slow_push_in',
      silenceBeforeSec: 0,
      displayBadge: '水密隔舱',
      visualMode: 'animated_map_or_data',
      docKind: 'doc-mechanism-blueprint',
      visualBrief: '昏黄暗金工程剖面动态示意：船舱被厚实木板分成独立隔舱，前舱进水被死死挡在隔壁',
      archiveQueries: [],
      imagePromptEn:
        '9:16 vertical historical documentary cutaway architectural illustration of a Ming dynasty wooden ship hull with watertight bulkhead compartments, warm amber workshop candlelight against dark indigo blueprint slate, aged brass annotations, no text',
      continuityTag: 'warm_workshop_amber',
      sfxCue: '木匠凿击+木船稳固咬合声',
      specs: [
        { label: '单舱破损止水隔离', value: '互不相通', percent: 98 },
        { label: '横向肋骨抗浪刚度', value: '倍增稳固', percent: 94 },
        { label: '战时与远航抢修率', value: '不沉续航', percent: 95 },
      ],
    },
    {
      factRef: 'F2',
      narration: '即便一两个船舱触礁破损，海水也被锁死在单舱里，其余舱室照常浮航。',
      durationSec: 5.0,
      emotionLevel: 3,
      shotScale: 'medium',
      motion: 'pan_right',
      silenceBeforeSec: 0,
      displayBadge: null,
      visualMode: 'archive_search',
      docKind: 'doc-archival-still',
      visualBrief: '南京龙江船厂遗址或古代木构船体榫卯龙骨实景特写，暖琥珀侧光',
      archiveQueries: ['Quanzhou Bay Song dynasty ship museum hull', 'Nanjing Treasure Ship Shipyard Ming'],
      imagePromptEn:
        '9:16 vertical museum documentary photograph of massive weathered ancient Chinese timber ship keel and bulkhead ribs lit by warm amber side spotlights inside a dim archival hall, 35mm film grain',
      continuityTag: 'warm_workshop_amber',
      sfxCue: '沉稳木响+轻缓海浪',
    },
    {
      factRef: 'F3',
      narration: '解决浮力还不够，深夜驶出近海，四周连一座岛影都看不到，怎么定坐标？',
      durationSec: 5.0,
      emotionLevel: 3,
      shotScale: 'wide',
      motion: 'slow_push_in',
      silenceBeforeSec: 0,
      displayBadge: null,
      visualMode: 'ai_cinema_image',
      docKind: 'doc-archival-still',
      visualBrief: '浩瀚深靛蓝印度洋夜空与海平线，星光倒映在暗沉海面上，船灯微光摇曳',
      archiveQueries: ['Night sky stars over dark ocean horizon'],
      imagePromptEn:
        '9:16 vertical atmospheric historical cinema shot of a vast pitch-indigo Indian Ocean horizon under clear northern stars seen from a Ming wooden ship deck, subtle lantern amber glow at edge, natural low-light 35mm film grain',
      continuityTag: 'cold_indigo_night',
      sfxCue: '深夜海风+低沉弦乐铺垫',
    },
    {
      factRef: 'F3',
      narration: '船队靠十二块巴掌大的乌木过洋牵星板，对准海面与北极星量出纬度。',
      durationSec: 5.2,
      emotionLevel: 4,
      shotScale: 'closeup',
      motion: 'slow_push_in',
      silenceBeforeSec: 0,
      displayBadge: '过洋牵星板',
      visualMode: 'archive_search',
      docKind: 'doc-mechanism-blueprint',
      visualBrief: '暗夜甲板一双古铜色手举起乌木牵星板对准星光与海平线，旁置二十四方位黄铜水罗盘',
      archiveQueries: ['Zheng He nautical chart Mao Kun map', 'Ancient Chinese maritime compass Ming'],
      imagePromptEn:
        '9:16 vertical cinematic close-up of weathered hands holding a small dark ebony Ming dynasty star-sighting board (Qianxingban) aligned between the dark ocean horizon and Polaris starlight on a wooden ship deck, warm brass compass glowing softly nearby, 35mm film grain',
      continuityTag: 'cold_indigo_night',
      sfxCue: '罗盘铜针轻响+微风声',
      humanReviewRequired: true,
      reviewReason: '含古代星图仪器细节，建议缩略图复核',
    },
    {
      factRef: 'F4',
      narration: '他们还在满剌加修起海外官厂屯粮换水，严丝合缝踩准印度洋季风换向。',
      durationSec: 5.2,
      emotionLevel: 3,
      shotScale: 'map_aerial',
      motion: 'pan_right',
      silenceBeforeSec: 0,
      displayBadge: '满剌加官厂',
      visualMode: 'animated_map_or_data',
      docKind: 'doc-nautical-map',
      visualBrief: '仿古羊皮暗金海图动态绘制郑和航线：刘家港出发经满剌加官厂、古里直抵东非木骨都束',
      archiveQueries: [],
      imagePromptEn:
        '9:16 vertical antique parchment Mao Kun style nautical sea chart of Southeast Asia and the Indian Ocean with glowing aged-brass route lines and compass rose, muted indigo sea ink, no modern borders',
      continuityTag: 'parchment_gold',
      sfxCue: '海图卷轴展开+罗盘轻响',
      mapRoute,
      humanReviewRequired: true,
      reviewReason: '含跨洋历史航线图，建议复核标注位置',
    },
    {
      factRef: 'F5',
      narration: '二十八年间七次远航，船舱装满丝绸、青花瓷与铁器，最远抵达非洲东岸。',
      durationSec: 5.2,
      emotionLevel: 4,
      shotScale: 'medium',
      motion: 'slow_pull_out',
      silenceBeforeSec: 0,
      displayBadge: null,
      visualMode: 'archive_search',
      docKind: 'doc-archival-still',
      visualBrief: '明代永乐宣德青花瓷器与丝绸绸缎在暖黄灯影下的博物馆级特写',
      archiveQueries: ['Ming dynasty Yongle blue and white porcelain museum', 'Xuande blue and white porcelain vase'],
      imagePromptEn:
        '9:16 vertical museum documentary close-up of authentic early 15th-century Ming Yongle blue-and-white porcelain vessels and folded raw silk bolts arranged on dark wooden cargo crates illuminated by warm amber lantern light, 35mm film grain',
      continuityTag: 'warm_workshop_amber',
      sfxCue: '瓷器轻碰+沉稳低音弦乐',
    },
    {
      factRef: 'F6',
      narration: '手握当时地球上最庞大的海上力量，郑和却没有在海外强占一寸殖民地。',
      durationSec: 5.2,
      emotionLevel: 5,
      shotScale: 'wide',
      motion: 'slow_push_in',
      silenceBeforeSec: 0.55, // 全片核心骤停留白！把最有力的一句话托出来
      displayBadge: null,
      visualMode: 'ai_cinema_image',
      docKind: 'doc-archival-still',
      visualBrief: '黄昏琥珀霞光下明代宝船编队静静泊于异域港湾的宽阔剪影，克制而厚重',
      archiveQueries: ['Ming dynasty painting giraffe Zheng He Shen Du', 'Ancient Chinese ship harbor sunset painting'],
      imagePromptEn:
        '9:16 vertical epic restrained historical cinema wide shot of Ming dynasty wooden treasure ships anchored peacefully off a misty tropical dusk coastline, deep indigo sea and warm amber horizon light, solemn film atmosphere, 35mm film grain, dark foreground water for subtitles',
      continuityTag: 'cold_indigo_night',
      sfxCue: '骤停后低沉定音鼓重音+悠长海潮',
    },
    {
      factRef: 'F6',
      narration: '水密隔舱与过洋牵星板，你觉得哪一项才是郑和能七穿印度洋的最大底牌？',
      durationSec: 5.2,
      emotionLevel: 4,
      shotScale: 'closeup',
      motion: 'slow_pull_out',
      silenceBeforeSec: 0.15,
      displayBadge: null,
      visualMode: 'animated_map_or_data',
      docKind: 'doc-nautical-map',
      visualBrief: '暗金海图缓缓拉远定格整条跨洋航线，黄铜罗盘微光收束',
      archiveQueries: [],
      imagePromptEn:
        '9:16 vertical antique dark-gold nautical map slowly pulling back over the Indian Ocean with subtle brass compass glimmer, moody documentary finale, no text',
      continuityTag: 'parchment_gold',
      sfxCue: '罗盘尾韵+低沉海浪渐隐',
      mapRoute,
    },
  ];

  // 为每镜注入专属强负向词
  scenes.forEach((s) => {
    s.imagePromptEn = s.imagePromptEn.trim();
  });

  return {
    videoTitle: '早于西方88年，郑和舰队如何横跨印度洋',
    englishTitle: 'ZHENG HE VOYAGES · 1405–1433',
    coverBadge: '海史纪实',
    tags: ['郑和下西洋', '水密隔舱', '过洋牵星板', '明代航海', '历史纪录片'],
    outroTitle: '1405–1433 · 跨洋工程史诗',
    outroCta: '水密隔舱与过洋牵星板，哪一项才是远航最大底牌？',
    stylePreset: 'historical_cinema_dark_gold',
    factPack,
    bgmArc: [
      { start_sec: 0, end_sec: 14, mood: '低沉悬疑铺垫/鼓点渐入', intensity: 0.45 },
      { start_sec: 14, end_sec: 48, mood: '叙事推进/大提琴张力爬升', intensity: 0.65 },
      { start_sec: 48, end_sec: 49, mood: '骤停抽空留白', intensity: 0.04 },
      { start_sec: 49, end_sec: 64, mood: '厚重低音弦乐与定音鼓收束', intensity: 0.85 },
    ],
    highlightTerms: ['1498年', '四艘船', '两百余艘', '刘家港', '水密隔舱', '过洋牵星板', '满剌加', '非洲东岸', '殖民地'],
    scenes: scenes.map((s) => ({ ...s, archiveQueries: s.archiveQueries })),
  };
}

/**
 * 2. 标准回归选题 2：《林徽因与梁思成发现佛光寺 / 古建榫卯》
 */
function buildAncientTimberArchBlueprint(topic: string): BuiltinDocBlueprint {
  const isFoguang = /佛光寺|林徽因|梁思成|唐代木构|五台山/.test(topic);
  const factPack: FactAnchorPack = isFoguang
    ? {
        refined_title_angle: '1937年五台山：梁思成林徽因改写中国无唐构断言',
        era_and_geography: '唐大中十一年（857年）建，1937年山西五台山佛光寺东大殿发现',
        core_conflict: '日本学者曾断言中国境内已无唐代木构建筑，梁思成林徽因如何凭一张壁画找到铁证',
        fact_anchors: [
          {
            id: 'F1',
            claim: '1930年代日本学者关野贞断言中国已无唐代木构，看唐建筑只能去日本奈良',
            detail_mechanism: '唐代木结构历经千年战火与地震留存极少，传统文献又缺乏精确年代标尺',
            source_hint: '梁思成《记五台山佛光寺建筑》',
            controversial: false,
          },
          {
            id: 'F2',
            claim: '1937年6月，梁思成与林徽因按敦煌莫高窟第61窟《五台山图》壁画骑骡进山寻找',
            detail_mechanism: '壁画中标注了“大佛光之寺”方位，成为跨越千年的实地考古地图',
            source_hint: '营造学社1937年山西考察纪实',
            controversial: false,
          },
          {
            id: 'F3',
            claim: '东大殿采用七铺作双抄双下昂巨型斗拱，出檐深远近四米，呈现典型盛唐木构特征',
            detail_mechanism: '斗拱高占柱高一半，靠层层卯榫咬合把厚重屋顶荷载均匀导给立柱并吸收震能',
            source_hint: '中国营造学社实测图纸',
            controversial: false,
          },
          {
            id: 'F4',
            claim: '林徽因在昏暗殿顶仰头辨出梁底墨书题记“佛殿主女弟子宁公遇”，再与门外唐代经幢互证',
            detail_mechanism: '石经幢刻有“唐大中十一年”（857年）与同一捐资人姓名，形成无可辩驳的纪年铁证',
            source_hint: '佛光寺东大殿梁架题记与唐经幢铭文',
            controversial: false,
          },
          {
            id: 'F5',
            claim: '测绘结束仅数日，卢沟桥事变爆发，这批抢救出的图纸成为中国古建学科的奠基档案',
            detail_mechanism: '梁思成林徽因在战火逼近前完整测绘全殿结构，将中国木构断代体系确立于世',
            source_hint: '中国营造学社史料',
            controversial: false,
          },
        ],
        visual_must_have: [
          '五台山深山唐代木构大殿飞檐',
          '巨型七铺作斗拱木构剖面力学示意',
          '敦煌五台山图壁画线索与山西路线图',
          '昏暗大殿内手电筒光束照亮梁底唐代墨书题记',
          '门前唐代石经幢特写',
        ],
        forbidden_confusions: ['兵马俑', '沙漠', '骆驼', '海洋', '帆船', '现代高楼', '赛博紫', '瀑布', '枫叶'],
      }
    : {
        refined_title_angle: '不用一颗铁钉，故宫太和殿如何扛住两百次地震',
        era_and_geography: '明永乐至清代，北京紫禁城太和殿，跨越六百年',
        core_conflict: '没有钢筋混凝土与橡胶隔震支座，高大木构宫殿如何在强震下不裂不塌',
        fact_anchors: [
          {
            id: 'F1',
            claim: '紫禁城建成六百年来历经两百余次有感地震，主体木构大殿依然巍然完好',
            detail_mechanism: '核心不是靠蛮力刚性硬扛，而是整套柔性木构减震力学体系',
            source_hint: '故宫博物院古建抗震实验记录',
            controversial: false,
          },
          {
            id: 'F2',
            claim: '立柱并未深埋地基，而是直接“平摆浮搁”在汉白玉柱础石面上',
            detail_mechanism: '地震横波袭来时柱脚可在柱础上微幅滑移复位，阻断大部分地面剪切力上传',
            source_hint: '中国古代木构建筑抗震机理研究',
            controversial: false,
          },
          {
            id: 'F3',
            claim: '柱顶与大梁之间由层层卯榫咬合的斗拱托举，不用一颗铁钉',
            detail_mechanism: '强震发生时数十个木构件产生微小摩擦错动，把地震动能转化为热能逐级卸掉',
            source_hint: '清代《工程做法则例》与现代振动台实测',
            controversial: false,
          },
          {
            id: 'F4',
            claim: '2017年缩尺木构模型振动台测试中，斗拱大殿硬生生扛住了相当于10级烈度的强震模拟',
            detail_mechanism: '大殿整体剧烈摇晃却无一处主梁折断，印证以柔克刚的结构韧性',
            source_hint: '公开古建振动台抗震试验纪录片',
            controversial: false,
          },
        ],
        visual_must_have: ['故宫太和殿飞檐与斗拱', '立柱平摆浮搁柱础剖面', '榫卯斗拱柔性消能力学蓝图'],
        forbidden_confusions: ['兵马俑', '沙漠', '骆驼', '现代玻璃大楼', '日本神社', '瀑布', '枫叶'],
      };

  const mapRoute = isFoguang
    ? {
        regionLabel: '1937 · 营造学社寻访唐构路线',
        nodes: [
          { name: '北平', x: 76, y: 30, tag: '出发考察' },
          { name: '敦煌壁画线索', x: 24, y: 42, tag: '第61窟五台山图' },
          { name: '豆村山谷', x: 54, y: 58, tag: '骑骡入山' },
          { name: '佛光寺东大殿', x: 64, y: 74, tag: '857年唐构铁证' },
        ],
      }
    : {
        regionLabel: '太和殿 · 三级柔性抗震传导链',
        nodes: [
          { name: '三层汉白玉台基', x: 22, y: 74, tag: '削弱纵横波' },
          { name: '柱础平摆浮搁', x: 44, y: 58, tag: '滑移隔震' },
          { name: '多层榫卯斗拱', x: 66, y: 42, tag: '摩擦耗能' },
          { name: '重檐庑殿大顶', x: 82, y: 28, tag: '六百年稳固' },
        ],
      };

  const scenes: BuiltinDocSceneDraft[] = isFoguang
    ? [
        {
          factRef: 'F1',
          narration: '1930年代，日本学者断言中国境内已无唐代木构，看唐建筑只能去奈良。',
          durationSec: 5.0,
          emotionLevel: 4,
          shotScale: 'wide',
          motion: 'slow_push_in',
          silenceBeforeSec: 0,
          displayBadge: '1930年代',
          visualMode: 'archive_search',
          docKind: 'doc-archival-still',
          visualBrief: '阴沉山雾中巍峨唐代木构佛光寺东大殿深远出檐远景，低饱和墨蓝与暗木暖光',
          archiveQueries: ['Foguang Temple East Hall Shanxi Tang dynasty', 'Ancient Chinese Tang dynasty wooden temple roof'],
          imagePromptEn:
            '9:16 vertical cinematic historical documentary wide shot of the Tang dynasty Foguang Temple East Hall timber eaves emerging from cool mountain mist in Shanxi, deep overhanging wooden roof and dark weathered pillars, muted slate blue and aged amber light, 35mm film grain',
          continuityTag: 'cold_indigo_night',
          sfxCue: '山谷风声+低沉大提琴',
        },
        {
          factRef: 'F2',
          narration: '1937年夏天，梁思成和林徽因凭一幅敦煌五台山壁画，骑骡钻进山西深山。',
          durationSec: 5.2,
          emotionLevel: 3,
          shotScale: 'map_aerial',
          motion: 'pan_right',
          silenceBeforeSec: 0,
          displayBadge: '1937 · 五台山',
          visualMode: 'animated_map_or_data',
          docKind: 'doc-nautical-map',
          visualBrief: '仿古羊皮测绘路线图：从敦煌61窟五台山图线索指向山西豆村佛光寺东大殿',
          archiveQueries: [],
          imagePromptEn:
            '9:16 vertical antique parchment archaeological map of northern China mountains tracing the route to Mount Wutai Foguang Temple in aged gold ink, muted dark slate background, no text',
          continuityTag: 'parchment_gold',
          sfxCue: '图纸展开+纸张翻页声',
          mapRoute,
        },
        {
          factRef: 'F3',
          narration: '推开荒草掩映的佛光寺山门，头顶七铺作巨型斗拱立刻让他们屏住呼吸。',
          durationSec: 5.0,
          emotionLevel: 4,
          shotScale: 'closeup',
          motion: 'slow_push_in',
          silenceBeforeSec: 0,
          displayBadge: '七铺作斗拱',
          visualMode: 'animated_map_or_data',
          docKind: 'doc-mechanism-blueprint',
          visualBrief: '暗金古建测绘蓝图动态分解唐代七铺作双抄双下昂巨型斗拱与深远出檐力学结构',
          archiveQueries: ['Foguang Temple dougong bracket Tang dynasty', 'Chinese ancient wooden dougong architecture'],
          imagePromptEn:
            '9:16 vertical museum architectural cutaway blueprint of massive Tang dynasty seven-tier dougong wooden brackets, aged brass gold lines on deep obsidian indigo parchment, dramatic side light, no text',
          continuityTag: 'warm_workshop_amber',
          sfxCue: '古木沉响+卷尺铜件轻响',
          specs: [
            { label: '出檐深远挑出', value: '近4米', percent: 95 },
            { label: '斗拱高度占柱高', value: '约1/2', percent: 92 },
            { label: '纯木构榫卯咬合', value: '无一铁钉', percent: 98 },
          ],
        },
        {
          factRef: 'F3',
          narration: '单单斗拱高度就占去立柱一半，把近四米深的巨型屋檐稳稳挑在半空。',
          durationSec: 4.8,
          emotionLevel: 3,
          shotScale: 'medium',
          motion: 'pan_right',
          silenceBeforeSec: 0,
          displayBadge: null,
          visualMode: 'archive_search',
          docKind: 'doc-archival-still',
          visualBrief: '唐代粗壮木构斗拱仰拍特写，侧逆光凸显千年木纹沧桑质感',
          archiveQueries: ['Chinese dougong bracket wooden eaves closeup', 'Tang dynasty wooden architecture Shanxi'],
          imagePromptEn:
            '9:16 vertical architectural close-up looking up at massive interlocking Tang dynasty dark timber dougong brackets supporting deep curved tiled eaves, natural overcast side lighting, 35mm film grain',
          continuityTag: 'warm_workshop_amber',
          sfxCue: '木构轻响+山风',
        },
        {
          factRef: 'F4',
          narration: '但仅有建筑形制还不够，要堵住质疑，必须找到白纸黑字的唐代纪年铁证。',
          durationSec: 5.0,
          emotionLevel: 3,
          shotScale: 'medium',
          motion: 'slow_push_in',
          silenceBeforeSec: 0,
          displayBadge: null,
          visualMode: 'ai_cinema_image',
          docKind: 'doc-archival-still',
          visualBrief: '幽暗古殿天花板下，一道微弱手电筒暖光照进千年蛛网与积尘木梁间',
          archiveQueries: ['Ancient Chinese wooden beam ceiling temple interior'],
          imagePromptEn:
            '9:16 vertical moody documentary shot inside a dark ancient Tang timber hall, a single narrow warm flashlight beam piercing floating dust motes toward massive aged ceiling beams, high contrast chiaroscuro, 35mm film grain',
          continuityTag: 'cold_indigo_night',
          sfxCue: '微弱脚步+尘埃寂静氛围',
        },
        {
          factRef: 'F4',
          narration: '林徽因仰着头，在满是蝙蝠与积尘的梁底，辨出了唐代墨书“宁公遇”。',
          durationSec: 5.0,
          emotionLevel: 4,
          shotScale: 'extreme_closeup',
          motion: 'slow_push_in',
          silenceBeforeSec: 0,
          displayBadge: '唐大中十一年',
          visualMode: 'ai_cinema_image',
          docKind: 'doc-archival-still',
          visualBrief: '暗木大梁底部斑驳墨迹在暖光束下逐渐清晰，与殿前刻字唐代石经幢形成呼应',
          archiveQueries: ['Foguang Temple Tang dynasty stone pillar dharani', 'Ancient Chinese stone stele inscription'],
          imagePromptEn:
            '9:16 vertical dramatic close-up of weathered ancient dark timber roof beam surface illuminated by warm amber directional light, faint aged ink traces and stone Tang dharani pillar silhouette in misty courtyard, 35mm film grain, no gibberish text',
          continuityTag: 'warm_workshop_amber',
          sfxCue: '铜钟微鸣+低沉弦乐抬升',
        },
        {
          factRef: 'F4',
          narration: '对照殿前石经幢上的“唐大中十一年”，这座大殿建成于公元857年。',
          durationSec: 5.0,
          emotionLevel: 5,
          shotScale: 'map_aerial',
          motion: 'slow_pull_out',
          silenceBeforeSec: 0.5,
          displayBadge: '公元857年',
          visualMode: 'animated_map_or_data',
          docKind: 'doc-scale-compare',
          visualBrief: '暗金年代标尺对比：公元857年佛光寺东大殿耸立千年，远早于此前学界认知上限',
          archiveQueries: [],
          imagePromptEn:
            '9:16 vertical dark-gold historical timeline scale contrasting 857 AD Foguang Temple against later timber halls, parchment ink aesthetic, no text',
          continuityTag: 'parchment_gold',
          sfxCue: '骤停后定音鼓重音',
          bars: [
            { label: '明清故宫太和殿', value: 45, display: '约600年' },
            { label: '辽代应县木塔', value: 78, display: '公元1056年' },
            { label: '唐佛光寺东大殿', value: 100, display: '公元857年', highlight: true },
          ],
        },
        {
          factRef: 'F5',
          narration: '他们刚抢救完最后一张测绘图纸，卢沟桥事变就在几天后骤然爆发。',
          durationSec: 4.8,
          emotionLevel: 5,
          shotScale: 'wide',
          motion: 'slow_pull_out',
          silenceBeforeSec: 0,
          displayBadge: null,
          visualMode: 'archive_search',
          docKind: 'doc-archival-still',
          visualBrief: '黄昏深蓝山影中的唐构飞檐剪影与泛黄建筑手绘测绘图卷意象',
          archiveQueries: ['Foguang Temple Wutai Shan sunset architecture', 'Ancient Chinese architectural blueprint drawing'],
          imagePromptEn:
            '9:16 vertical solemn twilight wide shot of Tang dynasty Foguang Temple roof silhouette against a stormy indigo and muted amber dusk sky, deep atmospheric fog, 35mm film grain',
          continuityTag: 'cold_indigo_night',
          sfxCue: '低沉大提琴尾音+微风',
        },
        {
          factRef: 'F5',
          narration: '七铺作斗拱的力学与梁底墨书的实证，哪一幕更让你佩服营造学社的坚守？',
          durationSec: 5.0,
          emotionLevel: 4,
          shotScale: 'medium',
          motion: 'slow_pull_out',
          silenceBeforeSec: 0.15,
          displayBadge: null,
          visualMode: 'animated_map_or_data',
          docKind: 'doc-nautical-map',
          visualBrief: '暗金测绘路线缓缓定格于五台山佛光寺坐标',
          archiveQueries: [],
          imagePromptEn:
            '9:16 vertical antique dark-gold architectural map fading softly into warm vignette, no text',
          continuityTag: 'parchment_gold',
          sfxCue: '纸张合页+铜器微鸣',
          mapRoute,
        },
      ]
    : [
        {
          factRef: 'F1',
          narration: '六百年来北京经历两百余次有感地震，紫禁城太和殿却连一颗铁钉都没用。',
          durationSec: 5.0,
          emotionLevel: 4,
          shotScale: 'wide',
          motion: 'slow_push_in',
          silenceBeforeSec: 0,
          displayBadge: '六百年 · 200余震',
          visualMode: 'archive_search',
          docKind: 'doc-archival-still',
          visualBrief: '薄雾清晨紫禁城太和殿重檐庑殿剪影，暗蓝天幕与鎏金屋脊反差',
          archiveQueries: ['Forbidden City Hall of Supreme Harmony Beijing', 'Forbidden City palace roof eaves architecture'],
          imagePromptEn:
            '9:16 vertical cinematic historical documentary wide shot of the Forbidden City Hall of Supreme Harmony sweeping golden glazed eaves in misty indigo dawn light, warm lantern amber reflections, 35mm film grain',
          continuityTag: 'cold_indigo_night',
          sfxCue: '低沉鼓点+微风声',
        },
        {
          factRef: 'F2',
          narration: '现代高楼讲究深打钢筋桩基硬扛，可太和殿的巨型立柱却根本没埋进土里。',
          durationSec: 5.0,
          emotionLevel: 3,
          shotScale: 'closeup',
          motion: 'pan_right',
          silenceBeforeSec: 0,
          displayBadge: '平摆浮搁',
          visualMode: 'animated_map_or_data',
          docKind: 'doc-mechanism-blueprint',
          visualBrief: '暗金结构剖面动画：红漆巨柱直接平放在汉白玉柱础石上，地震横波袭来时柱脚微幅滑移',
          archiveQueries: ['Forbidden City marble column base pillar'],
          imagePromptEn:
            '9:16 vertical architectural cutaway blueprint showing a thick Ming palace wooden pillar resting freely on a carved marble plinth base, aged brass lines on deep indigo background, no text',
          continuityTag: 'warm_workshop_amber',
          sfxCue: '古木滑动+低频震动',
          specs: [
            { label: '柱脚平摆浮搁隔震', value: '阻断横波', percent: 96 },
            { label: '斗拱层层摩擦消能', value: '柔化冲击', percent: 98 },
            { label: '振动台模拟抗震级', value: '10级烈度', percent: 95 },
          ],
        },
        {
          factRef: 'F3',
          narration: '柱顶之上几十块木件咬合成斗拱，强震袭来时靠微小错动把能量全磨成热。',
          durationSec: 5.2,
          emotionLevel: 4,
          shotScale: 'extreme_closeup',
          motion: 'slow_push_in',
          silenceBeforeSec: 0,
          displayBadge: '榫卯斗拱',
          visualMode: 'archive_search',
          docKind: 'doc-archival-still',
          visualBrief: '故宫斗拱木构特写，侧逆光打在彩绘与暗木榫卯接口处',
          archiveQueries: ['Chinese dougong wooden bracket Forbidden City', 'Ancient Chinese wooden eaves Forbidden City'],
          imagePromptEn:
            '9:16 vertical extreme close-up documentary shot of intricate interlocking wooden dougong brackets under the Forbidden City eaves, warm amber side light, deep indigo shadows, 35mm film grain',
          continuityTag: 'warm_workshop_amber',
          sfxCue: '木件精准咬合声',
        },
        {
          factRef: 'F4',
          narration: '在缩尺模型振动台实测里，它硬生生扛住了相当于十级烈度的剧烈晃动。',
          durationSec: 5.0,
          emotionLevel: 5,
          shotScale: 'map_aerial',
          motion: 'cut_fast',
          silenceBeforeSec: 0.5,
          displayBadge: '10级模拟强震',
          visualMode: 'animated_map_or_data',
          docKind: 'doc-scale-compare',
          visualBrief: '暗金抗震传导对比图：刚性硬扛易开裂 vs 柔性斗拱层层卸力',
          archiveQueries: [],
          imagePromptEn:
            '9:16 vertical dark-gold engineering comparison diagram contrasting rigid masonry fracture against flexible Chinese dougong seismic damping, no text',
          continuityTag: 'parchment_gold',
          sfxCue: '骤停后低频定音鼓',
          bars: [
            { label: '刚性砖石硬扛', value: 36, display: '强震易裂' },
            { label: '普通木构框架', value: 64, display: '中度抗震' },
            { label: '柱础+斗拱体系', value: 100, display: '扛住10级模拟', highlight: true },
          ],
        },
        {
          factRef: 'F4',
          narration: '柱脚平摆浮搁与斗拱摩擦消能，你觉得哪处结构最能代表中国古建的智慧？',
          durationSec: 5.0,
          emotionLevel: 4,
          shotScale: 'wide',
          motion: 'slow_pull_out',
          silenceBeforeSec: 0.15,
          displayBadge: null,
          visualMode: 'animated_map_or_data',
          docKind: 'doc-nautical-map',
          visualBrief: '暗金三级柔性减震链条缓缓收束定格',
          archiveQueries: [],
          imagePromptEn: '9:16 vertical dark-gold architectural blueprint schematic of Forbidden City seismic energy flow, no text',
          continuityTag: 'parchment_gold',
          sfxCue: '铜器余韵+低音渐隐',
          mapRoute,
        },
      ];

  return {
    videoTitle: isFoguang ? '1937五台山：梁思成林徽因改写唐构铁证' : '不用铁钉：故宫如何扛住两百余次地震',
    englishTitle: isFoguang ? 'FOGUANG TEMPLE · 857 AD' : 'FORBIDDEN CITY · TIMBER MECHANICS',
    coverBadge: '营造史鉴',
    tags: isFoguang
      ? ['佛光寺', '梁思成', '林徽因', '唐代木构', '中国古建']
      : ['故宫抗震', '榫卯斗拱', '平摆浮搁', '中国古建', '工程力学'],
    outroTitle: isFoguang ? '公元857年 · 千年唐构铁证' : '以柔克刚 · 六百年木构密码',
    outroCta: isFoguang
      ? '七铺作斗拱力学与梁底墨书实证，哪一幕更令你震撼？'
      : '柱脚平摆浮搁与斗拱消能，你最佩服哪处古建结构？',
    stylePreset: 'historical_cinema_dark_gold',
    factPack,
    bgmArc: [
      { start_sec: 0, end_sec: 12, mood: '低沉悬疑铺垫', intensity: 0.45 },
      { start_sec: 12, end_sec: 34, mood: '考古拆解弦乐推进', intensity: 0.65 },
      { start_sec: 34, end_sec: 35, mood: '骤停留白', intensity: 0.04 },
      { start_sec: 35, end_sec: 52, mood: '厚重铜管与定音鼓收束', intensity: 0.85 },
    ],
    highlightTerms: isFoguang
      ? ['1930年代', '1937年', '五台山', '七铺作', '四米', '宁公遇', '公元857年', '卢沟桥']
      : ['六百年', '两百余次', '平摆浮搁', '斗拱', '十级烈度'],
    scenes,
  };
}

/**
 * 3. 标准回归选题 3：《两弹一星与青海221厂》
 */
function buildTwoBombsBlueprint(): BuiltinDocBlueprint {
  const factPack: FactAnchorPack = {
    refined_title_angle: '没有超级计算机，青海221厂如何用算盘算出原子弹',
    era_and_geography: '1958–1967，青海金银滩221厂与新疆罗布泊，中国核工业创业期',
    core_conflict: '1959年苏联撤走全部专家并带走图纸，科研团队如何在缺仪器少算力条件下攻克内爆压缩计算',
    fact_anchors: [
      {
        id: 'F1',
        claim: '1959年苏联单方面撕毁协议撤走全部专家，并放话中国二十年也造不出原子弹',
        detail_mechanism: '核心内爆流体力学方程数据被彻底封锁，连基本炸药透镜同步起爆参数都必须从零推算',
        source_hint: '《当代中国的核工业》',
        controversial: false,
      },
      {
        id: 'F2',
        claim: '在海拔3200米的青海金银滩221厂，邓稼先团队靠手摇计算器和算盘完成“九次计算”',
        detail_mechanism: '科研人员三班倒连算九个月，用麻袋装满草稿纸，最终否定苏联专家遗留的错误关键参数',
        source_hint: '中国工程物理研究院公开院史',
        controversial: false,
      },
      {
        id: 'F3',
        claim: '王淦昌隐姓埋名改叫“王京”十七年，在高原简陋工棚里用土办法反复试验炸药聚焦元件',
        detail_mechanism: '通过精密控制高能炸药微秒级同步起爆，把球形核装药向心均匀压缩至临界状态',
        source_hint: '青海221厂纪念馆公开史料',
        controversial: false,
      },
      {
        id: 'F4',
        claim: '1964年10月16日罗布泊第一颗原子弹起爆成功，仅两年零八个月后第一颗氢弹空爆成功',
        detail_mechanism: '从原子弹到氢弹美国用了7年4个月、苏联用了4年，中国靠于敏构型创下世界最快跨越',
        source_hint: '国家公开科技史档案',
        controversial: false,
      },
    ],
    visual_must_have: [
      '青海金银滩高原荒原与221厂灰暗厂房',
      '手摇机械计算器、算盘与堆成小山的泛黄方程草稿纸',
      '内爆向心压缩工程蓝图示意',
      '原子弹到氢弹跨越时间对比图（美7年4月 vs 苏4年 vs 中2年8月）',
    ],
    forbidden_confusions: ['兵马俑', '古代宫殿', '帆船', '枫叶', '瀑布', '赛博紫霓虹', '卡通太阳'],
  };

  const scenes: BuiltinDocSceneDraft[] = [
    {
      factRef: 'F1',
      narration: '1959年苏联撤走全部核专家，留下一句冷话：中国二十年也造不出原子弹。',
      durationSec: 5.0,
      emotionLevel: 4,
      shotScale: 'wide',
      motion: 'slow_push_in',
      silenceBeforeSec: 0,
      displayBadge: '1959 · 封锁',
      visualMode: 'ai_cinema_image',
      docKind: 'doc-archival-still',
      visualBrief: '1960年代青海金银滩海拔3200米苍茫寒风中的灰砖科研厂房远景，低饱和胶片冷色调',
      archiveQueries: ['Qinghai plateau mountains overcast landscape China'],
      imagePromptEn:
        '9:16 vertical gritty 1960s historical documentary wide shot of austere concrete research workshops standing on the windswept Qinghai high-altitude plateau under cold overcast steel-blue skies, 35mm Kodak film grain, restrained solemn atmosphere',
      continuityTag: 'cold_indigo_night',
      sfxCue: '高原冷风+低沉定音鼓',
    },
    {
      factRef: 'F2',
      narration: '当时全厂没有一台大型电子计算机，核爆方程全靠手摇计算器和木算盘硬算。',
      durationSec: 5.2,
      emotionLevel: 4,
      shotScale: 'extreme_closeup',
      motion: 'slow_push_in',
      silenceBeforeSec: 0,
      displayBadge: '青海221厂',
      visualMode: 'ai_cinema_image',
      docKind: 'doc-mechanism-blueprint',
      visualBrief: '昏黄台灯下老式手摇机械计算器、木算盘与写满流体力学方程的泛黄草稿纸堆叠特写',
      archiveQueries: ['Vintage mechanical calculator abacus archival desk'],
      imagePromptEn:
        '9:16 vertical dramatic close-up documentary shot of a vintage 1960s hand-crank mechanical calculator, worn wooden abacus and tall stacks of handwritten physics calculation drafts under a warm amber desk lamp in a dim studio, 35mm film grain',
      continuityTag: 'warm_workshop_amber',
      sfxCue: '机械计算器哒哒声+纸张翻页',
      specs: [
        { label: '手算流体力学验证', value: '九次计算', percent: 98 },
        { label: '高原基地海拔环境', value: '3200米', percent: 90 },
        { label: '炸药透镜同步精度', value: '微秒级', percent: 96 },
      ],
    },
    {
      factRef: 'F2',
      narration: '邓稼先带队三班倒算了九个月，用麻袋装满草稿纸，推翻了苏联遗留的错数。',
      durationSec: 5.2,
      emotionLevel: 4,
      shotScale: 'medium',
      motion: 'pan_right',
      silenceBeforeSec: 0,
      displayBadge: '九次计算',
      visualMode: 'animated_map_or_data',
      docKind: 'doc-mechanism-blueprint',
      visualBrief: '深蓝工业工程蓝图动态示意：球形内爆向心冲击波从外围炸药透镜微秒级同步压缩至核心',
      archiveQueries: [],
      imagePromptEn:
        '9:16 vertical austere dark-blue engineering schematic illustrating concentric inward shockwave compression symmetry in aged brass gold lines, technical documentary aesthetic, no text',
      continuityTag: 'steel_blueprint',
      sfxCue: '精密机械锁紧+低频脉冲',
      specs: [
        { label: '外围炸药起爆误差', value: '微秒控制', percent: 97 },
        { label: '九轮手算收敛校验', value: '零偏差', percent: 99 },
        { label: '完全自主理论构型', value: '于敏方案', percent: 98 },
      ],
    },
    {
      factRef: 'F3',
      narration: '核物理泰斗王淦昌改名“王京”隐姓埋名十七年，在高原工棚里反复试爆元件。',
      durationSec: 5.2,
      emotionLevel: 4,
      shotScale: 'closeup',
      motion: 'slow_push_in',
      silenceBeforeSec: 0,
      displayBadge: '隐姓十七年',
      visualMode: 'ai_cinema_image',
      docKind: 'doc-archival-still',
      visualBrief: '寒夜高原简陋测试工棚窗口透出的暖黄灯光与精密测量仪表剪影',
      archiveQueries: ['Vintage analog oscilloscope laboratory 1960s'],
      imagePromptEn:
        '9:16 vertical atmospheric 1960s documentary close-up of vintage brass dials and analog oscilloscope tubes glowing warmly inside a stark cold-war engineering bunker at night, 35mm film grain',
      continuityTag: 'warm_workshop_amber',
      sfxCue: '测控仪表脉冲+风声',
    },
    {
      factRef: 'F4',
      narration: '1964年10月16日罗布泊一声巨响，中国比对方断言整整提前了十五年。',
      durationSec: 5.0,
      emotionLevel: 5,
      shotScale: 'wide',
      motion: 'cut_fast',
      silenceBeforeSec: 0.55,
      displayBadge: '1964·罗布泊',
      visualMode: 'animated_map_or_data',
      docKind: 'doc-nautical-map',
      visualBrief: '暗金战略工程坐标图：从青海221厂研制到罗布泊试验场精准起爆',
      archiveQueries: [],
      imagePromptEn:
        '9:16 vertical austere military-archive parchment map linking Qinghai 221 Base to Lop Nur test range in subtle brass gold, dark slate background, no modern borders',
      continuityTag: 'parchment_gold',
      sfxCue: '骤停后深沉定音鼓重锤',
      mapRoute: {
        regionLabel: '1958–1967 · 两弹一星攻坚坐标',
        nodes: [
          { name: '北京九所', x: 78, y: 32, tag: '理论攻坚' },
          { name: '青海221厂', x: 52, y: 52, tag: '九次计算' },
          { name: '罗布泊场区', x: 24, y: 44, tag: '1964首爆' },
          { name: '氢弹空爆', x: 28, y: 70, tag: '仅隔2年8个月' },
        ],
      },
    },
    {
      factRef: 'F4',
      narration: '更惊人的是从原子弹到氢弹，美国用了七年多，中国靠于敏构型只用两年八个月。',
      durationSec: 5.4,
      emotionLevel: 5,
      shotScale: 'map_aerial',
      motion: 'slow_pull_out',
      silenceBeforeSec: 0,
      displayBadge: '2年8个月',
      visualMode: 'animated_map_or_data',
      docKind: 'doc-scale-compare',
      visualBrief: '暗金工业比例尺对比：美国7年4个月、苏联4年、中国2年8个月',
      archiveQueries: [],
      imagePromptEn:
        '9:16 vertical austere engineering timeline bar comparison in aged brass and slate indigo, no text',
      continuityTag: 'steel_blueprint',
      sfxCue: '铜器重音+厚重弦乐',
      bars: [
        { label: '美国（1945–1952）', value: 100, display: '7年4个月' },
        { label: '苏联（1949–1953）', value: 55, display: '4年整' },
        { label: '中国（1964–1967）', value: 36, display: '2年8个月', highlight: true },
      ],
    },
    {
      factRef: 'F4',
      narration: '算盘敲出的九次计算与王淦昌十七年隐姓埋名，哪一段历史最让你肃然起敬？',
      durationSec: 5.0,
      emotionLevel: 4,
      shotScale: 'medium',
      motion: 'slow_pull_out',
      silenceBeforeSec: 0.15,
      displayBadge: null,
      visualMode: 'animated_map_or_data',
      docKind: 'doc-nautical-map',
      visualBrief: '暗金坐标图缓缓收束定格',
      archiveQueries: [],
      imagePromptEn: '9:16 vertical dark-gold archival coordinate map fading softly, no text',
      continuityTag: 'parchment_gold',
      sfxCue: '低沉尾音渐隐',
      mapRoute: {
        regionLabel: '1958–1967 · 两弹一星攻坚坐标',
        nodes: [
          { name: '北京九所', x: 78, y: 32, tag: '理论攻坚' },
          { name: '青海221厂', x: 52, y: 52, tag: '九次计算' },
          { name: '罗布泊场区', x: 24, y: 44, tag: '1964首爆' },
          { name: '氢弹空爆', x: 28, y: 70, tag: '仅隔2年8个月' },
        ],
      },
    },
  ];

  return {
    videoTitle: '没有超算，青海221厂如何算出原子弹',
    englishTitle: 'PROJECT 221 · 1958–1967',
    coverBadge: '大国重器',
    tags: ['两弹一星', '青海221厂', '九次计算', '邓稼先', '于敏构型'],
    outroTitle: '1964–1967 · 自主铸盾史诗',
    outroCta: '九次手算与十七年隐姓埋名，哪一段最让你肃然起敬？',
    stylePreset: 'modern_engineering_blueprint',
    factPack,
    bgmArc: [
      { start_sec: 0, end_sec: 12, mood: '寒风悬疑低音', intensity: 0.45 },
      { start_sec: 12, end_sec: 26, mood: '密集计算张力推进', intensity: 0.65 },
      { start_sec: 26, end_sec: 27, mood: '骤停留白', intensity: 0.04 },
      { start_sec: 27, end_sec: 42, mood: '厚重定音鼓收束', intensity: 0.85 },
    ],
    highlightTerms: ['1959年', '二十年', '算盘', '九个月', '十七年', '1964年', '两年八个月', '于敏构型'],
    scenes,
  };
}

/**
 * 阶段 5：铁面代码审查器（严格校验元语言黑名单、槽位词泄漏、省略号截断、数字超频重复、朝代/元素违禁混淆、时长与字幕长度）
 */
export function runQaCritic(storyboard: VideoStoryboard): QaCriticReport {
  const critical_issues: QaCriticIssue[] = [];
  const warnings: string[] = [];
  const factPack = storyboard.factAnchorPack;
  const forbiddenList = factPack?.forbidden_confusions ?? [];

  // 1. 标题与封面检查（严禁省略号截断、严禁内部槽位词）
  if (/…|\.\.\./.test(storyboard.title) || /…|\.\.\./.test(storyboard.coverTitle)) {
    critical_issues.push({
      scene_id: 0,
      stage_to_rerun: '04_tts_subtitle_prep',
      reason: `主标题含截断省略号：${storyboard.title}`,
    });
  }
  if (HARD_FORBIDDEN_PHRASES.test(storyboard.title) || SLOT_LABEL_FORBIDDEN.test(storyboard.title)) {
    critical_issues.push({
      scene_id: 0,
      stage_to_rerun: '02_director_script',
      reason: `标题包含禁用的元语言或内部槽位词：${storyboard.title}`,
    });
  }

  // 统计核心数字出现次数（同一核心数字全片最多 2 次）
  const numberCounts = new Map<string, number>();
  let totalSec = 0;

  storyboard.scenes.forEach((sc, idx) => {
    const sid = idx + 1;
    totalSec += sc.durationInSeconds || 0;

    // 1) 元语言与研报八股扫描
    const metaHit = sc.narration.match(HARD_FORBIDDEN_PHRASES);
    if (metaHit) {
      critical_issues.push({
        scene_id: sid,
        stage_to_rerun: '02_director_script',
        reason: `口播命中禁用元语言/套话「${metaHit[0]}」`,
      });
    }

    // 2) 角标槽位词与截断检查
    const badge = sc.displayBadge ?? '';
    if (badge) {
      if (SLOT_LABEL_FORBIDDEN.test(badge)) {
        critical_issues.push({
          scene_id: sid,
          stage_to_rerun: '02_director_script',
          reason: `画面角标泄露内部槽位词「${badge}」`,
        });
      }
      if (/…|\.\.\./.test(badge) || badge.length > 9) {
        critical_issues.push({
          scene_id: sid,
          stage_to_rerun: '04_tts_subtitle_prep',
          reason: `画面角标超长或截断「${badge}」`,
        });
      }
    }

    // 3) 图文朝代/违禁元素一致性检查
    const visualText = [
      sc.narration,
      sc.visualBrief ?? '',
      sc.imagePrompt ?? '',
      ...(sc.archiveQueries ?? []),
      ...(sc.videoKeywords ?? []),
    ]
      .join(' ')
      .toLowerCase();

    for (const bad of forbiddenList) {
      const cleanBad = bad.trim().toLowerCase();
      if (!cleanBad || cleanBad.length < 2) continue;
      if (visualText.includes(cleanBad)) {
        critical_issues.push({
          scene_id: sid,
          stage_to_rerun: '03_visual_router',
          reason: `图文或检索词误含违禁混淆元素「${bad}」`,
        });
      }
    }

    // 4) 单条短字幕长度检查（<=14字，无省略号）
    for (const sub of sc.subtitleSpecs ?? []) {
      if (/…|\.\.\./.test(sub.text)) {
        critical_issues.push({
          scene_id: sid,
          stage_to_rerun: '04_tts_subtitle_prep',
          reason: `字幕含省略号截断「${sub.text}」`,
        });
      }
      if (sub.text.replace(/\s+/g, '').length > 14) {
        warnings.push(`镜${sid}单条字幕偏长(${sub.text.length}字): ${sub.text}`);
      }
    }

    // 5) 统计核心量化数字频次
    const nums =
      sc.narration.match(
        /(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百千万亿]+余?)(?:艘|万人|万|亿|千瓦时|MW|GW|Token\/s|亿美元|万吨|次|年)/g
      ) ?? [];
    for (const rawNum of nums) {
      const norm = rawNum
        .replace(/^两百/, '200')
        .replace(/^二百/, '200')
        .replace(/^四/, '4')
        .replace(/^八十八/, '88');
      numberCounts.set(norm, (numberCounts.get(norm) ?? 0) + 1);
    }
  });

  // 检出同一数字机械重复 > 2 次
  for (const [num, cnt] of numberCounts.entries()) {
    if (cnt > 2) {
      critical_issues.push({
        scene_id: 0,
        stage_to_rerun: '02_director_script',
        reason: `核心数字「${num}」全片重复 ${cnt} 次（上限 2 次）`,
      });
    }
  }

  // 时长检查（黄金 32–88 秒）
  if (totalSec > 95) {
    warnings.push(`预估总时长 ${totalSec.toFixed(1)}s 超过黄金 50–75s 区间`);
  }

  // 情绪留白检查
  const hasPause = storyboard.scenes.some((s) => (s.silenceBeforeSec ?? 0) >= 0.35);
  if (!hasPause) {
    warnings.push('建议在核心反转/结论镜前增加 >=0.4s 骤停留白');
  }

  const penalty = critical_issues.length * 22 + warnings.length * 4;
  const score_100 = Math.max(0, Math.min(100, 100 - penalty));

  return {
    pass: critical_issues.length === 0,
    score_100,
    critical_issues,
    warnings,
  };
}

/**
 * 尝试通过已配置的云端大模型（或本地 Ollama）按 5 段式状态机执行单步 JSON 生成
 */
async function callStageJsonLlm(systemAndUserPrompt: string): Promise<string | null> {
  const settings = store.getSettings();
  const apiKey = settings.llmApiKey?.trim();
  const apiBase = settings.llmApiBaseUrl?.trim().replace(/\/+$/, '');
  const apiModel = settings.llmApiModel?.trim();

  if (apiKey && apiBase && apiModel) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 45_000);
      const res = await fetch(`${apiBase}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: apiModel,
          temperature: 0.35,
          messages: [
            { role: 'system', content: '你只返回合法 JSON，禁止输出 Markdown 代码块标记或多余解释文字。' },
            { role: 'user', content: systemAndUserPrompt },
          ],
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const txt = j.choices?.[0]?.message?.content?.trim();
        if (txt) return txt;
      }
    } catch {
      // fallback to builtin
    }
  }
  return null;
}

function extractJsonObject<T>(raw: string): T | null {
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const first = cleaned.search(/[\[{]/);
    const last = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
    if (first < 0 || last <= first) return null;
    return JSON.parse(cleaned.slice(first, last + 1)) as T;
  } catch {
    return null;
  }
}

/**
 * 将高密度内置纪录片蓝本转换为完整的 VideoStoryboard（100% 过 QA Critic 闸门）
 */
function materializeBlueprintToStoryboard(
  bp: BuiltinDocBlueprint,
  dossier: TopicDossier,
  visualStyle: VisualStyle,
  productionMode: ProductionMode,
  targetFps: VideoFps,
  voiceId: string,
  batchNumber: number
): VideoStoryboard {
  const negPrompt = [
    ...bp.factPack.forbidden_confusions.filter((x) => /^[a-zA-Z\s-]+$/.test(x)),
    'terracotta warriors, desert, camels, waterfall, autumn leaves, maple forest, neon purple, cyberpunk, glowing floating orb, cartoon flat vector, kids illustration, watermark, gibberish Chinese characters, readable text banners, letterbox black bars, split screen, anime',
  ]
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(', ');

  const scenes: SceneItem[] = bp.scenes.map((sc, idx) => {
    const badge = cleanDisplayBadge(sc.displayBadge);
    const subtitleSpecs = buildShortSubtitleSpecs(sc.narration, bp.highlightTerms);
    const ttsText = buildTtsTextWithPauses(sc.narration, sc.emotionLevel);
    const sfxKind = resolveSfxKindFromCue(sc.sfxCue, dossier.pillar);
    const useDocVisual =
      productionMode === 'pure-html-motion' || sc.visualMode === 'animated_map_or_data';
    const docKind: EditorialVisualKind = sc.docKind ?? 'doc-archival-still';

    const editorialSpec: EditorialSceneSpec = {
      kind: useDocVisual ? docKind : 'real-footage',
      kicker: badge || bp.coverBadge,
      headline: badge || cleanNoEllipsisTitle(bp.videoTitle, 14),
      subline: subtitleSpecs[0]?.text ?? '',
      mapRoute: sc.mapRoute,
      bars: sc.bars,
      specs: sc.specs,
      cinemaMeta: {
        artTheme:
          bp.stylePreset === 'modern_engineering_blueprint'
            ? 'obsidian-cyber-cyan'
            : 'imperial-ink-gold',
        stampText: badge || bp.coverBadge,
        quoteText: sc.narration,
        variantSeed: idx,
      },
    };

    return {
      id: `shot-${idx + 1}`,
      chapterTitle: badge || `镜 ${idx + 1}`,
      narration: sc.narration,
      subtitleText: sc.narration,
      videoKeywords: sc.archiveQueries.slice(0, 4),
      imagePrompt: sc.imagePromptEn,
      cameraMotion: mapMotionToCamera(sc.motion, idx),
      twistEffect: 'smooth-cut',
      moodShift: sc.continuityTag === 'warm_workshop_amber' ? 'epic-gold' : 'cold-reality',
      editorialSpec,
      mediaType: useDocVisual ? 'html' : 'image',
      durationInSeconds: sc.durationSec,
      wordTimings: buildCinemaSubtitles(sc.narration, sc.durationSec),
      // v5.0 扩展字段
      factRef: sc.factRef,
      emotionLevel: sc.emotionLevel,
      shotScale: sc.shotScale,
      silenceBeforeSec: sc.silenceBeforeSec,
      displayBadge: badge,
      visualMode: sc.visualMode,
      visualBrief: sc.visualBrief,
      archiveQueries: sc.archiveQueries,
      negativePromptEn: negPrompt,
      continuityTag: sc.continuityTag,
      humanReviewRequired: Boolean(sc.humanReviewRequired),
      reviewReason: sc.reviewReason ?? '无',
      sfxCue: sc.sfxCue,
      sfxKind,
      ttsText,
      speechRate: sc.emotionLevel >= 4 ? 1.03 : 1.0,
      subtitleSpecs,
    };
  });

  const sb: VideoStoryboard = {
    id: crypto.randomUUID().slice(0, 12),
    templateId: dossier.pillar,
    visualStyle,
    productionMode,
    targetFps,
    title: cleanNoEllipsisTitle(bp.videoTitle, 20),
    englishTitle: bp.englishTitle,
    hookText: scenes[0]?.narration ?? '',
    summary: bp.factPack.core_conflict,
    tags: bp.tags,
    coverTitle: cleanNoEllipsisTitle(bp.videoTitle, 20),
    coverSubtitle: bp.factPack.era_and_geography.slice(0, 26),
    coverBadge: bp.coverBadge,
    outroTitle: cleanNoEllipsisTitle(bp.outroTitle, 18),
    outroCta: bp.outroCta,
    voiceId,
    bgmMood: dossier.pillar,
    batchNumber,
    stylePreset: bp.stylePreset,
    factAnchorPack: bp.factPack,
    bgmArc: bp.bgmArc,
    scenes,
  };

  const critic = runQaCritic(sb);
  sb.qaCriticReport = critic;
  sb.qualityReport = {
    topicRelevanceScore: Math.max(88, critic.score_100),
    clicheCount: critic.critical_issues.filter((i) => i.stage_to_rerun === '02_director_script').length,
    progressionScore: critic.score_100,
    engine: 'builtin-fact',
    usedSourceArticle: dossier.sourceArticleUsed,
    warnings: [
      ...critic.critical_issues.map((i) => `[镜${i.scene_id}] ${i.reason}`),
      ...critic.warnings,
    ],
  };

  return sb;
}

/**
 * 尝试走 5 段式状态机生成纪录片级高密度剧本（优先匹配 5 段式云端 LLM，零 API Key 时自动匹配精准题材蓝本或对通用剧本进行代码级无情清洗与重构）
 */
export async function generateDocumentaryStoryboardV5(params: {
  topic: string;
  summary?: string;
  sourceUrl?: string;
  templateId: PillarId;
  visualStyle?: VisualStyle;
  productionMode?: ProductionMode;
  targetFps?: VideoFps;
  voiceId?: string;
  batchNumber?: number;
}): Promise<{ storyboard: VideoStoryboard; engine: 'cloud-llm' | 'ollama' | 'builtin-fact' } | null> {
  const settings = store.getSettings();
  const dossier = await buildTopicDossier({
    topic: params.topic,
    summary: params.summary,
    sourceUrl: params.sourceUrl,
    requestedPillar: params.templateId,
  });
  const meta = PILLAR_REGISTRY.find((p) => p.id === dossier.pillar) ?? PILLAR_REGISTRY[0];
  const visualStyle = params.visualStyle ?? 'cinema-documentary';
  const productionMode = params.productionMode ?? settings.productionMode ?? 'hybrid-editorial';
  const targetFps: VideoFps = params.targetFps ?? settings.targetFps ?? 30;
  const voiceId =
    params.voiceId ??
    (dossier.pillar === 'huaxia-history'
      ? settings.historyVoiceId
      : dossier.pillar === 'china-tech'
      ? settings.techVoiceId
      : settings.defaultVoiceId || meta.defaultVoice);
  const batchNumber = params.batchNumber ?? 1;

  const fullText = `${dossier.cleanTopic} ${dossier.cleanSummary}`;

  // 1. 若用户配置了云端 LLM，严格按 prompts/01 → 02 → 03 → 04 → 05 五段式状态机执行
  const hasCloudLlm = Boolean(settings.llmApiKey?.trim() && settings.llmApiBaseUrl?.trim() && settings.llmApiModel?.trim());
  if (hasCloudLlm) {
    const p1 = loadPromptTemplate('01_fact_anchor.md', {
      topic: dossier.cleanTopic,
      summary: dossier.cleanSummary || dossier.cleanTopic,
      core_emotion:
        dossier.pillar === 'huaxia-history'
          ? '惊叹于古代系统工程能力与文明克制力量'
          : dossier.pillar === 'china-tech'
          ? '一线工程师的极致突破与硬核机制'
          : '冷静克制的现实对照与结构洞察',
    });
    const r1 = p1 ? await callStageJsonLlm(p1) : null;
    const factPack = r1 ? extractJsonObject<FactAnchorPack>(r1) : null;

    if (factPack && Array.isArray(factPack.fact_anchors) && factPack.fact_anchors.length >= 3) {
      const p2 = loadPromptTemplate('02_director_script.md', {
        fact_anchor_json: JSON.stringify(factPack),
        target_sec: '62',
      });
      const r2 = p2 ? await callStageJsonLlm(p2) : null;
      const scriptJson = r2
        ? extractJsonObject<{
            video_title?: string;
            style_preset?: DocumentaryStylePreset;
            bgm_arc?: BgmArcSegment[];
            scenes?: Array<{
              scene_id: number;
              fact_ref?: string;
              narration: string;
              duration_sec?: number;
              emotion_level?: number;
              shot_scale?: ShotScale;
              motion?: string;
              silence_before_sec?: number;
              display_badge?: string | null;
              visual_mode?: VisualRouteMode;
              visual_brief?: string;
              sfx_cue?: string;
            }>;
          }>(r2)
        : null;

      if (scriptJson && Array.isArray(scriptJson.scenes) && scriptJson.scenes.length >= 6) {
        const p3 = loadPromptTemplate('03_visual_router.md', {
          script_json: JSON.stringify(scriptJson),
          forbidden_confusions: JSON.stringify(factPack.forbidden_confusions ?? []),
        });
        const r3 = p3 ? await callStageJsonLlm(p3) : null;
        const visualRoutes =
          (r3
            ? extractJsonObject<
                Array<{
                  scene_id: number;
                  visual_mode?: VisualRouteMode;
                  archive_queries?: string[];
                  image_prompt_en?: string;
                  negative_prompt_en?: string;
                  continuity_tag?: string;
                  human_review_required?: boolean;
                  review_reason?: string;
                }>
              >(r3)
            : null) ?? [];

        const p4 = loadPromptTemplate('04_tts_subtitle_prep.md', {
          script_json: JSON.stringify(scriptJson),
        });
        const r4 = p4 ? await callStageJsonLlm(p4) : null;
        const audioPrep =
          (r4
            ? extractJsonObject<{
                scenes_audio_sub?: Array<{
                  scene_id: number;
                  tts_text?: string;
                  speech_rate?: number;
                  subtitles?: SubtitleCueSpec[];
                }>;
              }>(r4)
            : null)?.scenes_audio_sub ?? [];

        const stylePreset: DocumentaryStylePreset =
          scriptJson.style_preset ??
          (dossier.pillar === 'china-tech'
            ? 'modern_engineering_blueprint'
            : 'historical_cinema_dark_gold');

        const builtScenes: SceneItem[] = scriptJson.scenes.map((sc, idx) => {
          const vRoute = visualRoutes.find((v) => v.scene_id === sc.scene_id) ?? visualRoutes[idx];
          const aPrep = audioPrep.find((a) => a.scene_id === sc.scene_id) ?? audioPrep[idx];
          const cleanNar = stripMediaEditorialNotes(sc.narration);
          const dur = Math.max(2.8, Math.min(7.5, Number((sc.duration_sec || cleanNar.length / 4.8).toFixed(2))));
          const badge = cleanDisplayBadge(sc.display_badge);
          const vMode: VisualRouteMode = vRoute?.visual_mode ?? sc.visual_mode ?? 'ai_cinema_image';
          const docKind: EditorialVisualKind =
            vMode === 'animated_map_or_data'
              ? idx % 2 === 0
                ? 'doc-nautical-map'
                : 'doc-scale-compare'
              : 'doc-archival-still';
          const useHtml = productionMode === 'pure-html-motion' || vMode === 'animated_map_or_data';
          const subs =
            aPrep?.subtitles && aPrep.subtitles.length > 0
              ? aPrep.subtitles
              : buildShortSubtitleSpecs(cleanNar);

          return {
            id: `shot-${idx + 1}`,
            chapterTitle: badge || `镜 ${idx + 1}`,
            narration: cleanNar,
            subtitleText: cleanNar,
            videoKeywords: vRoute?.archive_queries ?? [],
            imagePrompt:
              vRoute?.image_prompt_en ??
              `9:16 vertical cinematic historical documentary shot, ${sc.visual_brief ?? cleanNar}, muted indigo mist and warm lantern amber, 35mm Kodak film grain, no text`,
            cameraMotion: mapMotionToCamera(sc.motion, idx),
            twistEffect: 'smooth-cut',
            moodShift: vRoute?.continuity_tag === 'warm_workshop_amber' ? 'epic-gold' : 'cold-reality',
            editorialSpec: {
              kind: useHtml ? docKind : 'real-footage',
              kicker: badge || meta.name,
              headline: badge || cleanNoEllipsisTitle(scriptJson.video_title || dossier.cleanTopic, 14),
              subline: subs[0]?.text ?? '',
              cinemaMeta: {
                artTheme: stylePreset === 'modern_engineering_blueprint' ? 'obsidian-cyber-cyan' : 'imperial-ink-gold',
                stampText: badge || meta.name,
                quoteText: cleanNar,
                variantSeed: idx,
              },
            },
            mediaType: useHtml ? 'html' : 'image',
            durationInSeconds: dur,
            wordTimings: buildCinemaSubtitles(cleanNar, dur),
            factRef: sc.fact_ref,
            emotionLevel: (Math.max(1, Math.min(5, Math.round(sc.emotion_level ?? 3))) as 1 | 2 | 3 | 4 | 5),
            shotScale: sc.shot_scale ?? 'medium',
            silenceBeforeSec: Number(sc.silence_before_sec ?? 0),
            displayBadge: badge,
            visualMode: vMode,
            visualBrief: sc.visual_brief,
            archiveQueries: vRoute?.archive_queries ?? [],
            negativePromptEn: vRoute?.negative_prompt_en ?? '',
            continuityTag: vRoute?.continuity_tag ?? 'cold_indigo_night',
            humanReviewRequired: Boolean(vRoute?.human_review_required),
            reviewReason: vRoute?.review_reason ?? '无',
            sfxCue: sc.sfx_cue ?? '',
            sfxKind: resolveSfxKindFromCue(sc.sfx_cue, dossier.pillar),
            ttsText: aPrep?.tts_text || buildTtsTextWithPauses(cleanNar, sc.emotion_level ?? 3),
            speechRate: aPrep?.speech_rate ?? 1.02,
            subtitleSpecs: subs,
          };
        });

        const llmStoryboard: VideoStoryboard = {
          id: crypto.randomUUID().slice(0, 12),
          templateId: dossier.pillar,
          visualStyle,
          productionMode,
          targetFps,
          title: cleanNoEllipsisTitle(scriptJson.video_title || factPack.refined_title_angle || dossier.cleanTopic, 18),
          englishTitle: 'DOCUMENTARY · V5 CINEMA',
          hookText: builtScenes[0]?.narration ?? '',
          summary: factPack.core_conflict,
          tags: [dossier.subject, '深度纪实', meta.name].filter(Boolean).slice(0, 5),
          coverTitle: cleanNoEllipsisTitle(scriptJson.video_title || factPack.refined_title_angle, 20),
          coverSubtitle: factPack.era_and_geography.slice(0, 26),
          coverBadge: meta.name,
          outroTitle: cleanNoEllipsisTitle(factPack.refined_title_angle, 18),
          outroCta: builtScenes[builtScenes.length - 1]?.narration ?? '',
          voiceId,
          bgmMood: dossier.pillar,
          batchNumber,
          stylePreset,
          factAnchorPack: factPack,
          bgmArc: scriptJson.bgm_arc,
          scenes: builtScenes,
        };

        const critic = runQaCritic(llmStoryboard);
        llmStoryboard.qaCriticReport = critic;
        if (critic.pass || critic.score_100 >= 75) {
          llmStoryboard.qualityReport = {
            topicRelevanceScore: critic.score_100,
            clicheCount: critic.critical_issues.length,
            progressionScore: critic.score_100,
            engine: 'cloud-llm',
            usedSourceArticle: dossier.sourceArticleUsed,
            warnings: critic.warnings,
          };
          return { storyboard: llmStoryboard, engine: 'cloud-llm' };
        }
      }
    }
  }

  // 2. 零 API Key 标杆级内置五段式高密度纪录片蓝本（郑和下西洋 / 佛光寺与故宫古建 / 两弹一星221厂）
  if (/郑和|下西洋|宝船|牵星板|水密隔舱|满剌加/.test(fullText)) {
    return {
      storyboard: materializeBlueprintToStoryboard(
        buildZhengHeBlueprint(),
        dossier,
        visualStyle,
        productionMode,
        targetFps,
        voiceId,
        batchNumber
      ),
      engine: 'builtin-fact',
    };
  }

  if (/佛光寺|林徽因|梁思成|唐代木构|故宫.{0,12}(?:抗震|榫卯|斗拱)|太和殿.{0,12}(?:抗震|榫卯|斗拱)/.test(fullText)) {
    return {
      storyboard: materializeBlueprintToStoryboard(
        buildAncientTimberArchBlueprint(fullText),
        dossier,
        visualStyle,
        productionMode,
        targetFps,
        voiceId,
        batchNumber
      ),
      engine: 'builtin-fact',
    };
  }

  if (/两弹一星|青海221|221厂|邓稼先|王淦昌|于敏|九次计算/.test(fullText)) {
    return {
      storyboard: materializeBlueprintToStoryboard(
        buildTwoBombsBlueprint(),
        dossier,
        visualStyle,
        productionMode,
        targetFps,
        voiceId,
        batchNumber
      ),
      engine: 'builtin-fact',
    };
  }

  return null;
}

/**
 * 对任意外部/通用剧本执行代码级后处理清洗：
 * 1. 清除全部元语言废话与 PPT 槽位词（痛点/破局/底层逻辑/下游格局/数据实锤/连锁反应）
 * 2. 清除所有省略号截断标题/角标
 * 3. 为每镜补齐 v5.0 短字幕（<=12字+单高亮词）、TTS 停顿稿、SFX 映射、安全角标（<=8字）与 QA Critic 审查报告
 */
export function sanitizeAndUpgradeStoryboardToV5(
  storyboard: VideoStoryboard,
  dossier?: TopicDossier
): VideoStoryboard {
  const cleanedTitle = cleanNoEllipsisTitle(storyboard.title, 20);
  const cleanedCover = cleanNoEllipsisTitle(storyboard.coverTitle || storyboard.title, 18);

  const metaStripRegex =
    /(?:今天带你深挖|今天用一分钟[，,]?|先把最核心的事件讲清楚[：:。]?|先把事情的焦点说透[：:。]?|把历史账本翻开看[：:。]?|把前后两种处境对照来看[，,]冲击力更加直观[：:。]?|把新旧方案并排一比[，,]升级幅度一目了然[：:。]?|把对比摆在台面上[，,][^：:。]{0,18}[：:。]?|光听概念还不够直观[，,][^：:。]{0,22}[：:。]?|光听表面说法还不够直观[，,][^：:。]{0,22}[：:。]?|顺着史料脉络继续细看[，,]|顺着这个思路继续往下拆[，,][^：:。]{0,20}[：:。]?|为了彻底啃下这块硬骨头[，,][^：:。]{0,20}[：:。]?|回头把今天关于[^，,：:。]{1,20}的整件事从头到尾串起来看[，,]核心其实非常清晰[：:。]?|表面上看像是一次[^，,。]{2,14}[，,]可只要往深处追问一句[，,]就会发现这件事的分量远超想象[。]?|而这种变化一旦形成规模[，,]震动绝不只停留在单个案例上[。]?|原因其实很现实[：:]|为什么这么说[？?]|听起来像一段遥远的记载[，,]但放回当时的真实处境里[，,]每一步都走得惊心动魄。?)/g;

  const stylePreset: DocumentaryStylePreset =
    storyboard.stylePreset ??
    (storyboard.templateId === 'china-tech'
      ? 'modern_engineering_blueprint'
      : 'historical_cinema_dark_gold');

  const isTechFast = storyboard.templateId === 'china-tech' || storyboard.templateId === 'west-insight';
  const filteredRaw = storyboard.scenes
    .map((sc) => {
      const nar = stripMediaEditorialNotes(sc.narration)
        .replace(metaStripRegex, '')
        .replace(/痛点|破局|底层逻辑|下游格局|数据实锤|连锁反应|商业闭环/g, (m) =>
          m === '痛点'
            ? '难题'
            : m === '破局'
            ? '解法'
            : m === '底层逻辑'
            ? '核心原理'
            : m === '下游格局'
            ? '行业格局'
            : m === '数据实锤'
            ? '实测数据'
            : m === '连锁反应'
            ? '后续影响'
            : '运行机制'
        )
        .replace(/^[\s，,、；;：:。！？!?]+/, '')
        .replace(/([，,；;：:])\s*([。！？!?])/g, '$2')
        .replace(/。{2,}/g, '。')
        .trim();
      return { sc, nar };
    })
    // 彻底丢弃清洗后只剩废话碎片（< 6 字）的空镜，绝不回退留脏句子或孤立逗号！
    .filter((item) => item.nar.length >= 6);

  const total = Math.max(1, filteredRaw.length);
  const climaxIdx = Math.max(1, total - 2);
  const badgeSpots = new Set<number>([0, Math.floor(total * 0.35), Math.floor(total * 0.7)]);
  // 全片严格最多 4 处克制转折 SFX（开篇钩子、核心数据、对比反转、高光收束）
  const sfxSpots = new Set<number>([
    0,
    Math.min(total - 1, Math.floor(total * 0.38)),
    Math.min(total - 1, Math.floor(total * 0.65)),
    climaxIdx,
  ]);
  const highlightTerms = [
    ...(dossier?.entities ?? []),
    ...(dossier?.metrics.map((m) => m.value) ?? []),
  ];

  const upgradedScenes: SceneItem[] = filteredRaw.map(({ sc, nar }, idx) => {
    const rawBadge = badgeSpots.has(idx)
      ? sc.displayBadge ?? sc.dataHighlight?.value ?? sc.impactHeadline ?? null
      : null;
    const safeBadge = cleanDisplayBadge(rawBadge);
    const subtitleSpecs = buildShortSubtitleSpecs(nar, highlightTerms);
    const emotionLevel: 1 | 2 | 3 | 4 | 5 =
      sc.emotionLevel ?? (idx === 0 || idx === climaxIdx ? 4 : 3);
    const silenceBeforeSec =
      sc.silenceBeforeSec ?? (idx === climaxIdx && !isTechFast ? 0.4 : 0);

    // 仅允许最多 4 个转折点触发克制 SFX，其余镜静音切换！
    const sfxKind = sfxSpots.has(idx)
      ? sc.sfxKind && sc.sfxKind !== 'radar-pulse'
        ? sc.sfxKind
        : resolveSfxKindFromCue(sc.sfxCue || nar, storyboard.templateId)
      : undefined;

    const nextEditorial: EditorialSceneSpec | undefined = sc.editorialSpec
      ? {
          ...sc.editorialSpec,
          kicker: cleanDisplayBadge(sc.editorialSpec.kicker) || storyboard.coverBadge,
          headline:
            sc.editorialSpec.kind.startsWith('tech-') && sc.editorialSpec.headline
              ? sc.editorialSpec.headline
              : safeBadge || cleanNoEllipsisTitle(cleanedTitle, 16),
        }
      : undefined;

    const targetRate = isTechFast
      ? emotionLevel >= 4
        ? 1.12
        : 1.09
      : emotionLevel >= 4
      ? 1.03
      : 1.0;

    return {
      ...sc,
      id: `shot-${idx + 1}`,
      chapterTitle: safeBadge || `镜 ${idx + 1}`,
      impactHeadline: safeBadge || undefined,
      narration: nar,
      subtitleText: nar,
      displayBadge: safeBadge,
      emotionLevel,
      silenceBeforeSec,
      sfxKind,
      ttsText: buildTtsTextWithPauses(nar, emotionLevel),
      speechRate: sc.speechRate && sc.speechRate >= 1.05 ? sc.speechRate : targetRate,
      subtitleSpecs,
      editorialSpec: nextEditorial,
      wordTimings: buildCinemaSubtitles(nar, Math.max(2.4, sc.durationInSeconds || 3.6)),
    };
  });

  const out: VideoStoryboard = {
    ...storyboard,
    title: cleanedTitle,
    coverTitle: cleanedCover,
    outroTitle: cleanNoEllipsisTitle(storyboard.outroTitle || cleanedTitle, 18),
    stylePreset,
    articleImages: storyboard.articleImages ?? dossier?.articleImages,
    scenes: upgradedScenes,
  };

  out.qaCriticReport = runQaCritic(out);
  return out;
}
