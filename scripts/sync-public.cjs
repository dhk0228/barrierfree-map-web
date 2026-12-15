// Offline by default. No OAuth, no writes to Drive and no guessed source URL.
const fs=require("node:fs"), path=require("node:path");
const {isDeepStrictEqual}=require("node:util");
const {validate}=require("../public-data.js");
const g=require("../walk-engine.js").network(require("../data/suwol-osm.json"));

function sync(raw,target,now=new Date().toISOString().slice(0,19)+"Z") {
  if (Buffer.byteLength(raw)>524288) throw Error("공개 파일 용량 초과");
  const input=JSON.parse(raw);
  if (input.approvedPublic!==true || input.checkedAt!==undefined || input.sourceType!==undefined)
    throw Error("공개 승인 정보 오류");
  delete input.approvedPublic;
  const data=validate({...input,sourceType:"approved-drive",checkedAt:now},g);
  if (fs.existsSync(target)) {
    const prev=validate(JSON.parse(fs.readFileSync(target,"utf8")),g);
    if (prev.sourceType==="approved-drive") {
      if (isDeepStrictEqual({...prev,checkedAt:now},data)) return {changed:false,checkedAt:now};
      if (data.modifiedAt<=prev.modifiedAt) throw Error("과거 자료 또는 변경 시각 충돌");
    }
  }
  const tmp=target+"."+process.pid+".tmp";
  fs.writeFileSync(tmp,JSON.stringify(data,null,2)+"\n",{flag:"wx"});
  try { fs.renameSync(tmp,target); } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  return {changed:true,checkedAt:now};
}

// Validate against the last published snapshot, never just the checkout's seed.
function reconcile(raw,live,target,now) {
  const prev=validate(JSON.parse(live),g);
  const candidate=path.join(path.dirname(target),".catalog-"+process.pid+".json");
  fs.writeFileSync(candidate,live,{flag:"wx"});
  try {
    const result=sync(raw,candidate,now);
    if (prev.sourceType==="catalog") {
      const initial=JSON.parse(fs.readFileSync(candidate,"utf8"));
      const seed=validate(JSON.parse(fs.readFileSync(target,"utf8")),g);
      for(const k of ["nodes","polygons"]) {
        if (!isDeepStrictEqual(initial[k],seed[k]) || !isDeepStrictEqual(prev[k],seed[k]))
          throw Error("최초 공개 자료 불일치");
      }
    }
    fs.renameSync(candidate,target);
    return result;
  } finally {
    if(fs.existsSync(candidate)) fs.unlinkSync(candidate);
  }
}
if (require.main===module) {
  try {
    const [source,previous]=process.argv.slice(2);
    const read=f=>new TextDecoder("utf-8",{fatal:true}).decode(fs.readFileSync(f));
    const result=reconcile(read(source),read(previous),path.resolve(__dirname,"../data/catalog.json"));
    if(process.env.GITHUB_OUTPUT)
      fs.appendFileSync(process.env.GITHUB_OUTPUT,"changed="+result.changed+"\n");
    console.log("Drive 확인",result.checkedAt,result.changed?"변경 감지":"변경 없음");
  } catch {
    console.error("공개 자료 확인 실패. 기존 배포 유지.");
    process.exitCode=1;
  }
}
module.exports={sync,reconcile};
