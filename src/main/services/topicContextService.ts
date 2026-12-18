import type { PillarId } from '../../shared/types';
import { stripMediaEditorialNotes } from '../../shared/speechSubtitle';

export interface MetricFact {
  value: string;
  label: string;
  rawSnippet: string;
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
  '清程极智', '华为昇腾', '昇腾', '华为', 'DeepSeek', '深度求索', '通义千问', '阿里', '腾讯',
  '字节跳动', '宇树科技', '大唐集团', '中国大唐', '大唐', '国家电网', '南方电网', '国家能源集团',
  '国电投', '华能', '华电', '中核', '中广核', '中国航天', '航天科技', '中国商飞', '中船',
  '比亚迪', '宁德时代', '中芯国际', '中芯', '寒武纪', '摩尔线程', '海光', '龙芯', '中科院',
  '奥迪', '大众', '奔驰', '宝马', '波音', '空客', '三星', '台积电', '英伟达', 'OpenAI',
  'Anthropic', 'Google', '特斯拉', '美联储', '高田', '神户制钢', '丰田', '日产', '本田',
  '加州高铁局', '欧盟委员会',
];

const PUBLISHER_SUFFIX_REGEX =
  /\s*[-—|｜]\s*(?:国际新能源网|中国日报网|新华网|财联社|第一财经|凤凰网.*|东方财富网|观察者网|21财经|每日经济新闻|中国经济网|京报网|新浪网|IT之家|中新网|中新社|界面新闻|澎湃新闻|36氪|虎嗅|机器之心|量子位|BBC|DW\.com).*$/i;

const NEWS_LEAD_NOISE_REGEX =
  /^(?:(?:IT之家|中新社|中新网|新华社|财联社|澎湃新闻|界面新闻|央视新闻|环球网|参考消息)[^\u4e00-\u9fa5]{0,4}[\u4e00-\u9fa5]{0,8}?\d{1,2}\s*月\s*\d{1,2}\s*日(?:电|消息|讯)[：:，,\s]*(?:\([^)]{1,18}\)\s*)?)/i;

const NOISE_SENTENCE_REGEX =
  /求观众老爷|给点三连|一键三连|点个关注|你们的支持就是我|点击下方|关注公众号|扫码领取|广告合作|广告声明|节省甄选时间|结果仅供参考|所有文章均包含本声明|用于传递更多信息|现汇率约合|免责声明|版权归属|未经授权|责任编辑|编辑[：:]|记者[：:]|本文来源|原标题[：:]|延伸阅读|相关阅读|点击查看|下载客户端|扣子搜|评论区留言|转发抽奖|打开APP|图源[：:]/i;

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
    .map((s) => s.replace(/^[\s，,；;：:·\-—]+/, '').trim())
    .filter((s) => s.length >= 10 && s.length <= 130);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of rawParts) {
    if (NOISE_SENTENCE_REGEX.test(part)) continue;
    const norm = part.replace(/[\s，,、。；;：:]/g, '').toLowerCase();
    if (norm.length < 8 || seen.has(norm)) continue;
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

/**
 * 抓取原文网页中的高价值事实句（超时 4.5s，失败静默降级，绝不阻塞主流程）
 */
async function fetchArticleFactSentences(url?: string): Promise<string[]> {
  if (!url || !/^https?:\/\//i.test(url)) return [];
  // B站短链与视频页为 SPA，HTML 正文无新闻段落，直接跳过
  if (/b23\.tv|bilibili\.com|news\.google\.com/i.test(url)) return [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      redirect: 'follow',
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const contentType = res.headers.get('content-type') ?? '';
    if (!/html|text/i.test(contentType)) return [];

    const buf = Buffer.from(await res.arrayBuffer());
    const html = buf.toString('utf-8');
    // 若检测到明显 GBK 乱码且替换字符过多，放弃避免污染文案
    const replacementCount = (html.match(/\uFFFD/g) ?? []).length;
    if (replacementCount > 20) return [];

    const paragraphs = extractParagraphsFromHtml(html);
    const sentences: string[] = [];
    for (const p of paragraphs) {
      sentences.push(...splitIntoFactSentences(p));
    }
    return sentences.slice(0, 14);
  } catch {
    return [];
  }
}

/**
 * 抽取带上下文语义标签的真实数字与指标（支持 Token/s、MW/GW、亿美元、万公里、张卡、倍、% 等）
 */
function extractMetricsWithContext(text: string): MetricFact[] {
  const regex =
    /(?:[$￥]?\d+(?:\.\d+)?\s*(?:Token\/s|tokens\/s|tok\/s|TFLOPS|TOPS|GB\/s|TB\/s|Gbps|Mbps|MW|GW|kW|GWh|MWh|kWh|nm|纳米|千瓦时|万千瓦|亿千瓦时|兆瓦|吉瓦|万公里|公里|km\/h|万人|万亿|亿元|亿美元|万美元|亿|万亩|万|%|毫秒|秒|年|余年|载|倍|座|套|颗|张|台|艘|坊|次|米)|(?:[一二两三四五六七八九十百千万余]{2,6}(?:余年|年|载|余次|次|万公里|公里|亿美元|亿元|亿|万亩|万|倍|座|艘|坊)))/gi;

  const results: MetricFact[] = [];
  const seenVal = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawVal = match[0].replace(/\s+/g, ' ').trim();
    const compactVal = rawVal.replace(/\s+(?=[^\w/])/g, '');
    if (seenVal.has(compactVal.toLowerCase())) continue;

    // 过滤纯年份日期如 "2026年" 或泛称词如 "一百年"/"千年"/"百年" 单独无具体对象时优先让位给具体数字
    if (/^(?:19|20)\d{2}年$/.test(compactVal)) continue;
    if (/^(?:十万|百万|千万|亿万|一万)$/.test(compactVal)) continue;

    seenVal.add(compactVal.toLowerCase());
    const start = Math.max(0, match.index - 14);
    const end = Math.min(text.length, match.index + match[0].length + 14);
    const around = text.slice(start, end).replace(/\s+/g, ' ').trim();

    const before = text
      .slice(Math.max(0, match.index - 10), match.index)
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
    else if (/张/.test(compactVal) && /昇腾|卡|GPU|NPU|芯片/i.test(around)) label = '单机加速卡配置';
    else if (/MW|GW|千瓦|兆瓦|吉瓦/i.test(compactVal)) label = '核准装机容量';
    else if (/%/.test(compactVal) && /通胀|CPI|涨|跌|占比|降/i.test(around)) label = before || after || '核心同比变化';
    else if (/地震/.test(around) && /次/.test(compactVal)) label = '历经地震实测';
    else if (/孤守|驻扎/.test(around) && /年/.test(compactVal)) label = '孤军守土跨度';
    else if (before.length >= 2 && before.length <= 10) label = `${before}${after.length <= 5 ? after : ''}`;
    else if (after.length >= 2 && after.length <= 10) label = after;
    else label = '关键实测指标';

    results.push({
      value: compactVal,
      label: label.replace(/^[的在由向对为与和]+/, '').slice(0, 14) || '核心指标',
      rawSnippet: around,
    });
  }

  return results;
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
    if (!found.some((x) => x.toLowerCase() === s.toLowerCase())) {
      found.push(s);
    }
  };

  // 1. 英文/数字混合产品型号（如 DeepSeek-V4.1-Flash、C919、950DT、EAST、GPT-5）
  const modelMatches = combined.match(/(?:华为|昇腾|神舟|长征|嫦娥|天宫|复兴号|九章|祖冲之)?\s*[A-Za-z][A-Za-z0-9._-]{1,24}|(?:华为|昇腾|神舟|长征|嫦娥)\s*\d+[A-Za-z]*/g) ?? [];
  for (const m of modelMatches) {
    if (/^(?:Token|MW|GW|kW|CPI|GDP|AI|IT|APP|VIP|PDF|PPT|USB|LED|NBA)$/i.test(m.trim())) continue;
    add(m.replace(/\s+/g, ' '));
  }

  // 2. 书名号/引号中的核心对象（如 《天工开物》、「安西白发军」）
  const quoted = combined.match(/[《「“]([^》」”]{2,18})[》」”]/g) ?? [];
  for (const q of quoted) {
    add(q.replace(/[《》「」“”]/g, ''));
  }

  // 3. 已知机构与地名
  for (const o of orgs) add(o);
  for (const p of places) add(p);

  // 4. 历史/科技高频专有词
  const specialTerms = combined.match(
    /安西白发军|安西都护府|安西军|绿电直连|榫卯斗拱|水密隔舱|鱼嘴分水|飞沙堰|宝瓶口|活字印刷|水运仪象台|青铜神树|黄金面具|黄金面罩|特高压|可控核聚变|具身智能|人形机器人|月背采样|开源大模型|超级推理|超高速推理|加州高铁|铁锈带|财阀经济|731部队|大辛庄遗址|商代城址|莫高窟|刺桐港|京杭大运河|天工开物|永乐大典/g
  ) ?? [];
  for (const s of specialTerms) add(s);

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

  // 3. 机构 + 泛化项目词（如「大唐绿电直连项目」）
  const leadOrg = titleOrgs[0] ?? orgs[0];
  const generic = GENERIC_PROJECT_TERMS.find((t) => combined.includes(t));
  if (leadOrg && generic) {
    const suffix = /项目/.test(combined) ? '项目' : /方案/.test(combined) ? '方案' : /工程/.test(combined) ? '工程' : '';
    return { subject: `${leadOrg}${generic}${suffix}`, eventAction };
  }
  if (leadOrg) return { subject: leadOrg, eventAction };

  // 4. 型号实体（如 C919 / EAST）
  const model = entities.find((e) => /[A-Za-z0-9]/.test(e) && e.length <= 20);
  if (model) return { subject: model, eventAction };

  // 5. 地名（只取一个，绝不拼接「美国与加州」这种无意义组合）
  if (places[0]) return { subject: places[0], eventAction };
  return { subject: makeSafeShortTitle(mainClause, 10), eventAction };
}

const FILLER_CLAUSE_REGEX = /我们?|做了一期|这期视频|视频里|朋友们|观众|三连|关注|正好借着|带着看完/;

/**
 * 当事实句不足时，将超长单句按逗号分组拆为多条独立事实（每组 ≤44 字），供不同镜头递进引用
 */
function expandLongFactSentences(sentences: string[]): string[] {
  const out: string[] = [];
  for (const s of sentences) {
    if (s.length <= 44) {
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
      if (next.length > 44 && buf) {
        out.push(buf);
        buf = c;
      } else {
        buf = next;
      }
    }
    if (buf) out.push(buf);
  }
  return out.filter((x) => x.length >= 10);
}

function inferKeywordsForSubDomain(subDomain: FineSubDomain, combined: string): string[] {
  const map: Record<FineSubDomain, string[]> = {
    'ai-inference-model': ['server', 'technology', 'data', 'code', 'office', 'night', 'light', 'city'],
    'chip-semiconductor': ['technology', 'server', 'circuit', 'microchip', 'factory', 'light', 'night', 'office'],
    'robotics-embodied': ['robot', 'factory', 'technology', 'industrial', 'light', 'office', 'city', 'future'],
    'green-grid-power': ['solar', 'wind', 'energy', 'sky', 'clouds', 'mountain', 'aerial', 'sunset'],
    'ev-battery-auto': ['car', 'highway', 'factory', 'technology', 'city', 'night', 'solar', 'aerial'],
    'aerospace-deepsea': ['rocket launch', 'space', 'earth orbit', 'moon', 'satellite', 'stars', 'ocean', 'night'],
    'rail-bridge-infra': ['train', 'bridge', 'highway', 'construction', 'mountain', 'aerial', 'china', 'sunset'],
    'quantum-fusion-science': ['technology', 'light', 'science', 'server', 'energy', 'night', 'future', 'stars'],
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
  const cleanTopic = rawTopic.replace(PUBLISHER_SUFFIX_REGEX, '').replace(/\s+/g, ' ').trim();
  const rawSummary = params.summary?.trim() ?? '';
  const cleanSummary = cleanTextFragment(rawSummary);

  const pillar = normalizePillarForTopic(cleanTopic, params.requestedPillar, cleanSummary);
  const subDomain = detectFineSubDomain(cleanTopic, cleanSummary, pillar);

  // 可选抓取原文网页补充事实句（默认当有 URL 时启用，超时 4.5s 自动降级）
  const articleSentences =
    params.fetchWebArticle !== false && params.sourceUrl
      ? await fetchArticleFactSentences(params.sourceUrl)
      : [];

  const summarySentences = splitIntoFactSentences(cleanSummary);
  // 合并并去重事实句，优先保留信息密度高（含数字/实体/因果词）的句子
  const allCandidates = [...summarySentences, ...articleSentences];
  const seen = new Set<string>();
  const scored: Array<{ text: string; score: number; order: number }> = [];

  allCandidates.forEach((sent, idx) => {
    const norm = sent.replace(/[\s，,。；;：:]/g, '').toLowerCase();
    if (seen.has(norm)) return;
    // 跳过几乎和标题一模一样的句子
    if (norm === cleanTopic.replace(/[\s，,。；;：:]/g, '').toLowerCase()) return;
    seen.add(norm);

    let score = idx < summarySentences.length ? 12 : 8;
    if (/\d+/.test(sent)) score += 6;
    if (/基于|通过|采用|搭载|实现|达到|突破|相比|由于|导致|同比|高于|低于|建立|驻扎|孤守|证明|发现/.test(sent)) {
      score += 5;
    }
    if (sent.length >= 18 && sent.length <= 75) score += 4;
    scored.push({ text: sent, score, order: idx });
  });

  // 先按信息密度选出 Top 8，再恢复原文叙事顺序（保证镜头之间循序渐进）
  let factSentences = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .sort((a, b) => a.order - b.order)
    .map((x) => x.text);
  if (factSentences.length < 4) {
    factSentences = expandLongFactSentences(factSentences).slice(0, 8);
  }

  const combinedText = [cleanTopic, cleanSummary, ...factSentences.slice(0, 5)].join('。');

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
  if (params.sourceUrl) {
    try {
      const host = new URL(params.sourceUrl).hostname.replace(/^www\./, '');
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
    sourceLabel,
    cleanSummary,
    keywords,
  };
}
