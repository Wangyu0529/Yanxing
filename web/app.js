"use strict";
const $ = (q) => document.querySelector(q);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const ico = (name, size = 19) =>
  `<svg width="${size}" height="${size}" aria-hidden="true" class="icon"><use href="#i${name}"></use></svg>`;
const btn = (action, title, icon = "", cls = "") =>
  `<button type="button" data-act="${action}" class="${cls}">${icon ? ico(icon) : ""}${title}</button>`;
const iconBtn = (a, title, icon) =>
  `<button type="button" data-act="${a}" title="${title}" aria-label="${title}" class="ic">${ico(icon)}</button>`;
const tag = (name, tone = "mint") => `<span class="tag ${tone}">${esc(name)}</span>`;
const cardIcon = (icon, tone = "mint") => `<span class="tile ${tone}">${ico(icon, 21)}</span>`;
const fmt = (d) => `${dateOf(d).getMonth() + 1} 月 ${dateOf(d).getDate()} 日`;
const weekday = (d) => "周" + "日一二三四五六"[dateOf(d).getDay()];
const empty = (v) => v == null || v === "";
const showNum = (v, n = 1) => (empty(v) ? "—" : esc(finite(v) ? rounded(v, n) : v));
const s = $("#editor"),
  main = $("#main");
let date = now(),
  page = "home",
  range = 0,
  trendKey = "weight",
  focusType = null,
  photo = null,
  timer,
  activeDay = now(),
  draftImport = null;
const nav = [
  ["home", "今日", "House"],
  ["food", "饮食", "Salad"],
  ["train", "训练", "Dumbbell"],
  ["trend", "趋势", "ChartNoAxesCombined"],
  ["settings", "设置", "Settings2"],
];
const slots = ["早餐", "午餐", "晚餐", "加餐", "饮料"];
const care = [
  ["sun", "日间防晒", "Sun"],
  ["cream", "洁面保湿", "Droplets"],
  ["veg", "两餐有蔬菜", "Leaf"],
  ["walk", "饭后散步", "Footprints"],
];
function tell(t) {
  clearTimeout(timer);
  const box = $("#toast");
  box.textContent = t;
  box.classList.add("on");
  timer = setTimeout(() => box.classList.remove("on"), 3900);
}
function error(e) {
  console.error(e);
  const msg = e?.message || String(e) || "操作没有完成";
  if (s.open) {
    s.querySelector(".formError")?.remove();
    const box = document.createElement("div");
    box.className = "formError";
    box.textContent = msg;
    s.querySelector(".modalHead").after(box);
    s.scrollTop = 0;
  } else tell(msg);
}
function title(a, b) {
  return `<div class="row head"><h2>${a}</h2>${b || ""}</div>`;
}
function linkButton(a, t) {
  return btn(a, t + ico("ChevronRight", 15), "", "text");
}
function render() {
  const tabs = nav.map(([k, label, ic]) => btn("page:" + k, label, ic, k === page ? "current" : "")).join("");
  $("#rail").innerHTML =
    `<div class="logo"><img src="mark.svg" alt="">燕行</div><nav>${tabs}</nav><div class="foot">${btn("offline", "隔空投送", "Share2", "sideBtn")}${btn("connect", "局域网连接", "Link", "sideBtn")}<span><i></i>${native ? "iPhone" : "本机"}保存</span></div>`;
  const home = page === "home";
  main.innerHTML = `<header><div><div class="kicker">燕行 <span>/</span> ${["日常记录", "餐食记录", "训练计划", "进度回顾", "设备与数据"][nav.findIndex((n) => n[0] === page)]}</div>
 <h1>${home ? (date === now() ? "今日概览" : "每日概览") : { food: "饮食记录", train: "训练记录", trend: "身体趋势", settings: "设置" }[page]}</h1></div>
 <div class="controls">${page === "settings" ? "" : `${date !== now() ? btn("today", "今天", "", "soft backToday") : ""}<div class="date">${iconBtn("prev", "上一天", "ChevronLeft")}<label>${ico("CalendarDays", 16)}${fmt(date)} · ${weekday(date)}<input id="date" type="date" value="${date}" aria-label="选择日期"></label>${iconBtn("next", "下一天", "ChevronRight")}</div>`}${iconBtn("remind", "提醒设置", "Bell")}</div></header>
 <div class="view">${{ home: dashboard, food: foodPage, train: training, trend: trends, settings: prefs }[page]()}</div>`;
  if (page === "trend") drawGraph();
  if (page === "home" && date === now())
    main
      .querySelector("header .controls")
      .insertAdjacentHTML(
        "beforeend",
        '<button class="floatingCapture" data-act="meal" aria-label="文字或拍照记一餐">' +
          ico("Plus", 22) +
          "</button>",
      );
}
function metric(a, icon, tone, name, num, unit, goal, extra) {
  return `<button type="button" class="card metric" data-act="${a}"><div class="row"><span class="flex">${cardIcon(icon, tone)}${name}</span>${ico("ArrowUpRight", 17)}</div>
 <div class="value">${showNum(num)} <small>${unit}</small></div><div class="line ${tone}"><b style="width:${Math.min(100, Math.max(0, ((num || 0) / goal) * 100))}%"></b></div>
 <span class="note">${extra}</span></button>`;
}
function dashboard() {
  const cfg = state.settings,
    d = at(date),
    [stamp, w] = recent(date, "weight"),
    mean = weightMean(date),
    nut = nutrients(date);
  const diff = w == null ? 0 : rounded(cfg.start - w, 2);
  const weekStart = shift(date, -((dateOf(date).getDay() + 6) % 7));
  const runs = Array.from({ length: 7 }, (_, i) => value(shift(weekStart, i), "distance")).filter(finite);
  return `<div class="topgrid"><article class="hero"><div class="heroLabel">${ico("Scale", 18)} ${stamp === date ? "当日体重" : "最近体重"}${stamp && stamp !== date ? " · " + fmt(stamp) : ""}</div>
 <div class="big">${showNum(w, 2)} <span>kg</span></div>
 <div class="heroInfo">阶段目标 ${cfg.goal} kg${mean != null ? "　7 日均重 " + mean + " kg" : diff ? "　较起点 " + (diff > 0 ? "−" : "+") + Math.abs(diff) + " kg" : ""}</div>
 ${btn("body", stamp === date ? "更新身体记录" : "记录晨重", stamp === date ? "PencilLine" : "Plus", "light")}</article>
 <article class="card habits">${title("每日习惯", tag(care.filter(([k]) => d.care?.[k]).length + " / 4"))}
 ${care.map(([k, t, ic]) => `<button class="check ${d.care?.[k] ? "done" : ""}" data-act="check:${k}">${ico(ic, 17)}${t}<span>${ico("Check", 14)}</span></button>`).join("")}</article></div>
 <div class="grid4">
 ${metric("page:food", "Flame", "peach", "能量摄入", nut.kcal, "kcal", cfg.cal, nut.pending ? nut.pending + " 餐待补全 · 已知合计" : "参考 " + cfg.cal + " kcal / 天")}
 ${metric("page:food", "Utensils", "mint", "蛋白质", nut.protein, "g", cfg.pro, nut.pending ? nut.pending + " 餐待补全 · 已知合计" : "参考 " + cfg.pro + " g / 天")}
 ${metric("body", "Moon", "lilac", "昨夜睡眠", value(date, "sleep"), "小时", 8, "目标 8 小时")}
 ${metric("run", "Footprints", "blue", "本周跑量", runs.length ? rounded(sum(runs)) : null, "km", cfg.run, "参考 " + cfg.run + " km / 周")}</div>
 <div class="twocol"><article class="card">${title("饮食记录", linkButton("page:food", "全部餐食"))}${mealRows(true)}</article><article class="card trainingHome">${title("当日运动", linkButton("page:train", "查看周历"))}${trainSummary()}</article></div>
 <article class="card strip">${cardIcon("HeartPulse", "peach")}<div><strong>身体与活动</strong>${linkButton("review:cardio","心肺与恢复")}<p>步数 ${showNum(value(date, "steps"))}　 静息心率 ${showNum(value(date, "restHR"))}　 活动能量 ${showNum(value(date, "active"))} kcal</p><small>${esc(healthCaption(date))}</small></div>${btn(native ? "health" : "body", native ? "读取健康" : "补充记录", native ? "RefreshCw" : "PencilLine", "soft")}</article>`;
}
function coffeeRow() {
  const mode = coffeeMode(date);
  if (mode === "off") return "";
  const manual = at(date).coffee;
  const label = mode === "default" ? `默认 1 杯 · ${coffee.kcal} kcal · 蛋白质 ${coffee.protein} g` :
    mode === "skip" ? "今天没喝 · 不计入" : "随餐记录 · 不再另加";
  const action = manual ? btn("coffee:auto", "恢复自动", "", "soft") :
    mode === "default" ? btn("coffee:skip", "没喝", "", "soft") : "";
  return `<div class="coffeeLine">${cardIcon("Coffee","peach")}<div class="expand"><b>${coffee.name}</b><p>${label}</p></div>${action}</div>`;
}
function phoneMealPacket() {
  const meals = pendingMeals().map(({ id, slot, date, desc, image }) => ({ id, slot, date, desc: desc || "", image: image || "" }));
  const coffeeDates = Object.keys(state.days)
    .filter((d) => d >= coffee.start && d <= now())
    .map((d) => [d, coffeeMode(d)])
    .filter(([, mode]) => ["default", "skip", "included"].includes(mode));
  return {
    type: "phone-meals-1",
    meals,
    coffee: Object.fromEntries(coffeeDates),
    active: meals.map((m) => m.id),
  };
}
function mealSyncMessage(stateName) {
  return ({
    uploaded: "餐食已同步到 iCloud",
    invalid: "分析文件格式异常，已保留本机记录",
    saved: "餐食已保存到 iCloud，等待上传完成",
    local: "餐食已保存到本机，等待选择 iCloud 文件夹",
    retry: "餐食已保存到本机，iCloud 暂时无法同步",
    reselect: "请重新选择 iCloud Drive/燕行餐食文件夹",
  })[stateName] || "";
}
function checkedResults(obj) {
  if (obj?.type !== "results-1" || !obj.results || typeof obj.results !== "object" || Array.isArray(obj.results))
    throw new Error("分析结果格式错误");
  const valid = {};
  for (const [id, m] of Object.entries(obj.results)) {
    if (
      !m || !/^[a-f0-9]{32}$/.test(id) ||
      !["low", "high", "protein", "kcal"].every((k) => finite(m[k]) && m[k] >= 0 && m[k] <= 15000) ||
      m.low > m.kcal ||
      m.high < m.kcal ||
      m.protein > 1000
    )
      throw new Error("分析结果格式错误");
    valid[id] = {
      kcal: m.kcal,
      protein: m.protein,
      low: m.low,
      high: m.high,
      reason: String(m.reason || "").slice(0, 600),
    };
  }
  return valid;
}
// Keep network-dependent file coordination out of the save and launch paths.
// At most one exchange runs at a time. A later edit always publishes the newest packet.
let mealReady = false, exchanging = false, exchangeAgain = false, notifyExchange = false;
async function syncMealExchange(showToast = false) {
  if (!native || !mealReady) return;
  notifyExchange ||= showToast;
  if (exchanging) { exchangeAgain = true; return; }
  exchanging = true;
  try {
    do {
      exchangeAgain = false;
      const reply = await invoke("exchangeMeals", { packet: phoneMealPacket() });
      mealSyncState = reply?.state || "";
      const valid = {};
      for (const raw of [reply?.wired, reply?.cloud]) {
        if (!raw) continue;
        try { Object.assign(valid, checkedResults(typeof raw === "string" ? JSON.parse(raw) : raw)); }
        catch { mealSyncState = "invalid"; }
      }
      // Do not overwrite an open editor or a save in progress.
      if (!working && !s.open && !exchangeAgain && Object.keys(valid).length) {
        const matched = pendingMeals().filter((m) => valid[m.id]);
        if (matched.length) {
          await applyResults(matched, valid, true, true);
          exchangeAgain = true; // remove completed meals and their photos from the pending packet
        }
      }
    } while (exchangeAgain);
  } catch (e) {
    mealSyncState = "retry";
    console.warn("餐食同步失败", e);
  } finally {
    exchanging = false;
    if (notifyExchange && mealSyncMessage(mealSyncState)) tell(mealSyncMessage(mealSyncState));
    notifyExchange = false;
    if (!s.open && (page === "food" || page === "settings")) render();
    if (exchangeAgain) void syncMealExchange();
  }
}
async function configureMealFolder() {
  if (!native) return;
  const picked = await invoke("selectMealFolder");
  if (picked) {
    mealFolder = true;
    void syncMealExchange(true);
    render();
  }
}
async function forgetMealFolder() {
  if (!native) return;
  await invoke("forgetMealFolder");
  mealFolder = false;
  mealSyncState = "local";
  render();
  tell("已停止使用 iCloud 餐食文件夹，本机记录保留");
}
function mealRows(short = false) {
  const d = at(date),
    ms = d.meals || [];
  const pending = ms.filter((m) => m.kcal == null || m.protein == null);
  let html = d.nutrition
    ? `<div class="row entry"><span>夏季记录 · 全日估算</span><b>${showNum(d.nutrition.kcal)} kcal</b></div>`
    : "";
  html += coffeeRow();
  if (!ms.length && !d.nutrition)
    return (
      html +
      `<button class="camera" data-act="meal"><span>${ico("NotebookPen", 24)}</span><b>记一餐</b><small>写下吃了什么，或拍照、选照片</small></button>`
    );
  html += ms
    .slice(0, short ? 2 : ms.length)
    .map(
      (
        m,
      ) => `<button class="entry" data-act="meal:${m.id}">${m.image ? `<img src="${m.image}" alt="${esc(m.slot)}餐照">` : cardIcon("Soup", "peach")}
 <div class="expand"><b>${esc(m.slot)}</b> <small>${m.sent ? "已送到 Mac" : ""}</small><p>${esc(m.desc) || (m.image ? "餐食照片" : "手填营养")}</p>
 ${m.reason && !short ? `<p class="analysis">${showNum(m.low)}–${showNum(m.high)} kcal · ${esc(m.reason)}</p>` : ""}</div>
 <div class="right">${m.kcal != null ? `<b>${showNum(m.kcal)} kcal</b>` : tag("待分析", "peach")}<small>${m.protein != null ? showNum(m.protein) + " g 蛋白质" : "蛋白质待估"}</small></div>${ico("ChevronRight", 16)}</button>`,
    )
    .join("");
  if (short) html += btn("meal", "再记一餐", "Plus", "soft wide");
  else if (pending.length) html += `<p class="hint">上方只合计已知数值。需要估算时，请填写食物描述或添加照片。</p>`;
  return html;
}
function foodPage() {
  const n = nutrients(date), meals = pendingMeals();
  const outstanding = meals.filter((m) => !m.sent);
  return `<div class="twocol wideLeft"><div class="stack"><article class="card">${title("当日餐食", btn("meal", "记一餐", "Plus", "primary"))}
 <div class="totals"><div><small>已知热量</small><b>${showNum(n.kcal)} <small>kcal</small></b></div><div><small>已知蛋白质</small><b>${showNum(n.protein)} <small>g</small></b></div><div><small>待补全</small><b>${n.pending} <small>餐</small></b></div></div>
 ${mealRows()}${coffeeMode(date) === "default" ? `<p class="hint">默认已含一杯。文字写了拿铁会自动合并。${btn("coffee:included", "照片或手填值已包含拿铁", "", "text")}</p>` : ""}</article>
 </div><div class="stack"><article class="card">${title("餐食分析", cardIcon("Utensils"))}
 <p>全部日期 · ${meals.length} 餐待估算${meals.length ? "，含 " + meals.filter((m) => !m.image).length + " 条纯文字" : ""}</p>
 ${native ? `<p class="hint">${esc(mealFolder ? mealSyncMessage(mealSyncState) || "正在检查 iCloud" : "选择 iCloud 云盘中的「燕行餐食」，同步待分析餐食。")}。分析后回到燕行，自动取回结果。</p>
 ${mealFolder && mealSyncState !== "reselect" ? btn("syncMeals", "刷新餐食和结果", "RefreshCw", "primary wide") : btn("chooseMealFolder", "选择餐食文件夹", "CloudUpload", "primary wide")}` :
 `<p class="hint">${mac ? "从 iPhone 收到餐食文件后，在这里导入。分析完成后可把结果发回手机。" : "把文字或照片发给自己的 Mac，再请 Codex 分析。用隔空投送无需配对。"}</p>`}
 ${btn("offline", "隔空投送", "Share2", native ? "soft wide" : "primary wide")}
 ${mac || link || (!native && sessionStorage.getItem("pairKey")) ? `
 ${btn("send", (mac ? "提交本机餐食" : "通过局域网发送") + (outstanding.length ? " (" + outstanding.length + ")" : ""), "Send", "soft wide")}
 ${btn("retrieve", "取回热量与蛋白质", "RefreshCw", "soft wide")}` : ""}
 ${mac ? btn("folder", "打开待分析目录", "FolderOpen", "text wide") : btn("connect", link ? "管理局域网连接" : "使用局域网连接", "Link", "text wide")}
 </article><article class="card advice">${title("只写文字也可以")}<p>写上食物和大致分量，例如「牛腩盖饭，饭剩三分之一，另加一个蛋」。饮料注明容量与糖量。拍照时尽量拍全餐盘和餐具。</p></article></div>
 <article class="card exampleMeals">${title("两餐和一份加餐")}<div class="guide"><b>11:00 · 午餐</b><p>番茄牛腩盖饭，少汁，加深色蔬菜。肉偏少就加豆腐或鸡蛋。</p><b>15:30 · 加餐</b><p>牛奶、香蕉，按蛋白摄入选择乳清或高蛋白酸奶。拿铁和奶茶也可以用文字记录。</p><b>18:00 · 晚餐</b><p>空心菜、鱼或鸡肉、豆制品配米饭。跑步日前后按饥饿和恢复补主食。</p></div></article></div>`;
}
function trainingNote() {
  const day = at(date), a = activity(date);
  const stats = [];
  if (day.lift) stats.push(day.lift.rows.filter((r) => r.done || r.log).length + " 个力量动作");
  else if (day.legacyStrength) stats.push(esc(day.legacyStrength));
  if (value(date, "strength") > 0) stats.push("力量 " + showNum(value(date, "strength")) + " 分钟");
  if (value(date, "distance") > 0) stats.push("跑步 " + showNum(value(date, "distance"), 2) + " km");
  if (value(date, "minutes") > 0) stats.push(showNum(value(date, "minutes")) + " 分钟");
  if (day.rest) return a.actual ? "已标记休息，仍保留 " + a.actual + " 的记录和统计" : "已标记休息";
  if (!a.logged) return "未记录运动，默认休息";
  return stats.join(" · ") || "已记录运动";
}
function trainSummary() {
  const a = activity(date), icon = a.type === 0 ? "Leaf" : a.strength ? "Dumbbell" : "Footprints";
  return `<div class="workout">${cardIcon(icon)}<div><b>${a.label}</b><p>${trainingNote()}</p></div></div>
 ${recordedSessions(at(date))}<p class="hint">原计划 · ${splits[plan(date)].name}　可按当天状态调整</p>
 <div class="actions">${btn("page:train", "记录训练", "Dumbbell", "primary")}${btn("run", a.run ? "编辑跑步" : "记录跑步", "Footprints", "soft")}</div>`;
}
async function markRest() {
  const rest = !at(date).rest;
  if (rest && activity(date).actual &&
    !confirm("当天已有训练。标记休息只改当天标签，原记录、跑量和健康数据都会保留。继续吗？")) return;
  await changeDay(date, (d) => {
    if (rest) d.rest = true;
    else delete d.rest;
  });
  focusType = null;
  render();
  tell(rest ? "已标记休息" : "已恢复按运动记录显示");
}
function training() {
  const first = shift(date, -((dateOf(date).getDay() + 6) % 7)),
    day = at(date);
  const a = activity(date), type = focusType ?? a.type,
    p = splits[type], b = state.settings;
  const km = value(date, "distance"), mins = value(date, "minutes");
  return `<article class="card week">${Array.from({ length: 7 }, (_, i) => {
    const d = shift(first, i), record = activity(d);
    const label = record.label === "休息" ? "休" : record.label.includes("+") ? "混合" : record.label;
    return `<button data-act="jump:${d}" class="${d === date ? "selected" : ""}" aria-label="${d} ${record.label}${record.logged ? "" : "（默认）"}"><small>${weekday(d)}</small><strong>${label}</strong><i class="${record.logged ? "filled" : ""}"></i></button>`;
  }).join("")}</article>
 <div class="twocol wideLeft"><article class="card">${title("选择训练类型", tag(weekday(date) + " · " + a.label))}
 <p class="activityNote">${trainingNote()}</p>
 <div class="seg splitOptions">${[1, 2, 3, 4, 5, 0].map((i) => btn("split:" + i, splitNames[i], "", type === i ? "sel" : "")).join("")}</div>
 ${p ? `<h3>${p.name}</h3><p>${p.sub}</p>` : "<h3>已记录运动</h3><p>原记录没有细分类型，可在上方选择并补记。</p>"}
 ${
   type > 0 && type < 4
     ? p.items
         .map(([name, sets, tip], i) => {
           const r = day.lift?.type === type ? day.lift.rows[i] : null;
           return `<div class="exercise"><div class="expand"><strong>${r?.done ? "✓ " : ""}${name}</strong><p>${esc(r?.log) || tip}</p></div>${tag(sets, "muted")}</div>`;
         })
         .join("")
     : type > 3 ? `<div class="advice pad"><b>${p.short}</b><p>快走热身，保留交谈余量。状态差时改为跑走结合或轻松骑行。</p></div>` : ""
 }
 ${type === 0 ? btn("rest", day.rest ? "取消休息标记" : "标记为休息", "Leaf", "soft wide") :
    type ? btn(type > 3 ? "run:" + type : "lift:" + type, type > 3 ? "记录" + p.name : "填写动作和组数", "PencilLine", "primary wide") : ""}
 <p class="hint">${type > 0 && type < 4 ? "力量训练每组留 2–3 次余力。所有组稳定完成上限再小幅增加负荷。" : "周历上的圆点表示已记录运动或手动标记休息。"}</p>
 <div class="planTip"><small>建议安排 · ${weekday(date)}</small>
 ${type !== plan(date) ? `<b>${splits[plan(date)].name}</b><p>${splits[plan(date)].sub}</p>${linkButton("split:" + plan(date), "查看建议")}` : `<p>${splits[type].name} · 可按当天状态调整</p>`}</div>
 </article><div class="stack"><article class="card">${title("当日运动", iconBtn("run", "记录跑步", "Plus"))}
 ${a.run ? `<p>${splitNames[a.runType] || "跑步 · 类型未指定"}</p>` : ""}
 ${recordedSessions(day)}
 ${day.workouts?.length ? linkButton("review:session","查看运动心率曲线") : ""}
 <div class="totals"><div><small>跑步 km</small><b>${showNum(km, 2)}</b></div><div><small>分钟</small><b>${showNum(mins)}</b></div><div><small>均心率</small><b>${showNum(value(date, "runHR"))}</b></div></div>
 ${day.legacyStrength ? `<p>夏季记录 · ${esc(day.legacyStrength)}</p>` : ""}
 ${day.lift ? btn("lift:" + day.lift.type, "编辑已记 · " + splits[day.lift.type].name, "Dumbbell", "soft wide") : ""}
 ${day.health?.strength ? `<p>健康 · 力量训练 ${showNum(day.health.strength)} 分钟</p>` : ""}
 ${btn("run", "编辑跑步记录", "Footprints", "text wide")}</article>
 <article class="card">${title("力量基线", iconBtn("goals", "编辑基线", "Pencil"))}
 ${[
   ["平板卧推", b.bench],
   ["辅助引体 · 实际拉起", b.pull],
   ["杠铃深蹲", b.squat],
 ]
   .map(([n, k]) => `<div class="row entry"><span>${n}</span><b>${k} kg</b></div>`)
   .join("")}
 <p class="hint">均为估计 1RM。引体记录实际负荷，目标逐渐接近自身体重。减重辅助值 ≈ 体重 − 实际负荷。</p></article>
 </div></div>`;
}

// Cardiorespiratory metrics are local to the diary. Coffee and meal exchange never read this view.
let cardioOpen = false, chosenSession = "", requestCardio = false;
const cardioFields = {
  restHR: ["静息心率", "次/分", "Apple 健康每日静息值"],
  walkHR: ["步行平均心率", "次/分", "Apple 健康最新日值"],
  vo2Max: ["最大摄氧量", "mL/kg/min", "Apple 健康有氧适能"],
  hrv: ["心率变异性", "ms", "SDNN 样本均值", "hrvCount"],
  hrr1: ["一分钟心率恢复", "次/分", "Apple 健康当日最新值"],
  sleepResp: ["睡眠呼吸频率", "次/分", "睡着期间均值", "sleepRespCount"],
  sleepHRMin: ["睡眠最低心率", "次/分", "睡着期间最低读数", "sleepHRCount"],
  sleepHRMax: ["睡眠最高心率", "次/分", "睡着期间最高读数", "sleepHRCount"],
};
const healthFields = [...Object.keys(cardioFields), "hrvCount","sleepHRCount","sleepRespCount",
  "weight","sleep","steps","active","distance","minutes","runHR","strength"];
function metricValues(incoming) {
  return Object.fromEntries(healthFields.filter(k => finite(incoming?.[k]) && (incoming[k] >= 0 || k==="hrr1"))
      .map(k => [k, incoming[k]]));
}
function metricTiles() {
  return Object.entries(cardioFields).map(([key,[name,unit,tip,count]])=>{
    const [stamp,v] = recent(date,key);
    const n = stamp && count && value(stamp,count);
    const text = stamp ? (stamp === date ? "当日" : stamp.slice(5).replace("-","/")) +
      (n ? " · "+showNum(n)+" 个样本" : "") : "暂无样本";
    return `<button class="vital" data-act="vital:${key}" aria-label="查看${name}趋势">
      <span>${name}${ico("ArrowUpRight",14)}</span><b>${showNum(v)} <small>${unit}</small></b>
      <small>${text}</small></button>`;
  }).join("");
}
function availableSessions() {
  return Object.keys(state.days).filter(k=>k<=date).sort().reverse().flatMap(k=>{
    const rows = at(k).workouts;
    if (!Array.isArray(rows)) return [];
    return rows.map((w,i)=>({w,k,id:k+"_"+i})).filter(e=>e.w && typeof e.w==="object").reverse();
  });
}
function safeCurve(w) {
  if (!Array.isArray(w.curve) || !Number.isInteger(w.binSeconds) || w.binSeconds<1 ||
      !Number.isInteger(w.elapsed) || w.elapsed<1) return [];
  let prev=-1;
  return w.curve.slice(0,240).filter(pair=>{
    if(!Array.isArray(pair) || pair.length!==2) return false;
    const [x,y]=pair;
    if(!Number.isSafeInteger(x)||x<=prev||x>=w.elapsed||!finite(y)||y<=0||y>1000) return false;
    prev=x;
    return true;
  });
}
const clockLabel = sec => Math.floor(sec/60)+":"+pad(Math.floor(sec%60));
function workoutGraph(w) {
  const points=safeCurve(w);
  if (!points.length) return '<p class="hint">没有可用的运动心率采样。请确认已授权心率并完成同步，旧训练可选中日期后重新读取。</p>';
  const bin=w.binSeconds, limit=w.elapsed;
  const hr=points.map(v=>v[1]);
  const lo=Math.max(0,Math.floor((Math.min(...hr)-4)/10)*10),hi=Math.ceil((Math.max(...hr)+4)/10)*10;
  const X=s=>32+286*(s/limit), Y=y=>12+113*(hi-y)/(hi-lo);
  const grid=[lo,(lo+hi)/2,hi].map(y=>`<path d="M32 ${Y(y)}H318" stroke="#dce7df" stroke-dasharray="3 3"/><text x="2" y="${Y(y)+4}">${y}</text>`).join("");
  const xs=[0,Math.floor(limit/2),limit].map((s,i)=>`<text x="${X(s)}" y="146" text-anchor="${['start','middle','end'][i]}">${clockLabel(s)}</text>`).join("");
  const shape=points.map(([s,y],i)=>(i && s-points[i-1][0]===bin ? "L":"M")+X(s).toFixed(2)+" "+Y(y).toFixed(2)).join(" ");
  const dots=points.map(([s,y],i)=>`<circle data-idx="${i}" cx="${X(s)}" cy="${Y(y)}" r="1.8" fill="#c05a38"/>`).join("");
  return `<div class="trace"><svg viewBox="0 0 324 154" role="img" aria-label="按开始后经过时间绘制的平均心率，采样空档处断开">
    ${grid}${xs}<path d="${shape}" fill="none" stroke="#bc5536" stroke-width="2.2" stroke-linejoin="round"/>${dots}
    <circle class="focusPulse" cx="${X(points[0][0])}" cy="${Y(hr[0])}" r="5" fill="#ad3c22" stroke="white" stroke-width="2"/></svg>
    <output id="pulseValue">${clockLabel(points[0][0])} 起 · ${hr[0]} 次/分</output>
    ${points.length>1 ? `<input aria-label="浏览训练心率" id="pulseScrub" type="range" min="0" max="${points.length-1}" value="0" step="1">` : ""}
    <small>每 ${bin} 秒取均值 · 横轴为经过时间，含暂停。缺测处断开。</small></div>`;
}
function currentSession(items) {
  return items.find(o=>o.id===chosenSession) || items[0];
}
function sessionPanel() {
  const items=availableSessions(), selected=currentSession(items);
  if (!selected) return '<p>所选日期及之前还没有可读的训练。记录跑步、骑行或力量训练，等手表同步后再补读。</p>';
  const w=selected.w;
  const choice=items.map(o=>`<option value="${o.id}" ${o===selected?'selected':''}>${o.k}　${esc(o.w.start)} · ${esc(o.w.kind)}${o.w.km>0?" "+showNum(o.w.km,2)+" km":""}</option>`).join("");
  return `<select id="sessionPick" aria-label="切换训练场次">${choice}</select>
  <div class="totals"><div><small>训练分钟</small><b>${showNum(w.minutes)}</b></div><div><small>平均心率</small><b>${showNum(w.meanHR)}</b></div><div><small>最高记录</small><b>${showNum(w.peakHR)}</b></div></div>
  ${workoutGraph(w)}<p class="hint">单次最高记录不代表个人最大心率。曲线优先用关联样本，无关联时使用该时段的心率。</p>`;
}
function cardioPanel() {
  const read=native ? btn("recentHealth", healthUpdating?"读取中…":requestCardio?"授权心肺指标":"补读近两周","RefreshCw","soft"):"";
  return `<div class="twocol cardio"><article class="card">${title("心肺与恢复",read)}
    <p class="hint">截至 ${date} 的各项最近读数，点指标查看变化。</p>
    ${requestCardio?'<p class="newScope">新增 5 项健康权限待确认。原有读取仍可用。</p>':""}
    <div class="vitalGrid">${metricTiles()}</div>
    <details><summary>数据来源和缺测说明</summary>
      <p>HRV 为当日 SDNN 样本均值。睡眠心率上下限和呼吸频率来自实际睡着的区间，按醒来日期记录。仅一个心率样本时上下限相同。</p>
      <p>一分钟心率恢复和最大摄氧量取 Apple 健康当日最新记录，不自动归到某次训练。跑步机通常不会生成 Apple 有氧适能。没有记录、权限未开或未同步都可能显示缺测。</p>
      <p>这些数据用于观察趋势，不能用于排除心脏疾病。运动中胸痛或近乎晕厥应立即停下并就医。</p>
    </details></article>
    <article class="card sessionCard">${title("运动心率曲线")}${sessionPanel()}</article></div>`;
}
document.addEventListener("input",e=>{
  if(e.target.id!=="pulseScrub") return;
  const i=Number(e.target.value), dot=$('.trace [data-idx="'+i+'"]'), marker=$(".trace .focusPulse");
  const selected=currentSession(availableSessions());
  const pair=selected && safeCurve(selected.w)[i];
  if(!pair||!marker||!dot)return;
  for(const attr of ["cx","cy"])marker.setAttribute(attr,dot.getAttribute(attr));
  $("#pulseValue").textContent=clockLabel(pair[0])+" 起 · "+pair[1]+" 次/分";
});

const modes = {
  ...cardioFields,

  weight: ["体重", "kg"],
  waist: ["标准腰围", "cm"],
  narrow: ["最细腰围", "cm"],
  distance: ["跑量", "km"],
  pullKg: ["引体负荷", "kg"],
  sleep: ["睡眠", "小时"],
  protein: ["蛋白质", "g"],
};
function timeline() {
  const xs = Object.keys(state.days)
    .filter((d) => d <= date && (!range || d >= shift(date, 1 - range)))
    .sort();
  return xs
    .map((d) => ({ d, y: trendKey === "protein" ? nutrients(d).protein : value(d, trendKey) }))
    .filter((v) => finite(v.y));
}
function trends() {
  const tabs = `<div class="seg healthTabs">${btn("review:usual","身体趋势","",""+(!cardioOpen?"sel":""))}${btn("review:cardio","心肺与恢复","HeartPulse",cardioOpen?"sel":"")}</div>`;
  if(cardioOpen) return tabs + cardioPanel();
  const xs = timeline(),
    last = xs.at(-1),
    delta = xs.length > 1 ? rounded(last.y - xs[0].y, 2) : null;
  const days = Object.keys(state.days)
    .filter((d) => d <= date && (!range || d >= shift(date, 1 - range)))
    .sort()
    .reverse();
  return tabs + `<article class="card graph">${title(
    "变化趋势",
    `<select id="mode" aria-label="趋势指标">${Object.entries(modes)
      .map(([k, v]) => `<option value="${k}" ${trendKey === k ? "selected" : ""}>${v[0]}</option>`)
      .join("")}</select>`,
  )}
 <div class="seg">${[7, 30, 90, 0].map((n) => btn("range:" + n, n ? n + " 天" : "全部", "", range === n ? "sel" : "")).join("")}</div>
 <div class="row"><div class="value">${showNum(last?.y, 2)} <small>${modes[trendKey][1]}</small></div>${tag(delta == null ? xs.length + " 个记录日" : (delta > 0 ? "+" : "") + delta + " " + modes[trendKey][1] + " · " + xs.length + " 个记录日")}</div>
 <div id="chart"></div>${cardioFields[trendKey]?`<p class="hint">${cardioFields[trendKey][2]} · 缺测日期断开显示</p>`:""}<p class="hint">${last ? "最近记录 " + last.d : "这个区间还没有数据，可切换为全部。"} ${trendKey === "weight" ? "细点为单日体重，深绿线为连续 7 日均重。缺测处断开。" : trendKey === "pullKg" ? "按各日最高实际组负荷统计，不等于 1RM。" : ""}</p></article>
 <article class="card">${title("每日记录", tag(days.length + " 天", "muted"))}
 <div class="history"><div class="hist headings"><span>日期</span><span>体重 kg</span><span>热量 kcal</span><span>蛋白 g</span><span>睡眠 h</span></div>
 ${days.map((d) => `<button class="hist" data-act="openDay:${d}"><span>${d.slice(5)} <small>${d.slice(0, 4)}</small></span><span>${showNum(value(d, "weight"), 2)}</span><span>${showNum(nutrients(d).kcal)}${nutrients(d).pending ? "*" : ""}</span><span>${showNum(nutrients(d).protein)}</span><span>${showNum(value(d, "sleep"))}</span></button>`).join("")}</div><p class="hint">点击日期查看详情。* 表示有餐次未分析。夏季记录按原始分项估算，包含已报告的奶昔，未计固定误差预留。</p></article>`;
}
function drawGraph() {
  const node = $("#chart"),
    xs = timeline();
  if (!node || !xs.length) return;
  const W = Math.max(280, node.clientWidth),
    H = 190;
  const ys = xs.map((o) => o.y),
    hi = Math.max(...ys) + 0.4,
    lo = trendKey === "hrr1" ? Math.min(...ys) - 0.4 : Math.max(Math.min(...ys) - 0.4, 0);
  const span = (dateOf(xs.at(-1).d) - dateOf(xs[0].d)) / 86400000;
  const X = (d) => (span ? 44 + ((W - 74) * ((dateOf(d) - dateOf(xs[0].d)) / 86400000)) / span : W / 2);
  const Y = (y) => 10 + ((H - 38) * (hi - y)) / (hi - lo);
  const layers = [0, 0.25, 0.5, 0.75, 1].map(
    (r) =>
      `<path d="M40 ${Y(lo + r * (hi - lo))}H${W - 15}" stroke="#e1e8e1"/><text x="0" y="${Y(lo + r * (hi - lo)) + 4}">${rounded(lo + r * (hi - lo))}</text>`,
  );
  layers.push(`<text x="40" y="${H - 1}">${xs[0].d.slice(5)}</text>`);
  if (span) layers.push(`<text text-anchor="end" x="${W - 12}" y="${H - 1}">${xs.at(-1).d.slice(5)}</text>`);
  for (const avg of trendKey === "weight" ? [false, true] : [false]) {
    let prev = null,
      path = "";
    for (const { d, y } of xs) {
      const v = avg ? weightMean(d) : y;
      if (v == null) continue;
      path += (prev && shift(prev, 1) === d ? "L" : "M") + X(d) + " " + Y(v);
      if (!avg)
        layers.push(
          `<circle cx="${X(d)}" cy="${Y(v)}" r="${xs.length > 30 ? 2.7 : 4.5}" fill="#58a496"><title>${d} · ${y}</title></circle>`,
        );
      prev = d;
    }
    layers.push(
      `<path d="${path}" stroke="${avg ? "#16594e" : "#95c8bc"}" stroke-width="${avg ? 2.8 : 1.4}" fill="none"/>`,
    );
  }
  node.innerHTML = `<svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}" aria-label="${modes[trendKey][0]}图表">${layers.join("")}</svg>`;
}
let healthUpdating = false, lastHealthRead = 0, healthStatus = "", backgroundStatus = "", healthDay = "";
const autoHealth = () => state.settings.autoHealth ?? Object.values(state.days).some(d => Object.keys(d.health || {}).length);
function healthCaption(key) {
  if (!native) return "";
  const row = at(key);
  if (!row.health) return "";
  if (key === now()) return "今日累计，尚未结束";
  if (!row.activityComplete) return "部分指标可能只统计到当天读取时";
  return row.health.steps < 500 ? "步数偏少，请核对手表佩戴和同步情况" : "已在次日或之后复读活动数据";
}
async function updateRecentHealth(interactive = false) {
  if (!native || !mealReady || healthUpdating || (!interactive &&
      (document.hidden || !autoHealth() || (healthDay === now() && Date.now() - lastHealthRead < 60000)))) return;
  healthUpdating = true;
  try {
    const packet = await invoke("recentHealth", {interactive});
    if (packet?.type !== "yanxing-activity-1" || !dayValid(packet.today) || !packet.days)
      throw new Error("摘要未更新，原记录已保留");
    // Querying may take a few seconds. Merge against current state, after pending edits.
    while (working || s.open) await new Promise(resolve => setTimeout(resolve, 180));
    const changes = {};
    let count = 0;
    for (const [key, result] of Object.entries(packet.days)) {
      if (!dayValid(key) || key > packet.today || key < shift(packet.today,-14) || at(key).archive) continue;
      const incoming = result.metrics || {};
      const metrics = metricValues(incoming);
      if (!Object.keys(metrics).length && !result.sessions?.length) continue;
      count++;
      const d = copy(at(key));
      const hadSport = d.health?.distance || d.health?.minutes || d.health?.strength;
      d.health = { ...d.health, ...metrics };
      if (metrics.steps != null) d.activityComplete = key < packet.today;
      if (Array.isArray(result.sessions) && result.sessions.length) d.workouts = result.sessions;
      if (!hadSport && (metrics.distance || metrics.minutes || metrics.strength)) delete d.rest;
      if (JSON.stringify(d) !== JSON.stringify(at(key))) changes[key] = d;
    }
    if (Object.keys(changes).length) await commit(changes);
    lastHealthRead = Date.now();
    healthDay = packet.today;
    requestCardio = packet.requestCardio === true;
    const prior = packet.days[shift(packet.today,-1)];
    const hasYesterday = prior && (Object.keys(prior.metrics || {}).length || prior.sessions?.length);
    backgroundStatus = ({scheduled:"已向 iOS 申请每日后台刷新", disabled:"系统后台刷新不可用，打开燕行时补读",
      unavailable:"这次未排入后台计划，打开燕行时重试", off:"已关闭每日补读"})[packet.background] || "";
    healthStatus = (hasYesterday ? "昨日已补读" : "昨日暂无数据") + " · 共 " + count + " 天 · " + new Date().toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"})
      + (packet.failed?.length ? " · " + packet.failed.length + " 天未完成" : "");
    if (interactive) tell(healthStatus);
  } catch (e) {
    healthStatus = "未能更新，请检查健康授权并重试";
    if (interactive) tell(e?.message || String(e));
  } finally {
    healthUpdating = false;
    if (!s.open) render();
  }
}
function healthTools() {
  if (!native) return "";
  const on = autoHealth();
  return '<article class="card"><h3>补齐 Apple 健康</h3><p>每日 10 点起由 iOS 安排补读昨天的体重、睡眠、心率、步数、活动能量和训练。打开燕行时复查近两周。手填值优先，饮食仍由你记录。点「立即补读」可授权新增心肺项目。</p>'
    + '<p class="hint">摘要仅存 iPhone，可由已配对的 Mac 按需读取，不进餐食云盘。关闭自动补读会清除独立摘要，日记仍保留。</p>'
    + '<p>' + esc(healthUpdating ? "正在读取…" : healthStatus || (on ? "自动补读已开启" : "自动补读已关闭")) + '</p>'
    + (on && backgroundStatus ? '<p class="hint">' + esc(backgroundStatus) + '</p>' : "")
    + '<div class="actions">' + btn("recentHealth", "立即补读", "RefreshCw", "primary")
    + btn("toggleHealth", on ? "关闭自动补读" : "开启自动补读", "", "soft") + '</div></article>';
}
function recordedSessions(d) {
  if (!Array.isArray(d.workouts) || !d.workouts.length) return "";
  return d.workouts.map(w => {
    const text = [esc(w.start) + " " + esc(w.kind), showNum(w.minutes) + " 分钟"];
    if (w.km > 0) text.push(showNum(w.km,2) + " km");
    if (w.meanHR > 0) text.push("平均心率 " + showNum(w.meanHR));
    if (w.peakHR > 0) text.push("最高 " + showNum(w.peakHR));
    return '<p class="hint">' + text.join(" · ") + '</p>';
  }).join("");
}

function prefs() {
  const settings = [
    ["Target", "阶段目标", "体重、饮食参考、跑量与三项力量基线", "goals"],
    [
      "HeartPulse",
      "Apple 健康",
      native ? "读取所选日期的健康与 Apple Watch 训练数据" : "需要安装 iPhone 原生版。网页可以手填。",
      "health",
    ],
    [
      "Bell",
      "日常提醒",
      native ? (state.settings.enabled ? "已安排每日提醒" : "开启本地提醒") : "自定义时间，下载日历提醒文件",
      "remind",
    ],
    ["Share2", "隔空投送", "传送餐食和分析结果，无需局域网配对", "offline"],
    ["CloudUpload", "餐食自动同步", native ? (mealFolder ? (mealSyncMessage(mealSyncState) || "已选择 iCloud Drive/燕行餐食") : "首次选择 iCloud Drive/燕行餐食") : "安装 iPhone 原生版后可用", "mealFolder"],
    ["Link", "局域网连接", link ? "已连接，点此管理" : "可选，仅在可信网络使用", "connect"],
    ["Download", "导出本机备份", "含照片与已读取的健康数据，请妥善保存", "export"],
    ["Upload", "导入记录", "选择 JSON 备份或「历史记录.json」，先预览再合并", "import"],
  ];
  return `<div class="twocol wideLeft"><article class="card menuList">${settings.map(([ic, a, b, action]) => `<button data-act="${action}">${cardIcon(ic)}<div class="expand"><strong>${a}</strong><p>${b}</p></div>${ico("ChevronRight")}</button>`).join("")}</article>
 <div class="stack">${healthTools()}<article class="card advice"><h3>本机数据</h3><p>已记录 ${Object.keys(state.days).length} 天，保存 ${allMeals().filter((m) => m.image).length} 张餐照。</p><p>${native ? "记录保存在 App 本地。删除 App 前请备份。" : "浏览器按地址分开存储。请用相同浏览器和地址打开。无痕模式、清除网站数据或手机地址变化都可能导致记录不可见。"}</p><p>餐食可用隔空投送分享，默认保存在本机。电脑和手机的日常数据各自独立，定期导出备份。</p></article>
 <article class="card">${title("记录口径")}<p>晨起排空，进食前称重。标准腰围取最低肋骨和髂嵴上缘中点，自然呼气末读数。最细处另记。</p><p>活动热量仅作参考，不从摄入中扣减。参考值可在阶段目标中修改。</p></article></div></div>`;
}
function popup(header, html, save = "", extra = "") {
  s.innerHTML = `<form id="form"><div class="row modalHead"><h2>${header}</h2>${iconBtn("close", "关闭", "X")}</div><div class="modalBody">${html}</div>${save || extra ? `<div class="modalFoot">${extra}${save ? `<button class="primary" type="submit">${save}</button>` : ""}</div>` : ""}</form>`;
  if (!s.open) s.showModal();
  s.scrollTop = 0;
}
function number(k, t, v, max = 1000, step = "any", min = 0, req = false, placeholder = "留空为未知") {
  return `<label>${t}<input name="${k}" type="number" inputmode="decimal" value="${esc(v)}" step="${step}" min="${min}" max="${max}" ${req ? "required" : ""} placeholder="${esc(placeholder)}"></label>`;
}
const field = (k, t, v, placeholder = "") =>
  `<label>${t}<input name="${k}" maxlength="130" value="${esc(v)}" placeholder="${esc(placeholder)}"></label>`;
const noteBox = (k, t, v, p) =>
  `<label>${t}<textarea name="${k}" maxlength="700" rows="3" placeholder="${p}">${esc(v)}</textarea></label>`;
const num = (fd, k) => (fd.get(k) === "" ? null : Number(fd.get(k)));
function bind(fn) {
  $("#form").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target,
      submit = f.querySelector("[type=submit]");
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const msg = await fn(new FormData(f));
      if (msg === false) return;
      s.close();
      render();
      tell(msg || "记录已保存");
    } catch (e) {
      error(e);
    } finally {
      submit.disabled = false;
    }
  };
}
function manual(fields, header, desc, runType) {
  const d = at(date);
  const isRun = runType !== undefined;
  const kind = isRun ? `<label>跑步类型<select name="runType">
    <option value="">未指定</option>${[4, 5].map((t) => `<option value="${t}" ${runType === t ? "selected" : ""}>${splitNames[t]}</option>`).join("")}
    </select></label>` : "";
  popup(
    header,
    `<p>${date} · ${desc}</p>${kind}<div class="fields">${fields.map(([k, t, limit, step, min]) => number(k, t, d[k], limit, step, min, false, d.health?.[k] != null ? "健康 " + d.health[k] : "选填")).join("")}</div>${!isRun ? noteBox("note", "当天感受", d.note, "精力、饥饿、压力或疼痛…") : ""}`,
    "保存记录",
  );
  bind(async (fd) => {
    await changeDay(date, (d) => {
      for (const [k] of fields)
        if (num(fd, k) == null) delete d[k];
        else d[k] = num(fd, k);
      if (fd.has("note")) d.note = fd.get("note");
      if (isRun) {
        const hasRun = fields.some(([k]) => (d[k] ?? d.health?.[k]) > 0);
        if (!hasRun && !activity(date).run) throw new Error("请至少填写一项跑步数据，或返回选择休息");
        if (hasRun && fd.get("runType")) d.runType = num(fd, "runType");
        else delete d.runType;
        if (hasRun) delete d.rest;
      }
    });
    if (isRun) focusType = null;
  });
}
function bodyEditor() {
  manual(
    [
      ["weight", "晨重 · kg", 350, "any", 1],
      ["sleep", "睡眠 · 小时", 24],
      ["waist", "标准腰围 · cm", 230],
      ["narrow", "最细腰围 · cm", 230],
      ["steps", "步数", 200000, 1],
      ["restHR", "静息心率", 250, 1],
      ["active", "活动能量 · kcal", 15000],
      ["energy", "精力 · 1–5", 5, 1, 1],
    ],
    "身体记录",
    "手填值优先，留空可显示健康数据",
  );
}
function runEditor(type) {
  manual(
    [
      ["distance", "当日跑步 · km", 500],
      ["minutes", "总时长 · 分钟", 1440],
      ["runHR", "平均心率", 250],
      ["effort", "费力程度 · 1–10", 10, 1, 1],
    ],
    "跑步记录",
    "同日多次跑步填合计。清空手填值后会使用已有的健康数据。",
    type || activity(date).runType,
  );
}
function liftEditor(t) {
  const p = splits[t],
    old = at(date).lift,
    current = old?.type === t ? old : null;
  const rows = p.items.map(
    (
      [name, target, tip],
      i,
    ) => `<div class="liftLine"><label class="tick"><input name="c${i}" type="checkbox" ${current?.rows[i]?.done ? "checked" : ""}>${name}　<small>${target}</small></label>
 <input name="t${i}" value="${esc(current?.rows[i]?.log)}" maxlength="100" placeholder="实际重量 × 次数 × 组数"><small>${tip}</small></div>`,
  );
  popup(
    p.name,
    `<p>${date} · 勾选完成的动作，重量可分组填写。</p>${old && !current ? '<p class="warning">保存将替换这一天另一部位的力量记录。</p>' : ""}
 ${t === 2 ? number("pullKg", "引体最高组实际拉起重量 · kg", at(date).pullKg, 300) : ""}${rows.join("")}`,
    "保存训练",
    old ? btn("eraseLift", "删除本日力量记录", "", "danger") : "",
  );
  bind(async (fd) => {
    if (old && !current && !confirm("替换已有力量训练？")) return false;
    const rows = p.items.map((a, i) => ({ done: fd.has("c" + i), log: fd.get("t" + i).trim() }));
    if (!rows.some((r) => r.done || r.log) && !(t === 2 && num(fd, "pullKg") != null))
      throw new Error("请勾选动作或填入实际训练");
    await changeDay(date, (d) => {
      d.lift = { type: t, rows };
      delete d.rest;
      if (t === 2 && num(fd, "pullKg") != null) d.pullKg = num(fd, "pullKg");
      else delete d.pullKg;
    });
    focusType = null;
  });
}
function goalsEditor() {
  const fields = [
    ["start", "起点体重 kg", 350],
    ["goal", "目标体重 kg", 350],
    ["cal", "能量参考 kcal", 10000],
    ["pro", "蛋白质 g", 450],
    ["run", "每周跑量 km", 400],
    ["bench", "卧推 1RM kg", 500],
    ["pull", "引体实际 1RM kg", 300],
    ["squat", "深蹲 1RM kg", 500],
  ];
  popup(
    "阶段目标",
    `<p>初值为试行参考，可随阶段调整。</p><div class="fields">${fields.map(([k, t, max]) => number(k, t, state.settings[k], max, "any", 1, true)).join("")}</div>`,
    "保存目标",
  );
  bind((fd) =>
    commit({ settings: { ...state.settings, ...Object.fromEntries(fields.map(([k]) => [k, num(fd, k)])) } }),
  );
}
async function shrink(file) {
  const u = URL.createObjectURL(file),
    i = new Image();
  try {
    i.src = u;
    await i.decode();
    const scale = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)),
      c = document.createElement("canvas");
    c.width = Math.round(i.naturalWidth * scale);
    c.height = Math.round(i.naturalHeight * scale);
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(i, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/jpeg", 0.83);
    if (!data.startsWith("data:image/jpeg") || data.length > 4600000) throw new Error();
    return data;
  } catch {
    throw new Error("照片解码失败，请换用较小的 JPEG 或 PNG");
  } finally {
    URL.revokeObjectURL(u);
  }
}
function mealEditor(id) {
  const old = at(date).meals?.find((m) => m.id === id);
  photo = old?.image || "";
  const hr = new Date().getHours();
  const which = old?.slot || (hr < 10 ? "早餐" : hr < 14 ? "午餐" : hr < 17 ? "加餐" : "晚餐");
  popup(
    old ? "编辑餐食" : "记录餐食",
    `<p>${date} · 只写文字、只放照片或两者一起都可以。</p>
 <div class="mealSlots">${slots.map((slot) => `<label><input type="radio" name="slot" value="${slot}" ${slot === which ? "checked" : ""}><span>${slot}</span></label>`).join("")}</div>
 ${noteBox("desc", "吃了什么", old?.desc, "例如 1 个牛肉堡、450 ml 少糖拿铁")}
 <div id="preview"></div><div class="actions"><label class="fileBtn">${ico("Camera")}拍照<input hidden type="file" accept="image/*" capture="environment"></label><label class="fileBtn">${ico("Images")}选照片<input hidden type="file" accept="image/*"></label></div>
 <p class="hint">热量和蛋白质可以留空，分析后再导入。</p>
 <div class="fields">${number("kcal", "热量 · kcal", old?.kcal, 15000)}${number("protein", "蛋白质 · g", old?.protein, 1000)}</div>
 ${old?.reason ? `<p>估算范围 ${showNum(old.low)}–${showNum(old.high)} kcal · ${esc(old.reason)}</p>` : ""}
 ${old?.sent ? "<small>餐食已送达。修改餐别、文字或照片后需重新发送，Mac 上会保留旧记录。</small>" : ""}`,
    "保存餐食",
    old ? btn("deleteMeal:" + id, "删除", "Trash2", "danger") : "",
  );
  preview();
  s.querySelectorAll("[type=file]").forEach(
    (el) =>
      (el.onchange = async () => {
        if (!el.files[0]) return;
        const f = el.form,
          b = f.querySelector("[type=submit]");
        b.disabled = true;
        try {
          const url = await shrink(el.files[0]);
          if (f.isConnected) {
            photo = url;
            preview();
          }
        } catch (e) {
          error(e);
        } finally {
          b.disabled = false;
          el.value = "";
        }
      }),
  );
  bind(async (fd) => {
    const desc = fd.get("desc").trim(),
      slot = fd.get("slot");
    let kcal = num(fd, "kcal"),
      protein = num(fd, "protein");
    if (!desc && !photo && kcal == null && protein == null) throw new Error("请添加照片、菜品或营养信息");
    const changed = old && (photo !== (old.image || "") || desc !== (old.desc || "") || slot !== old.slot);
    if (changed && old.reason && kcal === old.kcal && protein === old.protein) {
      kcal = null;
      protein = null;
    }
    const m = {
      ...(changed ? {} : old),
      id: !old || changed ? uuid() : id,
      desc,
      slot,
      kcal,
      protein,
      image: photo,
    };
    if (old && (kcal !== old.kcal || protein !== old.protein)) {
      delete m.reason;
      delete m.low;
      delete m.high;
    }
    await changeDay(date, (d) => {
      d.meals = old ? d.meals.map((x) => (x.id === id ? m : x)) : [...(d.meals || []), m];
    });
    void syncMealExchange();
    page = "food";
    return !photo && desc ? "文字餐食已保存到本机" : "餐食已保存到本机";
  });
}
function preview() {
  $("#preview").innerHTML = photo
    ? `<img alt="餐照预览" src="${photo}">${iconBtn("removePic", "移除餐照", "X")}`
    : "";
}

function connection() {
  if (mac) {
    const url = link ? link.base + "/#key=" + link.key : "";
    popup(
      "连接 iPhone",
      `<p>仅在私人热点或可信家庭 Wi-Fi 使用。传输为局域网 HTTP，未加密。请勿使用公共校园网，不要分享二维码。</p>
  ${
    link
      ? `<div class="qr"><canvas id="qr"></canvas></div><p>扫描二维码，用 Safari 记录餐食。原生版可将下方地址粘贴到「设置 → 局域网连接」。</p>
  <input readonly aria-label="配对地址" id="pairURL" value="${esc(url)}">
  ${btn("copyLink", "复制配对地址", "ClipboardCopy", "soft wide")}${btn("unpair", "关闭手机连接", "", "danger wide")}`
      : `<p>将手机和 Mac 连接到同一可信网络。开启后可以扫码访问网页，已保存的健康和历史记录不会开放给手机。</p>${btn("startPair", "开启临时连接", "QrCode", "primary wide")}`
  }`,
    );
    if (link) window.renderQR($("#qr"), link.base + "/?auth=" + link.key + "#key=" + link.key);
  } else if (native) {
    popup(
      "连接 Mac",
      `<p>在 Mac 网页中选择「局域网连接」，开启临时连接，复制配对地址粘贴到下方。会话只保留到 App 进程退出。</p>
  <p class="warning">仅限个人热点或可信网络，餐食通过局域网 HTTP 明文传输。</p>
  ${link ? tag("已设置地址 · " + link) : ""}
  <label>配对地址<input name="url" type="text" autocapitalize="none" autocomplete="off" placeholder="http://…/#key=…" required></label>`,
      "连接",
      link ? btn("disconnect", "解除连接", "", "danger") : "",
    );
    bind(async (fd) => {
      link = await invoke("pair", { url: fd.get("url").trim() });
      return "已与 Mac 配对";
    });
  } else {
    const key = sessionStorage.getItem("pairKey");
    popup(
      "连接状态",
      `<p>${key ? "配对码已存于本次 Safari 会话。请保持 Mac 服务运行。" : "请使用相机扫描 Mac「局域网连接」生成的二维码。"}</p><p>两端数据各自保存。如有更换网络或浏览器的计划，先导出备份。</p>
  ${key ? `<p>使用原生 App 时，复制或长按下方地址，再粘贴到 App 的「局域网连接」。</p><input readonly id="pairURL" value="${esc(location.origin + "/#key=" + key)}">${btn("copyLink", "复制地址", "ClipboardCopy", "soft wide")}` : ""}`,
    );
  }
}
async function sendMeals() {
  const queue = pendingMeals().filter((m) => !m.sent);
  if (!queue.length) return tell("没有新餐次需要发送");
  if (!mac && !(native ? link : sessionStorage.getItem("pairKey"))) return connection();
  if (!confirm("将 " + queue.length + " 份待分析餐食的日期、餐别、文字和可选照片提交到自己的 Mac？")) return;
  let count = 0;
  try {
    for (const m of queue) {
      const { date: d, id, image, slot, desc } = m;
      await request("meal", { date: d, id, image, slot, desc });
      await changeDay(d, (row) => {
        const target = row.meals.find((x) => x.id === id);
        if (target) target.sent = true;
      });
      count++;
      tell("已发送 " + count + " / " + queue.length);
    }
    tell("已送到 Mac。可请 Codex 读取「我的餐照」");
  } catch (e) {
    throw new Error("已发送 " + count + " 餐，其余可重试。" + (e.message || String(e)));
  } finally {
    render();
  }
}
async function retrieve() {
  const sent = allMeals().filter((m) => m.sent && (m.kcal == null || m.protein == null));
  if (!sent.length) return tell("暂无等待取回的餐次");
  const obj = {};
  for (let i = 0; i < sent.length; i += 300)
    Object.assign(obj, await request("results", { ids: sent.slice(i, i + 300).map((m) => m.id) }));
  await applyResults(sent, obj);
}
async function applyResults(sent, obj, fromFile = false, silent = false) {
  let n = 0;
  const changes = {};
  for (const m of sent)
    if (obj[m.id]) {
      const day = (changes[m.date] ??= copy(at(m.date)));
      const item = day.meals.find((x) => x.id === m.id);
      if (!item) continue;
      const res = obj[m.id];
      if (item.kcal == null)
        Object.assign(item, { kcal: res.kcal, low: res.low, high: res.high, reason: res.reason || "按餐食记录估算" });
      item.protein ??= res.protein;
      n++;
    }
  if (n) {
    await commit(changes);
    render();
  }
  if (!silent)
    tell(n ? "已更新 " + n + " 餐，估算值可以手动修正" : fromFile
      ? "没有匹配的待补餐次。请在原记录设备导入，已填内容会保留。"
      : "分析结果尚未就绪，请先让 Codex 在 Mac 上分析。");
}
function reminderEditor() {
  popup(
    "每日提醒",
    `<p>${native ? "允许通知后，按当前时区每天提醒。" : "网页可导出每日重复的日历提醒，从明天开始。导入一次即可，提醒由系统日历管理。"}</p>
 <div class="fields">${reminders.map((name, i) => `<label>${name}<input name="r${i}" value="${esc(state.settings.reminders[i])}" type="time" required></label>`).join("")}</div>
 <p class="hint">这些时间是建议值。可以根据实验和组会调整。</p>`,
    native ? "开启并保存" : "保存并下载 .ics",
    native ? btn("disable", "关闭提醒", "", "danger") : "",
  );
  bind(async (fd) => {
    const times = reminders.map((_, i) => fd.get("r" + i));
    if (native) await invoke("alerts", { times });
    await commit({ settings: { ...state.settings, reminders: times, enabled: !!native } });
    if (!native) await saveFile("燕行-记录提醒.ics", calendarFile(), "text/calendar");
    return native ? "已安排 4 个本地提醒" : "请把 .ics 文件导入日历并允许日历通知";
  });
}
function importPreview(b) {
  draftImport = b;
  const keys = Object.keys(b.days),
    clash = keys.filter((k) => state.days[k]);
  popup(
    "导入预览",
    `<p>备份共 ${keys.length} 天，${clash.length} 天与本机日期重合。默认只添加缺少的日期。</p>
 ${clash.length ? `<label class="tick"><input name="replace" type="checkbox">用备份替换重合日期的整日记录（含照片）</label>` : ""}
 ${b.settings ? `<label class="tick"><input name="settings" type="checkbox">使用备份中的阶段目标</label>` : ""}
 <p class="hint">提醒和 Mac 连接保持本机配置。替换前建议先备份。</p>`,
    "确认导入",
  );
  bind(async (fd) => {
    const changes = {};
    for (const k of keys) if (fd.has("replace") || !state.days[k]) changes[k] = b.days[k];
    const n = Object.keys(changes).length;
    if (fd.has("settings")) {
      changes.settings = { ...state.settings };
      for (const k in defaults)
        if (finite(defaults[k]) && finite(b.settings[k]) && b.settings[k] > 0) changes.settings[k] = b.settings[k];
    }
    await commit(changes);
    draftImport = null;
    void syncMealExchange();
    return "已导入 " + n + " 天";
  });
}
function setDay(d) {
  if (dayValid(d)) {
    date = d;
    chosenSession = "";
    focusType = null;
    render();
  }
}
async function action(act, arg) {
  switch (act) {
    case "review":
      page = "trend";
      cardioOpen = arg !== "usual";
      chosenSession = "";
      if (cardioOpen && arg === "session") chosenSession = availableSessions().find(o=>o.k===date)?.id || "";
      render();
      if(arg==="session") $(".sessionCard")?.scrollIntoView({block:"start"});
      else window.scrollTo(0,0);
      break;
    case "vital":
      if (!Object.hasOwn(cardioFields,arg)) return;
      trendKey = arg;
      cardioOpen = false;
      range = 30;
      render();
      window.scrollTo(0,0);
      break;
    case "page":
      page = arg;
      if (page === "home" || page === "food") void syncMealExchange();
      focusType = null;
      render();
      window.scrollTo(0, 0);
      break;
    case "prev":
      setDay(shift(date, -1));
      break;
    case "next":
      setDay(shift(date, 1));
      break;
    case "today":
      setDay(now());
      break;
    case "jump":
      setDay(arg);
      break;
    case "openDay":
      page = "home";
      setDay(arg);
      window.scrollTo(0, 0);
      break;
    case "range":
      range = +arg;
      render();
      break;
    case "split":
      focusType = +arg;
      render();
      break;
    case "rest":
      await markRest();
      break;
    case "close":
      s.close();
      break;
    case "goals":
      goalsEditor();
      break;
    case "check":
      await changeDay(date, (d) => {
        d.care ??= {};
        d.care[arg] = !d.care[arg];
      });
      render();
      break;
    case "body":
      bodyEditor();
      break;
    case "run":
      runEditor(+arg);
      break;
    case "lift":
      liftEditor(+arg);
      break;
    case "eraseLift":
      if (confirm("删除当日的力量动作记录？")) {
        await changeDay(date, (d) => {
          delete d.lift;
          delete d.pullKg;
        });
        focusType = null;
        s.close();
        render();
      }
      break;
    case "meal":
      mealEditor(arg);
      break;
    case "coffee":
      await changeDay(date, (row) => {
        if (arg === "auto") delete row.coffee;
        else row.coffee = arg;
      });
      void syncMealExchange();
      render();
      tell(arg === "skip" ? "当天不计拿铁" : arg === "included" ? "已计入餐食，不另加拿铁" : "已恢复自动计算");
      break;
    case "removePic":
      photo = "";
      preview();
      break;
    case "deleteMeal":
      if (confirm("删除这条本机餐食记录？已送达 Mac 的文件会保留。")) {
        await changeDay(date, (d) => {
          d.meals = d.meals.filter((m) => m.id !== arg);
        });
        s.close();
        void syncMealExchange();
        render();
      }
      break;
    case "syncMeals":
      void syncMealExchange(true);
      break;
    case "send":
      await sendMeals();
      break;
    case "mealFolder":
      if (mealFolder) {
        popup("餐食自动同步", `<p>手机记录会保存到 iCloud Drive 的「燕行餐食」文件夹。Codex 分析后写回「燕行结果.json」，重新打开燕行会自动取回。</p><p class="hint">当前状态 · ${esc(mealSyncMessage(mealSyncState) || "已选择文件夹")}</p>`, "", btn("chooseMealFolder", "重新选择文件夹", "FolderOpen", "primary") + btn("forgetMealFolder", "仅保留本机", "Trash2", "danger"));
      } else if (native) {
        await configureMealFolder();
      } else {
        popup("餐食自动同步", "<p>请在 iPhone 原生版中使用 iCloud 餐食同步。浏览器仍可用隔空投送。</p>");
      }
      break;
    case "chooseMealFolder":
      s.close();
      await configureMealFolder();
      break;
    case "forgetMealFolder":
      if (confirm("停止使用 iCloud 餐食文件夹？手机本机记录不会删除。")) { s.close(); await forgetMealFolder(); }
      break;
    case "offline":
      offlineMenu();
      break;
    case "sendFile":
    case "shareMeals":
      await handoff(act === "shareMeals");
      break;
    case "readFile":
      $("#offline").click();
      break;
    case "resultsFile":
    case "shareResults": {
      if (!mac) return;
      const results = await request("offlineResults");
      if (!Object.keys(results).length) throw new Error("Mac 暂无分析结果");
      const name = "燕行结果-" + now() + ".json";
      const data = JSON.stringify({ type: "results-1", results });
      if (act === "shareResults" && await shareJSON(name, data)) break;
      await saveFile(name, data, "application/json");
      s.close();
      tell("请在访达中右键点击「燕行结果」文件，选择「共享 → 隔空投送」");
      break;
    }
    case "retrieve":
      await retrieve();
      break;
    case "folder":
      await request("folder");
      break;
    case "connect":
      connection();
      break;
    case "startPair":
    case "unpair":
      link = await request("pair", { start: act === "startPair" });
      render();
      connection();
      break;
    case "copyLink":
      $("#pairURL").select();
      if (navigator.clipboard) await navigator.clipboard.writeText($("#pairURL").value);
      else if (!document.execCommand("copy")) return tell("请长按地址复制");
      tell("已复制，仅限自己的设备使用");
      break;
    case "disconnect":
      await invoke("disconnect");
      link = null;
      s.close();
      render();
      break;
    case "remind":
      reminderEditor();
      break;
    case "disable":
      await invoke("alerts", { times: [] });
      await commit({ settings: { ...state.settings, enabled: false } });
      s.close();
      render();
      tell("日常通知已关闭");
      break;
    case "export":
      await exportFile();
      break;
    case "import":
      $("#import").click();
      break;
    case "recentHealth":
      if (healthUpdating) return tell("正在补读，请稍候");
      await updateRecentHealth(true);
      break;
    case "toggleHealth": {
      if (healthUpdating) return tell("读取完成后可更改");
      const on = !autoHealth();
      await commit({settings:{...state.settings, autoHealth:on}});
      if (!on) await invoke("clearActivity");
      healthStatus = "";
      backgroundStatus = "";
      render();
      if (on) await updateRecentHealth(true);
      break;
    }
    case "health":
      if (!native)
        return popup(
          "Apple 健康",
          "<p>浏览器无法直接读取 Apple 健康。请在 iPhone 中安装燕行原生版，授权读取 Apple Watch 已同步的数据。当前可以手填选中日期的记录。</p>",
          "",
          btn("manualHealth", "手动补记", "PencilLine", "primary"),
        );
      popup(
        "读取健康数据",
        `<p>${date} · 从 iPhone 健康读取体重、睡眠、步数、活动能量、静息和步行心率、有氧适能、HRV、心率恢复、呼吸频率与训练曲线。Apple Watch 需要先完成同步。</p><p>此按钮只读所选日。设置页可补读最近两周，已配对的 Mac 可按需读取补读摘要。手填值优先。缺失值可能来自未授权、未同步或没有记录。</p>`,
        "授权并读取",
      );
      bind(async () => {
        const reply = await invoke("health", { date });
        const metrics = metricValues(reply.metrics || reply);
        if (!Object.keys(metrics).length && !reply.sessions?.length) throw new Error("未读到数据，请检查健康授权和手表同步");
        await changeDay(date, (d) => {
          d.health = { ...d.health, ...metrics };
          if (reply.sessions?.length) d.workouts = reply.sessions;
          if (metrics.steps != null) d.activityComplete = date < now();
          if (metrics.distance > 0 || metrics.minutes > 0 || metrics.strength > 0) delete d.rest;
        });
        focusType = null;
        page = "home";
        return "已更新 " + Object.keys(metrics).length + " 项健康数据";
      });
      break;
    case "manualHealth":
      s.close();
      bodyEditor();
      break;
  }
}
document.addEventListener("click", async (e) => {
  if (e.target.id === "date" && typeof e.target.showPicker === "function") {
    try {
      e.target.showPicker();
    } catch {}
  }
  const b = e.target.closest("[data-act]");
  if (!b || b.disabled) return;
  const [a, arg] = b.dataset.act.split(":");
  b.disabled = true;
  try {
    await action(a, arg);
  } catch (e) {
    error(e);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener("change", async (e) => {
  const el = e.target;
  if (el.id === "date") setDay(el.value);
  if (el.id === "sessionPick") {
    chosenSession = el.value;
    render();
  }
  if (el.id === "mode") {
    trendKey = el.value;
    render();
  }
  if (el.id === "offline" && el.files[0]) {
    try {
      await handleFile(el.files[0]);
    } catch (e) {
      error(e);
    } finally {
      el.value = "";
    }
  }
  if (el.id === "import" && el.files[0]) {
    try {
      importPreview(checkedImport(await el.files[0].text()));
    } catch (e) {
      error(e);
    } finally {
      el.value = "";
    }
  }
});
function refreshOnReturn() {
  if (!document.hidden && !s.open) { void syncMealExchange(); void updateRecentHealth(); }
  if (!document.hidden && !s.open && activeDay !== now()) {
    if (date === activeDay) setDay(now());
    activeDay = now();
  }
}
document.addEventListener("visibilitychange", refreshOnReturn);
if (native) {
  setInterval(() => {
    if (!document.hidden && !s.open && activeDay !== now()) refreshOnReturn();
  }, 60000);
  s.addEventListener("close", () => {
    if (activeDay !== now()) refreshOnReturn();
  });
}
window.addEventListener("resize", () => {
  if (page === "trend") drawGraph();
});
load()
  .then(async () => {
    if (native) {
      try { mealFolder = await invoke("mealFolder"); }
      catch { mealSyncState = "retry"; }
      mealReady = true;
      void syncMealExchange();
      void updateRecentHealth();
    }
    render();
  })
  .catch((e) => {
    main.textContent = "本机记录未能载入，请检查存储权限和本地服务后刷新。" + (e.message || e);
    error(e);
  });

function canShareFile(file) {
  return !!(navigator.share && navigator.canShare?.({ files: [file] }));
}
async function shareJSON(name, data) {
  const file = new File([data], name, { type: "application/json" });
  if (!canShareFile(file)) return false;
  try {
    await navigator.share({ files: [file] });
    s.close();
  } catch (e) {
    if (e.name !== "AbortError") return false;
  }
  return true;
}
function offlineMenu() {
  const pending = pendingMeals();
  const canShare = !native && canShareFile(new File(["{}"], "燕行.json", {type: "application/json"}));
  const back = `<p class="hint">如需连同训练、身体数据一起转移，请单独使用「设置 → 导出本机备份」，在另一端点「导入记录」。</p>`;
  popup(
    "隔空投送",
    `<input hidden type="file" accept="application/json,.json" id="offline">
    <p>两台设备打开 Wi-Fi 和蓝牙，靠近后选择自己的设备。无需扫码、粘贴地址或开启局域网连接。</p>
    ${mac ? `<div id="dropMeals" class="dropMeals"><b>接收 iPhone 餐食</b>
    <p>把「燕行餐食」文件拖到这里，或从「下载」中选取。兼容旧版「燕行餐照」。</p>
    ${btn("readFile", "导入餐食", "FolderOpen", "primary wide")}</div>
    <h3>把结果发给 iPhone</h3><p>请 Codex 分析后，再分享结果。文件包含所有已分析餐次的编号、估算值和依据，不含照片。</p>
    ${canShare ? btn("shareResults", "共享结果 · 选择隔空投送", "Share2", "primary wide") : ""}
    ${btn("resultsFile", "下载燕行结果", "Download", "soft wide")}
    <p class="hint">下载后在访达中右键点文件，选择「共享 → 隔空投送」。</p>`
    : `<h3>发给 Mac</h3><p>全部日期共 ${pending.length} 餐待估算。仅含餐次编号、日期、餐别、文字和可选照片，可重复投送。</p>
    ${pending.length && (native || canShare) ? btn("shareMeals", "共享餐食 · 选择隔空投送", "Share2", "primary wide") : ""}
    ${pending.length && !native ? btn("sendFile", "下载燕行餐食", "Download", "soft wide") : ""}
    <p class="hint">Mac 收到后，在网页的「隔空投送」里导入餐食，再请 Codex 分析。</p>
    <h3>取回估算</h3><p>收到「燕行结果」后存入「文件」，再点下方按钮。只补齐对应餐次，手填值会保留。</p>
    ${btn("readFile", "导入分析结果", "Upload", "soft wide")}`}
    ${back}`,
  );
  const zone = $("#dropMeals");
  if (zone) {
    zone.ondragover = (e) => { e.preventDefault(); zone.classList.add("over"); };
    zone.ondragleave = () => zone.classList.remove("over");
    zone.ondrop = async (e) => {
      e.preventDefault();
      zone.classList.remove("over");
      try {
        if (e.dataTransfer.files.length !== 1) throw new Error("每次请拖入一个燕行文件");
        await handleFile(e.dataTransfer.files[0]);
      } catch (err) { error(err); }
    };
  }
}
async function handoff(share) {
  const meals = pendingMeals().map(({ id, slot, date, desc, image }) => ({ id, slot, date, desc, image }));
  if (!meals.length) throw new Error("没有待分析的餐食");
  const name = "燕行餐食-" + now() + ".json", data = JSON.stringify({ type: "meals-1", meals });
  if (share && !native && await shareJSON(name, data)) return;
  await saveFile(name, data, "application/json");
  s.close();
  tell("可重复导出，Mac 按编号去重");
}
async function importMeals(meals) {
  const existing = new Map(allMeals().map((m) => [m.id, m]));
  const batch = new Map();
  if (!meals.length) throw new Error("文件中没有餐食");
  for (const item of meals) {
    const { id, slot, date, desc = "", image = "" } = item || {};
    if (!dayValid(date) || typeof date !== "string" || !slots.includes(slot) ||
        typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id) ||
        typeof desc !== "string" || desc.length > 700 || (!desc.trim() && !image) ||
        typeof image !== "string" || image.length > 4600000 ||
        (image && !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(image)))
      throw new Error("请检查文件中的日期、餐别、文字或照片");
    const old = batch.get(id) || existing.get(id);
    if (old && (old.date !== date || old.slot !== slot || (old.desc || "") !== desc || (old.image || "") !== image))
      throw new Error("同一编号对应不同餐食，已停止导入");
    batch.set(id, { id, slot, date, desc, image });
  }
  if (!confirm("将 " + batch.size + " 餐添加到 Mac 饮食日记和待分析目录？相同编号会去重，其他记录保留。")) return;
  const changes = {};
  for (const entry of batch.values()) {
    await request("meal", entry);
    const {date: d, ...meal} = entry;
    const day = (changes[d] ??= copy(at(d)));
    day.meals ??= [];
    const old = day.meals.find((m) => m.id === meal.id);
    if (old) old.sent = true;
    else day.meals.push({ ...meal, sent: true, kcal: null, protein: null });
  }
  await commit(changes);
  s.close();
  page = "food";
  setDay(Object.keys(changes).sort().at(-1));
  tell("餐食已存到 Mac。请 Codex 分析后点「取回热量与蛋白质」");
}
async function handleFile(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); }
  catch { throw new Error("文件无法读取，请选取燕行导出的 JSON 文件"); }
  if (obj?.type === "meals-1" && mac && Array.isArray(obj.meals)) {
    await importMeals(obj.meals);
  } else if (obj?.type === "results-1" && obj.results && typeof obj.results === "object" && !Array.isArray(obj.results)) {
    const valid = checkedResults(obj);
    await applyResults(
      allMeals().filter((m) => m.kcal == null || m.protein == null),
      valid,
      true,
    );
    s.close();
    void syncMealExchange();
  } else throw new Error(mac ? "请选择燕行餐食或结果文件。" : "请选择燕行结果文件。餐食文件由 Mac 网页接收。");
}
