const {chromium}=require("playwright-core");
const {pathToFileURL}=require("url"),path=require("path"),assert=require("node:assert/strict");
(async()=>{
  const browser = await chromium.launch(process.env.YANXING_BROWSER ? {executablePath:process.env.YANXING_BROWSER}:{});
  try {
    const p=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true,timezoneId:"Asia/Shanghai"});
    const errors=[];
    p.setDefaultTimeout(4000);
    p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(()=>{
      window.webkit={messageHandlers:{yanxing:{postMessage:async({op,changes,packet,interactive})=>{
        if(op==="load"){window.key=shift(now(),-1);return window.records={settings:{enabled:false},[window.key]:{health:{steps:88,restHR:47},weight:95,meals:[]}}}
        if(op==="pairState")return "";
        if(op==="mealFolder")return true;
        if(op==="exchangeMeals"){window.meals=packet;return {state:"uploaded"}}
        if(op==="save"){Object.assign(records,changes);return true}
        if(op==="health")return {metrics:{hrv:45.1},sessions:[{kind:"力量",start:"08:30",minutes:10,binSeconds:30,elapsed:600,curve:[[0,98]]}]};
        if(op==="recentHealth"){
          const series=Array.from({length:118},(_,i)=>[i*30,Math.floor(156+Math.sin(i/6)*6+Math.cos(i/3)*3+0.15*i-50*Math.exp(-i/3))]).filter(([s])=>s<1530||s>1640);
          const run={kind:"跑步",start:"18:00",km:10,minutes:59,meanHR:161,peakHR:183,elapsed:3540,binSeconds:30,curve:series};
          return {type:"yanxing-activity-1",today:now(),failed:[],requestCardio:!interactive,days:{
            [key]:{metrics:{steps:9012,sleepHRMin:42,sleepHRMax:63,restHR:50,...(interactive?{hrv:51.4,hrvCount:5,walkHR:86,sleepResp:14.1,sleepRespCount:45,hrr1:27}: {})},sessions:[{kind:"骑行",start:"11:30",minutes:17},run]},
            [shift(key,-3)]:{metrics:interactive?{vo2Max:43.6,hrv:47.2}:{},sessions:[]}
          }};
        }
        throw Error(op);
      }}}};
    });
    await p.goto(pathToFileURL(path.join(__dirname,"../web/index.html")).href);
    await p.waitForFunction(()=>window.records?.[window.key]?.health?.steps===9012 && !healthUpdating);
    const click=act=>p.locator('[data-act="'+act+'"]:visible').first().click();
    await click("page:trend");await click("review:cardio");
    assert.match(await p.locator(".newScope").innerText(),/待确认/);
    assert.match(await p.locator('[data-act="vital:hrv"]').innerText(),/暂无样本/);
    await click("recentHealth");
    await p.waitForFunction(()=>!healthUpdating&&!requestCardio&&at(key).health.hrv===51.4);
    assert.equal(await p.locator(".vital").count(),8);
    assert.match(await p.locator('[data-act="vital:vo2Max"]').innerText(),/43.6/);
    assert.equal(await p.locator(".trace path[stroke='#bc5536']").getAttribute("d").then(x=>x.split('M').length),3);
    await p.locator('#pulseScrub').evaluate(el=>{el.value=4;el.dispatchEvent(new Event("input",{bubbles:true}))});
    assert.match(await p.locator("#pulseValue").innerText(),/^2:00/);
    if(process.argv[2])await p.screenshot({path:path.join(process.argv[2],"cardio.png"),fullPage:true});
    for(const width of [360,375,402,1024]) {
      await p.setViewportSize({width,height:874});
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
    }
    await p.selectOption("#sessionPick",{index:1});
    assert.match(await p.locator(".sessionCard").innerText(),/没有可用的/);
    await click("vital:hrv");
    assert.equal(await p.locator("#mode").inputValue(),"hrv");
    assert.equal(await p.locator("#chart circle").count(),2);
    await click("page:home");await click("health");await p.click("dialog [type=submit]");
    await p.waitForFunction(()=>at(now()).health?.hrv===45.1);
    assert.equal(await p.evaluate(()=>at(now()).workouts[0].curve.length),1);
    assert(!/health|hrv|vo2Max|sleepHR|walkHR|curve|sessions/.test(await p.evaluate(()=>JSON.stringify(phoneMealPacket()))));
    assert.deepEqual(errors,[]);
    console.log("Cardio scopes, trends, curves with gaps, daily read, iCloud separation, mobile layout OK");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
