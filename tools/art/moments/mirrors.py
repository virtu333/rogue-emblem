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
        In the last two he is gone and his sword stands where he knelt. It does not stay there:
        it falls (hallOfMirrors.js), so it is taken out of both, what is behind it is filled in,
        and `sword` is the thing itself, upright on its point, cut from the door's painting.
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
# His sword in the paintings (2048 px): what to fill in, (x0, x1, y0, y1, how much of that width
# leans on its right side): the guard, its reflection, the ring in the water, blade and hilt.
SWORDS = {
    'day': [
        (926, 1005, 1238, 1258, 79), (926, 1005, 1612, 1640, 79),
        (940, 992, 1448, 1460, 52), (952, 978, 1170, 1700, 26),
    ],
    'door': [
        (920, 1006, 1244, 1262, 12), (920, 1006, 1610, 1636, 12),
        (944, 988, 1460, 1470, 44), (952, 977, 1184, 1700, 25),
    ],
}  # fmt: skip
# The sword itself in the door's painting: pommel, grip, guard with its ends and middle.
HILT = [
    (955, 971, 1187, 1196), (957, 970, 1195, 1248), (930, 995, 1249, 1256),
    (924, 933, 1247, 1258), (993, 1002, 1247, 1258), (954, 973, 1246, 1260),
]  # fmt: skip
BLADE = {'top': 1259, 'water': 1465, 'point': 1500, 'left': (955.5, 957), 'right': (970.5, 969)}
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


def without_sword(im, spans):
    """The painting with his sword gone: every row filled from both its sides, mirrored outwards."""
    out = np.asarray(im).astype(np.float64).copy()
    for x0, x1, y0, y1, lean in spans:
        i = np.arange(x1 - x0)
        t = np.clip((i + 0.5 - (x1 - x0 - lean)) / lean, 0, 1)
        t = (t * t * (3 - 2 * t))[None, :, None]
        rows = out[y0:y1]
        rows[:, x0:x1] = rows[:, x0 - 1 - i] * (1 - t) + rows[:, 2 * x1 - x0 - 1 - i] * t
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def sword(im, scale):
    """His sword alone, on its point, in Lab and where it is; what the water hides is made up."""
    a = np.asarray(im).astype(np.float64)
    x0, x1, y0, b = 900, 1030, 1186, BLADE
    out = np.zeros((b['point'] - y0, x1 - x0, 3))
    on = np.zeros(out.shape[:2], bool)
    for y in range(b['top'], b['point']):
        f = (y - b['top']) / (b['water'] - b['top'])
        left, right = (s[0] + (s[1] - s[0]) * min(f, 1) for s in (b['left'], b['right']))
        thin = 1 - max(0, (y - b['water']) / (b['point'] - b['water'])) ** 1.6
        mid = (left + right) / 2
        # Above the cloth the painting's own rows; below, the last clear ones again.
        row = y if y < b['water'] - 12 else b['water'] - 12 - (y - b['water'] + 12) % 40
        for x in range(int(mid - (mid - left) * thin), int(np.ceil(mid + (right - mid) * thin))):
            at = mid + (x + 0.5 - mid) / max(thin, 0.2)
            out[y - y0, x - x0] = a[row, int(np.clip(at, left, right - 0.01))]
            on[y - y0, x - x0] = True
    for l, r, t, u in HILT:
        out[t - y0:u - y0, l - x0:r - x0] = a[t:u, l:r]
        on[t - y0:u - y0, l - x0:r - x0] = True
    # Laid on the small pixels so that the blade fills whole ones.
    left = b['left'][0] - round(36 * scale) / scale - x0
    size = (round(88 * scale), round((b['point'] - y0) * scale))
    box = (left, 0, left + size[0] / scale, b['point'] - y0)
    al = np.asarray(Image.fromarray((on * 255).astype(np.uint8)).resize(size, Image.BOX, box)) / 255.0
    pre = Image.fromarray(np.where(on[..., None], out, 0).astype(np.uint8)).resize(size, Image.BOX, box)
    return to_lab(np.clip(np.asarray(pre) / np.maximum(al, 0.05)[..., None], 0, 255)), al > 0.45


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
    meta = {'names': [*FILES, 'sword'], 'sizes': SIZES, 'sword': {}}
    bare = {n: without_sword(big[n], spans) for n, spans in SWORDS.items()}
    for s, size in SIZES.items():
        for n, im in bare.items():
            lab[s][n] = shrunk(im, size)
        blade, on = sword(big['door'], size / big['door'].width)
        done = save_indexed(OUT, f'{s}-sword', nearest(blade, pal), pal, on)
        # (`axis`: the middle of the blade.)
        meta['sword'][s] = {'w': done['w'], 'h': done['h'], 'axis': round(round(36 * size / 2048) + 7.5 * size / 2048, 2)}
        every = np.ones((size, size), bool)
        for n, l in lab[s].items():
            on = differs(l, lab[s][FROM[n]], size) if n in FROM else every
            idx = tidy(nearest(dithered(l, 2.0), pal), l, pal, every)
            meta['palette'] = save_indexed(OUT, f'{s}-{n}', idx, pal, on)['palette']
    write_module('mirrorPlates.js', OUT, 'MIRROR_PLATES', meta, 'tools/art/moments/mirrors.py', 'Sizes and palette')


if __name__ == '__main__':
    main()
