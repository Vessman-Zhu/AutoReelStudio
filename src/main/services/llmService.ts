import crypto from 'crypto';
import { z } from 'zod';
import {
  PILLAR_REGISTRY,
  type CameraMotion,
  type CompareDataSpec,
  type EditorialSceneSpec,
  type EditorialVisualKind,
  type PillarId,
  type ProductionMode,
  type SceneItem,
  type SceneMoodShift,
  type TwistEffectType,
  type VideoFps,
  type VideoStoryboard,
  type VisualStyle,
} from '../../shared/types';
import { store } from '../store/db';

const CameraMotionSchema = z.enum([
  'dolly-in',
  'dolly-out',
  'pan-left',
  'pan-right',
  'crane-up',
  'dramatic-zoom',
]);

const SceneSchema = z.object({
  chapterTitle: z.string().min(0),
  narration: z.string().min(6),
  subtitleText: z.string().min(4),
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
  hookText: z.string().min(4),
  summary: z.string().min(4),
  tags: z.array(z.string()).min(2),
  coverTitle: z.string().min(2),
  coverSubtitle: z.string().min(2),
  coverBadge: z.string().optional(),
  scenes: z.array(SceneSchema).min(6).max(10),
});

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

function makeCleanCoverTitle(rawTitle: string): string {
  const clean = rawTitle.trim().replace(/[？！?!。]+$/g, '');
  if (clean.length <= 12) return clean;
  const byColon = clean
    .split(/[：:]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byColon.length >= 2) {
    const lead = byColon[0];
    const subFirst = byColon[1].split(/[，,、]/)[0].trim();
    if (lead.length <= 7 && subFirst.length <= 7) {
      return `${lead} · ${subFirst}`;
    }
    if (lead.length >= 4 && lead.length <= 14) return lead;
  }
  const byComma = clean
    .split(/[，,、]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byComma[0] && byComma[0].length <= 14) return byComma[0];
  return clean.slice(0, 12);
}

function buildFastCutPrompt(
  topic: string,
  summary: string,
  pillar: PillarId,
  batchNumber: number
): string {
  const roleMap: Record<PillarId, string> = {
    'west-insight':
      '你是百万粉丝国际深度观察短视频总导演，擅长用快节奏剪辑、客观事实与硬核数据剖析欧美日韩基建老化、产业空心化与社会困境，立场坚定正能量。',
    'huaxia-history':
      '你是央视《河西走廊》级历史短视频总导演，擅长用极凝练、诗意且节奏紧凑的电影旁白展现辉煌华夏历史与中华风骨。',
    'china-tech':
      '你是《大国重器》短视频总导演，擅长用高燃快节奏镜头与震撼数据展现中国航天、高铁、芯片、开源AI与超级工程的突破。',
  };

  const batchAngle =
    batchNumber <= 1
      ? '切入视角：反常识震撼破题 + 核心事实拆解。'
      : batchNumber === 2
      ? '切入视角（第2批次差异化版本）：必须换一个全新切入角度（从微观人物故事或惊人数据对比切入），严禁与第1版文案雷同！'
      : `切入视角（第${batchNumber}批次全新版本）：从历史纵深与未来趋势切入，使用完全不同的金句与视频镜头关键词！`;

  return `${roleMap[pillar]}

选题：「${topic}」
背景：「${summary || topic}」
${batchAngle}

严格要求：
1. 只输出合法 JSON，不加任何 Markdown 围栏或解释。
2. 必须拆分为 8 个快切电影镜头（scenes 长度 = 8），确保每 3~4.5 秒切换一个全新动态视频镜头！
3. 每个镜头 narration 仅写 1 句精炼有力的口播（14~26 个中文字），8 句连起来构成完整流畅的 35~45 秒爆款短视频。
4. 每个镜头必须提供 2~3 个精准英文单词 videoKeywords（从以下实拍高命中词中选择最贴合该句台词的词：rocket, space, earth, technology, server, robot, solar, train, bridge, china, chinese, temple, mountain, sunset, river, city, aerial, new-york, tokyo, london, factory, traffic, construction, rain, night, office, clouds），8 个镜头关键词尽量互不重复！

JSON 格式：
{
  "title": "完整标题",
  "englishTitle": "UPPERCASE CINEMA SUBTITLE",
  "hookText": "开场震撼钩子",
  "summary": "发布简介",
  "tags": ["标签1", "标签2", "标签3", "标签4"],
  "coverTitle": "海报主大字（6~12字）",
  "coverSubtitle": "海报副标题",
  "coverBadge": "4字厂牌角标",
  "scenes": [
    {
      "chapterTitle": "第一幕 · 破题",
      "narration": "单句14~26字精炼口播",
      "subtitleText": "字幕文本",
      "dataHighlight": { "value": "4.5万公里", "label": "关键数据指标" },
      "videoKeywords": ["train", "china"],
      "cameraMotion": "dolly-in"
    }
  ]
}`;
}

interface SubTrackPack {
  englishTitle: string;
  coverSubtitle: string;
  tags: string[];
  hooks: string[];
  outros: string[];
  bodyShots: Array<{
    chapterTitle: string;
    variants: string[];
    dataHighlight?: { value: string; label: string };
    videoKeywords: string[];
    cameraMotion: CameraMotion;
  }>;
}

interface ExtractedTopicFacts {
  cleanTopic: string;
  shortTitle: string;
  primaryMetric: string;
  allMetrics: string[];
  places: string[];
  primaryPlace: string;
  org: string;
  summaryFact: string;
}

const KNOWN_PLACES = [
  '鄂托克旗', '鄂尔多斯', '内蒙古', '呼和浩特', '大辛庄', '济南', '山东', '广东', '粤港澳',
  '新疆', '塔克拉玛干', '青海', '甘肃', '敦煌', '四川', '成都', '三星堆', '北京', '上海',
  '深圳', '杭州', '西安', '长安', '洛阳', '开封', '泉州', '南京', '辽宁', '海南', '酒泉', '文昌',
  '加州', '旧金山', '洛杉矶', '华尔街', '底特律', '硅谷', '美国', '德国', '法国', '英国', '欧洲', '欧盟',
  '东京', '日本', '首尔', '韩国', '俄罗斯', '马来西亚', '雅万',
];

const KNOWN_ORGS = [
  '大唐集团', '中国大唐', '大唐', '国家电网', '南方电网', '国家能源集团', '国电投', '华能', '华电',
  '中核', '中广核', '中国航天', '航天科技', '中船', '华为', '比亚迪', '宁德时代', '中芯',
  'DeepSeek', '奥迪', '大众', '奔驰', '宝马', '波音', '三星', '台积电', '英伟达', '美联储',
];

/**
 * 纠偏防跑题守卫：防止「大唐鄂尔多斯绿电」等现代能源科技热点被误判为「大唐盛世历史」
 */
function normalizePillarForTopic(topic: string, requested: PillarId): PillarId {
  const isModernEnergyOrTech =
    /新能源|绿电|光伏|风电|并网|负荷|MW|GW|千瓦|发电|电站|电网|储能|芯片|算力|大模型|机器人|航天|高铁|特高压|核聚变|量子|无人机|深海|项目获批/i.test(
      topic
    );
  const isRealHistory =
    /考古|遗址|城址|商代|夏商|西周|出土|文物|青铜|三星堆|故宫|敦煌|盛唐|唐朝|唐代|宋代|北宋|明代|汉代|秦朝|都江堰|大运河|丝绸之路|郑和|非遗|建城史/.test(
      topic
    );
  const isWest =
    /美国|美债|美联储|华尔街|硅谷|波音|欧洲|欧盟|德国|法国|英国|日本|日元|韩国|财阀|奥迪|大众|奔驰/.test(
      topic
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

/**
 * 从真实新闻标题与摘要中精准抽取数字、地名、机构与核心事实，让 8 镜头口播与全屏可视化 100% 紧扣当前热点！
 */
function extractTopicFacts(topic: string, summary: string): ExtractedTopicFacts {
  const cleanTopic = topic
    .replace(/\s*[-—|]\s*(国际新能源网|中国日报网|新华网|财联社|第一财经|凤凰网.*|东方财富网|观察者网|21财经|每日经济新闻|中国经济网|京报网|新浪网|BBC|DW\.com).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const shortTitle = makeCleanCoverTitle(cleanTopic);
  const combined = `${cleanTopic} ${summary}`;

  const metricMatches =
    combined.match(
      /[$￥]?\d+(?:\.\d+)?\s*(?:MW|GW|kW|千瓦时|万千瓦|亿千瓦时|兆瓦|吉瓦|万公里|公里|万人|亿元|亿美元|万美元|亿|万亩|%|年|倍|座|套|颗)/gi
    ) ?? [];
  const allMetrics = [...new Set(metricMatches.map((m) => m.replace(/\s+/g, '')))];
  const primaryMetric = allMetrics[0] ?? '';

  // 按原文出现顺序排列地名（如「鄂尔多斯」在前、「鄂托克旗」在后；「济南」在前、「大辛庄」在后）
  const places = KNOWN_PLACES.filter((p) => combined.includes(p)).sort(
    (a, b) => combined.indexOf(a) - combined.indexOf(b)
  );
  const primaryPlace = places.length >= 2 ? `${places[0]}·${places[1]}` : places[0] ?? '';
  const org = KNOWN_ORGS.find((o) => combined.includes(o)) ?? '';

  const cleanSummary = summary
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s*(国际新能源网|中国日报网|新华网|财联社|第一财经|观察者网|东方财富网).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const summaryFact =
    cleanSummary && cleanSummary.length >= 14 && cleanSummary !== cleanTopic
      ? cleanSummary.slice(0, 60)
      : '';

  return {
    cleanTopic,
    shortTitle,
    primaryMetric,
    allMetrics,
    places,
    primaryPlace,
    org,
    summaryFact,
  };
}

function selectSubTrackPack(topic: string, pillar: PillarId, facts?: ExtractedTopicFacts): SubTrackPack {
  const t = topic;
  const f = facts ?? extractTopicFacts(topic, '');

  if (pillar === 'china-tech') {
    // 专属子赛道 0：绿电直连 / 新能源并网 / 风电光伏电站 / 储能 / MW / GW / 特高压
    if (/绿电|并网|负荷|MW|GW|千瓦|发电|电站|电网|储能|特高压|风电|光伏|新能源/.test(t) && !/汽车|智驾|比亚迪|蔚来|小鹏|理想/.test(t)) {
      const placeTag = f.places.slice(0, 2).join('') || '西北新能源基地';
      const orgTag = f.org || '中国能源央企';
      const capTag = f.primaryMetric || '吉瓦级';
      const isDirectGreen = /绿电直连|新增负荷|并网型/.test(t);

      return {
        englishTitle: 'CHINA GREEN GRID & CLEAN POWER BREAKTHROUGH',
        coverSubtitle: `${placeTag} · ${capTag}绿电并网新范式`,
        tags: ['绿电直连', '中国新能源', '新型电力系统', '大国重器', '正能量'],
        hooks: [
          isDirectGreen
            ? `配置新能源${capTag}！${orgTag}${placeTag}并网型绿电直连项目正式获批，中国绿电跨入新阶段。`
            : `${capTag}重磅落地！${placeTag}新能源电力超级工程获批，再次刷新中国绿电建设加速度。`,
          `当欧美还在为高昂工业电价焦头烂额，${orgTag}在${placeTag}亮出了${capTag}绿电直连王牌。`,
          `什么是新增负荷并网型绿电直连？看${placeTag}这座${capTag}新能源标杆项目如何改写工业用能逻辑。`,
        ],
        outros: [
          `点赞转发，为${placeTag}${capTag}绿电工程与当代中国能源建设者喝彩！`,
          '关注我，每天用百万粉数据视角拆解中国新能源与超级电网的硬核突破！',
          '把清洁绿电牢牢握在自己手里，点赞收藏让更多人看懂中国能源新格局！',
        ],
        bodyShots: [
          {
            chapterTitle: '第一幕 · 超级获批',
            variants: [
              `这次获批的核心看点极其硬核：在${placeTag}直接配置${capTag}新能源装机，精准对接新建工业大负荷。`,
              `${orgTag}落子${placeTag}，一次性规划${capTag}级清洁能源直供，背后直指新型电力系统的最前沿命题。`,
            ],
            dataHighlight: { value: capTag, label: `${placeTag}新能源核准配置规模` },
            videoKeywords: ['solar', 'wind', 'sky'],
            cameraMotion: 'dolly-in',
          },
          {
            chapterTitle: '',
            variants: [
              isDirectGreen
                ? '所谓并网型绿电直连，就是让风电光伏通过专线就近直供园区工业负荷，彻底打通就地消纳堵点。'
                : '广袤风光资源不再白白流失，通过高效并网与智能调度，清洁电流正源源不断转化为实体工业动能。',
              '过去风光发出来的绿电往往要跨越千里外送，如今就近直连叠加主网兜底，效率与稳定性双双拉满。',
            ],
            videoKeywords: ['nature', 'sunset', 'aerial'],
            cameraMotion: 'pan-right',
          },
          {
            chapterTitle: '第二幕 · 降本增效',
            variants: [
              '一方面大幅削减远距离输电损耗与过网成本，另一方面有大电网柔性调节兜底，彻底告别靠天吃饭。',
              '风光发电配合新型储能与并网调节，让高载能产业既用得上便宜绿电，又能拿到国际认可的零碳通行证。',
            ],
            dataHighlight: { value: '直连+并网', label: '就地高比例消纳与主网安全双保险' },
            videoKeywords: ['energy', 'solar', 'clouds'],
            cameraMotion: 'pan-left',
          },
          {
            chapterTitle: '',
            variants: [
              `放眼${placeTag}乃至整个中国风光大基地，绿电直连正把荒漠草原上的风和光，变成极具竞争力的绿色算力与工业底座。`,
              '当欧洲制造业被高企电价逼得接连外迁，中国用源网荷储一体化把能源自主权和成本优势牢牢锁死。',
            ],
            videoKeywords: ['china', 'mountain', 'sunrise'],
            cameraMotion: 'dolly-out',
          },
          {
            chapterTitle: '第三幕 · 能源新纪元',
            variants: [
              `从单点风光发电到${capTag}级并网型绿电直连，中国正在为全球新型电力系统率先趟出可复制的工程样板。`,
              '谁能以最低成本稳定供应海量绿色电力，谁就握住了人工智能算力时代与高端制造的终极入场券。',
            ],
            dataHighlight: { value: '全球领跑', label: '新型电力系统与绿色算力底座' },
            videoKeywords: ['china', 'city', 'night'],
            cameraMotion: 'crane-up',
          },
          {
            chapterTitle: '',
            variants: [
              `每一座像${placeTag}这样的超级绿电工程落地，都在为中国未来五十年的实体工业筑牢最硬核的能源护城河。`,
              '不靠空谈口号，靠一座座实打实的吉瓦级绿电项目，中国智造正稳稳扛起全球绿色革命大旗。',
            ],
            videoKeywords: ['aerial', 'china', 'sunset'],
            cameraMotion: 'dramatic-zoom',
          },
        ],
      };
    }
    // 子赛道 1：AI / 芯片 / 开源大模型 / 机器人
    if (/AI|大模型|芯片|算力|机器人|软件|华为|开源|算法/.test(t)) {
      return {
        englishTitle: 'CHINA AI & SILICON BREAKTHROUGH',
        coverSubtitle: '算力突围 · 中国开源科技风暴',
        tags: ['中国AI', '国产芯片', '开源大模型', '中国科技', '正能量'],
        hooks: [
          '当西方巨头高筑闭源算力高墙，中国工程师用开源大模型掀翻了旧格局。',
          '限制越严厉，反超越彻底！看中国芯片与开源 AI 如何打出一场史诗级逆袭。',
          '算力封锁从来锁不住创新，这才是 2026 年最震撼全球的中国技术风暴。',
        ],
        outros: [
          '点赞转发，致敬每一位打破技术封锁的中国工程师！',
          '关注我，持续追踪中国硬核科技从追赶到领跑的每一步！',
          '转发给身边朋友，让世界看见中国开源与芯片的真正实力！',
        ],
        bodyShots: [
          {
            chapterTitle: '第一幕 · 破墙而出',
            variants: [
              '过去西方科技巨头以为靠算力封锁，就能永远卡住中国人工智能的咽喉。',
              '曾几何时，闭源垄断与高端算力禁令，几乎成了笼罩全球科技界的阴云。',
            ],
            dataHighlight: { value: '打破垄断', label: '从受制于人到引领全球开源生态' },
            videoKeywords: ['server', 'technology', 'night'],
            cameraMotion: 'dolly-in',
          },
          {
            chapterTitle: '',
            variants: [
              '可中国研发团队凭极致工程优化，用极低成本跑出了惊艳全球的开源大模型。',
              '中国工程师另辟蹊径，以十倍架构效率让国产开源大模型震撼硅谷与华尔街。',
            ],
            videoKeywords: ['technology', 'office', 'light'],
            cameraMotion: 'pan-right',
          },
          {
            chapterTitle: '第二幕 · 智造跃迁',
            variants: [
              '走进新一代国产智能超级工厂，成百上千台机械臂与国产算力精密协同。',
              '从底层国产芯片到人形机器人产线，一条完整自主的硬核产业链正在加速成型。',
            ],
            dataHighlight: { value: '全栈自主', label: '算法 · 算力 · 工业机器人全面协同' },
            videoKeywords: ['robot', 'factory', 'technology'],
            cameraMotion: 'pan-left',
          },
          {
            chapterTitle: '',
            variants: [
              '千行百业接入国产开源模型，中国正率先跑通人工智能普惠落地的星辰大海。',
              '开源平权不是一句口号，而是中国科技人献给全人类的一份硬核东方答卷。',
            ],
            videoKeywords: ['city', 'china', 'aerial'],
            cameraMotion: 'dolly-out',
          },
          {
            chapterTitle: '第三幕 · 算力底座',
            variants: [
              '东数西算超级数据中心昼夜奔腾，绿色电力为亿万次智能推理提供澎湃动能。',
              '从西部光伏绿电到东部智算集群，中国正夯实未来五十年的数字工业底座。',
            ],
            videoKeywords: ['solar', 'server', 'sky'],
            cameraMotion: 'crane-up',
          },
          {
            chapterTitle: '',
            variants: [
              '历史一再证明，任何技术高墙都挡不住十四亿人自立自强的创新浪潮。',
              '真正的核心竞争力从来不是封锁别人，而是自己跑得比时代更快一步。',
            ],
            dataHighlight: { value: '全球领跑', label: '中国开源生态下载量屡创新高' },
            videoKeywords: ['china', 'night', 'building'],
            cameraMotion: 'dramatic-zoom',
          },
        ],
      };
    }

    // 子赛道 2：高铁 / 超级大桥 / 基建
    if (/高铁|大桥|基建|复兴号|冻土|铁路|桥梁/.test(t)) {
      return {
        englishTitle: 'CHINA SUPER INFRASTRUCTURE · IMAX',
        coverSubtitle: '穿云越海 · 震撼世界的中国基建奇迹',
        tags: ['中国高铁', '超级工程', '基建狂魔', '中国智造', '正能量'],
        hooks: [
          '四万五千公里钢铁动脉穿山越海，中国高铁彻底改写了十四亿人的时空版图。',
          '当海外高铁十六年修不出百公里，中国复兴号早已在云海与冻土间贴地飞行。',
          '跨越世界级峡谷与无人冻土，这就是令全球工程界惊叹的中国超级基建。',
        ],
        outros: [
          '点赞转发，向无数默默筑路的当代中国建设者致敬！',
          '关注我，每天带你用院线视角领略震撼人心的大国重器！',
          '为了不起的中国基建点个赞，评论区说说你坐过最美的高铁线！',
        ],
        bodyShots: [
          {
            chapterTitle: '第一幕 · 贴地飞行',
            variants: [
              '清晨第一缕阳光洒向铁轨，复兴号动车组以三百五十公里时速破风前行。',
              '三百五十公里时速稳如平地，中国高铁用硬核精度定义了现代陆地交通巅峰。',
            ],
            dataHighlight: { value: '4.5万公里', label: '占全球高铁总里程超三分之二' },
            videoKeywords: ['train', 'china', 'sunrise'],
            cameraMotion: 'pan-right',
          },
          {
            chapterTitle: '',
            variants: [
              '世界排名前十的超高峡谷大桥，几乎清一色矗立在云雾缭绕的中国群山之间。',
              '一座座凌空飞架的超级大桥横跨深渊峡谷，把昔日天堑彻底变成致富坦途。',
            ],
            videoKeywords: ['bridge', 'mountain', 'clouds'],
            cameraMotion: 'dolly-in',
          },
          {
            chapterTitle: '第二幕 · 极境攻坚',
            variants: [
              '无论是高寒冻土还是跨海狂风，中国工程师用自主技术攻克了每一道极限难题。',
              '从全自动盾构机到智能轨道监测，每公里铁路背后都是全产业链的厚积薄发。',
            ],
            dataHighlight: { value: '100% 自主', label: '核心牵引与列控系统完全国产化' },
            videoKeywords: ['highway', 'aerial', 'construction'],
            cameraMotion: 'pan-left',
          },
          {
            chapterTitle: '',
            variants: [
              '八纵八横高铁网把偏远山城接入现代都市圈，这是实打实的民生与国运工程。',
              '早饮江南茶、晚赏塞北雪，超级基建让中国经济的每一次脉动都高效通畅。',
            ],
            videoKeywords: ['city', 'china', 'night'],
            cameraMotion: 'dolly-out',
          },
          {
            chapterTitle: '第三幕 · 走向世界',
            variants: [
              '如今中国标准走出国门，雅万高铁、中老铁路正在为世界带去真正的共同繁荣。',
              '从昔日引进学习到今日输出中国标准，中国基建已经成为响亮的国家名片。',
            ],
            videoKeywords: ['train', 'bridge', 'sunset'],
            cameraMotion: 'crane-up',
          },
          {
            chapterTitle: '',
            variants: [
              '这不只是钢筋水泥的奇迹，更是一个伟大民族脚踏实地、实干兴邦的最好证明。',
              '逢山开路、遇水架桥，属于当代中国工程师的传奇仍在不断刷新世界纪录。',
            ],
            videoKeywords: ['aerial', 'china', 'sky'],
            cameraMotion: 'dramatic-zoom',
          },
        ],
      };
    }

    // 子赛道 3：新能源 / 光伏 / 风电
    if (/新能源|光伏|风电|绿色|电池|汽车/.test(t)) {
      return {
        englishTitle: 'CHINA GREEN ENERGY REVOLUTION',
        coverSubtitle: '绿电领跑 · 重塑全球能源格局',
        tags: ['中国新能源', '光伏治沙', '中国智造', '绿色能源', '正能量'],
        hooks: [
          '全球超七成新能源产业链扎根中国，一场绿色工业革命正在东方轰鸣展开。',
          '把茫茫大漠变成蓝色光伏海洋，中国科技正在为人类改写未来百年的能源版图。',
          '当欧美还在为能源危机焦头烂额，中国智造已经牢牢握住了绿色时代的主动权。',
        ],
        outros: [
          '点赞转发，为改写全球能源版图的中国智造喝彩！',
          '关注我，一起见证中国科技领跑未来百年的每一个高光时刻！',
          '这就是实干兴邦的中国答案，点赞收藏分享给更多人！',
        ],
        bodyShots: [
          {
            chapterTitle: '第一幕 · 蓝色瀚海',
            variants: [
              '在广袤西北戈壁之上，一望无际的光伏矩阵把烈日化作源源不断的清洁电流。',
              '板下治沙、板上发电，中国工程师用智慧把昔日荒漠变成了绿色聚宝盆。',
            ],
            dataHighlight: { value: '全球 70%+', label: '中国掌控全球核心光伏与锂电产能' },
            videoKeywords: ['solar', 'sunset', 'sky'],
            cameraMotion: 'dolly-in',
          },
          {
            chapterTitle: '',
            variants: [
              '百米长的海上风电巨叶迎风旋转，特高压银线把清洁绿电跨越万里送入千家万户。',
              '从超大型风电机组到全球唯一全套特高压输电技术，中国能源自主权牢不可破。',
            ],
            videoKeywords: ['nature', 'clouds', 'aerial'],
            cameraMotion: 'pan-right',
          },
          {
            chapterTitle: '第二幕 · 智造风暴',
            variants: [
              '自动化超级工厂里，中国新能源汽车正以碾压级的迭代速度驶向全球五大洲。',
              '百年燃油车霸权被彻底改写，中国新能源与智能驾驶正成为全球消费者的新标杆。',
            ],
            dataHighlight: { value: '全球第一', label: '新能源汽车产销量连续多年领跑' },
            videoKeywords: ['robot', 'factory', 'technology'],
            cameraMotion: 'pan-left',
          },
          {
            chapterTitle: '',
            variants: [
              '核心技术降本增效九成以上，中国让绿色能源真正从昂贵奢侈品变成全球普惠品。',
              '靠完整产业链与百万工程师红利，中国智造在全球赛道跑出了难以追赶的加速度。',
            ],
            videoKeywords: ['china', 'city', 'highway'],
            cameraMotion: 'dolly-out',
          },
          {
            chapterTitle: '第三幕 · 未来百年',
            variants: [
              '谁掌握清洁能源与智能电网，谁就握住了下一个工业世纪的船票。',
              '绿水青山与硬核工业双赢，中国正在用行动定义人类可持续发展的未来。',
            ],
            videoKeywords: ['sunrise', 'city', 'river'],
            cameraMotion: 'crane-up',
          },
          {
            chapterTitle: '',
            variants: [
              '从追随规则到制定标准，当代中国科技的崛起势不可挡。',
              '没有凭空而来的奇迹，只有几代科技人久久为功的硬核坚守。',
            ],
            videoKeywords: ['china', 'night', 'light'],
            cameraMotion: 'dramatic-zoom',
          },
        ],
      };
    }

    // 默认子赛道 4：航天 / 空间站 / 天眼 / 深海
    return {
      englishTitle: 'CHINA SPACE FRONTIER · IMAX SPECIAL',
      coverSubtitle: '逐梦苍穹 · 从追赶到领跑的航天史诗',
      tags: ['中国航天', '天宫空间站', '大国重器', '中国科技', '正能量'],
      hooks: [
        '曾被国际空间站拒之门外，如今中国独立建成天宫并完成世界首次月背采样。',
        '从东方红一号到天宫翱翔四百公里苍穹，中国航天用三十年走完人类星辰征途。',
        '曾经有人断言中国永远造不出顶级航天重器，可今天现实给出了最响亮的回答。',
      ],
      outros: [
        '点赞转发，向逐梦星辰大海的中国航天人致敬！',
        '关注我，每天带你用院线视角见证了不起的中国当代科技！',
        '我们的征途是星辰大海，点赞收藏让更多人看见中国骄傲！',
      ],
      bodyShots: [
        {
          chapterTitle: '第一幕 · 破壁升空',
          variants: [
            '烈焰撕裂夜空，长征重型运载火箭托举着中华民族的千年飞天梦直刺苍穹。',
            '每一次点火轰鸣，都是中国航天人用百分百自主研发写下的硬核宣言。',
          ],
          dataHighlight: { value: '100% 自主', label: '从火箭发射到空间站全系统国产' },
          videoKeywords: ['rocket launch', 'space', 'night'],
          cameraMotion: 'crane-up',
        },
        {
          chapterTitle: '',
          variants: [
            '在距离地面四百公里的太空中，全中文界面的中国空间站正稳稳环绕蔚蓝地球。',
            '当国际空间站面临退役，天宫空间站正以崭新姿态成为人类探索深空的新家园。',
          ],
          videoKeywords: ['earth orbit', 'astronaut', 'space'],
          cameraMotion: 'dolly-in',
        },
        {
          chapterTitle: '第二幕 · 月背传奇',
          variants: [
            '嫦娥探测器精准着陆月球背面并带回珍贵月壤，完成人类航天史前无古人的壮举。',
            '中继星架起地月通信天桥，中国深空探测一次次把足迹印向太阳系更深处。',
          ],
          dataHighlight: { value: '世界首次', label: '月球背面软着陆与自动采样返回' },
          videoKeywords: ['moon', 'stars', 'space'],
          cameraMotion: 'pan-right',
        },
        {
          chapterTitle: '',
          variants: [
            '从精准测控大厅到超算模拟中心，无数青年工程师在幕后守护着毫厘不差的精度。',
            '一次次零窗口准时发射背后，是完整现代工业体系与自主科研力量的绝对自信。',
          ],
          videoKeywords: ['technology', 'server', 'office'],
          cameraMotion: 'pan-left',
        },
        {
          chapterTitle: '第三幕 · 星辰大海',
          variants: [
            '抬头有北斗组网、天宫巡天，低头有超级工程遍布华夏，这就是当代中国的底气。',
            '别人越是封锁排挤，中国人越能迸发出改写人类科技史的磅礴创造力。',
          ],
          videoKeywords: ['satellite', 'earth', 'aerial'],
          cameraMotion: 'dolly-out',
        },
        {
          chapterTitle: '',
          variants: [
            '未来中国人登陆月球的脚步已经越来越近，星辰大海正等待华夏儿女挥毫落笔。',
            '科技自立自强从来不是口号，而是属于我们这一代人最滚烫的时代传奇。',
          ],
          videoKeywords: ['china', 'city', 'sunset'],
          cameraMotion: 'dramatic-zoom',
        },
      ],
    };
  }

  if (pillar === 'huaxia-history') {
    // 专属考古与商周遗址子赛道（例如：济南商代城址 / 大辛庄遗址 / 三星堆 / 出土青铜文物）
    if (/考古|遗址|城址|商代|夏商|西周|三星堆|出土|文物|大辛庄|青铜|建城史/.test(t)) {
      const placeTag = f.places[0] || '华夏大地';
      const refSite = f.places[1] || '核心遗址区';
      const distTag = f.primaryMetric || '三千余年';
      const eraTag = /商代|大辛庄/.test(t)
        ? '三千年前商代'
        : /三星堆/.test(t)
        ? '三千年前古蜀'
        : /西周|周代/.test(t)
        ? '西周时期'
        : '数千年前';

      return {
        englishTitle: 'CHINESE ARCHAEOLOGY · NEW DISCOVERY',
        coverSubtitle: `${placeTag}重磅考古 · 改写千年建城史`,
        tags: ['中国考古', '辉煌华夏历史', `${placeTag}历史`, '文物发现', '文化自信'],
        hooks: [
          `${f.shortTitle}！${placeTag}惊现${eraTag}重磅遗址，尘封千年的文明拼图再度被点亮。`,
          `距${refSite}仅${distTag}，${placeTag}考古传来振奋消息，直接把当地建城史脉络清晰串联！`,
          `一铲下去穿越三千年！看${placeTag}这项最新考古大发现，如何震撼还原先民建城智慧。`,
        ],
        outros: [
          '点赞收藏，向默默拂去千年尘土的中国考古工作者致敬！',
          '关注我，持续用超清地图与时间轴为你解读每一项震撼世界的中华考古新发现！',
          '地下有实物，地上有典籍，转发让更多人看见五千年从未断流的华夏文明！',
        ],
        bodyShots: [
          {
            chapterTitle: '第一幕 · 尘封重现',
            variants: [
              `在${placeTag}最新考古发掘中，一座保存清晰的${eraTag}重要城址与遗迹重见天日，瞬间轰动文博界。`,
              `随着探方层层剥离，${eraTag}夯土城墙与生活遗存清晰显现，为${placeTag}古老历史补上关键一环。`,
            ],
            dataHighlight: { value: distTag, label: `${placeTag}与${refSite}空间实证关联` },
            videoKeywords: ['china', 'mountain', 'fog'],
            cameraMotion: 'dolly-in',
          },
          {
            chapterTitle: '',
            variants: [
              `新发现城址与周边的${refSite}遥相呼应，证明早在${eraTag}，这片土地就已形成严密的城市聚落体系。`,
              '从城垣走向、水利沟渠到出土器物纹饰，无一不印证当时高超的营建规制与社会组织能力。',
            ],
            videoKeywords: ['chinese', 'architecture', 'river'],
            cameraMotion: 'pan-right',
          },
          {
            chapterTitle: '第二幕 · 实证华夏',
            variants: [
              '这不是孤立的几件残片，而是把区域政治中心、手工业作坊与礼制文化连成一片的宏大文明网络。',
              '每一层文化堆积都是最硬核的地下史书，有力回击了西方曾对中国早期文明史的种种傲慢质疑。',
            ],
            dataHighlight: { value: '地下实证', label: '城址格局与礼制文明清晰可考' },
            videoKeywords: ['temple', 'china', 'clouds'],
            cameraMotion: 'pan-left',
          },
          {
            chapterTitle: '',
            variants: [
              `对于研究${placeTag}乃至整个东方早期建城史而言，这一发现将城市起源与演变的时间轴大幅推前并做实。`,
              '三千多年前先民便已在此筑城立邦、冶铜制陶，这份深厚根脉一直延续到今天的现代都市。',
            ],
            videoKeywords: ['sunrise', 'river', 'mountain'],
            cameraMotion: 'dolly-out',
          },
          {
            chapterTitle: '第三幕 · 文脉永续',
            variants: [
              '从黄河流域到齐鲁巴蜀，近年一项项重磅考古突破，正拼出中华文明多元一体、源远流长的壮丽画卷。',
              '只有读懂脚下这片土地埋藏了多少惊世传奇，才会发自内心地生出沉甸甸的文化自信。',
            ],
            dataHighlight: { value: '5000年+', label: '绵延未断的中华文明实证链条' },
            videoKeywords: ['china', 'sunset', 'architecture'],
            cameraMotion: 'crane-up',
          },
          {
            chapterTitle: '',
            variants: [
              '泥土会掩埋砖瓦，却永远掩埋不了中华民族绵延数千年的创造力与文明基因。',
              `记住${placeTag}这次震撼发现，我们走过的每一步，都站在无比厚重的五千年历史之上。`,
            ],
            videoKeywords: ['sky', 'china', 'lantern'],
            cameraMotion: 'dramatic-zoom',
          },
        ],
      };
    }

    if (/郑和|西洋|丝绸|河西|张骞|大明/.test(t)) {
      return {
        englishTitle: 'THE SILK ROAD & TREASURE FLEET',
        coverSubtitle: '驼铃与巨舰 · 千年和平共生的东方格局',
        tags: ['辉煌华夏历史', '丝绸之路', '郑和下西洋', '文化自信', '正能量'],
        hooks: [
          '领先欧洲近百年的庞大宝船舰队远航万里，带去的不是殖民炮火，而是丝绸与和平。',
          '十三载风沙孤勇凿空西域，一条河西走廊如何为华夏打通千年的文明大动脉？',
          '回望陆上丝路与海上巨舰，才能真正读懂中华文明骨子里的宏大格局。',
        ],
        outros: [
          '点个关注，每天带你用院线级视角重温波澜壮阔的华夏史诗！',
          '铭记来时辉煌，点赞转发让更多人看见真正的中华文明气象！',
          '关注我，下一期继续穿越千年，看见华夏文明最耀眼的巅峰！',
        ],
        bodyShots: [
          {
            chapterTitle: '第一幕 · 孤勇开路',
            variants: [
              '大漠风沙漫卷苍穹，驼铃声在苍茫天地间回荡，开启了跨越千年的文明远征。',
              '持节西行十三载，中华先贤以无畏孤勇，把中原文明的火种传向欧亚腹地。',
            ],
            dataHighlight: { value: '跨越万里', label: '联通欧亚与远洋的千年和平商道' },
            videoKeywords: ['sunset', 'mountain', 'clouds'],
            cameraMotion: 'dolly-in',
          },
          {
            chapterTitle: '',
            variants: [
              '浩瀚海面之上，巨型宝船扬起云帆，以领先世界一个世纪的造船术劈波斩浪。',
              '水密隔舱与牵星过洋，古代中国航海家早已用精密智慧征服了星辰与大海。',
            ],
            videoKeywords: ['river', 'water', 'sky'],
            cameraMotion: 'pan-right',
          },
          {
            chapterTitle: '第二幕 · 和合共生',
            variants: [
              '西方大航海伴随的是殖民与掠夺，而中华船队带去的是瓷器、历法、丝绸与互通有无。',
              '以德服人而非以力压人，这正是中华文明绵延五千年从未断流的深层密码。',
            ],
            dataHighlight: { value: '和合共生', label: '和平互鉴的中华文明大格局' },
            videoKeywords: ['china', 'temple', 'architecture'],
            cameraMotion: 'pan-left',
          },
          {
            chapterTitle: '',
            variants: [
              '从敦煌壁画到万里港湾，不同文明在和平交流中绽放出人类历史最璀璨的光芒。',
              '开放包容、自信从容，历史早已为今天的东方复兴埋下了最深厚的文化伏笔。',
            ],
            videoKeywords: ['chinese', 'lantern', 'sunset'],
            cameraMotion: 'dolly-out',
          },
          {
            chapterTitle: '第三幕 · 千年回响',
            variants: [
              '千年驼铃已化作今日中欧班列的滚滚车轮，古老丝路正在新时代焕发崭新生机。',
              '山河依旧，格局如初，中华民族始终以开放胸怀拥抱更加壮阔的世界。',
            ],
            videoKeywords: ['mountain', 'sunrise', 'china'],
            cameraMotion: 'crane-up',
          },
          {
            chapterTitle: '',
            variants: [
              '读懂了这段波澜壮阔的历史，便懂得了中国人刻在骨子里的自豪与从容。',
              '五千年薪火相传从未熄灭，今天我们正亲手续写更加辉煌的东方新篇章。',
            ],
            videoKeywords: ['forest', 'lake', 'fire'],
            cameraMotion: 'dramatic-zoom',
          },
        ],
      };
    }

    return {
      englishTitle: 'CHRONICLES OF HUAXIA · EPIC DOCUMENTARY',
      coverSubtitle: '千年风骨 · 院线级华夏历史史诗',
      tags: ['辉煌华夏历史', '盛唐长安', '中国历史', '文化自信', '正能量'],
      hooks: [
        '一千三百年前，一座百万人口的东方不夜城照亮了整个人类文明的天际线。',
        '当欧洲尚在中世纪黑暗中徘徊，华夏先贤早已缔造出万国来朝的盛世巅峰。',
        '穿越千年烟云，重看中华文明最恢弘、最自信、最令人热血沸腾的黄金时代。',
      ],
      outros: [
        '点个关注，每天带你用院线视角重温辉煌华夏历史！',
        '五千年风骨从未褪色，点赞收藏让更多人看见真正的华夏史诗！',
        '关注我，评论区留下你心中最震撼的中国历史瞬间！',
      ],
      bodyShots: [
        {
          chapterTitle: '第一幕 · 盛世初现',
          variants: [
            '晨光穿透薄雾，巍峨宫阙飞檐斗拱绵延天际，诉说着盛世王朝的磅礴气度。',
            '一百零八坊如棋盘般规整排布，朱雀大街灯火通明，万邦使节纷至沓来。',
          ],
          dataHighlight: { value: '5000年', label: '唯一绵延未断的人类伟大文明' },
          videoKeywords: ['china', 'temple', 'sunrise'],
          cameraMotion: 'dolly-in',
        },
        {
          chapterTitle: '',
          variants: [
            '笔墨丹青流淌千年风雅，唐诗宋词至今依然在十四亿中国人的唇齿间熠熠生辉。',
            '那是思想奔涌、文化灿烂的时代，每一句流传千古的诗行都写满自信与豪情。',
          ],
          videoKeywords: ['chinese', 'architecture', 'fog'],
          cameraMotion: 'pan-right',
        },
        {
          chapterTitle: '第二幕 · 匠心奇迹',
          variants: [
            '从都江堰两千年不废的水利奇迹，到活字印刷与精密天文钟，古代中国科技独步天下。',
            '不靠蛮力征服自然，而是顺势而为、巧夺天工，这正是独一无二的东方工程智慧。',
          ],
          dataHighlight: { value: '独步天下', label: '水利、天文、印刷与建筑巅峰' },
          videoKeywords: ['river', 'water', 'mountain'],
          cameraMotion: 'pan-left',
        },
        {
          chapterTitle: '',
          variants: [
            '壮阔江山如画卷展开，无数先贤以铁肩担道义，挺起了中华民族永不屈服的脊梁。',
            '纵使历经风雨沧桑，这片土地总能在关键时刻迸发出惊人的凝聚力与创造力。',
          ],
          videoKeywords: ['clouds', 'forest', 'lake'],
          cameraMotion: 'dolly-out',
        },
        {
          chapterTitle: '第三幕 · 薪火相传',
          variants: [
            '历史从未真正远去，它早已化作精神基因，流淌在今日每一个奋进中国人的血脉中。',
            '从古都长安的万盏宫灯，到今日璀璨的现代中国，伟大复兴的火炬生生不息。',
          ],
          dataHighlight: { value: '薪火不灭', label: '铭记来时辉煌，照亮星辰未来' },
          videoKeywords: ['sunset', 'china', 'night'],
          cameraMotion: 'crane-up',
        },
        {
          chapterTitle: '',
          variants: [
            '知道我们从怎样辉煌的文明走来，便对即将迎来的时代充满不可动摇的信心。',
            '文化自信不是空洞的口号，而是五千年真实历史赋予我们的底气与光芒。',
          ],
          videoKeywords: ['lantern', 'fire', 'sky'],
          cameraMotion: 'dramatic-zoom',
        },
      ],
    };
  }

  // 方向一：欧美日韩深观察（按日本韩国 / 欧洲 / 美国细分）
  if (/日本|东京|韩国|财阀|生育率|造假/.test(t)) {
    return {
      englishTitle: 'EAST ASIA REALITY CHECK · REPORT',
      coverSubtitle: '撕开滤镜 · 日韩产业与社会困局深剖',
      tags: ['日韩观察', '国际深观察', '财阀经济', '清醒看世界', '正能量'],
      hooks: [
        '被吹捧了数十年的日韩完美滤镜，正在制造造假与财阀内卷的现实面前彻底碎裂。',
        '从失落三十年到全球最低生育率，这组冰冷数据揭开日韩繁华霓虹背后的真相。',
        '老牌巨头接连低头鞠躬造假，年轻人逃离内卷，日韩模式为何走入死胡同？',
      ],
      outros: [
        '点个关注，每天用真实事实和数据，带你清醒看世界！',
        '看清外部困局，更懂自主发展与实干兴邦的可贵，点赞转发！',
        '关注我，下一期继续用硬核数据拆解全球产业变局！',
      ],
      bodyShots: [
        {
          chapterTitle: '第一幕 · 霓虹暗面',
          variants: [
            '夜幕下的东京与首尔霓虹闪烁，可光鲜街头背后却是持续数十年的增长停滞与焦虑。',
            '曾几何时，日韩制造业被包装成不可超越的神话，如今却在新能源与智能时代步步掉队。',
          ],
          dataHighlight: { value: '滤镜破灭', label: '制造转型迟缓与结构性停滞' },
          videoKeywords: ['tokyo', 'night', 'rain'],
          cameraMotion: 'dolly-in',
        },
        {
          chapterTitle: '',
          variants: [
            '从汽车安全测试频频造假，到核心产业被美国强行抽血外迁，所谓的工匠神话早已褪色。',
            '当躬匠精神变成一次次标准化的鞠躬道歉，失去创新魄力的老牌巨头难挽颓势。',
          ],
          videoKeywords: ['factory', 'industrial', 'street'],
          cameraMotion: 'pan-left',
        },
        {
          chapterTitle: '第二幕 · 财阀高压',
          variants: [
            '少数财阀垄断大半经济命脉，高房价与窒息式内卷让无数年轻人彻底看不到上升通道。',
            '物价飙升、汇率承压、生育率跌破全球冰点，这是缺乏战略自主权必须付出的代价。',
          ],
          dataHighlight: { value: '结构困局', label: '财阀固化与人口老龄化双重夹击' },
          videoKeywords: ['office', 'crowd', 'traffic'],
          cameraMotion: 'pan-right',
        },
        {
          chapterTitle: '',
          variants: [
            '产业命脉受制于外部金融霸权，一旦风向变化，几十年积累的财富便被轻易收割。',
            '没有独立完整的战略纵深，再辉煌的短期奇迹也难以抵御时代浪潮的剧烈冲击。',
          ],
          videoKeywords: ['building', 'city', 'clouds'],
          cameraMotion: 'dolly-out',
        },
        {
          chapterTitle: '第三幕 · 东升西降',
          variants: [
            '反观中国，新能源汽车、光伏、造船与开源 AI 全面突围，正在重塑整个东亚产业版图。',
            '历史从不同情守旧者，谁拥抱实体创新与产业升级，谁就能握住未来数十年的主动权。',
          ],
          dataHighlight: { value: '高下立判', label: '独立自主全产业链的战略优势' },
          videoKeywords: ['china', 'train', 'bridge'],
          cameraMotion: 'crane-up',
        },
        {
          chapterTitle: '',
          variants: [
            '看清邻国走过的弯路，才更明白坚持自主创新、反垄断促公平有多么远见卓识。',
            '放下盲目滤镜，清醒客观地看世界，脚踏实地走好中国自己的现代化道路。',
          ],
          videoKeywords: ['sunrise', 'city', 'china'],
          cameraMotion: 'dramatic-zoom',
        },
      ],
    };
  }

  if (/欧洲|德国|法国|英国|能源|外迁/.test(t)) {
    return {
      englishTitle: 'EUROPE INDUSTRIAL CRISIS · REPORT',
      coverSubtitle: '去工业化警钟 · 欧洲制造引擎为何熄火',
      tags: ['欧洲观察', '国际深观察', '能源危机', '清醒看世界', '正能量'],
      hooks: [
        '失去廉价能源的百年欧洲工业强国，正眼睁睁看着昔日骄傲的汽车与化工巨头接连关厂。',
        '战略自主权旁落到底有多痛？看看如今工厂外迁、电价飙升的欧洲就全明白了。',
        '曾经代表全球最高工业水准的老牌欧洲，为什么正在陷入史无前例的去工业化泥潭？',
      ],
      outros: [
        '点个关注，每天用真实事实与数据，带你清醒看世界！',
        '把能源与制造牢牢握在自己手里，点赞转发让更多人看懂大局！',
        '关注我，持续深度拆解全球产业格局演变！',
      ],
      bodyShots: [
        {
          chapterTitle: '第一幕 · 能源失守',
          variants: [
            '阴沉雨幕下的欧洲老城依旧典雅，可支撑百年繁荣的工业引擎却正在悄然熄火。',
            '当廉价稳定的管道能源被彻底切断，高企的工业电价成了压垮欧洲制造的第一根稻草。',
          ],
          dataHighlight: { value: '能源失守', label: '工业成本飙升触发巨头外迁潮' },
          videoKeywords: ['london', 'rain', 'clouds'],
          cameraMotion: 'dolly-in',
        },
        {
          chapterTitle: '',
          variants: [
            '德国百年化工与老牌车企相继宣布裁员关厂，把最核心的产能大举迁往海外。',
            '资本从来用脚投票，当本土成本失去竞争力，再深厚的工业底蕴也挡不住空心化。',
          ],
          videoKeywords: ['factory', 'industrial', 'night'],
          cameraMotion: 'pan-left',
        },
        {
          chapterTitle: '第二幕 · 内耗僵化',
          variants: [
            '一边是街头接连不断的通胀抗议与财政赤字，一边是议会里没完没了的政治扯皮。',
            '既失去了独立外交决断，又错失了新能源与人工智能的产业窗口，困境愈发难解。',
          ],
          dataHighlight: { value: '去工业化', label: '错失新能源与智能时代转型窗口' },
          videoKeywords: ['street', 'traffic', 'city'],
          cameraMotion: 'pan-right',
        },
        {
          chapterTitle: '',
          variants: [
            '高福利依赖的是强劲实体产业输血，一旦制造业根基动摇，昔日童话便难以为继。',
            '盲目追随他人地缘博弈，最终却要由本国普通民众和百年企业买下最昂贵的账单。',
          ],
          videoKeywords: ['office', 'building', 'money'],
          cameraMotion: 'dolly-out',
        },
        {
          chapterTitle: '第三幕 · 镜鉴中国',
          variants: [
            '反观中国，提前二十年重仓光伏、风电、特高压与新能源车，把能源饭碗端得稳稳当当。',
            '完整产业链叠加绿电自主，让中国在动荡的全球局势中成为最稳固的制造压舱石。',
          ],
          dataHighlight: { value: '能源自主', label: '中国绿电与完整工业体系的底气' },
          videoKeywords: ['solar', 'china', 'bridge'],
          cameraMotion: 'crane-up',
        },
        {
          chapterTitle: '',
          variants: [
            '欧洲的深刻教训提醒我们：独立自主与实体制造业，永远是大国安身立命的根本。',
            '看清世界真实运转的底层逻辑，才会更加珍惜脚下这片踏实奋进的热土。',
          ],
          videoKeywords: ['china', 'sunrise', 'aerial'],
          cameraMotion: 'dramatic-zoom',
        },
      ],
    };
  }

  // 默认欧美深度观察：美国基建 / 铁锈带 / 金融空心化
  return {
    englishTitle: 'GLOBAL REALITY CHECK · SPECIAL REPORT',
    coverSubtitle: '数据揭秘 · 撕开欧美基建与制造滤镜',
    tags: ['国际深观察', '深度剖析', '清醒看世界', '实干兴邦', '正能量'],
    hooks: [
      '斥资千亿十六年却修不出百公里干线，美国基建烂尾撕开了西方滤镜的最后一角。',
      '华尔街账面屡创新高，实体工厂却接连熄灯，揭开欧美去工业化四十年的昂贵教训。',
      '吹嘘了几十年的发达国家完美神话，在冷冰冰的现实数据面前彻底碎了。',
    ],
    outros: [
      '点个关注，每天用真实事实与数据，带你清醒看世界！',
      '没有对比就没有震撼，点赞转发让更多人看懂实干兴邦的分量！',
      '关注我，持续用硬核数据打破认知信息差！',
    ],
    bodyShots: [
      {
        chapterTitle: '第一幕 · 滤镜碎裂',
        variants: [
          '繁华的曼哈顿摩天楼灯火通明，可几条街之外的老旧基建与铁锈带却早已满目疮痍。',
          '金融资本在华尔街疯狂空转，真正支撑国力的实体制造业与民生工程却一再失血。',
        ],
        dataHighlight: { value: '滤镜破灭', label: '金融空转吞噬百年实体制造根基' },
        videoKeywords: ['new-york', 'night', 'traffic'],
        cameraMotion: 'dolly-in',
      },
      {
        chapterTitle: '',
        variants: [
          '曾经轰鸣的钢铁厂与汽车城化作沉寂废墟，四十年去工业化留下了难以愈合的伤疤。',
          '当资本发现炒股比建厂来钱更快，完整的工业链与熟练技术工人便在悄然间流失殆尽。',
        ],
        videoKeywords: ['factory', 'industrial', 'rain'],
        cameraMotion: 'pan-left',
      },
      {
        chapterTitle: '第二幕 · 利益扯皮',
        variants: [
          '一条高铁预算从三百亿滚到上千亿，工期拖了十六年，工地上却只剩孤独水泥柱。',
          '巨额拨款全流进了律师、咨询公司与游说利益集团，唯独落不到真正修路建桥的实处。',
        ],
        dataHighlight: { value: '预算翻4倍', label: '资本扯皮与治理低效的真实缩影' },
        videoKeywords: ['construction', 'street', 'work'],
        cameraMotion: 'pan-right',
      },
      {
        chapterTitle: '',
        variants: [
          '党争撕裂让每一项长远规划沦为选举筹码，今天上马、明天推翻，白白耗尽黄金光阴。',
          '再印再多纸币，也变不出消失的供应链，更修不好千疮百孔的百年老旧铁轨与电网。',
        ],
        videoKeywords: ['money', 'office', 'building'],
        cameraMotion: 'dolly-out',
      },
      {
        chapterTitle: '第三幕 · 对比惊心',
        variants: [
          '同样十几年光阴，中国却脚踏实地修通四万五千公里高铁，建起全球最完整现代工业。',
          '一边原地内耗空转，一边埋头实干建起超级工程，两种道路的高下早已一目了然。',
        ],
        dataHighlight: { value: '高下立判', label: '脱虚向实 vs 金融空心化的历史分水岭' },
        videoKeywords: ['train', 'china', 'bridge'],
        cameraMotion: 'crane-up',
      },
      {
        chapterTitle: '',
        variants: [
          '看清外部世界的真实困境，不是为了盲目嘲讽，而是更懂实干兴邦与脚踏实地的珍贵。',
          '打破盲目崇拜的滤镜，客观清醒看世界，才能更加坚定地走好中国自己的崛起之路。',
        ],
        videoKeywords: ['china', 'city', 'sunrise'],
        cameraMotion: 'dramatic-zoom',
      },
    ],
  };
}

function inferCompareData(topic: string, pillar: PillarId): CompareDataSpec {
  const t = topic;
  if (pillar === 'west-insight') {
    if (/高铁|加州|基建|铁路/.test(t)) {
      return {
        beforeValue: '$330亿',
        beforeLabel: '2008 最初预算',
        afterValue: '$1280亿',
        afterLabel: '16年烂尾飙升',
        trend: 'down',
      };
    }
    if (/日本|东京|造假|车企/.test(t)) {
      return {
        beforeValue: '全球第一',
        beforeLabel: '昔日制造神话',
        afterValue: '连环造假',
        afterLabel: '失落三十年现实',
        trend: 'down',
      };
    }
    if (/韩国|财阀|生育率/.test(t)) {
      return {
        beforeValue: '2.10',
        beforeLabel: '人口世代更替线',
        afterValue: '0.72',
        afterLabel: '全球最低生育率',
        trend: 'down',
      };
    }
    if (/欧洲|德国|能源|外迁|大众|奥迪/.test(t)) {
      return {
        beforeValue: '工业引擎',
        beforeLabel: '廉价能源黄金期',
        afterValue: '关厂裁员',
        afterLabel: '工业外迁阵痛潮',
        trend: 'down',
      };
    }
    return {
      beforeValue: '制造占比 28%',
      beforeLabel: '昔日工业鼎盛期',
      afterValue: '不足 11%',
      afterLabel: '金融空转去工业化',
      trend: 'down',
    };
  }

  if (pillar === 'huaxia-history') {
    if (/郑和|西洋|宝船/.test(t)) {
      return {
        beforeValue: '领先 87年',
        beforeLabel: '早于哥伦布远航',
        afterValue: '200+ 巨舰',
        afterLabel: '七下西洋和平盛举',
        trend: 'up',
      };
    }
    if (/都江堰|水利/.test(t)) {
      return {
        beforeValue: '2280年',
        beforeLabel: '持续运转至今',
        afterValue: '1100万亩',
        afterLabel: '润泽天府良田',
        trend: 'up',
      };
    }
    if (/北宋|开封|交子|科技/.test(t)) {
      return {
        beforeValue: '领先 600年',
        beforeLabel: '世界最早纸币交子',
        afterValue: '三大发明',
        afterLabel: '点亮人类文明巅峰',
        trend: 'up',
      };
    }
    return {
      beforeValue: '108坊',
      beforeLabel: '百万人口东方不夜城',
      afterValue: '5000年',
      afterLabel: '绵延不绝华夏文明',
      trend: 'up',
    };
  }

  // china-tech
  if (/高铁|大桥|基建|复兴号/.test(t)) {
    return {
      beforeValue: '0 公里',
      beforeLabel: '20年前从零起步',
      afterValue: '4.5万公里',
      afterLabel: '稳居全球三分之二',
      trend: 'up',
    };
  }
  if (/AI|大模型|芯片|算力|机器人|量子/.test(t)) {
    return {
      beforeValue: '算力封锁',
      beforeLabel: '西方闭源高墙围堵',
      afterValue: '开源领跑',
      afterLabel: '10倍效率改写格局',
      trend: 'up',
    };
  }
  if (/新能源|光伏|风电|电池|汽车/.test(t)) {
    return {
      beforeValue: '成本降 90%',
      beforeLabel: '全产业链技术攻坚',
      afterValue: '全球 70%+',
      afterLabel: '掌控绿电核心产能',
      trend: 'up',
    };
  }
  return {
    beforeValue: '拒之门外',
    beforeLabel: '曾被排除空间站外',
    afterValue: '世界首次',
    afterLabel: '天宫巡天 · 月背采样',
    trend: 'up',
  };
}

/**
 * 为 8 镜头自动编排 3~4 次强反差电影级转折高光（并按批次轮换特效组合，杜绝审美疲劳）
 */
function applyCinemaTwistChoreography(
  rawScenes: SceneItem[],
  topic: string,
  pillar: PillarId,
  batchNumber: number
): SceneItem[] {
  const b = Math.max(0, batchNumber - 1);
  const compareData = inferCompareData(topic, pillar);

  interface TwistPlan {
    openingMood: SceneMoodShift;
    openingHeadline: string;
    twist1: { effect: TwistEffectType; label: string; headline: string; mood: SceneMoodShift };
    twist2: { effect: TwistEffectType; label: string; headline: string; mood: SceneMoodShift };
    twist3: { effect: TwistEffectType; label: string; headline: string; mood: SceneMoodShift };
  }

  const pillarPlans: Record<PillarId, TwistPlan[]> = {
    'west-insight': [
      {
        openingMood: 'warm-illusion',
        openingHeadline: '繁华滤镜之下',
        twist1: { effect: 'glitch-rip', label: '滤镜撕裂', headline: '真相骤然反转', mood: 'cold-reality' },
        twist2: { effect: 'split-slam', label: '冰冷对比', headline: '数据触目惊心', mood: 'cold-reality' },
        twist3: { effect: 'shatter-reveal', label: '东升西降', headline: '高下立判', mood: 'climax-burn' },
      },
      {
        openingMood: 'warm-illusion',
        openingHeadline: '神话正在崩塌',
        twist1: { effect: 'shatter-reveal', label: '深度剖解', headline: '撕开完美假象', mood: 'cold-reality' },
        twist2: { effect: 'glitch-rip', label: '残酷现实', headline: '去工业化代价', mood: 'cold-reality' },
        twist3: { effect: 'hyper-warp', label: '清醒镜鉴', headline: '实干方能兴邦', mood: 'climax-burn' },
      },
    ],
    'huaxia-history': [
      {
        openingMood: 'epic-gold',
        openingHeadline: '梦回千年盛世',
        twist1: { effect: 'ink-bleed', label: '水墨展卷', headline: '东方文明巅峰', mood: 'epic-gold' },
        twist2: { effect: 'golden-portal', label: '时空穿越', headline: '领先世界百年', mood: 'climax-burn' },
        twist3: { effect: 'shatter-reveal', label: '薪火相传', headline: '五千年风骨', mood: 'epic-gold' },
      },
      {
        openingMood: 'epic-gold',
        openingHeadline: '穿越华夏星河',
        twist1: { effect: 'golden-portal', label: '历史长河', headline: '何以震撼万国', mood: 'epic-gold' },
        twist2: { effect: 'ink-bleed', label: '匠心奇迹', headline: '巧夺天工智慧', mood: 'climax-burn' },
        twist3: { effect: 'split-slam', label: '古今辉映', headline: '复兴正当时', mood: 'climax-burn' },
      },
    ],
    'china-tech': [
      {
        openingMood: 'cyber-surge',
        openingHeadline: '打破封锁高墙',
        twist1: { effect: 'hologram-scan', label: '蓝图实体化', headline: '硬核自主突破', mood: 'cyber-surge' },
        twist2: { effect: 'hyper-warp', label: '极限跃迁', headline: '中国速度领跑', mood: 'climax-burn' },
        twist3: { effect: 'shatter-reveal', label: '大国重器', headline: '星辰大海启航', mood: 'climax-burn' },
      },
      {
        openingMood: 'cold-reality',
        openingHeadline: '曾被全面围堵',
        twist1: { effect: 'glitch-rip', label: '破壁反超', headline: '封锁彻底失效', mood: 'cyber-surge' },
        twist2: { effect: 'split-slam', label: '维度碾压', headline: '全栈自主领跑', mood: 'cyber-surge' },
        twist3: { effect: 'hyper-warp', label: '巅峰爆发', headline: '中国智造时代', mood: 'climax-burn' },
      },
    ],
  };

  const plans = pillarPlans[pillar] ?? pillarPlans['china-tech'];
  const plan = plans[b % plans.length];

  return rawScenes.map((scene, idx) => {
    if (idx === 0) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? 'smooth-cut',
        moodShift: scene.moodShift ?? plan.openingMood,
        impactHeadline: scene.impactHeadline ?? plan.openingHeadline,
      };
    }
    if (idx === 1) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? 'smooth-cut',
        moodShift: scene.moodShift ?? plan.openingMood,
      };
    }
    if (idx === 2) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? plan.twist1.effect,
        twistLabel: scene.twistLabel ?? plan.twist1.label,
        impactHeadline: scene.impactHeadline ?? plan.twist1.headline,
        moodShift: scene.moodShift ?? plan.twist1.mood,
        beatDropSilence: scene.beatDropSilence ?? false,
      };
    }
    if (idx === 3) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? 'smooth-cut',
        moodShift: scene.moodShift ?? plan.twist1.mood,
      };
    }
    if (idx === 4) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? plan.twist2.effect,
        twistLabel: scene.twistLabel ?? plan.twist2.label,
        impactHeadline: scene.impactHeadline ?? plan.twist2.headline,
        moodShift: scene.moodShift ?? plan.twist2.mood,
        beatDropSilence: scene.beatDropSilence ?? true,
        compareData: scene.compareData ?? compareData,
      };
    }
    if (idx === 5) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? 'smooth-cut',
        moodShift: scene.moodShift ?? plan.twist2.mood,
      };
    }
    if (idx === 6) {
      return {
        ...scene,
        twistEffect: scene.twistEffect ?? plan.twist3.effect,
        twistLabel: scene.twistLabel ?? plan.twist3.label,
        impactHeadline: scene.impactHeadline ?? plan.twist3.headline,
        moodShift: scene.moodShift ?? plan.twist3.mood,
        beatDropSilence: scene.beatDropSilence ?? true,
      };
    }
    return {
      ...scene,
      twistEffect: scene.twistEffect ?? 'smooth-cut',
      moodShift: scene.moodShift ?? plan.twist3.mood,
    };
  });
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
 * 为三大赛道及细分题材生成百万粉头部大 V 级结构化信息可视化数据包（绝非空洞占位词）
 */
function buildEditorialTopicKit(topic: string, pillar: PillarId): EditorialTopicKit {
  const t = topic;

  if (pillar === 'west-insight') {
    if (/高铁|加州|基建|铁路/.test(t)) {
      return {
        sourceNote: '数据参考：加州高铁管理局历年预算报告 · 深度产业观察',
        mapRoute: {
          regionLabel: '美国加州高铁规划廊道 · 16 年烂尾追踪',
          nodes: [
            { name: '旧金山', x: 18, y: 24, tag: '规划起点' },
            { name: '默塞德', x: 42, y: 46, tag: '仅建零散桥墩' },
            { name: '贝克斯菲尔德', x: 64, y: 66, tag: '预算翻近 4 倍' },
            { name: '洛杉矶', x: 82, y: 82, tag: '通车遥遥无期' },
          ],
        },
        bars: [
          { label: '2008 预算', value: 330, display: '$330亿' },
          { label: '2016 估算', value: 640, display: '$640亿' },
          { label: '2022 估算', value: 1050, display: '$1050亿' },
          { label: '最新飙升', value: 1280, display: '$1280亿', highlight: true },
        ],
        milestones: [
          { year: '2008', title: '法案高调立项', detail: '承诺 2020 年通车，总预算 330 亿美元' },
          { year: '2015', title: '征地与诉讼拉锯', detail: '土地与环保扯皮，工期首次大幅推迟' },
          { year: '2019', title: '干线被迫缩水', detail: '资金链告急，改为仅修建中央谷地孤段' },
          { year: '2026', title: '十六年仍未通车', detail: '累计投入巨资却未铺出一公里商用铁轨' },
        ],
        versus: {
          leftTitle: '欧美基建内耗模式',
          rightTitle: '中国超级基建实干',
          rows: [
            { metric: '16年高铁里程', left: '0 公里通车', right: '4.5万公里贯通' },
            { metric: '预算控制力', left: '飙升近 4 倍', right: '全产业链降本增效' },
            { metric: '决策执行力', left: '党争诉讼拉锯', right: '逢山开路一张蓝图' },
          ],
        },
        specs: [
          { label: '预算失控膨胀率', value: '+288%', percent: 94 },
          { label: '咨询与法务内耗占比', value: '偏高失衡', percent: 82 },
          { label: '实体制造业空心化指数', value: '持续走低', percent: 78 },
        ],
      };
    }

    if (/日本|东京|韩国|财阀|生育率|造假/.test(t)) {
      return {
        sourceNote: '数据参考：日韩公开宏观统计与产业年报 · 深度观察',
        mapRoute: {
          regionLabel: '东亚产业格局变迁 · 日韩制造与财阀困局',
          nodes: [
            { name: '东京工业带', x: 76, y: 34, tag: '车企造假风波' },
            { name: '大阪关西', x: 64, y: 54, tag: '老龄化承压' },
            { name: '首尔都市圈', x: 46, y: 40, tag: '财阀高度集中' },
            { name: '中国长三角', x: 24, y: 66, tag: '新能源全面反超' },
          ],
        },
        bars: [
          { label: '1995 巅峰', value: 100, display: '全球领跑' },
          { label: '2008 转折', value: 78, display: '增长放缓' },
          { label: '2018 掉队', value: 54, display: '转型迟缓' },
          { label: '2026 现实', value: 38, display: '份额承压', highlight: true },
        ],
        milestones: [
          { year: '1990s', title: '泡沫破裂与广场协议', detail: '金融被动收割，开启漫长停滞周期' },
          { year: '2010s', title: '质检造假频发', detail: '高田、神户制钢与多家车企滤镜碎裂' },
          { year: '2022', title: '错失电动化窗口', detail: '固守燃油与旧生态，全球出口格局反转' },
          { year: '2026', title: '结构性内卷加剧', detail: '通胀、汇率承压与低生育率三重夹击' },
        ],
        versus: {
          leftTitle: '日韩固化模式痛点',
          rightTitle: '中国独立自主优势',
          rows: [
            { metric: '战略自主权', left: '产业受外部牵制', right: '完整独立工业体系' },
            { metric: '创新迭代力', left: '老牌财阀路径依赖', right: '新能源与 AI 全面突围' },
            { metric: '发展纵深', left: '人口市场空间受限', right: '14亿超大规模内需' },
          ],
        },
        specs: [
          { label: '五大财阀核心经济占比', value: '超 50%', percent: 86 },
          { label: '传统燃油技术路径依赖', value: '转型滞后', percent: 79 },
          { label: '青年上升通道承压度', value: '高位预警', percent: 91 },
        ],
      };
    }

    if (/欧洲|德国|法国|英国|能源|外迁|大众|奥迪/.test(t)) {
      return {
        sourceNote: '数据参考：欧洲工业与能源成本统计 · 国际深观察',
        mapRoute: {
          regionLabel: '欧洲能源命脉与百年工业外迁路线',
          nodes: [
            { name: '德国鲁尔区', x: 46, y: 36, tag: '化工车企裁员' },
            { name: '法兰克福', x: 54, y: 52, tag: '工业电价高企' },
            { name: '伦敦金融城', x: 26, y: 32, tag: '基建老化承压' },
            { name: '海外转移地', x: 78, y: 74, tag: '产能持续流失' },
          ],
        },
        bars: [
          { label: '2019 电价', value: 100, display: '基准 1.0x' },
          { label: '2021 抬升', value: 155, display: '1.55x' },
          { label: '2023 飙升', value: 245, display: '2.45x' },
          { label: '高成本常态', value: 215, display: '2.15x', highlight: true },
        ],
        milestones: [
          { year: '2018', title: '欧洲制造黄金尾声', detail: '廉价稳定管道能源支撑百年工业竞争力' },
          { year: '2022', title: '能源通道骤断', detail: '工业电价与天然气成本成倍暴涨' },
          { year: '2024', title: '百年巨头关厂裁员', detail: '化工与老牌车企相继收缩本土产能' },
          { year: '2026', title: '去工业化警钟长鸣', detail: '丧失能源自主权换来沉重转型阵痛' },
        ],
        versus: {
          leftTitle: '欧洲能源失守困局',
          rightTitle: '中国绿电自主布局',
          rows: [
            { metric: '工业能源成本', left: '外部依赖剧烈飙升', right: '光伏风电特高压稳供' },
            { metric: '汽车电动化', left: '电池供应链受制', right: '全栈三电全球领跑' },
            { metric: '制造业底座', left: '产能加速外迁', right: '全球最稳压舱石' },
          ],
        },
        specs: [
          { label: '工业能源外部依赖度', value: '高位风险', percent: 88 },
          { label: '传统车企电动转型压力', value: '剧烈承压', percent: 84 },
          { label: '本土制造业留存率', value: '持续下滑', percent: 62 },
        ],
      };
    }

    return {
      sourceNote: '数据参考：欧美宏观制造与金融结构公开报告',
      mapRoute: {
        regionLabel: '北美铁锈带与金融空心化地理剖面',
        nodes: [
          { name: '底特律', x: 38, y: 34, tag: '昔日汽车之都' },
          { name: '匹兹堡', x: 56, y: 48, tag: '钢铁产线熄灯' },
          { name: '华尔街', x: 76, y: 38, tag: '金融资本空转' },
          { name: '旧金山湾', x: 18, y: 58, tag: '财富高度撕裂' },
        ],
      },
      bars: [
        { label: '1970 制造', value: 28, display: '28% GDP' },
        { label: '1990 回落', value: 19, display: '19% GDP' },
        { label: '2010 下滑', value: 13, display: '13% GDP' },
        { label: '如今占比', value: 10.5, display: '不足11%', highlight: true },
      ],
      milestones: [
        { year: '1980s', title: '金融自由化转向', detail: '资本追逐短期回报，实体工厂开始外迁' },
        { year: '2008', title: '次贷危机爆发', detail: '虚拟金融反噬实体经济与中产财富' },
        { year: '2020', title: '供应链脆弱暴露', detail: '基础工业品与关键零部件严重依赖外部' },
        { year: '2026', title: '美债高企内耗加剧', detail: '脱实向虚四十年留下的结构性难题' },
      ],
      versus: {
        leftTitle: '金融空转模式',
        rightTitle: '脱虚向实中国路',
        rows: [
          { metric: '实体制造占比', left: '跌破 11% 警线', right: '全门类全球第一' },
          { metric: '基础设施更新', left: '老旧电网铁轨频发', right: '高铁桥梁特高压领跑' },
          { metric: '发展红利分配', left: '资本高度集中撕裂', right: '实干兴邦普惠民生' },
        ],
      },
      specs: [
        { label: '制造业占 GDP 萎缩幅', value: '-62%', percent: 89 },
        { label: '公共基建老龄化率', value: '超 45%', percent: 81 },
        { label: '债务付息财政压力', value: '历史新高', percent: 95 },
      ],
    };
  }

  if (pillar === 'huaxia-history') {
    if (/考古|遗址|城址|商代|夏商|西周|三星堆|出土|文物|大辛庄|青铜|建城史/.test(t)) {
      const f = extractTopicFacts(topic, '');
      const city = f.places[0] || '济南';
      const refSite = f.places[1] || '大辛庄遗址';
      const dist = f.primaryMetric || '5公里';
      return {
        sourceNote: `史料与考古参考：${city}文物考古最新公报 · 华夏文明溯源`,
        mapRoute: {
          regionLabel: `${city}商代城址与${refSite}空间考古关联图`,
          nodes: [
            { name: `${city}新发现城址`, x: 26, y: 36, tag: '重磅商代城垣' },
            { name: `${refSite}`, x: 52, y: 44, tag: `相距仅 ${dist}` },
            { name: '齐鲁文化走廊', x: 74, y: 58, tag: '商代东方重镇群' },
            { name: '中原殷墟王畿', x: 24, y: 74, tag: '礼制文脉一脉相承' },
          ],
        },
        bars: [
          { label: '空间距离', value: 25, display: `仅${dist}` },
          { label: '历史跨度', value: 75, display: '3000年+' },
          { label: '城址体系', value: 90, display: '东方重镇' },
          { label: '文明实证', value: 100, display: '改写建城史', highlight: true },
        ],
        milestones: [
          { year: '商代中晚期', title: '东方重镇营建', detail: `${city}一带已形成严密城垣与聚落中心` },
          { year: '百年考古', title: `${refSite}奠定坐标`, detail: '证实商王朝经略东方的核心政治军事支点' },
          { year: '最新突破', title: `距${refSite}${dist}再现城址`, detail: '补齐区域城市群格局与建城史关键实证' },
          { year: '当代意义', title: '五千年文明实证链', detail: '地下实物与传世文献相互印证文化自信' },
        ],
        versus: {
          leftTitle: '此前历史认知空白',
          rightTitle: '本次考古重磅实证',
          rows: [
            { metric: '城市聚落形态', left: '单点遗址推演', right: `距${dist}双城联动呼应` },
            { metric: '建城史时间轴', left: '文献记载简略', right: '三千年前城垣实物确证' },
            { metric: '文明格局印证', left: '边缘区域猜测', right: '商代东方核心枢纽实锤' },
          ],
        },
        specs: [
          { label: `${city}早期建城史实证完整度`, value: '重大突破', percent: 96 },
          { label: `与${refSite}空间聚落关联度`, value: `仅隔 ${dist}`, percent: 94 },
          { label: '中华早期礼制文明连续性', value: '三千余年+', percent: 100 },
        ],
      };
    }

    if (/郑和|西洋|丝绸|河西|张骞|大明/.test(t)) {
      return {
        sourceNote: '史料参考：《明史》《汉书》与海上丝路考古纪实',
        mapRoute: {
          regionLabel: '万里丝路与大明宝船和平远航图',
          nodes: [
            { name: '长安 / 南京', x: 78, y: 34, tag: '文明启航枢纽' },
            { name: '河西 / 泉州', x: 60, y: 48, tag: '丝路咽喉大港' },
            { name: '西域 / 满剌加', x: 40, y: 60, tag: '商贸文化交汇' },
            { name: '天方 / 东非', x: 18, y: 74, tag: '万里和平互鉴' },
          ],
        },
        bars: [
          { label: '宝船规模', value: 200, display: '200+巨舰' },
          { label: '随行船员', value: 278, display: '2.78万人' },
          { label: '远航次数', value: 70, display: '七下西洋' },
          { label: '领先西方', value: 87, display: '早87年', highlight: true },
        ],
        milestones: [
          { year: '前138年', title: '张骞凿空西域', detail: '十三载风沙持节不失，打通陆上丝路动脉' },
          { year: '盛唐', title: '河西走廊万国通商', detail: '丝绸瓷器与东方文明远播欧亚大陆' },
          { year: '1405', title: '郑和首航下西洋', detail: '世界最庞大远洋舰队扬帆起航' },
          { year: '今日', title: '丝路精神薪火相传', detail: '千年和平互鉴基因融入当代开放格局' },
        ],
        versus: {
          leftTitle: '西方大航海殖民逻辑',
          rightTitle: '中华丝路和合气象',
          rows: [
            { metric: '船队携带之物', left: '火炮与殖民契约', right: '丝绸瓷器与历法' },
            { metric: '航海科技水准', left: '百吨级帆船', right: '水密隔舱巨型宝船' },
            { metric: '历史文明遗产', left: '掠夺与冲突伤痕', right: '厚往薄来和平共赢' },
          ],
        },
        specs: [
          { label: '造船与水密隔舱技术', value: '领先百年', percent: 96 },
          { label: '牵星过洋天文导航精度', value: '世界巅峰', percent: 93 },
          { label: '跨越海域与邦交广度', value: '30余国', percent: 90 },
        ],
      };
    }

    return {
      sourceNote: '史料参考：《资治通鉴》与国家文物考古研究成果',
      mapRoute: {
        regionLabel: '辉煌华夏文明核心地理轴线',
        nodes: [
          { name: '长安 / 洛阳', x: 48, y: 40, tag: '盛世百坊都城' },
          { name: '开封汴京', x: 64, y: 44, tag: '北宋科技巅峰' },
          { name: '蜀地都江堰', x: 30, y: 66, tag: '两千年水利奇迹' },
          { name: '江南运河带', x: 76, y: 64, tag: '人文商贸繁华' },
        ],
      },
      bars: [
        { label: '都江堰', value: 228, display: '2280年' },
        { label: '大唐长安', value: 108, display: '108坊' },
        { label: '北宋交子', value: 600, display: '早600年' },
        { label: '华夏文明', value: 500, display: '5000年', highlight: true },
      ],
      milestones: [
        { year: '前256年', title: '都江堰治水奇迹', detail: '不筑拦河大坝，润泽天府两千余载' },
        { year: '盛唐', title: '百万人口东方不夜城', detail: '万国衣冠拜冕旒，包容自信的巅峰气象' },
        { year: '北宋', title: '古代科技与金融高峰', detail: '活字印刷、水运仪象台与交子领跑世界' },
        { year: '明清至今', title: '榫卯故宫与五千年文脉', detail: '人类唯一绵延未断的伟大文明薪火' },
      ],
      versus: {
        leftTitle: '同时代世界格局',
        rightTitle: '华夏先贤巅峰造诣',
        rows: [
          { metric: '城市规划水准', left: '数万人中世纪城堡', right: '百万人口棋盘长安' },
          { metric: '科技发明精度', left: '尚在缓慢萌芽', right: '印刷天文水利独步天下' },
          { metric: '文明延续力', left: '多次断裂更迭', right: '五千年文字文脉一脉相承' },
        ],
      },
      specs: [
        { label: '古代水利与建筑智慧', value: '巧夺天工', percent: 97 },
        { label: '典籍诗词文化辐射力', value: '影响东亚', percent: 95 },
        { label: '中华文明历史连续性', value: '5000年+', percent: 100 },
      ],
    };
  }

  // china-tech: 优先匹配「绿电直连 / 新能源并网 / 风电光伏电站 / 储能 / MW / GW」
  if (
    /绿电|并网|负荷|MW|GW|千瓦|发电|电站|电网|储能|特高压|风电|光伏|新能源/.test(t) &&
    !/汽车|智驾|比亚迪/.test(t)
  ) {
    const f = extractTopicFacts(topic, '');
    const pCity = f.places[0] || '鄂尔多斯';
    const pSite = f.places[1] || pCity;
    const cap = f.primaryMetric || '1050MW';
    const capNum = parseFloat(cap.replace(/[^0-9.]/g, '')) || 1050;
    const org = f.org || '中国能源央企';
    return {
      sourceNote: `数据参考：${org}${pCity}项目核准公告 · 新型电力系统深度拆解`,
      mapRoute: {
        regionLabel: `${pCity}${pSite !== pCity ? `·${pSite}` : ''} ${cap} 并网型绿电直连空间拓扑`,
        nodes: [
          { name: `${pSite}风光基地`, x: 18, y: 26, tag: `配置 ${cap} 绿电` },
          { name: '绿电直连专线', x: 44, y: 46, tag: '就近直供降线损' },
          { name: `${pCity}新增负荷`, x: 68, y: 62, tag: '绿色高载能园区' },
          { name: '国家电网主网', x: 82, y: 80, tag: '柔性并网稳压兜底' },
        ],
      },
      bars: [
        { label: '常规风场', value: 200, display: '200MW' },
        { label: '区域光伏', value: 500, display: '500MW' },
        { label: '大型基地', value: 800, display: '800MW' },
        { label: `${pSite}获批`, value: Math.max(950, capNum), display: cap, highlight: true },
      ],
      milestones: [
        { year: '传统阶段', title: '远距离外送受限', detail: '西部风光弃风弃光与跨省输电通道紧张并存' },
        { year: '政策破冰', title: '绿电直连新机制', detail: '国家鼓励新能源就近直供新增工业负荷与算力中心' },
        { year: '本次获批', title: `${org} ${cap} 落地${pSite}`, detail: '并网型绿电直连迈向吉瓦级商业化标杆规模' },
        { year: '未来格局', title: '零碳实体工业底座', detail: '低成本稳定绿电构筑中国制造业全球核心护城河' },
      ],
      versus: {
        leftTitle: '传统远距供电模式',
        rightTitle: `${pCity}并网型绿电直连`,
        rows: [
          { metric: '绿电消纳路径', left: '长距外送损耗大', right: `${cap} 就近直供高消纳` },
          { metric: '供电稳定性', left: '纯离网波动风险高', right: '专线直连 + 主网柔性兜底' },
          { metric: '产业碳竞争力', left: '绿证溯源链路复杂', right: '物理直连清晰可溯降本增效' },
        ],
      },
      specs: [
        { label: `${pSite}新能源核准装机规模`, value: cap, percent: 96 },
        { label: '新增工业负荷绿电直供匹配度', value: '高比例直连', percent: 92 },
        { label: '大电网并网柔性调峰安全保障', value: '全天候稳供', percent: 98 },
      ],
    };
  }

  // china-tech
  if (/高铁|大桥|基建|复兴号|冻土|铁路/.test(t)) {
    return {
      sourceNote: '数据参考：国家铁路局统计公报与超级工程档案',
      mapRoute: {
        regionLabel: '中国八纵八横高铁超级动脉网络',
        nodes: [
          { name: '京津冀枢纽', x: 64, y: 26, tag: '350km/h 标杆' },
          { name: '长三角集群', x: 76, y: 54, tag: '高密度路网' },
          { name: '云贵超级大桥', x: 36, y: 66, tag: '世界前十高桥' },
          { name: '粤港澳大湾区', x: 64, y: 78, tag: '跨海沉管奇迹' },
        ],
      },
      bars: [
        { label: '2008 起步', value: 6, display: '672公里' },
        { label: '2014 跃升', value: 160, display: '1.6万km' },
        { label: '2020 领跑', value: 380, display: '3.8万km' },
        { label: '如今版图', value: 450, display: '4.5万km', highlight: true },
      ],
      milestones: [
        { year: '2008', title: '京津城际开通', detail: '中国正式迈入时速 350 公里高铁时代' },
        { year: '2017', title: '复兴号完全自主', detail: '核心牵引、制动与列控实现 100% 国产化' },
        { year: '2023', title: '中国标准出海', detail: '雅万高铁通车，中国技术惊艳全球' },
        { year: '2026', title: '4.5万公里绝尘领跑', detail: '占全球高铁总里程超三分之二' },
      ],
      versus: {
        leftTitle: '海外基建推进现状',
        rightTitle: '中国基建硬核速度',
        rows: [
          { metric: '运营总里程', left: '规划拉锯缓慢', right: '4.5 万公里全球第一' },
          { metric: '极端地理攻坚', left: '遇山地冻土停滞', right: '高寒峡谷跨海全通' },
          { metric: '核心技术掌控', left: '供应链碎片化', right: '全产业链 100% 自主' },
        ],
      },
      specs: [
        { label: '全球高铁运营里程占比', value: '> 67%', percent: 94 },
        { label: '复兴号关键系统国产化率', value: '100%', percent: 100 },
        { label: '全天候准点安全运行指数', value: '世界顶尖', percent: 98 },
      ],
    };
  }

  if (/AI|大模型|芯片|算力|机器人|量子|开源/.test(t)) {
    return {
      sourceNote: '数据参考：全球开源 AI 生态榜单与中国硬科技报告',
      mapRoute: {
        regionLabel: '中国东数西算与人工智能算力星网',
        nodes: [
          { name: '西部绿电算力', x: 24, y: 42, tag: '清洁能源底座' },
          { name: '北京研发高地', x: 64, y: 26, tag: '基础算法突破' },
          { name: '杭州/上海开源', x: 76, y: 54, tag: '开源模型领跑' },
          { name: '深圳智能硬件', x: 64, y: 78, tag: '机器人与芯片' },
        ],
      },
      bars: [
        { label: '2022 追赶', value: 35, display: '快速起跑' },
        { label: '2024 破壁', value: 74, display: '开源突围' },
        { label: '2025 并跑', value: 92, display: '架构革新' },
        { label: '2026 领跑', value: 100, display: '全球平权', highlight: true },
      ],
      milestones: [
        { year: '2020', title: '外部算力禁令收紧', detail: '西方高筑芯片与闭源技术高墙' },
        { year: '2023', title: '全栈国产化攻坚', detail: '底层芯片、框架与数据中心同步起势' },
        { year: '2025', title: '开源大模型震撼全球', detail: '以极低训练成本跑出顶级推理性能' },
        { year: '2026', title: '具身智能与普惠落地', detail: '千行百业全面接入自主 AI 生产力' },
      ],
      versus: {
        leftTitle: '西方闭源垄断逻辑',
        rightTitle: '中国开源平权路径',
        rows: [
          { metric: '算力工程效率', left: '暴力堆卡高溢价', right: '极致架构 10x 降本' },
          { metric: '生态开放度', left: '封闭高墙收费', right: '全球开源共同进化' },
          { metric: '产业落地速度', left: '偏向金融估值', right: '深度赋能制造与机器人' },
        ],
      },
      specs: [
        { label: '算法工程效率跃升倍率', value: '10× 突破', percent: 95 },
        { label: '国产开源模型全球影响力', value: '第一梯队', percent: 93 },
        { label: '全栈自主产业协同度', value: '高速成型', percent: 90 },
      ],
    };
  }

  return {
    sourceNote: '数据参考：中国航天工程公报与大国重器公开资料',
    mapRoute: {
      regionLabel: '中国星辰大海与大国重器空间布局',
      nodes: [
        { name: '酒泉 / 文昌', x: 34, y: 68, tag: '重型火箭母港' },
        { name: '400km 天宫', x: 52, y: 46, tag: '全中文空间站' },
        { name: '38万km 月背', x: 76, y: 24, tag: '世界首次采样' },
        { name: '全球北斗网', x: 72, y: 66, tag: '55星厘米定位' },
      ],
    },
    bars: [
      { label: '1970 东方红', value: 25, display: '太空起点' },
      { label: '2003 载人', value: 55, display: '神舟飞天' },
      { label: '2022 天宫', value: 85, display: '独立建站' },
      { label: '月背采样', value: 100, display: '世界首次', highlight: true },
    ],
    milestones: [
      { year: '1999', title: '被拒国际空间站门外', detail: '外部全面封锁，立志走完全自主道路' },
      { year: '2003', title: '神舟五号圆梦飞天', detail: '成为全球第三个独立掌握载人航天国家' },
      { year: '2022', title: '天宫空间站全面建成', detail: '全中文界面独立在轨稳定运营' },
      { year: '2024+', title: '嫦娥月背采样惊艳世界', detail: '完成人类航天史前无古人的深空突破' },
    ],
    versus: {
      leftTitle: '昔日外部封锁预言',
      rightTitle: '中国航天硬核答卷',
      rows: [
        { metric: '空间站归属', left: '被排除在门外', right: '独立建成天宫家园' },
        { metric: '深空探测里程碑', left: '质疑难以企及', right: '世界首次月背采样返回' },
        { metric: '导航时空底座', left: '受制于外部系统', right: '北斗 55 星全球组网' },
      ],
    },
    specs: [
      { label: '航天核心系统国产化率', value: '100%', percent: 100 },
      { label: '轨道测控与发射成功率', value: '世界领先', percent: 98 },
      { label: '深空探测自主创新度', value: '全球领跑', percent: 96 },
    ],
  };
}

/**
 * 为 8 镜头注入百万粉大 V 级全屏 HTML 视觉配置，支持一键在「实拍×奇观混剪」与「100%纯HTML大片」间瞬切！
 */
function attachEditorialSpecs(
  scenes: SceneItem[],
  topic: string,
  pillar: PillarId,
  productionMode: ProductionMode
): SceneItem[] {
  const kit = buildEditorialTopicKit(topic, pillar);
  const shortTopic = makeCleanCoverTitle(topic);

  // 每个镜头都预备好完整的全屏视觉结构；hybrid 模式将 3/5/7 镜设为 HTML 奇观，其余标为 real-footage；
  // pure-html-motion 模式下全部 8 镜均为不同构图的原生 1080p 矢量奇观！
  const pureKindOrder: EditorialVisualKind[] = [
    'editorial-hook',
    'editorial-blueprint',
    'editorial-map',
    'editorial-timeline',
    'editorial-chart',
    'editorial-versus',
    'editorial-blueprint',
    'editorial-hook',
  ];

  const hybridHtmlIndices = new Set([2, 4, 6]); // 镜头 3(地图) / 镜头 5(柱状图或对比) / 镜头 7(时间轴或蓝图)
  const hybridKindByIdx: Record<number, EditorialVisualKind> = {
    2: 'editorial-map',
    4: pillar === 'huaxia-history' ? 'editorial-versus' : 'editorial-chart',
    6: pillar === 'china-tech' ? 'editorial-blueprint' : 'editorial-timeline',
  };

  return scenes.map((scene, idx) => {
    const useHtml = productionMode === 'pure-html-motion' || hybridHtmlIndices.has(idx);
    const kind: EditorialVisualKind = useHtml
      ? productionMode === 'pure-html-motion'
        ? pureKindOrder[idx % pureKindOrder.length]
        : hybridKindByIdx[idx] ?? 'editorial-chart'
      : 'real-footage';

    const kickerMap: Record<EditorialVisualKind, string> = {
      'real-footage': scene.chapterTitle || '纪实影像',
      'editorial-hook': idx === 0 ? '深度专题 · 破题' : '时代结语 · 升华',
      'editorial-map': '空间地理 · 动态推演',
      'editorial-chart': '核心数据 · 趋势拆解',
      'editorial-timeline': '历史纵深 · 关键节点',
      'editorial-versus': '深度对照 · 格局高下',
      'editorial-blueprint':
        pillar === 'huaxia-history'
          ? '典籍卷轴 · 文明密码'
          : pillar === 'china-tech'
          ? '大国重器 · 核心指标'
          : '深度档案 · 结构剖析',
    };

    const editorialSpec: EditorialSceneSpec = {
      kind,
      kicker: kickerMap[kind],
      headline: scene.impactHeadline || scene.chapterTitle || shortTopic,
      subline: scene.dataHighlight ? `${scene.dataHighlight.value} · ${scene.dataHighlight.label}` : scene.narration.slice(0, 26),
      sourceNote: kit.sourceNote,
      mapRoute: kit.mapRoute,
      bars: kit.bars,
      milestones: kit.milestones,
      versus: kit.versus,
      specs: kit.specs,
    };

    return {
      ...scene,
      editorialSpec,
      mediaType: kind === 'real-footage' ? scene.mediaType : 'html',
    };
  });
}

function buildDiverseEightShotStoryboard(
  topic: string,
  summary: string,
  pillar: PillarId,
  visualStyle: VisualStyle,
  productionMode: ProductionMode,
  targetFps: VideoFps,
  voiceId: string,
  batchNumber: number
): VideoStoryboard {
  const id = crypto.randomUUID().slice(0, 12);
  const cleanTitle = topic.trim();
  const effectivePillar = normalizePillarForTopic(cleanTitle, pillar);
  const facts = extractTopicFacts(cleanTitle, summary);
  const shortCover = facts.shortTitle;
  const meta = PILLAR_REGISTRY.find((p) => p.id === effectivePillar) ?? PILLAR_REGISTRY[0];
  const pack = selectSubTrackPack(cleanTitle, effectivePillar, facts);

  const bIdx = Math.max(0, batchNumber - 1);
  let hookNarration = pack.hooks[bIdx % pack.hooks.length];
  // 通用强扣题校验：如果内置钩子未提到新闻的核心词/数字/地名，自动将真实新闻主题前置锚定！
  const hookHasAnchor =
    (facts.primaryMetric && hookNarration.includes(facts.primaryMetric)) ||
    (facts.places[0] && hookNarration.includes(facts.places[0])) ||
    hookNarration.includes(facts.shortTitle.slice(0, 5));
  if (!hookHasAnchor) {
    hookNarration = `${facts.shortTitle}！${hookNarration.slice(0, 32)}`;
  }
  const outroNarration = pack.outros[bIdx % pack.outros.length];

  // 不同批次自动轮换镜头关键词顺序，确保连第一镜的检索维度都完全不同！
  const rotateKeywords = (kws: string[], shift: number): string[] => {
    if (kws.length <= 1) return kws;
    const s = shift % kws.length;
    return [...kws.slice(s), ...kws.slice(0, s)];
  };

  const scenes: SceneItem[] = [
    {
      id: 'shot-1',
      chapterTitle: pack.bodyShots[0].chapterTitle,
      narration: hookNarration,
      subtitleText: hookNarration,
      dataHighlight: pack.bodyShots[0].dataHighlight,
      videoKeywords: rotateKeywords(pack.bodyShots[0].videoKeywords, bIdx),
      imagePrompt: `${cleanTitle} cinematic opening`,
      cameraMotion: pack.bodyShots[0].cameraMotion,
      durationInSeconds: Math.max(3.4, Number((hookNarration.length / 5.2).toFixed(2))),
    },
    ...pack.bodyShots.map((shot, idx) => {
      const text = shot.variants[(bIdx + idx) % shot.variants.length];
      return {
        id: `shot-${idx + 2}`,
        chapterTitle: idx === 0 ? '' : shot.chapterTitle,
        narration: text,
        subtitleText: text,
        dataHighlight: idx === 0 ? undefined : shot.dataHighlight,
        videoKeywords: rotateKeywords(shot.videoKeywords, bIdx + idx),
        imagePrompt: `${cleanTitle} scene ${idx + 2}`,
        cameraMotion: shot.cameraMotion,
        durationInSeconds: Math.max(3.6, Number((text.length / 5.2).toFixed(2))),
      };
    }),
    {
      id: 'shot-8',
      chapterTitle: '',
      narration: outroNarration,
      subtitleText: outroNarration,
      videoKeywords: rotateKeywords(['china', 'city', 'sunset', 'aerial'], bIdx),
      imagePrompt: `${cleanTitle} inspiring closing shot`,
      cameraMotion: 'dolly-out',
      durationInSeconds: Math.max(3.2, Number((outroNarration.length / 5.2).toFixed(2))),
    },
  ];

  const choreographedScenes = attachEditorialSpecs(
    applyCinemaTwistChoreography(scenes, cleanTitle, effectivePillar, batchNumber),
    cleanTitle,
    effectivePillar,
    productionMode
  );

  return {
    id,
    templateId: effectivePillar,
    visualStyle,
    productionMode,
    targetFps,
    title: cleanTitle,
    englishTitle: pack.englishTitle,
    hookText: hookNarration,
    summary: summary || `${cleanTitle}，百万粉头部大 V 级超清深度纪实呈现。`,
    tags: pack.tags,
    coverTitle: shortCover,
    coverSubtitle: pack.coverSubtitle,
    coverBadge: meta.badgeText,
    voiceId,
    bgmMood: effectivePillar,
    batchNumber,
    scenes: choreographedScenes,
  };
}

export async function generateStoryboard(params: {
  topic: string;
  summary?: string;
  templateId: PillarId;
  visualStyle?: VisualStyle;
  productionMode?: ProductionMode;
  targetFps?: VideoFps;
  voiceId?: string;
  batchNumber?: number;
}): Promise<{ storyboard: VideoStoryboard; engine: 'ollama' | 'builtin' }> {
  const settings = store.getSettings();
  const effectivePillar = normalizePillarForTopic(params.topic, params.templateId);
  const meta = PILLAR_REGISTRY.find((p) => p.id === effectivePillar) ?? PILLAR_REGISTRY[0];
  const visualStyle = params.visualStyle ?? meta.defaultStyle;
  const productionMode: ProductionMode = params.productionMode ?? settings.productionMode ?? 'hybrid-editorial';
  const targetFps: VideoFps = params.targetFps ?? settings.targetFps ?? 30;
  const batchNumber = params.batchNumber ?? store.nextBatchForTopic(params.topic);
  const voiceId =
    params.voiceId ??
    (effectivePillar === 'huaxia-history'
      ? settings.historyVoiceId
      : effectivePillar === 'china-tech'
      ? settings.techVoiceId
      : settings.defaultVoiceId);
  const summary = params.summary ?? '';

  const health = await checkOllamaHealth();
  if (health.online && health.models.length > 0) {
    const modelToUse = health.models.includes(settings.ollamaModel)
      ? settings.ollamaModel
      : health.models[0];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90000);
      const res = await fetch(`${settings.ollamaBaseUrl.replace(/\/$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelToUse,
          stream: false,
          format: 'json',
          messages: [
            {
              role: 'system',
              content:
                '你是院线级正能量快节奏短视频总导演，严格输出 8 镜头合法 JSON 对象，不输出任何多余文本。',
            },
            {
              role: 'user',
              content: buildFastCutPrompt(params.topic, summary, effectivePillar, batchNumber),
            },
          ],
          options: { temperature: batchNumber > 1 ? 0.85 : 0.72 },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const json = (await res.json()) as { message?: { content?: string } };
        const content = json.message?.content ?? '';
        const cleaned = content
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const parsed = StoryboardSchema.safeParse(JSON.parse(cleaned));
        if (parsed.success) {
          const data = parsed.data;
          const motions: CameraMotion[] = ['dolly-in', 'pan-right', 'pan-left', 'dolly-out', 'crane-up'];
          const scenes: SceneItem[] = data.scenes.map((s, idx) => ({
            ...s,
            id: `shot-${idx + 1}`,
            imagePrompt: s.imagePrompt ?? `${s.videoKeywords.join(' ')} cinematic film still`,
            cameraMotion: s.cameraMotion ?? motions[idx % motions.length],
            durationInSeconds: Math.max(3, Math.round(s.narration.length / 4.8)),
          }));

          const choreographed = attachEditorialSpecs(
            applyCinemaTwistChoreography(
              scenes,
              data.title || params.topic,
              effectivePillar,
              batchNumber
            ),
            data.title || params.topic,
            effectivePillar,
            productionMode
          );

          return {
            engine: 'ollama',
            storyboard: {
              id: crypto.randomUUID().slice(0, 12),
              templateId: effectivePillar,
              visualStyle,
              productionMode,
              targetFps,
              title: data.title,
              englishTitle: data.englishTitle,
              hookText: data.hookText,
              summary: data.summary,
              tags: data.tags.slice(0, 6),
              coverTitle: data.coverTitle,
              coverSubtitle: data.coverSubtitle,
              coverBadge: data.coverBadge ?? meta.badgeText,
              voiceId,
              bgmMood: effectivePillar,
              batchNumber,
              scenes: choreographed,
            },
          };
        }
      }
    } catch {
      // 平滑降级至细分赛道多批次差异化脚本库
    }
  }

  return {
    engine: 'builtin',
    storyboard: buildDiverseEightShotStoryboard(
      params.topic,
      summary,
      effectivePillar,
      visualStyle,
      productionMode,
      targetFps,
      voiceId,
      batchNumber
    ),
  };
}
