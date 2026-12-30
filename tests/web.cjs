// Run against isolated_server.py. Requires playwright-core in NODE_PATH.
const { chromium, webkit } = require("playwright-core"),
  path = require("path"),
  fs = require("fs"),
  assert = require("assert").strict;
const folder = process.argv[2],
  base = "http://127.0.0.1:18471/",
  image = path.join(__dirname, "../web/icon.png");
const results = path.join(folder, "test-inbox", "分析结果");
const click = (p, act) =>
  p
    .locator('[data-act="' + act + '"]:visible')
    .first()
    .click();
async function save(p) {
  await p.locator("dialog [type=submit]").click();
  await p.waitForSelector("dialog[open]", { state: "hidden", timeout: 3500 });
}
async function go(engine) {
  const name = engine.name(),
    browser = await (async () => {
      try {
        return await engine.launch(
          engine === chromium
            ? { executablePath: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" }
            : {},
        );
      } catch (error) {
        if (engine === webkit && /Executable doesn't exist|browserType\.launch/.test(String(error))) {
          console.log("webkit unavailable, skipped");
          return null;
        }
        throw error;
      }
    })();
  if (!browser) return;
  const errors = [];
  const setup = async (mobile) => {
    const p = await browser.newPage({
      viewport: mobile ? { width: 402, height: 874 } : { width: 1380, height: 980 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    p.setDefaultTimeout(5000);
    p.on("dialog", (m) => m.accept());
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log("page error", e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log("browser error", m.text().slice(0, 150));
    });
    return p;
  };
  let pc, phone;
  try {
    pc = await setup(false);
    await pc.goto(base);
    await pc.waitForSelector(".hero");
    assert.equal(await pc.evaluate(() => Object.keys(state.days).length), 69);
    assert.ok((await pc.evaluate(() => weightMean("2026-09-03"))) > 0);
    assert.equal(await pc.evaluate(() => weightMean("2026-09-23")), null);
    await pc.evaluate(() => setDay("2026-12-21"));
    assert.deepEqual(await pc.evaluate(() => nutrients(date)), {kcal:220,protein:10,pending:0});
    assert.equal(await pc.evaluate(() => coffeeMode("2026-12-16")), "off");
    assert.equal(await pc.evaluate(() => coffeeMode(shift(now(),1))), "off");
    assert.equal(await pc.locator(".workout b").innerText(), "休息");
    await click(pc, "page:train");
    assert.equal(await pc.locator(".week button.selected strong").innerText(), "休");
    assert.equal(await pc.locator(".splitOptions button").count(), 6);
    assert.match(await pc.locator(".planTip").innerText(), /推/);
    assert.equal(await pc.evaluate(() => state.days[date]), undefined);
    await click(pc, "split:0");
    await click(pc, "rest");
    await pc.waitForSelector(".week button.selected i.filled");
    await click(pc, "split:2");
    await click(pc, "next");
    await click(pc, "prev");
    assert.equal(await pc.evaluate(() => at(date).rest), true);
    await click(pc, "split:5");
    await click(pc, "run:5");
    assert.equal(await pc.inputValue("[name=runType]"), "5");
    await pc.fill("[name=minutes]", "58");
    await save(pc);
    await pc.reload();
    await pc.waitForSelector(".hero");
    await pc.evaluate(() => setDay("2026-12-21"));
    assert.equal(await pc.locator(".workout b").innerText(), "耐力跑");
    await click(pc, "page:train");
    await click(pc, "split:0");
    await click(pc, "rest");
    await pc.waitForFunction(() => at(date).rest);
    assert.equal(await pc.evaluate(() => at(date).minutes), 58);
    await click(pc, "rest");
    await pc.waitForFunction(() => !at(date).rest);
    await click(pc, "run");
    await pc.selectOption("[name=runType]", "4");
    await save(pc);
    assert.equal(await pc.locator(".week button.selected strong").innerText(), "轻松跑");
    await click(pc, "run");
    await pc.fill("[name=minutes]", "");
    await save(pc);
    assert.equal(await pc.evaluate(() => activity(date).logged), false);
    await pc.evaluate(() => setDay(now()));
    await click(pc, "page:home");
    console.log(name, "rest, plans, run types and edits OK");
    await pc.screenshot({ path: path.join(folder, name + "-desktop.png") });
    await click(pc, "body");
    await pc.fill("[name=weight]", "94.2");
    await pc.fill("[name=sleep]", "7.75");
    await save(pc);
    await click(pc, "check:sun");
    await pc.waitForSelector(".check.done");
    await click(pc, "run");
    await pc.fill("[name=distance]", "9.8");
    await pc.fill("[name=minutes]", "64");
    await save(pc);
    await click(pc, "page:train");
    await click(pc, "split:2");
    await click(pc, "lift:2");
    await pc.fill("[name=pullKg]", "35.5");
    await pc.check("[name=c0]");
    await pc.fill("[name=t0]", "35.5 kg × 6 × 4");
    await save(pc);
    await pc.reload();
    await pc.waitForSelector(".hero");
    assert.deepEqual(
      await pc.evaluate(() => [at(date).weight, at(date).care.sun, at(date).distance, at(date).pullKg]),
      [94.2, true, 9.8, 35.5],
    );
    console.log(name, "persistence and history OK");
    await click(pc, "page:trend");
    await click(pc, "range:0");
    await pc.waitForSelector("#chart svg");
    await pc.selectOption("#mode", "pullKg");
    assert.match(await pc.locator(".value").innerText(), /35.5/);
    await click(pc, "page:settings");
    let download = pc.waitForEvent("download");
    await click(pc, "export");
    const file = await (await download).path();
    assert.equal(JSON.parse(fs.readFileSync(file)).version, 1);
    await click(pc, "remind");
    download = pc.waitForEvent("download");
    await save(pc);
    assert.equal(fs.readFileSync(await (await download).path(), "utf8").split("BEGIN:VALARM").length, 5);
    await click(pc, "connect");
    if (await pc.locator('[data-act="startPair"]').count()) await click(pc, "startPair");
    await pc.waitForSelector("#pairURL");
    const url = await pc.inputValue("#pairURL"),
      key = url.split("key=")[1],
      remote = url.split("/#")[0];
    assert.equal((await pc.request.get(remote + "/")).status(), 403);
    assert.equal((await pc.request.post(remote + "/results", { data: { ids: [] } })).status(), 403);
    assert.equal((await pc.request.get(base + "历史记录.json")).status(), 404);
    console.log(name, "pairing controls, backup, reminders OK");
    phone = await setup(true);
    await phone.goto(remote + "/?auth=" + key + "#key=" + key);
    await phone.waitForSelector(".hero");
    assert.equal(await phone.evaluate(() => Object.keys(state.days).length), 0);
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 402);
    await phone.setInputFiles("#import", file);
    await save(phone);
    assert.equal(await phone.evaluate(() => at(date).weight), 94.2);
    await phone.screenshot({ path: path.join(folder, name + "-mobile.png") });
    await click(phone, "meal");
    await phone.setInputFiles('input[accept="image/*"]:not([capture])', image);
    await phone.waitForSelector("#preview img");
    await phone.fill("textarea", "测试 <script>不执行</script>");
    await save(phone);
    assert.equal(await phone.evaluate(() => nutrients(date).pending), 1);
    await click(phone, "send");
    await phone.waitForFunction(() => allMeals()[0].sent);
    const meal = await phone.evaluate(() => allMeals()[0]);
    const files = path.join(folder, "test-inbox", "待分析", meal.date, meal.id);
    assert.ok(fs.readFileSync(path.join(files, "餐照.jpg")).length > 512);
    assert.equal(JSON.parse(fs.readFileSync(path.join(files, "餐次.json"))).desc, meal.desc);
    assert.equal(
      (await phone.request.post(remote + "/meal", { headers: { "X-Yanxing": key }, data: meal })).status(),
      200,
    );
    assert.equal(
      (await phone.request.post(remote + "/history", { headers: { "X-Yanxing": key }, data: {} })).status(),
      404,
    );
    fs.writeFileSync(
      path.join(results, meal.id + ".json"),
      JSON.stringify({ kcal: 750, low: 600, high: 925, protein: 40, reason: "mock estimate" }),
    );
    await click(phone, "retrieve");
    await phone.waitForFunction(() => nutrients(date).kcal === 970);
    assert.equal(await phone.evaluate(() => nutrients(date).protein), 50);
    await click(phone, "coffee:skip");
    await phone.waitForFunction(() => nutrients(date).kcal === 750);
    assert.equal(await phone.evaluate(() => nutrients(date).protein), 40);
    await phone.reload();
    await phone.waitForSelector(".hero");
    assert.equal(await phone.evaluate(() => coffeeMode(date)), "skip");
    await click(phone, "coffee:auto");
    await phone.waitForFunction(() => nutrients(date).kcal === 970);
    assert.equal(await phone.evaluate(() => nutrients(date).pending), 0);
    for (const page of ["food", "train", "trend", "settings", "home"]) {
      await click(phone, "page:" + page);
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 402);
    }
    await click(pc, "unpair");
    await pc.waitForSelector("[data-act=startPair]");
    await click(phone, "meal");
    await phone.fill("textarea", "offline");
    await save(phone);
    await click(phone, "send");
    await phone.waitForFunction(() => document.querySelector("#toast").textContent.includes("可重试"));
    assert.equal(await phone.evaluate(() => allMeals().filter((m) => !m.sent).length), 1);
    await click(phone, "offline");
    download = phone.waitForEvent("download");
    await click(phone, "sendFile");
    const mealFile = await (await download).path();
    const packet = JSON.parse(fs.readFileSync(mealFile));
    assert.equal(packet.meals.length, 1);
    assert.equal(packet.meals[0].desc, "offline");
    assert.ok(!("weight" in packet.meals[0]));
    await click(pc, "close");
    await click(pc, "page:food");
    await click(pc, "offline");
    await pc.setInputFiles("#offline", mealFile);
    await pc.waitForSelector("dialog[open]", { state: "hidden" });
    assert.equal(await pc.evaluate(() => allMeals().length), 1);
    assert.equal(await pc.evaluate(() => allMeals()[0].desc), "offline");
    assert.equal(await pc.evaluate(() => allMeals()[0].image), "");
    assert.equal(await pc.evaluate(() => at(date).weight), 94.2);
    await click(pc, "offline");
    await pc.evaluate((packet) => {
      const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(packet)], "test.json", {type: "application/json"}));
      const e = new Event("drop", {cancelable: true});
      Object.defineProperty(e, "dataTransfer", { value: dt });
      document.getElementById("dropMeals").dispatchEvent(e);
    }, packet);
    await pc.waitForSelector("dialog[open]", { state: "hidden" });
    assert.equal(await pc.evaluate(() => allMeals().length), 1);
    fs.writeFileSync(
      path.join(results, packet.meals[0].id + ".json"),
      JSON.stringify({ kcal: 245, low: 180, high: 320, protein: 12, reason: "mock estimate 2" }),
    );
    await click(pc, "offline");
    download = pc.waitForEvent("download");
    await click(pc, "resultsFile");
    const resultFile = await (await download).path();
    await click(phone, "offline");
    await phone.setInputFiles("#offline", resultFile);
    await phone.waitForFunction(() => nutrients(date).kcal === 1215);
    assert.equal(await phone.evaluate(() => nutrients(date).protein), 62);
    await click(pc, "retrieve");
    await pc.waitForFunction(() => nutrients(date).protein === 22);
    assert.equal(await pc.evaluate(() => nutrients(date).kcal), 465);
    console.log(name, "file handoff without network connection OK");
    assert.deepEqual(errors, []);
    console.log(name, "offline retention, meal upload, result lookup, reload OK");
  } catch (e) {
    for (const p of [pc, phone].filter(Boolean)) console.error((await p.locator("body").innerText()).slice(-500));
    throw e;
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const engine of [chromium, webkit]) await go(engine);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
