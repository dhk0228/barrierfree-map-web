const {chromium}=require("playwright");
const {spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const servers=["../Baseline58","."].map((dir,i)=>spawn("python",["-B","-m","http.server",String(4675+i),"--directory",dir,"--bind","127.0.0.1"],{stdio:"ignore"}));
const modes=process.argv.slice(2);
const passes=modes.length?modes:["58","59","59","58","58","59","59","58","58","59"];
const pct=(xs,q)=>xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*q)-1];
const summary=xs=>[xs.length,+pct(xs,.5).toFixed(1),+pct(xs,.95).toFixed(1),xs.filter(t=>t>33).length];
const rows={};
(async()=>{
 const browser=await chromium.launch({channel:"msedge"});
 try {
 const ctx=await browser.newContext({viewport:{width:1366,height:768},deviceScaleFactor:1});
 console.log(browser.version());
 // Use identical offline tiles, no bulk requests to the public tile service.
 await ctx.route("https://tile.openstreetmap.org/**",r=>r.fulfill({contentType:"image/svg+xml",body:
   '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#eeeade"/><path d="M0 10L256 210M10 0L210 256M0 128H256" stroke="white" stroke-width="10"/></svg>'}));
 for(const mode of passes)for(const distance of [460,1654]){

   const page=await ctx.newPage();
   const port=mode==="58"?4675:4676;
   const begun=Date.now();
   await page.goto("http://127.0.0.1:"+port+"/",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.querySelector("#walk-start").options.length>1);
   const ready=Date.now()-begun;
   await page.click("#nav-tab-route");

   await page.evaluate(distance=>{
     const orig=L.Map.prototype.fitBounds;
     L.Map.prototype.fitBounds=function(...args){window.m=this;return orig.apply(this,args)};
     const line=L.polyline;
     window.created=0;
     L.polyline=(...args)=>{created++;return line(...args)};
     const plan=BFMRun.plan;
     window.calls=0;window.timings=[];
     BFMRun.plan=(...args)=>{calls++;const t=performance.now();const result=plan(...args);timings.push(+(performance.now()-t).toFixed(2));return result};
     document.querySelector("#walk-start").value="1311";
     document.querySelector("#walk-end").value=distance===460?"45002":"osm:2476484733";
     window.calc=async(resume=false)=>{
       const start=performance.now();
       if(resume){
         document.querySelector("#nav-tab-list").click();
         document.querySelector("#nav-tab-route").click();
       }else document.querySelector("#walk-compare").click();
       const sync=performance.now()-start;
       await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
       return [+sync.toFixed(1),+(performance.now()-start).toFixed(1)];
     };
   },distance);
   await page.waitForTimeout(500);
   const cold=await page.evaluate(()=>calc());
   await page.waitForTimeout(420);
   const warm=await page.evaluate(()=>calc(true));
   await page.waitForTimeout(420);
   await page.evaluate(distance=>m.setView(distance===460?[34.8911,128.64455]:[34.8933,128.636],distance===460?18:16,{animate:false}),distance);
   await page.waitForTimeout(580);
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
     const paths=[...document.querySelectorAll(".leaflet-overlay-pane path")];
     window.geometry=[created,calls,paths.map(p=>p.getAttribute("d").split("M").length-1)];
     return [m.getZoom(),document.querySelectorAll(".leaflet-tile-loaded").length,document.querySelectorAll(".leaflet-overlay-pane path").length,document.querySelector("#walk-distance").textContent];
   });
   assert.equal(info[0],distance===460?18:16);assert.equal(info[3],distance+" m");assert(info[1]>0);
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
   assert.equal(plans,0);assert.equal(mutations,0);{assert.equal(moving,"none");assert.equal(flips,2)}

   const geometry=await page.evaluate(()=>window.geometry);
   assert.deepEqual(geometry.slice(0,2),mode==="58"?[8,2]:[4,1]);
   assert.equal(info[2],4);
   assert.equal(info[1],28);
   const row=rows[mode+"-"+distance]??={frames:[],cold:[],warm:[],cold2:[],warm2:[]};
   row.frames.push(...frames);row.cold.push(cold[0]);row.warm.push(warm[0]);row.cold2.push(cold[1]);row.warm2.push(warm[1]);
   console.log(JSON.stringify({mode,geometry,info,ready,restored,flips,cold,warm,engine,drag,plans,mutations,stats:summary(frames)}));
   await page.close();
 }
 for(const [key,r] of Object.entries(rows)) console.log(key,summary(r.frames),[r.cold,r.warm,r.cold2,r.warm2].map(x=>pct(x,.5)));
 } finally {await browser.close()}
})().finally(()=>servers.forEach(s=>s.kill()));
