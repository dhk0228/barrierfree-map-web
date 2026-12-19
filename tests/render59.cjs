const assert=require("node:assert/strict"),guide=require("../walking.js"),run=require("../walk-engine.js");
const graph=run.network(require("../data/suwol-osm.json")),data=require("../public-data.js").validate(require("../data/catalog.json"),graph);
function check(route){
  const groups=guide.runs(route),queues=groups.map(group=>group.flatMap(line=>line.slice(1).map((p,i)=>[line[i],p])));
  let last,changes=0;
  for(const [i,edge] of route.path.entries()){
    const kind=Number(edge.kind==="road");
    if(kind!==last) changes++;
    last=kind;
    const pair=queues[kind].shift();
    assert.equal(pair[0],route.points[i]);assert.equal(pair[1],route.points[i+1]);
  }
  assert.equal(groups.flat().length,changes);
  assert(queues.every(q=>!q.length));
}
let count=0;
for(const a of data.nodes) for(const b of data.nodes) if(a.id<b.id){
  check(run.plan(graph,data,String(a.id),String(b.id)).route);
  count++;
}
assert.equal(count,190);
const detour=run.plan(graph,{...data,nodes:data.nodes.concat({category:"stairs",name:"test",edgeId:"608986679-3628416392-5768646534"})},"1311","45002");
assert.equal(detour.route.meters,668);
check(detour.base);check(detour.route);
check(run.plan(graph,data,"1311","osm:2476484733").route);
console.log("190 pairs + detour + Junggok: same coordinates, style and continuous runs OK");
