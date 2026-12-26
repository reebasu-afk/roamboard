#!/usr/bin/env python3
"""Builds the "Roam Marker" fonts in assets/marker/ from Kalam and Caveat (both OFL).

Every letter is redrawn as marker ink. The tip's streaks run along that letter's own
strokes, ink pools at the edges and thins out where a stroke ends. The tones are stored
in the font itself (COLR v1, drawn in the text color), so the app shows plain text.
Each letter has three drawings that take turns, so doubled letters differ.

Only needed to change the look; the results are kept in assets/marker/. Needs:
pip install fonttools brotli numpy scipy scikit-image pillow
Usage: python scripts/marker-font.py [characters to try] [output folder]
"""
import io, os, sys, zlib
from multiprocessing import Pool

import numpy as np
from fontTools.colorLib.builder import buildCOLR
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
from scipy.signal import fftconvolve
from skimage.measure import approximate_polygon, find_contours
from skimage.morphology import skeletonize

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'node_modules/@fontsource')
K = 0.5  # pixels per font unit
ALTS = 3
# name, source, how much to thicken the strokes at normal weight and bold (font units)
FACES = [('latin', 'kalam/files/kalam-latin-400', 14, 29), ('latin-ext', 'kalam/files/kalam-latin-ext-400', 14, 29), ('cyrillic', 'caveat/files/caveat-cyrillic-600', 6, 19)]
# Opacity of the three tones, bottom to top, and the ink density at which the upper two start.
TONES = ((0.82, None), (0.46, -0.75), (0.66, 0.05))


def noise(rng, shape, sigma):
    n = nd.gaussian_filter(rng.standard_normal(shape), sigma, mode='wrap')
    return n / (n.std() + 1e-9)


def flow(mask):
    """Unit direction of the pen stroke at every pixel, and distance to the nearest stroke end."""
    sk = skeletonize(mask)
    ys, xs = np.nonzero(sk)
    if len(ys) < 6:
        return None, None
    # Direction of the middle line: averaged as a tensor, so opposite directions agree.
    f = sk.astype(float)
    r = 9.0
    yy, xx = np.mgrid[-24:25, -24:25].astype(float)
    g = np.exp(-(xx**2 + yy**2) / (2 * r * r))
    a, b = fftconvolve(f, g * (xx * xx - yy * yy), mode='same'), fftconvolve(f, g * 2 * xx * yy, mode='same')
    near = nd.distance_transform_edt(~sk, return_distances=False, return_indices=True)
    a, b = a[tuple(near)], b[tuple(near)]
    n = np.hypot(a, b) + 1e-9
    a, b = nd.gaussian_filter(a / n, 5), nd.gaussian_filter(b / n, 5)
    t = np.arctan2(b, a) / 2
    ends = sk & (nd.convolve(sk.astype(int), np.ones((3, 3), int), mode='constant') == 2)
    d = nd.distance_transform_edt(~ends) if ends.any() else np.full(mask.shape, 999.0)
    return (np.cos(t), np.sin(t)), d


def streaks(rng, dirs, mask, length=46):
    """Noise smeared along the stroke direction: the trace of a slightly dry felt tip."""
    src = noise(rng, mask.shape, 1.25) + 0.45 * noise(rng, mask.shape, 3)
    py, px = np.nonzero(mask)
    out, w = src[py, px].copy(), 1.0
    for sign in (1, -1):
        y, x = py.astype(float), px.astype(float)
        vx, vy = dirs[0][py, px] * sign, dirs[1][py, px] * sign
        for k in range(1, length, 2):
            x, y = x + vx * 2, y + vy * 2
            iy, ix = np.clip(np.rint(y).astype(int), 0, mask.shape[0] - 1), np.clip(np.rint(x).astype(int), 0, mask.shape[1] - 1)
            nx, ny = dirs[0][iy, ix], dirs[1][iy, ix]
            flip = np.where(nx * vx + ny * vy < 0, -1, 1)
            vx, vy = nx * flip, ny * flip
            q = 0.5 + 0.5 * np.cos(np.pi * k / length)
            out += q * src[iy, ix]
            w += q / 2
    f = np.zeros(mask.shape)
    f[py, px] = (out - out.mean()) / (out.std() + 1e-9)
    return f


def trace(field, level, ox, oy, tol, least):
    """Outline of field > level as smooth closed curves in font units."""
    out = []
    for c in find_contours(np.pad(field, 1, constant_values=field.min() - 1), level):
        if len(c) < 8 or np.hypot(*(c[0] - c[-1])) > 1:
            continue
        p = approximate_polygon(c, tol)[:-1]
        if len(p) < 4:
            continue
        x, y = (p[:, 1] - 1) / K + ox, oy - (p[:, 0] - 1) / K
        if abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2 < least:
            continue
        out.append([(int(round(u)), int(round(v))) for u, v in zip(x, y)])
    return out


def draw(job):
    path, ch, grow, seed = job
    font = ImageFont.truetype(path, int(1000 * K), layout_engine=ImageFont.Layout.BASIC)
    l, t, r, b = font.getbbox(ch, anchor='ls')
    if r <= l or b <= t:
        return []
    P = 26
    im = Image.new('L', (int(r - l) + 2 * P, int(b - t) + 2 * P))
    ImageDraw.Draw(im).text((P - l, P - t), ch, font=font, fill=255, anchor='ls')
    m = np.asarray(im) / 255.0
    inside = m > 0.5
    # Signed distance to the outline, softened a little so corners look inked, not cut.
    sd = nd.gaussian_filter(nd.distance_transform_edt(inside) - nd.distance_transform_edt(~inside), 1.3)
    ox, oy = (l - P) / K, (P - t) / K
    dirs, ends = flow(sd + grow * K > 0)
    out = []
    for v in range(ALTS):
        rng = np.random.default_rng(zlib.crc32(f'{ch}{v}{seed}'.encode()))
        body = sd + grow * K + 0.55 * noise(rng, m.shape, 9) + 0.22 * noise(rng, m.shape, 2.5)
        mask = body > 0
        layers = [trace(body, 0, ox, oy, 0.35, 60)]
        if dirs:
            rim = np.clip(body, 0, None)
            ink = 0.85 * streaks(rng, dirs, mask) + 0.45 * noise(rng, m.shape, 26) + 1.1 * np.exp(-rim / 2.6) - 0.9 * np.exp(-ends / 16)
            ink = nd.gaussian_filter(ink, 0.7)
            for _, level in TONES[1:]:
                f = np.minimum(ink - level, body * 0.6)  # never past the outline
                layers.append(trace(f, 0, ox, oy, 0.42, 90))
        out.append(layers)
    return out


def glyph(contours):
    pen = TTGlyphPen(None)
    for c in contours:
        pen.qCurveTo(*c, None)  # all points off the curve: a smooth closed spline
        pen.closePath()
    return pen.glyph()


def build(name, src, grow, bold, chars, out, pool):
    f = TTFont(os.path.join(SRC, src + '-normal.woff2'))
    f.flavor = None
    tmp = f'/tmp/marker-{name}.ttf'
    f.save(tmp)
    cmap = {c: g for c, g in f.getBestCmap().items() if not chars or chr(c) in chars}
    seen = {}
    for c, g in cmap.items():
        seen.setdefault(g, chr(c))
    drawn = pool.map(draw, [(tmp, ch, grow, 'b' if bold else 'r') for ch in seen.values()], chunksize=4)
    order, glyf, hmtx = ['.notdef'], {'.notdef': TTGlyphPen(None).glyph()}, {'.notdef': f['hmtx']['.notdef']}
    colr, sets = {}, [[] for _ in range(ALTS)]
    for (g, ch), alts in zip(seen.items(), drawn):
        adv = f['hmtx'][g][0]
        adv = round(adv * 0.82) if ch == " " else adv + (8 if bold and adv else 0)
        if not alts:
            order.append(g); glyf[g] = TTGlyphPen(None).glyph(); hmtx[g] = (adv, 0)
            continue
        for v, layers in enumerate(alts):
            n = g if v == 0 else f'{g}.m{v}'
            sets[v].append(n)
            order.append(n); glyf[n] = glyph(layers[0]); hmtx[n] = (adv, 0)
            paints = [{'Format': 10, 'Glyph': n, 'Paint': {'Format': 2, 'PaletteIndex': 0xFFFF, 'Alpha': TONES[0][0] if len(layers) > 1 else 0.9}}]
            for k, c in enumerate(layers[1:], 1):
                if c:
                    q = f'{n}.t{k}'
                    order.append(q); glyf[q] = glyph(c); hmtx[q] = (adv, 0)
                    paints.append({'Format': 10, 'Glyph': q, 'Paint': {'Format': 2, 'PaletteIndex': 0xFFFF, 'Alpha': TONES[k][0]}})
            colr[n] = {'Format': 1, 'Layers': paints}
    for t in ('GSUB', 'GPOS', 'GDEF', 'STAT', 'cvt ', 'fpgm', 'prep', 'GlyphOrder'):
        if t in f:
            del f[t]
    f.setGlyphOrder(order)
    f['glyf'].glyphs, f['glyf'].glyphOrder = glyf, order
    f['hmtx'].metrics = hmtx
    for t in f['cmap'].tables:
        t.cmap = {c: g for c, g in t.cmap.items() if c in cmap}
    for g in order:
        glyf[g].recalcBounds(f['glyf'])
        hmtx[g] = (hmtx[g][0], getattr(glyf[g], 'xMin', 0) or 0)
    f['maxp'].numGlyphs = len(order)
    f['post'].formatType = 3
    A = ['[' + ' '.join(s) + ']' for s in sets]
    fea = f'@A={A[0]};@B={A[1]};@C={A[2]};@Z=[{" ".join(g for g in ("space",) if g in glyf)}];' + 'lookup toB {sub @A by @B;} toB;lookup toC {sub @A by @C;} toC;feature calt {sub @A @A\' lookup toB;sub @B @A\' lookup toC;} calt;'
    addOpenTypeFeaturesFromString(f, fea.replace('@Z=[];', ''))
    for r in f['name'].names:  # the source names are reserved by their license
        if r.nameID in (1, 3, 4, 6, 16):
            r.string = 'RoamMarker' if r.nameID == 6 else 'Roam Marker'
    f['OS/2'].usWeightClass = 700 if bold else 400
    f['head'].fontRevision = 1.0
    stem = os.path.join(out, f'marker-{name}{"-bold" if bold else ""}')
    # The same letters without the tones, for people who turn the marker look off.
    plain = io.BytesIO(); f.save(plain); plain.seek(0)
    from fontTools import subset
    o = subset.Options(); o.layout_features = []; o.notdef_outline = True; o.name_IDs = ['*']
    p = TTFont(plain); s = subset.Subsetter(o); s.populate(unicodes=list(cmap)); s.subset(p); p.flavor = 'woff2'; p.save(stem + '-plain.woff2')
    f['COLR'] = buildCOLR(colr, version=1, glyphMap=f.getReverseGlyphMap())
    f.flavor = 'woff2'
    f.save(stem + '.woff2')
    print(name, 'bold' if bold else 'regular', len(seen), 'letters', os.path.getsize(stem + '.woff2') // 1024, 'KB', os.path.getsize(stem + '-plain.woff2') // 1024, 'KB plain')


if __name__ == '__main__':
    chars, out = (sys.argv[1] if len(sys.argv) > 1 else ''), (sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'assets/marker'))
    os.makedirs(out, exist_ok=True)
    with Pool() as pool:
        for name, src, grow, bold in FACES[: 1 if chars else None]:
            build(name, src, grow, 0, chars, out, pool)
            build(name, src, bold, 1, chars, out, pool)
