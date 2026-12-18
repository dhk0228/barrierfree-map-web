// Survey graph is directed. Place centroids never become vertices by projection.
const BFMField=(()=>{
  const check=(v,msg="현장 자료 형식 오류")=>{if(!v) throw Error(msg)};
  const text=v=>typeof v==="string" && v.trim().length>0 && v.length<=160;
  const value=(v,min=0)=>Number.isFinite(v)&&v>=min;
  const date=s=>typeof s==="string" && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10)===s;
  const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  function status(o,day=today()){
    if(o?.source==="public") return "공개자료";
    if(o?.source!=="field" || o.approved!==true || !text(o.evidence) || !date(o.observed) ||
       !date(o.expires) || o.observed>day || o.expires<o.observed) return "미확인";
    return o.expires<day?"기한 지나 재확인":"현장 확인";
  }
  function validate(data,places,graph){
    check(data.version===1 && [data.vertices,data.edges,data.closures].every(Array.isArray));
    const points=new Map(),edges=new Set();
    function proof(o){
      check(["public","field","unknown"].includes(o.source));
      if(o.source==="field") check(date(o.observed)&&date(o.expires)&&o.observed<=o.expires&&
        text(o.evidence)&&typeof o.approved==="boolean");
    }
    for(const v of data.vertices){
      check(text(v.id)&&!points.has(v.id)&&Number.isFinite(v.lat)&&Number.isFinite(v.lng)&&graph.contains(v.lat,v.lng));
      check(Number.isInteger(v.level)&&["left","right"].includes(v.side)&&text(v.street));
      if(v.place!=null){
        const place=places.find(n=>n.id===v.place && !n.local);
        check(place && (place.category==="transport"?["board","alight"].includes(v.role)&&text(v.direction):v.role==="gate"));
        proof(v);
      }
      // A road endpoint is a surveyed association, never projected from a pin.
      if(v.roadPlace!=null){
        check(v.place==null && places.some(n=>n.id===v.roadPlace&&!n.local));
        check(["start","end","both"].includes(v.use));
        proof(v);
      }
      points.set(v.id,v);
    }
    for(const e of data.edges){
      const a=points.get(e.from),b=points.get(e.to);
      check(a&&b&&a!==b&&text(e.id)&&!edges.has(e.id));
      edges.add(e.id);
      check(["link","sidewalk","crossing","ramp","bridge","stairs","path"].includes(e.kind));
      check(e.kind==="link"?((a.place!=null)!==(b.place!=null)):a.place==null&&b.place==null);
      check(["allowed","denied","unknown"].includes(e.access)&&[true,false,null].includes(e.continuous));
      check([e.width,e.curb,e.crossSlope].every(v=>v===null||value(v)) && (e.slope===null||Number.isFinite(e.slope)));
      check(e.surface===null||text(e.surface));
      if(e.kind==="crossing") check([e.nearCurb,e.farCurb].every(v=>v===null||value(v)));
      check(Array.isArray(e.osmEdges)&&e.osmEdges.every(id=>graph.edges.has(id)));
      check(graph.meters([a.lat,a.lng],[b.lat,b.lng])>0);
      proof(e);
    }
    for(const c of data.closures) check(edges.has(c.edge)&&date(c.start)&&date(c.end)&&c.start<=c.end&&
      text(c.evidence)&& (c.cleared==null || (date(c.cleared)&&c.cleared>=c.start)));
    return data;
  }
  function profileOK(p){
    return p && value(p.minWidth)&&p.minWidth>0&&[p.maxCurb,p.maxUp,p.maxDown,p.maxCross].every(v=>value(v))&&
      Array.isArray(p.surfaces)&&p.surfaces.length>0&&p.surfaces.every(text);
  }
  function plan(graph,data,from,to,p,day=today()){
    const fail=why=>({error:"현재 자료에서 확인된 경로 없음 · "+why});
    if(!date(day)) return fail("기준일 확인 필요");
    let network;
    try{network=validate(data.field,data.nodes,graph)}catch{return fail("현장 자료 형식 또는 연결 참조 오류")}
    const {vertices,edges,closures}=network;
    const lookup=new Map(vertices.map(v=>[v.id,v]));
    const ports=(key,use)=>vertices.filter(v=>v.roadPlace!=null&&String(v.roadPlace)===key&&
      (v.use==="both"||v.use===use));
    const start=ports(from,"start"),end=ports(to,"end");
    if(from===to) return fail("같은 장소");
    if(!edges.some(e=>e.kind!=="link")) return fail("현장 조사 구간 미등록");
    if(!start.length||!end.length) return fail("해당 방향의 인근 도로점 미확인");
    if(start.length!==1||end.length!==1) return fail("인근 도로점을 하나로 특정할 수 없습니다");
    const [a]=start,[b]=end;
    for(const v of [a,b]) if(status(v,day)!=="현장 확인") return fail("도로점 "+status(v,day));
    if(!profileOK(p)) return fail("폭·턱·경사·포장 조건을 모두 입력하세요");
    const obstacles=data.nodes.filter(n=>["stairs","kerb","obstacle"].includes(n.category));
    if(obstacles.some(n=>!n.edgeId||!graph.edges.has(n.edgeId))) return fail("장애물 구간 미확인");
    const denied=new Set(obstacles.map(n=>n.edgeId)),reasons=new Set(),adj=new Map();
    const xy=v=>[v.lat,v.lng];
    function reject(e,u,v){
      if(e.kind==="stairs"||e.access!=="allowed"||e.continuous!==true) return "계단·통행 제한 또는 연속성 미확인";
      if(status(e,day)!=="현장 확인") return "구간 "+status(e,day);
      if(u.level!==v.level&&e.kind!=="ramp") return "층위 연결 없음";
      if(e.kind==="crossing"){
        if(u.side===v.side||u.street!==v.street) return "횡단 양측 연결 미확인";
        if(e.nearCurb===null||e.farCurb===null) return "횡단 양쪽 턱 미확인";
        if(Math.max(e.nearCurb,e.farCurb)>p.maxCurb) return "횡단 턱 조건 초과";
      }else if(u.side!==v.side||u.street!==v.street) return "반대편 또는 다른 도로 연결 불가";
      if([e.width,e.curb,e.slope,e.crossSlope,e.surface].includes(null)) return "폭·턱·경사·포장 미확인";
      if(e.width<p.minWidth||e.curb>p.maxCurb||e.slope>p.maxUp||-e.slope>p.maxDown||
         e.crossSlope>p.maxCross||!p.surfaces.includes(e.surface)) return "개인 통행 조건 불충족";
      const work=closures.find(c=>c.edge===e.id&&c.start<=day&&(!c.cleared||c.cleared>day));
      if(work) return work.end<day?"공사 종료 재확인 필요":"공사 중";
      if(denied.size&&(!e.osmEdges.length||e.osmEdges.some(id=>denied.has(id)))) return "장애물 또는 영향 범위 미확인";
      if(data.polygons.some(z=>graph.touches(xy(u),xy(v),z.paths.map(([x,y])=>[y,x])))) return "위험 구역";
    }
    for(const e of edges){
      const u=lookup.get(e.from),v=lookup.get(e.to);
      if(e.kind==="link"||u.place!=null||v.place!=null) continue;
      const reason=reject(e,u,v);
      if(reason){reasons.add(reason);continue}
      if(!adj.has(u.id)) adj.set(u.id,[]);
      adj.get(u.id).push({...e,length:graph.meters(xy(u),xy(v))});
    }
    // Minimise distance, or first the largest absolute slope, then distance.
    function search(limit,minimax=false){
      const open=new Set([a.id]),cost=new Map([[a.id,0]]),prev=new Map();
      while(open.size){
        let id;
        for(const key of open) if(id===undefined||cost.get(key)<cost.get(id)) id=key;
        open.delete(id);
        if(id===b.id){
          if(minimax) return cost.get(id);
          const path=[];
          while(id!==a.id){const e=prev.get(id);path.unshift(e);id=e.from}
          return {path,meters:Math.round(cost.get(b.id)),peak:Math.max(...path.map(e=>Math.abs(e.slope))),
            points:[xy(a),...path.map(e=>xy(lookup.get(e.to)))]};
        }
        for(const e of adj.get(id)||[]){
          const grade=Math.abs(e.slope);
          if(grade>limit) continue;
          const next=minimax?Math.max(cost.get(id),grade):cost.get(id)+e.length;
          if(next>=(cost.get(e.to)??Infinity)) continue;
          cost.set(e.to,next);prev.set(e.to,e);open.add(e.to);
        }
      }
    }
    const shortest=search(Infinity);
    if(!shortest) return fail([...reasons].slice(0,3).join(" · ")||"해당 방향의 연속된 연결 없음");
    const peak=search(Infinity,true);
    const gentle=peak<shortest.peak?search(peak):null;
    return {shortest,gentle,start:a,end:b};
  }
  // A mapped prohibition also blocks the corresponding OSM segment in reference mode.
  function restrictions(data,day=today()){
    const blocked=new Set(data.closures.filter(c=>c.start<=day&&(!c.cleared||c.cleared>day)).map(c=>c.edge));
    const ids=new Set();
    for(const e of data.edges){
      if(e.kind==="stairs"||e.access==="denied"||e.continuous===false||blocked.has(e.id))
        for(const id of e.osmEdges) ids.add(id);
    }
    return [...ids].map(edgeId=>({category:"obstacle",edgeId,name:"현장 제한 구간"}));
  }
  return {plan,validate,status,profileOK,today,restrictions};
})();
if(typeof module!=="undefined") module.exports=BFMField;
