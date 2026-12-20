import type { PillarId } from '../../shared/types';
import { stripMediaEditorialNotes } from '../../shared/speechSubtitle';
import { store } from '../store/db';

export interface MetricFact {
  value: string;
  label: string;
  rawSnippet: string;
  humanAnalogy?: string;
  metaphorType?: 'weight' | 'reach' | 'endurance' | 'money' | 'speed';
}

export type FineSubDomain =
  | 'ai-inference-model'
  | 'chip-semiconductor'
  | 'robotics-embodied'
  | 'green-grid-power'
  | 'ev-battery-auto'
  | 'aerospace-deepsea'
  | 'rail-bridge-infra'
  | 'quantum-fusion-science'
  | 'archaeology-ruins'
  | 'ancient-architecture-tech'
  | 'historical-military-figure'
  | 'silkroad-maritime'
  | 'dynasty-culture'
  | 'west-infra-project'
  | 'west-finance-debt'
  | 'west-industry-energy'
  | 'east-asia-industry-society'
  | 'general-china-tech'
  | 'general-history'
  | 'general-world';

export interface TopicDossier {
  rawTopic: string;
  cleanTopic: string;
  shortTitle: string;
  pillar: PillarId;
  subDomain: FineSubDomain;
  subject: string;          // 核心主角（如「清程极智与华为昇腾 950DT」「安西白发军」「故宫榫卯斗拱」）
  eventAction: string;      // 核心事件/核心看点
  entities: string[];       // 抽取到的实体/型号/专有名词
  orgs: string[];           // 机构/企业/品牌
  places: string[];         // 地理坐标
  eraOrTime: string;        // 时间/朝代锚点
  metrics: MetricFact[];    // 带语境标签的真实数据指标
  primaryMetric: MetricFact | null;
  factSentences: string[];  // 从摘要+原文抓取并去噪后的高信息密度事实句
  sourceArticleUsed: boolean;
  resolvedSourceUrl?: string;
  articleImages: string[];  // 从原文网页抓取的高清实拍配图候选 URL
  highlights: string[];     // 原文挖出的王炸亮点（如「登顶英伟达 RoboLab」「5年投入30亿元」）
  sourceLabel: string;
  cleanSummary: string;
  keywords: string[];       // 面向实拍视频检索的精准英文关键词
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const KNOWN_PLACES = [
  '鄂托克旗', '鄂尔多斯', '内蒙古', '呼和浩特', '大辛庄', '济南', '山东', '广东', '粤港澳',
  '新疆', '塔克拉玛干', '青海', '甘肃', '河西走廊', '敦煌', '四川', '成都', '都江堰', '三星堆',
  '北京', '故宫', '紫禁城', '上海', '深圳', '杭州', '西安', '长安', '洛阳', '开封', '泉州',
  '南京', '哈尔滨', '辽宁', '海南', '酒泉', '文昌', '安西', '西域', '龟兹', '北庭', '碎叶',
  '马里亚纳海沟', '加州', '旧金山', '洛杉矶', '华尔街', '底特律', '硅谷', '美国', '德国',
  '鲁尔区', '法国', '英国', '伦敦', '欧洲', '欧盟', '东京', '大阪', '日本', '首尔', '韩国',
  '马来西亚', '雅万', '老挝', '中亚', '东非', '西洋',
];

const KNOWN_ORGS = [
  '北京人形', '优必选', '宇树科技', '宇树', '智元机器人', '智元', '傅利叶', '银河通用', '星动纪元', '众擎机器人',
  '清程极智', '华为昇腾', '昇腾', '华为', 'DeepSeek', '深度求索', '通义千问', '阿里', '腾讯',
  '字节跳动', '大唐集团', '中国大唐', '大唐', '国家电网', '南方电网', '国家能源集团',
  '国电投', '华能', '华电', '中核', '中广核', '中国航天', '航天科技', '中国商飞', '中船',
  '比亚迪', '宁德时代', '中芯国际', '中芯', '寒武纪', '摩尔线程', '海光', '龙芯', '中科院',
  '小米', '蔚来', '小鹏', '理想', '大疆', '影石', '科大讯飞', '百度', '联想', '中兴',
  '奥迪', '大众', '奔驰', '宝马', '波音', '空客', '三星', '台积电', '英伟达', 'OpenAI',
  'Anthropic', 'Google', '特斯拉', '美联储', '高田', '神户制钢', '丰田', '日产', '本田',
  '加州高铁局', '欧盟委员会',
];

/** 绝不允许被误抽为产品型号/品牌主语的物理单位与通用缩写 */
const UNIT_AND_ACRONYM_STOPWORDS = new Set([
  'kg', 'g', 'mg', 't', 'lb', 'oz', 'mm', 'cm', 'dm', 'm', 'km', 'um', 'nm', 'pm',
  'ms', 'ns', 'us', 's', 'sec', 'min', 'h', 'hr', 'hz', 'khz', 'mhz', 'ghz', 'thz',
  'wh', 'kwh', 'mwh', 'gwh', 'twh', 'mah', 'ah', 'kw', 'mw', 'gw', 'tw', 'w', 'v', 'mv', 'kv', 'a', 'ma',
  'gb', 'tb', 'mb', 'kb', 'pb', 'bps', 'kbps', 'mbps', 'gbps', 'tbps', 'flops', 'tflops', 'tops', 'token', 'tok',
  'fps', 'ppi', 'dpi', 'hdr', 'sdr', 'rgb', 'led', 'oled', 'lcd', 'usb', 'hdmi', 'nfc', 'gps', 'lte',
  'dof', 'mtbf', 'bom', 'roi', 'kpi', 'okr', 'erp', 'crm', 'ceo', 'cto', 'cfo', 'coo', 'ipo', 'pr', 'hr',
  'ai', 'it', 'ip', 'id', 'os', 'ui', 'ux', 'vr', 'ar', 'mr', 'xr', 'ev', 'rv', 'suv', 'mpv',
  'b2b', 'b2c', 'c2c', 'saas', 'paas', 'iaas', 'api', 'sdk', 'app', 'vip', 'pdf', 'ppt', 'nba', 'gdp', 'cpi', 'pmi',
  'vs', 'pro', 'max', 'ultra', 'plus', 'mini', 'air', 'lite', 'se', 'gt', 'rs', 'hd', 'fhd', 'uhd', 'cn', 'en',
]);

const PUBLISHER_SUFFIX_REGEX =
  /\s*[-—|｜]\s*(?:国际新能源网|中国日报网|新华网|财联社|第一财经|凤凰网.*|东方财富网|观察者网|21财经|每日经济新闻|中国经济网|京报网|新浪网|IT之家|中新网|中新社|界面新闻|澎湃新闻|36氪|虎嗅|机器之心|量子位|BBC|DW\.com).*$/i;

const NEWS_LEAD_NOISE_REGEX =
  /^(?:(?:IT之家|中新社|中新网|新华社|财联社|澎湃新闻|界面新闻|央视新闻|环球网|参考消息)[^\u4e00-\u9fa5]{0,4}[\u4e00-\u9fa5]{0,8}?\d{1,2}\s*月\s*\d{1,2}\s*日(?:电|消息|讯)[：:，,\s]*(?:\([^)]{1,18}\)\s*)?)/i;

const NOISE_SENTENCE_REGEX =
  /求观众老爷|给点三连|一键三连|点个关注|你们的支持就是我|点击下方|关注公众号|扫码领取|广告合作|广告声明|节省甄选时间|结果仅供参考|所有文章均包含本声明|用于传递更多信息|现汇率约合|免责声明|版权归属|未经授权|责任编辑|编辑[：:]|记者[：:]|本文来源|原标题[：:]|延伸阅读|相关阅读|点击查看|下载客户端|扣子搜|评论区留言|转发抽奖|打开APP|图源[：:]|如图所示|见下图|上图所示|此前报道|往期回顾|欢迎在评论区|点击关注|软媒旗下网站|软媒旗下软件|爱科技，爱这里|最会买|魔方\s*最会买|线索投递/i;

const DANGLING_END_REGEX =
  /(?:支撑|带动|推动|实现|达到|提供|打造|构建|成为|突破|涵盖|包括|助力|促进|引领|服务|覆盖|满足|解决|提升|降低|形成|开展|加快|深化|加强|持续|进一步|不断|有效|充分|其中|同时|并且|以及|或者|但是|然而|因为|所以|因此|通过|依托|基于|围绕|针对|关于|对于|随着|按照|根据|凭借|依靠|利用|采用|使用|搭载|配置|用于|属于|具有|拥有|包含|涉及|面临|处于|位于|来到|进入|走向|迈向|开启|启动|完成|进行|推进|落实|完善|优化|强化|扩大|提高|增强|改善|保障|确保|坚持|全面|深入|积极|稳步|已经|正在|将要|将会|即将|拟于|计划|预计|有望|宣布|介绍|表示|透露|指出|强调|称|中|的|地|得|与|和|及|并|将|把|被|让|为|向|对|从|在|以|于|至|到|时|分)$/;

/**
 * 清理被 RSS 摘要截断留下的半截悬空尾巴（如 "我国可再生能源发电量达4.2万亿千瓦时，支撑" -> "我国可再生能源发电量达4.2万亿千瓦时"）
 */
export function trimDanglingTruncatedClause(sentence: string): string {
  let s = sentence.replace(/(?:\.{2,}|…+)\s*$/, '').replace(/[，,；;：:\s]+$/, '').trim();
  if (!s) return '';

  // 循环检查最后一个逗号后的短尾巴：若是截断悬空词或 <=4 字无完整谓宾短残片，直接回退到逗号前
  for (let guard = 0; guard < 3; guard++) {
    const lastComma = Math.max(s.lastIndexOf('，'), s.lastIndexOf(','), s.lastIndexOf('；'));
    if (lastComma < 10) break;
    const tail = s.slice(lastComma + 1).trim();
    if (DANGLING_END_REGEX.test(tail) || (tail.length <= 4 && !/[。！？!?]$/.test(tail))) {
      s = s.slice(0, lastComma).trim();
      continue;
    }
    break;
  }

  // 如果整句无逗号却以明显悬空及物动词/介词结尾，判为截断残句直接丢弃
  if (DANGLING_END_REGEX.test(s)) return '';
  return s;
}

/**
 * 清除句首孤立的新闻发稿时间戳（如 "12月18日15时10分，"、"北京时间12月18日，"），
 * 防止字幕与口播出现 "先看最核心的事实：12月18日15时10分" 这类无意义残句
 */
export function stripLeadingTimestamp(text: string): string {
  return text
    .replace(
      /^(?:北京时间|当地时间|据报道|据悉|近日|日前|昨日|今日|今天上午|今天下午|今晨|今晚)?\s*(?:(?:19|20)\d{2}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日(?:\s*\d{1,2}\s*[时点:：]\s*\d{0,2}\s*分?)?(?:许|左右)?\s*[，,：:\s]*/i,
      ''
    )
    .replace(/^(?:今天|昨日|日前|近日|最新消息|最新进展)[，,：:\s]+/, '')
    .trim();
}

/**
 * 判断句子是否包含真正有信息量的量化指标（排除纯日期/钟点如 "12月18日15时10分"）
 */
export function hasRealQuantitativeMetric(text: string): boolean {
  const withoutDates = text
    .replace(/(?:19|20)\d{2}\s*年(?:\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?)?/g, '')
    .replace(/\d{1,2}\s*月\s*\d{1,2}\s*日/g, '')
    .replace(/\d{1,2}\s*[时点:：]\s*\d{1,2}\s*分?/g, '');
  return /\d+(?:\.\d+)?\s*(?:%|％|倍|万|亿|千|百|MW|GW|kW|kWh|MWh|GWh|Token\/s|tok\/s|km\/h|km|公里|米|纳米|nm|毫秒|秒|小时|年|天|张|卡|台|座|次|美元|元|吨|千瓦|兆瓦|吉瓦|GB|TB)/i.test(
    withoutDates
  );
}

/**
 * 边界安全的短标题生成：绝不把英文型号或数字单位从中间截断（如防止 `1321 Token/s` 被截成 `1321 Tok`）
 */
export function makeSafeShortTitle(rawTitle: string, maxUnits = 16): string {
  const clean = rawTitle
    .replace(PUBLISHER_SUFFIX_REGEX, '')
    .replace(/[？！?!。…]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length <= maxUnits) return clean;

  // 优先按冒号/破折号取信息最完整的一段
  const byColon = clean
    .split(/[：:—–！!]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byColon.length >= 2) {
    const lead = byColon[0];
    if (lead.length >= 4 && lead.length <= maxUnits + 2) return lead;
  }

  // 其次按逗号/顿号，如果第一段有关键数字/核心短语且长度适中
  const byComma = clean
    .split(/[，,、]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byComma[0] && byComma[0].length >= 5 && byComma[0].length <= maxUnits + 2) {
    return byComma[0];
  }

  // 按词元边界安全截断（把连续英文/数字/符号型号视为不可拆分的整体 token）
  const tokens = clean.match(/[A-Za-z0-9]+(?:[._/+-][A-Za-z0-9]+)*|[\u4e00-\u9fa5]|[^\s]/g) ?? [];
  let acc = '';
  for (const tk of tokens) {
    if (acc.length + tk.length > maxUnits && acc.length >= 6) break;
    acc += tk;
  }
  return acc.replace(/[，,、：:（(【\s+-]+$/g, '').trim() || clean.slice(0, maxUnits);
}

/**
 * 纠偏防跑题守卫：修正明显跨赛道误判
 */
export function normalizePillarForTopic(topic: string, requested: PillarId, summary = ''): PillarId {
  const text = `${topic} ${summary}`;
  const isModernEnergyOrTech =
    /新能源|绿电|光伏|风电|并网|负荷|MW|GW|千瓦|发电|电站|电网|储能|芯片|算力|大模型|推理|Token\/s|昇腾|DeepSeek|机器人|航天|高铁|特高压|核聚变|量子|无人机|深海|项目获批|C919|北斗/i.test(
      text
    );
  const isRealHistory =
    /考古|遗址|城址|商代|夏商|西周|出土|文物|青铜|三星堆|故宫|紫禁城|敦煌|盛唐|唐朝|唐代|安西|宋代|北宋|明代|汉代|秦朝|都江堰|大运河|丝绸之路|郑和|非遗|建城史|天工开物|永乐大典|榫卯/.test(
      text
    );
  const isWest =
    /美国|美债|美联储|华尔街|硅谷|加州|底特律|波音|欧洲|欧盟|德国|法国|英国|日本|日元|东京|韩国|首尔|财阀|奥迪|大众|奔驰|731部队/.test(
      text
    );

  if (requested === 'huaxia-history' && isModernEnergyOrTech && !isRealHistory) {
    return 'china-tech';
  }
  if (requested === 'china-tech' && isRealHistory && !isModernEnergyOrTech) {
    return 'huaxia-history';
  }
  if (requested === 'huaxia-history' && isWest && !isRealHistory) {
    return 'west-insight';
  }
  return requested;
}

export function detectFineSubDomain(topic: string, summary: string, pillar: PillarId): FineSubDomain {
  const t = `${topic} ${summary}`;

  if (pillar === 'china-tech') {
    if (/Token\/s|推理|大模型|DeepSeek|千问|开源模型|AI|智能体|算法|训练|多模态/i.test(t)) {
      return 'ai-inference-model';
    }
    if (/芯片|昇腾|光刻|半导体|晶圆|纳米|算力卡|GPU|NPU|加速卡|海光|龙芯|寒武纪/i.test(t)) {
      return 'chip-semiconductor';
    }
    if (/机器人|具身智能|灵巧手|机械臂|宇树/i.test(t)) {
      return 'robotics-embodied';
    }
    if (/绿电|并网|负荷|MW|GW|千瓦|发电|电站|电网|储能|特高压|风电|光伏/i.test(t) && !/汽车|智驾|比亚迪|车企/.test(t)) {
      return 'green-grid-power';
    }
    if (/新能源车|新能源汽车|电动车|固态电池|动力电池|智驾|比亚迪|宁德时代|锂电/i.test(t)) {
      return 'ev-battery-auto';
    }
    if (/高铁|大桥|基建|复兴号|冻土|铁路|桥梁|沉管|通道|隧道|C919|大飞机/i.test(t)) {
      return 'rail-bridge-infra';
    }
    if (/量子|核聚变|人造太阳|EAST|托卡马克|超导/i.test(t)) {
      return 'quantum-fusion-science';
    }
    if (/航天|空间站|天宫|嫦娥|神舟|长征|火箭|北斗|天眼|深海|奋斗者|月球|卫星/i.test(t)) {
      return 'aerospace-deepsea';
    }
    return 'general-china-tech';
  }

  if (pillar === 'huaxia-history') {
    if (/考古|遗址|城址|商代|夏商|西周|三星堆|出土|文物|大辛庄|青铜|建城史|兵马俑/.test(t)) {
      return 'archaeology-ruins';
    }
    if (/都江堰|大运河|故宫|紫禁城|榫卯|斗拱|活字印刷|水运仪象台|交子|天工开物|永乐大典|水利|古代科技/.test(t)) {
      return 'ancient-architecture-tech';
    }
    if (/安西|白发军|将军|老兵|孤守|张骞|霍去病|岳飞|戚继光|北伐|边塞|遗憾|殉国/.test(t)) {
      return 'historical-military-figure';
    }
    if (/郑和|西洋|丝绸|河西|宝船|泉州|刺桐港|海上丝路/.test(t)) {
      return 'silkroad-maritime';
    }
    return 'dynasty-culture';
  }

  // west-insight
  if (/高铁|加州|基建|铁路|电网|桥梁|烂尾/.test(t)) {
    return 'west-infra-project';
  }
  if (/美债|美联储|通胀|CPI|利率|汇率|日元|华尔街|停摆|债务|财政|金融/.test(t)) {
    return 'west-finance-debt';
  }
  if (/日本|东京|韩国|首尔|财阀|生育率|造假|世博会|731/.test(t)) {
    return 'east-asia-industry-society';
  }
  if (/欧洲|欧盟|德国|法国|英国|波音|大众|奥迪|奔驰|宝马|能源危机|关厂|裁员|去工业化|外迁|铁锈带|底特律/.test(t)) {
    return 'west-industry-energy';
  }
  return 'general-world';
}

function cleanTextFragment(raw: string): string {
  const decoded = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(NEWS_LEAD_NOISE_REGEX, '')
    .replace(PUBLISHER_SUFFIX_REGEX, '');

  return stripMediaEditorialNotes(decoded)
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoFactSentences(text: string): string[] {
  const cleaned = cleanTextFragment(text);
  if (!cleaned) return [];
  const rawParts = cleaned
    .split(/[。！？!?\n]+/)
    .map((s) => trimDanglingTruncatedClause(stripLeadingTimestamp(s.replace(/^[\s，,；;：:·\-—]+/, '').trim())))
    .filter((s) => s.length >= 14 && s.length <= 160);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of rawParts) {
    if (NOISE_SENTENCE_REGEX.test(part)) continue;
    // 跳过仅剩时间/地点没有谓语动作的残句
    if (/^\d{1,2}月\d{1,2}日/.test(part) && part.length < 22) continue;
    const norm = part.replace(/[\s，,、。；;：:]/g, '').toLowerCase();
    if (norm.length < 10 || seen.has(norm)) continue;
    seen.add(norm);
    unique.push(part);
  }
  return unique;
}

/**
 * 从 HTML 正文中低侵入提取真实新闻段落（仅取 <article> / <p> 中高信息密度中文段落）
 */
function extractParagraphsFromHtml(html: string): string[] {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ');

  const pMatches = [...withoutScripts.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
  const paragraphs: string[] = [];
  for (const m of pMatches) {
    const text = cleanTextFragment(m[1] ?? '');
    const zhCount = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
    if (zhCount < 14 || text.length > 360) continue;
    if (NOISE_SENTENCE_REGEX.test(text)) continue;
    paragraphs.push(text);
    if (paragraphs.length >= 10) break;
  }
  return paragraphs;
}

function extractArticleImageUrls(html: string, baseUrl: string): string[] {
  const withoutChrome = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ');

  // 优先从文章正文容器截取（避免非贪婪 </div> 被 IT之家 等内层 div 提前截断！）
  const articleMatch = withoutChrome.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  let scope = articleMatch ? articleMatch[1] : withoutChrome;
  const paraStart = withoutChrome.search(/id=["'](?:paragraph|article|content|post_content)["']/i);
  if (!articleMatch && paraStart >= 0) {
    const tail = withoutChrome.slice(paraStart);
    const stopIdx = tail.search(/class=["'](?:post_author|related_post|related|comment|share|ad-tips|soft-footer|footer)/i);
    scope = stopIdx > 100 ? tail.slice(0, stopIdx) : tail.slice(0, 12000);
  }

  const BAD_IMG_PATTERN =
    /(?:logo|icon|avatar|emoji|sprite|qrcode|qr_|wx_code|wechat|banner_ad|ads?\/|pixel|tracker|button|arrow|loading|placeholder|blank\.|spacer\.|1x1|favicon|\.svg(?:\?|$)|\.gif(?:\?|$)|lazy|grey\.png)/i;

  const urls: string[] = [];
  const seen = new Set<string>();
  // 先显式捕获 IT之家 newsuploadfiles 高清原图直链
  for (const m of scope.matchAll(/https?:\/\/img\.ithome\.com\/newsuploadfiles\/[^"'\s)<>]+/gi)) {
    const abs = m[0];
    const norm = abs.split('?')[0].toLowerCase();
    if (!seen.has(norm) && !BAD_IMG_PATTERN.test(abs)) {
      seen.add(norm);
      urls.push(abs);
    }
  }
  const imgTags = [...scope.matchAll(/<img\b([^>]+)>/gi)];
  for (const m of imgTags) {
    const attrs = m[1] ?? '';
    const pickAttr = (name: string) => {
      const am = attrs.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
      return am?.[1]?.trim();
    };
    let src = pickAttr('data-original') || pickAttr('data-src') || pickAttr('src') || '';
    if (!src) continue;
    if (src.startsWith('data:')) continue;
    if (src.startsWith('//')) src = `https:${src}`;
    try {
      const abs = new URL(src, baseUrl).toString();
      if (!/^https?:\/\//i.test(abs)) continue;
      if (BAD_IMG_PATTERN.test(abs)) continue;
      // 跳过明显小于 320px 的缩略图标
      const wAttr = Number(pickAttr('width') ?? 0);
      const hAttr = Number(pickAttr('height') ?? 0);
      if ((wAttr > 0 && wAttr < 320) || (hAttr > 0 && hAttr < 220)) continue;
      const norm = abs.split('?')[0].toLowerCase();
      if (seen.has(norm)) continue;
      seen.add(norm);
      urls.push(abs);
      if (urls.length >= 6) break;
    } catch {
      // ignore invalid url
    }
  }
  return urls.slice(0, 6);
}

/**
 * 抓取原文网页中的高价值事实句与正文高清配图（超时 5s，失败静默降级，绝不阻塞主流程）
 */
async function fetchArticleContent(url?: string): Promise<{ sentences: string[]; images: string[] }> {
  if (!url || !/^https?:\/\//i.test(url)) return { sentences: [], images: [] };
  // B站短链与视频页为 SPA，HTML 正文无新闻段落，直接跳过
  if (/b23\.tv|bilibili\.com|news\.google\.com/i.test(url)) return { sentences: [], images: [] };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      redirect: 'follow',
    });
    clearTimeout(timer);
    if (!res.ok) return { sentences: [], images: [] };
    const contentType = res.headers.get('content-type') ?? '';
    if (!/html|text/i.test(contentType)) return { sentences: [], images: [] };

    const buf = Buffer.from(await res.arrayBuffer());
    const html = buf.toString('utf-8');
    // 若检测到明显 GBK 乱码且替换字符过多，放弃避免污染文案
    const replacementCount = (html.match(/\uFFFD/g) ?? []).length;
    if (replacementCount > 20) return { sentences: [], images: [] };

    const paragraphs = extractParagraphsFromHtml(html);
    const sentences: string[] = [];
    for (const p of paragraphs) {
      sentences.push(...splitIntoFactSentences(p));
    }
    const images = extractArticleImageUrls(html, res.url || url);
    return { sentences: sentences.slice(0, 14), images };
  } catch {
    return { sentences: [], images: [] };
  }
}

/**
 * 通用「参数人话翻译器」（对标何同学/影视飓风/小Lin说）：
 * 把冰冷数字瞬间转化为观众大脑能直接“看见”的日常参照物！
 */
export function humanizeMetric(
  compactVal: string,
  around: string
): { humanAnalogy: string; metaphorType: 'weight' | 'reach' | 'endurance' | 'money' | 'speed' } | undefined {
  const numMatch = compactVal.match(/(\d+(?:\.\d+)?)/);
  const num = numMatch ? Number(numMatch[1]) : 0;

  if (/kg|公斤|千克/i.test(compactVal) && num > 0) {
    const kg = /kg|公斤|千克/i.test(compactVal) ? num : 0;
    if (kg >= 8 && kg <= 15) return { humanAnalogy: '≈ 1整箱矿泉水', metaphorType: 'weight' };
    if (kg > 15 && kg <= 30) return { humanAnalogy: `≈ ${Math.round(kg * 2)}斤重物`, metaphorType: 'weight' };
    if (kg > 30) return { humanAnalogy: `≈ ${(kg / 60).toFixed(1)}个成年人`, metaphorType: 'weight' };
    return { humanAnalogy: `≈ ${Math.round(kg * 2)}斤`, metaphorType: 'weight' };
  }
  if (/千小时级/.test(compactVal)) {
    return { humanAnalogy: '≈ 连干41天不宕机', metaphorType: 'endurance' };
  }
  if (/万小时级/.test(compactVal)) {
    return { humanAnalogy: '≈ 全年无休扛416天', metaphorType: 'endurance' };
  }
  if (/小时/.test(compactVal) && num >= 100 && !/GPU/i.test(around)) {
    return { humanAnalogy: `≈ 连续${Math.round(num / 24)}天不停机`, metaphorType: 'endurance' };
  }
  if (/小时/.test(compactVal) && /GPU/i.test(around)) {
    return { humanAnalogy: '≈ 百卡昼夜连跑42天', metaphorType: 'speed' };
  }
  if (/米/.test(compactVal) && !/公里|纳米|mm|cm/.test(compactVal) && num > 0) {
    if (num >= 1.7 && num <= 2.4) return { humanAnalogy: '≈ 举手过头顶作业圈', metaphorType: 'reach' };
    return { humanAnalogy: `≈ ${num}米立体空间`, metaphorType: 'reach' };
  }
  if (/亿元|亿美元|亿/.test(compactVal) && num > 0 && /投入|投资|补贴|预算|砸|生态|资助|成本/.test(around)) {
    if (/5\s*年/.test(around) && num >= 10) {
      return { humanAnalogy: `≈ 每天砸${Math.round((num * 10000) / (5 * 365))}万元`, metaphorType: 'money' };
    }
    return { humanAnalogy: `真金白银${compactVal}`, metaphorType: 'money' };
  }
  if (/Token\/s|tok\/s/i.test(compactVal) && num >= 200) {
    return { humanAnalogy: `≈ 1秒吐${Math.max(1, Math.round(num / 600))}页A4纸`, metaphorType: 'speed' };
  }
  return undefined;
}

function extractViralHighlights(sentences: string[]): string[] {
  const hits: string[] = [];
  for (const s of sentences) {
    if (/登顶|全球榜|榜单|第一梯队|冠军|世界第一|突破纪录|投入\s*\d+\s*亿|生态资源|算力扶持|共生计划/.test(s)) {
      hits.push(s);
    }
  }
  return hits.slice(0, 4);
}

function resolveAutoSourceUrlFromCache(cleanTopic: string, explicitUrl?: string): string | undefined {
  if (explicitUrl && /^https?:\/\//i.test(explicitUrl)) return explicitUrl;
  try {
    const cached = store.getCachedTopics?.() ?? [];
    const norm = (s: string) => s.replace(/[\s，,。；;：:！？!?“”"‘'’「」《》\-—丨|｜]/g, '').toLowerCase();
    const target = norm(cleanTopic);
    if (target.length < 6) return undefined;
    const targetBigrams = new Set<string>();
    for (let i = 0; i < target.length - 1; i++) targetBigrams.add(target.slice(i, i + 2));

    let bestUrl: string | undefined;
    let bestScore = 0;
    for (const item of cached) {
      if (!item.url || !/^https?:\/\//i.test(item.url)) continue;
      const cand = norm(item.title || '');
      if (cand === target) return item.url;
      let hit = 0;
      for (let i = 0; i < cand.length - 1; i++) {
        if (targetBigrams.has(cand.slice(i, i + 2))) hit++;
      }
      const ratio = hit / Math.max(1, Math.min(target.length - 1, cand.length - 1));
      if (ratio >= 0.72 && ratio > bestScore) {
        bestScore = ratio;
        bestUrl = item.url;
      }
    }
    return bestUrl;
  } catch {
    return undefined;
  }
}

    // 保留现有位置（下方将 humanAnalogy 挂载进 results）
function extractMetricsWithContext(text: string): MetricFact[] {
  const regex =
    /(?:[$￥]?\d+(?:\.\d+)?\s*(?:Token\/s|tokens\/s|tok\/s|TFLOPS|TOPS|GB\/s|TB\/s|Gbps|Mbps|MW|GW|kW|GWh|MWh|kWh|nm|纳米|万亿千瓦时|亿千瓦时|千瓦时|万千瓦|兆瓦|吉瓦|万公里|公里|km\/h|kg|公斤|千克|吨|万人|万亿|亿元|亿美元|万美元|亿|万亩|万|%|％|毫秒|千小时级?|百小时|万小时|小时|自由度|DoF|牛米|N·m|年|余年|载|倍|座|套|颗|张|台|艘|坊|次|米|mm|cm)|(?:千小时级|万小时级|百小时级|[一二两三四五六七八九十百千万余]{2,6}(?:余年|年|载|余次|次|万公里|公里|亿美元|亿元|亿|万亩|万|倍|座|艘|坊|小时级?)))/gi;

  const results: MetricFact[] = [];
  const seenVal = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawVal = match[0].replace(/\s+/g, ' ').trim();
    const compactVal = rawVal.replace(/\s+(?=[^\w/])/g, '').replace(/\s+(kg|mm|cm|nm|ms|MW|GW|kW|km|DoF)/i, '$1');
    if (seenVal.has(compactVal.toLowerCase())) continue;

    // 过滤纯年份日期如 "2026年" 或泛称词如 "一万" 单独无具体对象时优先让位给具体数字
    if (/^(?:19|20)\d{2}年$/.test(compactVal)) continue;
    if (/^(?:十万|百万|千万|亿万|一万)$/.test(compactVal)) continue;

    seenVal.add(compactVal.toLowerCase());
    const start = Math.max(0, match.index - 16);
    const end = Math.min(text.length, match.index + match[0].length + 14);
    const around = text.slice(start, end).replace(/\s+/g, ' ').trim();

    const before = text
      .slice(Math.max(0, match.index - 12), match.index)
      .split(/[，,。！？!?\s：:；;]/)
      .pop()
      ?.trim() ?? '';
    const after = text
      .slice(match.index + match[0].length, Math.min(text.length, match.index + match[0].length + 10))
      .split(/[，,。！？!?\s：:；;]/)[0]
      ?.trim() ?? '';

    let label = '';
    if (/Token\/s|tok\/s/i.test(compactVal)) label = '单请求实测推理速度';
    else if (/毫秒/.test(compactVal)) label = '单Token生成耗时';
    else if (/kg|公斤|千克/i.test(compactVal) && /负载|举|提|搬|重/.test(around)) label = '单臂最高负载';
    else if (/kg|公斤|千克/i.test(compactVal)) label = before.replace(/达|为|约|最高/, '').slice(0, 10) || '负载/重量';
    else if (/小时级?/.test(compactVal) && /无故障|MTBF|连续/.test(around)) label = '平均无故障时间';
    else if (/米/.test(compactVal) && /覆盖|作业|臂展|工作空间/.test(around)) label = '全空间作业覆盖';
    else if (/张/.test(compactVal) && /昇腾|卡|GPU|NPU|芯片/i.test(around)) label = '单机加速卡配置';
    else if (/MW|GW|千瓦|兆瓦|吉瓦/i.test(compactVal)) label = '核准装机容量';
    else if (/%|％/.test(compactVal) && /通胀|CPI|涨|跌|占比|降/i.test(around)) label = before || after || '核心同比变化';
    else if (/地震/.test(around) && /次/.test(compactVal)) label = '历经地震实测';
    else if (/孤守|驻扎/.test(around) && /年/.test(compactVal)) label = '孤军守土跨度';
    else if (before.length >= 2 && before.length <= 10) label = before.replace(/(?:最高|达到|高达|可达|超过|约为|达|为|约|覆盖)$/, '') || before;
    else if (after.length >= 2 && after.length <= 10) label = after;
    else label = '关键实测指标';

    const humanized = humanizeMetric(compactVal, around);
    results.push({
      value: compactVal,
      label: label.replace(/^[的在由向对为与和]+/, '').slice(0, 12) || '核心指标',
      rawSnippet: around,
      humanAnalogy: humanized?.humanAnalogy,
      metaphorType: humanized?.metaphorType,
    });
  }

  // 优先级重排：带明确单位数值（如 11kg、2米、54.9%、1321 Token/s）优先排在最前
  return results.sort((a, b) => {
    const score = (m: MetricFact) => {
      let s = 0;
      if (/\d/.test(m.value)) s += 6;
      if (/kg|Token\/s|MW|GW|%|％|亿|万|倍|小时|米/i.test(m.value)) s += 4;
      if (m.label && m.label !== '关键实测指标' && m.label !== '核心指标') s += 3;
      return s;
    };
    return score(b) - score(a);
  });
}

/**
 * 提取专有名词、产品型号（如 昇腾 950DT、DeepSeek-V4.1-Flash、C919、EAST、安西白发军、大辛庄遗址）
 */
function extractEntities(cleanTopic: string, summary: string, orgs: string[], places: string[]): string[] {
  const combined = `${cleanTopic} ${summary}`;
  const found: string[] = [];
  const add = (e: string) => {
    const s = e.trim();
    if (!s || s.length < 2) return;
    if (UNIT_AND_ACRONYM_STOPWORDS.has(s.toLowerCase())) return;
    // 剔除纯数字结尾被截取出来的物理单位（如单独出现的 "kg" / "ms"）
    if (/^[a-z]{1,3}$/.test(s) && !/^(?:ai|5g|6g)$/i.test(s)) return;
    if (!found.some((x) => x.toLowerCase() === s.toLowerCase())) {
      found.push(s);
    }
  };

  // 1. 已知机构优先（确保「北京人形」等主体排在最前）
  for (const o of orgs) add(o);

  // 2. 中文产品名 + 版本号型号（优先精准命中专名，严禁把「机器人天轶3.0」截成「器人天轶3.0」！）
  const knownZhModels =
    combined.match(/(?:天轶|天工|星河|灵犀|猎鹰|鸿蒙|问界|智界|享界|鲲鹏|飞腾|蛟龙|奋斗者|麒麟|乾坤|盘古|豆包|千问|文心|混元|星火)\s*(?:V?\d+\.\d+(?:\.\d+)?|[A-Z]\d+(?:\.\d+)?)/g) ??
    [];
  for (const zm of knownZhModels) {
    add(zm.replace(/\s+/g, ' ').trim());
  }
  if (knownZhModels.length === 0) {
    const zhModelMatches =
      combined.match(/[\u4e00-\u9fa5]{2,4}\s*(?:V?\d+\.\d+(?:\.\d+)?|[A-Z]\d+(?:\.\d+)?)/g) ?? [];
    for (const zm of zhModelMatches) {
      const cleaned = zm
        .replace(/^(?:.*?(?:机器人|发布|推出|最新款|新款|旗下|型号|代号))/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length >= 3 && cleaned.length <= 12) add(cleaned);
    }
  }

  // 3. 英文/数字混合产品型号（排除紧跟数字后的纯单位如 11kg、200nm）
  const modelRe = /(?:华为|昇腾|神舟|长征|嫦娥|天宫|复兴号|九章|祖冲之)?\s*[A-Za-z][A-Za-z0-9._-]{1,24}|(?:华为|昇腾|神舟|长征|嫦娥)\s*\d+[A-Za-z]*/g;
  let mm: RegExpExecArray | null;
  while ((mm = modelRe.exec(combined)) !== null) {
    const raw = mm[0].trim();
    const prevChar = mm.index > 0 ? combined[mm.index - 1] : '';
    // 如果紧挨在数字后面，说明是数字单位（如 11kg、100ms、7nm），直接跳过！
    if (/\d/.test(prevChar)) continue;
    if (UNIT_AND_ACRONYM_STOPWORDS.has(raw.toLowerCase())) continue;
    add(raw.replace(/\s+/g, ' '));
  }

  // 4. 书名号/引号中的核心对象（如 《天工开物》、「万物生」）
  const quoted = combined.match(/[《「“]([^》」”]{2,18})[》」”]/g) ?? [];
  for (const q of quoted) {
    add(q.replace(/[《》「」“”]/g, ''));
  }

  // 5. 历史/科技高频专有词
  const specialTerms = combined.match(
    /安西白发军|安西都护府|安西军|绿电直连|榫卯斗拱|水密隔舱|鱼嘴分水|飞沙堰|宝瓶口|活字印刷|水运仪象台|青铜神树|黄金面具|黄金面罩|特高压|可控核聚变|具身智能|轮式人形机器人|人形机器人|开物工具链|灵巧手|月背采样|开源大模型|超级推理|超高速推理|加州高铁|铁锈带|财阀经济|731部队|大辛庄遗址|商代城址|莫高窟|刺桐港|京杭大运河|天工开物|永乐大典/g
  ) ?? [];
  for (const s of specialTerms) add(s);

  // 6. 已知地名
  for (const p of places) add(p);

  return found.slice(0, 10);
}

/** 具名主角词：一旦命中直接作为全片叙事主角（如「安西白发军」「加州高铁」「731部队」） */
const NAMED_SUBJECT_TERMS = [
  '安西白发军', '安西都护府', '加州高铁', '榫卯斗拱', '731部队', '大辛庄遗址', '商代城址',
  '莫高窟', '刺桐港', '京杭大运河', '天工开物', '永乐大典', '铁锈带', '青铜神树', '黄金面具',
  '水运仪象台', '都江堰', '三星堆', '郑和', '张骞', '兵马俑', '交子',
];
/** 地标前缀：具名主角较短时自动补全地标（如「榫卯斗拱」→「故宫榫卯斗拱」） */
const LANDMARK_PREFIXES = ['故宫', '紫禁城', '敦煌', '泉州', '济南', '开封', '长安'];
/** 泛化项目词：需要和机构组合成主角（如「大唐」+「绿电直连」→「大唐绿电直连项目」） */
const GENERIC_PROJECT_TERMS = [
  '绿电直连', '特高压', '可控核聚变', '具身智能', '人形机器人', '开源大模型', '超高速推理',
  '超级推理', '月背采样', '固态电池', '量子计算',
];

function inferSubjectAndAction(
  cleanTopic: string,
  combined: string,
  entities: string[],
  orgs: string[],
  places: string[]
): { subject: string; eventAction: string } {
  const parts = cleanTopic
    .split(/[：:，,！!]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const mainClause =
    parts.find((p) => (p.match(/[\u4e00-\u9fa5]/g) ?? []).length >= 5) ?? parts[0] ?? cleanTopic;
  const eventAction = mainClause.length <= 28 ? mainClause : makeSafeShortTitle(mainClause, 24);

  // 1. 具名主角优先（按原文出现顺序）
  const named = NAMED_SUBJECT_TERMS.filter((t) => combined.includes(t)).sort(
    (a, b) => combined.indexOf(a) - combined.indexOf(b)
  );
  if (named[0]) {
    const lm = LANDMARK_PREFIXES.find((p) => cleanTopic.includes(p) && !named[0].includes(p));
    return { subject: lm && named[0].length <= 6 ? `${lm}${named[0]}` : named[0], eventAction };
  }

  // 2. 标题中同时出现两家机构 → 联合主角（如「清程极智与华为昇腾」）
  const titleOrgs = orgs.filter((o) => cleanTopic.includes(o));
  if (titleOrgs.length >= 2) {
    return { subject: `${titleOrgs[0]}与${titleOrgs[1]}`, eventAction };
  }

  // 3. 机构 + 泛化项目词（仅当项目词出现在标题中时才拼接，避免正文提到「标杆项目」把「北京人形」拼成「北京人形具身智能项目」！）
  const leadOrg = titleOrgs[0] ?? orgs[0];
  const generic = GENERIC_PROJECT_TERMS.find((t) => cleanTopic.includes(t));
  if (leadOrg && generic && !leadOrg.includes(generic.slice(0, 2)) && /项目|工程|示范/.test(cleanTopic)) {
    const suffix = /项目/.test(cleanTopic) ? '项目' : /工程/.test(cleanTopic) ? '工程' : '';
    return { subject: `${leadOrg}${generic}${suffix}`, eventAction };
  }
  if (leadOrg) {
    return { subject: leadOrg, eventAction };
  }

  // 4. 通用中文主语提取（核心动作动词前 2~8 字），优先于兜底型号，彻底杜绝把参数单位当成主角！
  const verbMatch = mainClause.match(/^([\u4e00-\u9fa5A-Za-z0-9]{2,8}?)(?:发布|推出|宣布|正式|上线|开源|量产|交付|亮相|建成|获批|突破|刷新|揭晓|打造)/);
  if (verbMatch?.[1] && !/^(?:最新|重磅|今天|刚刚|正式|我国|中国|全球|世界)$/.test(verbMatch[1])) {
    return { subject: verbMatch[1], eventAction };
  }

  // 4. 明确型号实体（绝不包含物理单位）
  const model = entities.find(
    (e) =>
      /[A-Za-z0-9]/.test(e) &&
      e.length >= 3 &&
      e.length <= 20 &&
      !UNIT_AND_ACRONYM_STOPWORDS.has(e.toLowerCase()) &&
      !/^\d/.test(e)
  );
  if (model) return { subject: model, eventAction };

  // 5. 地名（只取一个，绝不拼接「美国与加州」这种无意义组合）
  if (places[0]) return { subject: places[0], eventAction };
  return { subject: makeSafeShortTitle(mainClause, 10), eventAction };
}

const FILLER_CLAUSE_REGEX = /我们?|做了一期|这期视频|视频里|朋友们|观众|三连|关注|正好借着|带着看完/;

/**
 * 当事实句不足时，仅对超长复合段（>90字）按语义逗号分组合并为完整句子，绝不把正常句子切碎
 */
function expandLongFactSentences(sentences: string[]): string[] {
  const out: string[] = [];
  for (const s of sentences) {
    if (s.length <= 90) {
      out.push(s);
      continue;
    }
    const clauses = s
      .split(/[，,；;]/)
      .map((c) => c.trim())
      .filter((c) => c.length >= 4 && !FILLER_CLAUSE_REGEX.test(c));
    let buf = '';
    for (const c of clauses) {
      const next = buf ? `${buf}，${c}` : c;
      if (next.length > 72 && buf.length >= 20) {
        out.push(buf);
        buf = c;
      } else {
        buf = next;
      }
    }
    if (buf) out.push(buf);
  }
  return out.filter((x) => x.length >= 14);
}

function inferKeywordsForSubDomain(subDomain: FineSubDomain, combined: string): string[] {
  const map: Record<FineSubDomain, string[]> = {
    'ai-inference-model': ['server', 'data', 'code', 'technology', 'circuit'],
    'chip-semiconductor': ['circuit', 'microchip', 'server', 'technology', 'factory'],
    'robotics-embodied': ['robot', 'robotic', 'automation', 'factory', 'industrial'],
    'green-grid-power': ['solar', 'wind', 'energy', 'power plant', 'transmission'],
    'ev-battery-auto': ['electric car', 'car factory', 'highway', 'battery'],
    'aerospace-deepsea': ['rocket launch', 'space', 'earth orbit', 'satellite'],
    'rail-bridge-infra': ['train', 'bridge', 'highway', 'construction'],
    'quantum-fusion-science': ['science', 'laboratory', 'technology', 'energy'],
    'archaeology-ruins': ['china', 'mountain', 'fog', 'architecture', 'river', 'temple', 'sunset', 'sky'],
    'ancient-architecture-tech': ['chinese', 'temple', 'architecture', 'river', 'water', 'china', 'sunrise', 'lantern'],
    'historical-military-figure': ['mountain', 'sunset', 'clouds', 'desert', 'china', 'fog', 'fire', 'sky'],
    'silkroad-maritime': ['sunset', 'mountain', 'ocean', 'water', 'china', 'lantern', 'clouds', 'sunrise'],
    'dynasty-culture': ['china', 'temple', 'chinese', 'architecture', 'lantern', 'sunset', 'river', 'clouds'],
    'west-infra-project': ['construction', 'train', 'bridge', 'traffic', 'city', 'clouds', 'street', 'rain'],
    'west-finance-debt': ['new-york', 'money', 'office', 'building', 'city', 'night', 'traffic', 'rain'],
    'west-industry-energy': ['factory', 'industrial', 'london', 'rain', 'clouds', 'city', 'street', 'night'],
    'east-asia-industry-society': ['tokyo', 'night', 'rain', 'crowd', 'office', 'street', 'traffic', 'city'],
    'general-china-tech': ['technology', 'china', 'city', 'server', 'aerial', 'night', 'light', 'sunrise'],
    'general-history': ['china', 'temple', 'mountain', 'river', 'clouds', 'sunset', 'lantern', 'sky'],
    'general-world': ['city', 'new-york', 'office', 'street', 'traffic', 'clouds', 'night', 'building'],
  };
  const base = [...(map[subDomain] ?? map['general-china-tech'])];
  if (/日本|东京|大阪/.test(combined) && !base.includes('tokyo')) base.unshift('tokyo');
  if (/伦敦|英国|欧洲|德国/.test(combined) && !base.includes('london')) base.unshift('london');
  if (/美国|华尔街|纽约|加州/.test(combined) && !base.includes('new-york')) base.unshift('new-york');
  return [...new Set(base)].slice(0, 8);
}

/**
 * 判断候选句是否只是标题复读（如 Google News RSS 摘要里常见 "视频丨原标题 媒体名"），
 * 若无实质新增事实信息则剔除，防止镜头2出现 "先把最核心的事件讲清楚：视频丨原标题"
 */
function isHeadlineEcho(sentence: string, cleanTopic: string): boolean {
  const normSent = sentence.replace(/[\s，,。；;：:！？!?“”"‘'’「」《》\-—丨|｜]/g, '').toLowerCase();
  const normTopic = cleanTopic.replace(/[\s，,。；;：:！？!?“”"‘'’「」《》\-—丨|｜]/g, '').toLowerCase();
  if (!normSent || !normTopic) return false;
  if (normSent === normTopic) return true;
  if (normSent.includes(normTopic) && normSent.length - normTopic.length < 14) return true;
  if (normTopic.includes(normSent)) return true;

  // 计算二元组重叠率：超过 62% 且未贡献足够新信息则判为标题复读
  const topicBigrams = new Set<string>();
  for (let i = 0; i < normTopic.length - 1; i++) {
    topicBigrams.add(normTopic.slice(i, i + 2));
  }
  if (topicBigrams.size < 3) return false;
  let overlap = 0;
  const sentTotal = Math.max(1, normSent.length - 1);
  for (let i = 0; i < normSent.length - 1; i++) {
    if (topicBigrams.has(normSent.slice(i, i + 2))) overlap++;
  }
  return overlap / sentTotal >= 0.62 && normSent.length - overlap < 14;
}

/**
 * 构建完整的主题事实档案（TopicDossier）：
 * 1. 纠偏赛道与细分子领域
 * 2. 清洗标题/摘要噪声并可选抓取原文网页核心事实句
 * 3. 精准抽取主角、型号实体、真实指标及语境标签、地点、时间锚点
 */
export async function buildTopicDossier(params: {
  topic: string;
  summary?: string;
  sourceUrl?: string;
  requestedPillar: PillarId;
  fetchWebArticle?: boolean;
}): Promise<TopicDossier> {
  const rawTopic = params.topic.trim();
  const cleanTopic = stripMediaEditorialNotes(rawTopic.replace(PUBLISHER_SUFFIX_REGEX, ''))
    .replace(/\s+/g, ' ')
    .trim();
  const rawSummary = params.summary?.trim() ?? '';
  const cleanSummary = cleanTextFragment(rawSummary);

  const pillar = normalizePillarForTopic(cleanTopic, params.requestedPillar, cleanSummary);
  const subDomain = detectFineSubDomain(cleanTopic, cleanSummary, pillar);

  // 自动反查 cachedTopics 补全 sourceUrl（解决手动粘贴标题漏抓真机图和后半段干货！）
  const resolvedSourceUrl = resolveAutoSourceUrlFromCache(cleanTopic, params.sourceUrl);

  // 可选抓取原文网页补充事实句与高清产品配图（默认当有 URL 时启用，超时 5s 自动降级）
  const articleContent =
    params.fetchWebArticle !== false && resolvedSourceUrl
      ? await fetchArticleContent(resolvedSourceUrl)
      : { sentences: [], images: [] };
  const articleSentences = articleContent.sentences;
  const articleImages = articleContent.images;

  const summarySentences = splitIntoFactSentences(cleanSummary);
  // 合并并去重事实句，优先保留信息密度高（含数字/实体/因果词）的句子
  const allCandidates = [...summarySentences, ...articleSentences];
  const seen = new Set<string>();
  const scored: Array<{ text: string; score: number; order: number }> = [];

  allCandidates.forEach((sent, idx) => {
    const norm = sent.replace(/[\s，,。；;：:]/g, '').toLowerCase();
    if (seen.has(norm)) return;
    // 跳过标题复读或含未清理栏目竖杠的碎片（如 "视频丨xxx"）
    if (/[丨｜]/.test(sent) || isHeadlineEcho(sent, cleanTopic)) return;
    seen.add(norm);

    let score = idx < summarySentences.length ? 12 : 8;
    if (hasRealQuantitativeMetric(sent)) score += 7;
    if (/基于|通过|采用|搭载|实现|达到|突破|相比|由于|导致|同比|高于|低于|建立|驻扎|孤守|证明|发现|核准|正式|投运|并网|发射|意味着|解决|降低|提升/.test(sent)) {
      score += 5;
    }
    if (sent.length >= 22 && sent.length <= 105) score += 4;
    scored.push({ text: sent, score, order: idx });
  });

  // 先按信息密度选出 Top 12，再严格恢复原文叙事顺序（保证上下句因果连贯、不跳脱）
  let factSentences = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .sort((a, b) => a.order - b.order)
    .map((x) => x.text);
  if (factSentences.length < 4) {
    factSentences = expandLongFactSentences(factSentences).slice(0, 12);
  }

  const highlights = extractViralHighlights([...factSentences, cleanSummary]);
  const combinedText = [cleanTopic, cleanSummary, ...factSentences.slice(0, 8)].join('。');

  const places = KNOWN_PLACES.filter((p) => combinedText.includes(p)).sort(
    (a, b) => combinedText.indexOf(a) - combinedText.indexOf(b)
  );
  // 机构去重：按出现顺序保留首个，后续与已保留项互相包含者剔除（华为昇腾/华为/昇腾 → 华为昇腾；大唐/中国大唐 → 大唐）
  const orgs: string[] = [];
  for (const o of KNOWN_ORGS.filter((x) => combinedText.includes(x)).sort(
    (a, b) => combinedText.indexOf(a) - combinedText.indexOf(b) || b.length - a.length
  )) {
    if (orgs.some((k) => k.includes(o) || o.includes(k))) continue;
    orgs.push(o);
  }
  const metrics = extractMetricsWithContext(combinedText);
  const entities = extractEntities(cleanTopic, `${cleanSummary} ${factSentences.slice(0, 3).join(' ')}`, orgs, places);
  const { subject, eventAction } = inferSubjectAndAction(cleanTopic, combinedText, entities, orgs, places);

  const eraMatch = combinedText.match(
    /(?:商代|夏商|西周|秦朝|汉代|盛唐|唐朝|唐代|北宋|南宋|宋代|元代|明代|清代|三千年前|两千两百年前|一千三百年前|六百年|五十年|(?:19|20)\d{2}年)/
  );
  const eraOrTime = eraMatch?.[0] ?? '';

  const shortTitle = makeSafeShortTitle(cleanTopic, 15);
  const keywords = inferKeywordsForSubDomain(subDomain, combinedText);

  let sourceLabel = '公开权威资料与专题档案';
  if (resolvedSourceUrl) {
    try {
      const host = new URL(resolvedSourceUrl).hostname.replace(/^www\./, '');
      sourceLabel = `信息源：${host} · 主题事实拆解`;
    } catch {
      // keep default
    }
  } else if (orgs[0]) {
    sourceLabel = `信息参考：${orgs[0]}公开技术/新闻资料`;
  } else if (places[0]) {
    sourceLabel = `信息参考：${places[0]}公开专题与统计资料`;
  }

  return {
    rawTopic,
    cleanTopic,
    shortTitle,
    pillar,
    subDomain,
    subject,
    eventAction,
    entities,
    orgs,
    places,
    eraOrTime,
    metrics,
    primaryMetric: metrics[0] ?? null,
    factSentences,
    sourceArticleUsed: articleSentences.length > 0,
    resolvedSourceUrl,
    articleImages,
    highlights,
    sourceLabel,
    cleanSummary,
    keywords,
  };
}
