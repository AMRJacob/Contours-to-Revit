#!/usr/bin/env python3
"""Searcy zoning districts from the city's official zoning map PDF → data/zoning-searcy.json.

Usage: tools/build_zoning_searcy.py "Zoning Map 2024 - rev 19-Model.pdf"      (needs pymupdf, shapely, pyproj)

The PDF is a Civil 3D plot with one layer per district (ZONE-R1 …) drawn as solid fills. The fills of each layer
are merged into polygons, placed in Arkansas State Plane North (EPSG:3433, US ft) and written as lon/lat rings.

Placement: the sheet has no coordinates, but its geometry is the same as the Searcy zoning layer on ArcGIS Online
(services6.arcgis.com/eNPJk90aMrXNOKF8 … Zoning_Map, State Plane ft). Twelve extent edges (whole map, I-2, C-1)
give   X = X0 + S·x,  Y = Y0 − S·y   (x, y in PDF points, y down) with residuals under 1 ft, no rotation.
Check these numbers again if the city re-plots the sheet at a different size or position.
"""
import sys, json, collections
import pymupdf
from shapely.geometry import Polygon, box, mapping
from shapely.ops import unary_union
from pyproj import Transformer

S, X0, Y0 = 17.9507677, 1369081.16, 343076.484
LEGEND = box(2085, 1130, 2125, 1345)          # legend swatches sit on the district layers too
NAMES = {
    'C-1': 'Downtown Commercial', 'C-2': 'General Commercial', 'C-3': 'Low Intensity Commercial',
    'C-4': 'Regional & Open-Display Commercial', 'I-1': 'Light Industrial', 'I-2': 'General Industrial',
    'PUD': 'Planned Unit Development', 'R-1': 'Multi-Family Residential', 'R-2': 'Two-Family Residential',
    'R-3': 'Single-Family Residential - Small Lot', 'R-4': 'Single-Family Residential - Medium Lot',
    'R-5': 'Estate Residential', 'U-T': 'Urban Transitional', 'R-AH': 'Affordable Housing',
    'DS-O': 'Downtown Searcy Overlay District',
}
CODE = {'UT': 'U-T', 'RAH': 'R-AH', 'PUD': 'PUD'}


def polys_of(d):
    out, pts = [], []
    def flush():
        nonlocal pts
        if len(pts) >= 3: out.append(pts)
        pts = []
    for it in d['items']:
        if it[0] == 'l':
            a, b = it[1], it[2]
            if not pts or abs(pts[-1][0] - a.x) > 1e-6 or abs(pts[-1][1] - a.y) > 1e-6:
                flush(); pts = [(a.x, a.y)]
            pts.append((b.x, b.y))
        elif it[0] == 'c':
            a, b = it[1], it[4]
            if not pts: pts = [(a.x, a.y)]
            pts.append((b.x, b.y))
        elif it[0] == 're':
            r = it[1]; out.append([(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)])
        elif it[0] == 'qu':
            q = it[1]; out.append([(q.ul.x, q.ul.y), (q.ur.x, q.ur.y), (q.lr.x, q.lr.y), (q.ll.x, q.ll.y)])
    flush()
    res = []
    for q in out:
        g = Polygon(q)
        if not g.is_valid: g = g.buffer(0)
        if g.area > 0: res.append(g)
    return res


def main(path):
    page = pymupdf.open(path)[0]
    by, color, outlines = collections.defaultdict(list), {}, []
    for d in page.get_drawings():
        L = d.get('layer') or ''
        if L.startswith('ZONE-') and L != 'ZONE-TEXT' and d.get('fill'):
            by[L].extend(polys_of(d))
            color.setdefault(L, collections.Counter())[tuple(round(v * 255) for v in d['fill'])] += 1
        elif L == 'Overlay District' and d.get('fill'):
            outlines.extend(polys_of(d))
    tf = Transformer.from_crs(3433, 4326, always_xy=True)
    def ring(coords):
        r = []
        for x, y in coords:
            lon, lat = tf.transform(X0 + S * x, Y0 - S * y)
            r.append([round(lon, 6), round(lat, 6)])
        return r
    feats = []
    def add(code, geom, col, overlay=False):
        # Close hairline gaps between hatch tiles (0.15 pt ≈ 2.7 ft), then drop needless points (0.05 pt ≈ 1 ft).
        geom = geom.buffer(0.15, join_style=2).buffer(-0.15, join_style=2).simplify(0.05)
        for p in getattr(geom, 'geoms', [geom]):
            if LEGEND.contains(p.centroid) or p.area < 0.5: continue          # legend swatch / speck (< ~160 sf)
            rings = [ring(p.exterior.coords)] + [ring(h.coords) for h in p.interiors if Polygon(h).area >= 0.5]
            xs = [c[0] for c in rings[0]]; ys = [c[1] for c in rings[0]]
            f = {'zone': code, 'bbox': [min(xs), min(ys), max(xs), max(ys)], 'rings': rings}
            if overlay: f['overlay'] = True
            feats.append(f)
    colors = {}
    for L, gs in sorted(by.items()):
        raw = L[5:]
        code = CODE.get(raw) or f'{raw[0]}-{raw[1:]}'
        r, g, b = color[L].most_common(1)[0][0]
        colors[code] = f'#{r:02x}{g:02x}{b:02x}'
        add(code, unary_union(gs), colors[code])
    if outlines:
        colors['DS-O'] = '#e11d48'
        add('DS-O', unary_union(outlines).convex_hull if False else unary_union(outlines), colors['DS-O'], overlay=True)
    doc = {
        'city': 'Searcy', 'source': 'City of Searcy Engineering Dept, Zoning Map 2024 rev 19 (PDF)',
        'revised': '2025-03-27', 'revisionNote': 'Revised per Ordinance No. 2024-35 (3/27/25)',
        'names': NAMES, 'colors': colors, 'features': feats,
    }
    out = __file__.rsplit('/tools/', 1)[0] + '/data/zoning-searcy.json'
    json.dump(doc, open(out, 'w'), separators=(',', ':'))
    pts = sum(len(r) for f in feats for r in f['rings'])
    print(f'{len(feats)} polygons, {pts} points → {out}')
    for c in sorted(colors): print(c, colors[c], sum(1 for f in feats if f['zone'] == c))


if __name__ == '__main__':
    main(sys.argv[1])
