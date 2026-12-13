/* Routes use only recorded OSM nodes. No road snapping or external routing. */
const BFMGuide = {
  create({map,fitVisible,getData}) {
    const $=id=>document.getElementById(id);
    const start=$("walk-start"), end=$("walk-end"), status=$("walk-status");
    const results=$("walk-results"), panel=$("tab-route"), badge=$("route-line-label");
    const overlay=L.layerGroup().addTo(map), choices=L.layerGroup().addTo(map);
    const pane=map.createPane("walkPoints");
    pane.style.zIndex="625";
    let cancelFit, active=false, picking=null;
    $("public-route").hidden=false;

    function clear() {
      cancelFit?.();
      cancelFit=null;
      overlay.clearLayers();
      map.getContainer().classList.remove("show-walk");
      badge.hidden=results.hidden=true;
      status.textContent="";
    }
    function stopPick() {
      choices.clearLayers();
      picking=null;
      map.getContainer().classList.remove("pick-route");
    }
    function leave() {
      stopPick();
      clear();
    }
    function resetRoute() {
      active=false;
      leave();
    }
    function option(field,id) {
      const [lat,lng]=getData().graph.points[id];
      const value="osm:"+id;
      if (![...field.options].some(o=>o.value===value)) {
        const landmarks=getData().nodes.filter(p=>p.stop || p.category==="school" && !p.local);
        const nearest=landmarks.map(p=>({p,m:BFMRun.meters([lat,lng],[p.lat,p.lng])})).sort((a,b)=>a.m-b.m)[0];
        const name=nearest ? nearest.p.name+(nearest.p.stop?" "+nearest.p.stop:"")+"에서 직선 "+Math.round(nearest.m)+"m" : "보행 지점";
        field.add(new Option(name+" · "+lat.toFixed(6)+", "+lng.toFixed(6),value));
      }
      return value;
    }
    function refresh() {
      const {nodes,graph}=getData();
      if (!graph) return;
      for (const field of [start,end]) {
        const prev=field.value;
        field.replaceChildren(new Option("장소 또는 보행 지점",""));
        for (const p of nodes) {
          const title=p.name+(p.stop?" · "+p.stop:"")+(p.accessNode?"":" · 연결 미확인");
          field.add(new Option(title,String(p.id)));
        }
        for (const id of graph.adj.keys()) option(field,id);
        field.value=prev;
        if (field.selectedIndex<0) { field.selectedIndex=0; active=false; }
      }
      if (active) calculate(false);
      else clear();
    }
    function choose(kind,p) {
      resetRoute();
      const field=kind==="start"?start:end;
      field.value=String(p.id);
      if (!p.accessNode) status.textContent="출입 연결 미확인 · 지도에서 보행 지점을 선택하세요.";
      $("pick-"+kind).focus();
    }
    function pick(kind) {
      const g=getData().graph;
      if (!g) return;
      resetRoute();
      if (!Object.values(g.points).some(p=>map.getBounds().contains(p)))
        fitVisible(L.latLngBounds(Object.values(g.points)),false);
      picking=kind;
      status.textContent=(kind==="start"?"출발":"도착")+"할 녹색 점을 선택하세요. Esc로 취소";
      map.getContainer().classList.add("pick-route");
      for (const e of g.edges.values()) {
        L.polyline([g.points[e.a],g.points[e.b]],{weight:3,color:"#266638",interactive:false}).addTo(choices);
      }
      for (const id of g.adj.keys()) {
        L.circleMarker(g.points[id],{radius:6,color:"white",weight:2,fillColor:"#125734",fillOpacity:1,pane:"walkPoints"})
          .addTo(choices).on("click",()=>{
            const field=kind==="start"?start:end;
            field.value=option(field,id);
            stopPick();
            status.textContent="선택한 보행 지점의 접근성은 미확인입니다.";
            field.focus();
          });
      }
    }
    function calculate(focus=true) {
      const {graph,nodes,polygons}=getData();
      leave();
      if (!graph || !start.value || !end.value) {
        status.textContent="출발지와 도착지를 선택하세요.";
        return;
      }
      active=true;
      if (!$("local-warning").hidden) {
        status.textContent="개인 장애물 정보를 읽지 못해 계산을 중단했습니다.";
        return;
      }
      const plan=BFMRun.plan(graph,{nodes,polygons},start.value,end.value);
      if (plan.error) {
        status.textContent=plan.error;
        if (focus) status.scrollIntoView({block:"nearest"});
        return;
      }
      if (panel.hidden) return;
      const {route,base,avoided}=plan;
      $("walk-pair-label").textContent=start.selectedOptions[0].text+" → "+end.selectedOptions[0].text;
      $("walk-distance").textContent=route.meters+" m";
      $("walk-diff").textContent="기본 "+base.meters+" m · +"+(route.meters-base.meters)+" m";
      $("walk-reasons").textContent=avoided.length?"우회 · "+avoided.join(", "):"기본 경로와 같습니다.";
      const pending=nodes.filter(p=>BFMRun.isBlock(p.category)&&!p.edgeId).length;
      $("walk-segments").textContent=route.path.length+"개 구간 · 현장 확인 전"+
        (pending?" · 구간 미지정 장애물 "+pending+"개 미반영":"");
      map.getContainer().classList.add("show-walk");
      badge.hidden=results.hidden=false;
      L.polyline(route.points,{color:"#fff",weight:10,interactive:false}).addTo(overlay);
      const line=L.polyline(route.points,{color:"#155346",weight:6,interactive:false}).addTo(overlay);
      for (const [i,p] of [route.points[0],route.points.at(-1)].entries()) {
        const icon=L.divIcon({className:i?"walk-point walk-end":"walk-point",html:i?"도착":"출발",iconSize:[40,25]});
        L.marker(p,{icon,pane:"walkPoints",keyboard:false,interactive:false}).addTo(overlay);
      }
      cancelFit=fitVisible(line.getBounds(),false);
      if (focus) {
        results.focus({preventScroll:true});
        panel.scrollTop+=results.getBoundingClientRect().top-panel.getBoundingClientRect().top-8;
      }
    }
    start.onchange=end.onchange=resetRoute;
    $("walk-swap").onclick=()=>{
      resetRoute();
      [start.value,end.value]=[end.value,start.value];
    };
    $("walk-near").onclick=()=>{
      resetRoute();
      start.value="osm:4561189375";
      end.value="osm:4561189368";
      calculate();
    };
    $("walk-reset").onclick=()=>{
      resetRoute();
      start.value=end.value="";
      start.focus();
      status.textContent="경로를 초기화했습니다.";
    };
    $("walk-compare").onclick=()=>calculate();
    $("pick-start").onclick=()=>pick("start");
    $("pick-end").onclick=()=>pick("end");
    document.addEventListener("keydown",e=>{
      if (picking && e.key==="Escape") {
        const button=$("pick-"+picking);
        resetRoute();
        button.focus();
      }
    });
    return {choose,refresh,leave,resume:()=>{if(active) calculate(false);}};
  }
};
