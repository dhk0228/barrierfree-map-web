// Run with node scripts/test-walk.cjs. No network or changes to the public snapshot.
const assert = require("node:assert/strict");
const {plan, touches} = require("../walk-engine.js");
const graph = require("../data/walk-demo.json");
const data = require("../data/places.json");
const run = (d=data, g=graph, a=6, b=16) => plan(g,d,a,b);
const {base,route,avoided} = run();
assert.equal(base.meters,314);
assert.equal(route.meters,454);
assert.deepEqual(avoided,["위험 구역 · 가상 구역 예시"]);
assert.ok(route.path.every(e=>e.checked && !e.reasons.length));
assert.equal(run(data,graph,16,6).route.meters,454);
assert.equal(run(data,graph,11,16).route.meters,236);
assert.deepEqual(run(data,graph,11,16).avoided,["가상 계단"]);
const unzoned = {...data,polygons:[]};
assert.equal(run(unzoned).route.meters,314);
const ring = [[0,0],[0,2],[2,2],[2,0]];
for (const [a,b] of [[[1,-1],[1,3]],[[1,1],[1.2,1]],[[0,-1],[0,0]],[[0,-1],[0,3]],[[-1,1],[1,-1]]]) {
  assert.equal(touches(a,b,ring),true);
}
assert.equal(touches([3,0],[3,2],ring),false);
const moved = {...data,polygons:[{name:"접점",paths:[
  [128.63829,34.89035],[128.63801,34.89027],[128.63801,34.89043]
]}]};
assert.equal(run(moved).route.meters,454);
assert.equal(run({...data,polygons:[{...moved.polygons[0],paths:moved.polygons[0].paths.map(([x,y])=>[x-0.001,y])}]}).route.meters,314);
const mark = {id:101,name:"시연 표식",lat:34.89032,lng:128.63829,verificationStatus:"not_reviewed"};
const withMark = (d,extra) => ({...d,nodes:[...d.nodes,{...mark,...extra}]});
for (const category of ["toilet","elevator","building","ramp","transport","other"])
  assert.equal(run(withMark(unzoned,{category})).route.meters,314);
for (const category of ["stairs","obstacle"]) {
  const result=run(withMark(unzoned,{category}));
  assert.equal(result.route.meters,454);
  assert.match(result.avoided[0],/미확인/);
  assert.equal(run(withMark(unzoned,{category,lng:128.63845})).route.meters,314);
}
assert.equal(run(withMark(data,{category:"obstacle",lat:34.8901,lng:128.64062})).route.meters,507);
assert.equal(run(withMark(data,{category:"stairs",lat:34.89135,lng:128.6396})).error,"등록 위험 구간을 피하는 경로 없음");
assert.match(run(data,{...graph,edges:[]}).error,/끊어져/);
assert.match(run(data,graph,1,6).error,/데이터 없음/);
assert.match(run(data,graph,6,6).error,/같습니다/);
assert.match(run({...data,nodes:data.nodes.map(n=>n.id===6?{...n,lat:n.lat+.001}:n)}).error,/데이터 없음/);
assert.throws(()=>run(data,{...graph,sample:false}));
assert.throws(()=>run(data,{...graph,edges:[{...graph.edges[0],meters:-2}]}));
console.log("Walking graph, barriers, boundaries, unsupported and disconnected routes passed.");
