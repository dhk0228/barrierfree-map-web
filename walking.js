/* Route geometry stops at the OSM network. Pin offsets are never drawn. */
const BFMGuide = {
  // One subpath per uninterrupted style run. Share the boundary point only.
  runs({path,points}) {
    const strokes=[[],[]];
    let previous,run;
    for(const [i,edge] of path.entries()){
      const style=Number(edge.kind==="road");
      if(style!==previous){
        run=[points[i]];
        strokes[style].push(run);
        previous=style;
      }
      run.push(points[i+1]);
    }
    return strokes;
  },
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
    function describe(tags={}){
      const keys={sidewalk:"보도","sidewalk:left":"왼쪽 보도","sidewalk:right":"오른쪽 보도","sidewalk:both":"양쪽 보도",
        crossing:"횡단","crossing:signals":"횡단 신호","crossing:markings":"횡단 표시",highway:"지점",footway:"보행선"};
      const values={marked:"표시 있음",unmarked:"표시 없음",traffic_signals:"신호",uncontrolled:"비신호",
        yes:"있음",no:"없음",separate:"별도 선",both:"양측",left:"왼쪽",right:"오른쪽",sidewalk:"보도",crossing:"횡단"};
      return Object.entries(tags).map(([k,v])=>(keys[k]||k)+" "+(values[v]||v)).join(" · ");
    }
    function sources(route,coverage){
      const list=$("walk-sources").querySelector("ol");
      list.replaceChildren();
      const seen=new Set();
      const kinds={road:"도로 중심선",path:"기타 보행로",crossing:"횡단",sidewalk:"보도",bridge:"교량",ramp:"경사로"};
      for(const e of route.path){
        const item=document.createElement("li");
        const bits=[kinds[e.kind],e.length.toFixed(1)+" m"];
        if(coverage){
          bits.push("OSM way "+e.way,describe(e.tags)||"보도·횡단 태그 미기록");
          for(const id of [e.a,e.b]) if(coverage.crossings.has(id)&&!seen.has(id)){
            seen.add(id);
            bits.push("OSM node "+id+" · "+describe(coverage.crossings.get(id)));
          }
        }else{
          bits.push(e.evidence,e.observed,"폭 "+e.width+" cm","턱 "+e.curb+" cm","종단 "+e.slope+"%","횡단경사 "+e.crossSlope+"%",e.surface);
          if(e.kind==="crossing") bits.push("양쪽 턱 "+e.nearCurb+" / "+e.farCurb+" cm");
        }
        item.textContent=bits.join(" · ");
        list.append(item);
      }
    }
    function preferences(){
      const p={surfaces:[...profile.querySelectorAll("input:checked")].map(el=>el.value)};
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
    let saved,frame;
    function scheduleLabels(){
      if(!frame) frame=requestAnimationFrame(()=>{frame=0;placeLabels();});
    }
    function clear() {
      cancelAnimationFrame(frame);
      frame=0;
      cancelFit?.();
      cancelFit=null;
      overlay.clearLayers();
      setRoutePins([]);
      $("walk-details").open=false;
      map.off("moveend",scheduleLabels);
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
      saved=null;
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
      saved=null;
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
    // All data edits and reloads call refresh -> calculate or clear the selection.
    // Reuse only an unchanged reference result on passive tab re-entry.
    function resume(){
      if(!active) return;
      const {graph,nodes,polygons,field}=getData();
      if(!saved || strict() || !$("local-warning").hidden || saved.day!==BFMField.today() ||
         saved.start!==start.value || saved.end!==end.value || saved.graph!==graph ||
         saved.nodes!==nodes || saved.polygons!==polygons || saved.field!==field) return calculate(false);
      if(!results.hidden) return;
      setRoutePins([start.value,end.value]);
      map.getContainer().classList.add("show-walk");
      badge.hidden=results.hidden=false;
      for(const layer of saved.layers) overlay.addLayer(layer);
      labels.push(...saved.labels);
      showBounds(saved.bounds);
    }
    function showBounds(bounds){
      map.on("moveend",scheduleLabels);
      cancelFit=fitVisible(bounds,false);
      scheduleLabels();
    }
    function calculate(focus=true,choice="shortest") {
      saved=null;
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
      $("walk-kind").textContent=strict()?"현장 확인":"도로 참고 경로";
      $("walk-gap").hidden=strict()||!gaps.some(v=>v!=null);
      const evidence=$("walk-sources");
      evidence.open=false;
      evidence.querySelector("ol").replaceChildren();
      evidence.ontoggle=()=>{
        if(!evidence.open) return;
        sources(route,plan.coverage);
        evidence.ontoggle=null;
      };
      $("walk-lengths").hidden=strict();
      $("walk-pending").textContent=$("walk-blocks").textContent=$("walk-reasons").textContent=$("walk-diff").textContent="";

      if(strict()){
        const chosen=route===plan.gentle?"덜 가파른 경로":"짧은 경로";
        const desc=(plan.gentle?chosen:"현장 확인 조건 충족")+" · 최대 종단경사 "+route.peak+"%";
        $("walk-heading").textContent=names[1]+" 인근 도로까지";
        $("walk-pair-label").textContent="출발  "+names[0];
        $("walk-distance").textContent=route.meters+" m";
        $("walk-road").textContent=desc;

        $("walk-segments").textContent=route.path.length+"개 확인 구간 · "+route.path.map(e=>e.evidence+" ("+e.observed+")").join(" / ");
        $("walk-offset").textContent=[plan.start,plan.end].map(v=>v.evidence+" · "+v.observed).join("\n");
        badge.textContent=names.join(" → ")+"\n"+route.meters+" m · 현장 기록 기준";
        if(plan.gentle){
          const extra=plan.gentle.meters-plan.shortest.meters;
          $("field-diff").textContent=(extra?extra+" m 더 이동":"표시 거리 동일")+" · 최대 경사 "+plan.shortest.peak+"% → "+plan.gentle.peak+"%";
          $("field-short").disabled=route===plan.shortest;
          $("field-gentle").disabled=route===plan.gentle;
        }
      } else {
        $("walk-gap").textContent="핀과 도로점의 직선 간격 · 거리 제외\n"+
          gaps.map((gap,i)=>gap==null?"":(i?"도착":"출발")+" "+gap+" m").filter(Boolean).join(" · ");
        const offsets=gaps.map((gap,i)=>{
          const point=(i?route.points.at(-1):route.points[0]).map(v=>v.toFixed(5)).join(", ");
          return (i?"인근 도로 끝점":"도로 시작점")+" ("+point+")"+(!gap?"":" · 핀까지 직선 "+gap+" m");
        });
        $("walk-offset").textContent=offsets.join("\n")+"\n직선 간격은 경로 거리에서 제외합니다.";
        const {unknown,annotated,crossings}=plan.coverage;
        const missing=unknown>0?"보도·횡단 정보가 없는 구간 "+(unknown<1?"1 m 미만":Math.round(unknown)+" m"):"전 구간에 보도·횡단 관련 태그 있음";
        $("walk-road").textContent=(roadMeters?"일반도로 중심선 약 "+roadMeters+" m 포함\n":"")+"보도·횡단 미확인";
        $("walk-heading").textContent=names[1]+" 인근 도로까지";
        $("walk-pair-label").textContent="출발  "+names[0];
        badge.textContent=names.join(" → ")+"\n"+route.meters+" m · 도로 참고 · 보도·횡단 미확인";
        $("walk-distance").textContent=route.meters+" m";
        $("walk-diff").textContent=route.meters>base.meters?"기본 "+base.meters+" m · +"+(route.meters-base.meters)+" m":"";
        const assigned=polygons.length || nodes.some(n=>BFMRun.isBlock(n.category)&&n.edgeId);
        $("walk-reasons").textContent=avoided.length?"우회 · "+avoided.join(", ")+" (회색 점선은 기존 경로)":"";
        $("walk-blocks").textContent=pending?"미지정 장애물 우회 판단 불가":avoided.length?"":
          assigned?"등록 장애물·위험 구역으로 인한 우회 불필요":"등록 장애물·위험 구역 없음";
        $("walk-pending").textContent=pending?"구간 미지정 장애물 "+pending+"개 미반영":"";
        const parts=[["보도","sidewalk"],["횡단","crossing"],["기타 보행로","path"],["일반도로","road"]];
        $("walk-lengths").textContent=parts.map(([name,key])=>name+" "+lengths[key].toFixed(1)+" m").join(" · ")+
          " (OSM 분류 기준 · 현장 실측 아님 · 반올림으로 합계 차이 가능)";
        $("walk-segments").textContent=missing+" · "+route.path.length+"개 구간 · OSM 2026-12-17 · 조사 기록 없음. 턱·폭·경사와 실제 통행 제한은 미확인입니다. "+
          (lengths.road?"연두 점선은 일반도로 중심선입니다. ":"")+
          (annotated?"선 분류 외 속성 기록 "+annotated.toFixed(1)+" m. ":"")+
          (crossings.size?"횡단 표식 "+crossings.size+"곳은 거리에 더하지 않습니다. ":"")+
          "표식은 보도 연결이나 횡단 가능 여부를 뜻하지 않습니다. 계단과 명시된 보행 금지 구간은 제외합니다.";
      }
      map.getContainer().classList.add("show-walk");
      badge.hidden=results.hidden=false;
      if(avoided.length) L.polyline(base.points,{color:"#545967",weight:5,opacity:.75,dashArray:"3 6",interactive:false}).addTo(overlay);
      L.polyline(route.points,{color:"#fff",weight:10,interactive:false}).addTo(overlay);
      const line=L.polyline(route.points,{color:"#155346",weight:6,interactive:false}).addTo(overlay);
      // Keep every original coordinate even when Leaflet simplifies the casing.
      BFMGuide.runs(route).forEach((segments,dashed)=>{
        if(segments.length) L.polyline(segments,{smoothFactor:0,color:"#bcf562",weight:3,dashArray:dashed?"6 7":null,interactive:false}).addTo(overlay);
      });
      const bounds=line.getBounds();
      for(const f of fields) {
        const pin=getData().markers.get(Number(f.value));
        if(pin) bounds.extend(pin.getLatLng());
      }
      $("walk-fit").onclick=()=>{fitVisible(bounds,false);scheduleLabels();};
      for (const [i,p] of [route.points[0],route.points.at(-1)].entries()) {
        L.circleMarker(p,{radius:4,color:"#155346",weight:2,fillColor:"#fff",fillOpacity:1,interactive:false,pane:"walkPoints"}).addTo(overlay);
        const icon=L.divIcon({className:i?"walk-point walk-end":"walk-point",html:i?"인근 도로 끝점":"도로 시작점",iconSize:[88,25],iconAnchor:[44,i?-5:30]});
        labels.push(L.marker(p,{icon,pane:"walkPoints",keyboard:false,interactive:false}).addTo(overlay));
      }
      if(!strict()) saved={day:BFMField.today(),graph,nodes,polygons,field:getData().field,
        start:start.value,end:end.value,layers:overlay.getLayers(),labels:labels.slice(),bounds};
      showBounds(bounds);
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
      status.textContent=strict()?"현장 근거와 입력 조건이 필요합니다. 자동으로 도로 참고로 전환하지 않습니다.":"";
    };
    profile.oninput=resetRoute;
    $("field-short").onclick=()=>calculate(true,"shortest");
    $("field-gentle").onclick=()=>calculate(true,"gentle");
    start.onchange=end.onchange=()=>{resetRoute();};
    $("walk-reverse").onclick=$("walk-swap").onclick=()=>{
      const recalculate=!results.hidden;
      resetRoute();
      [start.value,end.value]=[end.value,start.value];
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
    return {choose,refresh,leave,cancelPick:()=>{if(picking) resetRoute();},resume};
  }
};
if(typeof module!=="undefined") module.exports=BFMGuide;
