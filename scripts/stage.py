"""Build a clean Pages artifact from the public file allowlist."""
from pathlib import Path
import hashlib
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "_site"
FILES = """
index.html barrier_free_map.html web/index.html web/barrier_free_map.html
app.js field.js survey.js survey.css data/geo56.json data/field56.json data/GEO56.md data/catalog.json walk-engine.js walking.js public-data.js data/suwol-osm.json registration.js bfm-api.js data-source.js style.css tokens.css
vendor/leaflet/LICENSE vendor/leaflet/leaflet.js vendor/leaflet/leaflet.css
""".split()
FILES += ["assets/icons/" + name + ".svg" for name in
          "archive chart info location more overview pin plus route search swap trash zone".split()]
FILES += ["vendor/leaflet/images/" + name + ".png" for name in
          "layers layers-2x marker-icon marker-icon-2x marker-shadow".split()]

if len(sys.argv) != 1:
    raise SystemExit("4.6 does not accept legacy demo input. Migrate the workflow first.")
if OUTPUT.exists():
    raise SystemExit("Use a clean build directory. Move the existing _site before staging.")
(OUTPUT / "data").mkdir(parents=True)
for name in FILES:
    src = ROOT / name
    if src.resolve() != src or not src.is_file():
        raise SystemExit(f"Invalid asset: {name}")
    dest = OUTPUT / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)
# Keep a previously opened map from mixing old JS with new data.
def version(name):
    return hashlib.sha256((OUTPUT / name).read_bytes()).hexdigest()[:16]


entry = OUTPUT / "index.html"
html = entry.read_text(encoding="utf-8")
for name in FILES:
    if name.endswith((".js", ".css")):
        ref = "./" + name if name.startswith("vendor/") else name
        if html.count(f'"{ref}"') != 1:
            raise SystemExit(f"Unexpected asset reference: {ref}")
        html = html.replace(f'"{ref}"', f'"{ref}?v={version(name)}"')
html = html.replace('data-source="snapshot"', 'data-source="snapshot" '
                    f'data-catalog-version="{version("data/catalog.json")}" '
                    f'data-field-version="{version("data/field56.json")}" data-geo-version="{version("data/geo56.json")}" '
                    f'data-graph-version="{version("data/suwol-osm.json")}"')
entry.write_text(html, encoding="utf-8")
print(f"Staged {len(FILES)} public files.")
