#!/usr/bin/env python3
"""The Lieutenant's mirrors: the plates of the pictures before his battle and after his fall.

    python3 -I tools/art/moments/mirrors.py <folder with m0-whole m1-half m1-turned m2-broken m3-daylight m4-door .png>

Reads   six paintings of one hall, aligned to the pixel: he stands with his back to us · half
        way round · he and every reflection face us · the side mirrors broken, he kneels · the
        last one broken too, a morning behind it · the same, a door behind it
Writes  assets/ui/moments/mirrors/*.png, for a phone upright and big windows (`tall`) and for a
        phone on its side (`wide`): the first whole, the others only where they differ from the
        one before (`half` and `turned` from `whole`, `broken` too, `day` and `door` from
        `broken`); and src/art/keyart/mirrorPlates.js (sizes and the one palette: generated)
Then    npx prettier --write src/art/keyart/mirrorPlates.js && npm run sync-assets

Every movement is made by the game (hallOfMirrors.js).
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plates import MOMENTS, dithered, kmeans, nearest, save_indexed, tidy, to_lab, write_module  # noqa: E402

OUT = os.path.join(MOMENTS, 'mirrors')
SIZES = {'tall': 684, 'wide': 424}
FILES = {
    'whole': 'm0-whole', 'half': 'm1-half', 'turned': 'm1-turned', 'broken': 'm2-broken',
    'day': 'm3-daylight', 'door': 'm4-door',
}  # fmt: skip
FROM = {'half': 'whole', 'turned': 'whole', 'broken': 'whole', 'day': 'broken', 'door': 'broken'}
COLORS = 118
LUMA = np.array([0.3, 0.59, 0.11])
# Where small things matter more than their size: the two faces, the man (684 px measures).
FOCUS = [((296, 392, 352, 482), 5), ((302, 360, 152, 232), 5), ((246, 440, 396, 548), 2)]


def shrunk(im, size):
    """Smaller, with thin dark lines kept where shrinking thins them."""
    a = np.asarray(im.resize((size, size), Image.LANCZOS)).astype(np.float64)
    low = im.convert('L').filter(ImageFilter.MinFilter(3)).resize((size, size), Image.BOX)
    here = a @ LUMA
    pull = np.clip((here - np.asarray(low).astype(np.float64) - 12) / 60, 0, 1) * 0.34
    return to_lab(np.clip(a * (1 - pull[..., None]), 0, 255))


def differs(a, b, size):
    """Where two paintings are not the same, a little generously, without specks."""
    far = np.sqrt(((a - b) ** 2).sum(-1))
    im = Image.fromarray(np.clip(far * 8, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))
    on = np.asarray(im) > 44
    im = Image.fromarray((on * 255).astype(np.uint8))
    im = im.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(7))
    return np.asarray(im) > 0


def main():
    src = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    big = {n: Image.open(os.path.join(src, f'{f}.png')).convert('RGB') for n, f in FILES.items()}
    lab = {s: {n: shrunk(im, size) for n, im in big.items()} for s, size in SIZES.items()}
    # One palette for all of it, so a pixel can change picture without changing color.
    pts, weights = [], []
    for n, l in lab['tall'].items():
        w = 1 + (np.hypot(l[..., 1], l[..., 2]) / 20) ** 1.6
        for (x0, x1, y0, y1), more in FOCUS:
            w[y0:y1, x0:x1] *= more
        if n in FROM:  # what is the same as before has had its say
            w = np.where(differs(l, lab['tall'][FROM[n]], 684), w, w * 0.12)
        pts.append(l.reshape(-1, 3))
        weights.append(w.reshape(-1))
    pal = kmeans(np.concatenate(pts), COLORS, 7, weights=np.concatenate(weights))
    meta = {'names': list(FILES), 'sizes': SIZES}
    for s, size in SIZES.items():
        every = np.ones((size, size), bool)
        for n, l in lab[s].items():
            on = differs(l, lab[s][FROM[n]], size) if n in FROM else every
            idx = tidy(nearest(dithered(l, 2.0), pal), l, pal, every)
            meta['palette'] = save_indexed(OUT, f'{s}-{n}', idx, pal, on)['palette']
    write_module('mirrorPlates.js', OUT, 'MIRROR_PLATES', meta, 'tools/art/moments/mirrors.py', 'Sizes and palette')


if __name__ == '__main__':
    main()
