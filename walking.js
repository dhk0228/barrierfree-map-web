/* Route geometry stops at the OSM network. Pin offsets are never drawn. */
const BFMGuide = {
  create({map,fitVisible,getData}) {
    const $=id=>document.getElementById(id);
    const start=$("walk-start"), end=$("walk-end"), status=$("walk-status");
    const results=$("walk-results"), panel=$("tab-route"), badge=$("route-line-label");
    const overlay=L.layerGroup().addTo(map);
    const pane=map.createPane("walkPoints");
    pane.style.zIndex="625";
    let cancelFit, active=false, picking=null;
    $("public-route").hidden=false;

    function clear() {
      cancelFit?.();
      cancelFit=null;
      overlay.clearLayers();
      map.getContainer().querySelectorAll(".route-pin").forEach(pin=>pin.classList.remove("route-pin"));
      map.getContainer().classList.remove("show-walk");
      badge.hidden=results.hidden=true;
      status.textContent="";
    }
    function stopPick() {
      request++;
      $("pick-start").textContent="지도에서 출발";
      $("pick-end").textContent="지도에서 도착";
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
    let request=0;
    const fields=[start,end];
    function options(field,value) {
      const {nodes,graph}=getData();
      field.replaceChildren(new Option("장소 선택",""));
      for(const p of nodes) field.add(new Option(p.name+(p.stop?" · "+p.stop:""),String(p.id)));
      for(const p of graph.landmarks) field.add(new Option(p.name,p.id));
      for(const item of fields.flatMap(f=>[...f.options]).filter(o=>o.value.startsWith("pin:"))) {
        if (![...field.options].some(o=>o.value===item.value)) field.add(new Option(item.text,item.value));
      }
      field.value=value;
      if (field.selectedIndex<0) { field.value=""; active=false; }
    }
    function refresh() {
      if (!getData().graph) return;
      for(const field of fields) options(field,field.value);
      if (active) calculate(false);
      else clear();
    }
    function choose(kind,p) {
      resetRoute();
      const field=kind==="start"?start:end;
      field.value=String(p.id);
      (start.value&&end.value?$("walk-compare"):start.value?end:start).focus();
    }
    function setPoint(kind,lat,lng,label) {
      resetRoute();
      const key="pin:"+lat.toFixed(7)+","+lng.toFixed(7);
      const field=kind==="start"?start:end;
      for (const f of fields) {
        for(const o of [...f.options]) if(o.value.startsWith("pin:") && o.value!==(field===start?end:start).value) o.remove();
        if (![...f.options].some(o=>o.value===key)) f.add(new Option(label+" · "+lat.toFixed(5)+", "+lng.toFixed(5),key));
      }
      field.value=key;
      L.circleMarker([lat,lng],{radius:7,color:"#fff",fillColor:"#195339",fillOpacity:1,interactive:false}).addTo(overlay);
      field.focus();
    }
    map.on("click centerpick",({latlng})=>{
      if (picking) setPoint(picking,latlng.lat,latlng.lng,"지도 선택");
    });
    function pick(kind) {
      const cancel=picking===kind;
      resetRoute();
      if(cancel) return;
      picking=kind;
      $("pick-"+kind).textContent="선택 취소";
      status.textContent=(kind==="start"?"출발":"도착")+" 지점 클릭 또는 방향키 이동 후 Enter · Esc 취소";
      map.getContainer().classList.add("pick-route");
      map.getContainer().focus({preventScroll:true});
    }
    $("walk-location").onclick=()=>{
      resetRoute();
      if(!navigator.geolocation) { status.textContent="위치를 사용할 수 없습니다."; return; }
      const ticket=++request;
      status.textContent="현재 위치 확인 중…";
      navigator.geolocation.getCurrentPosition(({coords})=>{
        if(ticket===request) setPoint("start",coords.latitude,coords.longitude,"내 위치");
      },()=>{if(ticket===request) status.textContent="위치를 확인할 수 없습니다. 지도에서 출발지를 선택하세요.";},{timeout:10000});
    };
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
      const {route,base,avoided,gaps,roadMeters}=plan;
      const offsets=gaps.map((gap,i)=>{
        const point=(i?route.points.at(-1):route.points[0]).map(v=>v.toFixed(5)).join(", ");
        return (i?"인근 도로 끝점":"도로 시작점")+" ("+point+")"+(gap==null?"":" · 핀까지 직선 "+gap+" m");
      });
      $("walk-offset").textContent=offsets.join("\n")+"\n직선 간격은 경로 거리에서 제외합니다.";
      $("walk-road").textContent="일반도로 중심선 약 "+roadMeters+" m 포함";
      for(const field of fields) getData().markers.get(Number(field.value))?.getElement()?.classList.add("route-pin");
      const road=route.path.some(e=>e.kind==="road");
      badge.textContent=fields.map(f=>f.selectedOptions[0].text).join(" → ")+"\n"+route.meters+" m · 도로 참고 · 출입·보도·횡단 미확인";
      $("walk-pair-label").textContent=start.selectedOptions[0].text+" → "+end.selectedOptions[0].text;
      $("walk-distance").textContent=route.meters+" m";
      $("walk-diff").textContent="기본 "+base.meters+" m · +"+(route.meters-base.meters)+" m";
      const blocks=nodes.filter(p=>BFMRun.isBlock(p.category));
      const pending=blocks.filter(p=>!p.edgeId).length;
      let reason="등록 장애물·위험 구역 없음";
      if(pending) reason="구간 미지정으로 우회 판단 불가";
      if(polygons.length || blocks.length>pending) reason="등록 장애물·위험 구역으로 인한 우회 불필요";
      if(avoided.length) reason="우회 · "+avoided.join(", ")+" (회색 점선은 기존 경로)";
      $("walk-reasons").textContent=reason;
      $("walk-segments").textContent=route.path.length+"개 구간 · "+(road?"연두 점선은 도로 중심선 · 보도와 횡단 여부 미확인":"현장 확인 전")+
        (pending?" · 구간 미지정 장애물 "+pending+"개 미반영":"");
      map.getContainer().classList.add("show-walk");
      badge.hidden=results.hidden=false;
      if(avoided.length) L.polyline(base.points,{color:"#545967",weight:5,opacity:.75,dashArray:"3 6",interactive:false}).addTo(overlay);
      L.polyline(route.points,{color:"#fff",weight:10,interactive:false}).addTo(overlay);
      const line=L.polyline(route.points,{color:"#155346",weight:6,interactive:false}).addTo(overlay);
      route.path.forEach((e,i)=>{
        L.polyline(route.points.slice(i,i+2),{color:"#bcf562",weight:3,dashArray:e.kind==="road"?"6 7":null,interactive:false}).addTo(overlay);
      });
      $("walk-fit").onclick=()=>fitVisible(line.getBounds(),false);
      for (const [i,p] of [route.points[0],route.points.at(-1)].entries()) {
        L.circleMarker(p,{radius:4,color:"#155346",weight:2,fillColor:"#fff",fillOpacity:1,interactive:false,pane:"walkPoints"}).addTo(overlay);
        const icon=L.divIcon({className:i?"walk-point walk-end":"walk-point",html:i?"인근 도로 끝점":"도로 시작점",iconSize:[88,25],iconAnchor:[44,i?-5:30]});
        L.marker(p,{icon,pane:"walkPoints",keyboard:false,interactive:false}).addTo(overlay);
      }
      cancelFit=fitVisible(line.getBounds(),false);
      if (focus) {
        results.focus({preventScroll:true});
        panel.scrollTop=0;
        if(results.getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom)
          panel.scrollTop=results.getBoundingClientRect().top-panel.getBoundingClientRect().top-8;
      }
    }
    start.onchange=end.onchange=resetRoute;
    $("walk-swap").onclick=()=>{
      resetRoute();
      [start.value,end.value]=[end.value,start.value];
    };
    $("walk-near").onclick=()=>{
      resetRoute();
      start.value="1311";
      end.value="45002";
      calculate();
    };
    $("walk-edit").onclick=()=>{resetRoute();start.focus();};
    $("walk-reset").onclick=()=>{
      resetRoute();
      start.value=end.value="";
      for(const field of fields) for(const o of [...field.options]) if(o.value.startsWith("pin:")) o.remove();
      start.focus();
      status.textContent="경로를 초기화했습니다.";
    };
    $("walk-compare").onclick=()=>calculate();
    $("pick-start").onclick=()=>pick("start");
    $("pick-end").onclick=()=>pick("end");
    document.addEventListener("keydown",e=>{
      if (picking && e.key==="Escape" && !document.querySelector("dialog[open],.modal-overlay:not([hidden]),.more-menu[open]")) {
        const button=$("pick-"+picking);
        resetRoute();
        button.focus();
      }
    });
    return {choose,refresh,leave,cancelPick:()=>{if(picking) resetRoute();},resume:()=>{if(active) calculate(false);}};
  }
};
