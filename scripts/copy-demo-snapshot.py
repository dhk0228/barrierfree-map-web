"""Prepare an explicitly designated demo snapshot for Pages."""
import json
import math
from pathlib import Path
import sys


CATEGORIES = {"building", "ramp", "elevator", "transport", "toilet", "obstacle", "other"}
STATUSES = {"verified", "needs_update", "not_reviewed"}
ACCESSIBILITY = {"wheelchair", "braille", "toilet"}


def coordinate(value, bound):
    return type(value) in (int, float) and math.isfinite(value) and abs(value) <= bound


def identity(record, ids):
    record_id = record["id"]
    name = record["name"]
    if type(record_id) is not int or not 0 < record_id < 2**53 or record_id in ids:
        raise ValueError("Invalid or duplicate demo record ID.")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Demo record name is missing.")
    ids.add(record_id)
    return {"id": record_id, "name": name.strip()}


def places(records):
    ids = set()
    for record in records:
        place = identity(record, ids)
        if not (coordinate(record["lat"], 90) and coordinate(record["lng"], 180)):
            raise ValueError("Invalid demo place coordinates.")
        place.update(lat=record["lat"], lng=record["lng"])
        if record.get("category") in CATEGORIES:
            place["category"] = record["category"]
        if record.get("verificationStatus") in STATUSES:
            place["verificationStatus"] = record["verificationStatus"]
        for field in ("verifiedAt", "sourceNote"):
            if isinstance(record.get(field), str):
                place[field] = record[field]
        place["attributes"] = {
            field: value
            for field, value in record.get("attributes", {}).items()
            if field in ACCESSIBILITY and type(value) is bool
        }
        yield place


def zones(records):
    ids = set()
    for record in records:
        zone = identity(record, ids)
        paths = record["paths"]
        if not isinstance(paths, list) or len(paths) < 3 or not all(
            isinstance(point, list) and len(point) == 2
            and coordinate(point[0], 180) and coordinate(point[1], 90)
            for point in paths
        ):
            raise ValueError("Invalid demo zone coordinates.")
        zone["paths"] = paths
        yield zone


source, destination = map(Path, sys.argv[1:])
try:
    snapshot = json.loads(source.read_text(encoding="utf-8-sig"))
    if (
        snapshot.get("schemaVersion") != 1
        or snapshot.get("sample") is not True
        or not isinstance(snapshot.get("nodes"), list)
        or not isinstance(snapshot.get("polygons"), list)
    ):
        raise ValueError("Expected a BFM schema v1 demo snapshot.")
    result = {
        "schemaVersion": 1,
        "sample": True,
        "nodes": list(places(snapshot["nodes"])),
        "polygons": list(zones(snapshot["polygons"])),
    }
    def in_demo_area(lat, lng):
        return 34.887 <= lat <= 34.895 and 128.636 <= lng <= 128.647

    if len(result["nodes"]) != 20 or any(
        not in_demo_area(p["lat"], p["lng"]) or not p["name"].startswith("시연 ")
        for p in result["nodes"]
    ):
        raise ValueError("Expected 20 fictional Suwol places.")
    for zone in result["polygons"]:
        if not zone["name"].startswith("가상 ") or not all(
            in_demo_area(lat, lng) for lng, lat in zone["paths"]
        ):
            raise ValueError("Expected fictional Suwol zones.")
except (ValueError, KeyError, TypeError, AttributeError, OverflowError) as error:
    raise SystemExit(f"Drive demo snapshot rejected ({type(error).__name__}).") from None

destination.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Prepared {len(result['nodes'])} demo places and {len(result['polygons'])} demo zones.")
