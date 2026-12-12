/* 공개 지도와 운영 환경은 같은 화면에 서로 다른 읽기 경계를 제공한다. */
(() => {
  const isSites = document.body.dataset.source === "sites";
  const catalog = !isSites && new URLSearchParams(location.search).get("demo") !== "1";
  const allowedStatus = new Set(["verified", "needs_update", "not_reviewed"]);
  const validPoint = (lat, lng) =>
    Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    Number.isFinite(lng) && Math.abs(lng) <= 180;
  const validId = id => Number.isSafeInteger(id) && id > 0;
  const validName = name => typeof name === "string" && name.trim().length > 0;
  const flag = value => typeof value === "boolean" ? value : undefined;

  async function readSnapshot() {
    const response = await fetch(new URL(catalog ? "./data/catalog.json" : "./data/places.json", document.baseURI), {
      cache: "no-cache",
      credentials: "omit",
    });
    if (!response.ok) throw new Error("장소 데이터를 불러오지 못했습니다.");
    const dataset = await response.json();
    if (dataset?.schemaVersion !== 1 || !Array.isArray(dataset.nodes) || !Array.isArray(dataset.polygons)) {
      throw new Error("장소 데이터 형식을 확인해 주세요.");
    }
    if (dataset.sample !== !catalog || (catalog && dataset.polygons.length)) throw Error("지도 종류 불일치");
    const nodes = dataset.nodes.map(node => {
      if (!validId(node?.id) || !validName(node.name) || !validPoint(node.lat, node.lng)) {
        throw new Error("장소의 이름이나 좌표를 확인해 주세요.");
      }
      return {
        ...(catalog ? LocalSurvey.metadata(node) : {}),
        id: node.id,
        name: node.name.trim(),
        lat: node.lat,
        lng: node.lng,
        category: typeof node.category === "string" ? node.category : "other",
        verificationStatus: allowedStatus.has(node.verificationStatus) ? node.verificationStatus : "not_reviewed",
        verifiedAt: typeof node.verifiedAt === "string" ? node.verifiedAt : null,
        sourceNote: typeof node.sourceNote === "string" ? node.sourceNote : "",
        attributes: {
          wheelchair: flag(node.attributes?.wheelchair),
          braille: flag(node.attributes?.braille),
          toilet: flag(node.attributes?.toilet),
        },
      };
    });
    const polygons = dataset.polygons.map(polygon => {
      if (!validId(polygon?.id) || !validName(polygon.name) || !Array.isArray(polygon.paths) ||
        polygon.paths.length < 3 ||
        !polygon.paths.every(point => Array.isArray(point) && point.length === 2 && validPoint(point[1], point[0]))) {
        throw new Error("위험 구역의 이름이나 좌표를 확인해 주세요.");
      }
      return { id: polygon.id, name: polygon.name.trim(), paths: polygon.paths };
    });
    for (const records of [nodes, polygons]) {
      if (new Set(records.map(record => record.id)).size !== records.length) {
        throw new Error("중복된 데이터 ID가 있습니다.");
      }
    }
    if (catalog) nodes.push(...LocalSurvey.load());
    return { nodes, polygons, sample: dataset.sample === true };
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
