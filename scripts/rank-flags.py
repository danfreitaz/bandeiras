#!/usr/bin/env python3
"""Build the server-only flag similarity table. Development: Inkscape, Pillow, NumPy."""
import concurrent.futures
import json
from itertools import combinations
import subprocess
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageCms

ROOT = Path(__file__).resolve().parents[1]
COUNTRIES = json.loads((ROOT / 'lib/countries.json').read_text())
CODES = [c['code'] for c in COUNTRIES]
PROFILE = ImageCms.buildTransformFromOpenProfiles(
    ImageCms.createProfile('sRGB'), ImageCms.createProfile('LAB'), 'RGB', 'LAB')
# Preserve the difference between green and red/orange, and between light and dark blue.
PALETTE = ['#ffffff','#000000','#888888','#da1729','#ff792f','#f8d230',
           '#008b45','#58ac40','#0086ae','#134ba0','#111e60','#76264b','#833c24','#b93328']

def lab(im):
    arr = np.asarray(ImageCms.applyTransform(im.convert('RGB'), PROFILE), dtype=np.float32)
    return arr

from PIL import ImageColor
palette = lab(Image.fromarray(np.array([[ImageColor.getrgb(c) for c in PALETTE]], dtype=np.uint8)))[0]

def features(path):
    img = Image.open(path).convert('RGBA')
    # A neutral transparent backing also makes Nepal's distinctive contour count.
    bg = Image.new('RGBA', img.size, '#a1a5aa')
    bg.alpha_composite(img)
    small = bg.convert('RGB').resize((24,16), Image.Resampling.BOX)
    arr = lab(small)
    labels = np.argmin(((arr[:,:,None,:]-palette[None,None,:,:])**2).sum(-1),axis=2)
    hist = np.bincount(labels.ravel(), minlength=len(PALETTE))/labels.size
    # Separate geometry from colors, so reversed tricolors remain close.
    dx = np.linalg.norm(np.diff(arr,axis=1),axis=2)
    dy = np.linalg.norm(np.diff(arr,axis=0),axis=2)
    edges = np.array([np.mean(dx),np.mean(dy),np.max(dx.mean(axis=0)),np.max(dy.mean(axis=1))])/100
    return arr,hist,edges

# Deliberate lookalikes, visually distinguishable by stripe order or a clear symbol.
PAIRS = [
 ('IE','CI'),('IE','IT'),('AU','NZ'),('GN','ML'),('QA','BH'),
 ('CO','EC'),('CO','VE'),('EC','VE'),('NO','IS'),('SE','FI'),('DK','NO'),
 ('SN','ML'),('CM','SN'),('GH','BO'),('HU','BG'),('HU','IR'),
 ('RU','SK'),('RU','SI'),('SK','SI'),('CZ','PH'),('PL','ID'),
 ('MC','PL'),('MC','SG'),('RO','MD'),('AD','MD'),('TD','MD'),
 ('GB','AU'),('US','LR'),('US','MY'),('LR','MY'),('CN','VN'),
 ('JP','BD'),('JP','PW'),('BD','PW'),('CH','DK'),('GR','UY'),
 ('EG','IQ'),('EG','YE'),('IQ','YE'),('SY','YE'),('JO','PS'),('PS','SD'),
 ('SM','VA'),('BF','GH'),('GT','HN'),('HN','NI'),('NI','SV'),
 ('GT','SV'),('SV','HN'),('GT','NI'),('CR','TH'),('CU','PR'),('CU','CZ'),
 ('NE','IN'),('IN','CI'),('IE','HU'),('NO','FI'),('IS','DK'),('IS','FI'),('IS','SE'),('NO','SE'),('AU','FJ'),('NZ','FJ'),('AU','TV'),('NZ','TV'),('FJ','TV'),('CN','MK'),('CN','ME'),('VN','KG'),('VN','MK'),('BR','GY'),('BR','SR'),('BR','ST'),('BR','BO'),('BR','BJ'),('IN','IE'),('NG','IE'),('NG','IT'),('FR','IT'),('FR','NL')
]
pairs = {frozenset(p) for p in PAIRS}
PRIMARY = {frozenset(p) for p in [
 ('IE','CI'),('AU','NZ'),('GN','ML'),('QA','BH'),('CO','EC'),('CO','VE'),
 ('EC','VE'),('NO','IS'),('DK','NO'),('SE','FI'),('JO','PS'),('JP','BD'),
 ('JP','PW'),('BD','PW'),('US','LR'),('US','MY'),('CN','VN'),
 ('RO','MD'),('TD','MD'),('AD','MD'),('ID','PL'),('MC','PL'),
 ('HN','NI'),('NI','SV'),('GT','SV'),('EG','IQ'),('EG','YE'),('IQ','YE')
]}
# Families with highly recognizable common geometry or heraldry.
for family in [
 ('NO','IS','DK','SE','FI'),
 ('AU','NZ','FJ','TV'),
 ('SV','HN','NI','GT'),
 ('US','LR','MY'),
 ('CO','EC','VE'),
 ('RO','TD','MD','AD'),
 ('EG','IQ','YE'),
 ('JO','PS','SD','AE','KW'),
 ('JP','BD','PW'),
 ('IE','CI','IT','NG','MX'),
 ('RU','SK','SI','RS','HR'),
]:
    PRIMARY.update(frozenset(pair) for pair in combinations(family,2))
# These nearly identical pairs remain separated for fair play.
EXCLUDED = {frozenset(p) for p in [('TD','RO'),('ID','MC'),('NL','LU')]}

def distance(a,b):
    ia,ha,ea=a; ib,hb,eb=b
    def pixels(x,y): return np.linalg.norm(x-y,axis=2).mean()/130
    direct=pixels(ia,ib)
    mirror=min(pixels(ia,ib[:,::-1]),pixels(ia,ib[::-1,:]),pixels(ia,ib[::-1,::-1]))
    # Mirrors are useful distractors, not exact matches.
    spatial=min(direct,mirror+0.07)
    palette_dist=np.abs(ha-hb).sum()/2
    structure=np.abs(ea-eb).mean()
    return .53*spatial+.35*palette_dist+.12*structure

def build():
    with tempfile.TemporaryDirectory() as tmp:
        def render(code):
            out=Path(tmp)/(code+'.png')
            subprocess.run(['inkscape',str(ROOT/'public/flags'/(code.lower()+'.svg')),
                '--export-type=png','--export-width=96','--export-height=64',
                '--export-filename='+str(out)],check=True,capture_output=True)
            return code,features(out)
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
            data=dict(executor.map(render,CODES))
    table={}
    for code in CODES:
        def score(other):
            pair=frozenset((code,other))
            return (0 if pair in PRIMARY else 1, distance(data[code],data[other])-(.32 if pair in pairs else 0))
        table[code]=sorted((c for c in CODES if c!=code and frozenset((c,code)) not in EXCLUDED),key=score)[:12]
    (ROOT/'lib/flag-similarity.json').write_text(json.dumps(table, separators=(',',':'))+'\n')
    for c in ['IE','CI','AU','NZ','BR','RO','TD','JP','US','CN','IN','NO','GH','NG']:
        print(c,table[c][:8])

if __name__=='__main__':
    build()
