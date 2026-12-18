const assert=require("node:assert/strict");
const {plan,network}=require("../walk-engine.js");
const {validate,ring}=require("../public-data.js");
const graph=network(require("../data/suwol-osm.json"));
const data=validate(require("../data/catalog.json"),graph);
const a="osm:4561189375", b="osm:4561189368";
const route=(nodes=[],polygons=[],to=b)=>plan(graph,{nodes,polygons},a,to);
const base=route().base;
assert.equal(base.meters,76);
const p={name:"계단",category:"stairs",edgeId:base.path[4].id};
assert.equal(route([p]).route.meters,101);
assert.equal(route().route.meters,76);
assert.equal(route([{...p,category:"toilet"}]).route.meters,76);
assert.match(route(graph.adj.get(a.slice(4)).map(e=>({...p,edgeId:e.id}))).error,/피하는 경로 없음/);
assert.ok(route([],[],"osm:9419729594").route);
assert.match(route([],[],"osm:2489019867").error,/연결된 보행망/);
assert.ok(route(data.nodes,[],"45001").route);
assert.match(route([{id:-1,lat:36,lng:127}],[],"-1").error,/범위 밖/);
assert.match(route([],[],a).error,/같습니다/);
const [y,x]=base.points[4], paths=[[x,y],[x+.00001,y],[x,y-.00001]];
assert.ok(ring(paths,graph));
assert.ok(route([],[{paths,name:"경계"}]).route.meters>76);
assert.throws(()=>ring([[x,y],[x+.001,y+.001],[x,y+.001],[x+.001,y]],graph));
console.log("OSM", graph.adj.size,graph.edges.size,"76 → 101 → 76 m, barriers, disconnection, boundary OK");
const pairs = [
  ["1311","45002",460],["1331","45002",470],["1311","45001",176],
  ["1311","45003",650],["1311","osm:2476484733",1654],
  ["45002","osm:2476484733",2113],["45003","osm:2482385226",1199]
];
for(const [from,to,distance] of pairs) {
  const trip=plan(graph,data,from,to);
  assert.equal(trip.route.meters,distance);
  assert.equal(plan(graph,data,to,from).route.meters,distance);
}
const original=plan(graph,data,"1311","45002");
assert.equal(original.roadMeters,245);
assert.deepEqual(Object.values(original.lengths).map(n=>n.toFixed(1)),["0.0","0.0","214.5","245.3"]);
assert.deepEqual(original.gaps,[4,72]);
const block={...p,edgeId:original.route.path.find(e=>e.kind==="path").id};
const detour=plan(graph,{...data,nodes:[...data.nodes,block]},"1311","45002");
assert.equal(detour.route.meters,668);
const pending={category:"kerb",name:"미지정"};
for(const assigned of [block,p]) {
  const mixed=plan(graph,{...data,nodes:[...data.nodes,assigned,pending]},"1311","45002");
  assert.equal(mixed.pending,1);
  assert.equal(mixed.route.meters,assigned===block?668:460);
}
assert(!detour.route.path.some(e=>e.id===block.edgeId));
assert.equal(plan(graph,data,"1311","45002").route.meters,460);
const segment=original.route.path[0];
assert.match(plan(graph,{...data,nodes:[...data.nodes,{...block,edgeId:segment.id}]},"1311","45002").error,/피하는 경로 없음/);
assert.equal(plan(graph,data,"1311","1331").route.path.length,1);
let total=0;
for(const x of data.nodes) for(const y of data.nodes) if(x.id<y.id) {
  const trip=plan(graph,data,String(x.id),String(y.id));
  assert(trip.roadMeters>0);
  assert.equal(Math.round(Object.values(trip.lengths).reduce((a,b)=>a+b,0)),trip.route.meters);
  for(const [kind,length] of Object.entries(trip.lengths))
    assert.equal(length,trip.route.path.filter(e=>e.kind===kind).reduce((s,e)=>s+e.length,0));
  total++;
}
assert.equal(total,190);
// Crossing band boundaries and checking nearby segments must match a full scan.
const full={...graph,candidates:()=>[...graph.edges.values()]};
for(const n of data.nodes) {
  const from=String(n.id),to=from==="1311"?"45002":"1311";
  assert.deepEqual(plan(graph,data,from,to),plan(full,data,from,to));
}
const longEdge=network({bbox:[128,34,129,35],points:{a:[34.88,128.64],b:[34.9,128.64]},
  segments:[["way","a","b","sidewalk"]]});
assert.equal(longEdge.nearby({lat:34.891,lng:128.64001}).length,1);
console.log(total,"place pairs; boundary offsets, split edges, 460 → 668 → 460 m OK");

const hazard={name:"구역 검사",paths:[[128.64455,34.89104],[128.64457,34.89104],
  [128.64457,34.89106],[128.64455,34.89106]]};
const bypass=plan(graph,{...data,polygons:[hazard]},"1311","45002");
assert.equal(bypass.route.meters,668);
assert.deepEqual(bypass.avoided,[hazard.name]);
assert.match(plan(graph,{...data,nodes:[...data.nodes,{...block,edgeId:"obsolete"}]},"1311","45002").error,/다시 확인/);
assert.equal(plan(graph,data,"pin:34.8913600,128.6421900","45002").route.meters,460);
assert.equal(plan(graph,data,"pin:34.8913600,128.6421900","45002").route.path[0].id,segment.id);
const tiny=network({bbox:[128,34,129,35],points:{a:[34.89,128.64],b:[34.891,128.64]},
  segments:[["way","a","b","road"]],barriers:[[[34.89,128.6401],[34.891,128.6401]]]});
assert.match(plan(tiny,{nodes:[],polygons:[]},"pin:34.8905,128.6402","osm:b").error,/연결할 도로/);
assert.match(plan(tiny,{nodes:[],polygons:[]},"pin:34.8905,128.639","osm:b").error,/연결할 도로/);
console.log("Junggok, polygon detour, stale ID, map projection, barrier and distance limits OK");
