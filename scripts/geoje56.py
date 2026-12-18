"""Offline extract, run from repository root. See data/GEO56.md."""
import json, hashlib
from pathlib import Path
from collections import Counter
C=Path(".cache56")
box=[128.603,34.861,128.684,34.909]
pbf=C/"kr.pbf"
admin=C/"admin.json"
clip=C/"clip.json"
def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()
def save(path,obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":")),encoding="utf8")
def read(path):
    return json.loads(path.read_text(encoding="utf8"))
def tags(o):
    return {k:v for k,v in o.tags if k in "highway barrier waterway name name:ko amenity public_transport leisure office access foot motorroad sidewalk sidewalk:left sidewalk:right sidewalk:both crossing:signals crossing:markings area tunnel construction indoor ford oneway:foot access:conditional foot:conditional foot:forward foot:backward crossing footway sac_scale service wheelchair layer bridge".split()}
def contains(x,y):
    return box[0]<=x<=box[2] and box[1]<=y<=box[3]
def extract():
    import osmium
    assert pbf.stat().st_size==294387160
    elements={}
    ways=[]
    class Local(osmium.SimpleHandler):
        def node(self,n):
            x=n.location.lon
            if box[0]<=x<=box[2] and contains(x,n.location.lat):
                elements[n.id]=dict(id=n.id,type="node",lat=n.location.lat,lon=x,tags=tags(n))
        def way(self,w):
            if not any(k in w.tags for k in ("highway","waterway","barrier","amenity","leisure","office","public_transport")):return
            ids=[p.ref for p in w.nodes]
            if not any(i in elements for i in ids):return
            # Split on missing nodes, never bridge a gap at the bbox.
            run=[]
            for i in ids+[None]:
                if i in elements:run.append(i)
                else:
                    if len(run)>1:ways.append(dict(id=w.id,type="way",tags=tags(w),nodes=run))
                    run=[]
    Local().apply_file(str(pbf))
    save(clip,dict(elements=[*elements.values(),*ways],sha=digest(pbf)))
if not clip.exists():extract()
raw=read(clip)
boundary=C/"districts.json"
if not boundary.exists():
    selected=[f for f in read(admin)["features"] if f["properties"]["adm_cd2"] in ("4831058000","4831060000")]
    save(boundary,dict(features=selected,sha=digest(admin)))
districts=read(boundary)
features=districts["features"]
assert raw["sha"]=="6a74e15859f87dd33ee01aeb9b6734773082b19ca708d5353fe615f32f579e1a"
assert districts["sha"]=="843ece3a0b3429742cd4a1b699cc13987a88b5e5401f382e7fdaaa194ea5e605"
assert len(features)==2
def inside(x,y,r):
    odd=False
    for a,b in zip(r,r[1:]):
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:odd=not odd
    return odd
def district(x,y):
    for f in features:
        for outer,*holes in f["geometry"]["coordinates"]:
            if inside(x,y,outer) and not any(inside(x,y,h) for h in holes):
                return f["properties"]["adm_nm"].split()[-1]
def category(t):
    a=t.get("amenity")
    if a=="school":return "school"
    if a=="toilets":return "toilet"
    if a in ("clinic","hospital","doctors","pharmacy"):return "medical"
    if t.get("leisure")=="park":return "park"
    if a in ("library","police","post_office","townhall","fire_station","community_centre") or t.get("office")=="government":return "public"
    if t.get("highway")=="bus_stop" or a=="bus_station" or t.get("public_transport")=="platform":return "transport"
nodes={n["id"]:n for n in raw["elements"] if n["type"]=="node"}
catalog=read(Path("data/catalog.json"))["nodes"]
def xy(o):
    if o["type"]=="node":return o["lon"],o["lat"]
    ids=o["nodes"]
    if ids[0]!=ids[-1]:return None
    ring=[[nodes[i]["lon"],nodes[i]["lat"]] for i in ids]
    x,y=[sum(a)/len(a) for a in zip(*ring[:-1])]
    if inside(x,y,ring):return x,y
    return ring[0]
pins=[]
for o in raw["elements"]:
    t=o["tags"]
    cat=category(t)
    if not cat or t.get("access") in ("private","no","customers"):continue
    pt=xy(o)
    if not pt:continue
    x,y=pt
    area=district(x,y)
    if not area:continue
    name=t.get("name:ko") or t.get("name")
    if not name and cat=="toilet":name="화장실 · OSM "+str(o["id"])
    if not name or len(name)>80 or "<" in name or ">" in name:continue
    def duplicate(n):
        dist=((111195*(n["lat"]-y))**2+(91200*(n["lng"]-x))**2)**.5
        same=n["name"].replace(" ","")==name.replace(" ","")
        if cat!=n["category"]:return False
        if cat=="transport":return dist<12 or (same and dist<35)
        return (same and dist<250) or (cat=="school" and dist<100) or dist<2
    if any(duplicate(n) for n in catalog+pins):continue
    ref=o["type"]+"/"+str(o["id"])
    pins.append(dict(id=10**12+(o["type"]=="way")*10**11+o["id"],name=name,category=cat,
                     lat=round(y,7),lng=round(x,7),area=area,ref=ref))
print(Counter((n["area"],n["category"]) for n in pins))
print("PBF",raw["sha"],"admin",districts["sha"])
# Exclude ambiguous POI labels after review, including mistagged health and training features.
omit={"node/3983556535","node/3987635994","node/4533506097","node/4533506098","way/460492615","way/395235675"}
pins=[p for p in pins if p["ref"] not in omit]
keys=Counter(p["name"] for p in pins+catalog)
for p in pins:
    if keys[p["name"]]>1:p["name"]+=" · OSM "+p["ref"].split("/")[1]
for p in catalog:
    print(p["id"],district(p["lng"],p["lat"]))
b=[c for f in features for poly in f["geometry"]["coordinates"] for c in poly[0]]
save(Path("data/geo56.json"),dict(version=1,areas={p["ref"]:district(p["lng"],p["lat"]) for p in catalog},date="2026-12-17",checked="2026-12-18",
    bounds=[[min(v[1] for v in b),min(v[0] for v in b)],[max(v[1] for v in b),max(v[0] for v in b)]],pins=pins))
print("Final",len(pins),Counter((n["area"],n["category"]) for n in pins))
