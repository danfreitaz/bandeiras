#!/usr/bin/env python3
"""Regenerate reviewed municipal assets from the pinned Commons originals.

Maintenance only. Requires Python with lxml and Pillow, and Inkscape for SVG.
The build uses the checked-in PNGs and does not run this script.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha1, sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from lxml import etree
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
AGENT = 'BandeirasCatalog/1.0 (https://github.com/danfreitaz/bandeiras)'
MAX_BYTES = 24 * 1024 * 1024


def original(city, cache):
    expected = city['sourceRevision']['sha1']
    url = city['sourceAsset']
    if not re.fullmatch(r'[a-f0-9]{40}', expected) or urlparse(url).netloc != 'upload.wikimedia.org':
        raise ValueError('Invalid Commons source or SHA-1')
    cached = cache / expected
    if cached.exists() and sha1(cached.read_bytes()).hexdigest() == expected:
        return cached.read_bytes()
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={'User-Agent': AGENT}), timeout=20) as response:
                data = response.read(MAX_BYTES + 1)
            break
        except (HTTPError, URLError, TimeoutError) as error:
            transient = not isinstance(error, HTTPError) or error.code == 429 or error.code >= 500
            if attempt == 3 or not transient:
                raise
            retry_after = error.headers.get('Retry-After', '') if isinstance(error, HTTPError) else ''
            time.sleep(min(60, int(retry_after)) if retry_after.isdecimal() else 2 ** (attempt + 1))
    if len(data) > MAX_BYTES or sha1(data).hexdigest() != expected:
        raise ValueError('Commons original differs from the reviewed version')
    cached.write_bytes(data)
    return data


def static_svg(raw, city_id):
    tree = etree.fromstring(raw, parser=etree.XMLParser(resolve_entities=False, no_network=True))
    if tree.tag != '{http://www.w3.org/2000/svg}svg':
        raise ValueError('Invalid SVG root')
    # Fortaleza has a one-pixel Illustrator-only branch and a normal SVG fallback.
    if city_id == '2304400':
        for element in tree.findall('.//{http://www.w3.org/2000/svg}foreignObject'):
            if element.get('width') == element.get('height') == '1':
                element.getparent().remove(element)
        etree.cleanup_namespaces(tree)
    for element in tree.iter():
        if isinstance(element, etree._Entity):
            raise ValueError('Unresolved XML entity')
        if not isinstance(element.tag, str):
            continue
        if etree.QName(element).localname.lower() in {'script', 'foreignobject'}:
            raise ValueError('Active SVG content')
        for key, value in element.attrib.items():
            local = etree.QName(key).localname.lower()
            if (local.startswith('on') or
                    (local == 'href' and not value.startswith(('#', 'data:image/')))):
                raise ValueError('Event handler or external SVG resource')
        style = ' '.join(element.attrib.values()) + ' ' + (element.text or '')
        if '@import' in style.lower() or re.search(r"""url\(\s*["']?\s*[^#\s"']""", style, re.I):
            raise ValueError('External SVG style')
    return etree.tostring(tree)


def render(raw, source_url, city_id, output):
    if urlparse(source_url).path.lower().endswith('.svg'):
        subprocess.run(
            ['inkscape', '--pipe', '--export-type=png', '--export-width=720', f'--export-filename={output}'],
            input=static_svg(raw, city_id), capture_output=True, check=True, timeout=30,
        )
        with Image.open(output) as image:
            rgba = image.convert('RGBA')
    else:
        with Image.open(BytesIO(raw)) as image:
            if getattr(image, 'n_frames', 1) != 1:
                raise ValueError('Animated flag')
            rgba = image.convert('RGBA')
        rgba.thumbnail((720, 720), Image.Resampling.LANCZOS)
    if rgba.width < 140 or rgba.height < 80 or not 1.05 <= rgba.width / rgba.height <= 2.55:
        raise ValueError('Flag size or aspect ratio outside supported limits')
    if rgba.getextrema()[3] == (255, 255):
        rgba = rgba.convert('RGB')
    rgba.save(output, optimize=True)


def restore(city, cache):
    target = ROOT / 'public' / city['assetPath'].lstrip('/')
    if target.is_file() and sha256(target.read_bytes()).hexdigest() == city['sha256']:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as directory:
        output = Path(directory) / 'flag.png'
        render(original(city, cache), city['sourceAsset'], city['ibgeId'], output)
        if sha256(output.read_bytes()).hexdigest() != city['sha256']:
            raise ValueError(f"{city['ibgeId']}: PNG differs from the reviewed asset")
        output.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('ids', nargs='*', help='IBGE IDs to restore, or all if omitted')
    args = parser.parse_args()
    cities = json.loads((ROOT / 'lib/br-cities.json').read_text())
    by_id = {city['ibgeId']: city for city in cities}
    selected = [by_id[code] for code in args.ids] if args.ids else cities
    args.cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        for _ in pool.map(lambda city: restore(city, args.cache), selected):
            pass
    print(f'{len(selected)} ativos municipais conferidos')


if __name__ == '__main__':
    main()
