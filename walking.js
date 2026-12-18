/* Route geometry stops at the OSM network. Pin offsets are never drawn. */
const BFMGuide = {
  create({map,fitVisible,setRoutePins,getData}) {
    const $=id=>document.getElementById(id);
    const start=$("walk-start"), end=$("walk-end"), status=$("walk-status");
    const results=$("walk-results"), panel=$("tab-route"), badge=$("route-line-label");
    const overlay=L.layerGroup().addTo(map);
    const pane=map.createPane("walkPoints");
    pane.style.zIndex="625";
    let cancelFit, active=false, picking=null;
    $("public-route").hidden=false;

    const mode=$("route-mode"),profile=$("profile");
    const strict=()=>mode.value==="strict";
    const portTitle=v=>(v.role==="gate"?"출입구":v.role==="board"?"승차":"하차")+" · "+(v.direction||v.id)+" · "+BFMField.status(v);
    function updatePorts(){
      const data=getData().field;
      if(!data) return;
      for(const [i,field] of fields.entries()){
        const select=$(i?"endPort":"startPort"),previous=select.value;
        const ports=data.vertices.filter(v=>v.place!=null&&String(v.place)===field.value&&
          (v.role==="gate"||v.role===(i?"board":"alight")));
        select.replaceChildren();
        if(ports.length!==1) select.add(new Option(ports.length?"실제 지점 선택":"현장 연결 없음",""));
        for(const v of ports) select.add(new Option(portTitle(v),v.id));
        if(ports.some(v=>v.id===previous)) select.value=previous;
        select.disabled=!ports.length;
      }
      $("port-status").textContent=[$("startPort"),$("endPort")].some(el=>el.disabled)?
        "실제 출입구 또는 승하차 방향이 등록되지 않아 해당 연결을 선택할 수 없습니다.":"";
    }
    function preferences(){
      const p={surfaces:[...profile.querySelectorAll("input:checked")].map(el=>el.value),
        startPort:$("startPort").value,endPort:$("endPort").value};
      for(const input of profile.querySelectorAll('input[type="number"]')) p[input.id]=input.valueAsNumber;
      return p;
    }
    const labels=[];
    function placeLabels() {
      const frame=map.getContainer().getBoundingClientRect();
      const occupied=[...document.querySelectorAll(".route-pin,#search-panel,#sidebar[data-size=open],#map-actions,.leaflet-control-zoom,#route-line-label:not([hidden])")]
        .map(el=>el.getBoundingClientRect());
      for(const marker of labels) {
        const el=marker.getElement();
        if(!el) continue;
        const p=map.latLngToContainerPoint(marker.getLatLng());
        const x=frame.left+p.x, y=frame.top+p.y;
        const choices=[[-44,9],[-44,-76],[12,-12],[-100,-12],[12,12],[-100,12],[12,-55],[-100,-55],[-120,-18],[32,-18],[-120,-34],[32,-34]];
        const [dx,dy]=choices.find(([a,b])=>x+a>=frame.left && x+a+88<=frame.right &&
          y+b>=frame.top && y+b+25<=frame.bottom && occupied.every(r=>
            x+a+90<r.left || x+a>r.right+2 || y+b+27<r.top || y+b>r.bottom+2)) || choices[0];
        el.style.marginLeft=dx+"px";
        el.style.marginTop=dy+"px";
        occupied.push({left:x+dx,right:x+dx+88,top:y+dy,bottom:y+dy+25});
      }
    }
    function clear() {
      cancelFit?.();
      cancelFit=null;
      overlay.clearLayers();
      setRoutePins([]);
      $("walk-details").open=false;
      map.off("zoomend moveend",placeLabels);
      labels.length=0;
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
      for(const p of nodes) field.add(new Option(p.name+(p.stop?" · "+p.stop:"")+(p.category==="transport"?" · 방향 미확인":""),String(p.id)));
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
      updatePorts();
      if (active) calculate(false);
      else clear();
    }
    function choose(kind,p) {
      resetRoute();
      const field=kind==="start"?start:end;
      field.value=String(p.id);
      updatePorts();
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
      updatePorts();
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
    function calculate(focus=true,choice="shortest") {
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
      updatePorts();
      const plan=strict()?BFMField.plan(graph,getData(),start.value,end.value,preferences()):
        BFMRun.plan(graph,{nodes:nodes.concat(BFMField.restrictions(getData().field)),polygons},start.value,end.value);
      if (plan.error) {
        status.textContent=plan.error;
        if (focus) status.scrollIntoView({block:"nearest"});
        return;
      }
      if (panel.hidden) return;
      const names=fields.map(f=>f.selectedOptions[0].text.replace(/ · 방향 미확인$/,""));
      const route=strict()?(plan[choice]||plan.shortest):plan.route;
      const {base,avoided=[],gaps,roadMeters,lengths,pending}=plan;
      setRoutePins(fields.map(f=>f.value));
      $("field-options").hidden=!plan.gentle;
      $("walk-gap").hidden=strict();
      $("walk-lengths").hidden=strict();
      $("walk-pending").textContent=$("walk-blocks").textContent=$("walk-reasons").textContent=$("walk-diff").textContent="";
      const warning=results.querySelector(".field-status");
      if(strict()){
        const chosen=route===plan.gentle?"덜 가파른 경로":"짧은 경로";
        const desc=(plan.gentle?chosen:"현장 확인 조건 충족")+" · 최대 종단경사 "+route.peak+"%";
        $("walk-heading").textContent=names[1]+" · "+portTitle(plan.end);
        $("walk-pair-label").textContent="출발  "+names[0]+" · "+portTitle(plan.start);
        $("walk-distance").textContent=route.meters+" m";
        $("walk-road").textContent=desc;
        warning.textContent="기록된 진행 방향과 입력 조건 기준 · 안전 및 통행 보장 없음";
        $("walk-segments").textContent=route.path.length+"개 확인 구간 · "+route.path.map(e=>e.evidence+" ("+e.observed+")").join(" / ");
        $("walk-offset").textContent=[plan.start,plan.end].map(v=>v.evidence+" · "+v.observed).join("\n");
        badge.textContent=names.join(" → ")+"\n"+route.meters+" m · 현장 기록 기준 · 통행 보장 없음";
        if(plan.gentle){
          const extra=plan.gentle.meters-plan.shortest.meters;
          $("field-diff").textContent=(extra?extra+" m 더 이동":"표시 거리 동일")+" · 최대 경사 "+plan.shortest.peak+"% → "+plan.gentle.peak+"%";
          $("field-short").disabled=route===plan.shortest;
          $("field-gentle").disabled=route===plan.gentle;
        }
      } else {
        warning.replaceChildren("출입·보도·횡단 미확인",document.createElement("br"),"확인된 경로 없음 · 통행 보장 없음");
        const offsets=gaps.map((gap,i)=>{
          const point=(i?route.points.at(-1):route.points[0]).map(v=>v.toFixed(5)).join(", ");
          return (i?"인근 도로 끝점":"도로 시작점")+" ("+point+")"+(gap==null?"":" · 핀까지 직선 "+gap+" m");
        });
        $("walk-offset").textContent=offsets.join("\n")+"\n직선 간격은 경로 거리에서 제외합니다.";
        $("walk-road").textContent="일반도로 중심선 약 "+roadMeters+" m 포함";

        const destination=nodes.find(n=>String(n.id)===end.value);
        $("walk-heading").textContent=names[1]+" 인근 도로까지";
        $("walk-gap").textContent=(gaps[1]==null?"":(destination?.category==="school"?"학교":"목적지")+" 핀까지 직선 "+gaps[1]+" m · ")+"출입 연결 미확인";
        $("walk-pair-label").textContent="출발  "+names[0]+(fields.some(f=>f.selectedOptions[0].text.endsWith(" · 방향 미확인"))?" · 정류소 방향 미확인":"");
        const road=route.path.some(e=>e.kind==="road");
        badge.textContent=names.join(" → ")+"\n"+route.meters+" m · 도로 참고 · 출입·보도·횡단 미확인";
        $("walk-distance").textContent=route.meters+" m";
        $("walk-diff").textContent=route.meters>base.meters?"기본 "+base.meters+" m · +"+(route.meters-base.meters)+" m":"";
        const assigned=polygons.length || nodes.some(n=>BFMRun.isBlock(n.category)&&n.edgeId);
        $("walk-reasons").textContent=avoided.length?"우회 · "+avoided.join(", ")+" (회색 점선은 기존 경로)":"";
        $("walk-blocks").textContent=pending?"구간 미지정으로 우회 판단 불가":avoided.length?"":
          assigned?"등록 장애물·위험 구역으로 인한 우회 불필요":"등록 장애물·위험 구역 없음";
        $("walk-pending").textContent=pending?"구간 미지정 장애물 "+pending+"개 미반영":"";
        const parts=[["보도","sidewalk"],["횡단","crossing"],["기타 보행로","path"],["일반도로","road"]];
        $("walk-lengths").textContent=parts.map(([name,key])=>name+" "+lengths[key].toFixed(1)+" m").join(" · ")+
          " (OSM 분류 기준 · 현장 실측 아님 · 반올림으로 합계 차이 가능)";
        $("walk-segments").textContent=route.path.length+"개 구간 · "+(road?"연두 점선은 도로 중심선 · 보도와 횡단 여부 미확인":"현장 확인 전");
      }
      map.getContainer().classList.add("show-walk");
      badge.hidden=results.hidden=false;
      if(avoided.length) L.polyline(base.points,{color:"#545967",weight:5,opacity:.75,dashArray:"3 6",interactive:false}).addTo(overlay);
      L.polyline(route.points,{color:"#fff",weight:10,interactive:false}).addTo(overlay);
      const line=L.polyline(route.points,{color:"#155346",weight:6,interactive:false}).addTo(overlay);
      // Preserve per-edge caps and dash restart with separate SVG subpaths.
      const strokes=[[],[]];
      route.path.forEach((edge,i)=>strokes[Number(edge.kind==="road")].push(route.points.slice(i,i+2)));
      strokes.forEach((segments,dashed)=>{
        if(segments.length) L.polyline(segments,{color:"#bcf562",weight:3,dashArray:dashed?"6 7":null,interactive:false}).addTo(overlay);
      });
      const bounds=line.getBounds();
      for(const f of fields) {
        const pin=getData().markers.get(Number(f.value));
        if(pin) bounds.extend(pin.getLatLng());
      }
      $("walk-fit").onclick=()=>{fitVisible(bounds,false);placeLabels();};
      for (const [i,p] of [route.points[0],route.points.at(-1)].entries()) {
        L.circleMarker(p,{radius:4,color:"#155346",weight:2,fillColor:"#fff",fillOpacity:1,interactive:false,pane:"walkPoints"}).addTo(overlay);
        const icon=L.divIcon({className:i?"walk-point walk-end":"walk-point",html:strict()?(i?"확인 연결 끝":"확인 연결 시작"):(i?"인근 도로 끝점":"도로 시작점"),iconSize:[88,25],iconAnchor:[44,i?-5:30]});
        labels.push(L.marker(p,{icon,pane:"walkPoints",keyboard:false,interactive:false}).addTo(overlay));
      }
      map.on("zoomend moveend",placeLabels);
      cancelFit=fitVisible(bounds,false);
      placeLabels();
      if (focus) {
        results.focus({preventScroll:true});
        panel.scrollTop=0;
        if(results.getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom)
          panel.scrollTop=results.getBoundingClientRect().top-panel.getBoundingClientRect().top-8;
      }
    }
    mode.onchange=()=>{
      resetRoute();
      profile.hidden=!strict();
      $("mode-label").textContent="경로 조건 · "+(strict()?"현장 확인만":"도로 참고");
      $("calculate-label").textContent=strict()?"확인 경로 계산":"경로 계산";
      updatePorts();
      status.textContent=strict()?"현장 근거와 입력 조건이 필요합니다. 자동으로 도로 참고로 전환하지 않습니다.":"도로 참고 선택 · 출입 연결 미확인";
    };
    profile.oninput=resetRoute;
    $("field-short").onclick=()=>calculate(true,"shortest");
    $("field-gentle").onclick=()=>calculate(true,"gentle");
    start.onchange=end.onchange=()=>{resetRoute();updatePorts();};
    $("walk-reverse").onclick=$("walk-swap").onclick=()=>{
      const recalculate=!results.hidden;
      resetRoute();
      [start.value,end.value]=[end.value,start.value];
      updatePorts();
      if(recalculate) calculate();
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
      updatePorts();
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
