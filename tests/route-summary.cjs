const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const live=process.env.BFM_LIVE==="1";
const server=!live&&require("node:child_process").spawn("python",["-B","-m","http.server","4678","--bind","127.0.0.1"],{stdio:"ignore"});
(async()=>{
 const browser=await chromium.launch({channel:"msedge"});
 try{
 for(const [width,height] of [[320,640],[390,844],[1366,768]]){
   const page=await browser.newPage({viewport:{width,height}});
   page.setDefaultTimeout(9000);
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   async function show(rows){
     if(rows)await page.evaluate(items=>localStorage.setItem("bfm.local-surveys.v1",JSON.stringify(items)),rows);
     const response=await page.goto(live?"https://dhk0228.github.io/barrierfree-map-web/":"http://127.0.0.1:4678/",{waitUntil:"domcontentloaded"});
     assert.equal(response.status(),200);
     assert.match(await page.title(),/v5\.9/);
     await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
     if(await page.getAttribute("#btn-sheet-toggle","aria-expanded")==="false")await page.click("#btn-sheet-toggle");
     await page.click("#nav-tab-route");
     await page.click("#walk-near");
     await page.waitForSelector("#walk-results");
     await page.waitForTimeout(450);
     return page.innerText("#walk-results");
   }
   const summary=await show();
   console.log(width,summary);
   for(const s of ["460 m","출발 4 m","도착 72 m","거리 제외","245 m","보도·횡단 미확인","등록 장애물·위험 구역 없음"])assert(summary.includes(s),s);
   assert(!summary.includes("+0"));
   const bounds=await page.evaluate(()=>{
     const p=document.querySelector("#tab-route");
     const panel=p.getBoundingClientRect();
     const visible=["walk-distance","walk-gap","walk-offset","walk-road","walk-blocks","walk-reasons"]
       .map(id=>document.getElementById(id)).filter(el=>el?.offsetWidth&&el.textContent&&!el.closest("details:not([open])"));
     return [p.scrollWidth<=p.clientWidth+1,visible.map(el=>[el.id,Math.round(el.getBoundingClientRect().bottom-panel.bottom)])];
   });
   console.log(bounds);
   assert(bounds[0]&&bounds[1].every(([,bottom])=>bottom<=1));
   if(process.env.CAPTURE)await page.screenshot({path:".cache57/"+width+".png"});
   await page.click("#btn-sheet-toggle");
   await page.waitForTimeout(400);
   assert.match(await page.innerText("#route-line-label"),/460 m[\s\S]*보도·횡단 미확인/);
   if(width===1366){
     const m={category:"stairs",lat:34.891,lng:128.644,progress:"미확인",note:""};
     const assigned={...m,id:-1,name:"시험 계단",edgeId:"608986679-3628416392-5768646534"};
     const pending={...m,id:-2,name:"미지정"};
     const off={...assigned,edgeId:"460461532-4561189370-4561189371"};
     const detour=await show([assigned,pending]);
     for(const s of ["668 m","+208 m","시험 계단","1개 미반영","판단 불가"])assert(detour.includes(s),detour);
     assert.match(await show([off]),/우회 불필요/);
     const unassigned=await show([pending]);
     assert.match(unassigned,/판단 불가/);
     assert.doesNotMatch(unassigned,/우회 불필요|우회 없음/);
     assert.match(await show([]),/460 m/);
   }
   assert.deepEqual(errors,[]);
   await page.close();
 }
 }finally{await browser.close()}
})().finally(()=>server&&server.kill());
