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
const inFlight = new Map();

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

function dedup(key, fn) {
  const pending = inFlight.get(key);
  if (pending) return pending;
  const promise = fn().finally(() => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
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
  return dedup(key, async () => {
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
        items: city === "杭州" ? fallbackPois(keyword) : [],
        source: "fallback",
        systemMessage: String(err.message || err),
      };
    }
  });
}

export async function searchHotel(city, { stars = "4", maxPrice = 600 } = {}) {
  const key = `hotel:${city}:${stars}:${maxPrice}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  return dedup(key, async () => {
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
        items: city === "杭州" ? [REAL_HOTEL] : [],
        source: "fallback",
        systemMessage: String(err.message || err),
      };
    }
  });
}

export async function searchKeyword(query) {
  const key = `kw:${query}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  return dedup(key, async () => {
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
  });
}

const CITY_POI_QUERIES = {
  杭州: ["浙江自然博物院", "西湖", "博物馆"],
  北京: ["国家自然博物馆", "故宫博物院", "中国科学技术馆"],
  西安: ["陕西历史博物馆", "秦始皇帝陵博物院", "西安博物院"],
  上海: ["上海自然博物馆", "上海科技馆", "上海博物馆"],
};

export function getCityPoiQueries(city) {
  return CITY_POI_QUERIES[city] || ["自然博物馆", "博物馆", "公园"];
}

export function pickPoisByRole(items, city = "杭州", groups = []) {
  if (city === "杭州") {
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

  // 非杭州城市：按每组查询优先取一个去重 POI（同时过滤同一场馆的子展厅），保证 3 个站点彼此独立且真实属于目标城市
  const picked = [];
  const seen = new Set();
  const baseName = (name) => String(name || "").split(/[-—(（]/)[0].trim();
  const add = (p) => {
    if (!p || !p.name) return false;
    const key = p.id || p.name;
    const root = baseName(p.name);
    if (seen.has(key) || seen.has(p.name) || (root && seen.has(`root:${root}`))) return false;
    seen.add(key);
    seen.add(p.name);
    if (root) seen.add(`root:${root}`);
    picked.push(p);
    return true;
  };
  for (const list of groups) {
    if (picked.length >= 3) break;
    const first = (list || []).find((p) => {
      if (!p?.name) return false;
      const root = baseName(p.name);
      return !seen.has(p.id || p.name) && !seen.has(p.name) && !(root && seen.has(`root:${root}`));
    });
    if (first) add(first);
  }
  for (const p of items) {
    if (picked.length >= 3) break;
    add(p);
  }
  return picked;
}
