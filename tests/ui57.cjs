const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const server=spawn("python",["-B","-m","http.server","4619","--bind","127.0.0.1"],{stdio:"ignore"});
(async()=>{
 const browser=await chromium.launch({channel:process.env.BFM_BROWSER||"chrome"});
 try {
 for(const [width,height,scale] of [[320,640,1],[390,844,1],[1366,768,1],[683,384,2]]) {
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:scale});
   const errors=[];
   page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
   page.setDefaultTimeout(8000);
   const el=id=>page.locator("#"+id), click=id=>el(id).click(), key=k=>page.keyboard.press(k);
   const focus=async id=>assert.equal(await page.evaluate(()=>document.activeElement.id),id);
   await page.goto("http://127.0.0.1:4619/",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
   assert.match(await page.title(),/v5\.9/);
   const search=async q=>{
     await el("global-search").fill(q);
     await el("global-search").press("Enter");
     return page.locator("#coord-list [data-focus]").evaluateAll(ns=>ns.map(n=>n.dataset.focus));
   };
   assert.equal(await page.locator("[data-place-id]").count(),144);
   assert.equal((await search("고현동")).length,104);
   assert.equal((await search("수양동")).length,40);
   assert((await search("거제시청")).includes("1004837746329"));
   assert.deepEqual(await search("수월 중학교"),["45002"]);
   assert.deepEqual(await search("수월중학교"),["45002"]);
   assert.equal((await search("1311"))[0],"1311");
   assert.deepEqual((await search("두산 위브")).sort(),["1311","1331"]);
   assert.match(await el("coord-list").innerText(),/방향 미확인/);
   await search("수월중");
   await click("nav-tab-route");
   await page.click("#walk-mode summary");
   await el("route-mode").selectOption("strict");
   await click("walk-near");
   assert.match(await el("walk-status").innerText(),/현재 자료에서 확인된 경로 없음/);
   assert(await el("walk-results").isHidden());
   assert.equal(await page.locator(".route-pin").count(),0);
   assert.equal(await el("route-mode").inputValue(),"strict");
   await el("route-mode").selectOption("reference");
   assert(await el("walk-results").isHidden());
   await click("walk-compare");
   const pins=()=>page.locator("[data-place-id]").evaluateAll(ns=>ns.map(n=>n.dataset.placeId).sort());
   assert.deepEqual(await pins(),["1311","45002"]);
   assert.equal(await page.locator(".route-pin").count(),2);
   assert.match(await page.locator('[data-place-id="1311"]').getAttribute("aria-label"),/출발 장소.*1311/);
   assert.equal(await el("walk-details").evaluate(n=>n.open),false);
   assert.equal(await el("walk-diff").textContent(),"");
   await el("walk-results").waitFor();
   const result=await el("walk-results").textContent();
   for(const t of ["460 m","245 m","4 m","72 m","보도·횡단 정보가 없는 구간 460 m","등록 장애물·위험 구역 없음"]) assert(result.includes(t),result);
   assert.doesNotMatch(result,/출입|확인된 경로 없음/);
   assert.equal(await page.locator("#walk-sources li").count(),0);
   assert.equal(await el("walk-kind").innerText(),"도로 참고 경로");
   const panel=await el("tab-route").boundingBox();
   const header=await el("search-panel").boundingBox();
   const searchBox=await el("global-search").boundingBox();
   assert(searchBox.width>=80,"search width "+searchBox.width);
   assert(await el("search-panel").evaluate(n=>n.scrollWidth<=n.clientWidth+1),"header overflow");
   const sheet=await el("sidebar").boundingBox();
   assert(Math.abs(header.x-sheet.x)<1 && Math.abs(header.width-sheet.width)<1);
   for(const id of ["walk-heading","walk-pair-label","walk-distance","walk-road"]) {
     const box=await el(id).boundingBox();
     assert(box.y>=panel.y && box.y+box.height<=panel.y+panel.height,JSON.stringify({width,id,panel,box}));
   }
   assert(await el("walk-results").evaluate(n=>n.scrollWidth<=n.clientWidth));
   if(process.env.BFM_CAPTURE) await page.waitForTimeout(1300);
   if(process.env.BFM_CAPTURE) await page.screenshot({path:"tests/check"+width+".png"});
   await el("walk-details").locator(":scope > summary").click();
   await clickSources();
   async function clickSources(){
     await page.click("#walk-sources summary");
     await page.locator("#walk-sources li").first().waitFor({timeout:1500});
     assert.match(await el("walk-sources").innerText(),/OSM way/);
     await page.click("#walk-sources summary");
   }
   assert.match(await el("walk-lengths").innerText(),/보도 0.0 m · 횡단 0.0 m · 기타 보행로 214.5 m · 일반도로 245.3 m.*OSM.*실측 아님/);
   assert.match(await el("walk-offset").innerText(),/직선 4 m/);
   await el("walk-details").locator(":scope > summary").click();
   await click("btn-sheet-toggle");
   await el("route-line-label").waitFor();
   assert.match(await el("route-line-label").innerText(),/1311.*수월중.*\s460 m.*도로 참고/);
   if(process.env.BFM_CAPTURE) {
     await page.waitForTimeout(1200);
     await page.screenshot({path:"tests/fold"+width+".png"});
   }
   const badge=await el("route-line-label").boundingBox();
   assert(badge.x>=0 && badge.x+badge.width<=width && badge.y+badge.height<=height);
   await click("btn-sheet-toggle");
   await el("filter-category").selectOption("transport");
   assert.deepEqual(await pins(),["1311","45002"]);
   await click("nav-tab-list");
   assert.deepEqual(await pins(),[]);
   await click("nav-tab-route");
   assert.deepEqual(await pins(),["1311","45002"]);
   await page.locator('[data-place-id="1311"]').focus();
   await key("Enter");await focus("selection-title");
   await click("selection-close");
   await focus("result-heading");
   await click("nav-tab-route");
   await click("walk-reverse");
   assert.match(await el("walk-heading").innerText(),/1311/);
   assert.equal(await el("walk-distance").innerText(),"460 m");
   await click("walk-edit");
   assert.deepEqual(await pins(),[]);
   await el("walk-start").selectOption("1331");
   await el("walk-end").selectOption("45002");
   await click("walk-compare");
   assert.equal(await el("walk-distance").innerText(),"470 m");
   assert.deepEqual(await pins(),["1331","45002"]);
   await click("walk-edit");
   await click("walk-reset");
   assert.deepEqual(await pins(),[]);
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
     await click("nav-tab-route");await click("walk-near");
     assert.match(await el("walk-blocks").textContent(),/우회 불필요/);
     assert.equal((await pins()).length,144);
     assert.equal(new Set(await pins()).size,144);
     await page.evaluate(()=>localStorage.setItem("bfm.local-zones.v1",JSON.stringify([
       {id:-1,name:"구역 검사",paths:[[128.64455,34.89104],[128.64457,34.89104],[128.64457,34.89106],[128.64455,34.89106]]}
     ])));
     await page.reload({waitUntil:"domcontentloaded"});
     await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
     await click("nav-tab-route");await click("walk-near");
     assert.equal(await el("walk-distance").innerText(),"668 m");
     assert.match(await el("walk-diff").innerText(),/\+208 m/);
     const layers=()=>page.locator(".leaflet-overlay-pane path").evaluateAll(paths=>
       paths.map(p=>[p.getAttribute("stroke"),p.getAttribute("stroke-dasharray")]).filter(([c])=>["#545967","#fff","#155346","#bcf562"].includes(c)));
     const before=await layers();
     assert.deepEqual(before.map(([color])=>color),["#545967","#fff","#155346","#bcf562"]);
     assert(before[0][1]&&before[3][1]);
     await click("nav-tab-list");await click("nav-tab-route");
     assert.deepEqual(await layers(),before);
     assert.equal(await el("walk-distance").innerText(),"668 m");
     assert.match(await el("walk-reasons").innerText(),/구역 검사/);
     await el("walk-details").locator(":scope > summary").click();
     assert.match(await el("walk-lengths").innerText(),/일반도로 667.8 m/);
     const reloadRoute=async()=>{
       await page.reload({waitUntil:"domcontentloaded"});
       await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
       await click("nav-tab-route");await click("walk-near");
     };
     await page.evaluate(()=>{
       localStorage.removeItem("bfm.local-zones.v1");
       const mock={category:"stairs",lat:34.891,lng:128.644,progress:"미확인",note:""};
       localStorage.setItem("bfm.local-surveys.v1",JSON.stringify([
         {...mock,id:-1,name:"시험 계단",edgeId:"608986679-3628416392-5768646534"},
         {...mock,id:-2,name:"시험 미지정"}
       ]));
     });
     await reloadRoute();
     assert.equal(await el("walk-distance").innerText(),"668 m");
     assert.match(await el("walk-reasons").innerText(),/시험 계단/);
     assert.match(await el("walk-pending").innerText(),/1개 미반영/);
     assert.match(await el("walk-blocks").textContent(),/판단 불가/);
     assert.doesNotMatch(await el("walk-blocks").textContent(),/우회 불필요/);
     await page.evaluate(()=>{
       const records=JSON.parse(localStorage.getItem("bfm.local-surveys.v1"));
       records[0].edgeId="460461532-4561189370-4561189371";
       localStorage.setItem("bfm.local-surveys.v1",JSON.stringify(records));
     });
     await reloadRoute();
     assert.equal(await el("walk-distance").innerText(),"460 m");
     assert.match(await el("walk-pending").innerText(),/1개 미반영/);
     assert.match(await el("walk-blocks").textContent(),/판단 불가/);
     assert.doesNotMatch(await el("walk-blocks").textContent(),/우회 불필요/);
     await page.evaluate(()=>localStorage.removeItem("bfm.local-surveys.v1"));
     await reloadRoute();
     assert.equal(await el("walk-distance").innerText(),"460 m");
     await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"});
     await click("walk-reverse");
     assert.equal(await el("walk-distance").innerText(),"460 m");
   }
   if(width===1366){
     // Inject the fixture into this temporary tab only; no real IDs or published records.
     const {data,profile}=require("./fixture56.cjs");
     await page.emulateMedia({forcedColors:"none",reducedMotion:"no-preference"});
     await page.clock.setFixedTime(new Date("2026-12-18T05:00:00Z"));
     await page.route("**/data/field56.json",route=>route.fulfill({json:data.field}));
     await page.route("**/data/catalog.json",route=>{
       const catalog=structuredClone(require("../data/catalog.json"));
       catalog.nodes=[{...catalog.nodes[3],id:1,name:"시험지점 A",ref:"GJB999901",stop:"9991"},
         {...catalog.nodes[0],id:2,name:"시험지점 B",ref:"B999992"}];
       return route.fulfill({json:catalog});
     });
     await page.reload({waitUntil:"domcontentloaded"});
     await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
     await click("nav-tab-route");
     await el("walk-start").selectOption("1");
     await el("walk-end").selectOption("2");
     await page.click("#walk-mode summary");
     await el("route-mode").selectOption("strict");
     await click("walk-compare");
     assert.match(await el("walk-status").innerText(),/조건을 모두 입력/);
     for(const [k,v] of Object.entries(profile)) if(k!=="surfaces") await el(k).fill(String(v));
     await page.check("#profile [value=asphalt]");
     await click("walk-compare");
     assert.match(await el("field-diff").innerText(),/7% → 2%/);
     assert(await el("field-short").isDisabled());
     await click("field-gentle");
     assert.match(await el("walk-road").innerText(),/덜 가파른 경로.*2%/);
     await click("walk-reverse");
     assert.match(await el("walk-status").innerText(),/확인된 경로 없음/);
     assert(await el("walk-results").isHidden());
   }
   await page.emulateMedia({forcedColors:"none",reducedMotion:"no-preference"});
   await page.evaluate(()=>{
     const toggle=document.querySelector("#btn-sheet-toggle");
     toggle.click();toggle.click();
   });
   await page.waitForTimeout(450);
   assert.equal(await el("sidebar").getAttribute("data-size"),"open");
   await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"});
   await click("btn-sheet-toggle");await click("btn-sheet-toggle");
   assert.equal(await el("sidebar").evaluate(e=>e.getAnimations().length),0);
   assert.deepEqual(errors,[]);
   await page.close();
   console.log(width,height,scale,"OK");
 }
 } finally {await browser.close();}
})().finally(()=>server.kill());
