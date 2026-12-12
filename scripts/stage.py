"""Build a clean Pages artifact from the public file allowlist."""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "_site"
FILES = """
index.html barrier_free_map.html web/index.html web/barrier_free_map.html
app.js survey.js survey.css data/catalog.json walk-engine.js walking.js data/walk-demo.json registration.js bfm-api.js data-source.js style.css tokens.css
vendor/leaflet/LICENSE vendor/leaflet/leaflet.js vendor/leaflet/leaflet.css
""".split()
FILES += ["assets/icons/" + name + ".svg" for name in
          "archive chart info location more overview pin plus route search swap trash zone".split()]
FILES += ["vendor/leaflet/images/" + name + ".png" for name in
          "layers layers-2x marker-icon marker-icon-2x marker-shadow".split()]

snapshot = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/places.json"
if OUTPUT.exists():
    raise SystemExit("Use a clean build directory. Move the existing _site before staging.")
(OUTPUT / "data").mkdir(parents=True)
subprocess.run([sys.executable, ROOT / "scripts/copy-demo-snapshot.py",
                snapshot, OUTPUT / "data/places.json"], check=True)
for name in FILES:
    src = ROOT / name
    if src.resolve() != src or not src.is_file():
        raise SystemExit(f"Invalid asset: {name}")
    dest = OUTPUT / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)
print(f"Staged {len(FILES) + 1} public files.")
