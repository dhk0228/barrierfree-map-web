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

async function readApproved() {
  const id=process.env.BFM_APPROVED_PUBLIC_46_ID;
  if (!id || !/^[\w-]{20,128}$/.test(id)) throw Error("4.6 공개 원본 미연결");
  const res=await fetch("https://drive.usercontent.google.com/download?export=download&id="+id,
    {redirect:"error",signal:AbortSignal.timeout(20000),credentials:"omit"});
  if (!res.ok) throw Error("Drive 공개 파일 조회 실패");
  let bytes=0;
  const parts=[];
  for await (const chunk of res.body) {
    if ((bytes+=chunk.length)>524288) throw Error("파일 용량 초과");
    parts.push(chunk);
  }
  return new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts));
}
if (require.main===module) {
  readApproved().then(raw=>console.log(sync(raw,path.resolve(__dirname,"../data/catalog.json"))))
    .catch(()=>{ console.error("Drive 자료 미연결 또는 검증 실패. 이전 자료 유지."); process.exitCode=1; });
}
module.exports={sync};
