import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { REAL_POIS, REAL_HOTEL } from "../data/demo.mjs";

const execFileAsync = promisify(execFile);
const FLYAI_BIN = fileURLToPath(
  new URL("../node_modules/.bin/flyai", import.meta.url),
);

const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map();

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  cache.set(key, { at: Date.now(), value });
}

// FlyAI 体验版接口有速率限制，串行调用并做一次 429 重试。
let queue = Promise.resolve();

function enqueue(task) {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

async function runFlyaiOnce(args, timeoutMs) {
  const { stdout } = await execFileAsync(FLYAI_BIN, args, {
    timeout: timeoutMs,
    maxBuffer: 20 * 1024 * 1024,
    env: process.env,
  });
  const parsed = JSON.parse(String(stdout || "").trim());
  const items = parsed?.data?.itemList;
  if (!Array.isArray(items)) throw new Error("flyai 返回结构异常");
  return { items, systemMessage: parsed?.systemMessage || "" };
}

function runFlyai(args, timeoutMs = 45000) {
  return enqueue(async () => {
    try {
      return await runFlyaiOnce(args, timeoutMs);
    } catch (err) {
      if (!String(err.message || err).includes("429")) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return runFlyaiOnce(args, timeoutMs);
    }
  });
}

function normalizePoi(item) {
  return {
    id: String(item.id || ""),
    name: item.name || "",
    address: item.address || "",
    category: item.category || "景点",
    description: item.description || "",
    free: item.freePoiStatus === "FREE",
    freeStatus: item.freePoiStatus || "",
    rank: item.listRank || "",
    mainPic: item.mainPic || "",
    jumpUrl: item.jumpUrl || "",
    latitude: item.latitude || "",
    longitude: item.longitude || "",
  };
}

function normalizeHotel(item) {
  return {
    id: String(item.shId || item.id || ""),
    name: item.name || "",
    address: item.address || "",
    star: item.star || "",
    price: item.price || "",
    interestsPoi: item.interestsPoi || "",
    mainPic: item.mainPic || "",
    detailUrl: item.detailUrl || "",
  };
}

function fallbackPois(keyword) {
  const all = Object.values(REAL_POIS);
  if (!keyword) return all;
  const hits = all.filter(
    (p) =>
      p.name.includes(keyword) ||
      (p.description || "").includes(keyword) ||
      (p.category || "").includes(keyword),
  );
  return hits.length ? hits : all;
}

export async function searchPoi(city, keyword) {
  const key = `poi:${city}:${keyword}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  try {
    const { items, systemMessage } = await runFlyai([
      "search-poi",
      "--city-name",
      city,
      "--keyword",
      keyword,
    ]);
    const normalized = items.map(normalizePoi).filter((p) => p.name);
    const result = {
      items: normalized,
      source: "live",
      systemMessage,
    };
    cacheSet(key, result);
    return result;
  } catch (err) {
    console.warn("[flyai] search-poi 失败，使用本地兜底:", err.message);
    return {
      items: fallbackPois(keyword),
      source: "fallback",
      systemMessage: String(err.message || err),
    };
  }
}

export async function searchHotel(city, { stars = "4", maxPrice = 600 } = {}) {
  const key = `hotel:${city}:${stars}:${maxPrice}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  try {
    const { items, systemMessage } = await runFlyai([
      "search-hotel",
      "--dest-name",
      city,
      "--hotel-stars",
      String(stars),
      "--max-price",
      String(maxPrice),
    ]);
    const normalized = items.map(normalizeHotel).filter((h) => h.name);
    const result = { items: normalized, source: "live", systemMessage };
    cacheSet(key, result);
    return result;
  } catch (err) {
    console.warn("[flyai] search-hotel 失败，使用本地兜底:", err.message);
    return {
      items: [REAL_HOTEL],
      source: "fallback",
      systemMessage: String(err.message || err),
    };
  }
}

export async function searchKeyword(query) {
  const key = `kw:${query}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  try {
    const { items, systemMessage } = await runFlyai([
      "keyword-search",
      "--query",
      query,
    ]);
    const normalized = items
      .map((it) => it.info || it)
      .filter((it) => it.title)
      .map((it) => ({
        title: it.title,
        jumpUrl: it.jumpUrl || "",
        picUrl: it.picUrl || "",
        price: it.price || "",
      }));
    const result = { items: normalized, source: "live", systemMessage };
    cacheSet(key, result);
    return result;
  } catch (err) {
    return { items: [], source: "fallback", systemMessage: String(err.message || err) };
  }
}

export function pickPoisByRole(items) {
  const byName = (needle) =>
    items.find((p) => p.name.includes(needle)) || null;
  const nature =
    byName("自然博物院") || byName("自然博物馆") || REAL_POIS.natureMuseum;
  const lake =
    byName("西湖风景名胜区") || byName("西湖") || REAL_POIS.westLake;
  const museum =
    byName("杭州博物馆") || byName("浙江省博物馆") || REAL_POIS.hangzhouMuseum;
  const unique = [];
  for (const p of [nature, lake, museum]) {
    if (p && !unique.some((u) => u.name === p.name)) unique.push(p);
  }
  return unique;
}
