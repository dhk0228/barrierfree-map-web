// Synthetic directed graph only. No associations with actual venues.
const assert=require("node:assert/strict");
const field=require("../field.js"),run=require("../walk-engine.js");
const graph=run.network({bbox:[128,34,129,35],points:{},segments:[]});
const {data,profile,edge,proof}=require("./fixture56.cjs");
function plan(change=()=>{},p={},reverse=false){
 const d=structuredClone(data);change(d.field,d);
 return field.plan(graph,d,reverse?"2":"1",reverse?"1":"2",{...profile,...p},"2026-12-18");
}
const result=plan();
assert(plan(n=>n.vertices.push({...n.vertices[4],id:"legacy",roadPlace:null,place:2,role:"gate",approved:false})).shortest);
assert(plan(n=>Object.assign(n.vertices[4],{roadPlace:null,place:2,role:"gate"})).error);
assert(plan(n=>n.vertices.push({...n.vertices[4],id:"ambiguous"})).error);
assert(result.gentle.meters>result.shortest.meters);
assert.equal(result.shortest.peak,7);assert.equal(result.gentle.peak,2);
assert.equal(plan(()=>{},{maxUp:3}).gentle,null);
assert.equal(plan(()=>{},{maxDown:1}).shortest.peak,7);
assert.match(plan(()=>{},{},true).error,/연결 없음/);
assert.equal(plan(n=>n.edges.push(edge("e","d","path"),edge("d","c","crossing"),edge("c","b","sidewalk",-3),edge("b","g","path")),{ },true).end.use,"end");
for(const change of [
 n=>n.vertices[0].side="right",n=>n.vertices[0].source="public",n=>n.vertices[4].approved=false,
 n=>n.vertices[3].level=1,n=>n.vertices[2].level=1,n=>n.edges[2].farCurb=null,n=>n.edges[2].nearCurb=4,
 n=>n.edges[0].width=null,n=>n.edges[2].slope=null,n=>n.edges[2].crossSlope=5,n=>n.edges[3].surface=null,
 n=>n.edges[2].continuous=false,n=>n.edges[2].kind="stairs",n=>n.edges[0].access="denied",
 n=>n.edges[0].expires="2026-01-02",n=>n.edges[0].observed="2026-12-20",n=>n.edges.shift(),
 n=>n.closures.push({edge:"ab",start:"2026-12-01",end:"2026-12-08",evidence:"test"}),
 (n,d)=>d.nodes.push({category:"kerb"}),(n,d)=>d.polygons.push({paths:[[128.64,34.89],[128.6401,34.89],[128.64,34.8901]]}),
 n=>n.edges[0].evidence="",n=>n.vertices[0].use="",n=>n.vertices[0].use="end",
 n=>n.edges.push({...n.edges[0]}),n=>n.edges[0].to="absent"]){
 const r=plan(change);assert.match(r.error,/현재 자료에서 확인된 경로 없음/,String(change));assert(!r.shortest);
}
for(const p of [{maxUp:0},{maxCurb:0},{maxCross:0},{minWidth:150},{minWidth:null},{surfaces:["concrete"]},{maxUp:NaN}])
 assert(plan(()=>{},p).error);
assert(plan(n=>n.closures.push({edge:"ab",start:"2026-12-01",end:"2026-12-08",cleared:"2026-12-09",evidence:"test"})).shortest);
assert.equal(field.status({source:"public"}),"공개자료");
assert.equal(field.status(proof,"2027-01-02"),"기한 지나 재확인");
assert.equal(field.status(null),"미확인");
assert.equal(field.status(proof,"2026-12-18"),"현장 확인");
assert.match(field.plan(graph,{...data,field:require("../data/field56.json")},"1","2",profile).error,/미등록/);
assert.deepEqual(field.restrictions({edges:[{id:"x",kind:"stairs",osmEdges:["way"]}],closures:[]})[0].edgeId,"way");
console.log("Strict: directed road endpoints, curb pairs, sides, layers, closures, obstacles, expiry, limits, alternatives OK");
