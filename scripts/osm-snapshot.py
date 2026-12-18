"""Read an OSM map response on stdin. Emit a geometry-only survey source on stdout."""
import json
import sys
import hashlib
from datetime import date

wide = "--geoje56" in sys.argv
bbox = [128.603,34.861,128.684,34.909] if wide else [128.609, 34.877, 128.664, 34.903]
url = "https://api.openstreetmap.org/api/0.6/map.json?bbox=" + ",".join(map(str, bbox))
raw = sys.stdin.buffer.read()
if wide:
    url = "https://download.geofabrik.de/asia/south-korea/south-korea-261217.osm.pbf"
elements = json.loads(raw)["elements"]
nodes = {str(n["id"]): n for n in elements if n["type"] == "node"}
points, segments = {}, []


def allowed(tags):
    return (tags.get("access", "yes") in ("yes", "designated")
            and (not wide or tags.get("wheelchair") != "no")
            and tags.get("foot", "yes") in ("yes", "designated")
            and tags.get("motorroad") != "yes"
            and tags.get("sidewalk") not in ("no", "separate")
            and tags.get("area") != "yes"
            and not any(k in tags for k in ("tunnel", "barrier", "construction",
                                             "indoor", "ford", "oneway:foot", "access:conditional",
                                             "foot:conditional", "foot:forward", "foot:backward"))
            and tags.get("crossing") != "no")


def inside(n):
    return bbox[0] <= n["lon"] <= bbox[2] and bbox[1] <= n["lat"] <= bbox[3]


# Never invent intersections from geometry. Only shared OSM node IDs connect ways.
# Road centrelines are references, not surveyed sidewalks.
def classify(way, t):
    h = t.get("highway")
    if h == "footway":
        return t.get("footway") if t.get("footway") in ("sidewalk", "crossing") else "path"
    if h in ("path", "pedestrian") and t.get("sac_scale") is None:
        return "path"
    if h in ("residential", "living_street", "unclassified", "tertiary"):
        return "road"
    if h == "service" and t.get("service") in (None, "alley"):
        return "road"
    if way["id"] == 459685114:  # Suwol Middle: only public road to mapped school perimeter
        return "road"


barriers = []
for way in sorted(elements, key=lambda e: e["id"]):
    if way["type"] != "way":
        continue
    t = way.get("tags", {})
    ids = list(map(str, way["nodes"]))
    if t.get("barrier") or t.get("waterway") or t.get("highway") in ("primary", "trunk", "secondary"):
        barriers.extend([[nodes[i]["lat"], nodes[i]["lon"]] for i in pair]
                        for pair in zip(ids, ids[1:]) if all(inside(nodes[i]) for i in pair))
    kind = classify(way, t)
    if not kind or not allowed(t):
        continue
    for a, b in zip(ids, ids[1:]):
        if way["id"] == 459685114 and {a,b} != {"4554788679","4554789210"}:
            continue
        if a == b or any(not inside(nodes[i]) or not allowed(nodes[i].get("tags", {}))
                         for i in (a, b)):
            continue
        for i in (a, b):
            points[i] = [nodes[i]["lat"], nodes[i]["lon"]]
        if points[a] != points[b]:
            segments.append([str(way["id"]), a, b, kind])

# OSM school perimeter points used exclusively for route selection.
landmarks = [{"name": name, "id": "osm:" + i} for name,i in
             [("중곡초등학교 · 북동측 도로", "2476484733"),
              ("거제중앙초등학교 · 남측 도로", "2482385226")]]
perimeters = {"B000007733": "3628416392", "B000011123": "4554789210",
              "B000007735": "3628245255"}
boundaries = {459685101: perimeters["B000007733"], 459685112: perimeters["B000011123"],
              460495041: perimeters["B000007735"], 392556586: landmarks[0]["id"][4:],
              459109178: landmarks[1]["id"][4:]}
ways = {e["id"]: e for e in elements if e["type"] == "way"}
for way_id, point_id in boundaries.items():
    if point_id not in points or int(point_id) not in ways[way_id]["nodes"]:
        raise ValueError(f"Recheck school perimeter {way_id} before replacing the network")
if wide:
    # Use only exact shared OSM boundary nodes, never infer a gate or draw a connector.
    for way_id,way in ways.items():
        t=way.get("tags",{})
        if t.get("amenity")!="school" and t.get("leisure")!="park": continue
        ids=way["nodes"]
        if ids[0]!=ids[-1]: continue
        shared=[str(i) for i in ids if str(i) in points]
        if not shared: continue
        lat=sum(nodes[str(i)]["lat"] for i in ids[:-1])/(len(ids)-1)
        lng=sum(nodes[str(i)]["lon"] for i in ids[:-1])/(len(ids)-1)
        perimeters["way/"+str(way_id)]=min(shared,key=lambda i:
            ((points[i][0]-lat)*111195)**2+((points[i][1]-lng)*91200)**2)
# Side information never changes topology, weights or allowed().
def evidence(elements):
    result = {"node": {}, "way": {}}
    for obj in elements:
        kind = obj["type"]
        if kind not in result:
            continue
        tags = obj.get("tags", {})
        selected = {k: v for k, v in tags.items() if k in (
            "sidewalk", "sidewalk:left", "sidewalk:right", "sidewalk:both",
            "crossing", "crossing:signals", "crossing:markings")}
        if tags.get("highway") == "crossing":
            selected["highway"] = "crossing"
        if tags.get("footway") in ("sidewalk", "crossing"):
            selected["footway"] = tags["footway"]
        if selected:
            result[kind][str(obj["id"])] = selected
    return result


json.dump(dict(evidence=evidence(elements), source=url, license="ODbL 1.0 © OpenStreetMap contributors",
               retrieved=date.fromisoformat(sys.argv[1]).isoformat(), bbox=bbox,
               sourceSHA256=json.loads(raw)["sha"] if wide else hashlib.sha256(raw).hexdigest(), points=points,
               segments=segments,
               perimeters=perimeters, landmarks=landmarks, barriers=barriers), sys.stdout, sort_keys=True, separators=(",", ":"))
