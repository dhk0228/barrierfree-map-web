/* Local, synthetic pedestrian network. Coordinates inside the engine are [lat, lng]. */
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
  // Point-to-segment distance in the local tangent plane. Only for this small demo.
  function distance(a,b,p) {
    const east = 111195 * Math.cos(p.lat*Math.PI/180);
    const x = (a[1]-p.lng)*east, y = (a[0]-p.lat)*111195;
    const dx = (b[1]-a[1])*east, dy = (b[0]-a[0])*111195;
    const t = Math.max(0, Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy || 1)));
    return Math.hypot(x+t*dx, y+t*dy);
  }
  function shortest(adj,start,end,avoid) {
    const queue = new Set(adj.keys()), dist = new Map([[start,0]]), prev = new Map();
    while (queue.size) {
      let best = Infinity, here;
      for (const v of queue) if (dist.get(v)<best) { here=v; best=dist.get(v); }
      if (!here) return null;
      if (here===end) break;
      queue.delete(here);
      for (const arc of adj.get(here)) {
        if (!queue.has(arc.to) || (avoid && arc.reasons.length)) continue;
        const next = best+arc.meters;
        if (next < (dist.get(arc.to) ?? Infinity)) {
          dist.set(arc.to,next);
          prev.set(arc.to,arc);
        }
      }
    }
    const path = [];
    for (let v=end; v!==start; v=prev.get(v).from) path.unshift(prev.get(v));
    return {meters:dist.get(end),path};
  }
  function plan(graph, data, from, to) {
    if (from===to) return {error:"출발지와 도착지가 같습니다."};
    if (graph.sample!==true || data.sample!==true) throw Error("Expected demonstration data");
    const vertices = graph.vertices;
    const adj = new Map(Object.keys(vertices).map(v => [v,[]]));
    const attached = id => {
      const place = data.nodes.find(n=>n.id===id);
      const key = graph.places[id], v = vertices[key];
      return place && v && place.lat===v[0] && place.lng===v[1] ? key : null;
    };
    const start=attached(from), end=attached(to);
    if (!start || !end) return {error:"접근성 경로 데이터 없음 · 보행망에 연결되지 않은 장소입니다."};
    const zones = data.polygons.map(z => {
      const ring = z.paths.map(([lng,lat])=>[lat,lng]);
      if (ring.length<3 || !ring.every(point)) throw Error("Invalid polygon");
      return {name:z.name,ring};
    });
    const obstacles = data.nodes.filter(p=>["stairs","obstacle"].includes(p.category));
    const labels = {stairs:"계단",curb:"턱",blocked:"통행 불가"};
    for (const edge of graph.edges) {
      const {from:u,to:v,direction,meters,checked,obstacle} = edge;
      const a=vertices[u], b=vertices[v];
      if (!point(a) || !point(b) || !Number.isFinite(meters) || meters<=0 ||
          !["both","forward"].includes(direction) || typeof checked!=="boolean" ||
          !["none","slope","unknown",...Object.keys(labels)].includes(obstacle) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(edge.updated)) throw Error("Invalid walking edge");
      const reasons = [];
      for (const z of zones) if (touches(a,b,z.ring)) reasons.push("위험 구역 · "+z.name);
      for (const p of obstacles) if (distance(a,b,p)<=8) {
        const status = p.verificationStatus==="verified" ? "검토됨" :
          p.verificationStatus==="needs_update" ? "업데이트 필요" : "미확인";
        reasons.push("우회 마커 · "+p.name+" ("+status+")");
      }
      if (!checked || obstacle==="unknown") reasons.push("미확인 구간");
      if (labels[obstacle]) reasons.push("가상 "+labels[obstacle]);
      adj.get(u).push({...edge,reasons});
      if (direction==="both") adj.get(v).push({...edge,from:v,to:u,reasons});
    }
    const base = shortest(adj,start,end,false);
    if (!base) return {error:"접근성 경로 데이터 없음 · 보행망이 끊어져 있습니다."};
    const route = shortest(adj,start,end,true);
    if (!route) return {error:"등록 위험 구간을 피하는 경로 없음"};
    return {base,route,points:[vertices[start],...route.path.map(e=>vertices[e.to])],
      avoided:[...new Set(base.path.flatMap(e=>e.reasons))]};
  }
  return {plan,touches};
})();
if (typeof module !== "undefined") module.exports = BFMRun;
