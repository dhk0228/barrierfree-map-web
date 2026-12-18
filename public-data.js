// One public data contract for both the offline importer and the browser.
const BFMPublic = (() => {
  function check(ok,message="공개 자료 형식 오류") { if (!ok) throw Error(message); }
  const object = v => v && typeof v==="object" && !Array.isArray(v);
  function only(o,keys) {
    const allowed=new Set(keys.split(" "));
    check(object(o) && Object.keys(o).every(k=>allowed.has(k)), "허용하지 않은 공개 필드");
  }
  const clean = s => typeof s==="string" && s.trim() && s.length<=120 &&
    !/시연|가상|여울\s*쉼터|햇살\s*문화관|은하\s*화장실|demo|sample|[<>\u0000-\u001f]/i.test(s.normalize("NFKC"));
  const date = d => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0,10)===d;
  function ring(paths,g) {
    check(Array.isArray(paths) && paths.length>=3 && paths.length<=250);
    check(paths.every(p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && g.contains(p[1],p[0])));
    const set=new Set(paths.map(p=>p.join(",")));
    check(set.size===paths.length,"꼭짓점 중복");
    const next=i=>paths[(i+1)%paths.length];
    let area=0;
    for (const [i,a] of paths.entries()) {
      const b=next(i);
      area+=(a[0]-paths[0][0])*(b[1]-paths[0][1])-(a[1]-paths[0][1])*(b[0]-paths[0][0]);
      for (let j=i+2;j<paths.length;j++) {
        if (!i && j===paths.length-1) continue;
        check(!g.touches(a,b,[paths[j],next(j)]),"구역 경계가 교차합니다.");
      }
    }
    check(Math.abs(area)>1e-11,"구역 면적이 너무 작습니다.");
    return true;
  }
  function validate(data,g) {
    only(data,"schemaVersion sample nodes polygons modifiedAt sourceType checkedAt");
    check(data.schemaVersion===46 && data.sample===false);
    check(["catalog","approved-drive"].includes(data.sourceType));
    for (const t of [data.modifiedAt,data.checkedAt]) {
      check(t===null || (typeof t==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(t)
        && date(t.slice(0,10)) && Number.isFinite(Date.parse(t))));
    }
    if (data.sourceType==="approved-drive") check(data.modifiedAt && data.checkedAt && data.modifiedAt<=data.checkedAt);
    else check(data.checkedAt===null);
    check(Array.isArray(data.nodes) && data.nodes.length>0 && data.nodes.length<=1000);
    check(Array.isArray(data.polygons) && data.polygons.length<=100);
    const ids=new Set(),refs=new Set();
    for (const n of [...data.nodes,...data.polygons]) {
      check(Number.isSafeInteger(n.id) && n.id>0 && !ids.has(n.id),"ID 오류 또는 중복");
      ids.add(n.id);
      check(clean(n.name));
    }
    for (const n of data.nodes) {
      check(Number.isFinite(n.lat) && Number.isFinite(n.lng) && g.contains(n.lat,n.lng));
      if (["stairs","obstacle","kerb"].includes(n.category)) {
        only(n,"id name category lat lng edgeId checked");
        check(date(n.checked) && g.nearby(n).some(e=>e.id===n.edgeId),"장애물 구간 참조 오류");
        continue;
      }
      only(n,"id name lat lng ref category address point source referenceDate checked verificationStatus attributes stop registry nearby accessNode accessEvidence");
      check(clean(n.address) && clean(n.point) && date(n.checked) && date(n.referenceDate));
      check(n.verificationStatus==="not_reviewed" && object(n.attributes) && !Object.keys(n.attributes).length);
      check(clean(n.ref) && !refs.has(n.ref));
      refs.add(n.ref);
      if (n.category==="school") {
        check(/^B\d+$/.test(n.ref) && n.source==="https://www.data.go.kr/data/15021148/standard.do");
        check(!("stop" in n || "registry" in n || "nearby" in n));
      } else {
        check(n.category==="transport" && /^GJB\d+$/.test(n.ref) && typeof n.stop==="string" && /^\d{4}$/.test(n.stop));
        check(n.source==="https://www.data.go.kr/data/15067528/fileData.do" &&
          n.registry==="https://bis.geoje.go.kr/main/busServiceInfo.do?action=busStopSearchBusStop" && clean(n.nearby));
      }
      if ("accessNode" in n || "accessEvidence" in n) {
        check(g.adj.has(n.accessNode) && clean(n.accessEvidence),"출입 연결 근거 오류");
        check(g.meters([n.lat,n.lng],g.points[n.accessNode])<=(n.stop?15:200));
      }
    }
    for (const zone of data.polygons) {
      only(zone,"id name paths");
      ring(zone.paths,g);
    }
    return data;
  }
  // Local OSM supplement is independent of the approved Drive schema.
  function regional(geo,data,g) {
    only(geo,"version bounds pins areas checked date");
    check(geo.version===1 && date(geo.checked)&&date(geo.date)&&Array.isArray(geo.pins)&&geo.pins.length<=1000);
    check(Array.isArray(geo.bounds)&&geo.bounds.length===2&&geo.bounds.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&g.contains(...p)));
    const ids=new Set([...data.nodes,...data.polygons].map(n=>n.id)),refs=new Set();
    return geo.pins.map(n=>{
      only(n,"id name category area ref lat lng");
      check(Number.isSafeInteger(n.id)&&n.id>=1e12&&!ids.has(n.id)&&clean(n.name));
      check(/^(node|way)\/[1-9]\d*$/.test(n.ref)&&!refs.has(n.ref));
      check(["고현동","수양동"].includes(n.area)&&Number.isFinite(n.lat)&&Number.isFinite(n.lng)&&g.contains(n.lat,n.lng));
      check(["school","medical","public","park","toilet","transport"].includes(n.category));
      ids.add(n.id);refs.add(n.ref);
      return {...n,address:"거제시 "+n.area,osm:true,verificationStatus:"not_reviewed",
        point:n.ref.startsWith("way/")?"OSM 구역 대표점 · 출입구 미확인":"OSM 위치 · 출입 연결 미확인",
        source:"https://www.openstreetmap.org/"+n.ref,referenceDate:geo.date,checked:geo.checked};
    });
  }
  return {validate,regional,ring};
})();
if (typeof module!=="undefined") module.exports=BFMPublic;
