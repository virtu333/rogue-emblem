"""Shared by the living pictures' plate builders (tools/art/hollow-sun, tools/art/moments):
paintings to small indexed pixel plates. Seeded: the same painting gives the same file.
numpy and Pillow only.
"""
import hashlib
import json
import os

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
MOMENTS = os.path.join(ROOT, 'assets', 'ui', 'moments')
KEYART = os.path.join(ROOT, 'src', 'art', 'keyart')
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


def save_indexed(folder, name, idx, pal, opaque):
    """Index 0 is transparent; colours follow."""
    rgb = to_rgb(pal[None])[0]
    im = Image.fromarray(np.where(opaque, idx + 1, 0).astype(np.uint8), 'P')
    im.putpalette([0, 0, 0] + rgb.reshape(-1).tolist())
    path = os.path.join(folder, f'{name}.png')
    im.save(path, optimize=True, transparency=0)  # no colour profile: read back exactly
    hexes = ['#%02x%02x%02x' % tuple(int(v) for v in c) for c in rgb]
    print(f'{name}: {im.width}x{im.height}, {len(hexes)} colours, {os.path.getsize(path) // 1024} KB')
    return {'w': im.width, 'h': im.height, 'palette': hexes}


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


def write_module(file, folder, constant, meta, builder, what='Sizes, palettes and measures'):
    """The sizes and palettes as a module, with the files' digest as their cache key."""
    digest = hashlib.sha256()
    for name in sorted(os.listdir(folder)):
        with open(os.path.join(folder, name), 'rb') as f:
            digest.update(f.read())
    body = json.dumps({'version': digest.hexdigest()[:8], **meta}, indent=2)
    with open(os.path.join(KEYART, file), 'w') as f:
        f.write(f'// {file}: GENERATED by {builder}, never edited by hand.\n')
        f.write(f'// {what} of {os.path.relpath(folder, ROOT)}/*.png.\n')
        f.write(f'export const {constant} = {body};\n')
