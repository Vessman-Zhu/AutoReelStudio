import Parser from 'rss-parser';
import crypto from 'crypto';
import type { PillarId, TopicCandidate, VisualStyle } from '../../shared/types';
import { stripMediaEditorialNotes } from '../../shared/speechSubtitle';
import { store } from '../store/db';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const parser = new Parser({
  timeout: 7000,
  headers: {
    'User-Agent': USER_AGENT,
    'Accept-Language': 'zh-CN,zh;q=0.9',
  },
});

interface CuratedTopicItem {
  title: string;
  summary: string;
  source: string;
  category: PillarId;
  recommendedStyle: VisualStyle;
  baseScore: number;
}

/**
 * 36 条三赛道院线级常青精选库（每赛道 12 条，刷新时按轮换指针分批换新，不再死板置顶）
 */
const CURATED_THREE_PILLARS: CuratedTopicItem[] = [
  // ==================== 一、欧美日韩深观察（12 条） ====================
  {
    title: '斥资千亿却修不出百公里：美国加州高铁十六年烂尾背后的基建困局',
    summary: '从 2008 年立项至今，预算从 330 亿美元飙升至 1280 亿却仍未通车，用真实数据拆解欧美基建空心化与资本扯皮的深层症结。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '从制造业神话到铁锈带废墟：欧美去工业化四十年留下的昂贵教训',
    summary: '华尔街金融账面屡创新高，实体工厂却接连熄灯；真实工业变迁数据揭开金融资本吞噬实体制造的真相。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '日本失落三十年与躬匠精神滤镜碎裂：老牌制造巨头为何频频造假？',
    summary: '从高田气囊、神户制钢到车企测试造假，拆解日本财阀固化、人口老龄化与转型迟缓背后的产业真相。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '欧洲能源危机与工厂外迁潮：失去廉价能源的百年工业强国何去何从？',
    summary: '德国化工与汽车巨头相继裁员关厂，能源自主权旁落如何一步步拖垮昔日欧洲制造引擎。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '韩国财阀经济与全球最低生育率：年轻人逃离内卷的残酷现实',
    summary: '五大财阀掌控超半数经济命脉，高房价与学业高压之下，汉江奇迹的另一面令人警醒。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '波音从航空霸主到事故频发：工程师文化如何被华尔街财务报表彻底摧毁？',
    summary: '削减质检、外包核心部件、疯狂回购股票，昔日工业明珠陨落给全世界制造业敲响的警钟。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '美国 36 万亿美债雪球越滚越大：每年光付利息就超过军费的金融悬崖',
    summary: '借新还旧成瘾、政府动辄面临停摆危机，美元霸权红利背后正在透支怎样的全球信用？',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '日元跌破三十年新低与物价飙升：为什么日本普通家庭连大米都开始精打细算？',
    summary: '工资停滞与输入性通胀双重夹击，揭开发达国家光环下普通民众真实的生活压力。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '底特律与旧金山的AB面：硅谷市值万亿却治不好街头流浪与商业空心化',
    summary: '顶尖科技财富高度集中与基层公共治理失灵并存，看美国撕裂社会背后的结构性顽疾。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 87,
  },
  {
    title: '欧洲传统汽车巨头全面告急：百年燃油引擎优势为何在电动化浪潮中瞬间归零？',
    summary: '大众关厂裁员、电池供应链受制于人，欧洲工业王冠上的明珠正经历前所未有的转型阵痛。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '英国电网老化与高铁砍半：老牌工业鼻祖为何连一条像样的干线都修不完？',
    summary: '私有化拆解公用设施、审批拉锯十余年，拆解英国基建陷入停滞的体制深层原因。',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 87,
  },
  {
    title: '韩国芯片出口承压与半导体人才流失：单一产业依赖症的脆弱底牌',
    summary: '存储芯片周期剧烈波动，过度绑定外部市场的出口型经济为何总在浪潮中被动摇摆？',
    source: '欧美日韩深观察库',
    category: 'west-insight',
    recommendedStyle: 'cinema-documentary',
    baseScore: 87,
  },

  // ==================== 二、辉煌华夏历史（12 条） ====================
  {
    title: '大唐长安：一千三百年前百万人口的盛世不夜城，为何让万国心向往之？',
    summary: '一百零八坊棋盘规整，朱雀大街灯火通明；以史诗电影镜头重返盛唐巅峰，看见华夏文明包容自信的巅峰气象。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '郑和七下西洋：领先西方近百年的庞大宝船舰队，为何带去的是丝绸而非炮火？',
    summary: '两百余艘巨舰扬帆万里，最远抵达非洲东岸；对比大航海时代的两种文明逻辑，读懂中华文明骨子里的和平与气度。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '北宋开封的科技巅峰：活字印刷、水运仪象台与领先世界六百年的交子金融',
    summary: '当欧洲尚在中世纪黑暗中徘徊，宋代工匠已造出精密天文钟与指南针海船，一镜穿越人类古代文明的黄金时代。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '张骞凿空西域与河西走廊：十三载风沙孤勇，如何为华夏打通千年文明动脉？',
    summary: '持汉节不失，历尽大漠风霜，一个人如何用脚步丈量出连接东西方千年的丝绸之路传奇。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '都江堰两千两百年奇迹：不筑拦河大坝，李冰父子如何让天府之国旱涝保收？',
    summary: '鱼嘴分水、飞沙堰排沙、宝瓶口引水，超越时代两千年的中国古代水利智慧至今仍在润泽巴蜀大地。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '三星堆青铜神树与黄金面具：三千年前古蜀文明为何惊艳全世界考古界？',
    summary: '纵目青铜像、通天神树与精美金杖，揭开中华文明多元一体格局中最神秘璀璨的古蜀篇章。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '敦煌莫高窟千年守望：大漠峭壁上的东方艺术宝库，藏着怎样的文明交融史诗？',
    summary: '七百余座洞窟、四万五千平米壁画，从十六国到元代跨越千年的飞天光影与文化坚守。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '京杭大运河两千五百年流淌：横贯南北五大水系，古代中国如何完成这项超级工程？',
    summary: '沟通海河、黄河、淮河、长江与钱塘江，串联南北经济与文化命脉的世界最长人工运河奇迹。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '故宫六百年抗震密码：不用一颗铁钉的榫卯斗拱，如何扛住两百余次地震屹立不倒？',
    summary: '以柔克刚的木构力学哲学、精妙排水螭首系统，解码紫禁城震撼现代建筑学的东方智慧。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '秦始皇书同文车同轨：两千两百年前的超级标准化，如何奠定大一统华夏根基？',
    summary: '统一文字、度量衡与直道交通网，从分裂走向大一统的制度远见如何塑造绵延至今的中华共同体。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '明代《天工开物》与《永乐大典》：东方古代科技百科与典籍巅峰的震撼光芒',
    summary: '从冶铁采矿、织布造纸到水利农耕，宋应星笔下记录的中国古代手工业早已走在世界最前沿。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 87,
  },
  {
    title: '海上丝绸之路与泉州刺桐港：宋元时期东方第一大港，如何成为世界贸易心脏？',
    summary: '涨海声中万国商，福船乘风破浪把瓷器、茶叶与丝绸送往全球，再现古代海洋文明的辉煌图景。',
    source: '辉煌华夏史诗库',
    category: 'huaxia-history',
    recommendedStyle: 'cinema-documentary',
    baseScore: 87,
  },

  // ==================== 三、中国当代科技（12 条） ====================
  {
    title: '从天宫空间站到嫦娥月背采样：中国航天如何用三十年走完人类星辰征途？',
    summary: '曾被国际空间站拒之门外，如今中国独立建成天宫空间站并完成世界首次月背采样返回，写就最硬核的自主创新史诗。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '穿云海、越冻土：4.5 万公里中国高铁如何改写十四亿人的时空版图？',
    summary: '从引进消化到复兴号全自主领跑，中国高铁以全球三分之二的运营里程，成为当代世界最震撼的基建名片。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '打破算力封锁！中国开源大模型与国产芯片如何掀起全球 AI 平权风暴？',
    summary: '当西方巨头高筑闭源算力高墙，中国开源大模型以极致工程效率震撼全球，让世界重新认识中国工程师的创造力。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 90,
  },
  {
    title: '光伏风电与新能源汽车全面领跑：中国智造如何扛起全球绿色能源革命大旗？',
    summary: '全球超七成新能源产业链扎根中国，从塔克拉玛干光伏海到智能超级工厂，中国科技正在重塑未来百年能源格局。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '上天入海中国精度：500米中国天眼与万米深海奋斗者号的极限突破',
    summary: '抬头仰望百亿光年之外的脉冲星，低头潜入马里亚纳海沟一万零九百米深渊，这就是当代中国硬核科技的边界。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '北斗全球组网与厘米级定位：摆脱 GPS 依赖背后，两代中国航天人的二十年突围',
    summary: '55 颗卫星织就苍穹之网，从无人农机到远洋航运，北斗如何筑牢国家时空基准底座。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '国产大飞机 C919 规模商飞：打破波音空客双寡头垄断的中国航空工业里程碑',
    summary: '从零攻克气动外形、飞控航电与复合材料，大飞机产业链如何带动中国高端制造整体跃升。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '中国特高压电网横跨三千公里：把西部风光变成东部万家灯火的能源超级动脉',
    summary: '全球独一份的特高压输电标准，零损耗级远距离电力调度，让戈壁荒漠变身清洁能源宝库。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '中国人形机器人与具身智能爆发：从春晚舞台到工业产线的硬核进化速度',
    summary: '国产减速器、灵巧手与端到端运动控制全面突破，看中国机器人如何跑出全球最快量产节奏。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 89,
  },
  {
    title: '人造太阳 EAST 屡破亿度千秒纪录：中国可控核聚变如何冲刺人类终极能源？',
    summary: '磁约束托卡马克装置不断刷新世界运行纪录，中国科研团队正在点亮未来百年的清洁能源之光。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '深中通道与花江峡谷大桥：中国基建狂魔如何把天堑变成通途的工程奇迹？',
    summary: '海底沉管隧道毫米级对接、六百米云端悬索桥，中国桥梁与隧道工程不断刷新世界工程教科书。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 88,
  },
  {
    title: '从九章量子计算机到祖冲之号：中国量子科技如何实现全球并行领跑？',
    summary: '光量子与超导量子双线突破，揭秘中国实验室如何在下一代算力竞赛中抢占制高点。',
    source: '中国当代科技库',
    category: 'china-tech',
    recommendedStyle: 'cinema-documentary',
    baseScore: 87,
  },
];

/**
 * 三赛道轮换实时检索词（Google News 中文 RSS）
 * 每次刷新轮换不同子方向查询，保证每次点击刷新都能抓回全新切入点的最新热点！
 */
const GOOGLE_NEWS_QUERIES: Record<PillarId, Array<{ label: string; query: string }>> = {
  'west-insight': [
    { label: '美欧基建与经济观察', query: '美国 OR 欧洲 经济 OR 基建 OR 债务 OR 停摆 OR 通胀' },
    { label: '日韩产业与民生观察', query: '日本 OR 韩国 经济 OR 车企 OR 财阀 OR 汇率 OR 老龄化' },
    { label: '欧美制造与科技裁员', query: '美国 OR 德国 裁员 OR 关厂 OR 波音 OR 制造业 OR 能源危机' },
    { label: '全球芯片与贸易博弈', query: '美国 OR 欧盟 关税 OR 半导体 OR 供应链 OR 工业衰退' },
  ],
  'huaxia-history': [
    { label: '考古新发现', query: '考古发现 OR 出土文物 OR 三星堆 OR 遗址 OR 博物馆' },
    { label: '盛唐宋明与文化遗产', query: '故宫 OR 敦煌 OR 盛唐 OR 宋代 OR 丝绸之路 OR 非遗' },
    { label: '中华古建与古代科技', query: '古建筑 OR 榫卯 OR 大运河 OR 都江堰 OR 古代科技 OR 青铜器' },
    { label: '国宝文物与历史纪实', query: '国宝文物 OR 国家宝藏 OR 历史文化 OR 长城遗址 OR 兵马俑' },
  ],
  'china-tech': [
    { label: '中国航天与深空深海', query: '中国航天 OR 空间站 OR 探月 OR 北斗 OR 商业航天 OR 深海' },
    { label: '中国AI与国产芯片', query: '国产大模型 OR 国产芯片 OR 人工智能 OR 算力 OR 人形机器人' },
    { label: '中国新能源与大国基建', query: '中国高铁 OR 新能源汽车 OR 光伏 OR 特高压 OR 大飞机 OR 核聚变' },
    { label: '中国前沿硬科技突破', query: '量子计算 OR 超级工程 OR 中国制造 OR 科研突破 OR 自主研发' },
  ],
};

/**
 * 噪声与无关内容黑名单（剔除消费促销、会员卡、娱乐八卦、游戏教程等非目标内容）
 */
const NOISE_FILTER_REGEX =
  /山姆|闲鱼|会员卡|优惠券|满减|抽奖|红包|手游|王者荣耀|原神|吃鸡|恋情|出轨|离婚|明星|综艺|八卦|穿搭|美食食谱|NAS\s*远程开机|一日一技|云盘回应|免费赠送|广告|软文|招聘|股价涨停|涨跌停|彩票|星座|运势|长城汽车|长城证券|长城基金|长城宽带|券商晨会|调研队|实践活动|暑期实践|主力资金|股吧|业绩快报|财报电话会|午评|早评|收评|涨停板|概念股|扣子搜|你们都没有用过|妙妙屋|暴打弱智吧|保姆级教程|零基础安装|网盘领取/;

const WEST_GEO_ANCHOR_REGEX =
  /美国|美债|美联储|华尔街|硅谷|加州|底特律|纽约|波音|白宫|欧洲|欧盟|德国|法国|英国|伦敦|日本|日元|东京|大阪|韩国|首尔|三星|丰田|大众|奥迪|奔驰|宝马|日产|本田|欧美|西方/;

const WEST_MATCH_REGEX =
  /美国|美债|美联储|华尔街|硅谷|波音|白宫|欧洲|欧盟|德国|法国|英国|日本|日元|韩国|三星|财阀|裁员|关厂|通胀|停摆|衰退|能源危机|基建|汽车巨头|关税|老龄化|生育率/;

const HISTORY_MATCH_REGEX =
  /考古|文物|遗址|城址|商代|夏商|西周|故宫|紫禁城|敦煌|莫高窟|三星堆|兵马俑|万里长城|明长城|长城遗址|长城关口|长城保护|长城文化|丝绸之路|大运河|都江堰|青铜器|大唐盛世|大唐长安|盛唐|唐朝|唐代|宋代|北宋|明代|汉代|秦朝|非遗|博物馆|国宝|古建筑|榫卯|郑和|历史文化/;

const TECH_MATCH_REGEX =
  /中国航天|空间站|嫦娥|神舟|长征|火箭|北斗|天眼|高铁|复兴号|C919|大飞机|国产芯片|光刻|国产大模型|开源大模型|DeepSeek|人形机器人|具身智能|新能源|绿电|光伏|风电|并网|电网|电力|储能|特高压|MW|GW|千瓦|大唐发电|大唐新能源|固态电池|核聚变|人造太阳|国产量子|量子计算|深海|奋斗者|超级工程|自主研发|科研突破|中国智造|中国科技|中国制造|中国算力/;

// 现代电力/工业/新能源强排他词：命中这些词的标题绝不误判进历史赛道（如「大唐鄂尔多斯绿电」「长城汽车」）
const MODERN_ENERGY_TECH_GUARD =
  /新能源|绿电|光伏|风电|并网|负荷|MW|GW|千瓦|发电|电站|电网|储能|芯片|算力|大模型|机器人|汽车|航天|高铁|导弹|无人机|锂电|氢能|项目获批/i;

function makeId(text: string): string {
  return crypto.createHash('md5').update(text).digest('hex').slice(0, 10);
}

/**
 * 清理 Google News 标题末尾的媒体来源后缀（如 "xxx - 东方财富网"）
 */
function parseGoogleNewsTitle(rawTitle: string, fallbackSource: string): { title: string; source: string } {
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  const sepIdx = cleaned.lastIndexOf(' - ');
  if (sepIdx > 10 && sepIdx < cleaned.length - 2) {
    const headline = stripMediaEditorialNotes(cleaned.slice(0, sepIdx).trim());
    const publisher = cleaned.slice(sepIdx + 3).trim();
    if (publisher.length >= 2 && publisher.length <= 24) {
      return { title: headline, source: `${publisher} · 实时` };
    }
  }
  return { title: stripMediaEditorialNotes(cleaned), source: fallbackSource };
}

function trimIncompleteSnippetTail(text: string, maxLen = 240): string {
  const hadEllipsis = /(?:\.{2,}|…+)\s*$/.test(text);
  let s = text.replace(/(?:\.{2,}|…+)\s*$/, '').trim();
  const wasHardCut = s.length > maxLen;
  if (wasHardCut) {
    s = s.slice(0, maxLen);
  }
  // 如果被 RSS 省略号截断或超长硬截断，优先回退到最后一个完整句号/问号/感叹号
  if (hadEllipsis || wasHardCut) {
    const lastEnd = Math.max(s.lastIndexOf('。'), s.lastIndexOf('！'), s.lastIndexOf('？'));
    if (lastEnd >= 18) {
      return s.slice(0, lastEnd + 1).trim();
    }
    // 只有一句时，如果末尾逗号后是残缺半句（<=6字或悬空动词），砍掉残缺尾巴
    const lastComma = Math.max(s.lastIndexOf('，'), s.lastIndexOf(','));
    if (lastComma >= 12) {
      const tail = s.slice(lastComma + 1).trim();
      if (tail.length <= 8) {
        return s.slice(0, lastComma).trim();
      }
    }
  }
  return s;
}

function cleanSnippet(raw: string | undefined, fallback: string): string {
  const decoded = (raw ?? fallback)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/(?:最后)?(?:求观众老爷们?|求各位|记得).{0,24}(?:三连|关注|投币|点赞).*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const text = stripMediaEditorialNotes(decoded);
  return trimIncompleteSnippetTail(text || stripMediaEditorialNotes(fallback), 240);
}

function isCleanTitle(title: string): boolean {
  if (!title || title.length < 10 || title.length > 68) return false;
  if (NOISE_FILTER_REGEX.test(title)) return false;
  // 必须包含足够中文字符，避免混入纯英文或乱码条目
  const zhCount = (title.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  return zhCount >= 6;
}

function scoreLiveTitle(title: string, pillar: PillarId, bonus = 0): number {
  let score = 86 + bonus;
  if (/\d+/.test(title)) score += 3;
  if (pillar === 'west-insight' && WEST_MATCH_REGEX.test(title)) score += 4;
  if (pillar === 'huaxia-history' && HISTORY_MATCH_REGEX.test(title)) score += 4;
  if (pillar === 'china-tech' && TECH_MATCH_REGEX.test(title)) score += 4;
  if (/突破|首次|危机|真相|历史|揭秘|背后|纪录|重塑|突围|新发现|震撼/.test(title)) score += 3;
  if (title.length >= 14 && title.length <= 38) score += 2;
  return Math.min(99, score);
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let s = (seed * 2654435761) >>> 0;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function fetchGoogleNewsForPillar(
  pillar: PillarId,
  cursor: number,
  now: string,
  used: Set<string>
): Promise<TopicCandidate[]> {
  const queryList = GOOGLE_NEWS_QUERIES[pillar];
  // 每次刷新同时取 2 个轮换子主题，既快又能持续换新角度
  const q1 = queryList[cursor % queryList.length];
  const q2 = queryList[(cursor + 1) % queryList.length];
  const results: TopicCandidate[] = [];

  await Promise.all(
    [q1, q2].map(async (q) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q.query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
      try {
        const feed = await parser.parseURL(url);
        const items = (feed.items ?? []).slice(0, 28);
        for (const item of items) {
          const parsed = parseGoogleNewsTitle(item.title ?? '', q.label);
          if (!isCleanTitle(parsed.title)) continue;
          // 过滤偏离该赛道的标题（欧美日韩必须包含欧美日韩地域/实体锚点，严防南非等非目标地区误入）
          if (pillar === 'west-insight' && (!WEST_GEO_ANCHOR_REGEX.test(parsed.title) || !WEST_MATCH_REGEX.test(parsed.title))) continue;
          if (
            pillar === 'huaxia-history' &&
            (!HISTORY_MATCH_REGEX.test(parsed.title) || MODERN_ENERGY_TECH_GUARD.test(parsed.title))
          ) {
            continue;
          }
          if (pillar === 'china-tech' && !TECH_MATCH_REGEX.test(parsed.title)) continue;

          const summary = cleanSnippet(item.contentSnippet ?? item.content, `${q.label}最新热点：${parsed.title}`);
          results.push({
            id: makeId(`gnews-${pillar}-${parsed.title}`),
            title: parsed.title,
            summary,
            source: parsed.source,
            category: pillar,
            recommendedStyle: 'cinema-documentary',
            score: scoreLiveTitle(parsed.title, pillar, 4),
            url: item.link,
            fetchedAt: now,
            used: used.has(parsed.title.toLowerCase()),
            isLive: true,
          });
        }
      } catch {
        // 单个检索源波动不影响其余数据源
      }
    })
  );

  return results;
}

async function fetchChinaNewsWorld(now: string, used: Set<string>): Promise<TopicCandidate[]> {
  const results: TopicCandidate[] = [];
  try {
    const feed = await parser.parseURL('https://www.chinanews.com.cn/rss/world.xml');
    for (const item of (feed.items ?? []).slice(0, 25)) {
      const title = (item.title ?? '').replace(/\s+/g, ' ').trim();
      if (!isCleanTitle(title) || !WEST_GEO_ANCHOR_REGEX.test(title) || !WEST_MATCH_REGEX.test(title)) continue;
      results.push({
        id: makeId(`chinanews-${title}`),
        title,
        summary: cleanSnippet(item.contentSnippet ?? item.content, title),
        source: '中新网国际 · 实时',
        category: 'west-insight',
        recommendedStyle: 'cinema-documentary',
        score: scoreLiveTitle(title, 'west-insight', 3),
        url: item.link,
        fetchedAt: now,
        used: used.has(title.toLowerCase()),
        isLive: true,
      });
    }
  } catch {
    // ignore
  }
  return results;
}

async function fetchBilibiliKnowledgeAndTech(now: string, used: Set<string>): Promise<TopicCandidate[]> {
  const results: TopicCandidate[] = [];
  const endpoints = [
    { rid: 36, label: 'B站知识热榜 · 实时' },
    { rid: 188, label: 'B站科技热榜 · 实时' },
  ];

  await Promise.all(
    endpoints.map(async (ep) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6500);
        const res = await fetch(
          `https://api.bilibili.com/x/web-interface/ranking/v2?rid=${ep.rid}&type=all`,
          {
            signal: controller.signal,
            headers: {
              'User-Agent': USER_AGENT,
              Referer: 'https://www.bilibili.com/',
            },
          }
        );
        clearTimeout(timer);
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: { list?: Array<{ title?: string; desc?: string; short_link_v2?: string; bvid?: string }> };
        };
        const items = (json?.data?.list ?? []).slice(0, 40);
        for (const item of items) {
          const title = (item.title ?? '').replace(/\s+/g, ' ').trim();
          if (!isCleanTitle(title)) continue;

          let category: PillarId | null = null;
          if (TECH_MATCH_REGEX.test(title)) category = 'china-tech';
          else if (HISTORY_MATCH_REGEX.test(title) && !MODERN_ENERGY_TECH_GUARD.test(title)) {
            category = 'huaxia-history';
          } else if (WEST_GEO_ANCHOR_REGEX.test(title) && WEST_MATCH_REGEX.test(title)) category = 'west-insight';
          if (!category) continue;

          results.push({
            id: makeId(`bili-${category}-${title}`),
            title,
            summary: cleanSnippet(item.desc, `${ep.label}爆款参考：${title}`),
            source: ep.label,
            category,
            recommendedStyle: 'cinema-documentary',
            score: scoreLiveTitle(title, category, 3),
            url: item.short_link_v2 || (item.bvid ? `https://www.bilibili.com/video/${item.bvid}` : undefined),
            fetchedAt: now,
            used: used.has(title.toLowerCase()),
            isLive: true,
          });
        }
      } catch {
        // ignore
      }
    })
  );

  return results;
}

async function fetchFilteredItHome(now: string, used: Set<string>): Promise<TopicCandidate[]> {
  const results: TopicCandidate[] = [];
  try {
    const feed = await parser.parseURL('https://www.ithome.com/rss/');
    for (const item of (feed.items ?? []).slice(0, 45)) {
      const title = (item.title ?? '').replace(/\s+/g, ' ').trim();
      if (!isCleanTitle(title)) continue;

      let category: PillarId | null = null;
      if (TECH_MATCH_REGEX.test(title)) category = 'china-tech';
      else if (WEST_GEO_ANCHOR_REGEX.test(title) && WEST_MATCH_REGEX.test(title)) category = 'west-insight';
      if (!category) continue;

      results.push({
        id: makeId(`ithome-${category}-${title}`),
        title,
        summary: cleanSnippet(item.contentSnippet ?? item.content, title),
        source: 'IT之家科技 · 实时',
        category,
        recommendedStyle: 'cinema-documentary',
        score: scoreLiveTitle(title, category, 1),
        url: item.link,
        fetchedAt: now,
        used: used.has(title.toLowerCase()),
        isLive: true,
      });
    }
  } catch {
    // ignore
  }
  return results;
}

/**
 * 单个赛道挑选一批新鲜选题（优先从未展示过的实时热点 + 轮换精选库，确保每次刷新都会焕然一新）
 */
function selectFreshBatchForPillar(
  pillar: PillarId,
  livePool: TopicCandidate[],
  curatedPool: TopicCandidate[],
  lastShownIds: Set<string>,
  cursor: number,
  targetCount = 10
): TopicCandidate[] {
  const seed = cursor * 97 + pillar.length * 31 + Date.now() % 997;

  // 去重实时池
  const seenTitles = new Set<string>();
  const dedupLive = livePool.filter((t) => {
    const k = t.title.toLowerCase();
    if (seenTitles.has(k)) return false;
    seenTitles.add(k);
    return true;
  });

  // 实时热点分成：全新未展示过 > 之前展示过；并在高分档内做轻量洗牌，确保每次刷新顺序和内容都明显换新
  const freshLive = seededShuffle(
    dedupLive.filter((t) => !t.used && !lastShownIds.has(t.id)),
    seed
  ).sort((a, b) => (b.score - a.score > 5 ? 1 : a.score - b.score > 5 ? -1 : 0));

  const seenBeforeLive = seededShuffle(
    dedupLive.filter((t) => !t.used && lastShownIds.has(t.id)),
    seed + 7
  );
  const usedLive = dedupLive.filter((t) => t.used);

  // 每赛道最多取 7 条实时热点，至少留 3 条轮换常青精选（若离线则全部由轮换精选补满 10 条）
  const liveQuota = Math.min(7, targetCount - 3);
  const pickedLive = [...freshLive, ...seenBeforeLive, ...usedLive].slice(0, liveQuota);

  // 精选库按轮换指针偏移 + 优先避开上一批展示过的条目
  const curatedQuota = targetCount - pickedLive.length;
  const freshCurated = curatedPool.filter((t) => !t.used && !lastShownIds.has(t.id));
  const rotatedFreshCurated =
    freshCurated.length > 0
      ? [
          ...freshCurated.slice((cursor * 3) % freshCurated.length),
          ...freshCurated.slice(0, (cursor * 3) % freshCurated.length),
        ]
      : [];
  const otherCurated = seededShuffle(
    curatedPool.filter((t) => t.used || lastShownIds.has(t.id)),
    seed + 13
  );

  const pickedCurated: TopicCandidate[] = [];
  for (const item of [...rotatedFreshCurated, ...otherCurated]) {
    if (pickedCurated.length >= curatedQuota) break;
    if (seenTitles.has(item.title.toLowerCase())) continue;
    seenTitles.add(item.title.toLowerCase());
    pickedCurated.push(item);
  }

  return [...pickedLive, ...pickedCurated];
}

export async function fetchDailyTopics(): Promise<TopicCandidate[]> {
  const used = new Set(store.getUsedTopics());
  const lastShownIds = new Set(store.getLastShownTopicIds());
  const cursor = store.nextTopicRefreshCursor();
  const now = new Date().toISOString();

  // 并发拉取多路实时中文热源（总超时控制在 ~7s 内）
  const [gWest, gHistory, gTech, chinaNewsWest, biliTopics, itHomeTopics] = await Promise.all([
    fetchGoogleNewsForPillar('west-insight', cursor, now, used),
    fetchGoogleNewsForPillar('huaxia-history', cursor, now, used),
    fetchGoogleNewsForPillar('china-tech', cursor, now, used),
    fetchChinaNewsWorld(now, used),
    fetchBilibiliKnowledgeAndTech(now, used),
    fetchFilteredItHome(now, used),
  ]);

  const liveByPillar: Record<PillarId, TopicCandidate[]> = {
    'west-insight': [
      ...gWest,
      ...chinaNewsWest,
      ...biliTopics.filter((t) => t.category === 'west-insight'),
      ...itHomeTopics.filter((t) => t.category === 'west-insight'),
    ],
    'huaxia-history': [
      ...gHistory,
      ...biliTopics.filter((t) => t.category === 'huaxia-history'),
    ],
    'china-tech': [
      ...gTech,
      ...biliTopics.filter((t) => t.category === 'china-tech'),
      ...itHomeTopics.filter((t) => t.category === 'china-tech'),
    ],
  };

  const curatedByPillar: Record<PillarId, TopicCandidate[]> = {
    'west-insight': [],
    'huaxia-history': [],
    'china-tech': [],
  };
  for (const c of CURATED_THREE_PILLARS) {
    curatedByPillar[c.category].push({
      id: makeId(`pillar-${c.title}`),
      title: c.title,
      summary: c.summary,
      source: c.source,
      category: c.category,
      recommendedStyle: c.recommendedStyle,
      score: c.baseScore,
      fetchedAt: now,
      used: used.has(c.title.toLowerCase()),
      isLive: false,
    });
  }

  const batchByPillar: Record<PillarId, TopicCandidate[]> = {
    'west-insight': selectFreshBatchForPillar(
      'west-insight',
      liveByPillar['west-insight'],
      curatedByPillar['west-insight'],
      lastShownIds,
      cursor,
      10
    ),
    'huaxia-history': selectFreshBatchForPillar(
      'huaxia-history',
      liveByPillar['huaxia-history'],
      curatedByPillar['huaxia-history'],
      lastShownIds,
      cursor,
      10
    ),
    'china-tech': selectFreshBatchForPillar(
      'china-tech',
      liveByPillar['china-tech'],
      curatedByPillar['china-tech'],
      lastShownIds,
      cursor,
      10
    ),
  };

  // 三赛道交替穿插排布（欧美日韩 → 华夏历史 → 中国科技），确保「全部」视图首屏同时呈现三大赛道最新热点
  const pillarsOrder: PillarId[] =
    cursor % 3 === 0
      ? ['west-insight', 'huaxia-history', 'china-tech']
      : cursor % 3 === 1
      ? ['huaxia-history', 'china-tech', 'west-insight']
      : ['china-tech', 'west-insight', 'huaxia-history'];

  const interleaved: TopicCandidate[] = [];
  const maxLen = Math.max(
    batchByPillar['west-insight'].length,
    batchByPillar['huaxia-history'].length,
    batchByPillar['china-tech'].length
  );
  for (let i = 0; i < maxLen; i++) {
    for (const p of pillarsOrder) {
      const item = batchByPillar[p][i];
      if (item) interleaved.push(item);
    }
  }

  // 把未用过的选题优先排在已用过的前面，保持三赛道交替顺序
  const finalTopics = [
    ...interleaved.filter((t) => !t.used),
    ...interleaved.filter((t) => t.used),
  ];

  store.setLastShownTopicIds(finalTopics.map((t) => t.id));
  store.setCachedTopics(finalTopics);
  return finalTopics;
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
