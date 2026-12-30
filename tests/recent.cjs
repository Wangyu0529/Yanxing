const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const {pathToFileURL}=require("url");
const path=require("path");
(async()=>{
  const browser=await chromium.launch(process.env.YANXING_BROWSER ? {executablePath:process.env.YANXING_BROWSER}:{});
  try {
    const p=await browser.newPage({viewport:{width:402,height:874},timezoneId:"Asia/Shanghai"});
    p.setDefaultTimeout(4500);
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(()=>{
      window.calls=0;
      window.webkit={messageHandlers:{yanxing:{postMessage:async({op,changes,packet,interactive})=>{
        if(op==="load"){
          window.key=shift(now(),-1);
          return window.records={settings:{enabled:false},[window.key]:{health:{steps:22,restHR:43},weight:95.2,
            note:"private",lift:{type:1,rows:[]},meals:[]}};
        }
        if(op==="save"){Object.assign(window.records,changes);return true}
        if(op==="pairState")return "";
        if(op==="mealFolder")return true;
        if(op==="exchangeMeals"){window.packet=packet;return {state:"uploaded"}}
        if(op==="clearActivity"){window.cleared=true;return true}
        if(op==="recentHealth"){
          window.calls++;
          return {type:"yanxing-activity-1",today:now(),failed:[],days:{
            [window.key]:{metrics:{steps:9123,weight:94,distance:10,minutes:60,runHR:150},
              sessions:[{start:"09:00",kind:"跑步",km:10,minutes:60,meanHR:150,peakHR:164}]},
            [now()]:{metrics:{steps:82},sessions:[]},
            [shift(now(),-1*20)]:{metrics:{steps:23}}
          }};
        }
        throw Error(op);
      }}}};
    });
    await p.goto(pathToFileURL(path.join(__dirname,"../web/index.html")).href);
    await p.waitForFunction(()=>window.records?.[window.key]?.health?.steps===9123);
    assert.deepEqual(await p.evaluate(()=>[value(key,"weight"),value(key,"restHR"),at(key).note,at(key).activityComplete,at(now()).activityComplete,activity(key).label,!!state.days[shift(now(),-20)]]),[95.2,43,"private",true,false,"推 + 跑步",false]);
    assert.deepEqual(await p.evaluate(()=>Object.keys(window.packet).sort()),["active","coffee","meals","type"]);
    assert(!/private|steps|peakHR|weight|sessions/.test(await p.evaluate(()=>JSON.stringify(window.packet))));
    await p.evaluate(()=>setDay(key));
    assert.match(await p.locator("main").textContent(),/最高 164/);
    await p.click('[data-act="page:settings"]');
    await p.click('[data-act="recentHealth"]');
    await p.waitForFunction(()=>window.calls===2&&!healthUpdating);
    await p.click('[data-act="toggleHealth"]');
    await p.waitForFunction(()=>window.cleared===true);
    assert.equal(await p.evaluate(()=>autoHealth()),false);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),402);
    assert.deepEqual(errors,[]);
    console.log("2-week refresh, privacy, date limits, manual precedence, opt-out and mobile layout OK");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
