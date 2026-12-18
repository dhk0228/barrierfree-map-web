const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const server=spawn("python",["-B","-m","http.server","4619","--bind","127.0.0.1"],{stdio:"ignore"});
(async()=>{
 const browser=await chromium.launch({channel:"chrome"});
 try {
 for(const [width,height,scale] of [[320,640,1],[390,844,1],[1366,768,1],[683,384,2]]) {
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:scale});
   const errors=[];
   page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
   page.setDefaultTimeout(4000);
   const el=id=>page.locator("#"+id), click=id=>el(id).click(), key=k=>page.keyboard.press(k);
   const focus=async id=>assert.equal(await page.evaluate(()=>document.activeElement.id),id);
   await page.goto("http://127.0.0.1:4619/#tab-route",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
   await click("walk-near");
   await el("walk-results").waitFor();
   const result=await el("walk-results").innerText();
   for(const t of ["460 m","245 m","4 m","72 m","확인된 경로 없음","등록 장애물·위험 구역 없음"]) assert(result.includes(t),result);
   const panel=await el("tab-route").boundingBox();
   for(const id of ["walk-heading","walk-pair-label","walk-distance","walk-road"]) {
     const box=await el(id).boundingBox();
     assert(box.y>=panel.y && box.y+box.height<=panel.y+panel.height,JSON.stringify({width,id,panel,box}));
   }
   assert(await el("walk-results").evaluate(n=>n.scrollWidth<=n.clientWidth));
   if(process.env.BFM_CAPTURE) await page.waitForTimeout(1300);
   if(process.env.BFM_CAPTURE) await page.screenshot({path:"tests/check"+width+".png"});
   await click("btn-sheet-toggle");
   await el("route-line-label").waitFor();
   assert.match(await el("route-line-label").innerText(),/1311.*수월중.*\s460 m.*미확인/);
   if(process.env.BFM_CAPTURE) {
     await page.waitForTimeout(1200);
     await page.screenshot({path:"tests/fold"+width+".png"});
   }
   const badge=await el("route-line-label").boundingBox();
   assert(badge.x>=0 && badge.x+badge.width<=width && badge.y+badge.height<=height);
   await click("btn-sheet-toggle");
   await click("walk-edit");
   for(const side of ["start","end"]) {
     await click("pick-"+side);await focus("map");
     await key("Escape");await focus("pick-"+side);
     await click("pick-"+side);await key("ArrowRight");await key("Enter");
     await focus("walk-"+side);
     assert.match(await el("walk-"+side).inputValue(),/^pin:/);
   }
   await click("nav-tab-zone");await click("zone-begin");
   await el("zone-title").fill("시험");await key("Enter");
   assert.match(await el("zone-help").innerText(),/0 \/ 250/);
   await click("zone-map");
   await el("map-cursor").waitFor();
   assert(await el("map-cursor").evaluate(n=>{
     const r=n.getBoundingClientRect();
     return document.elementFromPoint(r.x+9,r.y+9).closest("#map")!==null;
   }),"cursor covered "+width);
   for(const k of ["Enter","ArrowRight","Enter","ArrowDown","Enter"]) await key(k);
   assert.match(await el("zone-help").innerText(),/3 \/ 250/);
   await key("Tab");await focus("zone-map");await key("Escape");await focus("zone-begin");
   if(width===1366) {
     await page.evaluate(()=>localStorage.setItem("bfm.local-zones.v1",JSON.stringify([
       {id:-1,name:"경로 밖",paths:[[128.63,34.89],[128.6301,34.89],[128.63,34.8901]]}
     ])));
     await page.reload({waitUntil:"domcontentloaded"});
     await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
     await click("walk-near");
     assert.match(await el("walk-reasons").innerText(),/우회 불필요/);
   }
   assert.deepEqual(errors,[]);
   await page.close();
   console.log(width,height,scale,"OK");
 }
 } finally {await browser.close();}
})().finally(()=>server.kill());
