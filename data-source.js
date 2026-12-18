/* 공개 지도와 운영 환경은 같은 화면에 서로 다른 읽기 경계를 제공한다. */
(() => {
  const isSites = document.body.dataset.source === "sites";
  const catalog = !isSites;
  async function readSnapshot() {
    const read = async (path, version) => {
      const url = new URL(path, document.baseURI);
      if (version) url.searchParams.set("v", version);
      const response = await fetch(url, {cache:"no-cache", credentials:"omit"});
      if (!response.ok) throw Error("지도 자료를 불러오지 못했습니다.");
      return response.json();
    };
    const {catalogVersion, graphVersion, geoVersion, fieldVersion} = document.body.dataset;
    const [raw, osm, geo, field] = await Promise.all([
      read("./data/catalog.json", catalogVersion), read("./data/suwol-osm.json", graphVersion),
      read("./data/geo56.json",geoVersion),read("./data/field56.json",fieldVersion)
    ]);
    const graph = BFMRun.network(osm);
    const data = BFMPublic.validate(raw,graph);
    const info = document.getElementById("sync-info");
    info.hidden = false;
    info.textContent = "자료 변경 · " + (data.modifiedAt || "시각 정보 없음") +
      "\n배포 자료 동기화 확인 · " + (data.checkedAt || "Drive 미연결") +
      "\n최근 정기 실행 상태 · 실시간 확인 불가";
    const supplement=BFMPublic.regional(geo,data,graph);
    const nodes = [...data.nodes.map(n=>({...n,area:geo.areas[n.ref]})),...supplement,...LocalSurvey.load()];
    BFMField.validate(field,nodes,graph);
    const polygons = [...data.polygons];
    try { polygons.push(...LocalSurvey.zones(graph)); }
    catch { document.getElementById("local-warning").hidden=false; }
    return {nodes,polygons,graph,field,coverage:geo.bounds,sample:false};
  }
  window.BFMDataSource = {
    isSites, catalog,
    async load() {
      if (!isSites) return readSnapshot();
      const [nodes, polygons] = await Promise.all([BFMApi.request("/api/nodes"), BFMApi.request("/api/polygons")]);
      return { nodes, polygons, sample: false };
    },
    async tileUrl() {
      if (isSites) return (await BFMApi.request("/api/config")).tileUrl;
      return document.body.dataset.tileUrl || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    },
    watchChanges(options) {
      if (isSites) BFMApi.watchChanges(options);
    },
  };
})();
