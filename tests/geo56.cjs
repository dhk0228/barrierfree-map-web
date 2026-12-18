const assert=require("node:assert/strict");
const run=require("../walk-engine.js"),pub=require("../public-data.js"),field=require("../field.js");
const osm=require("../data/suwol-osm.json"),g=run.network(osm),data=pub.validate(require("../data/catalog.json"),g);
const geo=require("../data/geo56.json"),pins=pub.regional(geo,data,g),all=[...data.nodes,...pins];
const model={...data,nodes:all,field:require("../data/field56.json")};
field.validate(model.field,all,g);
assert.equal(new Set(all.map(n=>n.id)).size,144);
assert.equal(pins.filter(n=>n.area==="고현동").length,104);
assert.throws(()=>pub.regional({...geo,pins:[pins[0],pins[0]]},data,g));
assert.throws(()=>pub.regional({...geo,pins:[{...pins[0],lng:0}]},data,g));
assert(model.field.vertices.length===0);
const stats={};
function count(k){stats[k]=(stats[k]||0)+1}
const t=performance.now();
for(const x of pins){
 const r=run.plan(g,model,String(x.id),"45002");
 count(x.area+" "+(r.error||"OK"));
 if(r.error) console.log(x.ref,x.name,r.error);
 assert(field.plan(g,model,String(x.id),"45002",{}).error);
}
console.log(stats,Math.round(performance.now()-t),"ms");
if(process.argv.includes("--all")){
 const distribution={ok:0,noPoint:0,disconnected:0,same:0};
 for(const x of all) for(const y of all) if(x.id<y.id){
  const r=run.plan(g,model,String(x.id),String(y.id));
  if(r.route)distribution.ok++;
  else if(r.error.includes("주변"))distribution.noPoint++;
  else if(r.error.includes("보행망"))distribution.disconnected++;
  else if(r.error.includes("같습니다")) distribution.same++;
  else throw Error(r.error);
 }
 console.log(distribution,Math.round(performance.now()-t),"ms");
 assert.deepEqual(distribution,{ok:7506,noPoint:2040,disconnected:750,same:0});
}
