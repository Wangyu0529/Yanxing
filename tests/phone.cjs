// Exercise the bundled offline page with a simulated iOS message handler, without a phone.
const { webkit } = require("playwright-core");
const { pathToFileURL } = require("url");
const path = require("path");
const assert = require("assert").strict;

async function main() {
  const browser = await webkit.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => { if (r.url().startsWith("http")) errors.push("Unexpected network request"); });
    p.on("dialog", d => d.accept());
    await p.addInitScript(() => {
      const records = window.saved = {};
      window.webkit = { messageHandlers: { yanxing: { postMessage: async (input) => {
        switch (input.op) {
          case "load": return records;
          case "pairState": return "";
          case "save": Object.assign(records, input.changes); return true;
          case "mealFolder": return !!window.folder;
          case "exchangeMeals":
            if (!window.folder) return {state: "local"};
            if (window.offlineNow) return {state: "retry"};
            window.packet = input.packet;
            return {state: "uploaded", cloud: window.cloudResults};
          case "selectMealFolder": window.folder = true; return true;
          case "forgetMealFolder": window.folder = false; return true;
          case "export": window.lastFile = input; return true;
          case "health": return { distance: 10, minutes: 65, runHR: 150, strength: 25 };
          default: throw Error("No network or other operations permitted");
        }
      } } } };
    });
    await p.goto(pathToFileURL(path.join(__dirname, "../web/index.html")).href);
    await p.waitForSelector(".hero");
    const click = (act) => p.locator('[data-act="' + act + '"]:visible').first().click();
    const submit = async () => {
      await p.locator("dialog [type=submit]").click();
      await p.waitForSelector("dialog[open]", {state: "hidden"});
    };
    const screenshot = (name) => process.argv[2] && p.screenshot({path: path.join(process.argv[2],name+".png")});
    await click("page:train");
    await screenshot("native-train");
    await click("rest");
    await p.waitForFunction(() => at(date).rest);
    await click("page:home");
    await click("health");
    await submit();
    assert.equal(await p.evaluate(() => activity(date).label), "力量 + 跑步");
    await click("meal");
    await p.fill("textarea", "一杯拿铁，少糖");
    await p.fill("[name=kcal]", "175");
    await screenshot("native-editor");
    await submit();
    await click("meal");
    await p.setInputFiles('input[accept="image/*"]:not([capture])', path.join(__dirname, "../web/icon.png"));
    await p.waitForSelector("#preview img");
    await submit();
    await screenshot("native-food");
    await click("offline");
    await screenshot("native-airdrop");
    await click("shareMeals");
    const file = await p.evaluate(() => window.lastFile);
    assert.match(file.name, /^燕行餐食-/);
    const {meals} = JSON.parse(file.data);
    assert.equal(meals.length, 2);
    for (const meal of meals)
      assert.deepEqual(Object.keys(meal).sort(), ["date", "desc", "id", "image", "slot"]);
    assert.equal(meals[0].image, "");
    assert.equal(meals[1].desc, "");
    assert.match(meals[1].image, /^data:image\/jpeg/);
    const results = Object.fromEntries(meals.map(({id}) => [id, {kcal:200,low:150,high:250,protein:10}]));
    for (let n = 0; n < 2; n++) {
      await click("offline");
      await p.setInputFiles("#offline", {
        name: "燕行结果.json", mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ type: "results-1", results })),
      });
      await p.waitForSelector("dialog[open]", {state: "hidden"});
      assert.deepEqual(await p.evaluate(() => nutrients(date)), {kcal:375, protein:20, pending:0});
    }
    // A user only has to choose the folder once. Save a meal while offline.
    await click("chooseMealFolder");
    await p.waitForFunction(() => window.packet?.meals.length === 0);
    await p.evaluate(() => { window.offlineNow = true; });
    await click("meal");
    await p.fill("textarea", "米饭和豆腐");
    await p.fill("[name=protein]", "23");
    await submit();
    await p.waitForFunction(() => mealSyncState === "retry");
    assert.equal(await p.evaluate(() => window.saved[date].meals.length), 3);
    assert.equal(await p.evaluate(() => window.packet.meals.length), 0);
    await p.evaluate(() => { window.offlineNow = false; });
    await click("syncMeals");
    await p.waitForFunction(() => window.packet.meals.length === 1);
    await click("meal");
    await p.setInputFiles('input[accept="image/*"]:not([capture])', path.join(__dirname, "../web/icon.png"));
    await p.waitForSelector("#preview img");
    await submit();
    await p.waitForFunction(() => window.packet.meals.length === 2);
    const packet = await p.evaluate(() => window.packet);
    assert.equal(packet.type, "phone-meals-1");
    assert.deepEqual(Object.keys(packet).sort(), ["active", "coffee", "meals", "type"]);
    assert.deepEqual(packet.active, packet.meals.map(m => m.id));
    assert.equal(packet.meals[0].desc, "米饭和豆腐");
    assert.match(packet.meals[1].image, /^data:image\/jpeg/);
    for (const meal of packet.meals)
      assert.deepEqual(Object.keys(meal).sort(), ["date", "desc", "id", "image", "slot"]);
    await p.evaluate(() => { window.cloudResults = "{"; });
    await click("syncMeals");
    await p.waitForFunction(() => mealSyncState === "invalid");
    assert.equal(await p.evaluate(() => pendingMeals().length), 2);
    for (const id of packet.active)
      results[id] = {kcal:410, low:300, high:600, protein:17, reason:"测试"};
    await p.evaluate((results) => {
      window.cloudResults = JSON.stringify({ type: "results-1", results });
      document.dispatchEvent(new Event("visibilitychange"));
    }, results);
    await p.waitForFunction(() => !exchanging && !window.packet.meals.length);
    assert.deepEqual(await p.evaluate(() => window.packet.active), []);
    assert.deepEqual(await p.evaluate(() => nutrients(date)), {kcal:1195, protein:60, pending:0});
    assert.equal(await p.evaluate(() => window.saved[date].meals[2].protein), 23);
    assert.equal(await p.evaluate(() => window.saved[date].meals[3].reason), "测试");
    assert.match(await p.evaluate(() => window.saved[date].meals[3].image), /^data:image\/jpeg/);
    console.log("iCloud mock: offline retry, meal-only packet, bad results, foreground import and pending cleanup OK");
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 402);
    assert.deepEqual(errors, []);
    console.log("WebKit offline page, simulated Apple Health, text + photo transfer, manual values and repeated results OK");
  } finally {
    await browser.close();
  }
}
main().catch((e) => {console.error(e); process.exitCode = 1;});
