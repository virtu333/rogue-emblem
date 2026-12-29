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
import os
import sys

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'moments'))
from plates import MOMENTS, dithered, figure, kmeans, largest, nearest, save_indexed, tidy, to_lab, to_rgb, write_module  # noqa: E402

OUT = os.path.join(MOMENTS, 'hollow-sun')
LAND_W = 684  # the widest box is a phone on its side: 633 plate px
HERO_SCALE = 0.182  # the tallest hero is about 200 plate px
PALE_SCALE = 0.158  # head to boots about 256 plate px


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
        meta[name] = save_indexed(OUT, name, idx, pal, opaque)
    # The skies: each painting's own gradient, top to skyline.
    for name, l, steps in (('dawnSky', lab[0], 20), ('hollowSky', lab[1], 16)):
        rows = l[4 : top - 2].mean(1)
        at = np.linspace(0, len(rows) - 1, steps).round().astype(int)
        ramp = to_rgb(np.stack([rows[max(0, a - 3) : a + 4].mean(0) for a in at])[None])[0]
        meta[name] = ['#%02x%02x%02x' % tuple(int(v) for v in c) for c in ramp]
    return meta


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
        meta[name] = save_indexed(OUT, name, idx[:, cut], pal, opaque[:, cut])
    return meta


def pale(src):
    im = Image.open(os.path.join(src, 'c1.png')).convert('RGBA')

    def face(at, size):  # the face is a hundredth of the picture and what it is about
        return np.where(at[:, 0] < size[1] * 0.12, 9, 1)

    return save_indexed(OUT, 'pale-man', *figure(im, PALE_SCALE, 36, lines=0.3, boost=face))


def main():
    src = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    meta = {'land': lands(src), 'heroes': heroes(src), 'pale': pale(src)}
    write_module('hollowSunPlates.js', OUT, 'HOLLOW_SUN_PLATES', meta, 'tools/art/hollow-sun/build.py', 'Sizes, palettes and sky ramps')


if __name__ == '__main__':
    main()
