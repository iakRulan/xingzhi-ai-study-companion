import { SAMPLE_EXPLAIN } from "../data/demo.mjs";

const API_KEY = process.env.DASHSCOPE_API_KEY || "";
const BASE_URL =
  process.env.DASHSCOPE_BASE_URL ||
  "https://dashscope.aliyuncs.com/compatible-mode/v1";
const CHAT_MODEL = process.env.BAILIAN_CHAT_MODEL || "qwen3.8-max";
const VL_MODEL = process.env.BAILIAN_VL_MODEL || "qwen3-vl-plus";
const NATIVE_BASE_URL =
  process.env.DASHSCOPE_NATIVE_BASE_URL ||
  BASE_URL.replace(/\/compatible-mode\/v1\/?$/, "/api/v1");
// 业务空间专属域名暂不支持 TTS 的 multimodal-generation 路径，语音合成走经典 DashScope 端点。
const TTS_BASE_URL =
  process.env.DASHSCOPE_TTS_BASE_URL || "https://dashscope.aliyuncs.com/api/v1";

export function isLive() {
  return Boolean(API_KEY);
}

const JSON_STYLE_RULE =
  '只输出一个合法 JSON 对象，不要输出 Markdown 代码块、解释或前后缀。所有字段必须存在；所有中文文本值中禁止使用英文双引号 " 和 Markdown 符号（如 **），引用名称一律改用「」或《》，字符串值内不要换行，每段叙述必须以句号、感叹号或问号完整收尾。';

function timeoutSignal(ms) {
  return AbortSignal.timeout(ms);
}

function stripMarkdown(text) {
  return String(text ?? "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .trim();
}

function endsCleanly(text) {
  const t = String(text || "").trim();
  return t.length > 0 && /[。！？.!?…」》）”)]$/u.test(t);
}

function extractJSON(text) {
  if (!text) throw new Error("模型返回为空");
  let cleaned = String(text).trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("模型未返回 JSON：" + cleaned.slice(0, 120));
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function chat({
  messages,
  model = CHAT_MODEL,
  maxTokens = 3000,
  temperature = 0.6,
  timeoutMs = 90000,
  jsonMode = true,
}) {
  if (!API_KEY) throw new Error("未配置百炼 API Key");
  const payload = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    // 结构化输出任务不需要长思考，关闭后延迟从分钟级降到秒级
    enable_thinking: false,
  };
  if (jsonMode) payload.response_format = { type: "json_object" };

  let res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: timeoutSignal(timeoutMs),
  });
  if (jsonMode && !res.ok && res.status === 400) {
    // JSON 模式下模型偶发异常输出时，去掉约束重试一次
    await res.text().catch(() => {});
    const { response_format: _, ...fallbackPayload } = payload;
    res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(fallbackPayload),
      signal: timeoutSignal(timeoutMs),
    });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`百炼请求失败 ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

async function chatJSON({
  system,
  user,
  model = CHAT_MODEL,
  maxTokens = 3200,
  temperature = 0.5,
  timeoutMs = 90000,
  jsonMode = true,
}) {
  const text = await chat({
    model,
    maxTokens,
    temperature,
    timeoutMs,
    jsonMode,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: `${user}\n\n【输出要求】${JSON_STYLE_RULE}`,
      },
    ],
  });
  return extractJSON(text);
}

/* ------------------------------ 行程规划 ------------------------------ */

export async function planWithModel({ age, interests, city, days, pois, hotel }) {
  const poiBrief = pois.map((p) => ({
    id: p.id,
    name: p.name,
    address: p.address,
    category: p.category,
    description: (p.description || "").slice(0, 180),
    free: p.free,
    jumpUrl: p.jumpUrl,
  }));
  const system =
    "你是“行知”研学规划 Agent，服务对象是带孩子旅行的家长。你的任务是把真实景点编排成一天可执行的亲子研学路线，并为每个景点设计 2–3 个分龄探索任务。你只使用用户提供的真实景点，不要编造景点、地址或营业信息。任务要具体、可观察、可完成，知识点要准确，区分史实与传说。";
  const user = JSON.stringify({
    childAge: age,
    interests,
    city,
    days,
    availablePois: poiBrief,
    hotel: hotel
      ? { name: hotel.name, price: hotel.price, address: hotel.address, detailUrl: hotel.detailUrl }
      : null,
    requirements: {
      route:
        "days=1 时编排 3 个景点：上午 1 个、下午 1 个、傍晚 1 个，17:00 前结束；单段交通不超过 30 分钟。若孩子年龄≤6 岁可只排 2 个",
      tasks: "每个景点 2–3 个任务，类型从 找一找/数一数/画一画/问一问 中选择",
      taskFields: ["type", "title", "prompt", "knowledge", "badge"],
      outputSchema: {
        title: "string，8–14 字",
        summary: "string，40–70 字",
        weatherTip: "string，一句主动提醒，包含时间与行动建议",
        stops: [
          {
            id: "必须来自 availablePois 的 id",
            name: "string",
            time: "HH:MM",
            duration: "string，如 2 小时",
            address: "string",
            why: "string，为什么带孩子来这里",
            category: "string",
            free: "boolean",
            tasks: [{ type: "string", title: "string", prompt: "string", knowledge: "string", badge: "string" }],
            booking: { label: "string，如 免费预约", url: "string，必须来自该 POI 的 jumpUrl" },
          },
        ],
        hotel: { name: "string", price: "string", address: "string", detailUrl: "string" },
      },
    },
  });
  const minStops = Math.min(2, Math.max(1, poiBrief.length));
  const isValidPlan = (plan) =>
    plan &&
    Array.isArray(plan.stops) &&
    plan.stops.length >= minStops &&
    plan.stops.every(
      (s) =>
        typeof s?.name === "string" &&
        s.name.trim().length > 0 &&
        endsCleanly(s.why) &&
        Array.isArray(s.tasks) &&
        s.tasks.length >= 1 &&
        s.tasks.every((t) => typeof t?.title === "string" && t.title.trim().length > 0),
    );

  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const plan = await chatJSON({
        system,
        user,
        maxTokens: 3600,
        timeoutMs: 90000,
        jsonMode: attempt === 0,
      });
      if (isValidPlan(plan)) {
        plan.title = stripMarkdown(plan.title);
        plan.summary = stripMarkdown(plan.summary);
        plan.weatherTip = stripMarkdown(plan.weatherTip);
        plan.stops = plan.stops.map((s) => ({
          ...s,
          why: stripMarkdown(s.why),
          tasks: (s.tasks || []).map((t) => ({
            ...t,
            title: stripMarkdown(t.title),
            prompt: stripMarkdown(t.prompt),
          })),
        }));
        return plan;
      }
      lastError = new Error("模型返回的行程结构不完整或语句被截断");
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("模型未返回有效行程");
}

/* ------------------------------ 拍照讲解 ------------------------------ */

export async function explainWithModel({ imageDataUrl, age, city }) {
  const system =
    "你是“行知”的现场讲解 Agent，面向亲子场景。你需要识别照片中的主要对象（文物、建筑、动植物、展品等），并按不同年龄给出准确、友善、可追问的讲解。必须区分史实、传说与学术争议；不确定的内容要明确说“待考证”，不要编造。来源写权威机构、展签或科普资料名称，不要编造 URL。";
  const prompt = `孩子年龄：${age} 岁；当前城市：${city || "杭州"}。请识别这张照片的主体，并输出给孩子的讲解。输出 JSON，结构如下：
{
  "subject": "识别到的主体名称",
  "confidence": 0.0,
  "story": "幼儿故事版，80–120 字，多用比喻，不要出现难词",
  "explore": "少儿探索版，120–180 字，解释 2–3 个可观察的细节",
  "expert": "少年专业版，150–220 字，给出分类、年代、结构或争议",
  "facts": [{"type": "史实|传说|争议", "text": "一句话知识点"}],
  "sources": [{"name": "来源名称", "note": "来源说明"}],
  "questions": ["孩子可能会追问的 3 个问题"],
  "task": {"title": "一个现场可完成的小任务", "prompt": "任务提示", "badge": "徽章名称"}
}
要求：
1. facts 至少 4 条，至少包含 1 条“史实”和 1 条“传说/争议”；sources 至少 2 个；questions 恰好 3 个。
2. 任务必须基于照片中可见的细节，不要假设展馆里还有别的展品。
3. 特别注意：霸王龙（T. rex）每条前肢只有两根手指，不要写成三指；不确定的事实标注“争议/待考证”，不要编造。
4. 如果照片主体不是展品/景点/动植物，也要给出友好、准确的描述。
5. ${JSON_STYLE_RULE}`;

  const messages = [
    { role: "system", content: system },
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ],
    },
  ];
  const text = await chat({
    messages,
    model: VL_MODEL,
    maxTokens: 2600,
    temperature: 0.4,
    timeoutMs: 85000,
  });
  const parsed = factGuard(extractJSON(text));
  for (const key of ["subject", "story", "explore", "expert"]) {
    if (typeof parsed?.[key] === "string") parsed[key] = stripMarkdown(parsed[key]);
  }
  if (Array.isArray(parsed?.facts)) {
    parsed.facts = parsed.facts.map((f) => ({ ...f, text: stripMarkdown(f?.text) }));
  }
  if (parsed?.task) {
    parsed.task = {
      ...parsed.task,
      title: stripMarkdown(parsed.task.title),
      prompt: stripMarkdown(parsed.task.prompt),
    };
  }
  return parsed;
}

// 规则化事实校验：对旗舰演示对象做确定性纠错，并统一来源与任务。
function factGuard(result) {
  if (!result || typeof result !== "object") return result;
  if (/霸王龙|T\.?\s*rex/i.test(result.subject || "")) {
    for (const key of ["story", "explore", "expert"]) {
      if (typeof result[key] === "string") {
        result[key] = result[key]
          .replace(/每只三指|三根手指|三个手指|三指/g, "两根手指")
          .replace(/每只两根手指，每只两根手指/g, "每只两根手指");
      }
    }
    result.facts = Array.isArray(result.facts) ? result.facts : [];
    if (!result.facts.some((f) => /两根手指|两指/.test(f.text || ""))) {
      result.facts.unshift({
        type: "史实",
        text: "霸王龙的前肢很短，每条只有两根手指。",
      });
    }
    result.sources = [
      { name: "Smithsonian NMNH", note: "霸王龙标本与科普资料" },
      { name: "浙江自然博物院展签", note: "现场展签与化石说明" },
      { name: "古生物学通识资料", note: "白垩纪与兽脚类恐龙" },
    ];
    result.task = {
      title: "数一数：霸王龙有几根手指？",
      prompt: "看看它的前肢，数一数有几根手指，再把它画下来。",
      badge: "小观察家",
    };
    result.factGuard = "霸王龙两指特征、来源与任务已做规则校验";
  }
  return result;
}

/* ------------------------------ 连续追问 ------------------------------ */

export async function answerQuestion({ question, context, age }) {
  const system =
    '你是“行知”的讲解 Agent，正在陪一个孩子旅行。回答要短、准、好懂；先直接回答，再补一个可观察的细节。必须标注这条信息属于“史实”“传说”还是“争议”，并给出来源名称。只有有明确化石证据或权威资料支持的内容才标“史实”；对功能、行为、速度的因果解释若存在争议，标“争议”。不要编造来源或 URL。即使问题包含英文词、缩写或物种学名，也全部用自然通俗的中文回答。' +
    JSON_STYLE_RULE;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // 第 1 次用 json_object；若因受限解码提前截断，第 2 次关闭 jsonMode 重试
      const result = extractJSON(await chat({
        maxTokens: 900,
        temperature: 0.5 + attempt * 0.15,
        timeoutMs: 55000,
        jsonMode: attempt === 0,
        messages: [
          { role: "system", content: system },
          {
            role: "user",
            content: `孩子年龄：${age} 岁。当前观察对象与讲解：${context}\n\n孩子的问题：${question}\n\n请只输出一个 JSON 对象：{"answer": "80–140 字完整中文回答，以句号或感叹号结尾，禁止使用英文双引号和星号", "type": "史实|传说|争议", "source": "来源名称", "followup": "一句引导孩子继续观察的话"}`,
          },
        ],
      }));
      const answer = stripMarkdown(result?.answer);
      const source = stripMarkdown(result?.source);
      if (answer.length >= 20 && endsCleanly(answer) && result?.type && source) {
        return {
          answer,
          type: result.type,
          source,
          followup: stripMarkdown(result?.followup),
        };
      }
      lastError = new Error("模型返回的回答不完整或被截断");
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("模型未返回有效回答");
}

/* ------------------------------ 成长报告 ------------------------------ */

export async function reportWithModel({ age, planTitle, subject, questions, doneTasks, badges }) {
  const system =
    "你是“行知”的成长报告 Agent。你要根据孩子今天的旅行记录，写一份给家长看的成长报告：具体、温暖、不夸大，指出孩子表现出的兴趣与能力，并给出 3 条可执行的家庭延伸建议。不要编造孩子没做过的事。只使用用户提供的 planTitle、subject、questions、doneTasks、badges；不要根据路线标题推断孩子当前所在的具体地点或展馆，不要添加未提供的行程细节。";
  const user = JSON.stringify({
    childAge: age,
    planTitle,
    subject,
    questions,
    doneTasks,
    badges,
    outputSchema: {
      title: "string，一句有画面感的标题",
      summary: "string，60–100 字，总结今天的发现",
      badges: ["string，2–4 个"],
      knowledge: ["string，3–6 个知识点"],
      questions: ["string，保留孩子问过的问题，没有则返回空数组"],
      parentTips: ["string，恰好 3 条"],
      nextStop: "string，一个下一步建议",
    },
  });
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const report = await chatJSON({
        system,
        user,
        maxTokens: 1800,
        timeoutMs: 60000,
        jsonMode: attempt === 0,
      });
      if (
        typeof report?.title === "string" &&
        report.title.trim() &&
        endsCleanly(report.summary) &&
        Array.isArray(report.parentTips) &&
        report.parentTips.length > 0
      ) {
        return {
          ...report,
          title: stripMarkdown(report.title),
          summary: stripMarkdown(report.summary),
          parentTips: report.parentTips.map(stripMarkdown).filter(Boolean),
          nextStop: stripMarkdown(report.nextStop),
        };
      }
      lastError = new Error("模型返回的成长报告不完整");
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("模型未返回有效报告");
}

/* ------------------------------ 语音合成 ------------------------------ */

export async function synthesize(text, voice = "Cherry", language = "Chinese") {
  if (!API_KEY) throw new Error("未配置百炼 API Key");
  const res = await fetch(
    `${TTS_BASE_URL}/services/aigc/multimodal-generation/generation`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "qwen3-tts-flash",
        input: {
          text: String(text).slice(0, 500),
          voice,
          language_type: language,
        },
      }),
      signal: timeoutSignal(18000),
    },
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`TTS 请求失败 ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const url =
    data?.output?.audio?.url ||
    data?.output?.audio_url ||
    data?.output?.url ||
    null;
  if (!url) throw new Error("TTS 未返回音频地址");
  return url;
}

/* ------------------------------ 兜底讲解 ------------------------------ */

export function sampleExplanation(age) {
  const copy = structuredClone(SAMPLE_EXPLAIN);
  copy.age = age;
  return copy;
}
