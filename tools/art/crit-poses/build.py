"""Cut the twelve poses of a critical hit out of a drawn moving picture (see README.md).

    python3 tools/art/crit-poses/build.py [--only axe,bow] [--sheet review.png]

Reads References/crit-poses/<move>.gif (raw material, not in git) and the traced sprites, and
writes assets/sprites/crits/<move>.webp and src/art/critMoves/casts.json. Each picture of a
sheet holds colour numbers, not colours: casts.json has the colours behind them for every
sprite that shares the body, so a fighter in other colours costs one line. resize.mjs, which
this runs at the end, then brings a sheet to the size its fighter has on the map.
"""
import argparse
import json
import subprocess
from collections import Counter
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image, ImageSequence
from scipy import ndimage

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
GIFS = ROOT / 'References/crit-poses'
SHEETS = ROOT / 'assets/sprites/crits'
CASTS = ROOT / 'src/art/critMoves/casts.json'
BACKDROP = {'magenta': np.array([200, 50, 190.0]), 'green': np.array([40, 170, 70.0])}
CELL_W, CELL_H = 224, 192  # a pose's cell; the sprite's own 128 px square sits at 48, 52
SPRITE_AT = (48, 52)
FEET = (112, 140)  # the middle of the body on the ground line, in the cell
LARGE = 100  # a body of 2x2 tiles (a 192 px sprite): how much further in all this lies
LARGE_FOOT = (96, 152)  # and where its own ground line is
EDGE = 12  # the picture's rim, where the tool leaves debris
SURE = 0.86  # a colour that answers to one colour this often is taken to be that colour


def lab(c):
    c = np.asarray(c, float) / 255
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]])
    x = c @ m / np.array([0.9505, 1, 1.089])
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack(
        [116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1
    )


class Sprites:
    """The standing sprites (idle0), out of the battlefield's atlas pages."""

    def __init__(self):
        self.manifest = json.loads((ROOT / 'src/ui/TracedSpriteManifest.json').read_text())
        folder = ROOT / 'assets/sprites/traced'
        self.pages = [
            np.asarray(Image.open(p).convert('RGBA')) for p in sorted(folder.glob('*.webp'))
        ]
        self.rigs = json.loads((ROOT / 'src/art/spriteRig/rigs.json').read_text())['sprites']

    def __getitem__(self, key):
        s = self.manifest['sprites'][key]
        out = np.zeros((s['size'], s['size'], 4), np.uint8)
        cut = self.pages[s['page']][s['y'] : s['y'] + s['h'], s['x'] : s['x'] + s['w']]
        out[s['oy'] : s['oy'] + s['h'], s['ox'] : s['ox'] + s['w']] = cut
        return out

    def same_body(self, key):
        """Every sprite with this one's outline: the same drawing in other colours."""
        outline = self[key][..., 3] > 0
        for other, body in self.rigs.items():
            if other == key or body != self.rigs[key] or other not in self.manifest['sprites']:
                continue
            if ((self[other][..., 3] > 0) == outline).all():
                yield other


def as_drawn(sprite, by):
    """The sprite as large as it was when the picture was drawn from it: `by` in a recipe is its
    size on the map now against that. About the middle of its feet, and only for measuring."""
    size = len(sprite)
    middle, ground = LARGE_FOOT if size > 128 else np.subtract(FEET, SPRITE_AT)
    at = lambda origin: np.floor(origin + (np.arange(size) + 0.5 - origin) * by).astype(int)
    return sprite[np.clip(at(ground), 0, size - 1)][:, np.clip(at(middle), 0, size - 1)]


def resize(names):
    """Bring the sheets just cut to the size their fighters have on the map."""
    subprocess.run(['node', HERE / 'resize.mjs', '--only', ','.join(names)], check=True)


def extent(mask):
    ys, xs = np.nonzero(mask)
    return xs.min(), xs.max(), ys.min(), ys.max()


def is_backdrop(px, backdrop, low, near):
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    if backdrop == 'green':
        return g - np.maximum(r, b) > 22
    return (np.minimum(r, b) - g > low) & (np.abs(r - b) < near)


def drop_specks(mask, size):
    label, n = ndimage.label(mask, np.ones((3, 3)))
    return mask & (ndimage.sum(mask, label, range(n + 1))[label] > size)


def largest(mask):
    """The figure alone, without what the tool left in the picture's corners."""
    label, n = ndimage.label(mask, np.ones((3, 3)))
    return label == 1 + np.argmax(ndimage.sum(mask, label, range(1, n + 1)))


def pitch(frames, axis, guess, slack=0.045):
    """How many picture px one sprite px takes, and where the first begins."""
    e = sum(np.abs(np.diff(f.mean(-1), axis=axis)).sum(1 - axis) for f in frames)
    e = e - np.convolve(e, np.ones(15) / 15, 'same')
    t = np.arange(len(e))
    wave = lambda p: (e * np.exp(-2j * np.pi * t / p)).sum()
    tries = np.arange(guess * (1 - slack), guess * (1 + slack), 0.004) if slack else [guess]
    p = max(tries, key=lambda p: abs(wave(p)))
    return p, (-np.angle(wave(p)) / (2 * np.pi) * p) % p


def phase(frame, axis, p):
    """Where the first sprite px begins in one cell of a still: each has its own."""
    return pitch([frame], axis, p, 0)[1]


GRID = (4, 3)  # a still picture holds its poses in cells, read like text


def read(path, more=None, grid=GRID):
    """The twelve pictures of a GIF, or the cells of a still, as RGBA. `more`: {pose:
    [left, right]} for a still, only those cells, each with that many picture px more to a side."""
    with Image.open(path) as image:
        if getattr(image, 'n_frames', 1) > 1:
            return [np.asarray(f.convert('RGBA')).astype(float) for f in ImageSequence.Iterator(image)]
        whole = np.asarray(image.convert('RGBA')).astype(float)
    h, w = whole.shape[0] / grid[1], whole.shape[1] / grid[0]
    if more is not None:
        return {
            i: whole[
                round(i // grid[0] * h) : round(i // grid[0] * h) + int(h),
                round(i % grid[0] * w) - left : round(i % grid[0] * w) + int(w) + right,
            ]
            for i, (left, right) in more.items()
        }
    return [
        whole[round(y * h) : round(y * h) + int(h), round(x * w) : round(x * w) + int(w)]
        for y in range(grid[1])
        for x in range(grid[0])
    ]


def cut(path, sprite, backdrop, air=(), wide=None, grid=GRID):
    """The poses (twelve, or as `grid` has them) in the sprite's own colours. `air`: the poses of
    a still with nobody on the ground. `wide`: the poses of a still that reach out of their cell,
    or that a neighbour reaches into, as `read` takes them: the figure alone is kept of these."""
    still = path.suffix == '.png'
    raw = read(path, grid=grid)
    far = LARGE if len(sprite) > 128 else 0
    at = [f + far - o for f, o in zip(FEET, LARGE_FOOT)] if far else SPRITE_AT
    high, across, ground = CELL_H + far, CELL_W + 2 * far, FEET[1] + far
    bg = BACKDROP[backdrop]
    pal = np.unique(sprite[sprite[..., 3] > 0][:, :3], axis=0).astype(float)
    pal_lab, weight = lab(pal), np.array([1, 1.15, 1.15])

    def figure(f):
        m = (f[..., 3] > 128) & ~is_backdrop(f, backdrop, 30, 75)
        m[:EDGE] = m[-EDGE:] = m[:, :EDGE] = m[:, -EDGE:] = False
        return drop_specks(m, 300)

    masks = [figure(f) for f in raw]
    full = [np.where(m[..., None], f[..., :3], bg) for f, m in zip(raw, masks)]
    # The tool draws the same pixels, only larger: the figure's size says about how large.
    sx0, sx1, sy0, sy1 = extent(sprite[..., 3] > 0)
    mx0, mx1, my0, my1 = extent(largest(masks[0]))
    px, ox = pitch(full, 1, (mx1 - mx0 + 1) / (sx1 - sx0 + 1))
    py, oy = pitch(full, 0, (my1 - my0 + 1) / (sy1 - sy0 + 1))

    def shrink(f):
        x0, y0 = (phase(f, 1, px), phase(f, 0, py)) if still else (ox, oy)
        xs, ys = np.arange(x0 - px, f.shape[1], px), np.arange(y0 - py, f.shape[0], py)
        o = np.zeros((len(ys) - 1, len(xs) - 1, 3))
        for j in range(o.shape[0]):
            a, b = ys[j] + 1 + py * 0.22, ys[j] + 1 + py * 0.78
            for i in range(o.shape[1]):
                c, d = xs[i] + 1 + px * 0.22, xs[i] + 1 + px * 0.78
                block = f[max(0, round(a)) : max(1, round(b)), max(0, round(c)) : max(1, round(d))]
                o[j, i] = np.median(block.reshape(-1, 3), axis=0) if block.size else bg
        L = lab(o)
        m = ~is_backdrop(o, backdrop, 34, 70) & (np.sqrt(((L - lab(bg)) ** 2).sum(-1)) > 24)
        m = drop_specks(m, 12)
        r = np.zeros(o.shape[:2] + (4,), np.uint8)
        near = (((L[m][:, None] - pal_lab[None]) * weight) ** 2).sum(-1).argmin(-1)
        r[m, :3], r[m, 3] = pal[near], 255
        return r

    more = {int(i): sides for i, sides in (wide or {}).items()}
    for i, f in read(path, more, grid).items() if more else ():
        full[i] = np.where(largest(figure(f))[..., None], f[..., :3], bg)
    small = [shrink(f) for f in full]
    fx0, _, _, fy1 = extent(largest(small[0][..., 3] > 0))
    dx, dy = fx0 - sx0, fy1 - sy1  # the first picture stands where the sprite does
    cells = []
    for i, r in enumerate(small):
        out = round(more[i][0] / px) if i in more else 0
        cell = np.zeros((high, across, 4), np.uint8)
        for y, x in zip(*np.nonzero(r[..., 3])):
            Y, X = y - dy + at[1], x - dx - out + at[0]
            if 0 <= Y < high and 0 <= X < across:
                cell[Y, X] = r[y, x]
        cells.append(cell)
    if still:
        # its cells do not agree to the pixel where the ground is: whoever stands, stands on it
        for i, c in enumerate(cells):
            over = ground - 1 - extent(c[..., 3] > 0)[3]
            if abs(over) <= 3 or i not in air:
                cells[i] = np.roll(c, over, 0)
            thicken(cells[i], pal)
    # The figure drifts a little over the pictures: the last two, back on its feet,
    # are put where the sprite itself stands.
    own = np.zeros((high, across), bool)
    own[at[1] :, at[0] :][: sprite.shape[0], : sprite.shape[1]] = sprite[..., 3] > 0
    last = cells[-1][..., 3] > 0
    off = max(range(-16, 17), key=lambda d: ((np.roll(last, d, 1) & own).sum(), -abs(d)))
    return cells[:-2] + [np.roll(c, off, 1) for c in cells[-2:]]


def thicken(cell, pal, least=9, pale=140):
    """A level or upright blade one pixel thin gets a second row, for its outline alone is left
    of it where the map shows every other pixel."""
    for c in (cell, cell.transpose(1, 0, 2)):
        light = c[..., :3].mean(-1) * (c[..., 3] > 0)
        thin = (light[1:-1] > pale) & (light[:-2] < 90) & (light[2:] < 90) & (c[2:, :, 3] > 0)
        for y, row in enumerate(thin, 1):
            edges = np.flatnonzero(np.diff(np.r_[0, row, 0]))
            for a, b in zip(edges[::2], edges[1::2]):
                if b - a < least:
                    continue
                for x in range(a, b - 1):
                    shade = c[y, x, :3] * 0.72
                    c[y + 1, x, :3] = pal[((lab(pal) - lab(shade)) ** 2).sum(-1).argmin()]


def shade(cell, box, sprite):
    """Darken what is pale in a part of a cell ([left, top, right, bottom] from the feet), in the
    sprite's own greys: a head drawn white that is dark on the sprite."""
    x0, y0, x1, y1 = np.array(box) + [*FEET, *FEET]
    part = cell[y0:y1, x0:x1]
    c = part[..., :3].astype(int)
    pale = (part[..., 3] > 0) & (c.mean(-1) > 95) & (np.ptp(c, -1) < 95)
    own = np.unique(sprite[sprite[..., 3] > 0][:, :3], axis=0).astype(int)
    greys = own[np.ptp(own, -1) < 30]
    want = (c[pale].mean(-1) * 0.58)[:, None]
    part[pale, :3] = greys[np.abs(greys.mean(-1)[None] - want).argmin(1)]


def rub(cell, box):
    """Take a part of a cell out ([left, top, right, bottom] from the feet), and close the outline
    around the hole: a thing the picture has and the fighter has not."""
    x0, y0, x1, y1 = np.array(box) + [*FEET, *FEET]
    solid = cell[..., 3] > 0
    gone = np.zeros(solid.shape, bool)
    gone[y0:y1, x0:x1] = solid[y0:y1, x0:x1]
    cell[gone] = 0
    edge = np.zeros(solid.shape, bool)
    for way in (-1, 1):
        for axis in (0, 1):
            edge |= np.roll(gone, way, axis)
    edge &= cell[..., 3] > 0
    own = cell[cell[..., 3] > 0][:, :3].astype(int)
    cell[edge, :3] = own[own.sum(-1).argmin()]


def behind(cell, box, dx, dy):
    """Draw a part of a cell a second time, (dx, dy) further, behind all that is there."""
    x0, y0, x1, y1 = np.array(box) + [*FEET, *FEET]
    part = cell[y0:y1, x0:x1].copy()
    there = cell[y0 + dy : y1 + dy, x0 + dx : x1 + dx]
    free = (there[..., 3] == 0) & (part[..., 3] > 0)
    there[free] = part[free]


def recolour(base, other):
    """The function that turns a picture in `base`'s colours into `other`'s."""
    both = (base[..., 3] > 0) & (other[..., 3] > 0)
    seen = {}
    for p, q in zip(map(tuple, base[both][:, :3]), map(tuple, other[both][:, :3])):
        seen.setdefault(p, Counter())[q] += 1
    sure, either = {}, {}
    for p, c in seen.items():
        top, n = c.most_common(1)[0]
        if n >= SURE * sum(c.values()):
            sure[p] = top
        else:
            either[p] = [q for q, k in c.most_common(4) if k >= 0.1 * sum(c.values())] or [top]

    def apply(px):
        out, solid = px.copy(), px[..., 3] > 0
        known, colour = np.zeros(solid.shape), np.zeros(solid.shape + (3,))
        for p, q in sure.items():
            m = (px[..., :3] == p).all(-1) & solid
            out[m, :3] = q
            if int(max(q)) - int(min(q)) > 18 or sum(map(int, q)) > 300:
                known[m], colour[m] = 1, q
        for y, x in zip(*np.nonzero(solid)):
            options = either.get(tuple(px[y, x, :3]))
            if not options:
                continue
            # a colour that hair and cloth share goes the way of the sure pixels around it
            box = (slice(max(0, y - 4), y + 5), slice(max(0, x - 4), x + 5))
            n = known[box].sum()
            if len(options) > 1 and n >= 2:
                mean = lab(colour[box].sum((0, 1)) / n)[1:]
                options = sorted(options, key=lambda q: ((lab(q)[1:] - mean) ** 2).sum())
            out[y, x, :3] = options[0]
        return out

    return apply


def write(casts, name, looks, offset=0, body=None):
    """A body's sheet of colour numbers, and the colours of each look ({sprite: cells}).

    `offset`: how far FEET sits further in, in cells larger than a pose's usual one.
    """
    cells = next(iter(looks.values()))
    # One number for each set of colours a pixel has over all the looks.
    solid = np.stack([c[..., 3] > 0 for c in cells])
    stack = np.stack([np.stack([c[..., :3] for c in v]) for v in looks.values()], -2)
    colours, number = np.unique(stack[solid].reshape(-1, len(looks) * 3), axis=0, return_inverse=True)
    if len(colours) > 255:
        raise SystemExit(f'{name}: {len(colours)} colours do not fit one byte')
    ids = np.zeros(solid.shape, np.uint8)
    ids[solid] = number.reshape(-1) + 1
    x0, x1, y0, y1 = extent(solid.any(0))
    ids = ids[:, y0 : y1 + 1, x0 : x1 + 1]
    n, h, w = ids.shape
    across = 4
    sheet = np.zeros((-(-n // across) * h, across * w), np.uint8)
    for i, pic in enumerate(ids):
        sheet[i // across * h : i // across * h + h, i % across * w : i % across * w + w] = pic
    Image.fromarray(np.repeat(sheet[..., None], 3, -1)).save(
        SHEETS / f'{name}.webp', lossless=True, quality=100, method=6
    )
    casts['bodies'][name] = {
        'cell': [int(w), int(h)],
        'across': across,
        'count': n,
        'feet': [int(FEET[0] + offset - x0), int(FEET[1] + offset - y0)],
        **(body or {}),
    }
    casts['looks'] = {k: v for k, v in casts['looks'].items() if v['body'] != name}
    for i, look in enumerate(looks):
        row = ''.join('%02x%02x%02x' % tuple(c[i * 3 : i * 3 + 3]) for c in colours)
        casts['looks'][look] = {'body': name, 'colours': row}
    size = (SHEETS / f'{name}.webp').stat().st_size
    print(name, len(colours), 'colours', len(looks), 'looks', size, 'bytes')


def draw(job):
    """The cells of a recipe's body, for every sprite that shares it."""
    name, recipe, sprites = job
    key = recipe['sprite']
    path = GIFS / f'{name}.gif'
    path = path if path.exists() else path.with_suffix('.png')
    air = recipe.get('air', [])
    grid = recipe.get('grid', GRID)
    drawn = as_drawn(sprites[key], recipe.get('by', 1))
    cells = cut(path, drawn, recipe['backdrop'], air, recipe.get('wide'), grid)
    for pose, by in recipe.get('nudge', {}).items():
        cells[int(pose)] = np.roll(cells[int(pose)], by, (1, 0))
    for pose, other in recipe.get('swap', {}).items():
        cells[int(pose)] = cut(GIFS / other, drawn, recipe['backdrop'], air)[int(pose)]
    for pose, box in recipe.get('shade', {}).items():
        shade(cells[int(pose)], box, sprites[key])
    for pose, boxes in recipe.get('rub', {}).items():
        for box in boxes:
            rub(cells[int(pose)], box)
    pal = np.unique(sprites[key][sprites[key][..., 3] > 0][:, :3], axis=0).astype(float)
    for pose, box in recipe.get('shaft', {}).items():
        x0, y0, x1, y1 = np.array(box) + [*FEET, *FEET]
        thicken(cells[int(pose)][y0:y1, x0:x1], pal, pale=75)
    for pose, (box, *by) in recipe.get('behind', {}).items():
        behind(cells[int(pose)], box, *by)
    looks = {key: cells}
    for other in [*sprites.same_body(key), *recipe.get('also', [])]:
        if other not in recipe.get('leave', []):
            turn = recolour(sprites[key], sprites[other])
            looks[other] = [turn(c) for c in cells]
    return looks


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--only', default='')
    args.add_argument('--sheet', default='')
    args = args.parse_args()
    recipes = json.loads((HERE / 'recipes.json').read_text())
    only = set(filter(None, args.only.split(',')))
    sprites = Sprites()
    casts = json.loads(CASTS.read_text()) if CASTS.exists() else {'bodies': {}, 'looks': {}}
    SHEETS.mkdir(parents=True, exist_ok=True)
    review = []
    jobs = [(name, recipe, sprites) for name, recipe in recipes.items() if not only or name in only]
    with Pool() as pool:
        for (name, recipe, _), looks in zip(jobs, pool.imap(draw, jobs)):
            body = {k: recipe[k] for k in ('move', 'home') if k in recipe}
            large = len(sprites[recipe['sprite']]) > 128
            write(casts, name, looks, LARGE if large else 0, body)
            review.append([c for v in looks.values() for c in (v[len(v) // 2], v[-3])])
    CASTS.write_text(json.dumps(casts, indent=1) + '\n')
    resize([name for name, *_ in jobs])
    if args.sheet:
        wide = max(map(len, review))
        im = Image.new('RGBA', (wide * 150, len(review) * 130), (104, 124, 86, 255))
        for j, row in enumerate(review):
            for i, c in enumerate(row):
                pic = Image.fromarray(c[30:160, 40:190])
                im.paste(pic, (i * 150, j * 130), pic)
        im.resize((im.width * 2, im.height * 2), 0).convert('RGB').save(args.sheet)


if __name__ == '__main__':
    main()
