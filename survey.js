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
  function metadata(n) {
    const {address, point, ref, checked, stop, source, registry, referenceDate, nearby} = n;
    if (!address || !point || !ref || !checked || n.verificationStatus !== "not_reviewed" ||
        !/^https:\/\/www\.data\.go\.kr\/data\//.test(source) ||
        (registry && !registry.startsWith("https://bis.geoje.go.kr/"))) throw Error("출처 오류");
    return {address, point, ref, checked, stop, source, registry, referenceDate, nearby};
  }
  function read() {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    const seen = new Set();
    return rows.map(({id, name, category, lat, lng, progress, note}) => {
      if (!Number.isSafeInteger(id) || id >= 0 || seen.has(id) ||
          !Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lng) || Math.abs(lng)>180 ||
          typeof name !== "string" || !name.trim() || name.length>60 || typeof note !== "string" ||
          !Array.from($("survey-form").elements.category.options).some(o => o.value && o.value === category) ||
          !Array.from($("survey-form").elements.progress.options).some(o => o.value === progress)) throw Error();
      seen.add(id);
      return {id, name, category, lat, lng, progress, note, local:true, address:"내 브라우저 · " +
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
  function detail(root, n, close, view) {
    root.innerHTML = '<div class="selection-top"><h2 id="selection-title" tabindex="-1"></h2>' +
      '<button id="selection-close" class="button button-secondary">목록으로</button></div>' +
      '<h3 class="access-unknown">접근성 미확인</h3>' +
      '<p>경사로 · 계단 · 화장실 · 휠체어 접근 · 위험 여부 모두 미확인</p><dl class="field-record"></dl>' +
      '<button class="button button-secondary" id="selection-view">지도에서 보기</button>';
    $("selection-title").textContent = n.name + (n.stop ? " · 정류소 " + n.stop : "");
    $("selection-close").onclick = close;
    $("selection-view").onclick = view;
    const row = (k,v) => {
      const div = label(root.querySelector("dl"), "div", "");
      label(div,"dt",k);
      return label(div,"dd",v);
    };
    if (n.local) {
      row("내 기록",n.address);
      row("분류",Array.from($("filter-category").options).find(o=>o.value===n.category).text);
      row("조사 상태",n.progress);
      row("메모",n.note || "없음");
    } else {
      row(n.stop ? "정류소" : "주소", n.address);
      row("위치", n.point);
      if (n.nearby) row("주변 학교", n.nearby);
      const source = row("자료 출처", "");
      label(source,"a",n.stop ? "국토교통부" : "한국교육시설안전원").href = n.source;
      if (n.registry) label(source,"a"," · 거제 BIS").href = n.registry;
      row("자료 번호", n.ref);
      row("자료 기준일", n.referenceDate);
      row("출처 확인일", n.checked);
    }
  }
  function stats(root, nodes) {
    const count = nodes.filter(n=>!n.local).length;
    root.replaceChildren();
    for (const [value, name] of [[count,"공공자료 장소"],[count,"접근성 미확인"],[0,"현장 검증 완료"],[nodes.length-count,"내 임시 기록"]]) {
      const tile = label(root,"div","");
      tile.className = "stat-tile";
      label(tile,"strong",value);
      label(tile,"span",name);
    }
    $("export-local").disabled = nodes.length === count;
  }
  function create(map, prepare, saved) {
    const add = $("add-local"), picker = $("pick"), dialog = $("survey"), form = $("survey-form");
    const container = map.getContainer(), fields = form.elements;
    add.hidden = false;
    add.disabled = true;
    $("global-search").setAttribute("aria-label","장소 이름 · 주소 · 정류소 번호");
    const filter = $("filter-category");
    filter.add(new Option("학교","school"),1);
    fields.category.add(new Option("선택하세요",""));
    for (const option of Array.from(filter.options).slice(1)) fields.category.add(option.cloneNode(true));
    for (const [id, message, link] of [
      ["tab-route","실제 장소 간 접근성 경로 데이터가 없습니다.","가상 경로 비교"],
      ["tab-zone","위험 여부는 미확인입니다. 등록된 현장 조사 자료가 없습니다.","가상 위험 구역 보기"]
    ]) {
      const note = document.createElement("div");
      note.className = "catalog-note";
      label(note,"p",message);
      label(note,"a",link + " · 시연 지도 열기").href = "?demo=1#" + id;
      $(id).prepend(note);
    }
    $("tab-data").querySelector("p").textContent = "공공자료의 위치 정보와 현장 조사를 구분합니다.";
    $("stats-container").insertAdjacentHTML("afterend",
      '<p id="local-warning" hidden>브라우저 기록을 읽지 못했습니다. 기존 기록은 유지됩니다.</p>' +
      '<button id="export-local" class="button" disabled>내 임시 기록 내보내기</button>');
    $("export-local").onclick = () => {
      const drafts = load();
      if (!drafts.length) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify({version:1,drafts},null,2)],{type:"application/json"}));
      link.download = "bfm-local-drafts.json";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    };

    let point, marker, locked = [];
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
      point = (position ?? map.getCenter()).wrap();
      if (Math.abs(point.lat)>90) return;
      endPicking();
      marker = L.marker(point,{interactive:false,keyboard:false,
        icon:L.divIcon({className:"survey-tip",iconSize:[32,42],iconAnchor:[16,42]})}).addTo(map);
      $("point").textContent = point.lat.toFixed(6) + ", " + point.lng.toFixed(6);
      $("save-error").textContent = "";
      dialog.showModal();
      validate();
    }
    function validate() {
      $("save-local").disabled = !fields.titleText.value.trim() || !fields.category.value || !point;
    }
    add.onclick = () => { cancel(); prepare(); pick(); };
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
      const draft = {id:-Date.now(),lat:point.lat,lng:point.lng,name:fields.titleText.value.trim(),
        category:fields.category.value,progress:fields.progress.value,note:fields.note.value.trim()};
      let record;
      try {
        const drafts = read();
        if (drafts.some(n=>n.id===draft.id)) throw Error();
        localStorage.setItem(key,JSON.stringify([...drafts,draft]));
        record = read().at(-1);
      } catch {
        $("save-error").textContent = "임시 저장 실패. 브라우저 저장 권한과 남은 공간을 확인하세요.";
        return;
      }
      cancel();
      saved(record);
    };
    return {cancel};
  }
  return {metadata,load,detail,stats,create};
})();
