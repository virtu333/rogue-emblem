#!/usr/bin/env python3
"""Hollow Sun plates: turn the five paintings of the prologue's ending into pixel art.

    python3 -I tools/art/hollow-sun/build.py <folder with a1 a2 a3 b1 c1 .png>

Reads   a1 the fens at dawn · a2 the same, hollow · a3 the same, coming apart (all three
        aligned to the pixel) · b1 the four heroes from behind · c1 the pale man on his rock
Writes  assets/ui/moments/hollow-sun/*.png (indexed, transparent where the sky shows) and
        src/art/keyart/hollowSunPlates.js (sizes, palettes, sky ramps: generated)
Then    npx prettier --write src/art/keyart/hollowSunPlates.js && npm run sync-assets

The paintings are not in the repo (docs/specs/prologue-chapter.md, "The hollow sun"). Seeded:
the same paintings give the same files. numpy and Pillow only.
"""
import hashlib
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'ui', 'moments', 'hollow-sun')
MODULE = os.path.join(ROOT, 'src', 'art', 'keyart', 'hollowSunPlates.js')
LAND_W = 684  # the widest box is a phone on its side: 633 plate px
HERO_SCALE = 0.182  # the tallest hero is about 200 plate px
PALE_SCALE = 0.158  # head to boots about 256 plate px
BAYER = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) + 0.5) / 16


def to_lab(rgb):
    c = rgb.astype(np.float64) / 255
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    x = c @ m.T / np.array([0.95047, 1, 1.08883])
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def to_rgb(lab):
    fy = (lab[..., 0] + 16) / 116
    f = np.stack([fy + lab[..., 1] / 500, fy, fy - lab[..., 2] / 200], -1)
    x = np.where(f > 0.206893, f**3, (f - 16 / 116) / 7.787) * np.array([0.95047, 1, 1.08883])
    m = np.linalg.inv(np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]))
    c = np.clip(x @ m.T, 0, 1)
    c = np.where(c > 0.0031308, 1.055 * c ** (1 / 2.4) - 0.055, 12.92 * c)
    return np.clip(np.round(c * 255), 0, 255).astype(np.uint8)


def kmeans(lab, k, seed=7, rounds=30, weights=None):
    rng = np.random.default_rng(seed)
    p = None if weights is None else weights / weights.sum()
    pts = lab[rng.choice(len(lab), min(len(lab), 24000), replace=len(lab) < 24000, p=p)]
    centres = [pts[rng.integers(len(pts))]]
    d = ((pts - centres[0]) ** 2).sum(1)
    for _ in range(k - 1):  # k-means++: far colours get their own entry
        centres.append(pts[rng.choice(len(pts), p=d / d.sum())])
        d = np.minimum(d, ((pts - centres[-1]) ** 2).sum(1))
    c = np.array(centres)
    for _ in range(rounds):
        near = ((pts[:, None] - c[None]) ** 2).sum(-1).argmin(1)
        for i in range(k):
            m = near == i
            if m.any():
                c[i] = pts[m].mean(0)
    return c[np.argsort(c[:, 0])]


def nearest(lab, pal):
    out = np.empty(lab.shape[:2], np.int64)
    for y in range(lab.shape[0]):
        out[y] = ((lab[y][:, None] - pal[None]) ** 2).sum(-1).argmin(1)
    return out


def tidy(idx, lab, pal, opaque):
    """A pixel unlike all four neighbours joins the nearest of them, unless it is a real accent."""
    h, w = idx.shape
    pad = np.pad(idx, 1, mode='edge')
    around = np.stack([pad[:-2, 1:-1], pad[2:, 1:-1], pad[1:-1, :-2], pad[1:-1, 2:]])
    alone = (around != idx[None]).all(0) & opaque
    out = idx.copy()
    for y, x in zip(*np.nonzero(alone)):
        c = [i for i in around[:, y, x] if i >= 0]
        if not c:
            continue
        d = [((lab[y, x] - pal[i]) ** 2).sum() for i in c]
        if min(d) < 170:
            out[y, x] = c[int(np.argmin(d))]
    return out


def dithered(lab, amount):
    h, w = lab.shape[:2]
    b = np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w]
    out = lab.copy()
    out[..., 0] += (b - 0.5) * amount
    return out


def save_indexed(name, idx, pal, opaque):
    """Index 0 is transparent; colours follow."""
    rgb = to_rgb(pal[None])[0]
    im = Image.fromarray(np.where(opaque, idx + 1, 0).astype(np.uint8), 'P')
    im.putpalette([0, 0, 0] + rgb.reshape(-1).tolist())
    path = os.path.join(OUT, f'{name}.png')
    im.save(path, optimize=True, transparency=0)  # no colour profile: read back exactly
    hexes = ['#%02x%02x%02x' % tuple(int(v) for v in c) for c in rgb]
    print(f'{name}: {im.width}x{im.height}, {len(hexes)} colours, {os.path.getsize(path) // 1024} KB')
    return {'w': im.width, 'h': im.height, 'palette': hexes}


def lands(src):
    """Dawn, hollow and apart: one skyline, so a pixel can change world without a seam."""
    big = [Image.open(os.path.join(src, f'{n}.png')).convert('RGB') for n in ('a1', 'a2', 'a3')]
    w0, h0 = big[0].size
    h = round(LAND_W * h0 / w0)
    small = [np.asarray(b.resize((LAND_W, h), Image.LANCZOS)) for b in big]
    # The skyline: the last row of clear sky, read where hills and sky differ most (dawn).
    lab = [to_lab(s) for s in small]
    line = []
    for x in range(LAND_W):
        col = lab[0][:, x]
        y = int(h * 0.3)
        while y < h * 0.45 and not (col[y, 2] < 8 and col[y, 0] < 74):
            y += 1
        line.append(y)
    line = np.array(line)
    line = np.array([int(np.median(line[max(0, x - 2) : x + 3])) for x in range(LAND_W)])
    top = int(line.min())
    yy = np.arange(top, h)[:, None]
    opaque = yy >= line[None]
    meta = {'skyline': int(np.median(line[LAND_W // 2 - 20 : LAND_W // 2 + 20])) - top}
    for name, l, k, seed in (('dawn', lab[0], 52, 7), ('hollow', lab[1], 40, 7), ('apart', lab[2], 44, 7)):
        l = l[top:]
        pts = l[np.broadcast_to(opaque, l.shape[:2])]
        # Rare colours (the water's gold, the light in the cracks) weigh more than fog.
        chroma = np.hypot(pts[:, 1], pts[:, 2])
        pal = kmeans(pts, k, seed, weights=1 + (chroma / 12) ** 2 + (pts[:, 0] > 70) * 2)
        idx = tidy(nearest(dithered(l, 2.4), pal), l, pal, opaque)
        meta[name] = save_indexed(name, idx, pal, opaque)
    # The skies: each painting's own gradient, top to skyline.
    for name, l, steps in (('dawnSky', lab[0], 20), ('hollowSky', lab[1], 16)):
        rows = l[4 : top - 2].mean(1)
        at = np.linspace(0, len(rows) - 1, steps).round().astype(int)
        ramp = to_rgb(np.stack([rows[max(0, a - 3) : a + 4].mean(0) for a in at])[None])[0]
        meta[name] = ['#%02x%02x%02x' % tuple(int(v) for v in c) for c in ramp]
    return meta


def figure(im, scale, k, lines=0.42, seed=7, boost=None):
    """A painted figure as a sprite: hard edge, dark lines kept where shrinking thins them."""
    a = np.asarray(im.convert('RGBA')).astype(np.float64)
    al = a[..., 3:] / 255
    pre = Image.fromarray((a[..., :3] * al).astype(np.uint8))
    size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
    alpha = np.asarray(Image.fromarray((al[..., 0] * 255).astype(np.uint8)).resize(size, Image.BOX)) / 255.0
    rgb = np.asarray(pre.resize(size, Image.LANCZOS)).astype(np.float64) / np.maximum(alpha, 0.05)[..., None]
    rgb = np.clip(rgb, 0, 255)
    # The darkest tone in each cell, mixed back in: thin outlines survive.
    step = 1 / scale
    lum = np.where(al[..., 0] > 0.6, a[..., :3] @ [0.3, 0.59, 0.11], 255)
    dark = np.zeros(size[::-1])
    for y in range(size[1]):
        y0, y1 = int(y * step), max(int(y * step) + 1, int((y + 1) * step))
        band = np.sort(lum[y0:y1], axis=0)
        for x in range(size[0]):
            x0, x1 = int(x * step), max(int(x * step) + 1, int((x + 1) * step))
            dark[y, x] = np.quantile(band[:, x0:x1], 0.16)
    here = rgb @ [0.3, 0.59, 0.11]
    pull = np.clip((here - dark - 14) / 60, 0, 1) * lines
    rgb = rgb * (1 - pull[..., None])
    opaque = alpha > 0.5
    lab = to_lab(rgb)
    pts = lab[opaque]
    chroma = np.hypot(pts[:, 1], pts[:, 2])
    w = 1 + (chroma / 16) ** 1.5
    if boost is not None:
        w = w * boost(np.argwhere(opaque), size)
    pal = kmeans(pts, k, seed, weights=w)
    idx = tidy(nearest(lab, pal), lab, pal, opaque)
    return idx, pal, opaque


def largest(opaque):
    """Only the body: shrunk to pixels, a bowstring and a loose thread are left as scraps."""
    h, w = opaque.shape
    seen = np.zeros_like(opaque)
    best = None
    for start in zip(*np.nonzero(opaque)):
        if seen[start]:
            continue
        seen[start] = True
        stack, part = [start], []
        while stack:
            y, x = stack.pop()
            part.append((y, x))
            for b in range(max(0, y - 1), min(h, y + 2)):
                for a in range(max(0, x - 1), min(w, x + 2)):
                    if opaque[b, a] and not seen[b, a]:
                        seen[b, a] = True
                        stack.append((b, a))
        if best is None or len(part) > len(best):
            best = part
    out = np.zeros_like(opaque)
    out[tuple(np.array(best).T)] = True
    return out


def heroes(src):
    im = Image.open(os.path.join(src, 'b1.png')).convert('RGBA')
    alpha = np.asarray(im)[..., 3] > 60
    cols = np.nonzero(alpha.sum(0) > 0)[0]
    runs, start = [], cols[0]
    for a, b in zip(cols, cols[1:]):
        if b - a > 24:
            runs.append((start, a))
            start = b
    runs.append((start, cols[-1]))
    runs = [r for r in runs if r[1] - r[0] > 120]
    assert len(runs) == 4, runs
    feet = np.nonzero(alpha.any(1))[0][-1]
    meta = {}
    for name, (x0, x1) in zip(('gaspar', 'edric', 'sera', 'tamsin'), runs):
        rows = np.nonzero(alpha[:, x0 : x1 + 1].any(1))[0]
        crop = im.crop((int(x0), int(rows[0]), int(x1) + 1, int(feet) + 1))
        idx, pal, opaque = figure(crop, HERO_SCALE, 26)
        opaque = largest(opaque)
        keep = np.nonzero(opaque.any(0))[0]
        cut = slice(keep[0], keep[-1] + 1)
        meta[name] = save_indexed(name, idx[:, cut], pal, opaque[:, cut])
    return meta


def pale(src):
    im = Image.open(os.path.join(src, 'c1.png')).convert('RGBA')

    def face(at, size):  # the face is a hundredth of the picture and what it is about
        return np.where(at[:, 0] < size[1] * 0.12, 9, 1)

    return save_indexed('pale-man', *figure(im, PALE_SCALE, 36, lines=0.3, boost=face))


def main():
    src = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    meta = {'land': lands(src), 'heroes': heroes(src), 'pale': pale(src)}
    digest = hashlib.sha256()
    for name in sorted(os.listdir(OUT)):
        with open(os.path.join(OUT, name), 'rb') as f:
            digest.update(f.read())
    meta = {'version': digest.hexdigest()[:8], **meta}  # the URLs' cache key
    body = json.dumps(meta, indent=2)
    with open(MODULE, 'w') as f:
        f.write('// hollowSunPlates.js: GENERATED by tools/art/hollow-sun/build.py, never edited by hand.\n')
        f.write('// Sizes, palettes and sky ramps of assets/ui/moments/hollow-sun/*.png.\n')
        f.write(f'export const HOLLOW_SUN_PLATES = {body};\n')


if __name__ == '__main__':
    main()
