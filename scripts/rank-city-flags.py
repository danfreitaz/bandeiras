#!/usr/bin/env python3
"""Recompute municipal distractors offline with Pillow and NumPy."""
import importlib.util
import json
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("rank_flags", root / "scripts/rank-flags.py")
vision = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vision)

manifest_path = root / "lib/br-cities.json"
cities = json.loads(manifest_path.read_text())
by_id = {city["ibgeId"]: city for city in cities}

# Masked flags keep the same fields and heraldry; use their original assets for visual similarity.
signals = {city["ibgeId"]: vision.features(root / "public" / city["assetPath"].lstrip("/")) for city in cities}
table = {}
near_matches = {}
for city in cities:
    code = city["ibgeId"]
    scores = {}
    manual_exclusions = set(city.get("excludedDistractors", []))
    near_matches[code] = set()
    for other, other_city in by_id.items():
        if code == other:
            continue
        base = vision.distance(signals[code], signals[other])
        # Exclude nearly identical miniatures before ranking the distractors.
        if base < .026 or other in manual_exclusions or code in other_city.get("excludedDistractors", []):
            near_matches[code].add(other)
            continue
        affinities = len(set(city.get("visualTags", [])) & set(other_city.get("visualTags", [])))
        scores[other] = (
            round(base - min(affinities, 3) * .015, 2),
            city["region"] != other_city["region"],
            abs(np.log(city["population"] / other_city["population"])),
        )
    if len(scores) < 6:
        raise ValueError(f"Alternativas insuficientes: {code}")
    table[code] = sorted(scores, key=scores.get)[:12]

# Recognizability and how closely the strongest distractors resemble the flag.
non_capitals = [city for city in cities if not city["capital"]]
non_capitals.sort(key=lambda city: (
    np.log(city["population"]) + 7 * np.mean([
        vision.distance(signals[city["ibgeId"]], signals[other])
        for other in table[city["ibgeId"]][:3]
    ])
), reverse=True)
easy = round(len(cities) * .3) - (len(cities) - len(non_capitals))
medium_end = easy + round(len(cities) * .5)
for k, city in enumerate(non_capitals):
    city["difficulty"] = "easy" if k < easy else "medium" if k < medium_end else "hard"
for city in cities:
    if city["capital"]:
        city["difficulty"] = "easy"

for city in cities:
    city["nearIdenticalFlags"] = sorted(near_matches[city["ibgeId"]])

manifest_path.write_text(json.dumps(cities, ensure_ascii=False, indent=2) + "\n")
(root / "lib/br-cities-similarity.json").write_text(json.dumps(table, indent=2) + "\n")
