"use strict";
const native = window.webkit?.messageHandlers?.yanxing;
const mac =
  !native &&
  location.hostname === "127.0.0.1" &&
  !location.hash.includes("key=") &&
  !sessionStorage.getItem("pairKey");
const invoke = (op, data = {}) => native.postMessage({ op, ...data });
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
const now = () => iso(new Date());
const dateOf = (d) => new Date(d + "T12:00:00");
const shift = (d, n) => {
  let x = dateOf(d);
  x.setDate(x.getDate() + n);
  return iso(x);
};
const dayValid = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x) && iso(dateOf(x)) === x;
const uuid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
const copy = (o) => JSON.parse(JSON.stringify(o));
const finite = (v) => Number.isFinite(v);
const defaults = {
  start: 80,
  goal: 75,
  cal: 2200,
  pro: 130,
  run: 15,
  bench: 60,
  pull: 30,
  squat: 80,
  reminders: ["09:35", "11:05", "18:15", "23:30"],
  enabled: false,
};
const splits = [
  { name: "休息日", icon: "Leaf", short: "散步与休整", sub: "可以轻松散步，也可以完全休息。", items: [] },
  {
    name: "推 · 胸肩三头",
    icon: "Dumbbell",
    short: "胸 · 肩 · 三头",
    sub: "45–60 分钟 · 主项留 2 次余力",
    items: [
      ["平板卧推", "3 × 5–8", "先试 42.5–47.5 kg"],
      ["上斜哑铃卧推", "3 × 8–12", "重量按单只记录"],
      ["俯卧撑", "2 × 6–15", "做不稳时抬高手位"],
      ["侧平举", "3 × 12–18", "避免耸肩"],
      ["绳索下压", "2 × 10–15", "肘部稳定"],
    ],
  },
  {
    name: "拉 · 背部二头",
    icon: "Dumbbell",
    short: "背 · 二头 · 后束",
    sub: "45–60 分钟 · 自重引体进阶",
    items: [
      ["辅助引体向上", "4 × 4–6", "记录实际拉起重量，先试 30–37.5 kg。辅助值≈体重减去实际负荷，按器械校准"],
      ["水平划船", "3 × 8–12", "全程控制"],
      ["高位下拉", "2 × 8–12", "肘向下拉"],
      ["反向飞鸟", "2 × 12–18", "控制肩胛"],
      ["哑铃弯举", "2 × 10–15", "重量按单只记录"],
    ],
  },
  {
    name: "腿 · 下肢核心",
    icon: "Dumbbell",
    short: "腿 · 臀 · 核心",
    sub: "45–55 分钟 · 周末长跑前留足恢复",
    items: [
      ["杠铃深蹲", "3 × 5–8", "先试 55–65 kg，久未练腿可降重减组"],
      ["罗马尼亚硬拉", "2 × 8–10", "髋关节后移"],
      ["反向箭步蹲", "2 × 8 / 侧", "先徒手练"],
      ["站姿提踵", "2 × 12–18", "控制离心"],
      ["死虫", "3 × 8 / 侧", "下背贴地"],
    ],
  },
  { name: "轻松跑", icon: "Footprints", short: "8–10 km", sub: "能完整说话，费力程度 3–4 / 10", items: [] },
  { name: "耐力跑", icon: "Footprints", short: "10 km", sub: "保持舒适节奏，疲劳时缩短距离", items: [] },
];
const schedule = [0, 1, 4, 2, 3, 0, 5];
const plan = (d) => schedule[dateOf(d).getDay()];
const reminders = ["晨重与睡眠", "记录午餐", "记录晚餐", "训练与护肤复盘"];
const splitNames = ["休息", "推", "拉", "腿", "轻松跑", "耐力跑"];
const state = { days: {}, settings: { ...defaults } };
const at = (d) => state.days[d] || {};
const value = (d, k) => at(d)[k] ?? at(d).health?.[k] ?? null;
// Suggestions never become logged workouts. Older and HealthKit records may have no subtype.
function activity(d) {
  const row = at(d);
  const run = ["distance", "minutes", "runHR", "effort"].some((k) => value(d, k) > 0);
  const strength = !!(row.lift || row.legacyStrength || value(d, "strength") > 0 || row.pullKg > 0);
  const runType = run && [4, 5].includes(row.runType) ? row.runType : null;
  const parts = [];
  if (strength) parts.push(splitNames[row.lift?.type] || "力量");
  if (run) parts.push(splitNames[runType] || "跑步");
  for (const workout of Array.isArray(row.workouts) ? row.workouts : []) {
    if (["骑行","游泳","徒步","间歇训练","椭圆机","划船","羽毛球","篮球","瑜伽","核心","步行","其他运动"].includes(workout?.kind)
        && !parts.includes(workout.kind)) parts.push(workout.kind);
  }
  const label = parts.join(" + ");
  return {
    run, strength, runType,
    label: row.rest ? "休息" : label || "休息",
    actual: label,
    type: row.rest || !label ? 0 : row.lift?.type ?? runType,
    logged: !!(label || row.rest),
  };
}
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const rounded = (a, n = 1) => Number(a.toFixed(n));
const average = (xs) => (xs.length ? rounded(sum(xs) / xs.length, 2) : null);
function weightMean(d) {
  const xs = Array.from({ length: 7 }, (_, i) => value(shift(d, -i), "weight")).filter(finite);
  return xs.length === 7 ? average(xs) : null;
}
// A default is virtual. It never creates a meal, alters estimates or enters the analysis queue.
const coffee = { start: "2026-12-17", name: "瑞幸 · 大杯热拿铁少糖", kcal: 220, protein: 10 };
const latteMention = /拿[铁鐵]|latte/i;
const noLatte = /(?:没[有喝点买]*|未喝|不喝|没要|取消|不点|没点|没买|没吃)[^，。；、\n]{0,10}(?:拿[铁鐵]|latte)|(?:拿[铁鐵]|latte)\s*(?:没喝|没买|没点|取消了|未喝)/i;
function coffeeMode(d) {
  const rec = at(d);
  if (d < coffee.start || d > now() || rec.archive || rec.nutrition) return "off";
  if (rec.coffee === "skip" || rec.coffee === "included") return rec.coffee;
  const meals = rec.meals || [];
  if (meals.some((m) => noLatte.test(m.desc || ""))) return "skip";
  if (meals.some((m) => latteMention.test(m.desc || "") || m.includesLatte === true)) return "included";
  return "default";
}
function nutrients(d) {
  const rec = at(d),
    list = rec.meals || [],
    include = coffeeMode(d) === "default";
  const add = (k) => {
    let vs = [rec.nutrition?.[k], ...list.map((m) => m[k])].filter(finite);
    if (include) vs.push(coffee[k]);
    return vs.length ? rounded(sum(vs)) : null;
  };
  return {
    kcal: add("kcal"),
    protein: add("protein"),
    pending: list.filter((m) => m.kcal == null || m.protein == null).length,
  };
}
function allMeals() {
  return Object.entries(state.days).flatMap(([date, v]) => (v.meals || []).map((m) => ({ ...m, date })));
}
const needsEstimate = (m) => m.kcal == null || m.protein == null;
function pendingMeals() {
  return allMeals().filter((m) => needsEstimate(m) && (m.image || m.desc?.trim()));
}
function recent(d, k) {
  for (const x of Object.keys(state.days).sort().reverse())
    if (x <= d && finite(value(x, k))) return [x, value(x, k)];
  return [null, null];
}
let db,
  working = false,
  link = null,
  mealFolder = false,
  mealSyncState = "";
const hash = new URLSearchParams(location.hash.slice(1));
if (!native && !mac && hash.has("key")) {
  sessionStorage.setItem("pairKey", hash.get("key"));
  history.replaceState(null, "", location.pathname);
}
async function request(path, data = {}) {
  if (native) return invoke("network", { path, data });
  const ctrl = new AbortController(),
    t = setTimeout(() => ctrl.abort(), 18000);
  try {
    const res = await fetch("/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Yanxing": sessionStorage.getItem("pairKey") || "" },
      body: JSON.stringify(data),
      signal: ctrl.signal,
    });
    const obj = await res.json();
    if (!res.ok) throw new Error(obj.error || "请检查 Mac 连接");
    return obj;
  } finally {
    clearTimeout(t);
  }
}
function transaction(mode, operation) {
  return new Promise((ok, fail) => {
    const tx = db.transaction("records", mode),
      obj = tx.objectStore("records");
    tx.oncomplete = () => ok();
    tx.onabort = () => fail(tx.error || new Error("保存空间不足"));
    try {
      operation(obj);
    } catch (e) {
      tx.abort();
      fail(e);
    }
  });
}
async function load() {
  let records;
  if (native) {
    records = await invoke("load");
    link = await invoke("pairState");
  } else {
    db = await new Promise((ok, fail) => {
      const req = indexedDB.open("yanxing-v1", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("records");
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    records = {};
    await transaction("readonly", (obj) => {
      obj.openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (c) {
          records[c.key] = c.value;
          c.continue();
        }
      };
    });
  }
  const initialized = !!records.settings;
  Object.assign(state.settings, records.settings || {});
  for (const [k, v] of Object.entries(records)) if (dayValid(k)) state.days[k] = v;
  if (mac && !initialized) {
    const hist = await request("history");
    await commit({ ...hist.days, settings: state.settings });
  } else if (!initialized) await commit({ settings: state.settings });
  if (mac) link = await request("pair");
}
async function commit(changes) {
  if (working) throw new Error("正在保存，请稍后重试");
  working = true;
  try {
    if (native) await invoke("save", { changes });
    else
      await transaction("readwrite", (obj) => {
        for (const [k, v] of Object.entries(changes)) obj.put(v, k);
      });
    for (const [k, v] of Object.entries(changes)) {
      if (k === "settings") state.settings = v;
      else state.days[k] = v;
    }
  } finally {
    working = false;
  }
}
async function changeDay(d, fn) {
  const day = copy(at(d));
  fn(day);
  await commit({ [d]: day });
}
async function saveFile(name, data, type) {
  if (native) return invoke("export", { name, data });
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([data], { type }));
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function exportFile() {
  const settings = { ...state.settings, enabled: false };
  return saveFile(
    "燕行-" + now() + ".json",
    JSON.stringify({ version: 1, settings, days: state.days }),
    "application/json",
  );
}
function checkedImport(raw) {
  const b = JSON.parse(raw);
  if (!b || b.version !== 1 || !b.days || typeof b.days !== "object" || Array.isArray(b.days))
    throw new Error("请选择燕行备份或历史记录 JSON");
  const ids = new Set();
  for (const [date, d] of Object.entries(b.days)) {
    if (!dayValid(date) || !d || typeof d !== "object" || Array.isArray(d)) throw new Error("记录日期无效");
    for (const obj of [d, d.health || {}]) {
      for (const k of [
        "weight",
        "sleep",
        "waist",
        "narrow",
        "steps",
        "active",
        "distance",
        "minutes",
        "restHR",
        "runHR",
        "energy",
        "effort",
      ]) {
        if (obj[k] != null && !finite(obj[k])) throw new Error("无效的测量数值");
      }
    }
    if ((d.rest != null && typeof d.rest !== "boolean") || (d.runType != null && ![4, 5].includes(d.runType)))
      throw new Error("无效的休息标记或跑步类型");
    if (
      d.lift &&
      (![1, 2, 3].includes(d.lift.type) ||
        !Array.isArray(d.lift.rows) ||
        d.lift.rows.some((row) => !row || typeof row !== "object"))
    )
      throw new Error("无效的训练记录");
    if (d.coffee != null && !["skip","included"].includes(d.coffee)) throw new Error("拿铁标记无效");
    if (d.meals != null && !Array.isArray(d.meals)) throw new Error("无效的饮食记录");
    for (const m of d.meals || []) {
      if (
        !m ||
        !/^[a-f0-9]{32}$/.test(m.id) ||
        ids.has(m.id) ||
        (m.desc != null && typeof m.desc !== "string") ||
        (m.image && !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(m.image))
      )
        throw new Error("餐照格式或编号有误");
      ids.add(m.id);
      for (const k of ["kcal", "protein", "low", "high"])
        if (m[k] != null && !finite(m[k])) throw new Error("无效的餐食数值");
    }
  }
  return b;
}
function calendarFile() {
  const start = dateOf(shift(now(), 1));
  const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const rows = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Yanxing//Daily//ZH"];
  state.settings.reminders.forEach((time, i) => {
    const d = new Date(start);
    const [h, m] = time.split(":");
    d.setHours(+h, +m, 0);
    const fmt = (x) => iso(x).replaceAll("-", "") + "T" + pad(x.getHours()) + pad(x.getMinutes()) + "00";
    rows.push(
      "BEGIN:VEVENT",
      "UID:yx-" + i + "@yanxing.local",
      "DTSTAMP:" + stamp,
      "DTSTART:" + fmt(d),
      "DTEND:" + fmt(new Date(d.getTime() + 300000)),
      "RRULE:FREQ=DAILY",
      "SUMMARY:燕行 · " + reminders[i],
      "BEGIN:VALARM",
      "TRIGGER:PT0M",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + reminders[i],
      "END:VALARM",
      "END:VEVENT",
    );
  });
  return [...rows, "END:VCALENDAR", ""].join("\r\n");
}
