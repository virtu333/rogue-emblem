"""Pack the lords' filmed crits the way build.py packs the drawn ones (see README.md).

    python3 tools/art/crit-poses/lords.py [--only cael,voss]

Reads References/crit-poses/lords/pack-<lord>.json (raw material, not in git: 160 px cells cut
from the clips, in the sprite's own colours, by the clip's frame number) and keeps the frames
lords.json lists, in its order. An outfit drawn on the same outline is recoloured with them.
"""
import argparse
import base64
import io
import json

import numpy as np
from PIL import Image
from scipy import ndimage

import build

FEET_IN_CELL = 140  # the ground line in a clip's cell


def figures(cell):
    """A cell's separate figures: [(mask, x0, x1, y0, pixels)], topmost first."""
    label, n = ndimage.label(cell[..., 3] > 0, np.ones((3, 3)))
    out = []
    for i in range(1, n + 1):
        ys, xs = np.nonzero(label == i)
        out.append((label == i, xs.min(), xs.max(), ys.min(), len(xs)))
    return out


def part(cell, which, number):
    """Astrid's leap: the rider (r), her pegasus (p), or both (the whole cell)."""

    def pegasus(f):
        _, x0, x1, y0, n = f
        if number.startswith('b'):  # the second clip: the pegasus flies in from the left
            return x0 < 60 and x1 < (200 if number == 'b33' else 96)
        return (y0 > 48 and n > 300) if int(number) < 40 else x0 < 4

    keep = np.zeros(cell.shape[:2], bool)
    for f in figures(cell):
        if (which == 'p') == pegasus(f) and (which == 'p' or f[2] > 40):
            keep |= f[0]
    return np.where(keep[..., None], cell, 0)


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--only', default='')
    only = set(filter(None, args.parse_args().only.split(',')))
    sprites = build.Sprites()
    casts = json.loads(build.CASTS.read_text())
    recipes = json.loads((build.HERE / 'lords.json').read_text())
    names = [name for name in recipes if not only or name in only]
    for name in names:
        recipe = recipes[name]
        pack = json.loads((build.GIFS / f'lords/pack-{name}.json').read_text())

        def raw(number):
            picture = pack[number]
            data = base64.b64decode(picture['img'] if isinstance(picture, dict) else picture)
            return np.asarray(Image.open(io.BytesIO(data)).convert('RGBA'))

        cells = []
        for frame in recipe['frames']:
            which = frame[0] if frame[0] in 'rp' else ''
            cell = raw(frame[1:] if which else frame)
            if which:
                cell = part(cell, which, frame[1:])
            # the body's middle, and the ground, where every cell of build.py has them
            fx, fy = recipe.get('feetOf', {}).get(frame[0], [recipe['middle'], FEET_IN_CELL])
            big = np.zeros((build.CELL_H + 160, build.CELL_W + 160, 4), np.uint8)
            x, y = build.FEET[0] - fx + 40, build.FEET[1] - fy + 40
            big[y : y + 160, x : x + 160] = cell
            cells.append(big)
        key = recipe['sprite']
        looks = {key: cells}
        for other in recipe.get('also', []):
            turn = build.recolour(sprites[key], sprites[other])
            looks[other] = [turn(c) for c in cells]
        build.write(casts, name, looks, offset=40, body={'frames': recipe['frames']})
    build.CASTS.write_text(json.dumps(casts, indent=1) + '\n')
    build.resize(names)


if __name__ == '__main__':
    main()
