// The shipped map sprites as pictures: `restPicture(key)` is the rest pose a battle sees,
// a whole cell of packed RGBA pixels, cut from the baked atlas pages.
import sharp from 'sharp';
import manifest from '../../src/ui/TracedSpriteManifest.json';

const pages = new Map();

async function page(index) {
  if (!pages.has(index)) {
    const file = new URL(`../../assets/sprites/traced/${manifest.pages[index]}`, import.meta.url);
    pages.set(
      index,
      sharp(file.pathname).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    );
  }
  const { data, info } = await pages.get(index);
  return { w: info.width, h: info.height, px: new Uint32Array(data.buffer, data.byteOffset) };
}

export const SPRITE_KEYS = Object.keys(manifest.sprites);
export const spriteInfo = (key) => manifest.sprites[key];

export async function restPicture(key) {
  const s = manifest.sprites[key];
  const from = await page(s.page);
  const px = new Uint32Array(s.size * s.size);
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++)
      px[(s.oy + y) * s.size + s.ox + x] = from.px[(s.y + y) * from.w + s.x + x];
  return { w: s.size, h: s.size, px };
}

class Source {
  constructor(texture, image, width, height) {
    Object.assign(this, { texture, image, width, height, destroyed: 0 });
  }

  destroy() {
    this.destroyed++;
  }
}

/**
 * Stands in for the Phaser texture registerTracedSprites makes: the baked frames on source 0,
 * `add`, `remove` and `setTrim` as Phaser has them.
 */
export async function tracedTexture(key) {
  const { w, h, px } = await restPicture(key);
  const frames = {};
  const tex = {
    key: `traced-${key}`,
    manager: {},
    frames,
    has: (name) => Object.hasOwn(frames, name),
    get: (name) => frames[name],
    add: (name, source, cutX, cutY, cutWidth, cutHeight) => {
      const frame = { name, source: tex.source[source], cutX, cutY, cutWidth, cutHeight };
      frame.setTrim = (realWidth, realHeight, x, y) =>
        Object.assign(frame, { realWidth, realHeight, x, y, trimmed: true });
      return (frames[name] = frame);
    },
    remove: (name) => delete frames[name],
  };
  tex.source = [new Source(tex, { w, h, px }, w, h)];
  for (const name of ['idle0', 'windup', 'strike'])
    tex.add(name, 0, 0, 0, w, h).setTrim(w, h, 0, 0);
  return tex;
}
