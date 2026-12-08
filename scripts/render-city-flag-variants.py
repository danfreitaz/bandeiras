#!/usr/bin/env python3
"""Generate the game's municipal flag artwork from reviewed inscription areas.

Requires OpenCV and NumPy for maintenance. Vercel serves the committed PNGs.
The source images used for attribution are never written by this script.
"""
from hashlib import sha256
import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def render_flag(original, polygons):
    image = cv2.imdecode(np.frombuffer(original, np.uint8), cv2.IMREAD_UNCHANGED)
    if image.ndim == 2:
        image = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
    color = np.ascontiguousarray(image[:, :, :3])
    mask = np.zeros(color.shape[:2], dtype=np.uint8)
    for points in polygons:
        cv2.fillPoly(mask, [np.array(points, dtype=np.int32)], 255)
    pixel_margin = max(1, round(image.shape[1] * .0018))
    side = 2 * pixel_margin + 1
    mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (side, side)))
    restored = cv2.inpaint(color, mask, 3, cv2.INPAINT_TELEA)
    if image.shape[2] == 4:
        restored = np.dstack((restored, image[:, :, 3]))
    ok, data = cv2.imencode('.png', restored, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    if not ok:
        raise ValueError('Could not encode the flag PNG')
    return data.tobytes()


def main():
    cities = {city['ibgeId']: city for city in json.loads((ROOT / 'lib/br-cities.json').read_text())}
    areas = json.loads((ROOT / 'lib/city-flag-inscriptions.json').read_text())
    if cities.keys() != areas.keys():
        raise ValueError('The inscription review must cover every municipal flag')
    destination = ROOT / 'public/flags/br-cities/quiz'
    destination.mkdir(parents=True, exist_ok=True)
    variants = {}
    for code, polygons in areas.items():
        if not polygons:
            continue
        city = cities[code]
        original = (ROOT / 'public' / city['assetPath'].lstrip('/')).read_bytes()
        if sha256(original).hexdigest() != city['sha256']:
            raise ValueError(f'{code}: source image changed since review')
        data = render_flag(original, polygons)
        (destination / (code + '.png')).write_bytes(data)
        variants[code] = sha256(data).hexdigest()
    (ROOT / 'lib/city-flag-variants.json').write_text(json.dumps(variants, indent=2) + '\n')
    print(f'{len(cities)} reviewed flags, {len(variants)} versions rendered')


if __name__ == '__main__':
    main()
