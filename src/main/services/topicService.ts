import Parser from 'rss-parser';
import crypto from 'crypto';
import type { PillarId, TopicCandidate, VisualStyle } from '../../shared/types';
import { store } from '../store/db';

const parser = new Parser({
  timeout: 6000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AutoReelStudio/2.0',
  },
});

interface FeedSource {
  name: string;
  url: string;
}

const RSS_FEEDS: FeedSource[] = [
  { name: '36氪产业', url: 'https://36kr.com/feed' },
  { name: 'IT之家科技', url: 'https://www.ithome.com/rss/' },
  { name: '少数派观察', url: 'https://sspai.com/feed' },
];

const CURATED_THREE_PILLARS: Array<{
  title: string;
  summary: string;
  source: string;
  category: PillarId;
  recommendedStyle: VisualStyle;
  score: number;
}> = [
  // 一、欧美日韩深观察（事实、产业、基建、社会治理剖析 + AI 讽刺漫画）
  {
    title: '斥资千亿却修不出百公里：美国加州高铁十六年烂尾背后的基建困局',
    summary: '从 2008 年立项至今，预算从 330 亿美元飙升至 1280 亿却仍未通车，用真实数据拆解欧美基建空心化与资本扯皮的深层症结。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'satire-comic',
    score: 98,
  },
  {
    title: '从制造业神话到铁锈带废墟：欧美去工业化四十年留下的昂贵教训',
    summary: '华尔街金融账面屡创新高，实体工厂却接连熄灯；一幅幅讽刺与现实交织的画面，揭开金融资本吞噬实体制造的真相。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'satire-comic',
    score: 96,
  },
  {
    title: '日本失落三十年与躬匠精神滤镜碎裂：老牌制造巨头为何频频造假？',
    summary: '从高田气囊、神户制钢到车企测试造假，拆解日本财阀固化、人口老龄化与转型迟缓背后的产业真相。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    score: 95,
  },
  {
    title: '欧洲能源危机与工厂外迁潮：失去廉价能源的百年工业强国何去何从？',
    summary: '德国化工与汽车巨头相继裁员关厂，能源自主权旁落如何一步步拖垮昔日欧洲制造引擎。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'satire-comic',
    score: 94,
  },
  {
    title: '韩国财阀经济与全球最低生育率：年轻人逃离内卷的残酷现实',
    summary: '五大财阀掌控超半数经济命脉，高房价与学业高压之下，汉江奇迹的另一面令人警醒。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    score: 93,
  },

  // 二、辉煌华夏历史（《河西走廊》/《国家宝藏》级院线史诗纪录片）
  {
    title: '大唐长安：一千三百年前百万人口的盛世不夜城，为何让万国心向往之？',
    summary: '一百零八坊棋盘规整，朱雀大街灯火通明；以史诗电影镜头重返盛唐巅峰，看见华夏文明包容自信的巅峰气象。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    score: 99,
  },
  {
    title: '郑和七下西洋：领先西方近百年的庞大宝船舰队，为何带去的是丝绸而非炮火？',
    summary: '两百余艘巨舰扬帆万里，最远抵达非洲东岸；对比大航海时代的两种文明逻辑，读懂中华文明骨子里的和平与气度。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    score: 97,
  },
  {
    title: '北宋开封的科技巅峰：活字印刷、水运仪象台与领先世界六百年的交子金融',
    summary: '当欧洲尚在中世纪黑暗中徘徊，宋代工匠已造出精密天文钟与指南针海船，一镜穿越人类古代文明的黄金时代。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    score: 96,
  },
  {
    title: '张骞凿空西域与河西走廊：十三载风沙孤勇，如何为华夏打通千年文明动脉？',
    summary: '持汉节不失，历尽大漠风霜，一个人如何用脚步丈量出连接东西方千年的丝绸之路传奇。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    score: 95,
  },
  {
    title: '都江堰两千两百年奇迹：不筑拦河大坝，李冰父子如何让天府之国旱涝保收？',
    summary: '鱼嘴分水、飞沙堰排沙、宝瓶口引水，超越时代两千年的中国古代水利智慧至今仍在润泽巴蜀大地。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    score: 94,
  },

  // 三、中国当代科技（《大国重器》IMAX 工业科幻大片）
  {
    title: '从天宫空间站到嫦娥月背采样：中国航天如何用三十年走完人类星辰征途？',
    summary: '曾被国际空间站拒之门外，如今中国独立建成天宫空间站并完成世界首次月背采样返回，写就最硬核的自主创新史诗。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    score: 99,
  },
  {
    title: '穿云海、越冻土：4.5 万公里中国高铁如何改写十四亿人的时空版图？',
    summary: '从引进消化到复兴号全自主领跑，中国高铁以全球三分之二的运营里程，成为当代世界最震撼的基建名片。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    score: 97,
  },
  {
    title: '打破算力封锁！中国开源大模型与国产芯片如何掀起全球 AI 平权风暴？',
    summary: '当西方巨头高筑闭源算力高墙，中国开源大模型以极致工程效率震撼全球，让世界重新认识中国工程师的创造力。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    score: 96,
  },
  {
    title: '光伏风电与新能源汽车全面领跑：中国智造如何扛起全球绿色能源革命大旗？',
    summary: '全球超七成新能源产业链扎根中国，从塔克拉玛干光伏海到智能超级工厂，中国科技正在重塑未来百年能源格局。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    score: 95,
  },
  {
    title: '上天入海中国精度：500米中国天眼与万米深海奋斗者号的极限突破',
    summary: '抬头仰望百亿光年之外的脉冲星，低头潜入马里亚纳海沟一万零九百米深渊，这就是当代中国硬核科技的边界。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    score: 94,
  },
];

function classifyNewsTitle(title: string): { category: PillarId; style: VisualStyle } {
  if (/美国|欧洲|欧盟|德国|法国|英国|日本|韩国|波音|硅谷|华尔街|裁员|衰退|通胀|危机|财阀/.test(title)) {
    return { category: 'west-insight', style: 'satire-comic' };
  }
  if (/历史|文物|考古|故宫|敦煌|长安|大唐|宋代|明代|汉代|丝绸之路|非遗/.test(title)) {
    return { category: 'huaxia-history', style: 'cinema-documentary' };
  }
  return { category: 'china-tech', style: 'cinema-documentary' };
}

function scoreTitle(title: string): number {
  let score = 74;
  if (/\d+/.test(title)) score += 6;
  if (/中国|航天|芯片|大模型|新能源|高铁|机器人|华为|欧美|日本|韩国|突破|危机|真相/.test(title)) {
    score += 11;
  }
  if (title.length >= 12 && title.length <= 40) score += 5;
  return Math.min(99, score);
}

function makeId(text: string): string {
  return crypto.createHash('md5').update(text).digest('hex').slice(0, 10);
}

export async function fetchDailyTopics(): Promise<TopicCandidate[]> {
  const used = new Set(store.getUsedTopics());
  const now = new Date().toISOString();
  const fetched: TopicCandidate[] = [];

  for (const c of CURATED_THREE_PILLARS) {
    fetched.push({
      id: makeId(`pillar-${c.title}`),
      title: c.title,
      summary: c.summary,
      source: c.source,
      category: c.category,
      recommendedStyle: c.recommendedStyle,
      score: c.score,
      fetchedAt: now,
      used: used.has(c.title.toLowerCase()),
    });
  }

  await Promise.all(
    RSS_FEEDS.map(async (feed) => {
      try {
        const result = await parser.parseURL(feed.url);
        const items = (result.items ?? []).slice(0, 5);
        for (const item of items) {
          const title = (item.title ?? '').trim();
          if (!title) continue;
          const { category, style } = classifyNewsTitle(title);
          const summary = (item.contentSnippet ?? item.content ?? title)
            .replace(/<[^>]+>/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 140);
          fetched.push({
            id: makeId(`${feed.name}-${title}`),
            title,
            summary,
            source: feed.name,
            category,
            recommendedStyle: style,
            score: scoreTitle(title),
            url: item.link,
            fetchedAt: now,
            used: used.has(title.toLowerCase()),
          });
        }
      } catch {
        // 单个 RSS 失败不影响整体
      }
    })
  );

  const seen = new Set<string>();
  const unique = fetched.filter((t) => {
    const key = t.title.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  unique.sort((a, b) => {
    if (Boolean(a.used) !== Boolean(b.used)) return a.used ? 1 : -1;
    return b.score - a.score;
  });

  store.setCachedTopics(unique);
  return unique;
}

export async function pickNextTopic(preferredPillar?: PillarId): Promise<TopicCandidate> {
  let topics = store.getCachedTopics();
  if (topics.length === 0) {
    topics = await fetchDailyTopics();
  }
  const used = new Set(store.getUsedTopics());
  const candidates = topics.filter(
    (t) => !used.has(t.title.toLowerCase()) && (!preferredPillar || t.category === preferredPillar)
  );
  if (candidates.length > 0) return candidates[0];
  const fallback = topics.find((t) => !preferredPillar || t.category === preferredPillar);
  return fallback ?? topics[0];
}
