const STORAGE_KEY = "xingzhi.v1";

const defaultState = {
  profile: { age: 7, interests: ["恐龙", "绘画"], city: "杭州", days: 1 },
  plan: null,
  explain: null,
  explainMode: "explore",
  photo: null,
  messages: [],
  asked: [],
  doneTasks: [],
  badges: [],
  report: null,
};

let state = loadState();
let currentAudio = null;
let toastTimer = null;
let askInFlight = false;
let sampleLoading = false;
let ttsState = "idle";
let ttsRun = 0;
let ttsAbortController = null;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(defaultState);
    const saved = JSON.parse(raw);
    return {
      ...structuredClone(defaultState),
      ...saved,
      profile: { ...defaultState.profile, ...(saved.profile || {}) },
      messages: Array.isArray(saved.messages) ? saved.messages.filter((m) => !m?.typing) : [],
      photo: null,
    };
  } catch {
    return structuredClone(defaultState);
  }
}

function saveState() {
  const { photo, ...persistable } = state;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    /* 本地存储不可用时忽略 */
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function safeUrl(url) {
  return typeof url === "string" && /^https:\/\//.test(url) ? url : "";
}

function stripMd(text) {
  return String(text ?? "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/(^|\n)#{1,4}\s+/g, "$1");
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

function showLoading(title, sub, journeySpec, abortController = null) {
  const box = $("#loading-box");
  journey.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (journey.lastFocused) journey.lastFocused.blur();
  box.classList.remove("has-journey", "is-done");
  $(".loading-orbit", box).classList.remove("hidden");
  $("#loading-sub").classList.remove("hidden");
  $("#journey-map").classList.add("hidden");
  $("#journey-steps").classList.add("hidden");
  $("#journey-slow").classList.add("hidden");
  $("#loading-title").textContent = title || "行知正在准备…";
  $("#loading-sub").textContent = sub || "把真实景点、飞猪商品和孩子的兴趣编排在一起";
  $("#loading-overlay").classList.remove("hidden");
  box.focus({ preventScroll: true });
  if (journeySpec) startJourney(title || "行知正在准备", journeySpec, abortController);
}

function hideLoading() {
  const j = journey;
  j.run += 1;
  j.active = false;
  j.finishing = false;
  j.abortController = null;
  cancelAnimationFrame(j.raf);
  j.raf = 0;
  $("#loading-overlay").classList.add("hidden");
  if (j.lastFocused && document.contains(j.lastFocused) && !j.lastFocused.disabled) {
    j.lastFocused.focus({ preventScroll: true });
  }
  j.lastFocused = null;
}

function cancelJourney() {
  const j = journey;
  if (!j.active || j.finishing) return;
  j.userCancelled = true;
  const ctrl = j.abortController;
  hideLoading();
  ctrl?.abort();
  toast("已取消生成");
}

// 结果回来后让路线一口气画完、插上旗，再收起遮罩
function finishLoading() {
  const j = journey;
  if (!j.active || document.hidden) {
    hideLoading();
    return Promise.resolve();
  }
  cancelAnimationFrame(j.raf);
  j.raf = 0;
  const run = ++j.run;
  const from = j.progress;
  const start = performance.now();
  j.finishing = true;
  j.slow = false;
  j.slowEl.classList.add("hidden");

  if (prefersReducedMotion()) {
    paintJourney(1);
    $("#loading-title").textContent = j.doneText;
    return new Promise((resolve) => {
      setTimeout(() => {
        if (j.run === run) hideLoading();
        resolve();
      }, 550);
    });
  }

  return new Promise((resolve) => {
    const tick = (now) => {
      if (j.run !== run) return resolve();
      const k = Math.min(1, (now - start) / (240 + 220 * (1 - from)));
      paintJourney(k < 1 ? from + (1 - from) * (1 - (1 - k) ** 3) : 1);
      if (k < 1) {
        j.raf = requestAnimationFrame(tick);
      } else {
        j.raf = 0;
        $("#loading-title").textContent = j.doneText;
        setTimeout(() => {
          if (j.run === run) hideLoading();
          resolve();
        }, 700);
      }
    };
    j.raf = requestAnimationFrame(tick);
  });
}

/* ------------------------------ 生成过程动画 ------------------------------ */

// 一次生成通常要多久（秒）。路线按这个节奏画；实际更慢时只放慢，不假装完成。
const JOURNEYS = {
  plan: (profile) => ({
    expect: 21,
    done: "路线编排好了，出发",
    steps: [
      { title: "读取飞猪实时景点与酒店", caption: `正在查询${profile.city}的真实景点和酒店` },
      { title: `挑选适合 ${profile.age} 岁的站点`, caption: "按孩子的年龄和兴趣，把站点排成一条顺路的线" },
      { title: "设计每个站点的探索任务", caption: "找一找、数一数、画一画，让孩子动手动眼" },
      { title: "整理贴士与住宿，编排成手册", caption: "串起游览节奏、行前贴士和就近酒店" },
    ],
  }),
  report: ({ asked, doneTasks }) => ({
    expect: 7.5,
    done: "成长报告整理好了",
    steps: [
      asked.length
        ? { title: "回顾今天问过的问题", caption: "把每个“为什么”按类型整理好" }
        : { title: "回顾今天的发现", caption: "看看今天拍下了什么、读懂了什么" },
      doneTasks.length
        ? { title: "整理完成的任务与徽章", caption: "数一数今天收集到的成长印记" }
        : { title: "整理今天的任务与徽章", caption: "把走过的站点和做过的任务摆在一起" },
      { title: "提炼今天弄懂的知识", caption: "从讲解和追问里挑出真正记住的" },
      { title: "写给家长的三条建议", caption: "下一步去哪儿、怎么接着引导" },
    ],
  }),
};

// 路线画到哪里，对应的那一步开始亮起（占全程的比例）
const JOURNEY_STOPS = [0, 0.18, 0.38, 0.6];

const journey = {
  run: 0,
  raf: 0,
  active: false,
  finishing: false,
  userCancelled: false,
  abortController: null,
  lastFocused: null,
  progress: 0,
  slow: false,
  length: 0,
  items: [],
};

function journeyProgress(elapsed, expect) {
  // 预期时间内匀速画到 94%，之后只慢慢往前挪，等真实结果回来再补完
  if (elapsed <= expect) return 0.94 * (elapsed / expect);
  return 0.94 + 0.03 * (1 - Math.exp(-(elapsed - expect) / 20));
}

function startJourney(title, spec, abortController = null) {
  const j = journey;
  const run = ++j.run;
  cancelAnimationFrame(j.raf);
  j.active = true;
  j.finishing = false;
  j.userCancelled = false;
  j.abortController = abortController;
  j.progress = 0;
  j.slow = false;
  j.doneText = spec.done;

  j.box = $("#loading-box");
  j.box.classList.add("has-journey");
  $(".loading-orbit", j.box).classList.add("hidden");
  $("#loading-sub").classList.add("hidden");
  $("#loading-title").innerHTML = `${esc(title)}<span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>`;
  $("#journey-map").classList.remove("hidden");
  $("#journey-steps").classList.remove("hidden");

  const steps = $("#journey-steps");
  const nodes = $("#journey-nodes");
  steps.innerHTML = spec.steps
    .map(
      (step) => `<li class="journey-step">
        <span class="step-mark"><svg class="icon"><use href="#i-check"/></svg></span>
        <div class="step-text"><strong>${esc(step.title)}</strong><p>${esc(step.caption)}</p></div>
      </li>`,
    )
    .join("");
  nodes.innerHTML = spec.steps
    .map(
      () => `<g class="journey-node">
        <circle class="ring" r="5.5"/>
        <path class="tick" d="m-2.6 0.2 1.8 1.8 3.4-4"/>
      </g>`,
    )
    .join("");

  j.track = $("#journey-track");
  j.draw = $("#journey-draw");
  j.traveler = $("#journey-traveler");
  j.slowEl = $("#journey-slow");
  j.length = j.track.getTotalLength();
  j.draw.style.strokeDasharray = String(j.length);

  const at = (ratio) => j.track.getPointAtLength(j.length * ratio);
  const place = (el, point) =>
    el.setAttribute("transform", `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
  j.items = spec.steps.map((_, index) => {
    const node = nodes.children[index];
    place(node, at(JOURNEY_STOPS[index]));
    return { step: steps.children[index], node, state: null };
  });
  const end = at(1);
  const endDot = $("#journey-end");
  if (endDot) {
    endDot.setAttribute("cx", end.x.toFixed(1));
    endDot.setAttribute("cy", end.y.toFixed(1));
  }
  place($("#journey-flag-wrap"), { x: end.x, y: end.y - 2 });

  paintJourney(0);
  const start = performance.now();
  const reduced = prefersReducedMotion();
  let lastPaint = 0;
  const tick = (now) => {
    if (j.run !== run || j.finishing) return;
    if (!reduced || now - lastPaint >= 250) {
      lastPaint = now;
      paintJourney(journeyProgress((now - start) / 1000, spec.expect));
    }
    j.raf = requestAnimationFrame(tick);
  };
  j.raf = requestAnimationFrame(tick);
}

function paintJourney(p) {
  const j = journey;
  j.progress = p;
  j.draw.style.strokeDashoffset = String(j.length * (1 - p));
  const at = j.track.getPointAtLength(j.length * p);
  j.traveler.setAttribute("transform", `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
  j.items.forEach((item, index) => {
    const doneAt = JOURNEY_STOPS[index + 1] ?? 1;
    let name;
    if (p >= doneAt) {
      name = "is-done";
    } else if (j.finishing) {
      // 补完冲刺阶段不再临时展开未经过步骤的副标题，减少高度闪烁
      name = item.state === "is-active" ? "is-active" : "";
    } else if (p >= JOURNEY_STOPS[index]) {
      name = "is-active";
    } else {
      name = "";
    }
    if (item.state === name) return;
    item.state = name;
    item.step.className = `journey-step ${name}`.trim();
    item.node.setAttribute("class", `journey-node ${name}`.trim());
  });
  const slow = !j.finishing && p >= 0.94 && p < 1;
  if (slow !== j.slow) {
    j.slow = slow;
    j.slowEl.classList.toggle("hidden", !slow);
  }
  j.box.classList.toggle("is-done", p >= 1);
}

// 请求超时或被中断时，给人看得懂的提示
function errorText(err, fallback) {
  return err?.name === "TimeoutError" || err?.name === "AbortError"
    ? "等得太久了，请再试一次"
    : err?.message || fallback;
}

async function api(path, body, { timeoutMs = 90000, signal: externalSignal } = {}) {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    const timeoutErr = new Error("Request timed out");
    timeoutErr.name = "TimeoutError";
    controller.abort(timeoutErr);
  }, timeoutMs);
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) throw new Error(data?.error || `请求失败（${res.status}）`);
    return data;
  } catch (err) {
    if (controller.signal.aborted && controller.signal.reason?.name === "TimeoutError") {
      throw controller.signal.reason;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

/* ------------------------------ 导航 ------------------------------ */

function go(screen) {
  if (screen === "plan" && !state.plan) {
    toast("先做一份探索手册吧");
    screen = "home";
  }
  if (screen !== "explain") stopSpeech();
  $$(".screen").forEach((el) => el.classList.remove("is-active"));
  const target = $(`#screen-${screen}`);
  if (target) {
    target.classList.add("is-active");
    target.scrollTop = 0;
  }
  if (screen === "plan" && state.plan) renderPlan();
  $$(".tabbar button").forEach((btn) => {
    const active =
      (screen === "plan" && btn.dataset.go === "plan") ||
      (screen === "explain" && btn.dataset.go === "explain") ||
      (screen === "report" && btn.dataset.go === "report");
    btn.classList.toggle("is-active", active);
  });
  if (screen === "report") renderReport();
}

/* ------------------------------ 首页 ------------------------------ */

function renderHome() {
  const { age, interests, city, days } = state.profile;
  $("#age").value = age;
  $("#age-value").textContent = age;
  updateRange(age);
  $$("#interest-chips .chip").forEach((chip) => {
    chip.classList.toggle("is-active", interests.includes(chip.dataset.interest));
  });
  $$("#city-chips .chip").forEach((chip) => {
    chip.classList.toggle("is-active", chip.dataset.city === city);
  });
  $$("#days-seg button").forEach((btn) => {
    btn.classList.toggle("is-active", Number(btn.dataset.days) === days);
  });
  const cont = $("#continue-card");
  if (state.plan) {
    cont.classList.remove("hidden");
    $("#continue-title").textContent = state.plan.title || "继续出发";
  } else {
    cont.classList.add("hidden");
  }
}

function updateRange(age) {
  const pct = Math.round(((age - 4) / 11) * 100);
  $("#age").style.background = `linear-gradient(90deg, var(--teal) 0%, var(--teal) ${pct}%, var(--bg-deep) ${pct}%, var(--bg-deep) 100%)`;
}

async function generatePlan() {
  if (journey.active) return;
  const btn = $("#generate-btn");
  btn.disabled = true;
  const controller = new AbortController();
  showLoading("行知正在编排今天的路线", null, JOURNEYS.plan(state.profile), controller);
  try {
    const plan = await api(
      "/api/plan",
      {
        age: state.profile.age,
        interests: state.profile.interests,
        city: state.profile.city,
        days: state.profile.days,
      },
      { timeoutMs: 105000, signal: controller.signal },
    );
    state.plan = plan;
    state.report = null;
    saveState();
    await finishLoading();
    go("plan");
    toast(plan.meta?.ai ? "手册已生成 · 百炼在线" : "手册已生成 · 示例模式");
  } catch (err) {
    if (journey.userCancelled) return;
    hideLoading();
    toast(errorText(err, "生成失败，请重试"));
  } finally {
    btn.disabled = false;
  }
}

/* ------------------------------ 行程 ------------------------------ */

function normalizeTaskType(type) {
  return ["找一找", "数一数", "画一画", "问一问"].includes(type) ? type : "找一找";
}

function renderPlan() {
  const plan = state.plan;
  if (!plan) return;
  $("#plan-title").textContent = plan.title || "今天的探索手册";
  $("#plan-summary").textContent = plan.summary || "";
  $("#weather-tip").textContent = plan.weatherTip || "跟着孩子的节奏走，累了就休息一下。";

  const meta = [
    `${state.profile.age} 岁`,
    state.profile.interests.join(" · "),
    state.profile.city,
    plan.meta?.ai ? "百炼生成" : "示例行程",
    plan.meta?.flyai === "live" ? "FlyAI 实时库存" : "本地商品链接",
  ];
  $("#plan-meta").innerHTML = meta.map((m) => `<span>${esc(m)}</span>`).join("");

  $("#stops").innerHTML = (plan.stops || [])
    .map((stop) => {
      const tasks = (stop.tasks || [])
        .map((task) => {
          const type = normalizeTaskType(task.type);
          return `<div class="task-item">
            <span class="task-type" data-type="${esc(type)}">${esc(type)}</span>
            <div class="task-body"><strong>${esc(task.title)}</strong><p>${esc(task.prompt || "")}</p></div>
          </div>`;
        })
        .join("");
      const url = safeUrl(stop.booking?.url);
      const booking = url
        ? `<a class="booking-link" href="${esc(url)}" target="_blank" rel="noopener"><svg class="icon"><use href="#i-ticket"/></svg>${esc(stop.booking?.label || "去飞猪看看")}</a>`
        : "";
      return `<div class="stop">
        <span class="stop-dot"></span>
        <div class="stop-card">
          <div class="stop-top">
            <span class="stop-time"><svg class="icon"><use href="#i-clock"/></svg>${esc(stop.time || "")}</span>
            <span class="stop-duration">${esc(stop.duration || "")}</span>
          </div>
          <h3>${esc(stop.name)}</h3>
          <div class="stop-address"><svg class="icon"><use href="#i-pin"/></svg><span>${esc(stop.address || "")}</span></div>
          <p class="stop-why">${esc(stop.why || "")}</p>
          <div class="tasks">${tasks}</div>
          ${booking}
        </div>
      </div>`;
    })
    .join("");

  const hotel = plan.hotel;
  const hotelCard = $("#hotel-card");
  const hotelUrl = safeUrl(hotel?.detailUrl);
  if (hotel && hotel.name) {
    hotelCard.classList.remove("hidden");
    hotelCard.innerHTML = `
      ${hotel.mainPic ? `<img src="${esc(safeUrl(hotel.mainPic))}" alt="" onerror="this.remove()">` : ""}
      <div class="hotel-info">
        <span class="eyebrow">住得近一点</span>
        <h4>${esc(hotel.name)}</h4>
        <p>${esc(hotel.address || hotel.interestsPoi || "")}</p>
        ${hotelUrl ? `<a href="${esc(hotelUrl)}" target="_blank" rel="noopener">去飞猪看看 →</a>` : ""}
      </div>
      <div class="hotel-price">${esc(hotel.price || "")}<small>起/晚</small></div>`;
  } else {
    hotelCard.classList.add("hidden");
  }
  $("#screen-plan").scrollTop = 0;
}

/* ------------------------------ 发现 ------------------------------ */

const EXPLAIN_STOPS = [0, 0.22, 0.48, 0.74];

const explainAnim = {
  run: 0,
  raf: 0,
  active: false,
  finishing: false,
  userCancelled: false,
  abortController: null,
  progress: 0,
  slow: false,
  length: 0,
  items: [],
};

function explainStepsFor(age) {
  return [
    { title: "识别照片里的主角", caption: "先看清展品、建筑或动植物的轮廓与细节" },
    { title: "翻查权威科普与展签资料", caption: "核对名称、年代和背后的科学依据" },
    { title: "区分史实、传说与争议", caption: "有证据的标史实，待讨论的标争议" },
    { title: `写好适合 ${age} 岁的三套讲法`, caption: "故事版、探索版、专业版，再配一个现场小任务" },
  ];
}

function startExplainLoading(age, abortController) {
  const a = explainAnim;
  const run = ++a.run;
  cancelAnimationFrame(a.raf);
  a.active = true;
  a.finishing = false;
  a.userCancelled = false;
  a.abortController = abortController;
  a.progress = 0;
  a.slow = false;

  a.card = $("#explain-loading");
  a.card.classList.remove("hidden", "is-done");
  $("#photo-wrap").classList.add("is-scanning");
  $("#explain-slow").classList.add("hidden");
  $("#explain-load-title").innerHTML =
    '行知正在仔细观察<span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>';

  const specSteps = explainStepsFor(age);
  const steps = $("#explain-steps");
  const nodes = $("#explain-nodes");
  steps.innerHTML = specSteps
    .map(
      (step) => `<li class="journey-step">
        <span class="step-mark"><svg class="icon"><use href="#i-check"/></svg></span>
        <div class="step-text"><strong>${esc(step.title)}</strong><p>${esc(step.caption)}</p></div>
      </li>`,
    )
    .join("");
  nodes.innerHTML = specSteps
    .map(
      () => `<g class="journey-node">
        <circle class="ring" r="5"/>
        <path class="tick" d="m-2.4 0.2 1.6 1.6 3.1-3.6"/>
      </g>`,
    )
    .join("");

  a.track = $("#explain-track");
  a.draw = $("#explain-draw");
  a.traveler = $("#explain-traveler");
  a.slowEl = $("#explain-slow");
  a.length = a.track.getTotalLength();
  a.draw.style.strokeDasharray = String(a.length);

  const at = (ratio) => a.track.getPointAtLength(a.length * ratio);
  const place = (el, point) =>
    el.setAttribute("transform", `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
  a.items = specSteps.map((_, index) => {
    const node = nodes.children[index];
    place(node, at(EXPLAIN_STOPS[index]));
    return { step: steps.children[index], node, state: null };
  });
  const end = at(1);
  const endDot = $("#explain-end");
  if (endDot) {
    endDot.setAttribute("cx", end.x.toFixed(1));
    endDot.setAttribute("cy", end.y.toFixed(1));
  }
  place($("#explain-badge-wrap"), end);

  paintExplainLoading(0);
  a.card.scrollIntoView({ behavior: "smooth", block: "nearest" });

  const start = performance.now();
  const reduced = prefersReducedMotion();
  let lastPaint = 0;
  const tick = (now) => {
    if (a.run !== run || a.finishing) return;
    if (!reduced || now - lastPaint >= 250) {
      lastPaint = now;
      paintExplainLoading(journeyProgress((now - start) / 1000, 15));
    }
    a.raf = requestAnimationFrame(tick);
  };
  a.raf = requestAnimationFrame(tick);
}

function paintExplainLoading(p) {
  const a = explainAnim;
  a.progress = p;
  a.draw.style.strokeDashoffset = String(a.length * (1 - p));
  const at = a.track.getPointAtLength(a.length * p);
  a.traveler.setAttribute("transform", `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
  a.items.forEach((item, index) => {
    const doneAt = EXPLAIN_STOPS[index + 1] ?? 1;
    let name;
    if (p >= doneAt) {
      name = "is-done";
    } else if (a.finishing) {
      name = item.state === "is-active" ? "is-active" : "";
    } else if (p >= EXPLAIN_STOPS[index]) {
      name = "is-active";
    } else {
      name = "";
    }
    if (item.state === name) return;
    item.state = name;
    item.step.className = `journey-step ${name}`.trim();
    item.node.setAttribute("class", `journey-node ${name}`.trim());
  });
  const slow = !a.finishing && p >= 0.94 && p < 1;
  if (slow !== a.slow) {
    a.slow = slow;
    a.slowEl.classList.toggle("hidden", !slow);
  }
  a.card.classList.toggle("is-done", p >= 1);
}

function hideExplainLoading() {
  const a = explainAnim;
  a.run += 1;
  a.active = false;
  a.finishing = false;
  a.abortController = null;
  cancelAnimationFrame(a.raf);
  a.raf = 0;
  $("#explain-loading").classList.add("hidden");
  $("#explain-loading").classList.remove("is-done");
  $("#photo-wrap").classList.remove("is-scanning");
}

function finishExplainLoading() {
  const a = explainAnim;
  if (!a.active || document.hidden) {
    hideExplainLoading();
    return Promise.resolve();
  }
  cancelAnimationFrame(a.raf);
  a.raf = 0;
  const run = ++a.run;
  const from = a.progress;
  const start = performance.now();
  a.finishing = true;
  a.slow = false;
  a.slowEl.classList.add("hidden");

  if (prefersReducedMotion()) {
    paintExplainLoading(1);
    $("#explain-load-title").textContent = "看明白了，开始讲解";
    return new Promise((resolve) => {
      setTimeout(() => {
        if (a.run === run) hideExplainLoading();
        resolve();
      }, 450);
    });
  }

  return new Promise((resolve) => {
    const tick = (now) => {
      if (a.run !== run) return resolve();
      const k = Math.min(1, (now - start) / (220 + 200 * (1 - from)));
      paintExplainLoading(k < 1 ? from + (1 - from) * (1 - (1 - k) ** 3) : 1);
      if (k < 1) {
        a.raf = requestAnimationFrame(tick);
      } else {
        a.raf = 0;
        $("#explain-load-title").textContent = "看明白了，开始讲解";
        setTimeout(() => {
          if (a.run === run) hideExplainLoading();
          resolve();
        }, 550);
      }
    };
    a.raf = requestAnimationFrame(tick);
  });
}

function cancelExplainLoading(showToast = true) {
  const a = explainAnim;
  if (!a.active) return;
  a.userCancelled = true;
  const ctrl = a.abortController;
  hideExplainLoading();
  ctrl?.abort();
  if (showToast) toast("已取消识别");
}

function resetCamera() {
  if (explainAnim.active) cancelExplainLoading(false);
  stopSpeech();
  state.explain = null;
  state.photo = null;
  state.messages = [];
  saveState();
  $("#photo-wrap").classList.add("hidden");
  $("#photo-wrap").classList.remove("is-scanning");
  $("#camera-empty").classList.remove("hidden");
  $("#explain-result").classList.add("hidden");
  $("#explain-loading").classList.add("hidden");
  $("#screen-explain").scrollTop = 0;
}

function showPhoto(dataUrl) {
  state.photo = dataUrl;
  $("#photo-preview").src = dataUrl;
  $("#camera-empty").classList.add("hidden");
  $("#photo-wrap").classList.remove("hidden");
}

async function loadSamplePhoto() {
  if (sampleLoading || explainAnim.active) return;
  sampleLoading = true;
  const btn = $("#sample-photo");
  const prevHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '正在载入示例照片<span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>';
  try {
    const res = await fetch("/assets/trex-demo.jpg");
    const blob = await res.blob();
    const dataUrl = await blobToDataUrl(blob);
    showPhoto(dataUrl);
    btn.innerHTML = prevHtml;
    btn.disabled = false;
    sampleLoading = false;
    await handleExplain(dataUrl);
  } catch {
    btn.innerHTML = prevHtml;
    btn.disabled = false;
    sampleLoading = false;
    toast("示例图片加载失败");
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1280;
      let { width, height } = img;
      if (width > max || height > max) {
        const scale = Math.min(max / width, max / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

async function handleExplain(dataUrl) {
  if (explainAnim.active) cancelExplainLoading(false);
  stopSpeech();
  $("#explain-result").classList.add("hidden");
  const controller = new AbortController();
  startExplainLoading(state.profile.age, controller);
  try {
    const result = await api(
      "/api/explain",
      {
        image: dataUrl,
        age: state.profile.age,
        city: state.profile.city,
      },
      { timeoutMs: 95000, signal: controller.signal },
    );
    state.explain = result;
    state.explainMode = "explore";
    state.messages = [];
    saveState();
    await finishExplainLoading();
    renderExplain();
  } catch (err) {
    if (explainAnim.userCancelled) return;
    hideExplainLoading();
    toast(errorText(err, "识别失败，请换一张试试"));
  }
}

function normalizeFactType(type) {
  return ["史实", "传说", "争议"].includes(type) ? type : "史实";
}

function renderExplain() {
  const e = state.explain;
  if (!e) return;
  $("#explain-result").classList.remove("hidden");
  $("#subject").textContent = e.subject || "照片里的发现";
  const confidence = Number(e.confidence);
  const pct = Number.isFinite(confidence)
    ? Math.round(confidence > 1 ? confidence : confidence * 100)
    : 90;
  $("#confidence").textContent = `识别置信度 ${pct}%`;

  renderExplainText();
  $("#facts").innerHTML = (e.facts || [])
    .map((fact) => {
      const type = normalizeFactType(fact.type);
      return `<div class="fact" data-type="${esc(type)}"><span class="fact-badge">${esc(type)}</span><p>${esc(fact.text)}</p></div>`;
    })
    .join("");
  $("#sources").innerHTML = (e.sources || [])
    .map((s) => `<li><strong>${esc(s.name)}</strong> · ${esc(s.note || "")}</li>`)
    .join("");
  $("#task-title").textContent = e.task?.title || "观察并画下它";
  $("#task-prompt").textContent = e.task?.prompt || "把你看到的细节画下来。";
  $("#quick-questions").innerHTML = (e.questions || [])
    .map(
      (q, index) =>
        `<button type="button" class="quick-q" data-q-index="${index}">${esc(q)}</button>`,
    )
    .join("");
  updateTaskButton();
  renderChat();
  $("#explain-result").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderExplainText() {
  const e = state.explain;
  if (!e) return;
  const text =
    state.explainMode === "story"
      ? e.story
      : state.explainMode === "expert"
        ? e.expert
        : e.explore;
  $("#explain-text").textContent = stripMd(text || e.explore || e.story || "");
  $$("#mode-tabs button").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.mode === state.explainMode);
  });
}

function updateTaskButton() {
  const btn = $("#complete-task");
  const task = state.explain?.task;
  const done = task && state.doneTasks.some((t) => t.title === task.title);
  btn.classList.toggle("done", Boolean(done));
  btn.disabled = Boolean(done);
  btn.innerHTML = done
    ? '<svg class="icon"><use href="#i-check"/></svg>已完成 · 徽章已收集'
    : '<svg class="icon"><use href="#i-check"/></svg>完成任务 · 收集徽章';
}

function completeTask() {
  const task = state.explain?.task;
  if (!task) return;
  if (state.doneTasks.some((t) => t.title === task.title)) return;
  const badge = task.badge || "小小发现家";
  state.doneTasks.push({ title: task.title, badge });
  if (!state.badges.includes(badge)) state.badges.push(badge);
  saveState();
  updateTaskButton();
  toast(`获得「${badge}」徽章`);
}

function renderChat() {
  const chat = $("#chat");
  chat.innerHTML = state.messages
    .map((m) => {
      if (m.role === "user") {
        return `<div class="bubble user">${esc(m.text)}</div>`;
      }
      if (m.typing) {
        return `<div class="bubble ai typing" role="status" aria-live="polite"><span class="think-orb" aria-hidden="true"></span><span class="think-text">${esc(m.phaseText || "行知正在翻查资料")}</span><span class="dots" aria-hidden="true"><span></span><span></span><span></span></span></div>`;
      }
      const type = normalizeFactType(m.type);
      const source = m.source ? `<span>来源 · ${esc(m.source)}</span>` : "";
      const followup = m.followup
        ? `<div style="margin-top:6px;color:var(--muted)">${esc(stripMd(m.followup))}</div>`
        : "";
      return `<div class="bubble ai">${esc(stripMd(m.text))}<div class="bubble-meta"><span class="fact-badge">${esc(type)}</span>${source}</div>${followup}</div>`;
    })
    .join("");
  chat.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function askQuestion(question) {
  const q = String(question || "").trim();
  if (!q || !state.explain || askInFlight) return;
  askInFlight = true;
  const submitBtn = $('#ask-form button[type="submit"]');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>';
  }
  const phases = [
    "行知正在翻查资料",
    "正在区分史实与争议",
    `正在组织给 ${state.profile.age} 岁的回答`,
  ];
  state.messages.push({ role: "user", text: q });
  if (!state.asked.includes(q)) state.asked.push(q);
  const typing = { role: "ai", typing: true, phaseText: phases[0] };
  state.messages.push(typing);
  renderChat();
  saveState();

  let phaseIndex = 0;
  const phaseTimer = setInterval(() => {
    phaseIndex = Math.min(phases.length - 1, phaseIndex + 1);
    typing.phaseText = phases[phaseIndex];
    const el = $("#chat .bubble.typing .think-text");
    if (el) el.textContent = typing.phaseText;
  }, 1800);

  try {
    const res = await api(
      "/api/ask",
      {
        question: q,
        context: `${state.explain.subject || ""}。${state.explain.explore || ""}`,
        age: state.profile.age,
      },
      { timeoutMs: 65000 },
    );
    Object.assign(typing, {
      typing: false,
      text: res.answer,
      type: res.type,
      source: res.source,
      followup: res.followup,
    });
  } catch {
    Object.assign(typing, {
      typing: false,
      text: "行知暂时没查到，先把这个问题记在“待考证”里。",
      type: "争议",
      source: "待考证",
    });
  } finally {
    clearInterval(phaseTimer);
    askInFlight = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "发送";
    }
  }
  renderChat();
  saveState();
}

function setTtsState(mode) {
  ttsState = mode;
  const btn = $("#tts-btn");
  if (!btn) return;
  btn.classList.toggle("is-loading", mode === "loading");
  btn.classList.toggle("is-playing", mode === "playing");
  if (mode === "loading") {
    btn.innerHTML =
      '<span class="tts-bars is-loading" aria-hidden="true"><i></i><i></i><i></i></span><span>正在合成语音</span><span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>';
  } else if (mode === "playing") {
    btn.innerHTML =
      '<span class="tts-bars is-playing" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>正在朗读 · 点击停止</span>';
  } else {
    btn.innerHTML = '<svg class="icon"><use href="#i-sound"/></svg><span>朗读讲解</span>';
  }
}

function stopSpeech() {
  ttsRun += 1;
  if (ttsAbortController) {
    ttsAbortController.abort();
    ttsAbortController = null;
  }
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  if (ttsState !== "idle") setTtsState("idle");
}

async function speakExplain() {
  if (ttsState === "loading" || ttsState === "playing") {
    stopSpeech();
    return;
  }
  const text = stripMd(state.explain?.[state.explainMode] || state.explain?.explore || "");
  if (!text) return;

  const run = ++ttsRun;
  const controller = new AbortController();
  ttsAbortController = controller;
  setTtsState("loading");

  try {
    const res = await api("/api/tts", { text }, { timeoutMs: 20000, signal: controller.signal });
    if (run !== ttsRun) return;
    ttsAbortController = null;
    if (res?.url) {
      const audio = new Audio(res.url);
      currentAudio = audio;
      const done = () => {
        if (currentAudio === audio) currentAudio = null;
        if (run === ttsRun) setTtsState("idle");
      };
      audio.addEventListener("ended", done, { once: true });
      audio.addEventListener("error", done, { once: true });
      await audio.play();
      if (run !== ttsRun) {
        audio.pause();
        return;
      }
      setTtsState("playing");
      return;
    }
  } catch (err) {
    if (run !== ttsRun || err?.name === "AbortError") return;
    ttsAbortController = null;
    /* 使用浏览器语音兜底 */
  }

  if (run !== ttsRun) return;
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.rate = 0.95;
    const done = () => {
      if (run === ttsRun) setTtsState("idle");
    };
    utterance.onend = done;
    utterance.onerror = done;
    setTtsState("playing");
    window.speechSynthesis.speak(utterance);
  } else {
    setTtsState("idle");
    toast("当前环境不支持语音朗读");
  }
}

/* ------------------------------ 成长报告 ------------------------------ */

function hasReportInputs() {
  return Boolean(state.explain || state.doneTasks.length || state.asked.length);
}

async function buildReport() {
  if (journey.active) return;
  if (!hasReportInputs()) {
    toast("先完成一次探索吧");
    return;
  }
  const btn = $("#build-report");
  btn.disabled = true;
  const controller = new AbortController();
  showLoading("行知正在整理成长报告", null, JOURNEYS.report(state), controller);
  try {
    const report = await api(
      "/api/report",
      {
        age: state.profile.age,
        planTitle: state.plan?.title || "",
        subject: state.explain?.subject || "",
        questions: state.asked,
        doneTasks: state.doneTasks.map((t) => t.title),
        badges: state.badges,
      },
      { timeoutMs: 75000, signal: controller.signal },
    );
    state.report = report;
    saveState();
    await finishLoading();
    renderReport();
    toast("成长报告已生成");
  } catch (err) {
    if (journey.userCancelled) return;
    hideLoading();
    toast(errorText(err, "生成失败，请重试"));
  } finally {
    btn.disabled = false;
  }
}

function renderReport() {
  if (!state.report) {
    $("#report-empty").classList.toggle("hidden", hasReportInputs());
    $("#report-ready").classList.toggle("hidden", !hasReportInputs());
    $("#report-content").classList.add("hidden");
    return;
  }
  const report = state.report;
  const badges = report.badges?.length ? report.badges : state.badges;
  const questions = Array.isArray(report.questions) ? report.questions.filter(Boolean) : [];
  $("#report-empty").classList.add("hidden");
  $("#report-ready").classList.add("hidden");
  $("#report-content").classList.remove("hidden");
  $("#report-title").textContent = report.title || "今天，你是一位小小发现家";
  $("#report-summary").textContent = stripMd(report.summary || "");
  const stats = [
    { value: state.doneTasks.length || 0, label: "完成任务" },
    { value: state.asked.length || 0, label: "提出问题" },
    { value: badges.length || 0, label: "收集徽章" },
  ];
  $("#report-stats").innerHTML = stats
    .map(
      (s) =>
        `<div class="stat"><strong>${esc(s.value)}</strong><span>${esc(s.label)}</span></div>`,
    )
    .join("");
  $("#report-badges").innerHTML = badges
    .map(
      (b) =>
        `<div class="badge-card"><svg class="icon"><use href="#i-spark"/></svg>${esc(b)}</div>`,
    )
    .join("");
  $("#report-knowledge").innerHTML = (report.knowledge || [])
    .map((k) => `<span>${esc(k)}</span>`)
    .join("");
  $("#report-questions-card").classList.toggle("hidden", questions.length === 0);
  $("#report-questions").innerHTML = questions
    .map((q) => `<li>${esc(q)}</li>`)
    .join("");
  $("#report-tips").innerHTML = (report.parentTips || [])
    .map((t) => `<li>${esc(stripMd(t))}</li>`)
    .join("");
  $("#report-next").textContent = stripMd(report.nextStop || "");
  $("#report-next").classList.toggle("hidden", !report.nextStop);
}

async function shareReport() {
  const report = state.report;
  if (!report) return;
  const text = [
    report.title,
    report.summary,
    `徽章：${(report.badges || []).join("、")}`,
    `今天弄懂了：${(report.knowledge || []).join("、")}`,
  ].join("\n");
  try {
    if (navigator.share) {
      await navigator.share({ title: "我的行知成长报告", text });
      return;
    }
    await navigator.clipboard.writeText(text);
    toast("成长报告已复制");
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    toast("成长报告已复制");
  }
}

function restart() {
  const profile = state.profile;
  state = structuredClone(defaultState);
  state.profile = profile;
  saveState();
  renderHome();
  resetCamera();
  go("home");
  toast("新的旅程开始了");
}

/* ------------------------------ 健康检查 ------------------------------ */

async function checkHealth() {
  const pill = $("#status-pill");
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    if (data.live) {
      pill.classList.add("live");
      pill.innerHTML = '<span class="dot"></span>百炼在线 · FlyAI 实时';
    } else {
      pill.innerHTML = '<span class="dot"></span>演示模式';
    }
  } catch {
    pill.innerHTML = '<span class="dot"></span>离线';
  } finally {
    pill.classList.remove("is-connecting");
  }
}

/* ------------------------------ 事件绑定 ------------------------------ */

function bindEvents() {
  document.addEventListener("click", (event) => {
    const goBtn = event.target.closest("[data-go]");
    if (goBtn) {
      go(goBtn.dataset.go);
      return;
    }
    const chip = event.target.closest("#interest-chips .chip");
    if (chip) {
      const value = chip.dataset.interest;
      const set = new Set(state.profile.interests);
      if (set.has(value)) set.delete(value);
      else set.add(value);
      if (set.size === 0) set.add(value);
      state.profile.interests = [...set];
      chip.classList.toggle("is-active");
      saveState();
      return;
    }
    const cityChip = event.target.closest("#city-chips .chip");
    if (cityChip) {
      state.profile.city = cityChip.dataset.city;
      $$("#city-chips .chip").forEach((c) =>
        c.classList.toggle("is-active", c === cityChip),
      );
      saveState();
      return;
    }
    const dayBtn = event.target.closest("#days-seg button");
    if (dayBtn) {
      state.profile.days = Number(dayBtn.dataset.days);
      $$("#days-seg button").forEach((b) =>
        b.classList.toggle("is-active", b === dayBtn),
      );
      saveState();
      return;
    }
    const modeBtn = event.target.closest("#mode-tabs button");
    if (modeBtn) {
      stopSpeech();
      state.explainMode = modeBtn.dataset.mode;
      renderExplainText();
      return;
    }
    const quick = event.target.closest(".quick-q");
    if (quick) {
      const index = Number(quick.dataset.qIndex);
      const question = state.explain?.questions?.[index];
      if (question) askQuestion(question);
    }
  });

  $("#age").addEventListener("input", (event) => {
    const age = Number(event.target.value);
    state.profile.age = age;
    $("#age-value").textContent = age;
    updateRange(age);
    saveState();
  });

  $("#generate-btn").addEventListener("click", generatePlan);
  $("#continue-card").addEventListener("click", () => {
    renderPlan();
    go("plan");
  });
  $("#start-explore").addEventListener("click", () => go("explain"));
  $("#open-report").addEventListener("click", () => go("report"));
  $("#sample-photo").addEventListener("click", loadSamplePhoto);
  $("#photo-change").addEventListener("click", resetCamera);
  $("#explain-cancel").addEventListener("click", () => {
    cancelExplainLoading(true);
    resetCamera();
  });
  $("#file-input").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || explainAnim.active) return;
    try {
      const dataUrl = await compressImage(file);
      showPhoto(dataUrl);
      await handleExplain(dataUrl);
    } catch {
      toast("图片读取失败，请换一张");
    }
  });
  $("#complete-task").addEventListener("click", completeTask);
  $("#tts-btn").addEventListener("click", speakExplain);
  $("#ask-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#ask-input");
    const question = input.value;
    input.value = "";
    askQuestion(question);
  });
  $("#build-report").addEventListener("click", buildReport);
  $("#journey-cancel").addEventListener("click", cancelJourney);
  $("#share-report").addEventListener("click", shareReport);
  $("#restart").addEventListener("click", restart);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && journey.active && journey.slow && !journey.finishing) {
      cancelJourney();
    }
  });
}

/* ------------------------------ 启动 ------------------------------ */

function init() {
  bindEvents();
  renderHome();
  checkHealth();
  if (state.report) renderReport();
  if (state.explain && state.photo) {
    $("#photo-preview").src = state.photo;
    $("#camera-empty").classList.add("hidden");
    $("#photo-wrap").classList.remove("hidden");
    renderExplain();
  }
}

init();
