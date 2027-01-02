#!/usr/bin/env python3
"""The Home Base camp: turn its three paintings into the game's pixels.

    python3 -I tools/art/camp/build.py <folder with full, bare and flames .png>

Reads   full    the camp, with its fire, pennant and hollow sun
        bare    the same painting without those three (aligned to the pixel)
        flames  eight frames of the fire on black
Writes  assets/ui/moments/camp/*.png: `ground` (the still painting), `flames`, `sun`;
        src/art/keyart/campPlates.js: sizes and where each one sits (generated)
Then    npx prettier --write src/art/keyart/campPlates.js && npm run sync-assets

The paintings are in the project's review folder (reviews/home-base-camp/source), not the repo.
Seeded: the same paintings give the same files. numpy and Pillow only.
"""
import os
import sys

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'moments'))
from plates import MOMENTS, dithered, kmeans, nearest, save_indexed, tidy, to_lab, write_module  # noqa: E402

OUT = os.path.join(MOMENTS, 'camp')
# The sprites are 128 px squares; on a 560 px ground a lord at the sprite's own pixel size stands
# as tall as a tent's door, so the people and the painting share one pixel grid.
SIDE = 560
# Boxes in the painting, as shares of its side: x0, y0, x1, y1.
FIRE = (0.44, 0.56, 0.56, 0.735)
PENNANT = (0.645, 0.28, 0.745, 0.35)
SUN = (0.76, 0.05, 0.89, 0.18)
FLAME_W = 36  # the fire's width between its stones


def box(share):
    return [round(v * SIDE) for v in share]


def small(im):
    return np.asarray(im.convert('RGB').resize((SIDE, SIDE), Image.LANCZOS)).astype(np.float64)


def weights(pts, by):
    """Rare strong colours (firelight, crimson) weigh more than grass."""
    return 1 + (np.hypot(pts[:, 1], pts[:, 2]) / by) ** 1.6 + (pts[:, 0] > 60) * 3


def ground(full, bare):
    out = full.copy()
    for share in (FIRE, PENNANT, SUN):
        x0, y0, x1, y1 = box(share)
        out[y0:y1, x0:x1] = bare[y0:y1, x0:x1]
    lab = to_lab(out)
    pal = kmeans(lab.reshape(-1, 3), 72, 7, weights=weights(lab.reshape(-1, 3), 14))
    opaque = np.ones(lab.shape[:2], bool)
    idx = tidy(nearest(dithered(lab, 2.2), pal), lab, pal, opaque)
    return save_indexed(OUT, 'ground', idx, pal, opaque)


def cut(name, rgb, opaque, k, at):
    """A piece on its own, trimmed to what is drawn; `x`, `y` are its corner on the ground."""
    rows, cols = np.nonzero(opaque.any(1))[0], np.nonzero(opaque.any(0))[0]
    ys, xs = slice(rows[0], rows[-1] + 1), slice(cols[0], cols[-1] + 1)
    lab = to_lab(rgb)
    pts = lab[opaque]
    pal = kmeans(pts, k, 7)
    made = save_indexed(OUT, name, nearest(lab, pal)[ys, xs], pal, opaque[ys, xs])
    return {'x': int(at[0] + cols[0]), 'y': int(at[1] + rows[0]), 'w': made['w'], 'h': made['h']}


def sun(full):
    x0, y0, x1, y1 = box(SUN)
    rgb = full[y0:y1, x0:x1]
    lum = rgb @ [0.3, 0.59, 0.11]
    ys, xs = np.nonzero(lum > 90)  # the ring
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    r = (xs.max() - xs.min()) / 2
    yy, xx = np.mgrid[: rgb.shape[0], : rgb.shape[1]]
    return cut('sun', rgb, np.hypot(xx - cx, yy - cy) <= r + 3, 16, (x0, y0))


def flames(src):
    a = np.asarray(Image.open(os.path.join(src, 'flames.png')).convert('RGB')).astype(np.float64)
    step = a.shape[1] / 8
    lit = a.max(-1) > 110
    rows = np.nonzero(lit.sum(1) > 20)[0]
    foot = rows[-1] + 1
    wide = [np.nonzero(lit[:, round(i * step) : round((i + 1) * step)].any(0))[0] for i in range(8)]
    scale = FLAME_W / max(w[-1] - w[0] + 1 for w in wide)
    h = int(np.ceil((foot - np.nonzero(lit.any(1))[0][0]) * scale)) + 1
    w = FLAME_W + 4
    sheet = np.zeros((h, w * 8, 3))
    for i, cols in enumerate(wide):
        mid = round(i * step) + (cols[0] + cols[-1]) / 2
        # Point samples: the sheet has hard pixels already, and averaging would grey their edges.
        ys = np.clip((foot - (h - np.arange(h) - 0.5) / scale).astype(int), 0, a.shape[0] - 1)
        xs = np.clip((mid + (np.arange(w) - w / 2 + 0.5) / scale).astype(int), 0, a.shape[1] - 1)
        sheet[:, i * w : (i + 1) * w] = a[ys][:, xs]
    opaque = sheet.max(-1) > 110
    lab = to_lab(sheet)
    pal = kmeans(lab[opaque], 7, 7)
    save_indexed(OUT, 'flames', nearest(lab, pal), pal, opaque)
    return {'w': w, 'h': h, 'frames': 8}


def main():
    src = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    full, bare = (small(Image.open(os.path.join(src, f'{n}.png'))) for n in ('full', 'bare'))
    ground(full, bare)
    meta = {'side': SIDE, 'flames': flames(src), 'sun': sun(full)}
    write_module('campPlates.js', OUT, 'CAMP_PLATES', meta, 'tools/art/camp/build.py', 'Sizes and places')


if __name__ == '__main__':
    main()
