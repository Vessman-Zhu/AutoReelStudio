import crypto from 'crypto';
import { z } from 'zod';
import {
  PILLAR_REGISTRY,
  type CameraMotion,
  type CompareDataSpec,
  type PillarId,
  type SceneItem,
  type SceneMoodShift,
  type TwistEffectType,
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

function selectSubTrackPack(topic: string, pillar: PillarId): SubTrackPack {
  const t = topic;

  if (pillar === 'china-tech') {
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

function buildDiverseEightShotStoryboard(
  topic: string,
  summary: string,
  pillar: PillarId,
  visualStyle: VisualStyle,
  voiceId: string,
  batchNumber: number
): VideoStoryboard {
  const id = crypto.randomUUID().slice(0, 12);
  const cleanTitle = topic.trim();
  const shortCover = makeCleanCoverTitle(cleanTitle);
  const meta = PILLAR_REGISTRY.find((p) => p.id === pillar) ?? PILLAR_REGISTRY[0];
  const pack = selectSubTrackPack(cleanTitle, pillar);

  const bIdx = Math.max(0, batchNumber - 1);
  const hookNarration = pack.hooks[bIdx % pack.hooks.length];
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

  const choreographedScenes = applyCinemaTwistChoreography(scenes, cleanTitle, pillar, batchNumber);

  return {
    id,
    templateId: pillar,
    visualStyle,
    title: cleanTitle,
    englishTitle: pack.englishTitle,
    hookText: hookNarration,
    summary: summary || `${cleanTitle}，院线动态纪实呈现。`,
    tags: pack.tags,
    coverTitle: shortCover,
    coverSubtitle: pack.coverSubtitle,
    coverBadge: meta.badgeText,
    voiceId,
    bgmMood: pillar,
    batchNumber,
    scenes: choreographedScenes,
  };
}

export async function generateStoryboard(params: {
  topic: string;
  summary?: string;
  templateId: PillarId;
  visualStyle?: VisualStyle;
  voiceId?: string;
  batchNumber?: number;
}): Promise<{ storyboard: VideoStoryboard; engine: 'ollama' | 'builtin' }> {
  const settings = store.getSettings();
  const meta = PILLAR_REGISTRY.find((p) => p.id === params.templateId) ?? PILLAR_REGISTRY[0];
  const visualStyle = params.visualStyle ?? meta.defaultStyle;
  const batchNumber = params.batchNumber ?? store.nextBatchForTopic(params.topic);
  const voiceId =
    params.voiceId ??
    (params.templateId === 'huaxia-history'
      ? settings.historyVoiceId
      : params.templateId === 'china-tech'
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
              content: buildFastCutPrompt(params.topic, summary, params.templateId, batchNumber),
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

          const choreographed = applyCinemaTwistChoreography(
            scenes,
            data.title || params.topic,
            params.templateId,
            batchNumber
          );

          return {
            engine: 'ollama',
            storyboard: {
              id: crypto.randomUUID().slice(0, 12),
              templateId: params.templateId,
              visualStyle,
              title: data.title,
              englishTitle: data.englishTitle,
              hookText: data.hookText,
              summary: data.summary,
              tags: data.tags.slice(0, 6),
              coverTitle: data.coverTitle,
              coverSubtitle: data.coverSubtitle,
              coverBadge: data.coverBadge ?? meta.badgeText,
              voiceId,
              bgmMood: params.templateId,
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
      params.templateId,
      visualStyle,
      voiceId,
      batchNumber
    ),
  };
}
