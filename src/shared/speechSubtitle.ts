import type { WordTiming } from './types';

/**
 * 不可拆分的原子片段正则（按从具体到通用排序，避免 950DT 被截成 950 + DT）：
 * 1. 数字 + 可选千分位/小数/区间 + 明确单位（如 54.9%、1,321 Token/s、1050MW、330亿美元、3~5年、8张）
 * 2. 比例（如 16:9、2.39:1）
 * 3. 版本号/型号/数字字母混合代号（如 DeepSeek-V4.1-Flash、v4.0.2、950DT、5G-A、KV Cache、AI Agent）
 * 4. 纯数字/小数/区间（如 54.9、1,321、2026）
 * 5. 短引号词组（如 “意难平”、「就地消纳」）
 */
const ATOMIC_TOKEN_REGEX =
  /(?:[+-±]?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*[~～\-–—]\s*\d+(?:,\d{3})*(?:\.\d+)?)?(?:\s*(?:Token\/s|tok\/s|km\/h|m\/s|GB\/s|TB\/s|MB\/s|[%％℃]|°C|kWh|MWh|GWh|MW|GW|kW|TB|GB|MB|KB|GHz|MHz|Hz|ms|nm|mm|cm|km|kg|DoF|N·m|\+)|(?:\+)?(?:万亿|亿万|亿美元|万美元|亿元|万元|亿|万|千|百|余|多)?(?:美元|欧元|英镑|日元|元|倍|年|个月|月|天|日|小时|分钟|毫秒|秒|张|卡|台|座|次|人|个|名|项|条|家|吨|公斤|千克|公里|米|度|帧|镜))|[\u4e00-\u9fa5]{2,4}\s*V?\d+(?:\.\d+)+|[一二两三四五六七八九十百千万余]{1,3}(?:小时级?|分钟|个月|年|倍|米|公里|公斤|千克|吨|层|次|艘|万|亿)|\d+(?:\.\d+)?:\d+(?:\.\d+)?|[A-Za-z][A-Za-z0-9]*(?:[-./_+][A-Za-z0-9]+)+|\d+[A-Za-z][A-Za-z0-9-]*|[+-±]?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*[~～\-–—]\s*\d+(?:,\d{3})*(?:\.\d+)?)?|[A-Za-z]{2,}(?:\s+[A-Za-z]{2,})?|[「《“"‘'][^「」《》“”"‘']{1,10}[」》”"’'])/gi;

/**
 * 常见容易被 Intl.Segmenter 拆散的现代/行业/历史专有连贯词（用于二次粘连保护，禁止在词内断句或换行）
 */
const PROTECTED_COMPOUND_TERMS: string[] = [
  '新能源', '绿电直连', '并网型', '并网', '直连', '绿电', '风光发电', '就地消纳', '示范项目',
  '过网费', '线损', '获批', '核准', '占比', '同比', '环比', '飙升', '骤降', '翻倍',
  '大模型', '超高速', '加速卡', '算子融合', '显存带宽', '显存复用', '多卡并行', '并行通信',
  '全链路', '单请求', '单用户', '低延迟', '高并发', '吞吐量', '路由专家', '推理引擎', '软硬件协同',
  '软硬协同', '国产算力', '算力底座', '算力集群', '自主化', '光刻机', '半导体', '供应链', '制造业',
  '新能源汽车', '人形机器人', '低空经济', '商业航天', '量子计算', '核聚变', '碳中和', '人工智能',
  '竞争力', '执行力', '性价比', '基本盘', '护城河', '时间窗口', '商业闭环', '底层逻辑', '工业负荷',
  '算力负荷', '新增负荷', '物理专线', '主网外送', '柔性调峰', '柔性并网', '稳压兜底',
  '鄂尔多斯', '鄂托克旗', '内蒙古', '能源局', '中国大唐', '清程极智', '华为昇腾', '紫禁城',
  '太和殿', '榫卯斗拱', '榫卯', '斗拱', '木构力学体系', '平摆浮搁', '层层消能', '隔震支座',
  '橡胶隔震', '阻尼消能', '有感地震', '安西白发军', '安西都护府', '安西兵', '安西军', '白发老兵',
  '河西走廊', '三星堆', '都江堰', '马里亚纳海沟', '粤港澳', '长三角', '珠三角', '华尔街',
  '加州高铁', '中央谷地', '意难平', '征地诉讼', '环评扯皮', '党派博弈', '利益碎片化', '跨周期',
  '推倒重来', '遥相呼应', '屹立不倒', '以柔克刚', '鲜为人知', '改写格局', '一步步', '一点点',
  '实测数据', '验收单', '工业布局', '工业版图', '实时响应', '瞬时吐字', '多步思考', '多智能体',
  '代码补全', '私人助理', '评论区', '国家电网',
  // v5.0 历史/航海/古建/科技高频防错断专有名词
  '手工艺', '手工艺品', '天气预报', '驿站补给', '水密隔舱', '过洋牵星板', '牵星板', '郑和宝船',
  '郑和下西洋', '非洲东岸', '印度洋', '刘家港', '满剌加', '满剌加官厂', '达伽马', '木骨都束',
  '水罗盘', '青花瓷', '海外官厂', '佛光寺', '东大殿', '五台山', '梁思成', '林徽因', '营造学社',
  '七铺作', '唐代木构', '木构建筑', '石经幢', '宁公遇', '两弹一星', '青海221厂', '金银滩',
  '手摇计算器', '九次计算', '邓稼先', '王淦昌', '于敏构型', '罗布泊', '隐姓埋名', '炸药透镜',
  '流体力学', '卫星定位', '殖民地',
  // v6.0 科技/具身智能/工业高频防拆词
  '北京人形', '轮式人形机器人', '开物工具链', '自主标定', '千小时级', '平均无故障', '无故障工作时间',
  '灵巧手', '减速器', '端到端', '单臂最高负载', '全空间作业', '工业制造', '物流仓储', '电力运检',
  '科研实验', '规模化交付', '重磅进展', '最新款', '实验室样机', '真实工位', '标准工业工位',
].sort((a, b) => b.length - a.length);

const BOUND_PREFIX_CHARS = new Set([
  '单', '多', '超', '全', '高', '低', '新', '大', '小', '老', '重', '硬', '软', '非', '无',
  '未', '不', '可', '最', '更', '第', '每', '各', '该', '本', '原', '前', '后', '上', '下',
  '内', '外', '中', '反', '再', '双', '三', '四', '五', '六', '七', '八', '九', '十', '百',
  '千', '万', '亿', '近', '约', '达', '破',
]);

const BOUND_SUFFIX_CHARS = new Set([
  '的', '地', '得', '了', '着', '过', '们', '化', '性', '率', '度', '量', '力', '型', '网',
  '电', '卡', '机', '器', '品', '层', '段', '端', '侧', '项', '目', '区', '旗', '市', '省',
  '县', '镇', '村', '国', '军', '朝', '代', '史', '学', '家', '者', '员', '师', '长', '部',
  '局', '院', '所', '厂', '站', '港', '线', '路', '桥', '殿', '城', '府', '比', '批', '连',
  '中', '里', '上', '下', '内', '外', '间', '后', '前', '时', '来', '去', '出', '入', '起',
  '成', '为', '于', '至', '到', '等', '类', '式', '系', '体', '感', '值', '额', '数', '字',
]);

const CLAUSE_SPLIT_BEFORE_KEYWORDS = new Set([
  '核准', '发布', '宣布', '部署', '采用', '配合', '导致', '意味着', '直接', '正式', '通过',
  '依托', '已经', '正在', '成为', '打破', '改写', '飙升', '缩水', '经历', '依然', '并且',
  '同时', '而且', '以及', '而是', '但是', '不过', '然而', '因为', '所以', '因此', '其实',
  '才能', '就会', '都会', '也会', '不仅', '还能', '却', '而', '但', '并', '把', '被', '将',
  '让', '在', '从', '向', '对', '往', '用', '按', '靠', '凭', '像', '这次', '如今', '最终',
  '甚至', '完全', '彻底', '瞬间', '真正', '几乎', '必须', '需要', '正在', '可以', '能够',
]);

const CLAUSE_SPLIT_AFTER_SUFFIXES = [
  '项目', '方案', '体系', '平台', '系统', '服务器', '芯片', '模型', '加速卡', '集群',
  '能源局', '都护府', '鄂托克旗', '鄂尔多斯', '紫禁城', '白发军', '高铁', '古建', '时代',
  '阶段', '场景', '领域', '行业', '市场', '用户', '企业', '厂商', '时候', '之后', '之前',
  '以后', '以前', '过程', '背景', '背后', '身上', '面前', '里面', '上面', '来说', '来看',
  '而言', '来说', '为止', '以来', '之下', '之上', '之中',
];

const CJK_SINGLE_FUNC_WORDS = new Set([
  '是', '在', '把', '被', '将', '让', '由', '从', '向', '往', '对', '与', '和', '及', '或',
  '但', '却', '而', '就', '才', '都', '也', '还', '已', '正', '要', '会', '能', '到', '给',
  '用', '按', '靠', '凭', '像', '比', '说', '看', '做', '跑', '写', '建', '修', '打', '扛',
]);

export interface DisplayToken {
  text: string;
  atomic: boolean;
  isPunctuation: boolean;
}

let cachedSegmenter: Intl.Segmenter | null | undefined;

function getZhWordSegmenter(): Intl.Segmenter | null {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      cachedSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
      return cachedSegmenter;
    }
  } catch {
    // fallback below
  }
  cachedSegmenter = null;
  return null;
}

const MEDIA_NAMES_PATTERN =
  '(?:IT之家|快科技|36氪|观察者网|界面新闻|财联社|澎湃新闻|新浪科技|腾讯科技|网易科技|凤凰网科技|凤凰科技|虎嗅|机器之心|量子位|品玩|少数派|中关村在线|极客公园|雷科技|驱动之家|央视新闻|新华社|中新社|中新网|环球网|参考消息|每日经济新闻|第一财经|东方财富网|证券时报)';

const COLUMN_TAG_PREFIX_REGEX =
  /(?:^|(?<=[，,；;：:。！？!?\s]))(?:(?:微?视频|短视频|图解|一图读懂|图文|热评|快评|时评|锐评|评论|深度|特稿|独家|直播|直击|现场|观察|聚焦|焦点|财经|科技|国际|军事|历史|专题|专栏|资讯|快讯|热点|重磅|看点|新华视点|央视快评|央视网评|玉渊谭天|日月谭天|侠客岛|牛弹琴|长安街知事|政知见|V观财报|21深度|第一财经|中新经纬|界面快报)\s*[丨|｜·/：:]\s*|[【\[（(]\s*(?:视频|微视频|图解|独家|直播|快讯|热点|重磅|深度|现场|评论|专题|转发|图)\s*[】\]）)]\s*)/gi;

/**
 * 清除媒体编注、新闻栏目头（如 "视频丨"、"图解丨"、"【视频】"）、发稿电头、图注与版权声明等非口播杂质
 * 避免进入字幕或被播音员念出
 */
export function stripMediaEditorialNotes(raw: string): string {
  if (!raw) return '';
  let text = raw;

  // 0. 删除新闻栏目/体裁前缀（如 "视频丨"、"热评丨"、"【视频】"），防止出现 "先把最核心的事件讲清楚：视频丨..."
  text = text.replace(COLUMN_TAG_PREFIX_REGEX, '').replace(COLUMN_TAG_PREFIX_REGEX, '');

  // 1. 删除括号内的媒体编注/译注/图源说明（任意长度，避免 "（IT之家注：现汇率约合...）" 泄漏）
  text = text.replace(
    new RegExp(
      `[（(【\\[]\\s*(?:${MEDIA_NAMES_PATTERN}|编者|译者|记者|编辑|原文|官方|笔者|本文)?\\s*(?:注|按|备注|附注|整理|补充|译|图源|图片来源|来源)\\s*[：:][^）)】\\]]*[）)】\\]]`,
      'gi'
    ),
    ''
  );

  // 2. 删除新闻发稿电头（如 "IT之家 12 月 16 日消息，"、"财联社12月16日电，"）
  text = text.replace(
    new RegExp(
      `(?:^|(?<=[，,；;：:。！？!?\\s]))(?:据\\s*)?${MEDIA_NAMES_PATTERN}[^\\u4e00-\\u9fa5]{0,4}[\\u4e00-\\u9fa5]{0,6}?\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日(?:电|消息|讯)[：:，,\\s]*`,
      'gi'
    ),
    ''
  );

  // 3. 删除行首或句中的媒体编注前缀（含带冒号/不带冒号的 "IT之家注"、"IT之家查询获悉"、"编者按" 等）
  text = text.replace(
    new RegExp(
      `(?:^|(?<=[，,；;：:。！？!?\\s]))(?:据\\s*)?(?:${MEDIA_NAMES_PATTERN}|编者|译者|记者|编辑|原文|笔者)\\s*(?:查询获悉|查询发现|从官方获悉|实测发现|官方介绍|公开披露|汇总整理|整理报道|注|按|备注|附注|提醒|提示|获悉|了解到|整理|报道|发现|指出|显示|附言)\\s*(?:[：:，,\\s]+|$)`,
      'gi'
    ),
    ''
  );

  // 4. 兜底清除任何残留的独立 "IT之家注" / "快科技注" / "编者注" 字样
  text = text.replace(
    new RegExp(`(?:${MEDIA_NAMES_PATTERN}|编者|译者)\\s*(?:注|按|备注|附注)[：:，,\\s]*`, 'gi'),
    ''
  );

  // 5. 清理 IT之家 常见图注与广告免责声明尾巴
  text = text
    .replace(/▲\s*[^\n。！？!?]{0,60}(?:图源|来源|示意图|效果图|现场图|官网)[^\n。！？!?]*/g, '')
    .replace(/广告声明[：:][\s\S]*$/g, '')
    .replace(/IT之家所有文章均包含本声明[\s\S]*$/gi, '');

  // 6. 清理删除编注后留下的残余标点（如 "往深一层拆解，。" -> "往深一层拆解"）
  return text
    .replace(/([，,；;：:])\s*([，,；;：:。！？!?])/g, '$2')
    .replace(/^[，,；;：:\s]+/, '')
    .replace(/[，,；;：:\s]+$/, '')
    .trim();
}

/**
 * 规范化展示文本：
 * - 自动清理媒体编注（如 IT之家注、编者按 等）
 * - 修复数字与小数点/百分号/常见单位之间的误插空格（如 "54 . 9 %" -> "54.9%"、"8 张" -> "8张"）
 * - 保留英文型号与单词间必要的单个空格（如 "1321 Token/s"、"KV Cache"）
 */
export function normalizeSubtitleDisplayText(raw: string): string {
  return stripMediaEditorialNotes(raw || '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(\d)\s*\.\s*(\d)/g, '$1.$2')
    .replace(/(\d)\s*,\s*(\d{3})\b/g, '$1,$2')
    .replace(/(\d)\s*:\s*(\d)/g, '$1:$2')
    .replace(/(\d)\s*([%％℃]|°C)/g, '$1$2')
    .replace(/(\d)\s*(MW|GW|kW|kWh|MWh|GWh|TB|GB|MB|KB|GHz|MHz|Hz|ms|nm|mm|cm|km|kg)\b/g, '$1$2')
    .replace(
      /(\d)\s*([万亿千百十余多]?(?:美元|欧元|英镑|日元|元|倍|年|个月|月|天|日|小时|分钟|毫秒|秒|张|卡|台|座|次|人|个|名|项|条|家|吨|公里|米|度|帧|镜))/g,
      '$1$2'
    )
    .replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, '$1$2')
    .replace(/([\u4e00-\u9fa5])\s+(\d)/g, '$1$2')
    .replace(/(\d[%％℃]?)\s+([\u4e00-\u9fa5])/g, '$1$2')
    .replace(/\s+([，。！？；：、,.!?;:])/g, '$1')
    .trim();
}

/**
 * 计算视觉宽度（1 个中文/全角字符 = 1.0，1 个 ASCII/数字 = 0.56）
 */
export function measureVisualWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (/[\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]/.test(ch)) {
      width += 1;
    } else if (/\s/.test(ch)) {
      width += 0.3;
    } else {
      width += 0.56;
    }
  }
  return width;
}

/**
 * 估算口播音节权重（用于字幕时间轴与 TTS 气口长度计算）：
 * - "54.9%" 念作 "百分之五十四点九" ≈ 8 音节，而非 5 字符
 * - "1321 Token/s" ≈ 10 音节
 * - "DeepSeek-V4.1-Flash" ≈ 7 音节
 */
export function estimateSpokenWeight(text: string): number {
  if (!text) return 0;
  let weight = 0;
  const tokens = tokenizeDisplayUnits(text);
  for (const tok of tokens) {
    const t = tok.text;
    if (tok.isPunctuation) {
      if (/[。！？!?；;]/.test(t)) weight += 2.2;
      else if (/[，,：:——]/.test(t)) weight += 1.2;
      else if (/[、]/.test(t)) weight += 0.5;
      continue;
    }
    if (/%|％/.test(t) && /\d/.test(t)) {
      const digits = (t.match(/\d/g) || []).length;
      const hasDot = t.includes('.');
      weight += 3 + digits * 1.15 + (hasDot ? 1 : 0);
      continue;
    }
    if (/[A-Za-z]/.test(t) && !/[\u4e00-\u9fa5]/.test(t)) {
      const parts = t.split(/[-./_\s]+/).filter(Boolean);
      for (const p of parts) {
        if (/^\d+$/.test(p)) weight += Math.min(5, p.length * 1.1);
        else if (p.length <= 3) weight += p.length * 0.9;
        else weight += Math.max(1.8, Math.min(4, p.length * 0.45));
      }
      continue;
    }
    for (const ch of t) {
      if (/[\u4e00-\u9fa5]/.test(ch)) weight += 1;
      else if (/\d/.test(ch)) weight += 1.1;
      else if (ch === '.') weight += 0.9;
      else if (/[A-Za-z]/.test(ch)) weight += 0.6;
    }
  }
  return Math.max(1, weight);
}

/**
 * 将纯中文片段切分为粘连合理的词元（优先保护专有复合词，再结合 Intl.Segmenter 与前后缀粘连）
 */
function segmentChineseSpan(span: string): DisplayToken[] {
  if (!span) return [];
  const rawUnits: DisplayToken[] = [];
  let i = 0;

  while (i < span.length) {
    // 优先匹配已知专有连贯词
    let matchedTerm = '';
    for (const term of PROTECTED_COMPOUND_TERMS) {
      if (span.startsWith(term, i)) {
        matchedTerm = term;
        break;
      }
    }
    if (matchedTerm) {
      rawUnits.push({ text: matchedTerm, atomic: true, isPunctuation: false });
      i += matchedTerm.length;
      continue;
    }

    // 收集到下一个专有词或末尾的普通子串
    let nextTermPos = span.length;
    for (let j = i + 1; j < span.length; j++) {
      let found = false;
      for (const term of PROTECTED_COMPOUND_TERMS) {
        if (span.startsWith(term, j)) {
          nextTermPos = j;
          found = true;
          break;
        }
      }
      if (found) break;
    }

    const sub = span.slice(i, nextTermPos);
    const segmenter = getZhWordSegmenter();
    if (segmenter) {
      for (const seg of segmenter.segment(sub)) {
        const s = seg.segment;
        if (!s) continue;
        const isPunct = /^[，。！？；：、,.!?;:（）()【】\[\]《》「」“”"‘'—\-·\s]+$/.test(s);
        rawUnits.push({ text: s, atomic: false, isPunctuation: isPunct });
      }
    } else {
      for (const ch of sub) {
        const isPunct = /^[，。！？；：、,.!?;:（）()【】\[\]《》「」“”"‘'—\-·\s]$/.test(ch);
        rawUnits.push({ text: ch, atomic: false, isPunctuation: isPunct });
      }
    }
    i = nextTermPos;
  }

  // 二次粘连：防止把前缀+单字、单字+后缀、或紧邻的 2 字词拆散
  const merged: DisplayToken[] = [];
  for (let idx = 0; idx < rawUnits.length; idx++) {
    const cur = rawUnits[idx];
    if (cur.isPunctuation || cur.atomic) {
      merged.push(cur);
      continue;
    }

    const prev = merged[merged.length - 1];
    const isSingleCjk = /^[\u4e00-\u9fa5]$/.test(cur.text);

    // 1) 后缀单字吸附到前词（如 "并网"+"型" -> "并网型"，"占比"+"率" -> "占比率"）
    if (
      prev &&
      !prev.isPunctuation &&
      isSingleCjk &&
      BOUND_SUFFIX_CHARS.has(cur.text) &&
      prev.text.length <= 4 &&
      !/^[\u4e00-\u9fa5]$/.test(prev.text)
    ) {
      prev.text += cur.text;
      continue;
    }

    // 2) 前缀单字吸附到后词（如 "新"+"能源" -> "新能源"，"单"+"请求" -> "单请求"）
    const next = rawUnits[idx + 1];
    if (
      isSingleCjk &&
      BOUND_PREFIX_CHARS.has(cur.text) &&
      next &&
      !next.isPunctuation &&
      !CJK_SINGLE_FUNC_WORDS.has(cur.text) &&
      next.text.length <= 3
    ) {
      merged.push({
        text: cur.text + next.text,
        atomic: next.atomic,
        isPunctuation: false,
      });
      idx++;
      continue;
    }

    // 3) 两个相邻的普通单字（非虚词）合并成一个双音节词，防止被拆成孤立单字
    if (
      isSingleCjk &&
      !CJK_SINGLE_FUNC_WORDS.has(cur.text) &&
      next &&
      !next.isPunctuation &&
      !next.atomic &&
      /^[\u4e00-\u9fa5]$/.test(next.text) &&
      !CJK_SINGLE_FUNC_WORDS.has(next.text)
    ) {
      merged.push({
        text: cur.text + next.text,
        atomic: false,
        isPunctuation: false,
      });
      idx++;
      continue;
    }

    merged.push(cur);
  }

  return merged;
}

/**
 * 将文本切分为保护原子片段（数字/小数/百分比/型号/英文）与中文完整词元的序列
 */
export function tokenizeDisplayUnits(raw: string): DisplayToken[] {
  const text = normalizeSubtitleDisplayText(raw);
  if (!text) return [];

  const tokens: DisplayToken[] = [];
  let lastIndex = 0;
  ATOMIC_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = ATOMIC_TOKEN_REGEX.exec(text)) !== null) {
    const start = match.index;
    const val = match[0];
    if (!val) break;

    if (start > lastIndex) {
      tokens.push(...segmentChineseSpan(text.slice(lastIndex, start)));
    }
    tokens.push({ text: val, atomic: true, isPunctuation: false });
    lastIndex = start + val.length;
  }

  if (lastIndex < text.length) {
    tokens.push(...segmentChineseSpan(text.slice(lastIndex)));
  }

  // 把紧跟在品牌/型号前缀后的型号黏在一起（例如 "昇腾" + "950DT"）
  const glued: DisplayToken[] = [];
  for (const tok of tokens) {
    const prev = glued[glued.length - 1];
    if (
      prev &&
      !prev.isPunctuation &&
      /^(?:昇腾|鲲鹏|麒麟|鸿蒙|问界|智界|极氪|蔚来|小鹏|理想|小米|华为|腾讯|阿里|字节|百度|神舟|嫦娥|天问|长征|歼|运|直|轰|复兴号)$/.test(
        prev.text
      ) &&
      /^[A-Za-z0-9]/.test(tok.text) &&
      tok.text.length <= 12
    ) {
      prev.text += tok.text;
      prev.atomic = true;
      continue;
    }
    glued.push(tok);
  }

  return glued;
}

/**
 * 按完整句子边界切分文本（绝不在 54.9%、DeepSeek-V4.1、v4.0.2、1,321、16:9 内部切分）
 */
export function splitIntoCompleteSentences(raw: string): string[] {
  const text = normalizeSubtitleDisplayText(raw);
  if (!text) return [];

  const sentences: string[] = [];
  let buf = '';

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';
    const next = i + 1 < text.length ? text[i + 1] : '';

    buf += ch;

    const isCjkSentenceEnd = /[。！？；]/.test(ch);
    const isAsciiSentenceEnd =
      /[!?;]/.test(ch) ||
      (ch === '.' && !/[0-9A-Za-z]/.test(prev) && !/[0-9A-Za-z]/.test(next)) ||
      (ch === '.' && /[0-9A-Za-z]/.test(prev) && !/[0-9A-Za-z]/.test(next) && (!next || /\s|[\u4e00-\u9fa5]/.test(next)) && !/\d/.test(prev));

    if (isCjkSentenceEnd || isAsciiSentenceEnd) {
      // 把紧随其后的闭合引号一并收入本句
      while (i + 1 < text.length && /[”"’'」》）】)]/.test(text[i + 1])) {
        i++;
        buf += text[i];
      }
      const trimmed = buf.trim();
      if (trimmed) sentences.push(trimmed);
      buf = '';
    }
  }

  if (buf.trim()) {
    sentences.push(buf.trim());
  }

  return sentences;
}

/**
 * 按句内自然分句标点（，、：、——、非数字内逗号）拆分子句，不拆顿号（、）与数字内标点
 */
function splitBySafeClausePunctuation(sentence: string): string[] {
  const parts: string[] = [];
  let buf = '';

  for (let i = 0; i < sentence.length; i++) {
    const ch = sentence[i];
    const prev = i > 0 ? sentence[i - 1] : '';
    const next = i + 1 < sentence.length ? sentence[i + 1] : '';

    if (ch === '—' && next === '—') {
      buf += '——';
      i++;
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
      continue;
    }

    buf += ch;

    const isCjkClauseBreak = /[，：]/.test(ch);
    const isSafeAsciiComma = ch === ',' && !(/\d/.test(prev) && /\d/.test(next));
    const isSafeAsciiColon = ch === ':' && !(/\d/.test(prev) && /\d/.test(next));

    if (isCjkClauseBreak || isSafeAsciiComma || isSafeAsciiColon) {
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
    }
  }

  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

/**
 * 清理单条字幕展示文本：去掉末尾句号/逗号保持院线字幕清爽，保留问号与感叹号传达语气
 */
function cleanSubtitleCueDisplay(cue: string): string {
  return cue
    .replace(/^[，,：:；;。\s]+/, '')
    .replace(/[，,：:；;。\s]+$/, '')
    .trim();
}

/**
 * 在词元边界中寻找最自然的语义断点（用于超长无标点句的兜底拆分或两行平衡换行）
 * 严格禁止在原子单元（54.9%、DeepSeek-V4.1-Flash 等）与连贯词内部切分
 */
function findBestTokenSplitIndex(
  tokens: DisplayToken[],
  targetWidth: number,
  minLeftWidth: number,
  minRightWidth: number
): number {
  const totalWidth = tokens.reduce((sum, t) => sum + measureVisualWidth(t.text), 0);
  let bestIdx = -1;
  let bestScore = -Infinity;
  let leftWidth = 0;

  for (let i = 0; i < tokens.length - 1; i++) {
    const cur = tokens[i];
    const next = tokens[i + 1];
    leftWidth += measureVisualWidth(cur.text);
    const rightWidth = totalWidth - leftWidth;

    if (leftWidth < minLeftWidth || rightWidth < minRightWidth) continue;

    let score = -Math.abs(leftWidth - targetWidth) * 1.4;

    // 标点后是最佳断点
    if (cur.isPunctuation && /[，,：:；;。！？!?]/.test(cur.text)) {
      score += 18;
    } else if (cur.isPunctuation && /[、]/.test(cur.text)) {
      score += 4;
    }

    // 不要在开引号/开括号后立刻断开
    if (/^[「《“"‘'（(【\[]$/.test(cur.text)) score -= 40;
    // 不要把闭引号/闭括号或标点甩到下一行开头
    if (next.isPunctuation || /^[」》”"’'）)】\]]$/.test(next.text)) score -= 40;

    // 语法枢轴词前加分（自然换气/换行点）
    if (CLAUSE_SPLIT_BEFORE_KEYWORDS.has(next.text)) {
      score += 10;
    }

    // 完整主语/地点/概念后缀后加分
    if (CLAUSE_SPLIT_AFTER_SUFFIXES.some((suf) => cur.text.endsWith(suf))) {
      score += 7;
    }

    // 禁止把单字前缀、数词/量词、定语“的”与其后中心语硬拆
    if (cur.text.length === 1 && BOUND_PREFIX_CHARS.has(cur.text)) score -= 25;
    if (/[的之地得]$/.test(cur.text) && next.text.length <= 3) score -= 12;
    if (next.text.length === 1 && BOUND_SUFFIX_CHARS.has(next.text)) score -= 30;
    if (/^\d+(?:\.\d+)?$/.test(cur.text)) score -= 35;
    if (/(?:\d|一|二|两|三|四|五|六|七|八|九|十|百|千|万|亿)(?:张|卡|台|座|次|人|个|名|项|条|家|套|组|批|颗|枚|款|位|所|辆|架|艘|段|层|种|类)$/.test(cur.text)) {
      score -= 40;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i + 1;
    }
  }

  return bestIdx;
}

/**
 * 将超长单句（视觉宽度 > maxCueUnits）按自然子句合并为最少、最均衡的完整字幕条
 */
function splitLongSentenceIntoBalancedCues(sentence: string, maxCueUnits = 32): string[] {
  const clean = cleanSubtitleCueDisplay(sentence);
  if (!clean) return [];
  if (measureVisualWidth(clean) <= maxCueUnits) {
    return [clean];
  }

  // 1. 优先按句内自然标点（，：——）分组，绝不拆 54.9% 或顿号短语
  const clauses = splitBySafeClausePunctuation(sentence);
  if (clauses.length >= 2) {
    const grouped: string[] = [];
    let current = '';

    for (let i = 0; i < clauses.length; i++) {
      const part = clauses[i];
      const candidate = current ? `${current}${part}` : part;
      const candWidth = measureVisualWidth(cleanSubtitleCueDisplay(candidate));
      const curWidth = measureVisualWidth(cleanSubtitleCueDisplay(current));

      if (!current) {
        current = part;
      } else if (candWidth <= maxCueUnits) {
        current = candidate;
      } else if (curWidth < 8 && candWidth <= maxCueUnits + 6) {
        // 避免留下太短的引导语孤片（如 "再看数据："）
        current = candidate;
      } else {
        grouped.push(cleanSubtitleCueDisplay(current));
        current = part;
      }
    }
    if (current) {
      const lastClean = cleanSubtitleCueDisplay(current);
      // 如果最后一段太短（< 7 视觉宽度）且前一段合并后不会太长，则并入前一段，避免尾部孤片
      if (
        grouped.length > 0 &&
        measureVisualWidth(lastClean) < 7 &&
        measureVisualWidth(`${grouped[grouped.length - 1]}，${lastClean}`) <= maxCueUnits + 6
      ) {
        grouped[grouped.length - 1] = `${grouped[grouped.length - 1]}，${lastClean}`;
      } else {
        grouped.push(lastClean);
      }
    }

    // 如果分组后仍有某一段 > maxCueUnits + 4，递归走词元边界拆一次
    const finalCues: string[] = [];
    for (const g of grouped) {
      if (measureVisualWidth(g) > maxCueUnits + 4) {
        finalCues.push(...splitUnpunctuatedClauseByWords(g, maxCueUnits));
      } else if (g) {
        finalCues.push(g);
      }
    }

    // 合并首段过短的引导语（如 "往深一层拆解"），避免单独闪现碎帧
    if (
      finalCues.length >= 2 &&
      measureVisualWidth(finalCues[0]) < 8 &&
      measureVisualWidth(`${finalCues[0]}，${finalCues[1]}`) <= maxCueUnits + 2
    ) {
      finalCues.splice(0, 2, `${finalCues[0]}，${finalCues[1]}`);
    }

    return finalCues.filter(Boolean);
  }

  // 2. 无句内标点的超长句：严格在中文词元 & 原子单元边界拆分
  return splitUnpunctuatedClauseByWords(clean, maxCueUnits);
}

function splitUnpunctuatedClauseByWords(clause: string, maxCueUnits = 32): string[] {
  const clean = cleanSubtitleCueDisplay(clause);
  if (!clean) return [];
  const totalWidth = measureVisualWidth(clean);
  if (totalWidth <= maxCueUnits) return [clean];

  const tokens = tokenizeDisplayUnits(clean);
  if (tokens.length <= 1) return [clean];

  const splitIdx = findBestTokenSplitIndex(
    tokens,
    totalWidth / 2,
    Math.min(8, totalWidth * 0.3),
    Math.min(8, totalWidth * 0.3)
  );
  if (splitIdx <= 0 || splitIdx >= tokens.length) {
    return [clean];
  }

  const left = cleanSubtitleCueDisplay(tokens.slice(0, splitIdx).map((t) => t.text).join(''));
  const right = cleanSubtitleCueDisplay(tokens.slice(splitIdx).map((t) => t.text).join(''));
  if (!left || !right) return [clean];

  const result: string[] = [];
  if (measureVisualWidth(left) > maxCueUnits + 4) {
    result.push(...splitUnpunctuatedClauseByWords(left, maxCueUnits));
  } else {
    result.push(left);
  }
  if (measureVisualWidth(right) > maxCueUnits + 4) {
    result.push(...splitUnpunctuatedClauseByWords(right, maxCueUnits));
  } else {
    result.push(right);
  }
  return result;
}

/**
 * 构建院线级整句字幕时间轴：
 * - 一句话在同一帧内完整显示（<= 32 视觉宽度的整句 100% 不拆帧，绝不会把 54.9% 拆成 54 和 9%）
 * - 超长句仅在自然逗号/冒号/完整词元边界拆成均衡的 2 条完整子句
 * - 按口播真实音节权重分配每条字幕时长，并与镜头时长严密无缝对齐
 */
export function buildCinemaSubtitles(text: string, durationSeconds: number): WordTiming[] {
  const normalized = normalizeSubtitleDisplayText(text);
  if (!normalized) return [];

  const sentences = splitIntoCompleteSentences(normalized);
  const cues: string[] = [];

  for (const sentence of sentences) {
    cues.push(...splitLongSentenceIntoBalancedCues(sentence, 32));
  }

  const validCues = cues.filter((c) => c.length > 0);
  if (validCues.length === 0) {
    return [
      {
        text: normalized,
        startMs: 0,
        endMs: Math.max(1000, Math.round(durationSeconds * 1000)),
      },
    ];
  }

  const totalMs = Math.max(900, Math.round(durationSeconds * 1000));
  const speechMs = Math.max(800, totalMs - 120);
  const weights = validCues.map((c) => estimateSpokenWeight(c));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  let cursor = 0;
  return validCues.map((cue, idx) => {
    const isLast = idx === validCues.length - 1;
    const rawSpan = Math.round((weights[idx] / totalWeight) * speechMs);
    const span = Math.max(520, rawSpan);
    const startMs = cursor;
    const endMs = isLast ? totalMs : Math.min(totalMs - 200, cursor + span);
    cursor = endMs;
    return {
      text: cue,
      startMs,
      endMs: Math.max(startMs + 300, endMs),
    };
  });
}

/**
 * 将同一帧内完整显示的一句字幕排版为 1~2 行语义均衡的行（渲染在同一帧中）：
 * - 优先在标点或完整中文词元边界处换行
 * - 保证 54.9%、DeepSeek-V4.1-Flash、1321 Token/s、连贯中文词绝不被折断到两行
 */
export function formatSubtitleIntoBalancedLines(
  text: string,
  maxLineUnits: number
): DisplayToken[][] {
  const tokens = tokenizeDisplayUnits(text);
  if (tokens.length === 0) return [];

  const totalWidth = tokens.reduce((sum, t) => sum + measureVisualWidth(t.text), 0);
  if (totalWidth <= maxLineUnits) {
    return [tokens];
  }

  const splitIdx = findBestTokenSplitIndex(
    tokens,
    totalWidth / 2,
    Math.min(4, totalWidth * 0.28),
    Math.min(4, totalWidth * 0.28)
  );

  if (splitIdx <= 0 || splitIdx >= tokens.length) {
    return [tokens];
  }

  const line1 = tokens.slice(0, splitIdx);
  const line2 = tokens.slice(splitIdx);
  // 去掉第二行开头的纯空格 token
  while (line2.length > 0 && /^\s+$/.test(line2[0].text)) {
    line2.shift();
  }
  return line2.length > 0 ? [line1, line2] : [line1];
}

/**
 * 为超长无标点子句插入安全自然的播音气口逗号（绝不拆连贯词语与数字单位），
 * 防止 TTS 引擎在长句中强行喘气把一个完整词语劈成两口气说。
 */
function insertSafeTtsBreathPauses(clause: string, maxSpokenUnits = 21): string {
  const trimmed = clause.trim();
  if (!trimmed) return '';
  if (estimateSpokenWeight(trimmed) <= maxSpokenUnits) {
    return trimmed;
  }

  const tokens = tokenizeDisplayUnits(trimmed);
  if (tokens.length <= 2) return trimmed;

  const totalSpoken = estimateSpokenWeight(trimmed);
  const targetSpoken = totalSpoken * 0.52;
  let bestIdx = -1;
  let bestScore = -Infinity;
  let leftSpoken = 0;

  for (let i = 0; i < tokens.length - 1; i++) {
    const cur = tokens[i];
    const next = tokens[i + 1];
    leftSpoken += estimateSpokenWeight(cur.text);
    const rightSpoken = totalSpoken - leftSpoken;

    // 两侧气口至少各 7 个音节，避免出现碎嘴停顿
    if (leftSpoken < 7 || rightSpoken < 7) continue;

    // 禁止在标点旁重复加逗号
    if (cur.isPunctuation || next.isPunctuation) continue;

    // 禁止把单字前缀、单字后缀、数词+量词/名词、短定语“的”+名词拆成两口气
    if (cur.text.length === 1 && BOUND_PREFIX_CHARS.has(cur.text)) continue;
    if (next.text.length === 1 && BOUND_SUFFIX_CHARS.has(next.text)) continue;
    if (/^\d+(?:\.\d+)?$/.test(cur.text)) continue;
    if (
      /(?:\d|一|二|两|三|四|五|六|七|八|九|十|百|千|万|亿)(?:张|卡|台|座|次|人|个|名|项|条|家|套|组|批|颗|枚|款|位|所|辆|架|艘|段|层|种|类)$/.test(
        cur.text
      )
    ) {
      continue;
    }
    if (/^[这那每各该某本其]$/.test(cur.text)) continue;
    if (/[的之地得]$/.test(cur.text) && next.text.length <= 3) continue;

    let score = -Math.abs(leftSpoken - targetSpoken) * 1.1;

    // 动词/连词/介词前是最自然的中文口播换气点
    if (CLAUSE_SPLIT_BEFORE_KEYWORDS.has(next.text)) {
      score += 12;
    }
    // 完整实体/项目/机构/时间状语后自然换气
    if (CLAUSE_SPLIT_AFTER_SUFFIXES.some((suf) => cur.text.endsWith(suf))) {
      score += 9;
    }
    // 原子数据块（如 54.9%、1050兆瓦）紧跟动词时在其后可换气，但绝不在其前与谓语硬拆
    if (cur.atomic && CLAUSE_SPLIT_BEFORE_KEYWORDS.has(next.text)) {
      score += 6;
    }
    if (next.atomic && /^(?:达到|高达|暴涨|飙升|突破|跑出|配置|超过|不足|突破|增长|下降|缩水|涨到|跌至|从|至|到|约|近|达|为|是)$/.test(cur.text)) {
      score -= 25;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i + 1;
    }
  }

  // 只有在找到语义合理的换气点时才插入逗号，宁缺毋滥，绝不生硬断词
  if (bestIdx <= 0 || bestScore < -4) {
    return trimmed;
  }

  const leftText = tokens.slice(0, bestIdx).map((t) => t.text).join('').trim();
  const rightText = tokens.slice(bestIdx).map((t) => t.text).join('').trim();
  if (!leftText || !rightText) return trimmed;

  const leftDone = estimateSpokenWeight(leftText) > maxSpokenUnits + 3
    ? insertSafeTtsBreathPauses(leftText, maxSpokenUnits)
    : leftText;
  const rightDone = estimateSpokenWeight(rightText) > maxSpokenUnits + 3
    ? insertSafeTtsBreathPauses(rightText, maxSpokenUnits)
    : rightText;

  return `${leftDone}，${rightDone}`;
}

/**
 * 面向神经网络语音合成（Edge TTS / Windows Speech / Mac Speech）的口播文本预处理：
 * 1. 消除导致“一词拆两口气”的异常空格、千分位逗号、连字符、斜杠和装饰性引号
 * 2. 将生硬符号单位转为中文自然口语读法（1050MW -> 1050兆瓦、Token/s -> Token每秒、3~5年 -> 3到5年、16:9 -> 16比9）
 * 3. 修复夹在连贯词/动词与数据之间的误插逗号（如 "达到，54.9%" -> "达到54.9%"）
 * 4. 对超过 17 音节的无标点长子句，严格在完整中文词元边界补充自然换气逗号
 * 注意：仅用于音频合成，不改变画面字幕的精炼书面展示（画面仍保留 54.9%、1050MW、1321 Token/s）。
 */
export function prepareTextForTts(raw: string): string {
  let text = normalizeSubtitleDisplayText(raw);
  if (!text) return '';

  // 1. 去掉数字千分位逗号，避免 TTS 把 1,321 念成 "一，三百二十一"
  text = text.replace(/(\d),(\d{3})\b/g, '$1$2');

  // 2. 修复误插在动词/介词与数字之间的停顿逗号
  text = text.replace(
    /(达到|高达|暴涨|飙升|突破|跑出|配置|超过|不足|增长|下降|缩水|约|近|从|至|到)[，,、]\s*(\d)/g,
    '$1$2'
  );

  // 3. 范围表达转为自然中文口语 "到"
  text = text.replace(/(\d+(?:\.\d+)?)\s*[~～]\s*(\d+(?:\.\d+)?)/g, '$1到$2');
  text = text.replace(
    /(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)(%|％|万|亿|年|倍|秒|米|公里|元|美元|天|小时|分钟|次|张|台)/g,
    '$1到$2$3'
  );

  // 4. 复合斜杠与工程单位转为自然中文口播（避免 TTS 读成字母拼读或停顿）
  text = text
    .replace(/(\d+(?:\.\d+)?)\s*Token\/s\b/gi, '$1个Token每秒')
    .replace(/(\d+(?:\.\d+)?)\s*tok\/s\b/gi, '$1个Token每秒')
    .replace(/Token\/s\b/gi, 'Token每秒')
    .replace(/(\d+(?:\.\d+)?)\s*km\/h\b/gi, '每小时$1公里')
    .replace(/(\d+(?:\.\d+)?)\s*m\/s\b/gi, '每秒$1米')
    .replace(/(\d+(?:\.\d+)?)\s*GB\/s\b/gi, '每秒$1GB')
    .replace(/(\d+(?:\.\d+)?)\s*TB\/s\b/gi, '每秒$1TB')
    .replace(/(\d+(?:\.\d+)?)\s*GWh\b/g, '$1吉瓦时')
    .replace(/(\d+(?:\.\d+)?)\s*MWh\b/g, '$1兆瓦时')
    .replace(/(\d+(?:\.\d+)?)\s*kWh\b/g, '$1千瓦时')
    .replace(/(\d+(?:\.\d+)?)\s*GW\b/g, '$1吉瓦')
    .replace(/(\d+(?:\.\d+)?)\s*MW\b/g, '$1兆瓦')
    .replace(/(\d+(?:\.\d+)?)\s*kW\b/g, '$1千瓦')
    .replace(/(\d+(?:\.\d+)?)\s*km\b/gi, '$1公里')
    .replace(/(\d+(?:\.\d+)?)\s*nm\b/gi, '$1纳米')
    .replace(/(\d+(?:\.\d+)?)\s*(?:℃|°C)/g, '$1摄氏度');

  // 5. 画幅/对比比例转为 "比"（如 16:9 -> 16比9、2.39:1 -> 2.39比1），跳过常见 24 小时制时间
  text = text.replace(/(^|[^\d])(\d{1,2}(?:\.\d+)?):(\d{1,2}(?:\.\d+)?)(?!\d)/g, (m, prefix, a, b) => {
    const aNum = Number(a);
    const bNum = Number(b);
    if (Number.isInteger(aNum) && Number.isInteger(bNum) && b.length === 2 && bNum >= 10 && bNum <= 59 && aNum <= 23) {
      return m; // 保留类似 08:30 / 12:15 的时间格式
    }
    return `${prefix}${a}比${b}`;
  });

  // 6. 消除会造成播音生硬卡顿的符号（斜杠并列、中点、短引号、英文型号连字符）
  text = text
    .replace(/([\u4e00-\u9fa5]{1,6})\s*\/\s*([\u4e00-\u9fa5]{1,6})/g, '$1和$2')
    .replace(/[“"”‘'’「」『』]/g, '')
    .replace(/\s*·\s*/g, '')
    .replace(/\s*——\s*/g, '，')
    .replace(/([A-Za-z0-9]+)-([A-Za-z0-9]+)/g, '$1 $2')
    .replace(/([A-Za-z0-9]+)-([A-Za-z0-9]+)/g, '$1 $2') // 处理两段连字符如 DeepSeek-V4.1-Flash
    .replace(/\+/g, '加');

  // 7. 清理中文与数字/英文型号之间残余空格，保持整词连读不卡气
  text = text
    .replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, '$1$2')
    .replace(/([\u4e00-\u9fa5])\s+([A-Za-z0-9])/g, '$1$2')
    .replace(/([A-Za-z0-9][%％]?)\s+([\u4e00-\u9fa5])/g, '$1$2');

  // 8. 逐句、逐子句检查：仅对 >21 音节的无标点长子句补充安全换气逗号
  const sentences = splitIntoCompleteSentences(text);
  const pacedSentences = sentences.map((sentence) => {
    const endPunctMatch = sentence.match(/([。！？!?；;]+)$/);
    const endPunct = endPunctMatch ? endPunctMatch[1] : '';
    const body = endPunct ? sentence.slice(0, -endPunct.length) : sentence;

    const parts = splitBySafeClausePunctuation(body);
    const rebuilt = parts
      .map((part) => {
        const trailingMatch = part.match(/([，,：:]+|——)$/);
        const trailing = trailingMatch ? trailingMatch[1] : '';
        const core = trailing ? part.slice(0, -trailing.length) : part;
        const pacedCore = insertSafeTtsBreathPauses(core, 21);
        return `${pacedCore}${trailing}`;
      })
      .join('');

    return `${rebuilt}${endPunct}`;
  });

  return pacedSentences
    .join('')
    .replace(/，{2,}/g, '，')
    .replace(/：，/g, '：')
    .replace(/，([。！？!?；;])/g, '$1')
    .trim();
}
