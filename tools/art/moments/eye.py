#!/usr/bin/env python3
"""The thing below wakes: the plates of the picture before the last battle.

    python3 -I tools/art/moments/eye.py <folder with shut open hundreds .png>

Reads   shut the wall of folds, closed · open the same wall with its one eye open ·
        hundreds the same with small eyes all over it (848x480 film stills, one framing)
Writes  assets/ui/moments/eye/*.png, for a phone upright (`tall`) and on its side (`wide`):
        the wall shut and open, the iris alone, the stair with its lantern; and
        src/art/keyart/eyePlates.js (sizes, palette, the slit, the open lids, where the
        small eyes are: generated)
Then    npx prettier --write src/art/keyart/eyePlates.js && npm run sync-assets

The water, every small eye and all movement are drawn by the game (eyeWakes.js).
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plates import MOMENTS, dithered, kmeans, nearest, save_indexed, tidy, to_lab, write_module  # noqa: E402

OUT = os.path.join(MOMENTS, 'eye')
SCALES = {'tall': 1.15, 'wide': 0.75}  # upright the wall fills 415 of 633 rows, sideways 271 of 293
WATER = 361  # the waterline of the stills
TOP, BOTTOM = 86, 358  # the open eye, corner to corner
IRIS = (418.5, 226.0, 66, 104)  # middle and reach
LUMA = np.array([0.3, 0.59, 0.11])
# The stair, the pier and the pillar with its arch: what stands before the wall.
FORE = [
    (697, -2), (707, 14), (719, 44), (729, 68), (736, 90), (740, 120), (739, 135), (745, 152), (747, 200),
    (747, 290), (744, 312), (740, 331), (741, 341), (736, 346), (724, 346), (688, 362), (645, 379), (647, 383),
    (656, 383), (711, 412), (716, 415), (712, 423), (696, 426), (661, 434), (574, 445), (552, 457), (514, 465),
    (477, 471), (437, 481), (850, 481), (850, -2),
]  # fmt: skip


def still(src, name):
    return np.asarray(Image.open(os.path.join(src, f'{name}.png')).convert('RGB')).astype(np.float64)


def luma(a, radius):
    im = Image.fromarray(np.clip(a @ LUMA, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(radius))).astype(np.float64)


def eased(a, median, mean):
    p = np.pad(a, median, mode='edge')
    a = np.array([np.median(p[i : i + 2 * median + 1]) for i in range(len(a))])
    p = np.pad(a, mean, mode='edge')
    return np.convolve(p, np.ones(2 * mean + 1) / (2 * mean + 1), 'valid')


def lids(open_):
    """The open eye's two edges, row by row: outward from the iris, over the black, to the lid."""
    lum = luma(open_, 0.6)
    edges = ([], [])
    for y in range(TOP, BOTTOM + 1):
        c = int(round(np.interp(y, [86, 130, 222, 300, 358], [404, 410, 416, 412, 404])))
        k = 1 - ((y - 222) / 82) ** 2
        for out, d in zip(edges, (-1, 1)):
            x, run = c + d * int(max(0, k) ** 0.5 * 42), 0
            while 330 < x < 520:
                v = lum[y, x]
                if v < 21:
                    run += 1
                elif v > 27:
                    if run >= 2:
                        break
                    run = 0
                x += d
            out.append(x)
    return [eased(np.array(e, float), 6, 3) for e in edges]


def slit(shut):
    """The shut lids' line: the darkest path down the wall."""
    dark = luma(shut, 0.8)[: BOTTOM + 1, 370:460]
    n = dark.shape[1]
    cost = dark[0] + abs(np.arange(n) + 370 - 404) * 2
    back = np.zeros(dark.shape, int)
    for y in range(1, len(dark)):
        a = np.stack([np.pad(cost, 1, constant_values=1e9)[i : i + n] + (1.5 if i != 1 else 0) for i in range(3)])
        step = a.argmin(0)
        back[y] = np.arange(n) + step - 1
        cost = a.min(0) + dark[y]
    x = int((cost + abs(np.arange(n) + 370 - 398) * 3).argmin())
    path = []
    for y in range(len(dark) - 1, -1, -1):
        path.append(x + 370)
        x = back[y, x]
    return eased(np.array(path[::-1], float), 2, 4)


def small_eyes(hundreds, shut, open_, left, right):
    """Where the still has its small eyes, how big, and which way the fold they sit in runs."""
    gold = luma(np.repeat((hundreds[..., 0] - hundreds[..., 2])[..., None], 3, 2), 0.7)
    lit = luma(np.repeat((open_[..., 0] - open_[..., 2])[..., None], 3, 2), 2)
    on = (gold > 30) & (hundreds[..., 0] > 74) & (gold > lit * 0.8 + 18)  # not the light on the folds
    on[WATER - 3 :] = False
    mask = Image.new('L', (848, 480), 0)
    ImageDraw.Draw(mask).polygon(FORE, fill=255)
    on &= np.asarray(mask.filter(ImageFilter.MaxFilter(9))) == 0
    for y in range(TOP - 8, BOTTOM + 1):
        i = max(0, y - TOP)
        on[y, int(left[i]) - 9 : int(right[i]) + 10] = False
    lum = luma(shut, 1.2)
    gy, gx = np.gradient(lum)
    tensor = [luma(np.repeat((t - t.min())[..., None] / np.ptp(t) * 255, 3, 2), 5) / 255 * np.ptp(t) + t.min()
              for t in (gx * gx, gy * gy, gx * gy)]  # fmt: skip
    turn = 0.5 * np.arctan2(2 * tensor[2], tensor[0] - tensor[1]) + np.pi / 2
    seen = np.zeros_like(on)
    eyes = []
    for start in zip(*np.nonzero(on)):
        if seen[start]:
            continue
        seen[start] = True
        stack, part = [start], []
        while stack:
            a, b = stack.pop()
            part.append((a, b))
            for u in range(max(0, a - 1), min(480, a + 2)):
                for v in range(max(0, b - 1), min(848, b + 2)):
                    if on[u, v] and not seen[u, v]:
                        seen[u, v] = True
                        stack.append((u, v))
        p = np.array(part)
        h, w = np.ptp(p[:, 0]) + 1, np.ptp(p[:, 1]) + 1
        if len(p) < 5 or max(h, w) > 24 or min(h, w) / max(h, w) < 0.5:
            continue
        cy, cx = p[:, 0].min() + h / 2, p[:, 1].min() + w / 2
        ring = gold[p[:, 0], p[:, 1]].max()
        if (w + h) / 4 > 3.4 and gold[int(cy), int(cx)] > ring * 0.62:
            continue  # no pupil: a fold's lit edge
        a = float(turn[int(cy), int(cx)])
        a = (a + np.pi / 2) % np.pi - np.pi / 2
        eyes.append([round(float(cx), 1), round(float(cy), 1), round((w + h) / 4, 2), round(a, 2)])
    apart = []
    for e in sorted(eyes, key=lambda e: -e[2]):
        if all(np.hypot(e[0] - o[0], e[1] - o[1]) > (e[2] + o[2]) * 1.7 for o in apart):
            apart.append(e)
    return sorted(apart, key=lambda e: (e[1], e[0]))


def spread(idx, whole, steps=14):
    """The wall goes on a little way behind the pillar: it sways, and must not show its edge."""
    idx, whole = idx.copy(), whole.copy()
    for _ in range(steps):
        for shift, axis in ((1, 1), (-1, 1), (1, 0), (-1, 0)):
            near, there = np.roll(idx, shift, axis), np.roll(whole, shift, axis)
            fill = there & ~whole
            idx[fill] = near[fill]
            whole |= fill
    return idx, whole


def main():
    src = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    shut, open_, hundreds = (still(src, n) for n in ('shut', 'open', 'hundreds'))
    left, right = lids(open_)
    line = slit(shut)
    eyes = small_eyes(hundreds, shut, open_, left, right)
    print(len(eyes), 'small eyes')
    # The iris alone: its fire over black, the pupil closed over with the fire at its rim.
    cx, cy, rx, ry = IRIS
    yy, xx = np.mgrid[:480, :848].astype(float)
    far = np.hypot((xx - cx) / rx, (yy - cy) / ry)
    inside = np.zeros((480, 848), bool)
    for i, y in enumerate(range(TOP, BOTTOM + 1)):
        inside[y] = (xx[y] > left[i] + 2) & (xx[y] < right[i] - 2)
    bare = np.where(inside[..., None], open_, (10, 8, 15))  # an iris that slides brings no lid along
    meta = {'waterline': WATER, 'top': TOP}
    fore = Image.new('L', (848 * 4, 480 * 4), 0)
    ImageDraw.Draw(fore).polygon([(x * 4, y * 4) for x, y in FORE], fill=255)
    # One palette for everything, picked at the larger size: the gold weighs more than the dark.
    pool = []
    for a in (shut, open_, open_):
        lab = to_lab(a[::2, ::2])
        pool.append(lab.reshape(-1, 3))
    pool = np.concatenate(pool)
    chroma = np.hypot(pool[:, 1], pool[:, 2])
    pal = kmeans(pool, 60, 7, weights=1 + (chroma / 16) ** 2 + (pool[:, 2] > 20) * 5)
    for name, k in SCALES.items():
        size = (round(848 * k), round(480 * k))
        small = lambda a: np.asarray(Image.fromarray(a.astype(np.uint8)).resize(size, Image.LANCZOS))  # noqa: E731
        water = round(WATER * k)
        front = np.asarray(fore.resize(size, Image.BOX)) > 127
        plate = {'scale': k, 'water': water}
        for what, a in (('shut', shut), ('open', open_)):
            lab = to_lab(small(a))[:water]
            whole = np.ones(lab.shape[:2], bool) & ~front[:water]
            idx = tidy(nearest(dithered(lab, 2.2), pal), lab, pal, whole)
            idx, whole = spread(idx, whole)
            meta_ = save_indexed(OUT, f'{name}-{what}', idx, pal, whole)
            plate[what] = {'w': meta_['w'], 'h': meta_['h']}
        x0, x1 = round((cx - rx) * k), round((cx + rx) * k)
        y0, y1 = round((cy - ry) * k), round((cy + ry) * k)
        lab = to_lab(small(bare))
        round_ = np.asarray(Image.fromarray((far < 1).astype(np.uint8) * 255).resize(size, Image.BOX)) > 127
        cut = (slice(y0, y1), slice(x0, x1))
        idx = nearest(dithered(lab, 2.2), pal)[cut]
        meta_ = save_indexed(OUT, f'{name}-iris', idx, pal, round_[cut])
        plate['iris'] = {'w': meta_['w'], 'h': meta_['h'], 'x': x0, 'y': y0}
        # The stair is lit in the open still and in the shut one alike: its own few colors do.
        lab = to_lab(small(shut))
        columns = np.nonzero(front.any(0))[0]
        cut = (slice(0, size[1]), slice(int(columns[0]), size[0]))
        idx = tidy(nearest(dithered(lab, 1.6), pal), lab, pal, front)[cut]
        meta_ = save_indexed(OUT, f'{name}-stair', idx, pal, front[cut])
        plate['stair'] = {'w': meta_['w'], 'h': meta_['h'], 'x': int(columns[0])}
        meta['palette'] = meta_['palette']
        meta[name] = plate
    meta['slit'] = [round(float(v), 1) for v in line]
    meta['left'] = [round(float(v), 1) for v in left]
    meta['right'] = [round(float(v), 1) for v in right]
    meta['eyes'] = eyes
    write_module('eyePlates.js', OUT, 'EYE_PLATES', meta, 'tools/art/moments/eye.py')


if __name__ == '__main__':
    main()
