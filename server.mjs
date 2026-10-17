import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isLive,
  planWithModel,
  explainWithModel,
  answerQuestion,
  reportWithModel,
  synthesize,
  sampleExplanation,
} from "./lib/bailian.mjs";
import { searchPoi, searchHotel, pickPoisByRole } from "./lib/flyai.mjs";
import {
  DEMO_PLAN,
  DEMO_REPORT,
  REAL_HOTEL,
  REAL_POIS,
} from "./data/demo.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 15 * 1024 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function sendJSON(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("请求体过大"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("JSON 解析失败"));
      }
    });
    req.on("error", reject);
  });
}

async function serveStatic(res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.join(PUBLIC_DIR, path.normalize(safePath));
  if (!filePath.startsWith(PUBLIC_DIR) || !existsSync(filePath)) {
    sendJSON(res, 404, { error: "Not found" });
    return;
  }
  const stat = statSync(filePath);
  if (stat.isDirectory()) {
    sendJSON(res, 404, { error: "Not found" });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const data = await readFile(filePath);
  const noCache = [".html", ".css", ".js", ".mjs"].includes(ext);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": data.length,
    "Cache-Control": noCache ? "no-store" : "public, max-age=3600",
  });
  res.end(data);
}

function attachInventory(stop, pois, index) {
  const matched =
    pois.find((p) => String(p.id) === String(stop.id)) ||
    pois.find((p) => p.name === stop.name) ||
    pois.find((p) => p.name.includes(stop.name) || stop.name.includes(p.name)) ||
    pois[index] ||
    null;
  if (!matched) return stop;
  return {
    ...stop,
    id: matched.id || stop.id,
    name: stop.name || matched.name,
    address: matched.address || stop.address,
    category: matched.category || stop.category,
    free: typeof matched.free === "boolean" ? matched.free : stop.free,
    mainPic: matched.mainPic || "",
    booking: {
      label:
        stop.booking?.label ||
        (matched.free ? "免费预约" : "查看门票"),
      url: matched.jumpUrl || stop.booking?.url || "",
    },
  };
}

async function buildPlan(body) {
  const age = Math.min(15, Math.max(4, Number(body.age) || 7));
  const interests = Array.isArray(body.interests) && body.interests.length
    ? body.interests.slice(0, 6)
    : ["恐龙", "绘画"];
  const city = String(body.city || "杭州");
  const days = Number(body.days) || 1;

  const [natureRes, lakeRes, museumRes, hotelRes] = await Promise.all([
    searchPoi(city, "浙江自然博物院"),
    searchPoi(city, "西湖"),
    searchPoi(city, "博物馆"),
    searchHotel(city, { stars: "4", maxPrice: 600 }),
  ]);
  const pois = pickPoisByRole([
    ...natureRes.items,
    ...lakeRes.items,
    ...museumRes.items,
  ]);
  const hotel =
    hotelRes.items.find((h) => h.name.includes("和颐至尚")) ||
    hotelRes.items[0] ||
    REAL_HOTEL;

  const meta = {
    ai: isLive(),
    flyai:
      natureRes.source === "live" &&
      lakeRes.source === "live" &&
      museumRes.source === "live"
        ? "live"
        : "fallback",
  };

  if (isLive()) {
    try {
      const generated = await planWithModel({
        age,
        interests,
        city,
        days,
        pois,
        hotel,
      });
      if (!Array.isArray(generated.stops) || generated.stops.length === 0) {
        throw new Error("模型未返回有效行程");
      }
      const stops = generated.stops
        .slice(0, 4)
        .map((stop, index) => attachInventory(stop, pois, index));
      return {
        ...generated,
        stops,
        hotel: { ...hotel, ...(generated.hotel || {}) },
        meta,
      };
    } catch (err) {
      console.warn("[plan] 模型规划失败，使用本地行程:", err.message);
      meta.fallbackReason = String(err.message || err).slice(0, 200);
    }
  }

  const fallback = structuredClone(DEMO_PLAN);
  fallback.stops = fallback.stops.map((stop, index) =>
    attachInventory(stop, pois, index),
  );
  fallback.hotel = hotel || REAL_HOTEL;
  return { ...fallback, meta };
}

function fallbackAnswer(question) {
  const q = String(question || "");
  if (/牙|咬|齿/.test(q)) {
    return {
      answer:
        "霸王龙的牙齿像香蕉一样粗，边缘还有小锯齿，适合咬碎骨头。科学家从化石和牙齿磨损痕迹推断，它可能连骨头一起吃。这是“史实”。",
      type: "史实",
      source: "浙江自然博物院展签",
      followup: "再看看它的牙齿，是一排一样大，还是大小不同？",
    };
  }
  if (/前爪|手指|前肢|手/.test(q)) {
    return {
      answer:
        "霸王龙的前肢很短，只有两根手指。它为什么这么短，科学家还没有完全一致的答案：有人猜是用来抓住猎物，也有人认为是退化后的结果。所以这是“争议”。",
      type: "争议",
      source: "古生物学通识资料",
      followup: "如果它的前爪够不到嘴，那它吃东西主要靠什么？",
    };
  }
  if (/鸟|灭绝|鸡|后代/.test(q)) {
    return {
      answer:
        "现代科学普遍认为，鸟类是兽脚类恐龙的直系后代。也就是说，恐龙并没有完全消失，今天的鸟就是它们的远房亲戚。这是“史实”。",
      type: "史实",
      source: "Smithsonian NMNH",
      followup: "看看博物馆里的鸟，它的哪些特征和恐龙有点像？",
    };
  }
  if (/画|颜色|为什么/.test(q)) {
    return {
      answer:
        "好问题！关于恐龙的颜色，科学家主要通过化石中的色素体来推测，但很多恐龙的真实颜色仍然没有定论。先把你看到的骨架画下来，颜色可以大胆想象。这是“争议”。",
      type: "争议",
      source: "古生物学通识资料",
      followup: "你画里的恐龙是什么颜色？为什么选这个颜色？",
    };
  }
  return {
    answer:
      "好问题！这个问题需要更多证据。行知先把它记在“待考证”里，我们可以看看展签，或者回家一起查一查。",
    type: "争议",
    source: "待考证",
    followup: "你觉得可以在哪里找到答案？",
  };
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname === "/api/health" && req.method === "GET") {
      sendJSON(res, 200, {
        live: isLive(),
        flyai: true,
        models: {
          chat: process.env.BAILIAN_CHAT_MODEL || "qwen3.8-max",
          vision: process.env.BAILIAN_VL_MODEL || "qwen3-vl-plus",
        },
      });
      return;
    }

    if (pathname === "/api/plan" && req.method === "POST") {
      const body = await readBody(req);
      const plan = await buildPlan(body);
      sendJSON(res, 200, plan);
      return;
    }

    if (pathname === "/api/explain" && req.method === "POST") {
      const body = await readBody(req);
      if (!body.image || typeof body.image !== "string") {
        sendJSON(res, 400, { error: "缺少照片" });
        return;
      }
      const age = Math.min(15, Math.max(4, Number(body.age) || 7));
      if (isLive()) {
        try {
          const result = await explainWithModel({
            imageDataUrl: body.image,
            age,
            city: body.city,
          });
          sendJSON(res, 200, { ...result, meta: { ai: true } });
          return;
        } catch (err) {
          console.warn("[explain] 视觉模型失败，使用示例讲解:", err.message);
          sendJSON(res, 200, {
            ...sampleExplanation(age),
            meta: {
              ai: false,
              fallbackReason: String(err.message || err).slice(0, 200),
            },
          });
          return;
        }
      }
      sendJSON(res, 200, { ...sampleExplanation(age), meta: { ai: false } });
      return;
    }

    if (pathname === "/api/ask" && req.method === "POST") {
      const body = await readBody(req);
      const question = String(body.question || "").trim();
      if (!question) {
        sendJSON(res, 400, { error: "问题不能为空" });
        return;
      }
      const age = Math.min(15, Math.max(4, Number(body.age) || 7));
      if (isLive()) {
        try {
          const result = await answerQuestion({
            question,
            context: String(body.context || "").slice(0, 1200),
            age,
          });
          sendJSON(res, 200, { ...result, meta: { ai: true } });
          return;
        } catch (err) {
          console.warn("[ask] 模型回答失败，使用本地回答:", err.message);
          sendJSON(res, 200, {
            ...fallbackAnswer(question),
            meta: {
              ai: false,
              fallbackReason: String(err.message || err).slice(0, 200),
            },
          });
          return;
        }
      }
      sendJSON(res, 200, { ...fallbackAnswer(question), meta: { ai: false } });
      return;
    }

    if (pathname === "/api/report" && req.method === "POST") {
      const body = await readBody(req);
      const age = Math.min(15, Math.max(4, Number(body.age) || 7));
      const questions = Array.isArray(body.questions) ? body.questions.slice(0, 20) : [];
      const doneTasks = Array.isArray(body.doneTasks) ? body.doneTasks.slice(0, 20) : [];
      const badges = Array.isArray(body.badges) ? body.badges.slice(0, 10) : [];
      if (isLive()) {
        try {
          const result = await reportWithModel({
            age,
            planTitle: String(body.planTitle || ""),
            subject: String(body.subject || ""),
            questions,
            doneTasks,
            badges,
          });
          sendJSON(res, 200, {
            ...result,
            questions: questions.length ? questions : result.questions,
            meta: { ai: true },
          });
          return;
        } catch (err) {
          console.warn("[report] 模型失败，使用本地报告:", err.message);
        }
      }
      sendJSON(res, 200, {
        ...structuredClone(DEMO_REPORT),
        badges: badges.length ? badges : DEMO_REPORT.badges,
        questions: questions.length ? questions : DEMO_REPORT.questions,
        summary: `你完成了 ${doneTasks.length} 个探索任务，提出了 ${questions.length} 个问题，还拿到了 ${badges.length || 3} 枚徽章。你把恐龙、叶子和水晶杯连成了一条自己的知识线。`,
        meta: { ai: false },
      });
      return;
    }

    if (pathname === "/api/tts" && req.method === "POST") {
      const body = await readBody(req);
      const text = String(body.text || "").trim();
      if (!text) {
        sendJSON(res, 400, { error: "缺少文本" });
        return;
      }
      try {
        const url = await synthesize(text);
        sendJSON(res, 200, { url });
      } catch (err) {
        console.warn("[tts] 失败:", err.message);
        sendJSON(res, 200, { url: null, error: String(err.message || err).slice(0, 200) });
      }
      return;
    }

    if (req.method === "GET") {
      await serveStatic(res, pathname);
      return;
    }

    sendJSON(res, 405, { error: "Method not allowed" });
  } catch (err) {
    console.error("[server]", err);
    sendJSON(res, 500, { error: String(err.message || err) });
  } finally {
    const ms = Date.now() - started;
    console.log(`${req.method} ${pathname} ${res.statusCode} ${ms}ms`);
  }
});

server.listen(PORT, () => {
  console.log(`行知原型已启动: http://127.0.0.1:${PORT}`);
  console.log(
    `模式: ${isLive() ? "百炼在线 + FlyAI" : "本地演示模式（未配置 API Key）"}`,
  );
});
