const assert=require("node:assert/strict");
const run=require("../walk-engine.js"),osm=require("../data/suwol-osm.json");
const g=run.network(osm),data=require("../public-data.js").validate(require("../data/catalog.json"),g);
const old=run.network({...osm,evidence:undefined});
const stats={pairs:0,taggedPoints:0,before:0,after:0,classified:0};
for(const a of data.nodes) for(const b of data.nodes) if(a.id<b.id){
  const route=graph=>run.plan(graph,data,String(a.id),String(b.id));
  const r=route(g),prev=route(old);
  assert.deepEqual(r.route.points,prev.route.points);
  const {unknown,annotated,crossings,classified}=r.coverage;
  assert(Math.abs(unknown+annotated+classified-r.route.meters)<=.51);
  stats.pairs++;
  stats.before+=prev.coverage.unknown;
  stats.after+=unknown;
  stats.classified+=classified;
  if(crossings.size) stats.taggedPoints++;
}
assert.equal(stats.pairs,190);
assert.equal(stats.before,stats.after);
const demo=run.plan(g,data,"1311","45002");
console.log(stats,demo.coverage);
assert.equal(Math.round(demo.coverage.unknown),460);
assert.equal(demo.coverage.classified,0);
assert.equal(Object.keys(osm.evidence.node).length,272);
for(const key of ["sidewalk","sidewalk:left","sidewalk:right","sidewalk:both","crossing:signals","crossing:markings"]){
  const tags={[key]:"yes"};
  const graph=run.network({points:{a:[34,128],b:[34,128.001],c:[34,128.002]},bbox:[127,33,129,35],
    segments:[["w","a","b","road"],["s","b","c","sidewalk"]],
    evidence:{way:{w:tags,s:tags},node:{b:{highway:"crossing","crossing:signals":"yes"}}}});
  const r=run.plan(graph,{nodes:[],polygons:[]},"osm:a","osm:c");
  assert.equal(r.coverage.crossings.size,1);
  assert.equal(r.coverage.annotated,r.lengths.road);
  assert.equal(r.coverage.classified,r.lengths.sidewalk);
  assert.equal(r.lengths.crossing,0);
  assert.equal(graph.edges.size,2);
  const cut=run.plan(graph,{nodes:[],polygons:[]},"pin:34,128.0001","pin:34,128.0003");
  assert.equal(cut.coverage.crossings.size,0);
}
