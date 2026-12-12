/* Snapshot-only path preview. No external router, geolocation or stored trips. */
const BFMGuide = {
  create({ map, fitVisible, getData }) {
    const byId = id => document.getElementById(id);
    const root = byId("public-route");
    const start = byId("walk-start"), end = byId("walk-end");
    const status = byId("walk-status"), results = byId("walk-results");
    const badge = byId("demo-line-label");
    const panel = byId("tab-route");
    const overlay = L.layerGroup().addTo(map);
    let revision = 0, savedView, cancelFit;
    const pane = map.createPane("demoWalk");
    pane.style.zIndex = "610";
    pane.style.pointerEvents = "none";
    root.hidden = false;

    function hideComparison(keepView = false) {
      if (keepView !== true) savedView = null;
      revision++;
      cancelFit?.();
      cancelFit = null;
      overlay.clearLayers();
      map.getContainer().classList.remove("show-walk");
      for (const id of ["walk-distance","walk-diff","walk-pair-label","walk-reasons","walk-segments"]) {
        byId(id).textContent = "";
      }
      badge.hidden = results.hidden = true;
      status.textContent = "";
      root.removeAttribute("aria-busy");
    }
    function refresh() {
      hideComparison();
      for (const field of [start,end]) {
        const previous = field.value;
        field.replaceChildren(new Option("장소 선택",""));
        for (const node of getData().nodes) field.add(new Option(node.name,String(node.id)));
        field.value = previous;
        if (field.selectedIndex < 0) field.selectedIndex = 0;
      }
    }
    function choose(kind,place) {
      hideComparison();
      const current = kind === "start" ? start : end;
      current.value = String(place.id);
      const other = current===start ? end : start;
      panel.scrollTop = 0;
      (other.value ? byId("walk-compare") : other).focus();
    }
    function message(value) {
      status.textContent = value;
      status.scrollIntoView({block:"nearest"});
    }
    async function calculate() {
      hideComparison(true);
      const seq = revision;
      if (!start.value || !end.value) return message("출발지와 도착지를 모두 선택하세요.");
      if (start.value===end.value) return message("출발지와 도착지가 같습니다.");
      root.setAttribute("aria-busy","true");
      message("가상 보행 구간을 확인하고 있습니다.");
      try {
        const response = await fetch("./data/walk-demo.json",{credentials:"omit",cache:"no-cache"});
        if (!response.ok) throw Error("Graph unavailable");
        const graph = await response.json();
        if (seq!==revision) return;
        const plan = BFMRun.plan(graph,getData(),Number(start.value),Number(end.value));
        if (plan.error) return message(plan.error);
        const {base,route,points,avoided} = plan;
        const delta = route.meters-base.meters;
        byId("walk-pair-label").textContent = start.selectedOptions[0].text+" → "+end.selectedOptions[0].text;
        byId("walk-distance").textContent = "우회 "+route.meters+" m";
        byId("walk-diff").textContent = "거리 우선 "+base.meters+" m · +"+delta+" m";
        byId("walk-reasons").textContent = avoided.length
          ? "거리 우선 경로에서 제외한 요소\n"+avoided.join("\n")
          : "거리 우선 경로와 같습니다.";
        const slopes = route.path.filter(edge=>edge.obstacle==="slope").length;
        byId("walk-segments").textContent = "가상 구간 "+route.path.length+"개 · 경사 "+slopes+"개 · 실제 통행 가능 여부 미확인";
        // Only draw the accepted graph edges. Never display the unsafe reference as guidance.
        savedView ??= [map.getCenter(),map.getZoom()];
        map.getContainer().classList.add("show-walk");
        badge.hidden = false;
        L.polyline(points,{color:"#fff",weight:10,interactive:false}).addTo(overlay);
        const line = L.polyline(points,{color:"#155346",weight:6,interactive:false}).addTo(overlay);
        for (const [i,p] of [points[0],points.at(-1)].entries()) {
          const icon = L.divIcon({className: i ? "walk-point walk-end" : "walk-point",
            html: i ? "도착" : "출발", iconSize:[40,25]});
          L.marker(p,{icon,pane:"demoWalk",keyboard:false,interactive:false}).addTo(overlay);
        }
        cancelFit = fitVisible(line.getBounds(),false);
        status.textContent = "";
        results.hidden = false;
        results.focus({preventScroll:true});
        panel.scrollTop = panel.scrollHeight-panel.clientHeight < 80 ? 0 :
          panel.scrollTop+results.getBoundingClientRect().top-panel.getBoundingClientRect().top-8;
      } catch {
        if (seq!==revision) return;
        hideComparison();
        message("보행 구간을 불러오지 못했습니다. 연결과 데이터를 확인한 뒤 다시 시도하세요.");
      } finally {
        if (seq===revision) root.removeAttribute("aria-busy");
      }
    }
    start.onchange = end.onchange = hideComparison;
    byId("walk-swap").onclick = () => {
      hideComparison();
      [start.value,end.value] = [end.value,start.value];
      message("출발지와 도착지를 바꿨습니다.");
    };
    byId("walk-reset").onclick = () => {
      hideComparison(true);
      start.value = end.value = "";
      if (savedView) map.setView(...savedView,{animate:false});
      savedView = null;
      start.focus();
      status.textContent = "경로를 초기화했습니다.";
    };
    byId("walk-compare").onclick = calculate;
    function example(id) {
      start.value = String(id);
      end.value = "16";
      if (!start.value || !end.value) {
        hideComparison();
        return message("접근성 경로 데이터 없음 · 예시 장소가 없습니다.");
      }
      calculate();
    }
    byId("walk-example").onclick = () => example(6);
    byId("walk-stairs").onclick = () => example(11);
    return {choose,refresh,hideComparison};
  }
};
