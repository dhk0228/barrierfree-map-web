const {chromium}=require("playwright"),assert=require("node:assert/strict");
const server=require("node:child_process").spawn("python",["-B","-m","http.server","4626","--bind","127.0.0.1"],{stdio:"ignore"});
(async()=>{
 const browser=await chromium.launch({channel:"msedge"});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(9000);
 await page.goto("http://127.0.0.1:4626/",{waitUntil:"domcontentloaded"});
 await page.waitForSelector(".bfm-marker");
 const tap=id=>page.tap("#"+id);
 await tap("btn-sheet-toggle");await tap("nav-tab-route");await tap("walk-near");
 await page.waitForTimeout(850);
 await tap("btn-sheet-toggle");await page.waitForTimeout(850);
 const cdp=await page.context().newCDPSession(page);
 const touch=(type,x,y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:x==null?[]:[{x,y,id:1}]});
 const state=()=>page.evaluate(()=>[document.documentElement.classList.contains("bfm-panning"),getComputedStyle(document.getElementById("place-search"),"::after").backdropFilter]);
 const before=await state();
 const zoom=async action=>{
   await page.evaluate(()=>{
     window.zoomTransitions=[];
     const obs=new MutationObserver(()=>zoomTransitions.push(document.documentElement.classList.contains("bfm-panning")));
     obs.observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
     window.stopObserver=()=>obs.disconnect();
   });
   await action();
   await page.waitForFunction(()=>zoomTransitions.includes(true)&&!document.documentElement.classList.contains("bfm-panning"),null,{timeout:4000});
   await page.evaluate(()=>stopObserver());
   await restored();
 };
 const start=async()=>{
   await touch("touchStart",125,380);
   for(let i=1;i<=6;i++) await touch("touchMove",125+12*i,380+4*i);
   const [active,filter]=await state();
   assert(active);assert.equal(filter,"none");
 };
 const restored=async()=>{
   await page.waitForFunction(()=>!document.documentElement.classList.contains("bfm-panning"),null,{timeout:2500});
   assert.deepEqual(await state(),before);
 };
 await start();await touch("touchEnd");await restored();
 await page.mouse.move(127,357);
 await zoom(()=>page.mouse.wheel(0,120));
 await zoom(()=>page.mouse.wheel(0,-120));
 await zoom(()=>page.locator(".leaflet-control-zoom-out").click());
 await zoom(()=>page.locator(".leaflet-control-zoom-in").click());
 await page.locator("#map").focus();
 await page.keyboard.press("ArrowRight");
 await page.waitForTimeout(450);
 await restored();
 await tap("btn-sheet-toggle");await page.waitForTimeout(500);
 await tap("btn-sheet-toggle");await page.waitForTimeout(500);
 await restored();
 assert.equal(await page.locator(".route-pin").count(),2);
 const strokes=await page.locator(".leaflet-overlay-pane path").evaluateAll(ns=>ns.map(n=>[n.getAttribute("stroke"),n.getAttribute("stroke-dasharray"),n.tabIndex]));
 assert.deepEqual(strokes.map(a=>a[0]),["#fff","#155346","#bcf562","#bcf562"]);
 assert(!strokes[2][1]&&strokes[3][1]);
 assert(strokes.every(a=>a[2]<0));
 assert.equal(await page.locator(".leaflet-overlay-pane canvas").count(),0);
 console.log("Wheel, zoom buttons, keyboard, fold, SVG order and tab stops OK");
 await start();await touch("touchCancel");await restored();
 await start();await page.evaluate(()=>window.dispatchEvent(new Event("blur")));await restored();
 await touch("touchEnd");
 await page.emulateMedia({reducedMotion:"reduce",forcedColors:"active"});
 await page.waitForTimeout(300);
 const fallback=await state();
 assert.equal(fallback[1],"none");
 await start();await touch("touchEnd");
 await page.waitForTimeout(900);
 assert.deepEqual(await state(),fallback);
 console.log("Touch pan, release, cancel, blur, reduced motion and forced colors OK");
 }finally{await browser.close()}
})().finally(()=>server.kill());
