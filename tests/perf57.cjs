const {chromium}=require("playwright");
const {spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const servers=["../Pages_5.6","."].map((dir,i)=>spawn("python",["-B","-m","http.server",String(4655+i),"--directory",dir,"--bind","127.0.0.1"],{stdio:"ignore"}));
const modes=process.argv.slice(2);
const passes=modes.length?modes:["56","57","57","56","56","57","57","56"];
const pct=(xs,q)=>xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*q)-1];
const summary=xs=>[xs.length,+pct(xs,.5).toFixed(1),+pct(xs,.95).toFixed(1),xs.filter(t=>t>33).length];
const rows={};
(async()=>{
 const browser=await chromium.launch({channel:"msedge"});
 try {
 const ctx=await browser.newContext({viewport:{width:1366,height:768},deviceScaleFactor:1});
 console.log(browser.version());
 for(const mode of passes){
   const page=await ctx.newPage();
   const port=mode==="56"?4655:4656;
   const begun=Date.now();
   await page.goto("http://127.0.0.1:"+port+"/",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
   const ready=Date.now()-begun;
   await page.click("#nav-tab-route");

   await page.evaluate(mode=>{
     const orig=L.Map.prototype.fitBounds;
     L.Map.prototype.fitBounds=function(...args){window.m=this;return orig.apply(this,args)};
     const plan=BFMRun.plan;
     window.calls=0;window.timings=[];
     BFMRun.plan=(...args)=>{calls++;const t=performance.now();const result=plan(...args);timings.push(+(performance.now()-t).toFixed(2));return result};
     window.calc=async()=>{
       const start=performance.now();
       document.querySelector("#walk-near").click();
       const sync=performance.now()-start;
       await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
       return [+sync.toFixed(1),+(performance.now()-start).toFixed(1)];
     };
   },mode);
   await page.waitForTimeout(500);
   const cold=await page.evaluate(()=>calc());
   await page.waitForTimeout(750);
   const warm=await page.evaluate(()=>calc());
   await page.waitForTimeout(750);
   const info=await page.evaluate(()=>{
     window.transitionCount=0;
     new MutationObserver(ms=>window.transitionCount+=ms.length).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
     window.glass=()=>getComputedStyle(document.getElementById("sidebar"),"::after").backdropFilter;
     window.initial=glass();
     window.moves=0;
     m.on("drag",()=>moves++);
     window.before=calls;
     window.changes=0;
     new MutationObserver(ms=>changes+=ms.length).observe(document.querySelector(".leaflet-marker-pane"),{childList:true});
     return [m.getZoom(),document.querySelectorAll(".leaflet-tile-loaded").length,document.querySelectorAll(".leaflet-overlay-pane path").length,document.querySelector("#walk-distance").textContent];
   });
   assert.equal(info[0],18);assert.equal(info[3],"460 m");assert(info[1]>0);
   await page.mouse.move(900,300);
   await page.mouse.down();
   await page.evaluate(()=>new Promise(done=>{
     window.frames=[];let last;
     function tick(t){if(last)frames.push(t-last);else done();last=t;window.raf=requestAnimationFrame(tick)}
     window.raf=requestAnimationFrame(tick);
   }));
   for(let i=1;i<=48;i++){
     const t=i*Math.PI/24;
     await page.mouse.move(900+100*Math.sin(t),300+35*(1-Math.cos(t)));
   }
   const moving=await page.evaluate(()=>glass());
   await page.mouse.up();
   const [frames,drag,plans,mutations,engine]=await page.evaluate(()=>{cancelAnimationFrame(raf);return [frames,moves,calls-before,changes,timings]});
   assert(drag>0);
   await page.waitForFunction(()=>!document.documentElement.classList.contains("bfm-panning"),null,{timeout:3000});
   const [restored,flips]=await page.evaluate(()=>[glass()===initial,transitionCount]);
   assert(restored);
   if(mode==="57"||mode==="56"){assert.equal(moving,"none");assert.equal(flips,2)}

   const row=rows[mode]??={frames:[],cold:[],warm:[],cold2:[],warm2:[]};
   row.frames.push(...frames);row.cold.push(cold[0]);row.warm.push(warm[0]);row.cold2.push(cold[1]);row.warm2.push(warm[1]);
   console.log(JSON.stringify({mode,info,ready,restored,flips,cold,warm,engine,drag,plans,mutations,stats:summary(frames)}));
   await page.close();
 }
 for(const [key,r] of Object.entries(rows)) console.log(key,summary(r.frames),[r.cold,r.warm,r.cold2,r.warm2].map(x=>pct(x,.5)));
 } finally {await browser.close()}
})().finally(()=>servers.forEach(s=>s.kill()));
