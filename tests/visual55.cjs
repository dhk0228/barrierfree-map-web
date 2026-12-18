const {chromium}=require("playwright");
const {spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const servers=["../Pages_5.4","../Pages_5.5"].map((dir,i)=>spawn("python",["-B","-m","http.server",String(4654+i),"--directory",dir,"--bind","127.0.0.1"],{stdio:"ignore"}));
(async()=>{
 const browser=await chromium.launch({channel:"msedge"});
 try {
 for(const [width,height,scale] of [[320,640,1],[390,844,1],[1366,768,1],[683,384,2]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:scale});
   for(const v of [54,55]){
     await page.goto("http://127.0.0.1:46"+v+"/",{waitUntil:"domcontentloaded"});
     await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
     if(await page.getAttribute("#btn-sheet-toggle","aria-expanded")==="false") await page.click("#btn-sheet-toggle");
     await page.click("#nav-tab-route");
     await page.waitForTimeout(700);
     await page.click("#walk-near");
     for(const state of ["open","fold"]){
       if(state==="fold") await page.click("#btn-sheet-toggle");
       await page.waitForTimeout(1200);
       assert.equal(await page.locator(".route-pin").count(),2);
       assert.equal(await page.locator("#map-status:visible").count(),0);
       await page.screenshot({path:"tests/ab"+v+"-"+width+state+".png"});
     }
   }
   await page.close();
   console.log(width,"captured");
 }
 } finally {await browser.close()}
})().finally(()=>servers.forEach(s=>s.kill()));
