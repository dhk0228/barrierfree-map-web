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
  function distance(a,b,p) {
    const east = 111195 * Math.cos(p.lat*Math.PI/180);
    const x = (a[1]-p.lng)*east, y = (a[0]-p.lat)*111195;
    const dx = (b[1]-a[1])*east, dy = (b[0]-a[0])*111195;
    const t = Math.max(0, Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy || 1)));
    return Math.hypot(x+t*dx, y+t*dy);
  }

  const meters = (a,b) => Math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*91200);
  const isBlock = category => ["stairs","kerb","obstacle"].includes(category);
  function network({points,segments,bbox}) {
    const edges = new Map(), adj = new Map();
    for (const [way,a,b,kind] of segments) {
      const id = [way,...[a,b].sort()].join("-");
      const length = meters(points[a],points[b]);
      if (!length || edges.has(id)) throw Error("보행 구간 중복 또는 좌표 오류");
      const edge = {id,a,b,kind,length};
      edges.set(id,edge);
      for (const v of [a,b]) {
        if (!adj.has(v)) adj.set(v,[]);
        adj.get(v).push(edge);
      }
    }
    const contains = (lat,lng) => lng>=bbox[0] && lat>=bbox[1] && lng<=bbox[2] && lat<=bbox[3];
    const nearby = p => Array.from(edges.values(),e=>({
      ...e, gap:distance(points[e.a],points[e.b],p)
    })).filter(e=>e.gap<=12).sort((a,b)=>a.gap-b.gap);
    return {points,edges,adj,contains,nearby,meters,touches};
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
  function plan(g,data,start,end) {
    const resolve = key => {
      if (key.startsWith("osm:")) return key.slice(4);
      const p=data.nodes.find(n=>String(n.id)===key);
      if (p && !g.contains(p.lat,p.lng)) return "outside";
      return p?.accessNode;
    };
    const a=resolve(start), b=resolve(end);
    if ([a,b].includes("outside")) return {error:"수월동·양정동 보행망 범위 밖입니다."};
    if (!g.adj.has(a) || !g.adj.has(b)) return {error:"출입구 또는 승차 지점 연결 미확인 · 지도에서 보행 지점을 직접 선택하세요."};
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
    const base=search(g,a,b,new Map());
    if (!base) return {error:"두 지점 사이에 연결된 보행망이 없습니다."};
    const route=search(g,a,b,blocked);
    if (!route) return {error:"등록 위험 구간을 피하는 경로 없음"};
    const avoided=[...new Set(base.path.flatMap(e=>blocked.get(e.id)||[]))];
    return {base,route,avoided};
  }
  return {network,plan,meters,touches,isBlock};
})();
if (typeof module!=="undefined") module.exports=BFMRun;
