/* 웹 지도 화면: API 통신, Leaflet 표시, 탭·모달·목록 상호작용을 담당한다. */
document.addEventListener("DOMContentLoaded", () => {
  const category = {
    building: ["건축물", "#3b82f6", "🏢"],
    stairs: ["계단", "#64748b", "🪜"],
    ramp: ["경사로", "#f97316", "♿"],
    elevator: ["엘리베이터", "#10b981", "🛗"],
    transport: ["교통", "#8b5cf6", "🚌"],
    toilet: ["화장실", "#06b6d4", "🚻"],
    obstacle: ["장애물", "#ef4444", "⚠️"],
    other: ["기타", "#64748b", "📌"],
  };
  const ids = [
    "map-status",
    "route-float",
    "sidebar",
    "btn-sheet-toggle",
    "btn-my-location",
    "btn-info-open",
    "btn-info-close",
    "global-search",
    "input-start",
    "input-end",
    "autocomplete-list-start",
    "autocomplete-list-end",
    "btn-swap-route",
    "search-wheelchair-mode",
    "btn-search",
    "btn-clear-path",
    "filter-category",
    "coord-list",
    "btn-draw-polygon",
    "btn-undo-polygon",
    "btn-reset-polygon",
    "btn-finish-polygon",
    "btn-cancel-polygon",
    "polygon-hint",
    "polygon-name",
    "polygon-name-wrap",
    "polygon-list-container",
    "stats-container",
    "import-file",
    "import-result",
    "recent-changes",
    "node-modal",
    "info-modal",
    "node-form",
    "node-name",
    "node-category",
    "node-image",
    "attr-wheelchair",
    "attr-braille",
    "attr-toilet",
    "verification-status",
    "verified-at",
    "source-note",
    "btn-modal-cancel",
    "btn-modal-secondary",
    "node-modal-title",
    "legend",
    "toast",
  ];
  const els = Object.fromEntries(
    ids.map((id) => [id.replaceAll("-", "_"), document.getElementById(id)]),
  );
  const $ = (id) => document.getElementById(id);
  const registrationSubmit = BFMRegistration.createSubmissionGate();
  const polygonSubmit = BFMRegistration.createSubmissionGate();
  const icon = (name) => `<img class="ui-icon" src="assets/icons/${name}.svg" alt="" />`;
  const state = {
    endpoints: { start: null, end: null },
    selectedId: null,
    selectionOrigin: null,
    query: "",
    dataLoaded: false,
    dataError: "",
    revisionUnavailable: false,
    markers: new Map(),
    preview: null,
    routeRequest: 0,
    nodes: [],
    polygons: [],
    markerLayer: L.featureGroup(),
    polygonLayer: L.layerGroup(),
    routeLayer: null,
    temporaryLayer: null,
    drawing: false,
    editingPolygonId: null,
    points: [],
    selectedLatLng: null,
    filter: "all",
    tilesReady: false,
    loadingTiles: false,
    dataRequest: 0,
  };
  const mobile = matchMedia("(max-width: 740px)");
  let reveal;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const dataSource = BFMDataSource;
  const { catalog } = dataSource;
  let survey;
  if (catalog) category.kerb = ["높은 턱", "#ac4527", "🧱"];
  if(catalog) Object.assign(category,{medical:["의료·약국","#3b82f6","🏥"],park:["공원","#456431","🌳"],public:["공공시설","#3b82f6","🏛️"]});
  if (catalog) category.school = ["학교", "#456431", "🏫"];
  const titleOf = node => node.stop ? node.name + " · 정류소 " + node.stop + " · 방향 미확인" : node.name;
  const defaultCenter = dataSource.isSites ? [34.8916, 128.6433] : [34.8910419, 128.6415761];
  const map = L.map("map", {
    zoomControl: true,
    zoomSnap: dataSource.isSites ? 1 : 0.25,
    inertia: !reducedMotion.matches,
    fadeAnimation: !reducedMotion.matches,
    zoomAnimation: !reducedMotion.matches,
  }).setView(defaultCenter, 16);
  reducedMotion.addEventListener?.("change",()=>{map.options.inertia=!reducedMotion.matches;});
  map.zoomControl.setPosition("topright");
  L.control.scale({ position: "bottomright", imperial: false, maxWidth: 78 }).addTo(map);
  map.zoomControl.getContainer().querySelector(".leaflet-control-zoom-in").setAttribute("aria-label", "지도 확대");
  map.zoomControl.getContainer().querySelector(".leaflet-control-zoom-out").setAttribute("aria-label", "지도 축소");
  const mapElement = map.getContainer();
  // Leaflet emits moveend after its inertial pan. Never invalidate glass per frame.
  if(catalog) {
    const root=document.documentElement;
    let dragging=false,zoom=false,watchdog;
    function syncGlass(){
      root.classList.toggle("bfm-panning",dragging||zoom);
      clearTimeout(watchdog);
      if(dragging||zoom) watchdog=setTimeout(restore,30000);
    }
    function restore(){dragging=zoom=false;syncGlass();}
    map.on("dragstart",()=>{dragging=true;syncGlass();});
    map.on("moveend",()=>{dragging=false;syncGlass();});
    map.on("zoomstart",()=>{zoom=true;syncGlass();});
    map.on("zoomend",()=>{zoom=false;syncGlass();});
    map.on("unload",restore);
    for(const event of ["blur","pagehide","touchcancel","pointercancel"])
      window.addEventListener(event,restore,true);
    document.addEventListener("visibilitychange",()=>{if(document.hidden) restore();});
  }
  // 축소 상태에서는 긴 구역 이름 대신 경고 기호를 남겨 장소 핀을 가리지 않는다.
  function updateZoneLabels() {
    mapElement.classList.toggle("dense-pins", map.getZoom() < 15.75);
    const compact = map.getZoom() < 16.75;
    if (mapElement.classList.contains("compact-zones") === compact) return;
    mapElement.classList.toggle("compact-zones", compact);
    state.polygonLayer.eachLayer(layer => layer.getTooltip()?.update());
  }
  map.on("zoomend", updateZoneLabels);
  updateZoneLabels();
  const searchPanel = $("search-panel");
  const mapActions = $("map-actions");

  function syncOverlayPosition() {
    const mapBounds = mapElement.getBoundingClientRect();
    const styles = document.body.style;
    const searchBottom = searchPanel.getBoundingClientRect().bottom;
    styles.setProperty("--map-search-bottom", Math.round(searchBottom) + "px");
    const actionsBottom = mapActions.getBoundingClientRect().bottom;
    const panelTop = els.sidebar.dataset.size === "open" ? els.sidebar.offsetTop : mapBounds.bottom;
    const mobileOffset = mobile.matches ? Math.max(0, mapBounds.bottom - panelTop + 6) : 0;
    styles.setProperty("--map-bottom", mobileOffset + "px");
    styles.setProperty("--zoom-top", Math.round(actionsBottom - mapBounds.top + 8) + "px");
  }

  const overlayObserver = new ResizeObserver(syncOverlayPosition);
  for (const element of [mapElement, searchPanel, mapActions, els.sidebar]) {
    overlayObserver.observe(element);
  }
  state.markerLayer.addTo(map);
  const endpointLayer=L.featureGroup().addTo(map);
  let routeIds=[];
  function setRoutePins(ids) {
    if (!ids.length && !routeIds.length) return;
    const changed=new Set([...routeIds,...ids.map(Number)]);
    routeIds=ids.map(Number);
    renderPins(changed);
  }
  state.polygonLayer.addTo(map);
  const text = (value) => {
    const element = document.createElement("span");
    element.textContent = value ?? "";
    return element.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  };
  const statuses = {
    verified: ["✓", "검토됨"],
    needs_update: ["!", "업데이트 필요"],
    not_reviewed: ["?", "검토 필요"],
  };
  const classForStatus = (status) =>
    Object.hasOwn(statuses, status) ? status : "not_reviewed";
  const labelForStatus = (status) => statuses[classForStatus(status)][1];
  const statusMark = (status) => {
    const key = classForStatus(status);
    return '<span class="status-symbol ' + key + '" aria-hidden="true">' + statuses[key][0] + '</span>';
  };
  const statusBadge = (status) => '<span class="status-pill">' + statusMark(status) + labelForStatus(status) + '</span>';
  const formatDate = (value) => {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "UTC" }).format(date)
      : "";
  };
  const normalizeSearch=value=>value.toLocaleLowerCase("ko-KR").replace(/\s+/gu,"");
  const visiblePlaces = () => state.nodes.filter(node =>
    (state.filter === "all" || node.category === state.filter) &&
    normalizeSearch(catalog ? [node.name,node.stop,node.area,node.address,node.ref,node.nearby?.match(/\((.+?)\)/)?.[1]].join(" ") :
      dataSource.isSites ? node.name : "거제시 수월동 " + node.name).includes(state.query)
  ).sort((a,b)=>Number(b.stop===state.query)-Number(a.stop===state.query));
  const api = BFMApi.request;
  const toast = (message, isError = false) => {
    els.toast.textContent = message;
    els.toast.className = `show${isError ? " error" : ""}`;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      els.toast.className = "";
    }, 3600);
  };
  const setMapStatus = (message = "") => {
    els.map_status.textContent = message;
    els.map_status.hidden = !message;
  };
  const walking = dataSource.isSites ? null : BFMGuide.create({ map, fitVisible, setRoutePins, getData: () => state });
  // One focusable button travels between two layout slots. CSS transitions
  // reverse from the current frame, including when the user changes direction.
  const explorer = document.querySelector(".explorer");
  const toggle = els.btn_sheet_toggle;
  const slots = { open: $("open-slot"), closed: $("folded-slot") };
  const rail = [...document.querySelectorAll(".search-heading .filter-wrap,.header-tools .glass")];
  let moving=[];
  const activate = (id) => {
    survey?.cancel();
    if (id !== "tab-route") walking?.leave();
    closeMenus();
    document.querySelectorAll('.tab').forEach(tab => {
      const active = tab.dataset.tab === id;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('.tab-content').forEach(panel => {
      panel.classList.toggle('active', panel.id === id);
      panel.hidden = panel.id !== id;
    });
    setSheetSize("open");
    if (id==="tab-route") walking?.resume();
  };
  function viewPadding() {
    const frame = mapElement.getBoundingClientRect();
    const panel = els.sidebar.getBoundingClientRect();
    const actions = mapActions.getBoundingClientRect();
    const narrow = mobile.matches;
    const expanded = els.sidebar.dataset.size === "open";
    const left = narrow ? 50 : expanded ? panel.right - frame.left + 50 : 48;
    const compact=narrow && expanded && frame.height<=600 && frame.width>=620 && mapElement.classList.contains("show-walk");
    const top = (compact?searchPanel.getBoundingClientRect().bottom:actions.bottom) - frame.top + 44;
    const right = compact ? 160 : narrow ? 50 : 72;
    const routing=mapElement.classList.contains("show-walk");
    const bottom = narrow && expanded ? frame.bottom - els.sidebar.offsetTop + (compact?24:routing?58:38)
      : routing && !expanded ? $("route-line-label").offsetHeight+80 : 42;
    // Keep the fitting rectangle usable when the viewport is short or enlarged.
    const scaleX = Math.min(1, Math.max(0, frame.width - 56) / (left + right));
    const scaleY = Math.min(1, Math.max(0, frame.height - (compact?24:56)) / (top + bottom));
    return {
      paddingTopLeft: [left * scaleX, top * scaleY],
      paddingBottomRight: [right * scaleX, bottom * scaleY],
    };
  }

  // Center the target in the visible map, excluding the sheet and tools.
  if (catalog) {
    const cursor=$("map-cursor");
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const selecting=()=>mapElement.matches(".pick-zone,.pick-route");
    function target() {
      cursor.hidden=document.activeElement!==mapElement || !selecting();
      if (cursor.hidden) return;
      const {paddingTopLeft:a,paddingBottomRight:b}=viewPadding();
      const xy=map.getSize().add(a).subtract(b).divideBy(2).round();
      if(mobile.matches && els.sidebar.dataset.size==="open") {
        const top=searchPanel.getBoundingClientRect().bottom;
        xy.y=Math.round((top+els.sidebar.offsetTop)/2);
        if(xy.y<mapActions.getBoundingClientRect().bottom+12) xy.x=Math.round(map.getSize().x/4);
      }
      cursor.style.left=xy.x+"px";
      cursor.style.top=xy.y+"px";
      const p=map.containerPointToLatLng(xy);
      cursor.textContent="방향키 이동 · Enter 선택 · Esc 취소 · "+p.lat.toFixed(5)+", "+p.lng.toFixed(5);
      return p;
    }
    mapElement.setAttribute("aria-describedby","map-cursor");
    mapElement.addEventListener("focus",target);
    mapElement.addEventListener("blur",()=>cursor.hidden=true);
    new MutationObserver(target).observe(mapElement,{attributes:true,attributeFilter:["class"]});
    map.on("moveend resize",target);
    new ResizeObserver(target).observe(els.sidebar);
    mapElement.addEventListener("keydown",e=>{
      if(e.target!==mapElement || !selecting() || e.altKey || e.ctrlKey || e.metaKey) return;
      if(e.key==="Tab" && mapElement.classList.contains("pick-zone")) {
        e.preventDefault();
        setSheetSize("open");
        $("zone-map").focus();
        return;
      }
      if(e.key!=="Enter" && !Object.hasOwn(directions,e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      map.stop();
      if(e.key!=="Enter") map.panBy(directions[e.key].map(v=>v*(e.shiftKey?64:8)),{animate:false});
      else if(!e.repeat) map.fire("centerpick",{latlng:target()});
    });
  }

  // Leaflet ignores a new zoom while the previous one is animating.
  // Apply only the latest requested bounds once the map is ready.
  let zooming = false, pendingFit;
  map.on("zoomstart", () => { zooming = true; });
  map.on("zoomend", () => {
    zooming = false;
    const fit = pendingFit;
    pendingFit = null;
    fit?.();
  });
  function fitVisible(bounds, animate = !reducedMotion.matches) {
    pendingFit = null;
    if (!bounds.isValid()) return;
    if (zooming) {
      const fit = () => fitVisible(bounds, false);
      pendingFit = fit;
      return () => { if (pendingFit === fit) pendingFit = null; };
    }
    map.fitBounds(bounds, { ...viewPadding(), maxZoom: catalog ? 19 : 18, animate });
  }
  function clearRoute() {
    state.routeRequest++;
    if (state.routeLayer) map.removeLayer(state.routeLayer);
    state.routeLayer = null;
    els.route_float.hidden = true;
    els.btn_search.textContent = '경로 찾기';
  }
  function updateRouteState() {
    const count = Object.values(state.endpoints).filter(Boolean).length;
    $('route-progress').textContent = `${count} / 2`;
    els.btn_search.disabled = count !== 2;
    if (count) $('route-workflow').open = true;
  }
  function setEndpoint(kind, place) {
    if (!place) return;
    if (walking) {
      activate("tab-route");
      walking.choose(kind, place);
      return;
    }
    clearRoute();
    state.endpoints[kind] = place;
    els[`input_${kind}`].value = state.endpoints[kind].name;
    activate("tab-route");
    updateRouteState();
    toast(kind === "start" ? "출발지를 지정했습니다." : "도착지를 지정했습니다.");
    const other = kind === "start" ? "end" : "start";
    const next = state.endpoints[other] ? els.btn_search : els["input_" + other];
    next.focus();
  }

  function syncSelection() {
    for (const [id, marker] of state.markers) {
      const selected = id === state.selectedId;
      marker.getElement()?.classList.toggle("selected-marker", selected);
      marker.setZIndexOffset(routeIds.includes(id) ? 2000 : selected ? 1000 : 0);
    }
    for (const row of els.coord_list.querySelectorAll("[data-focus]")) {
      const selected = Number(row.dataset.focus) === state.selectedId;
      row.closest(".item-card").classList.toggle("selected", selected);
      if (selected) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    }
  }

  function renderSelection(place) {
    const selected = $("selected-place");
    if (catalog) {
      selected.hidden = false;
      LocalSurvey.detail(selected, place, () => closeSelection(true), () => {
        if (mobile.matches) setSheetSize("closed");
        fitVisible(L.latLngBounds([[place.lat, place.lng]]), false);
        state.markers.get(place.id)?.getElement()?.focus({preventScroll:true});
      }, survey.edit, survey.remove, setEndpoint, state.field);
      return;
    }
    const access = [
      ["휠체어 접근", "wheelchair"],
      ["점자 블록", "braille"],
      ["장애인 화장실", "toilet"],
    ];
    const verified = place.verificationStatus === "verified";
    const attrs = access.map(([label, key]) => {
      const recorded = place.attributes?.[key] === true;
      const value = recorded ? (verified ? "기록 있음" : "기록 있음 · 재확인 필요") : "미확인";
      return '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>';
    }).join("");
    selected.hidden = false;
    selected.innerHTML = [
      '<div class="selection-top"><h2 id="selection-title" tabindex="-1">' + text(place.name) + '</h2>' +
        '<button id="selection-close" class="button button-secondary" type="button">목록으로</button></div>',
      '<div class="selection-meta">' + statusBadge(place.verificationStatus) + '<span>' + text(category[place.category]?.[0] || "기타") + '</span></div>',
      '<h3>접근성 정보</h3><dl class="access-list">' + attrs + '</dl>',
      '<dl class="field-record"><div><dt>확인일</dt><dd>' + text(formatDate(place.verifiedAt) || "미확인") + '</dd></div>',
      '<div><dt>확인 메모</dt><dd>' + text(place.sourceNote?.trim() || "정보 없음") + '</dd></div></dl>',
      '<div class="button-row"><button class="button button-secondary" type="button" id="selection-view">지도에서 보기</button><button class="button button-secondary" type="button" id="selection-edit" data-operator-only>장소 수정</button></div>',
      '<div class="button-row"><button class="button button-secondary" type="button" id="selection-start">출발지로 설정</button><button class="button button-secondary" type="button" id="selection-end">도착지로 설정</button></div>',
    ].join("");
    $("selection-close").onclick = () => closeSelection(true);
    $("selection-view").onclick = () => {
      if (mobile.matches) setSheetSize("closed");
      fitVisible(L.latLngBounds([[place.lat, place.lng]]), false);
      state.markers.get(place.id)?.getElement()?.focus({ preventScroll: true });
    };
    $("selection-edit").onclick = () => openNode(place);
    $("selection-start").onclick = () => setEndpoint("start", place);
    $("selection-end").onclick = () => setEndpoint("end", place);
  }

  function selectPlace(place, origin) {
    state.selectedId = place.id;
    state.selectionOrigin = origin;
    activate("tab-list");
    renderSelection(place);
    syncSelection();
    fitVisible(L.latLngBounds([[place.lat, place.lng]]));
    $("tab-list").scrollTop = 0;
    $("selection-title").focus({ preventScroll: true });
  }

  function closeSelection(restore = false) {
    const id = state.selectedId;
    const origin = state.selectionOrigin;
    state.selectedId = null;
    state.selectionOrigin = null;
    $("selected-place").hidden = true;
    syncSelection();
    if (restore) {
      const row = els.coord_list.querySelector('[data-focus="' + id + '"]');
      const target = origin?.isConnected && origin.getClientRects().length ? origin
        : state.markers.get(id)?.getElement() || row || $("result-heading");
      target.focus();
    }
  }

  function closeMenus(restore = false) {
    document.querySelectorAll('.more-menu[open]').forEach(menu => { menu.open = false; if (restore) menu.querySelector('summary').focus(); });
  }
  function confirmDelete(name) {
    return new Promise(resolve => {
      const dialog = $('delete-dialog');
      $('delete-message').textContent = `‘${name}’ 항목을 삭제합니다.`;
      dialog.returnValue = 'cancel';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'delete'), {once:true});
      dialog.showModal();
    });
  }
  const markerIcon = (node) => L.divIcon({
    className: "bfm-marker",
    html: '<span class="drop" aria-hidden="true"><span>' +
      (Object.hasOwn(category, node.category) ? category[node.category][2] : category.other[2]) + '</span></span>',
    iconSize: [44, 44],
    iconAnchor: [22, 44],
  });

  function renderPins(changed=null) {
    const focused=document.activeElement?.dataset.placeId;
    if(changed) {
      for(const id of changed) {
        const old=state.markers.get(id);
        if(!old) continue;
        state.markerLayer.removeLayer(old);
        endpointLayer.removeLayer(old);
        state.markers.delete(id);
      }
    } else {
      state.markerLayer.clearLayers();
      endpointLayer.clearLayers();
      state.markers.clear();
    }
    const ordinary=visiblePlaces().filter(n=>!routeIds.includes(n.id));
    const endpoints=state.nodes.filter(n=>routeIds.includes(n.id));
    for (const node of [...ordinary,...endpoints]) {
      if(changed && !changed.has(node.id)) continue;
      const role=routeIds.indexOf(node.id);
      const title=(role<0?"":role===0?"출발 장소 · ":"목적 장소 · ")+titleOf(node);
      const marker = L.marker([node.lat, node.lng], {
        icon: markerIcon(node), title, alt: title,
        bubblingMouseEvents: true, autoPanOnFocus: false,
      });
      marker.on("click", (event) => {
        if (state.drawing) return;
        L.DomEvent.stopPropagation(event);
        selectPlace(node, marker.getElement());
      });
      state.markers.set(node.id, marker);
      (role<0?state.markerLayer:endpointLayer).addLayer(marker);
      const pin = marker.getElement();
      if (pin) {
        pin.dataset.placeId = String(node.id);
        pin.classList.toggle("route-pin",role>=0);
        pin.addEventListener("keydown", (event) => {
          if (state.drawing || event.repeat || !["Enter", " "].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          selectPlace(node, pin);
        });
        pin.setAttribute("aria-label", title + " · " + (category[node.category]?.[0] || "기타") + " · 상세 보기");
        pin.addEventListener("focus", () => {
          if (pin.matches(":focus-visible")) map.panInside(marker.getLatLng(), {
            ...viewPadding(),
            animate: !reducedMotion.matches,
          });
        });
      }
    }
    syncSelection();
    if(focused) (state.markers.get(Number(focused))?.getElement() || mapElement).focus({preventScroll:true});
  }
  function renderMap() {
    renderPins();
    state.polygonLayer.clearLayers();
    state.polygons.filter((polygon) => polygon.id !== state.editingPolygonId).forEach((polygon) =>
      state.polygonLayer.addLayer(
        // 저장·GeoJSON 좌표는 [경도, 위도]이고 Leaflet만 [위도, 경도]를 사용한다.
        L.polygon(
          polygon.paths.map(([lng, lat]) => [lat, lng]),
          {
            color: "#9b263d",
            fillColor: "#cf5369",
            fillOpacity: 0.16,
            weight: 3,
            dashArray: "8 5",
          },
        ).bindTooltip(`⚠ <span>${text(polygon.name)}</span>`, {permanent:true, direction:"center", className:"zone-label"}),
      ),
    );
  }
  function renderList() {
    const list = visiblePlaces();
    $("result-heading").textContent = state.query ? "검색 결과" : catalog ? "고현동·수양동 장소" : dataSource.isSites ? "등록 장소" : "수월동 등록 장소";
    $("result-count").textContent = state.dataLoaded ? list.length.toLocaleString("ko-KR") + "곳" : "";
    els.coord_list.innerHTML = list.map(node => {
      const name = text(node.name);
      if (catalog) return '<article class="item-card"><button type="button" class="place-body" data-focus="' +
        node.id + '" aria-controls="selected-place"><strong>' + name + '</strong><span class="place-meta">' +
        text((node.stop?"방향 미확인 · ":"")+(node.nearby || node.address || "구간 지정")) + '</span><span class="status-pill facility-type">' + (node.local ? '내 임시 기록' : node.stop ? '정류소 ' + node.stop : category[node.category][0]) +
        '</span></button></article>';
      const date = formatDate(node.verifiedAt);
      return '<article class="item-card">' +
        '<button type="button" class="place-body" data-focus="' + node.id + '" aria-controls="selected-place">' +
        '<strong>' + name + '</strong><span class="place-meta">' + text(category[node.category]?.[0] || "기타") +
        (date ? ' · ' + text(date) : '') + '</span>' + statusBadge(node.verificationStatus) + '</button>' +
        '<details class="more-menu" data-operator-only><summary aria-label="' + name + ' 더보기" title="' + name + ' 더보기">' + icon("more") + '</summary>' +
        '<div class="menu-items"><button data-edit="' + node.id + '">장소 수정</button>' +
        '<button data-start="' + node.id + '">출발지로 설정</button><button data-end="' + node.id + '">도착지로 설정</button>' +
        '<button class="danger-action" data-delete="' + node.id + '">' + icon("trash") + '삭제</button></div></details></article>';
    }).join("");
    for (const button of els.coord_list.querySelectorAll("[data-focus]")) {
      button.onclick = () => {
        const node = state.nodes.find(item => item.id === Number(button.dataset.focus));
        if (node) selectPlace(node, button);
      };
    }
    els.coord_list.querySelectorAll("[data-edit]").forEach(button => button.onclick = () => {
      closeMenus(true);
      openNode(state.nodes.find(node => node.id === Number(button.dataset.edit)));
    });
    for (const kind of ["start", "end"]) {
      els.coord_list.querySelectorAll("[data-" + kind + "]").forEach(button => button.onclick = () =>
        setEndpoint(kind, state.nodes.find(node => node.id === Number(button.dataset[kind]))));
    }
    els.coord_list.querySelectorAll("[data-delete]").forEach(button => button.onclick = () => deleteNode(Number(button.dataset.delete)));
    wireMenus(els.coord_list);
    syncSelection();
    renderDataStatus(list.length);
  }

  function renderDataStatus(count = visiblePlaces().length) {
    let message = "";
    if (state.dataError || state.revisionUnavailable) {
      message = state.dataLoaded ? "최신 데이터를 불러오지 못했습니다. 마지막으로 불러온 목록을 표시합니다."
        : "장소·위험 구역 데이터를 불러오지 못했습니다.";
    } else if (!state.dataLoaded) {
      message = "등록 장소를 불러오는 중입니다.";
    } else if (!count) {
      message = !state.nodes.length ? "등록된 장소가 없습니다."
        : state.query ? "검색 결과가 없습니다. 장소 이름이나 분류를 바꿔 보세요."
        : "이 분류에 등록된 장소가 없습니다.";
    }
    const status = $("data-status");
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
    $("btn-retry-data").hidden = !state.dataError && !state.revisionUnavailable;
  }

  function wireMenus(root) {
    root.querySelectorAll('.more-menu').forEach(menu => {
      menu.querySelector('summary').addEventListener('click', () => {
        root.querySelectorAll('.more-menu').forEach(other => { if (other !== menu) other.open = false; });
      });
      menu.addEventListener('keydown', event => {
        const buttons = [...menu.querySelectorAll('button')];
        if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
          event.preventDefault(); menu.open = true;
          let index = buttons.indexOf(document.activeElement);
          index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 : (index+(event.key === 'ArrowDown' ? 1 : -1)+buttons.length)%buttons.length;
          buttons[index].focus();
        }
      });
    });
  }
  function renderPolygons() {
    els.polygon_list_container.innerHTML = state.polygons.length
      ? state.polygons.map((polygon) => `
        <article class="item-card">
          <button class="place-body" data-zone="${polygon.id}" aria-label="${text(polygon.name)} 지도에서 보기">
            <strong>${text(polygon.name)}</strong><span class="status-pill danger">⚠ 주의 구역</span>
          </button>
          <details class="more-menu" data-operator-only>
            <summary aria-label="${text(polygon.name)} 더보기">${icon("more")}</summary>
            <div class="menu-items">
              <button data-edit-zone="${polygon.id}">위험 구역 수정</button>
              <button class="danger-action" data-delete-zone="${polygon.id}">${icon("trash")}삭제</button>
            </div>
          </details>
        </article>`).join("")
      : '<p class="empty">등록된 위험 구역이 없습니다.</p>';
    els.polygon_list_container.querySelectorAll('[data-zone]').forEach(button => button.onclick = () => {
      const polygon = state.polygons.find(item => item.id === Number(button.dataset.zone));
      fitVisible(L.latLngBounds(polygon.paths.map(([lng,lat]) => [lat,lng])));
    });
    survey?.bindZones(state.polygons);
    els.polygon_list_container.querySelectorAll("[data-edit-zone]").forEach((button) => {
      button.onclick = () => {
        if (state.drawing) return toast("현재 구역을 저장하거나 취소해 주세요.", true);
        const polygon = state.polygons.find((item) => item.id === Number(button.dataset.editZone));
        if (!polygon) return;
        closeMenus();
        drawMode(true, polygon);
        fitVisible(L.latLngBounds(state.points));
      };
    });
    els.polygon_list_container.querySelectorAll('[data-delete-zone]').forEach(button => button.onclick = () => deletePolygon(Number(button.dataset.deleteZone)));
    wireMenus(els.polygon_list_container);
  }
  function renderStats() {
    if (catalog) return LocalSurvey.stats(els.stats_container, state.nodes, state.polygons);
    const verified = state.nodes.filter(
      (node) => node.verificationStatus === "verified",
    ).length;
    const needsUpdate = state.nodes.filter(
      (node) => node.verificationStatus === "needs_update",
    ).length;
    els.stats_container.innerHTML = [
      [state.nodes.length, "등록 장소"],
      [state.polygons.length, "위험 구역"],
      [verified, "검토됨"],
      [needsUpdate, "업데이트 필요"],
    ]
      .map(
        ([count, label]) =>
          `<div class="stat-tile"><strong>${count}</strong><span>${label}</span></div>`,
      )
      .join("");
    const changes = [
      ...state.nodes.map((node) => ({
        type: "장소",
        name: node.name,
        at: node.updatedAt,
        state: labelForStatus(node.verificationStatus),
      })),
      ...state.polygons.map((polygon) => ({
        type: "위험 구역",
        name: polygon.name,
        at: polygon.updatedAt,
        state: "주의 구역",
      })),
    ]
      .filter(change => formatDate(change.at))
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .slice(0, 3);
    els.recent_changes.innerHTML = changes.length
      ? changes
          .map(
            (change) =>
              `<article><strong>${text(change.name)}</strong><span>${change.type} · ${text(change.state)} · ${text(formatDate(change.at) || "날짜 미확인")}</span></article>`,
          )
          .join("")
      : "<p>아직 변경된 데이터가 없습니다.</p>";
  }
  const renderAll = () => {
    renderMap();
    renderList();
    renderPolygons();
    renderStats();
  };
  function renderLegend() {
    if (catalog) {
      $("info-modal-title").textContent = "2026 컴에듀웹 프로젝트";
      $("project-guide").hidden = false;
      return;
    }
    const legend = Object.entries(statuses).map(([key, [, label]]) => statusMark(key) + label);
    legend.push('<span class="zone-symbol" aria-hidden="true"></span>위험 구역');
    els.legend.innerHTML = legend.map(item => '<div class="legend-item">' + item + '</div>').join("");
  }

  function openNode(node = null) {
    if (registrationSubmit.pending) return;
    state.selectedLatLng = node
      ? L.latLng(node.lat, node.lng)
      : state.selectedLatLng;
    if (!state.selectedLatLng) state.selectedLatLng = map.getCenter();
    map.closePopup();
    $('node-save-error').hidden = true;
    els.node_form.removeAttribute('aria-busy');
    const point = state.selectedLatLng;
    $('node-location-help').textContent = `${node ? '등록된 장소의 정보를 수정합니다.' : state.registrationOrigin === 'toolbar' ? '현재 지도 중심에 등록합니다. 다른 위치는 창을 닫고 지도에서 선택하세요.' : '지도에서 선택한 위치에 등록합니다.'} (${point.lat.toFixed(6)}, ${point.lng.toFixed(6)})`;
    els.node_form.querySelector('details').open = false;
    els.node_form.dataset.editId = node?.id || "";
    els.node_modal_title.textContent = node ? "장소 정보 수정" : "장소 등록";
    els.node_name.value = node?.name || "";
    els.node_category.value = node?.category || "building";
    els.node_image.value = node?.attributes.image || "";
    els.attr_wheelchair.checked = node?.attributes.wheelchair ?? true;
    els.attr_braille.checked = node?.attributes.braille ?? false;
    els.attr_toilet.checked = node?.attributes.toilet ?? false;
    els.verification_status.value = node?.verificationStatus || "not_reviewed";
    els.verified_at.value = node?.verifiedAt
      ? new Date(node.verifiedAt).toISOString().slice(0, 10)
      : "";
    els.source_note.value = node?.sourceNote || "";
    showModal(els.node_modal);
    setTimeout(() => els.node_name.focus(), 0);
  }
  const closeNode = () => {
    if (registrationSubmit.pending) return;
    hideModal(els.node_modal);
    clearPreview();
    state.selectedLatLng = null;
  };
  async function deleteNode(id) {
    const node = state.nodes.find((item) => item.id === id);
    if (!node || !(await confirmDelete(node.name))) return;
    try {
      await api(`/api/nodes/${id}`, { method: "DELETE" });
      toast("장소를 삭제했습니다.");
      await loadData();
    } catch (error) {
      toast(error.message, true);
    }
  }
  async function deletePolygon(id) {
    if (state.drawing) return toast("현재 구역을 저장하거나 취소해 주세요.", true);
    const polygon = state.polygons.find((item) => item.id === id);
    if (!polygon || !(await confirmDelete(polygon.name)))
      return;
    try {
      await api(`/api/polygons/${id}`, { method: "DELETE" });
      toast("위험 구역을 삭제했습니다.");
      await loadData();
    } catch (error) {
      toast(error.message, true);
    }
  }
  function updateTemporary() {
    updateDrawingState();
    if (state.temporaryLayer) map.removeLayer(state.temporaryLayer);
    const pathOptions = {
      color: "#0b625d",
      dashArray: "7 7",
      fillOpacity: 0.14,
      interactive: false,
    };
    if (state.points.length === 1)
      state.temporaryLayer = L.circleMarker(state.points[0], { ...pathOptions, radius: 5 }).addTo(map);
    else if (state.points.length === 2)
      state.temporaryLayer = L.polyline(state.points, pathOptions).addTo(map);
    else if (state.points.length >= 3)
      state.temporaryLayer = L.polygon(state.points, pathOptions).addTo(map);
    else state.temporaryLayer = null;
  }
  function drawMode(enabled, polygon = null) {
    state.drawing = enabled;
    state.editingPolygonId = polygon?.id ?? null;
    state.points = polygon ? polygon.paths.map(([lng, lat]) => L.latLng(lat, lng)) : [];
    if (state.temporaryLayer) map.removeLayer(state.temporaryLayer);
    state.temporaryLayer = null;
    els.polygon_name_wrap.hidden = !enabled;
    els.polygon_hint.hidden = !enabled;
    els.btn_draw_polygon.hidden = enabled;
    els.btn_undo_polygon.hidden = !enabled;
    els.btn_reset_polygon.hidden = !polygon;
    els.btn_finish_polygon.hidden = !enabled;
    els.btn_cancel_polygon.hidden = !enabled;
    if (enabled) {
      els.polygon_name.value = polygon?.name || "";
      els.polygon_name.focus();
    }
    map.getContainer().classList.toggle("crosshair", enabled);
    updateTemporary();
    renderMap();
    if (enabled) clearPreview();
  }
  function updateDrawingState() {
    const count = state.points.length;
    const pending = polygonSubmit.pending;
    els.btn_finish_polygon.disabled = pending || count < 3 || !els.polygon_name.value.trim();
    els.btn_undo_polygon.disabled = pending || count === 0;
    els.btn_reset_polygon.disabled = pending || count === 0;
    els.btn_cancel_polygon.disabled = pending;
    els.polygon_name.disabled = pending;
    els.btn_finish_polygon.textContent = pending ? "저장 중…" : state.editingPolygonId ? "수정 저장" : "저장";
    els.polygon_hint.textContent = count < 3
      ? `점 ${count}개 · 지도에서 ${3 - count}개 이상 더 선택해 주세요.`
      : `점 ${count}개 · 이름을 확인하고 저장해 주세요.`;
    document.querySelectorAll('#drawing-steps li').forEach((item,index) => {
      const active = index === (!state.drawing ? 0 : count < 3 ? 1 : 2);
      item.classList.toggle('active',active);
      if (active) item.setAttribute('aria-current','step'); else item.removeAttribute('aria-current');
    });
  }
  function searchPlace(event) {
    event.preventDefault();
    updateSearch(els.global_search.value);
    focusResults();
  }

  function updateSearch(value) {
    state.query = normalizeSearch(value);
    closeSelection();
    activate("tab-list");
    renderMap();
    renderList();
    $("tab-list").scrollTop = 0;
    fitVisible(state.markerLayer.getBounds());
  }

  function focusResults() {
    (els.coord_list.querySelector("[data-focus]") || $("result-heading")).focus();
  }

  function autocomplete(input, list) {
    const kind = input === els.input_start ? 'start' : 'end';
    input.setAttribute('aria-controls',list.id);
    input.setAttribute('aria-expanded','false');
    input.addEventListener('input', () => {
      clearRoute(); state.endpoints[kind] = null; updateRouteState();
      const query = input.value.trim().toLocaleLowerCase('ko-KR');
      list.innerHTML = '';
      if (query) state.nodes.filter(node => node.name.toLocaleLowerCase('ko-KR').includes(query)).slice(0,8).forEach(node => {
        const button = document.createElement('button');button.type='button';button.textContent=node.name;
        button.onclick=()=>{setEndpoint(kind,node);list.classList.remove('active');input.setAttribute('aria-expanded','false');input.focus();};list.append(button);
      });
      list.classList.toggle('active',!!list.children.length);
      input.setAttribute('aria-expanded',String(!!list.children.length));
    });
    input.addEventListener('keydown',event=>{if(event.key==='ArrowDown' && list.children.length){event.preventDefault();list.firstElementChild.focus();}});
    list.addEventListener('keydown',event=>{
      const buttons=[...list.children],index=buttons.indexOf(document.activeElement);
      if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}
      if(event.key==='Escape' && list.classList.contains('active')){event.stopPropagation();list.classList.remove('active');input.setAttribute('aria-expanded','false');input.focus();}
    });
  }
  async function findRoute() {
    if (!dataSource.isSites) return;
    const {start,end} = state.endpoints;
    if (!start || !end) return toast('출발지와 도착지를 선택해주세요.',true);
    const request = ++state.routeRequest;
    els.btn_search.disabled = true;
    els.btn_search.textContent = "경로 탐색 중…";
    try {
      const route = await api("/api/routes", {
        method: "POST",
        body: JSON.stringify({
          start,
          end,
          accessibleMode: els.search_wheelchair_mode.checked,
        }),
      });
      if (request !== state.routeRequest) return;
      if (state.routeLayer) map.removeLayer(state.routeLayer);
      const color = { caution: "#9b263d", good: "#0a665b", unknown: "#4f5b6a" }[
        route.status
      ];
      state.routeLayer = L.geoJSON(route.geometry, {
        style: { color, weight: 6, opacity: 0.9, dashArray: route.status === "caution" ? "10 6" : null },
      }).addTo(map);
      fitVisible(state.routeLayer.getBounds());
      const title = {
        caution: "⚠ 주의 필요",
        good: "✓ 등록 정보상 양호",
        unknown: "• 정보 부족",
      }[route.status];
      const details = `거리 ${Math.round(route.distance)}m · 예상 ${Math.max(1,Math.ceil(route.duration/60))}분`;
      els.route_float.innerHTML = `<div class="context-heading"><h2>${title}</h2><button class="icon-button" id="close-route" aria-label="경로 결과 닫기" title="경로 결과 닫기">×</button></div><dl class="route-metrics"><div><dt>거리</dt><dd>${Math.round(route.distance).toLocaleString()} m</dd></div><div><dt>예상 시간</dt><dd>약 ${Math.max(1,Math.ceil(route.duration/60))}분</dd></div></dl><p class="route-line"><b>위험 구역</b><span>${route.hazards.length ? route.hazards.map(h=>text(h.name)).join(', ') : '겹치는 등록 구역 없음'}</span></p><p class="route-line"><b>주변 정보</b><span>휠체어 ${route.nearbyAccessibility.wheelchair} · 점자 ${route.nearbyAccessibility.braille} · 화장실 ${route.nearbyAccessibility.toilet}</span></p><p class="route-line"><b>참고 정보</b><span>${route.status==='unknown' ? '판단에 필요한 정보가 부족합니다.' : '등록된 데이터에 한해 검토한 결과입니다.'}</span></p><small>등록 데이터 기반 참고 경로이며 실제 이동 가능성을 보장하지 않습니다.</small><button class="button button-quiet" id="copy-route">경로 요약 복사</button>`;
      $('close-route').onclick = () => { els.route_float.hidden = true; els.btn_search.focus(); };
      $('copy-route').onclick=async()=>{try{await navigator.clipboard.writeText(`${start.name} → ${end.name}\n${details}\n${els.route_float.innerText.replace('경로 요약 복사','')}`);toast('경로 요약을 복사했습니다.');}catch{toast('복사를 지원하지 않는 환경입니다.',true);}};
      els.route_float.hidden = false;
      if (!$("tab-route").hidden && !els.sidebar.matches('[data-size="closed"]')) {
        els.route_float.scrollIntoView({ block: "nearest" });
      }
    } catch (error) {
      toast(error.message, true);
    } finally {
      if (request === state.routeRequest) { updateRouteState(); els.btn_search.textContent = "경로 찾기"; }
    }
  }
  async function importGeoJson(file) {
    const button = $("btn-import");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const result = await BFMApi.importGeoJson(file);
      els.import_result.hidden = false;
      els.import_result.innerHTML = `<summary>가져오기 완료 · 결과 보기</summary><div>추가 ${result.created} · 갱신 ${result.updated} · 건너뜀 ${result.skipped} · 오류 ${result.errors}${result.errorDetails.length ? `<br>${result.errorDetails.map((error) => `${error.index}번: ${text(error.message)}`).join("<br>")}` : ""}</div>`;
      toast("GeoJSON 데이터를 병합했습니다.");
      await loadData();
    } catch (error) {
      els.import_result.hidden = false;
      els.import_result.innerHTML = `<summary>가져오기 실패</summary><p>${text(error.message)}</p>`;
      toast(error.message, true);
    } finally {
      button.disabled = false;
      els.import_file.value = "";
    }
  }
  async function loadTiles() {
    if (state.tilesReady || state.loadingTiles) return;
    state.loadingTiles = true;
    try {
      const tiles = L.tileLayer(await dataSource.tileUrl(), {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' +
          (dataSource.isSites ? ' · <a href="https://routing.openstreetmap.de/about.html">FOSSGIS 경로</a>' : ''),
      });
      let failedTiles = 0;
      let loadedTiles = 0;
      tiles.on("loading", () => { failedTiles = loadedTiles = 0; });
      tiles.on("tileload", () => { loadedTiles++; });
      tiles.on("tileerror", () => {
        failedTiles++;
        setMapStatus("배경 지도를 불러오는 중 오류가 발생했습니다.");
      });
      tiles.on("load", () => {
        if (!failedTiles) setMapStatus();
        else setMapStatus(loadedTiles
          ? "배경 지도 일부를 불러오지 못했습니다."
          : "배경 지도를 불러오지 못했습니다. 장소 목록은 계속 사용할 수 있습니다.");
      });
      tiles.addTo(map);
      state.tilesReady = true;
    } catch {
      setMapStatus("배경 지도 설정을 불러오지 못했습니다.");
    } finally {
      state.loadingTiles = false;
    }
  }

  async function loadData() {
    const request = ++state.dataRequest;
    try {
      const { nodes, polygons, sample, graph, field, coverage } = await dataSource.load();
      if (request !== state.dataRequest) return false;
      $("preview-label").hidden = !sample && !catalog;
      if (catalog) $("add-local").disabled = false;
      const firstLoad = !state.dataLoaded;
      const polygonsChanged = JSON.stringify(polygons) !== JSON.stringify(state.polygons);
      const changed = firstLoad || polygonsChanged || JSON.stringify(nodes) !== JSON.stringify(state.nodes);
      state.dataError = "";
      state.dataLoaded = true;
      const retryFocused = document.activeElement === $("btn-retry-data");
      if (changed) {
        for (const kind of ["start", "end"]) {
          const old = state.endpoints[kind];
          if (!old) continue;
          const fresh = nodes.find(node => node.id === old.id);
          if (JSON.stringify(fresh) !== JSON.stringify(old)) {
            clearRoute();
            state.endpoints[kind] = fresh || null;
            els["input_" + kind].value = fresh?.name || "";
          }
        }
        if (polygonsChanged) clearRoute();
        updateRouteState();
        const active = document.activeElement;
        const rowId = active?.closest(".item-card")?.querySelector("[data-focus]")?.dataset.focus;
        const pinId = active?.dataset.placeId;
        const activeInSelection = $("selected-place").contains(active);
        const oldSelected = state.nodes.find(node => node.id === state.selectedId);
        state.graph = graph;
        state.field = field;
        state.nodes = nodes;
        state.polygons = polygons;
        state.sample = sample;
        walking?.refresh();
        const selected = visiblePlaces().find(node => node.id === state.selectedId);
        if (oldSelected && !selected) closeSelection();
        else if (selected && JSON.stringify(selected) !== JSON.stringify(oldSelected)) {
          renderSelection(selected);
          if (activeInSelection) ($(active.id) || $("selection-title")).focus();
        }
        renderAll();
        if (pinId && !active.isConnected) {
          (state.markers.get(Number(pinId))?.getElement() || map.getContainer()).focus();
        } else if (rowId && !active.isConnected) {
          (els.coord_list.querySelector('[data-focus="' + rowId + '"]') || $("result-heading")).focus();
        } else if (activeInSelection && !selected) {
          $("result-heading").focus();
        }
        if (firstLoad) {
          const bounds = coverage?L.latLngBounds(coverage):state.markerLayer.getBounds();
          if (bounds.isValid()) fitVisible(bounds);
        }
      } else {
        renderDataStatus();
      }
      if (retryFocused && $("btn-retry-data").hidden) $("result-heading").focus();
    } catch (error) {
      if (request !== state.dataRequest) return false;
      state.dataError = error.message;
      renderDataStatus();
      return false;
    } finally {
      if (request === state.dataRequest) loadTiles();
    }
  }
  document
    .querySelectorAll(".tab")
    .forEach((tab) => (tab.onclick = () => activate(tab.dataset.tab)));
  els.filter_category.onchange = () => {
    survey?.cancel();
    state.filter = els.filter_category.value;
    if (!visiblePlaces().some(node => node.id === state.selectedId)) closeSelection();
    renderMap();
    renderList();
    // Filtering the markers must not pan an active comparison out of view.
    if (!mapElement.classList.contains("show-walk")) fitVisible(state.markerLayer.getBounds());
  };
  map.on("click", (event) => {
    if (polygonSubmit.pending) return;
    if (state.drawing) {
      if ($("tab-zone").hidden) activate("tab-zone");
      if (state.points.length >= 500) return toast("꼭짓점은 최대 500개까지 저장할 수 있습니다.", true);
      state.points.push(event.latlng);
      updateTemporary();
      return;
    }
    if (dataSource.isSites) previewPlace(event.latlng);
  });
  els.node_form.onsubmit = async (event) => {
    event.preventDefault();
    await registrationSubmit.run(async () => {
    const submit = els.node_form.querySelector('button[type="submit"]');
    const editId = els.node_form.dataset.editId;
    const point = state.selectedLatLng;
    if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
      $('node-save-error').textContent = '등록 위치를 확인할 수 없습니다. 창을 닫고 지도에서 위치를 다시 선택해 주세요.';
      $('node-save-error').hidden = false;
      return;
    }
    if (!els.node_name.value.trim()) {
      $('node-save-error').textContent = '장소 이름을 입력해 주세요.';
      $('node-save-error').hidden = false;
      els.node_name.focus();
      return;
    }
    const controls = [...els.node_form.querySelectorAll('input, select, textarea, button')];
    const previousDisabled = controls.map(control => control.disabled);
    submit.textContent = '저장 중…';
    els.node_form.setAttribute('aria-busy', 'true');
    $('node-save-error').hidden = true;
    let saved = false;
    try {
      const payload = {
        name: els.node_name.value.trim(),
        category: els.node_category.value,
        color: category[els.node_category.value][1],
        lat: point.lat,
        lng: point.lng,
        verificationStatus: els.verification_status.value,
        verifiedAt: els.verified_at.value || null,
        sourceNote: els.source_note.value,
        attributes: {
          wheelchair: els.attr_wheelchair.checked,
          braille: els.attr_braille.checked,
          toilet: els.attr_toilet.checked,
          image: els.node_image.value.trim(),
        },
      };
      controls.forEach(control => control.disabled = true);
      await api(editId ? `/api/nodes/${editId}` : "/api/nodes", {
        method: editId ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      saved = true;
    } catch (error) {
      $('node-save-error').textContent = `저장하지 못했습니다. ${error.message} 입력한 내용은 유지되며 다시 저장할 수 있습니다.`;
      $('node-save-error').hidden = false;
      toast(error.message, true);
    } finally {
      controls.forEach((control, index) => control.disabled = previousDisabled[index]);
      submit.textContent = '저장하기';
      els.node_form.removeAttribute('aria-busy');
    }
    if (saved) {
      hideModal(els.node_modal);
      clearPreview();
      state.selectedLatLng = null;
      toast(editId ? "장소 정보를 수정했습니다." : "장소를 등록했습니다.");
      await loadData();
    }
    });
  };
  els.btn_modal_cancel.onclick = closeNode;
  els.btn_modal_secondary.onclick = closeNode;
  let modalReturnFocus = null;
  function showModal(modal) {
    modalReturnFocus = document.activeElement;
    modal.hidden = false;
    [...document.body.children].forEach(child => { if (child !== modal && !['SCRIPT','DIALOG'].includes(child.tagName)) child.inert = true; });
    modal.querySelector('input,button')?.focus();
  }
  function hideModal(modal) {
    modal.hidden = true;
    [...document.body.children].forEach(child => child.inert = false);
    if (modalReturnFocus?.isConnected && modalReturnFocus.getClientRects().length) modalReturnFocus.focus();
    else (modal === els.node_modal ? $('btn-add-place') : els.btn_info_open).focus();
  }
  function clearPreview() { if(state.preview) map.removeLayer(state.preview); state.preview=null; }
  function previewPlace(point, { openForm = false } = {}) {
    if (registrationSubmit.pending) return;
    clearPreview();
    const selectedPoint = L.latLng(point.lat, point.lng);
    state.selectedLatLng = selectedPoint;
    state.registrationOrigin = openForm ? 'toolbar' : 'map';
    state.preview=L.marker(selectedPoint,{title:'새 장소 등록 위치',icon:L.divIcon({className:'preview-pin',html:icon('plus'),iconSize:[44,44],iconAnchor:[22,44]})}).addTo(map);
    state.preview.getElement()?.setAttribute('aria-label','새 장소 등록 위치');
    const content = BFMRegistration.createRegistrationPreview({
      document,
      onConfirm: () => {
        state.selectedLatLng = selectedPoint;
        state.registrationOrigin = 'map';
        openNode();
      },
      onCancel: () => { clearPreview(); state.selectedLatLng = null; $('btn-add-place').focus(); },
    });
    L.DomEvent.disableClickPropagation(content);
    if (mobile.matches && !openForm) setSheetSize("closed");
    const { paddingTopLeft, paddingBottomRight } = viewPadding();
    state.preview.bindPopup(content, {
      minWidth: 230,
      autoPanPaddingTopLeft: paddingTopLeft,
      autoPanPaddingBottomRight: paddingBottomRight,
    });
    if (openForm) openNode();
    else state.preview.openPopup();
  }
  $("btn-add-place").onclick = () => {
    if (state.drawing) return toast("현재 구역을 저장하거나 취소해 주세요.", true);
    previewPlace(map.getCenter(), { openForm: true });
  };
  $('btn-import').onclick=()=>els.import_file.click();
  els.polygon_name.oninput=updateDrawingState;
  els.btn_info_open.onclick=()=>{ survey?.cancel(); showModal(els.info_modal); };
  els.btn_info_close.onclick=()=>hideModal(els.info_modal);
  [els.node_modal,els.info_modal].forEach(modal=>modal.addEventListener('click',event=>{if(event.target===modal){if(modal===els.node_modal)closeNode();else hideModal(modal);}}));
  document.addEventListener('click',event=>{if(!event.target.closest('.more-menu'))closeMenus(); if(!event.target.closest('.autocomplete-wrap')){document.querySelectorAll('.autocomplete-list').forEach(list=>list.classList.remove('active'));[els.input_start,els.input_end].forEach(input=>input.setAttribute('aria-expanded','false'));}});
  document.addEventListener('keydown',event=>{
    const modal=[els.node_modal,els.info_modal].find(item=>!item.hidden);
    if(event.key==='Escape') {
      if(modal){event.stopImmediatePropagation();if(modal===els.node_modal)closeNode();else hideModal(modal);}
      else if ($("delete-dialog").open) return;
      else if (document.querySelector(".more-menu[open]")) {event.stopImmediatePropagation();closeMenus(true);}
      else if (state.selectedId !== null && !$("tab-list").hidden &&
        els.sidebar.contains(document.activeElement)) {
        event.preventDefault();
        closeSelection(true);
      } else clearPreview();
    }
    if(modal && event.key==='Tab'){
      const items=[...modal.querySelectorAll('button,input,select,textarea,summary,a[href]')].filter(el=>!el.disabled&&el.getClientRects().length);
      if(event.shiftKey&&document.activeElement===items[0]){event.preventDefault();items.at(-1).focus();}
      if(!event.shiftKey&&document.activeElement===items.at(-1)){event.preventDefault();items[0].focus();}
    }
  });
  document.querySelector('.tabs').setAttribute('role','tablist');
  const tabs = [...document.querySelectorAll('.tab')].filter(tab => dataSource.isSites || !tab.hasAttribute('data-operator-only'));
  tabs.forEach((tab,index)=>{
    tab.setAttribute('role','tab');tab.id=`nav-${tab.dataset.tab}`;tab.setAttribute('aria-controls',tab.dataset.tab);
    const panel=$(tab.dataset.tab);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);
    tab.addEventListener('keydown',event=>{if(['ArrowRight','ArrowLeft','Home','End'].includes(event.key)){event.preventDefault();const target=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;activate(tabs[target].dataset.tab);tabs[target].focus();}});
  });
  activate("tab-list");
  els.btn_draw_polygon.onclick = () => drawMode(true);
  els.btn_undo_polygon.onclick = () => {
    state.points.pop();
    updateTemporary();
  };
  els.btn_reset_polygon.onclick = () => {
    state.points = [];
    updateTemporary();
  };
  els.btn_cancel_polygon.onclick = () => drawMode(false);
  els.btn_finish_polygon.onclick = async () => {
    if (polygonSubmit.pending) return;
    const name = els.polygon_name.value.trim();
    if (!name) return toast("위험 구역 이름을 입력해주세요.", true);
    if (state.points.length < 3)
      return toast("위험 구역은 세 지점 이상 필요합니다.", true);
    const id = state.editingPolygonId;
    try {
      await polygonSubmit.run(async () => {
        updateDrawingState();
        await api(id ? `/api/polygons/${id}` : "/api/polygons", {
          method: id ? "PATCH" : "POST",
          body: JSON.stringify({
            name,
            paths: state.points.map((point) => [point.lng, point.lat]),
          }),
        });
      });
      drawMode(false);
      toast(id ? "위험 구역을 수정했습니다." : "위험 구역을 등록했습니다.");
      await loadData();
    } catch (error) {
      toast(error.message, true);
    } finally {
      updateDrawingState();
    }
  };
  $("place-search").onsubmit = searchPlace;
  els.global_search.oninput = () => {
    if (!els.global_search.value && state.query) updateSearch("");
  };
  $("btn-retry-data").onclick = loadData;
  els.global_search.onkeydown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      activate("tab-list");
      focusResults();
    }
  };
  autocomplete(els.input_start, els.autocomplete_list_start);
  autocomplete(els.input_end, els.autocomplete_list_end);
  els.btn_swap_route.onclick=()=>{clearRoute();[state.endpoints.start,state.endpoints.end]=[state.endpoints.end,state.endpoints.start];[els.input_start.value,els.input_end.value]=[els.input_end.value,els.input_start.value];updateRouteState();};
  els.search_wheelchair_mode.onchange=()=>{clearRoute();updateRouteState();};
  if (dataSource.isSites) els.btn_search.onclick=findRoute;
  els.btn_clear_path.onclick=()=>{clearRoute();state.endpoints={start:null,end:null};els.input_start.value='';els.input_end.value='';updateRouteState();};
  els.btn_my_location.onclick = () =>
    navigator.geolocation?.getCurrentPosition(
      (position) => {
        const point = [position.coords.latitude, position.coords.longitude];
        L.circleMarker(point, {
          radius: 9,
          color: "#fff",
          weight: 3,
          fillColor: "#0b625d",
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip("내 위치")
          .openTooltip();
        fitVisible(L.latLngBounds([point,point]));
      },
      () => toast("위치 정보를 가져올 수 없습니다.", true),
    );
  els.import_file.onchange = (event) => {
    const [file] = event.target.files;
    if (file) importGeoJson(file);
  };

  function alignTab() {
    const active = document.querySelector(".tab.active");
    if (!active?.offsetWidth) return;
    const rail = active.parentElement;
    rail.style.setProperty("--tab-x", active.offsetLeft + "px");
    rail.style.setProperty("--tab-y", active.offsetTop + "px");
    rail.style.setProperty("--tab-width", active.offsetWidth + "px");
  }
  function placeToggle() {
    const rect = slots[els.sidebar.dataset.size].getBoundingClientRect();
    toggle.style.transform = "translate(" + rect.left + "px," + rect.top + "px)";
    toggle.style.width = rect.width + "px";
    toggle.style.height = rect.height + "px";
  }

  function settleRail() {
    moving.forEach(a=>a.cancel());
    moving=[];
  }
  function moveRail(before) {
    settleRail();
    if (!before) return;
    const after=rail.map(el=>el.getBoundingClientRect());
    moving=rail.map((el,i)=>{
      const from=before[i],to=after[i];
      return el.animate([
        {transform:"translate("+ (from.x-to.x)+"px,"+(from.y-to.y)+"px)",width:from.width+"px"},
        {transform:"translate(0,0)",width:to.width+"px"}
      ],{duration:360,easing:"cubic-bezier(.35,0,.15,1)"});
    });
  }
  function setSheetSize(size) {
    const sheet = els.sidebar;
    const open = size === "open";
    if (!open) walking?.cancelPick();
    if (!open && sheet.contains(document.activeElement)) toggle.focus({preventScroll:true});
    toggle.setAttribute("aria-expanded", String(open));
    $("sheet-toggle-label").textContent = open ? "접기" : "펼치기";
    sheet.inert = !open;
    sheet.setAttribute("aria-hidden", String(!open));
    const before=sheet.dataset.size!==size && explorer.hasAttribute("data-motion") &&
      !reducedMotion.matches && rail[0].animate ? rail.map(el=>el.getBoundingClientRect()) : null;
    sheet.dataset.size = size;
    // A persistent clip-path creates a backdrop root and blocks the map.
    // Clip only during the reveal, then restore the unfiltered parent.
    const liveClip=reveal?.playState==="running"?getComputedStyle(sheet).clipPath:null;
    reveal?.cancel();
    if (before && sheet.hasAttribute("data-glass-layer")) {
      const clips = ["inset(6px 6px calc(100% - 50px) calc(100% - 66px) round 24px)",
                     "inset(-26px round var(--radius-surface))"];
      if(!open) clips.reverse();
      if(liveClip && liveClip!=="none") clips[0]=liveClip;
      reveal = sheet.animate({ clipPath:clips }, {
        duration:240, delay:0, fill:"backwards",
        easing:getComputedStyle(sheet).getPropertyValue("--ease-standard").trim()
      });
    }
    moveRail(before);
    if (open) alignTab();
    placeToggle();
    syncOverlayPosition();
  }

  toggle.onclick = () => {
    survey?.cancel();
    setSheetSize(els.sidebar.dataset.size === "open" ? "closed" : "open");
    if(mapElement.classList.contains("show-walk")) $("walk-fit").click();
  };
  setSheetSize(mobile.matches ? "closed" : "open");
  function refreshSlots() {
    // Settle immediately on orientation, text size or wrapping changes.
    delete explorer.dataset.motion;
    placeToggle();
    syncOverlayPosition();
    toggle.getBoundingClientRect();
    explorer.dataset.motion = "";
  }
  const slotObserver = new ResizeObserver(refreshSlots);
  for (const element of [searchPanel, els.sidebar, ...Object.values(slots)]) slotObserver.observe(element);
  window.addEventListener("resize", ()=>{settleRail();refreshSlots();});
  document.fonts?.ready.then(refreshSlots);
  new ResizeObserver(alignTab).observe(document.querySelector(".tabs"));
  renderDataStatus();
  if (catalog) {
    survey = LocalSurvey.create(map, () => {
      walking.leave();
      closeSelection();
      setSheetSize("closed");
    }, (node,removed) => {
      closeSelection();
      state.nodes=state.nodes.filter(p=>p.id!==(removed ?? node.id));
      if (node) state.nodes.push(node);
      state.filter = els.filter_category.value = "all";
      state.query = els.global_search.value = "";
      renderAll();
      walking.refresh();
      if (node) selectPlace(node, $("add-local"));
      else { activate("tab-list"); $("result-heading").focus(); }
      toast(node?"이 브라우저에 임시 저장했습니다.":"내 기록을 삭제했습니다.");
    }, ()=>state.graph, zones=>{
      state.polygons=[...state.polygons.filter(z=>!z.local),...zones];
      renderAll();
      walking.refresh();
    }, confirmDelete,toast);
    if (["#tab-route", "#tab-zone"].includes(location.hash)) activate(location.hash.slice(1));
  }
  renderLegend();
  loadData().finally(() => dataSource.watchChanges({
    refresh: loadData,
    onStatus(available) {
      if (state.revisionUnavailable === !available) return;
      state.revisionUnavailable = !available;
      const retryFocused = document.activeElement === $("btn-retry-data");
      renderDataStatus();
      if (retryFocused && $("btn-retry-data").hidden) $("result-heading").focus();
      if (available && !state.tilesReady) loadTiles();
    },
  }));
});

// Single air-to-glass refraction, convex squircle and a separate rim light.
// Model: https://kube.io/blog/liquid-glass-css-svg/ (CSS pixel dimensions).
function glassProfile(bezel, thickness) {
  const samples = 127;
  const shift = new Float32Array(samples);
  const slopeSin = new Float32Array(samples);
  let maximum = 0;
  for (let i = 0; i < samples; i++) {
    const x = 1 - i / (samples - 1);
    const height = Math.pow(1 - x ** 4, .25);
    // Analytic derivative x³/height³; atan2 also covers the vertical edge.
    const incidence = Math.atan2(x ** 3, height ** 3);
    slopeSin[i] = Math.sin(incidence);
    const transmitted = Math.asin(slopeSin[i] / 1.5);
    shift[i] = (thickness + bezel * height) * Math.tan(incidence - transmitted);
    maximum = Math.max(maximum, shift[i]);
  }
  return { shift, slopeSin, maximum };
}

function glassMaps(w, h, radius, material) {
  const bezel = Math.min(radius, material.bevel);
  const profile = glassProfile(bezel, material.thickness);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const bend = ctx.createImageData(w, h);
  const light = ctx.createImageData(w, h);
  // Leaflet drops rotate 45 degrees. Keep the light fixed in screen space.
  const lightAngle = -Math.PI / 3 - (material.tip ? Math.PI / 4 : 0);
  const lx = Math.cos(lightAngle), ly = Math.sin(lightAngle);
  const cx = w / 2, cy = h / 2;
  // Vector from the nearest point on the inset rectangle. This handles
  // circles, pills, and tall panels without stretching corner normals.
  for (let y = 0; y < h; y++) {
    const v = y + .5 - cy;
    const rowDy = Math.sign(v) * Math.max(0, Math.abs(v) - cy + radius);
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      bend.data[k] = bend.data[k+1] = bend.data[k+2] = 128;
      bend.data[k+3] = 255;
      const u = x + .5 - cx;
      let dx = Math.sign(u) * Math.max(0, Math.abs(u) - cx + radius);
      let dy = rowDy, edgeRadius = radius, sideDepth;
      // The lower-right quadrant becomes the tip after rotation. Its two
      // straight sides meet at a 3px arc, unlike the other three corners.
      if (material.tip && u > 0 && v > 0) {
        edgeRadius = material.tip;
        dx = Math.max(0, u - cx + edgeRadius);
        dy = Math.max(0, v - cy + edgeRadius);
        if (!dx && !dy) {
          sideDepth = Math.min(cx - u, cy - v);
          if (cx - u < cy - v) dx = 1;
          else dy = 1;
        }
      }
      if (Math.abs(dx) + Math.abs(dy) <= edgeRadius - bezel) continue;
      const d = Math.hypot(dx, dy);
      const depth = sideDepth ?? (edgeRadius - d);
      if (!d || depth < 0 || depth >= bezel) continue;
      const i = Math.round(depth / bezel * (profile.shift.length - 1));
      const nx = dx / d, ny = dy / d;
      const magnitude = 127 * profile.shift[i] / profile.maximum;
      bend.data[k] = 128 - nx * magnitude;
      bend.data[k+1] = 128 - ny * magnitude;
      const dot = nx * lx + ny * ly;
      const highlight = Math.pow(Math.abs(dot), 3) * profile.slopeSin[i] ** 2;
      light.data[k] = light.data[k+1] = light.data[k+2] = 255;
      light.data[k+3] = 255 * material.shine * highlight * (dot > 0 ? 1 : .55);
    }
  }
  function encode(image) {
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL();
  }
  return { bend: encode(bend), light: encode(light), scale: profile.maximum * material.strength };
}

function installMapLenses() {
  if (!CSS.supports("backdrop-filter", "url(#lens)") || !/Chrome\//.test(navigator.userAgent)) return;
  const enabled = matchMedia("(prefers-reduced-transparency:no-preference) and (prefers-reduced-motion:no-preference) and (forced-colors:none) and (prefers-contrast:no-preference)");
  const materials = {
    pin: { bevel: 6, thickness: 5, strength: .85, shine: .52, rimSaturation: 4, tip: 3 },
    toolbar: { bevel: 9, thickness: 10, strength: .7, shine: .20, rimSaturation: 4 },
    indicator: { bevel: 9, thickness: 10, strength: 1, shine: .40, rimSaturation: 7 },
    panel: { bevel: 12, thickness: 12, strength: .85, shine: .24, rimSaturation: 6 },
    content: { bevel: 6, thickness: 6, strength: .55, shine: .14, rimSaturation: 2 }
  };
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
  document.body.append(svg);
  const cache = new Map();
  let serial = 0;
  function filterFor(w, h, radius, kind) {
    const key = [w,h,radius,kind].join("/");
    if (cache.has(key)) return cache.get(key);
    const maps = glassMaps(w, h, radius, materials[kind]);
    const filter = document.createElementNS(ns, "filter");
    filter.id = "bfm-glass-" + (++serial);
    filter.setAttribute("color-interpolation-filters", "sRGB");
    const size = { x:0, y:0, width:"100%", height:"100%" };
    for (const [k,v] of Object.entries(size)) filter.setAttribute(k,v);
    function add(tag, attrs) {
      const el = document.createElementNS(ns, tag);
      for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
      filter.append(el);
    }
    // Percentage feImage dimensions resolve against the SVG viewport in
    // Chromium. Give both maps the measured CSS pixel size explicitly.
    const image = { x:0, y:0, width:w, height:h, preserveAspectRatio:"none" };
    add("feImage", { ...image, href:maps.bend, result:"offsets" });
    add("feDisplacementMap", { in:"SourceGraphic", in2:"offsets", scale:maps.scale,
      xChannelSelector:"R", yChannelSelector:"G", result:"refracted" });
    add("feImage", { ...image, href:maps.light, result:"reflection" });
    // Saturate just the light-facing rim, never the entire map or its labels.
    add("feColorMatrix", { in:"refracted", type:"saturate", values:materials[kind].rimSaturation, result:"color" });
    add("feComposite", { in:"color", in2:"reflection", operator:"in", result:"rim" });
    add("feBlend", { in:"rim", in2:"refracted", mode:"normal", result:"lit" });
    add("feBlend", { in:"reflection", in2:"lit", mode:"normal" });
    svg.append(filter);
    cache.set(key,filter);
    return filter;
  }

  const mapRoot = document.getElementById("map");
  // Fixed Leaflet sizes share a filter even when markers are replaced or panned.
  const pinSizes = [
    ["--pin-glass",36,36,"pin"], ["--small-pin-glass",26,26,"pin"],
    ["--endpoint-glass",40,25,"content"], ["--preview-glass",44,44,"toolbar"]
  ];
  const rail = document.querySelector(".tabs");
  const sheet = document.querySelector(".sheet");
  const layers = ".sheet,.tabs,.search-row,.item-card,.selected-place,.card,.catalog-note,#local-zones,#public-route";
  const selector = [
    ".glass", ".tabs", ".sheet", ".sheet-handle", ".leaflet-control-zoom a", "#btn-global-search",
    ".sheet :is(.item-card,.selected-place,.card,.catalog-note,#local-zones,#public-route,.stat-tile,.facility-type)",
    ".sheet :is(.button,.icon-button,.walk-pair label,#zone-title)"
  ].join(",");
  let timer;
  function refresh() {
    const used = new Set();
    const previous = new Set(document.querySelectorAll("[data-lens]"));
    function bind(target, box, kind, property) {
      const w = box.offsetWidth, h = box.offsetHeight;
      if (!w || !h || w * h > 2000000) return;
      const radius = Math.min(w/2, h/2, parseFloat(getComputedStyle(box).borderTopLeftRadius));
      if (!(radius > 0)) return;
      const f = filterFor(w,h,radius,kind);
      used.add(f);
      previous.delete(target);
      if (property === "--lens") {
        if (target.dataset.lens !== kind) target.dataset.lens = kind;
        if (!target.hasAttribute("data-glass-layer") && target.matches(layers)) target.dataset.glassLayer = "";
      }
      const ref = "url(#" + f.id + ")";
      if (target.style.getPropertyValue(property) !== ref) target.style.setProperty(property, ref);
    }
    const activeGlass = enabled.matches && !document.body.classList.contains("high-contrast");
    for (const [name,w,h,kind] of pinSizes) {
      if (!activeGlass) {
        mapRoot.style.removeProperty(name);
        continue;
      }
      const f = filterFor(w,h,Math.min(w,h)/2,kind);
      used.add(f);
      const ref = "url(#" + f.id + ")";
      if (mapRoot.style.getPropertyValue(name) !== ref) mapRoot.style.setProperty(name,ref);
    }
    if (activeGlass) {
      for (const el of document.querySelectorAll(selector)) {
        const kind = el === sheet ? "panel" : sheet.contains(el) && el !== rail ? "content" : "toolbar";
        bind(el,el,kind,"--lens");
      }
      const active = rail.querySelector(".tab.active");
      if (active) bind(rail,active,"indicator","--selection-lens");
    }
    for (const el of previous) {
      delete el.dataset.lens;
      delete el.dataset.glassLayer;
      el.style.removeProperty("--lens");
      el.style.removeProperty("--selection-lens");
    }
    for (const [key,f] of cache) {
      if (!used.has(f)) { f.remove(); cache.delete(key); }
    }
  }
  // Observe inserted cards and final sizes, never rebuild maps per animation frame.
  const resize = new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 100);
  });
  function observeControls() {
    resize.disconnect();
    document.querySelectorAll(selector).forEach(el => resize.observe(el));
  }
  new MutationObserver(observeControls).observe(sheet, { childList:true, subtree:true });
  new MutationObserver(refresh).observe(rail, { subtree:true, attributes:true, attributeFilter:["class"] });
  new MutationObserver(refresh).observe(document.body, { attributes:true, attributeFilter:["class"] });
  enabled.addEventListener("change", refresh);
  observeControls();
  refresh();
}
document.addEventListener("DOMContentLoaded", installMapLenses);
