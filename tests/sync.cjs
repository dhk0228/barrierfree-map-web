const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {sync}=require("../scripts/sync-public.cjs");
const dir=fs.mkdtempSync(path.join(__dirname,"sync-test-")), target=path.join(dir,"catalog.json");
const {nodes}=require("../data/catalog.json");
const sample={schemaVersion:46,approvedPublic:true,sample:false,modifiedAt:"2026-12-12T04:00:00Z",nodes,polygons:[]};
const run=d=>sync(JSON.stringify(d),target,"2026-12-13T01:00:00Z");
try {
  assert.equal(run(sample).changed,true);
  const prev=fs.readFileSync(target,"utf8");
  assert.equal(run(sample).changed,false);
  for (const edit of [
    d=>d.nodes.push(d.nodes[0]),d=>d.sample=true,d=>d.nodes[0].name="시연 여울 쉼터",
    d=>d.nodes[0].lat=0,d=>d.nodes[0].note="private",d=>d.approvedPublic=false,
    d=>d.nodes[0].accessNode="123", d=>d.polygons=[{id:42,name:"구역",paths:[]}],
    d=>d.nodes.push({id:42,name:"턱",category:"kerb",lat:34.889,lng:128.641,edgeId:"unknown",checked:"2026-12-12"})
  ]) {
    const d=structuredClone(sample);
    d.modifiedAt="2026-12-12T06:00:00Z";
    edit(d);
    assert.throws(()=>run(d));
    assert.equal(fs.readFileSync(target,"utf8"),prev);
  }
  assert.throws(()=>sync("{",target));
  assert.equal(fs.readFileSync(target,"utf8"),prev);
  assert.equal(run({...sample,nodes:nodes.slice(1),modifiedAt:"2026-12-12T07:00:00Z"}).changed,true);
  assert.throws(()=>run(sample));
  console.log("Offline fixture: changed / unchanged / rejected / retained / stale OK");
  const seed=require("../data/catalog.json");
  const {reconcile}=require("../scripts/sync-public.cjs");
  const live=JSON.stringify(seed), input=JSON.stringify(sample);
  const now="2026-12-13T01:00:00Z";
  fs.writeFileSync(target,live);
  assert.throws(()=>reconcile(JSON.stringify({...sample,nodes:nodes.slice(1)}),live,target,now));
  assert.equal(fs.readFileSync(target,"utf8"),live);
  assert.equal(reconcile(input,live,target,now).changed,true);
  const published=fs.readFileSync(target,"utf8");
  fs.writeFileSync(target,live);
  assert.equal(reconcile(input,published,target,"2026-12-13T02:00:00Z").changed,false);
  assert.equal(fs.readFileSync(target,"utf8"),published);
  const update=JSON.stringify({...sample,nodes:nodes.slice(1),modifiedAt:"2026-12-12T08:00:00Z"});
  assert.equal(reconcile(update,published,target,now).changed,true);
  const latest=fs.readFileSync(target,"utf8");
  for(const invalid of [input,"{}","<html>",update.replace("false","true")]) {
    assert.throws(()=>reconcile(invalid,latest,target,now));
    assert.equal(fs.readFileSync(target,"utf8"),latest);
  }
  console.log("Fresh runner: initial guard, unchanged timestamp, update, rollback prevention OK");
} finally {
  if (fs.existsSync(target)) fs.unlinkSync(target);
  fs.rmdirSync(dir);
}
