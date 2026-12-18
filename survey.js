// 검토용 장소와 개인 브라우저 임시 기록. 서버 쓰기 기능 없음.
window.LocalSurvey = (() => {
  const $ = id => document.getElementById(id);
  const key = "bfm.local-surveys.v1";
  const label = (parent, tag, value) => {
    const item = document.createElement(tag);
    item.textContent = value;
    parent.append(item);
    return item;
  };
  function read() {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    const seen = new Set();
    return rows.map(({id, name, category, lat, lng, progress, note, edgeId}) => {
      if (!Number.isSafeInteger(id) || id >= 0 || seen.has(id) ||
          !Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lng) || Math.abs(lng)>180 ||
          typeof name !== "string" || !name.trim() || name.length>60 || typeof note !== "string" ||
          !Array.from($("survey-form").elements.category.options).some(o => o.value && o.value === category) ||
          !Array.from($("survey-form").elements.progress.options).some(o => o.value === progress)) throw Error();
      seen.add(id);
      if (edgeId!=null && (typeof edgeId!=="string" || !BFMRun.isBlock(category))) throw Error();
      return {id, name, category, lat, lng, progress, note, edgeId, local:true, address:"내 브라우저 · " +
        lat.toFixed(5) + ", " + lng.toFixed(5), verificationStatus:"not_reviewed", attributes:{}};
    });
  }
  function load() {
    try { return read(); }
    catch {
      $("local-warning").hidden = false;
      return [];
    }
  }
  function detail(root, n, close, view, edit, remove, endpoint, field) {
    root.innerHTML = '<div class="selection-top"><h2 id="selection-title" tabindex="-1"></h2>' +
      '<button id="selection-close" class="button button-secondary">목록으로</button></div>' +
      '<h3 class="access-unknown">접근성 미확인</h3>' +
      '<p>경사로 · 계단 · 화장실 · 휠체어 접근 · 위험 여부 모두 미확인</p><dl class="field-record"></dl>' +
      '<button class="button button-secondary" id="selection-view">지도에서 보기</button>';
    $("selection-title").textContent = n.name + (n.stop ? " · 정류소 " + n.stop + " · 방향 미확인" : "");
    $("selection-close").onclick = close;
    $("selection-view").onclick = view;
    const row = (k,v) => {
      const div = label(root.querySelector("dl"), "div", "");
      label(div,"dt",k);
      return label(div,"dd",v);
    };
    const actions=label(root,"div","");
    actions.className="button-row";
    const action=(title,fn,variant="button-secondary")=>{
      const btn=label(actions,"button",title);
      btn.className="button "+variant;
      btn.onclick=fn;
    };
    action("출발지 설정",()=>endpoint("start",n));
    action("도착지 설정",()=>endpoint("end",n));
    if (BFMRun.isBlock(n.category)) row("우회 구간",n.edgeId || "미지정 · 경로에 미반영");
    if (n.local) {
      action("수정",()=>edit(n));
      action("삭제",()=>remove(n),"button-danger");
      row("내 기록",n.address);
      row("분류",Array.from($("filter-category").options).find(o=>o.value===n.category).text);
      row("조사 상태",n.progress);
      row("메모",n.note || "없음");
    } else {
      if (n.accessNode) row("연결 근거",n.accessEvidence);
      if (BFMRun.isBlock(n.category)) {
        row("구간 확인일",n.checked);
        return;
      }
      row(n.osm?"행정동":n.stop ? "정류소" : "주소", n.address);
      row("위치 근거", "공개자료");
      const ports=field?.vertices.filter(v=>v.place===n.id)||[];
      if(!ports.length) row(n.category==="transport"?"승하차 방향·연결":"출입 연결","미확인");
      for(const v of ports) row(v.role==="gate"?"출입구":v.role==="alight"?"하차":"승차",
        [v.direction,BFMField.status(v),v.observed,v.evidence].filter(Boolean).join(" · "));
      row("위치", n.point);
      if (n.nearby) row("주변 학교", n.nearby);
      const source = row("자료 출처", "");
      label(source,"a",n.osm?"OpenStreetMap":n.stop ? "국토교통부" : "한국교육시설안전원").href = n.source;
      if (n.registry) label(source,"a"," · 거제 BIS").href = n.registry;
      row("자료 번호", n.ref);
      row("자료 기준일", n.referenceDate);
      row("출처 확인일", n.checked);
    }
  }
  function stats(root, nodes, polygons) {
    const count = nodes.filter(n=>!n.local).length;
    root.replaceChildren();
    for (const [value, name] of [[count,"공개자료 장소"],[count,"접근성 미확인"],[0,"현장 검증 완료"],[nodes.length-count,"내 임시 핀"],[polygons.length,"위험 구역"],[nodes.filter(n=>n.edgeId).length,"우회 장애물"]]) {
      const tile = label(root,"div","");
      tile.className = "stat-tile";
      label(tile,"strong",value);
      label(tile,"span",name);
    }
    $("export-local").disabled = nodes.length === count && !polygons.some(z=>z.local);
  }
  function create(map, prepare, saved, graph, changedZones, confirmDelete, toast) {
    const add = $("add-local"), picker = $("pick"), dialog = $("survey"), form = $("survey-form");
    const container = map.getContainer(), fields = form.elements;
    add.hidden = false;
    add.disabled = true;
    $("global-search").setAttribute("aria-label","장소 이름 · 주소 · 정류소 번호");
    const filter = $("filter-category");
    filter.add(new Option("학교","school"),1);
    for(const [key,title] of [["public","공공시설"],["park","공원"],["medical","의료·약국"]]) filter.add(new Option(title,key));
    fields.category.add(new Option("선택하세요",""));
    for (const option of Array.from(filter.options).slice(1)) fields.category.add(option.cloneNode(true));
    $("tab-data").querySelector("p").textContent = "공공자료의 위치 정보와 현장 조사를 구분합니다.";
    $("stats-container").insertAdjacentHTML("afterend",
      '<p id="local-warning" hidden>브라우저 기록을 읽지 못했습니다. 기존 기록은 유지됩니다.</p>' +
      '<button id="export-local" class="button" disabled>내 임시 기록 내보내기</button>');
    $("export-local").onclick = () => {
      const drafts = load();
      const regions=zones(graph());
      if (!drafts.length && !regions.length) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify({version:2,drafts,regions},null,2)],{type:"application/json"}));
      link.download = "bfm-local-drafts.json";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    };

    let point, marker, editing, locked = [];
    const directions = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]};
    const ghost = document.createElement("span");
    ghost.className = "survey-tip";
    ghost.hidden = true;
    container.append(ghost);
    const center = () => {
      ghost.style.left = ghost.style.top = "50%";
    };
    const coarse = matchMedia("(pointer: coarse)");
    function help() {
      center();
      $("pick-help").textContent = coarse.matches ? "지도를 움직여 핀 끝을 맞추세요." :
        "지도를 클릭하거나 방향키로 움직여 중앙을 선택하세요.";
    }
    coarse.addEventListener("change",help);
    function endPicking() {
      picker.hidden = ghost.hidden = true;
      container.classList.remove("picking");
      container.removeAttribute("aria-describedby");
      container.querySelector(".leaflet-marker-pane").inert = false;
      for (const control of locked) control.disabled = false;
      locked = [];
    }
    function cancel() {
      if (picker.hidden && !dialog.open) return;
      dialog.close();
      marker?.remove();
      marker = null;
      point = null;
      endPicking();
      editing=null;
      form.reset();
    }
    function pick() {
      dialog.close();
      marker?.remove();
      // 위치를 다시 고르는 동안 상단 메뉴가 작성 중인 내용을 초기화하지 않도록 한다.
      if (point) {
        locked = document.querySelectorAll("#search-panel :is(input,select,button):enabled, #btn-sheet-toggle:enabled");
        for (const control of locked) control.disabled = true;
      }
      picker.hidden = ghost.hidden = false;
      container.classList.add("picking");
      container.querySelector(".leaflet-marker-pane").inert = true;
      help();
      container.setAttribute("aria-describedby","pick-help");
      $("pick-help").textContent += coarse.matches ? "" : " Enter로 선택, Esc로 취소.";
      container.focus({preventScroll:true});
    }
    function choose(position) {
      if (picker.hidden) return;
      map.stop();
      const chosen = position ?? map.getCenter();
      point = Math.abs(chosen.lng)>180 ? chosen.wrap() : chosen;
      if (Math.abs(point.lat)>90) return;
      endPicking();
      marker = L.marker(point,{interactive:false,keyboard:false,
        icon:L.divIcon({className:"survey-tip",iconSize:[32,42],iconAnchor:[16,42]})}).addTo(map);
      $("point").textContent = point.lat.toFixed(6) + ", " + point.lng.toFixed(6);
      $("save-error").textContent = "";
      $("survey-title").textContent=editing?"내 기록 수정":"② 상세정보 입력";
      updateEdges();
      dialog.showModal();
      validate();
    }
    // Only explicit segment confirmation blocks a path. The 12 m range only limits suggestions.
    const edgeSelect=$("edge-select");
    function updateEdges() {
      $("edge-box").hidden=!BFMRun.isBlock(fields.category.value);
      edgeSelect.replaceChildren(new Option("구간 미지정 · 차단하지 않음",""));
      if ($("edge-box").hidden) return;
      for (const [i,e] of graph().nearby(point).entries()) {
        const type=({sidewalk:"보도",crossing:"횡단보도",road:"일반도로",path:"보행로"})[e.kind];
        edgeSelect.add(new Option((i+1)+". "+type+" · 핀에서 "+e.gap.toFixed(1)+"m · "+e.length.toFixed(0)+"m 구간",e.id));
      }
      if (editing?.edgeId && point.lat===editing.lat && point.lng===editing.lng && graph().edges.has(editing.edgeId))
        edgeSelect.value=editing.edgeId;
      preview();
    }
    function preview() {
      const svg=$("edge-preview"), g=graph();
      const xy=id=>{
        const [lat,lng]=g.points[id];
        return [140+(lng-point.lng)*91200*3,56-(lat-point.lat)*111195*3];
      };
      const line=(e,active)=>{
        const [x,y]=xy(e.a),[u,v]=xy(e.b);
        return '<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+(active?"#aa3015":"#688077")+'" stroke-width="'+(active?6:2)+'"/>';
      };
      const selected=g.edges.get(edgeSelect.value);
      svg.innerHTML=[...g.edges.values()].map(e=>line(e,false)).join("")+
        (selected?line(selected,true):"")+'<circle cx="140" cy="56" r="5" stroke="white" fill="#162839"/>';
    }
    fields.category.onchange=updateEdges;
    edgeSelect.onchange=preview;
    function edit(n) {
      cancel();
      editing=n;
      fields.titleText.value=n.name;
      fields.category.value=n.category;
      fields.progress.value=n.progress;
      fields.note.value=n.note;
      picker.hidden=false;
      choose(L.latLng(n.lat,n.lng));
    }
    async function remove(n) {
      if (!await confirmDelete(n.name)) return;
      try {
        const rows=read();
        if (JSON.stringify(rows.find(row=>row.id===n.id))!==JSON.stringify(n)) throw Error();
        localStorage.setItem(key,JSON.stringify(rows.filter(row=>row.id!==n.id)));
      } catch { return toast("삭제하지 못했습니다.",true); }
      saved(null,n.id);
    }
    function validate() {
      $("save-local").disabled = !fields.titleText.value.trim() || !fields.category.value || !point;
    }
    add.onclick = () => { zoneMode.cancel(); cancel(); prepare(); pick(); };
    $("repick").onclick = pick;
    $("pick-here").onclick = () => choose();
    $("pick-here").onfocus = center;
    $("pick-cancel").onclick = $("survey-cancel").onclick = () => { cancel(); add.focus(); };
    document.addEventListener("keydown",e=>{
      if (picker.hidden && !dialog.open) return;
      if (e.key==="Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel();
        add.focus();
      } else if (!picker.hidden && (e.target === container || e.target === document.body)) {
        center();
        if (e.key==="Enter" && !e.repeat) {
          e.preventDefault();
          e.stopImmediatePropagation();
          choose();
        } else if (Object.hasOwn(directions,e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) {
          // Enter를 바로 눌러도 방향키 한 번의 이동을 끝까지 반영한다.
          e.preventDefault();
          e.stopImmediatePropagation();
          container.focus({preventScroll:true});
          const step = map.options.keyboardPanDelta * (e.shiftKey ? 3 : 1);
          map.stop();
          map.panBy(directions[e.key].map(v => v * step), {animate:false});
        }
      }
    },true);
    container.addEventListener("pointermove",e=>{
      if (picker.hidden || coarse.matches || e.pointerType!=="mouse" || e.buttons) return;
      const p = map.mouseEventToContainerPoint(e);
      ghost.style.left = p.x+"px";
      ghost.style.top = p.y+"px";
    });
    container.addEventListener("pointerleave",center);
    map.on("movestart",center);
    map.on("click",e=>{
      if (!picker.hidden && !coarse.matches && e.originalEvent.pointerType!=="touch" &&
          !e.originalEvent.sourceCapabilities?.firesTouchEvents) choose(e.latlng);
    });
    form.oninput = validate;
    form.onsubmit = e=>{
      e.preventDefault();
      if (!dialog.open || !point || $("save-local").disabled) return;
      const draft = {id:editing?.id ?? -Date.now(),edgeId:edgeSelect.value||undefined,lat:point.lat,lng:point.lng,name:fields.titleText.value.trim(),
        category:fields.category.value,progress:fields.progress.value,note:fields.note.value.trim()};
      let record;
      try {
        const drafts = read();
        const index=drafts.findIndex(n=>n.id===draft.id);
        if (editing) {
          if (index<0 || JSON.stringify(drafts[index])!==JSON.stringify(editing)) throw Error();
          drafts[index]=draft;
        } else {
          if (index>=0) throw Error();
          drafts.push(draft);
        }
        localStorage.setItem(key,JSON.stringify(drafts));
        record = read().find(row=>row.id===draft.id);
      } catch {
        $("save-error").textContent = "임시 저장 실패. 브라우저 저장 권한과 남은 공간을 확인하세요.";
        return;
      }
      cancel();
      saved(record);
    };
    const zoneMode=zoneEditor(map,graph,changedZones,confirmDelete,toast);
    return {cancel:()=>{cancel(); zoneMode.cancel();},edit,remove,bindZones:zoneMode.bind};
  }
  const zoneKey="bfm.local-zones.v1";
  function zones(g) {
    const list=JSON.parse(localStorage.getItem(zoneKey)||"[]");
    if (!Array.isArray(list) || new Set(list.map(z=>z.id)).size!==list.length) throw Error("구역 오류");
    return list.map(({id,name,paths})=>{
      if (!Number.isSafeInteger(id) || id>=0 || typeof name!=="string" || !name.trim()) throw Error("구역 오류");
      BFMPublic.ring(paths,g);
      return {id,name,paths,local:true};
    });
  }
  function zoneEditor(map,graph,changed,confirmDelete,toast) {
    const points=[], hint=$("zone-help"), actions=$("zone-actions"), begin=$("zone-begin");
    const layer=L.layerGroup().addTo(map);
    $("local-zones").hidden=false;
    function draw() {
      layer.clearLayers();
      for (const p of points) L.circleMarker(p,{radius:5,color:"#b03c18",interactive:false}).addTo(layer);
      L.polygon(points,{color:"#b03c18",interactive:false}).addTo(layer);
      hint.textContent="클릭 또는 지도에서 방향키 이동 후 Enter · Tab 복귀 · Esc 취소 · "+points.length+" / 250 · 이 브라우저에만 저장";
      $("zone-save").disabled=points.length<3;
    }
    function cancel() {
      if (actions.hidden) return;
      layer.clearLayers();
      points.length=0;
      map.getContainer().classList.remove("pick-zone");
      begin.hidden=false;
      actions.hidden=true;
      $("zone-title").value="";
      hint.textContent="이 브라우저에서만 적용됩니다.";
    }
    begin.onclick=()=>{
      if (!graph()) return;
      begin.hidden=true;
      actions.hidden=false;
      map.getContainer().classList.add("pick-zone");
      draw();
      $("zone-title").focus();
    };
    $("zone-map").onclick=()=>map.getContainer().focus({preventScroll:true});
    map.on("click centerpick",e=>{
      if (actions.hidden || points.length>=250) return;
      if (!graph().contains(e.latlng.lat,e.latlng.lng)) return toast("보행망 범위 밖입니다.",true);
      points.push(e.latlng);
      draw();
    });
    $("zone-undo").onclick=()=>{points.pop();draw();};
    function exitZone() {
      cancel();
      $("btn-sheet-toggle").getAttribute("aria-expanded")==="true" ? begin.focus() : $("btn-sheet-toggle").focus();
    }
    $("zone-cancel").onclick=exitZone;
    document.addEventListener("keydown",e=>{
      if(!actions.hidden && e.key==="Escape" && !document.querySelector("dialog[open],.modal-overlay:not([hidden]),.more-menu[open]")) exitZone();
    });
    function store(list) {
      localStorage.setItem(zoneKey,JSON.stringify(list));
      cancel();
      changed(list);
      begin.focus();
    }
    $("zone-save").onclick=()=>{
      const name=$("zone-title").value.trim();
      if (!name) return $("zone-title").focus();
      const paths=points.map(p=>[p.lng,p.lat]);
      try {
        BFMPublic.ring(paths,graph());
        store([...zones(graph()),{id:-Date.now(),name,paths,local:true}]);
      } catch { toast("저장 실패 · 중복점, 경계 교차 또는 저장 공간을 확인하세요.",true); }
    };
    function bind(list) {
      for (const z of list.filter(z=>z.local)) {
        const button=label($("polygon-list-container").querySelector('[data-zone="'+z.id+'"]').parentElement,"button","삭제");
        button.className="button button-danger";
        button.onclick=async()=>{
          if (!await confirmDelete(z.name)) return;
          try { store(zones(graph()).filter(row=>row.id!==z.id)); }
          catch { toast("구역 삭제 실패",true); }
        };
      }
    }
    return {cancel,bind};
  }
  return {load,zones,detail,stats,create};
})();
