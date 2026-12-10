import crypto from 'crypto';
import { z } from 'zod';
import {
  PILLAR_REGISTRY,
  type CameraMotion,
  type PillarId,
  type SceneItem,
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
  chapterTitle: z.string().min(1),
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

function buildFastCutPrompt(topic: string, summary: string, pillar: PillarId): string {
  const roleMap: Record<PillarId, string> = {
    'west-insight':
      '你是百万粉丝国际深度观察短视频总导演，擅长用快节奏剪辑、客观事实与硬核数据剖析欧美日韩基建老化、产业空心化与社会困境，立场坚定正能量。',
    'huaxia-history':
      '你是央视《河西走廊》级历史短视频总导演，擅长用极凝练、诗意且节奏紧凑的电影旁白展现辉煌华夏历史与中华风骨。',
    'china-tech':
      '你是《大国重器》短视频总导演，擅长用高燃快节奏镜头与震撼数据展现中国航天、高铁、芯片、开源AI与超级工程的突破。',
  };

  return `${roleMap[pillar]}

选题：「${topic}」
背景：「${summary || topic}」

严格要求：
1. 只输出合法 JSON，不加任何 Markdown 围栏或解释。
2. 必须拆分为 **8 个快切电影镜头（scenes 长度 = 8）**，确保每 3~4.5 秒切换一个全新动态视频镜头！
3. 每个镜头 narration 仅写 **1 句精炼有力的口播（14~26 个中文字）**，8 句连起来构成完整流畅的 35~45 秒爆款短视频。
4. 每个镜头必须提供 2~3 个精准英文单词 videoKeywords（从以下实拍高命中词中选择最贴合该句台词的词：rocket, space, earth, technology, train, bridge, china, chinese, temple, mountain, sunset, river, city, aerial, new-york, tokyo, factory, traffic, construction, rain, night, architecture, clouds），做到说到什么画面立刻出现什么动态实拍！

JSON 格式：
{
  "title": "完整标题",
  "englishTitle": "UPPERCASE CINEMA SUBTITLE",
  "hookText": "开场2秒震撼钩子",
  "summary": "发布简介",
  "tags": ["标签1", "标签2", "标签3", "标签4"],
  "coverTitle": "海报主大字（6~12字）",
  "coverSubtitle": "海报副标题",
  "coverBadge": "4字厂牌角标",
  "scenes": [
    {
      "chapterTitle": "01 · 破题",
      "narration": "单句14~26字精炼口播",
      "subtitleText": "字幕文本",
      "dataHighlight": { "value": "4.5万公里", "label": "关键数据指标" },
      "videoKeywords": ["train", "china"],
      "cameraMotion": "dolly-in"
    }
  ]
}`;
}

function buildEightShotStoryboard(
  topic: string,
  summary: string,
  pillar: PillarId,
  visualStyle: VisualStyle,
  voiceId: string
): VideoStoryboard {
  const id = crypto.randomUUID().slice(0, 12);
  const cleanTitle = topic.trim();
  const shortCover = makeCleanCoverTitle(cleanTitle);

  if (pillar === 'china-tech') {
    const scenes: SceneItem[] = [
      {
        id: 'shot-1',
        chapterTitle: '第一幕 · 破壁升空',
        narration: '曾经有人断言，中国永远造不出顶级尖端科技重器。',
        subtitleText: '曾经有人断言，中国永远造不出顶级尖端重器',
        dataHighlight: { value: '100% 自主', label: '核心科技全链路突破' },
        videoKeywords: ['rocket launch', 'space', 'night'],
        imagePrompt: 'Chinese heavy rocket launch at night, IMAX 70mm',
        cameraMotion: 'crane-up',
        durationInSeconds: 3.8,
      },
      {
        id: 'shot-2',
        chapterTitle: '',
        narration: '可今天，长征火箭一次次撕裂夜空，天宫空间站稳稳翱翔在苍穹之上。',
        subtitleText: '长征火箭撕裂夜空，天宫空间站翱翔苍穹之上',
        videoKeywords: ['earth orbit', 'space', 'aerial'],
        imagePrompt: 'space station orbiting curved blue earth horizon',
        cameraMotion: 'dolly-in',
        durationInSeconds: 4.5,
      },
      {
        id: 'shot-3',
        chapterTitle: '第二幕 · 硬核智造',
        narration: '从国产芯片突围，到中国开源大模型惊艳世界，封锁越紧，突破越耀眼。',
        subtitleText: '芯片突围、开源 AI 惊艳世界，封锁越紧突破越耀眼',
        dataHighlight: { value: '全栈突围', label: '算力与开源大模型齐头并进' },
        videoKeywords: ['technology', 'city', 'night'],
        imagePrompt: 'futuristic semiconductor super factory robotics',
        cameraMotion: 'pan-right',
        durationInSeconds: 4.6,
      },
      {
        id: 'shot-4',
        chapterTitle: '',
        narration: '回到华夏大地，四万五千公里中国高铁正以世界最快速度穿山越海。',
        subtitleText: '四万五千公里中国高铁，正以世界最快速度穿山越海',
        dataHighlight: { value: '4.5万公里', label: '占全球高铁总里程超三分之二' },
        videoKeywords: ['train', 'china', 'bridge'],
        imagePrompt: 'Chinese high speed bullet train crossing mountains',
        cameraMotion: 'pan-left',
        durationInSeconds: 4.5,
      },
      {
        id: 'shot-5',
        chapterTitle: '第三幕 · 超级工程',
        narration: '一座座世界级超级大桥横跨云海峡谷，把昔日天堑彻底变成坦途。',
        subtitleText: '超级大桥横跨云海峡谷，把天堑彻底变成坦途',
        videoKeywords: ['bridge', 'mountain', 'aerial'],
        imagePrompt: 'giant Chinese mountain suspension bridge above clouds',
        cameraMotion: 'dolly-out',
        durationInSeconds: 4.3,
      },
      {
        id: 'shot-6',
        chapterTitle: '',
        narration: '璀璨的现代化超级都市群，见证着中国制造向中国智造的史诗跃迁。',
        subtitleText: '璀璨超级都市群，见证中国制造向中国智造跃迁',
        videoKeywords: ['china', 'city', 'night'],
        imagePrompt: 'Shanghai Pudong futuristic illuminated skyline night',
        cameraMotion: 'dolly-in',
        durationInSeconds: 4.4,
      },
      {
        id: 'shot-7',
        chapterTitle: '第四幕 · 星辰大海',
        narration: '抬头逐梦星辰大海，低头深耕全产业链，这就是当代中国的硬核底气。',
        subtitleText: '抬头逐梦星辰大海，低头深耕全产业链',
        dataHighlight: { value: '全球领跑', label: '航天 · 高铁 · 新能源 · AI' },
        videoKeywords: ['space', 'sunset', 'aerial'],
        imagePrompt: 'orbital sunrise illuminating planet earth',
        cameraMotion: 'dramatic-zoom',
        durationInSeconds: 4.5,
      },
      {
        id: 'shot-8',
        chapterTitle: '',
        narration: '点赞转发，让更多人看见了不起的中国当代科技！',
        subtitleText: '点赞转发，让更多人看见了不起的中国科技',
        videoKeywords: ['china', 'sunset', 'city'],
        imagePrompt: 'golden dawn over modern Chinese harbor skyline',
        cameraMotion: 'dolly-out',
        durationInSeconds: 3.6,
      },
    ];

    return {
      id,
      templateId: pillar,
      visualStyle,
      title: cleanTitle,
      englishTitle: 'CHINA INNOVATION FRONTIER · IMAX SPECIAL',
      hookText: '当世界还在质疑时，中国工程师已经悄悄改写了人类科技版图。',
      summary: summary || `${cleanTitle}，硬核动态呈现中国当代科技突破与大国重器。`,
      tags: ['中国科技', '大国重器', '中国智造', '自主创新', '正能量'],
      coverTitle: shortCover,
      coverSubtitle: '从追赶到领跑 · 大国重器院线纪实',
      coverBadge: '大国重器',
      voiceId,
      bgmMood: 'china-tech',
      scenes,
    };
  }

  if (pillar === 'huaxia-history') {
    const scenes: SceneItem[] = [
      {
        id: 'shot-1',
        chapterTitle: '第一幕 · 盛世初现',
        narration: `一千三百年前，${shortCover}的万盏灯火照亮了整个人类文明的天际线。`,
        subtitleText: '一千三百年前，东方灯火照亮人类文明天际线',
        dataHighlight: { value: '5000年', label: '从未断流的华夏文明史诗' },
        videoKeywords: ['china', 'sunset', 'temple'],
        imagePrompt: 'Tang Dynasty Changan golden sunset imperial palace',
        cameraMotion: 'dolly-in',
        durationInSeconds: 4.5,
      },
      {
        id: 'shot-2',
        chapterTitle: '',
        narration: '飞檐斗拱在晨雾与金光中巍然矗立，尽显盛世王朝的恢弘气度。',
        subtitleText: '飞檐斗拱矗立云雾金光，尽显盛世王朝气度',
        videoKeywords: ['temple', 'chinese', 'architecture'],
        imagePrompt: 'ancient Chinese vermilion palace roofs in golden mist',
        cameraMotion: 'pan-right',
        durationInSeconds: 4.4,
      },
      {
        id: 'shot-3',
        chapterTitle: '第二幕 · 匠心风骨',
        narration: '当西方尚在蒙昧中徘徊，华夏先贤已用超凡智慧造出领先百年的奇迹。',
        subtitleText: '华夏先贤以超凡智慧，铸就领先世界百年的奇迹',
        dataHighlight: { value: '万邦来朝', label: '制度、科技与文化的巅峰盛世' },
        videoKeywords: ['chinese', 'china', 'architecture'],
        imagePrompt: 'ancient Chinese scholar craft workshop sunlight',
        cameraMotion: 'dolly-in',
        durationInSeconds: 4.6,
      },
      {
        id: 'shot-4',
        chapterTitle: '',
        narration: '万里山河壮阔无垠，江河奔涌间铭刻着中华民族不屈的脊梁。',
        subtitleText: '万里山河壮阔无垠，江河奔涌铭刻民族脊梁',
        videoKeywords: ['mountain', 'clouds', 'aerial'],
        imagePrompt: 'misty Chinese mountains sunrise sweeping aerial',
        cameraMotion: 'pan-left',
        durationInSeconds: 4.4,
      },
      {
        id: 'shot-5',
        chapterTitle: '第三幕 · 和合共生',
        narration: '驼铃响彻大漠孤烟，巨舰破浪浩瀚远洋，丝绸与瓷器联通东西方文明。',
        subtitleText: '驼铃与巨舰破浪万里，丝绸瓷器联通世界文明',
        videoKeywords: ['river', 'sunset', 'china'],
        imagePrompt: 'ancient Chinese treasure fleet sailing golden sunset sea',
        cameraMotion: 'dolly-out',
        durationInSeconds: 4.7,
      },
      {
        id: 'shot-6',
        chapterTitle: '',
        narration: '中华文明带给世界的从来不是殖民炮火，而是和平共生的东方大格局。',
        subtitleText: '带给世界的不是炮火，而是和平共生的东方格局',
        videoKeywords: ['sunset', 'clouds', 'mountain'],
        imagePrompt: 'golden sunset sky over ancient silk road desert',
        cameraMotion: 'crane-up',
        durationInSeconds: 4.6,
      },
      {
        id: 'shot-7',
        chapterTitle: '第四幕 · 薪火相传',
        narration: '五千年风云激荡，历史从未远去，它依然滚烫地流淌在今日中国人的血脉中。',
        subtitleText: '历史从未远去，依然滚烫流淌在今日国人血脉中',
        dataHighlight: { value: '薪火不灭', label: '铭记辉煌过去，开创伟大未来' },
        videoKeywords: ['china', 'city', 'sunset'],
        imagePrompt: 'Great Wall of China at glorious golden dawn',
        cameraMotion: 'dramatic-zoom',
        durationInSeconds: 4.8,
      },
      {
        id: 'shot-8',
        chapterTitle: '',
        narration: '点个关注，每天带你用院线级视角重温辉煌华夏历史！',
        subtitleText: '点个关注，每天带你重温辉煌华夏历史',
        videoKeywords: ['chinese', 'temple', 'night'],
        imagePrompt: 'glowing traditional Chinese lanterns night palace',
        cameraMotion: 'dolly-out',
        durationInSeconds: 3.8,
      },
    ];

    return {
      id,
      templateId: pillar,
      visualStyle,
      title: cleanTitle,
      englishTitle: 'CHRONICLES OF HUAXIA · EPIC DOCUMENTARY',
      hookText: '千年风华从未褪色，一眼看懂华夏文明最震撼的巅峰时刻。',
      summary: summary || `${cleanTitle}，院线动态纪实呈现辉煌华夏历史。`,
      tags: ['辉煌华夏历史', '中国历史', '文化自信', '史诗纪录片', '正能量'],
      coverTitle: shortCover,
      coverSubtitle: '千年风骨 · 院线级华夏历史史诗',
      coverBadge: '华夏史诗',
      voiceId,
      bgmMood: 'huaxia-history',
      scenes,
    };
  }

  // 方向一：欧美日韩深观察（8 镜头冷峻快切真实街景/工业/城市影像）
  const scenes: SceneItem[] = [
    {
      id: 'shot-1',
      chapterTitle: '第一幕 · 滤镜碎裂',
      narration: '吹嘘了几十年的西方与日韩完美滤镜，正在冷冰冰的现实面前彻底碎裂。',
      subtitleText: '吹嘘了几十年的发达国家滤镜，正在现实面前碎裂',
      dataHighlight: { value: '滤镜破灭', label: '当宣传光环撞上实体困局' },
      videoKeywords: ['new-york', 'night', 'rain'],
      imagePrompt: 'moody rainy New York night street noir documentary',
      cameraMotion: 'dolly-in',
      durationInSeconds: 4.5,
    },
    {
      id: 'shot-2',
      chapterTitle: '',
      narration: `就拿${shortCover}来说，表面账面光鲜，底层的实体根基早已锈迹斑斑。`,
      subtitleText: '表面账面光鲜，底层实体根基早已锈迹斑斑',
      videoKeywords: ['factory', 'industrial', 'night'],
      imagePrompt: 'dark abandoned rust belt factory industrial decay',
      cameraMotion: 'pan-left',
      durationInSeconds: 4.5,
    },
    {
      id: 'shot-3',
      chapterTitle: '第二幕 · 利益空转',
      narration: '预算从几百亿滚成天文数字，工期却一拖再拖，十年修不出一条像样干线。',
      subtitleText: '预算滚成天文数字，工期却一拖再拖烂尾多年',
      dataHighlight: { value: '预算飙升', label: '资本扯皮与基建效率全面滑坡' },
      videoKeywords: ['construction', 'traffic', 'city'],
      imagePrompt: 'stalled concrete construction site grey overcast sky',
      cameraMotion: 'dolly-in',
      durationInSeconds: 4.7,
    },
    {
      id: 'shot-4',
      chapterTitle: '',
      narration: '巨额资金全流进了金融华尔街与游说利益集团，唯独落不到民生工程上。',
      subtitleText: '资金全流进金融资本与利益集团，落不到民生工程',
      videoKeywords: ['new-york', 'city', 'traffic'],
      imagePrompt: 'Wall Street financial district dark shadows',
      cameraMotion: 'pan-right',
      durationInSeconds: 4.6,
    },
    {
      id: 'shot-5',
      chapterTitle: '第三幕 · 产业警钟',
      narration: '再看日韩与欧洲，财阀固化、能源失守、老牌制造巨头接连爆出造假与关厂潮。',
      subtitleText: '日韩财阀固化、欧洲工厂外迁，老牌制造频敲警钟',
      dataHighlight: { value: '去工业化', label: '实体制造空心化的沉重代价' },
      videoKeywords: ['tokyo', 'night', 'factory'],
      imagePrompt: 'rainy Tokyo neon street moody evening',
      cameraMotion: 'dramatic-zoom',
      durationInSeconds: 4.9,
    },
    {
      id: 'shot-6',
      chapterTitle: '',
      narration: '一边在党争内耗与金融泡沫里原地打转，另一边却脚踏实地建成现代工业奇迹。',
      subtitleText: '一边原地内耗，一边脚踏实地建成现代工业奇迹',
      videoKeywords: ['train', 'china', 'bridge'],
      imagePrompt: 'modern Chinese high speed rail crossing sunlit bridge',
      cameraMotion: 'pan-right',
      durationInSeconds: 4.8,
    },
    {
      id: 'shot-7',
      chapterTitle: '第四幕 · 清醒致远',
      narration: '看清外部世界的真实困境，才会更加懂得实干兴邦与完整产业链的珍贵。',
      subtitleText: '看清世界真实模样，更懂实干兴邦的珍贵',
      dataHighlight: { value: '实干兴邦', label: '用客观事实打破盲目崇拜滤镜' },
      videoKeywords: ['china', 'city', 'sunset'],
      imagePrompt: 'golden sunrise over gleaming modern eastern skyline',
      cameraMotion: 'dolly-out',
      durationInSeconds: 4.6,
    },
    {
      id: 'shot-8',
      chapterTitle: '',
      narration: '点个关注，每天用真实事实与数据，带你清醒看世界！',
      subtitleText: '点个关注，每天用事实和数据带你清醒看世界',
      videoKeywords: ['aerial', 'city', 'sunset'],
      imagePrompt: 'aerial dawn over vibrant metropolis',
      cameraMotion: 'dolly-out',
      durationInSeconds: 3.8,
    },
  ];

  return {
    id,
    templateId: pillar,
    visualStyle,
    title: cleanTitle,
    englishTitle: 'GLOBAL REALITY CHECK · SPECIAL REPORT',
    hookText: '吹嘘了几十年的发达国家滤镜，在真实数据面前彻底碎了。',
    summary: summary || `${cleanTitle}，客观数据与快节奏动态实拍深度剖析。`,
    tags: ['国际深观察', '深度剖析', '清醒看世界', '实干兴邦', '正能量'],
    coverTitle: shortCover,
    coverSubtitle: '数据揭秘 · 清醒看世界深度观察',
    coverBadge: '深度观察',
    voiceId,
    bgmMood: 'west-insight',
    scenes,
  };
}

export async function generateStoryboard(params: {
  topic: string;
  summary?: string;
  templateId: PillarId;
  visualStyle?: VisualStyle;
  voiceId?: string;
}): Promise<{ storyboard: VideoStoryboard; engine: 'ollama' | 'builtin' }> {
  const settings = store.getSettings();
  const meta = PILLAR_REGISTRY.find((p) => p.id === params.templateId) ?? PILLAR_REGISTRY[0];
  const visualStyle = params.visualStyle ?? meta.defaultStyle;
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
              content: buildFastCutPrompt(params.topic, summary, params.templateId),
            },
          ],
          options: { temperature: 0.7 },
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
              scenes,
            },
          };
        }
      }
    } catch {
      // 平滑降级至 8 镜头内置高能导演模板
    }
  }

  return {
    engine: 'builtin',
    storyboard: buildEightShotStoryboard(params.topic, summary, params.templateId, visualStyle, voiceId),
  };
}
