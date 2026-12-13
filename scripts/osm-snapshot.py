"""Read an OSM map response on stdin. Emit a geometry-only survey source on stdout."""
import json
import sys
import hashlib
from datetime import date

bbox = [128.638, 34.883, 128.655, 34.895]
url = "https://api.openstreetmap.org/api/0.6/map.json?bbox=" + ",".join(map(str, bbox))
raw = sys.stdin.buffer.read()
elements = json.loads(raw)["elements"]
nodes = {str(n["id"]): n for n in elements if n["type"] == "node"}
points, segments = {}, []


def allowed(tags):
    return (tags.get("access", "yes") in ("yes", "designated")
            and tags.get("foot", "yes") in ("yes", "designated")
            and tags.get("layer", "0") == "0" and tags.get("level", "0") == "0"
            and not any(k in tags for k in ("bridge", "tunnel", "barrier", "construction",
                                             "indoor", "ford", "oneway", "oneway:foot", "access:conditional",
                                             "foot:conditional", "foot:forward", "foot:backward"))
            and tags.get("crossing") not in ("no", "unmarked"))


def inside(n):
    return bbox[0] <= n["lon"] <= bbox[2] and bbox[1] <= n["lat"] <= bbox[3]


roads = {str(i) for way in elements if way["type"] == "way"
         and way.get("tags", {}).get("highway") not in (None, "footway", "path")
         for i in way["nodes"]}
for way in sorted(elements, key=lambda e: e["id"]):
    t = way.get("tags", {})
    if way["type"] != "way" or t.get("highway") != "footway" or not allowed(t):
        continue
    kind = t.get("footway")
    if kind != "sidewalk" and not (kind == "crossing" and t.get("crossing") == "marked"):
        continue
    ids = list(map(str, way["nodes"]))
    for a, b in zip(ids, ids[1:]):
        if a == b or any(not inside(nodes[i]) or not allowed(nodes[i].get("tags", {}))
                         or (i in roads and nodes[i].get("tags", {}).get("highway") != "crossing")
                         for i in (a, b)):
            continue
        for i in (a, b):
            points[i] = [nodes[i]["lat"], nodes[i]["lon"]]
        segments.append([str(way["id"]), a, b, kind])

json.dump(dict(source=url, license="ODbL 1.0 © OpenStreetMap contributors",
               retrieved=date.fromisoformat(sys.argv[1]).isoformat(), bbox=bbox,
               sourceSHA256=hashlib.sha256(raw).hexdigest(), points=points,
               segments=segments), sys.stdout, sort_keys=True, indent=1)
