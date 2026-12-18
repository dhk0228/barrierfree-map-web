// [lat, lng] inside the engine. Only matching OSM node IDs provide connectivity.
const BFMRun = (() => {
  const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
    && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  const turn = (a,b,p) => {
    const cross = (b[1]-a[1])*(p[0]-a[0]) - (b[0]-a[0])*(p[1]-a[1]);
    return Math.abs(cross) < 1e-14 ? 0 : Math.sign(cross);
  };
  const on = (a,b,p) => turn(a,b,p) === 0 && p.every((v,i) =>
    v >= Math.min(a[i],b[i])-1e-10 && v <= Math.max(a[i],b[i])+1e-10);
  function inside(p, ring) {
    let odd = false;
    for (const [i,a] of ring.entries()) {
      const b = ring[(i+1)%ring.length];
      if (on(a,b,p)) return true;
      if ((a[0]>p[0]) !== (b[0]>p[0])
        && p[1] < a[1]+(p[0]-a[0])*(b[1]-a[1])/(b[0]-a[0])) odd = !odd;
    }
    return odd;
  }
  function touches(a,b,ring) {
    return inside(a,ring) || inside(b,ring) || ring.some((c,i) => {
      const d = ring[(i+1)%ring.length];
      return on(a,b,c) || on(a,b,d) ||
        (turn(a,b,c)*turn(a,b,d)<0 && turn(c,d,a)*turn(c,d,b)<0);
    });
  }
  // Point-to-segment distance in the local tangent plane. For the Suwol extent only.
  function projection(a,b,p) {
    const east = 111195 * Math.cos(p.lat*Math.PI/180);
    const x = (a[1]-p.lng)*east, y = (a[0]-p.lat)*111195;
    const dx = (b[1]-a[1])*east, dy = (b[0]-a[0])*111195;
    const t = Math.max(0, Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy || 1)));
    return {gap:Math.hypot(x+t*dx, y+t*dy),t};
  }

  const meters = (a,b) => Math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*91200);
  const isBlock = category => ["stairs","kerb","obstacle"].includes(category);
  function network({evidence={},points,segments,bbox,barriers=[],landmarks=[],perimeters={}}) {
    const edges = new Map(), adj = new Map();
    for (const [way,a,b,kind] of segments) {
      const id = [way,...[a,b].sort()].join("-");
      const length = meters(points[a],points[b]);
      if (!length || edges.has(id)) throw Error("보행 구간 중복 또는 좌표 오류");
      const edge = {id,a,b,kind,length,way,tags:evidence.way?.[way]};
      edges.set(id,edge);
      for (const v of [a,b]) {
        if (!adj.has(v)) adj.set(v,[]);
        adj.get(v).push(edge);
      }
    }
    // Each latitude band owns all segments within 40 m of it, in source order.
    // Long edges span every intervening band. Exact projection and barrier checks follow.
    const bands=new Map(), band=lat=>Math.floor(lat*1000);
    const padding=41/111195;
    for(const edge of edges.values()) {
      const a=points[edge.a][0],b=points[edge.b][0];
      for(let i=band(Math.min(a,b)-padding);i<=band(Math.max(a,b)+padding);i++){
        if(!bands.has(i)) bands.set(i,[]);
        bands.get(i).push(edge);
      }
    }
    const candidates=p=>bands.get(band(p.lat))||[];
    const contains = (lat,lng) => lng>=bbox[0] && lat>=bbox[1] && lng<=bbox[2] && lat<=bbox[3];
    const nearby = p => Array.from(candidates(p),e=>({
      ...e, gap:projection(points[e.a],points[e.b],p).gap
    })).filter(e=>e.gap<=12).sort((a,b)=>a.gap-b.gap);
    return {evidence,barriers,landmarks,perimeters,points,edges,adj,contains,candidates,nearby,meters,touches};
  }

  function search(g,start,end,blocked) {
    const open = new Set([start]), previous = new Map(), cost = new Map([[start,0]]);
    while (open.size) {
      let best = Infinity, here;
      for (const id of open) {
        const score = cost.get(id)+meters(g.points[id],g.points[end]);
        if (score < best) { best=score; here=id; }
      }
      if (here===end) {
        const path=[], points=[g.points[end]];
        while (here!==start) {
          const {from,edge}=previous.get(here);
          path.unshift(edge);
          points.unshift(g.points[from]);
          here=from;
        }
        return {path,points,meters:Math.round(cost.get(end))};
      }
      open.delete(here);
      for (const edge of g.adj.get(here)) {
        if (blocked.has(edge.id)) continue;
        const next = edge.a===here ? edge.b : edge.a;
        const value = cost.get(here)+edge.length;
        if (value >= (cost.get(next) ?? Infinity)) continue;
        cost.set(next,value);
        previous.set(next,{from:here,edge});
        open.add(next);
      }
    }
    return null;
  }
  // A projected endpoint splits its parent for this query only. Both pieces keep
  // the parent's blocking ID, including when both locations share one segment.
  function endpoints(graph,data,keys) {
    const cuts=new Map(), gaps=[], ids=[];
    const points=Object.create(graph.points), adj=new Map(graph.adj);
    for (const key of keys) {
      if (key.startsWith("osm:")) {
        ids.push(key.slice(4)); gaps.push(null); continue;
      }
      const [lat,lng]=key.slice(4).split(",").map(Number);
      const p=key.startsWith("pin:")?{lat,lng}:data.nodes.find(n=>String(n.id)===key);
      if (!p) return {error:"장소를 다시 선택하세요."};
      if (!graph.contains(p.lat,p.lng)) return {error:"고현동·수양동 도로 자료 범위 밖입니다."};
      if (p.accessNode) { ids.push(p.accessNode); gaps.push(null); continue; }
      const origin=[p.lat,p.lng];
      const boundary=graph.perimeters[p.ref];
      if (boundary && points[boundary] && meters(origin,points[boundary])<150) {
        ids.push(boundary); gaps.push(Math.round(meters(origin,points[boundary]))); continue;
      }
      let best;
      for (const edge of graph.candidates(p)) {
        const a=points[edge.a], b=points[edge.b];
        const {gap,t}=projection(a,b,p);
        if (gap> (p.category==="transport"?25:40) || gap>=(best?.gap??Infinity)) continue;
        const q=a.map((v,i)=>v+t*(b[i]-v));
        if (graph.barriers.some(line=>touches(origin,q,line))) continue;
        best={edge,gap,t,q};
      }
      if (!best) return {error:(ids.length?"도착":"출발")+" 지점 주변에 연결할 도로가 없습니다. 지도에서 가까운 도로를 선택하세요."};
      const {edge,gap,t,q}=best;
      gaps.push(Math.round(gap));
      let id=t*edge.length<0.1?edge.a:(1-t)*edge.length<0.1?edge.b:null;
      if (!id) {
        id="cut:"+edge.id+":"+t.toFixed(7);
        if (!points[id]) {
          points[id]=q;
          adj.set(id,[]);
          if (!cuts.has(edge)) cuts.set(edge,[]);
          cuts.get(edge).push({id,t});
        }
      }
      ids.push(id);
    }
    for (const [edge,list] of cuts) {
      const chain=[edge.a,...list.sort((a,b)=>a.t-b.t).map(v=>v.id),edge.b];
      for (const v of [edge.a,edge.b]) adj.set(v,adj.get(v).filter(e=>e!==edge));
      for(let i=1;i<chain.length;i++) {
        const a=chain[i-1],b=chain[i],piece={...edge,a,b,length:meters(points[a],points[b])};
        adj.get(a).push(piece); adj.get(b).push(piece);
      }
    }
    return {ids,gaps,points,adj};
  }
  // Points have no length. A side tag does not put a footway on the centreline.
  function coverage(g,path) {
    let unknown=0, classified=0, annotated=0;
    const crossings=new Map();
    for(const e of path){
      if(e.kind==="sidewalk"||e.kind==="crossing") classified+=e.length;
      else if(Object.keys(e.tags||{}).some(k=>k.startsWith("sidewalk")||k.startsWith("crossing"))) annotated+=e.length;
      else unknown+=e.length;
      for(const id of [e.a,e.b]){
        const t=g.evidence.node?.[id];
        if(t&&(t.highway==="crossing"||Object.keys(t).some(k=>k.startsWith("crossing")))) crossings.set(id,t);
      }
    }
    return {unknown,classified,annotated,crossings};
  }
  function plan(g,data,start,end) {
    const query=endpoints(g,data,[start,end]);
    if (query.error) return query;
    const {ids:[a,b],gaps}=query;
    if (!query.adj.has(a)||!query.adj.has(b)) return {error:"보행 지점을 다시 선택하세요."};
    if (a===b) return {error:"출발지와 도착지가 같습니다."};
    const blocked=new Map();
    const block=(id,name)=>blocked.set(id,[...(blocked.get(id)||[]),name]);
    for (const p of data.nodes) {
      if (!isBlock(p.category) || !p.edgeId) continue;
      if (!g.edges.has(p.edgeId)) return {error:"장애물 구간을 다시 확인하세요."};
      block(p.edgeId,p.name);
    }
    for (const zone of data.polygons) {
      const ring=zone.paths.map(([x,y])=>[y,x]);
      if (ring.length<3 || !ring.every(point)) throw Error("잘못된 구역");
      for (const edge of g.edges.values()) {
        if (touches(g.points[edge.a],g.points[edge.b],ring)) block(edge.id,zone.name);
      }
    }
    const base=search(query,a,b,new Map());
    if (!base) return {error:"두 지점 사이에 연결된 보행망이 없습니다."};
    const route=base.path.some(e=>blocked.has(e.id)) ? search(query,a,b,blocked) : base;
    if (!route) return {error:"등록 위험 구간을 피하는 경로 없음"};
    const avoided=[...new Set(base.path.flatMap(e=>blocked.get(e.id)||[]))];
    // Sum actual split-edge lengths before rounding, never include pin offsets.
    const lengths={sidewalk:0,crossing:0,path:0,road:0};
    for(const edge of route.path) lengths[edge.kind]+=edge.length;
    const pending=data.nodes.filter(n=>isBlock(n.category)&&!n.edgeId).length;
    return {coverage:coverage(g,route.path),base,route,avoided,gaps,lengths,roadMeters:Math.round(lengths.road),pending};
  }
  return {coverage,network,plan,meters,touches,isBlock};
})();
if (typeof module!=="undefined") module.exports=BFMRun;
