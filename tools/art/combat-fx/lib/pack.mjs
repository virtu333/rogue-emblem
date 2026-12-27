// Trim, dedupe and pack every layer frame into one palette-indexed atlas, and
// describe it as a Phaser JSON-hash atlas plus the runtime animation table.
import { createHash } from 'crypto';
import { encodeIndexedPng } from '../../pc98/lib/png.mjs';

const PAD = 1;
const SIDE = 1024;

function trim(ids, w, h) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (ids[y * w + x]) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const tw = x1 - x0 + 1;
  const th = y1 - y0 + 1;
  const data = new Uint16Array(tw * th);
  for (let y = 0; y < th; y++)
    for (let x = 0; x < tw; x++) data[y * tw + x] = ids[(y0 + y) * w + x0 + x];
  return { x0, y0, w: tw, h: th, data };
}

/**
 * MaxRects packing into a box `width` wide: each rect, in the order given, goes into the free
 * room it fits most tightly (least left over on its short side, then on its long one, then
 * highest, then furthest left). `free` holds every largest empty box, overlapping ones
 * included. Every rect carries its own PAD on the right and below. Null when one has no room.
 */
function maxRects(rects, width, limit) {
  let free = [{ x: PAD, y: PAD, w: width - PAD, h: limit - PAD }];
  const pos = [];
  let height = 0;
  for (const r of rects) {
    const w = r.w + PAD;
    const h = r.h + PAD;
    let best = null;
    for (const f of free) {
      if (f.w < w || f.h < h) continue;
      const short = Math.min(f.w - w, f.h - h);
      const long = Math.max(f.w - w, f.h - h);
      const order =
        best && (short - best.short || long - best.long || f.y - best.y || f.x - best.x);
      if (!best || order < 0) best = { x: f.x, y: f.y, short, long };
    }
    if (!best) return null;
    const { x, y } = best;
    pos.push([x, y]);
    height = Math.max(height, y + h);
    const next = [];
    const cut = [];
    for (const f of free) {
      if (x >= f.x + f.w || x + w <= f.x || y >= f.y + f.h || y + h <= f.y) {
        next.push(f);
        continue;
      }
      if (x > f.x) cut.push({ ...f, w: x - f.x });
      if (x + w < f.x + f.w) cut.push({ ...f, x: x + w, w: f.x + f.w - x - w });
      if (y > f.y) cut.push({ ...f, h: y - f.y });
      if (y + h < f.y + f.h) cut.push({ ...f, y: y + h, h: f.y + f.h - y - h });
    }
    const holds = (o, n) =>
      o.x <= n.x && o.y <= n.y && o.x + o.w >= n.x + n.w && o.y + o.h >= n.y + n.h;
    cut.forEach((n, i) => {
      if (next.some((o) => holds(o, n))) return;
      if (cut.some((o, j) => j !== i && holds(o, n) && (j < i || !holds(n, o)))) return;
      next.push(n);
    });
    free = next;
  }
  return { pos, height };
}

/**
 * @param {Array} rendered renderAnim() results
 * @param {Palette} palette
 */
export function packAtlas(rendered, palette, { image = 'fx_atlas.png' } = {}) {
  const unique = new Map(); // hash -> rect
  const frames = []; // { name, rect, trim, w, h }
  const empty = { w: 1, h: 1, data: new Uint16Array(1), hash: 'empty' };
  unique.set('empty', empty);
  const anims = {};
  for (const r of rendered) {
    const { def } = r;
    const layers = r.layers.map((layer) => {
      const primary = layer === r.layers[0];
      return {
        layer,
        suffix: primary ? '' : '~ink',
        blend: layer === 'glow' ? 'add' : 'normal',
        above: layer === 'solid' ? Boolean(def.solidOnTop) : !def.solidOnTop,
      };
    });
    for (const L of layers) {
      r.frames.forEach((fr, i) => {
        const ids = L.layer === 'glow' ? fr.glow : fr.solid;
        const t = ids ? trim(ids, r.w, r.h) : null;
        let rect = empty;
        if (t) {
          const hash = createHash('sha1')
            .update(`${t.w}x${t.h}:`)
            .update(Buffer.from(t.data.buffer, t.data.byteOffset, t.data.byteLength))
            .digest('hex');
          rect = unique.get(hash);
          if (!rect) {
            rect = { w: t.w, h: t.h, data: t.data, hash };
            unique.set(hash, rect);
          }
        }
        frames.push({
          name: `${def.key}${L.suffix}/${i}`,
          rect,
          sx: t ? t.x0 : 0,
          sy: t ? t.y0 : 0,
          w: r.w,
          h: r.h,
        });
      });
    }
    anims[def.key] = {
      size: [r.w, r.h],
      anchor: def.anchor || [0.5, 0.5],
      frames: def.durations.length,
      durations: def.durations,
      role: def.role,
      directional: Boolean(def.directional),
      loop: Boolean(def.loop),
      layers: layers.map(({ suffix, blend, above }) => ({ suffix, blend, above })),
    };
  }
  // Tallest first, then widest; deterministic tie-break on the content hash.
  const rects = [...unique.values()].sort(
    (a, b) => b.h - a.h || b.w - a.w || (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0),
  );
  // Both sides stay within 1024 (safe on every mobile GPU's texture limit): full width, and
  // the lowest height that holds everything.
  let best = null;
  for (let limit = 512; limit <= SIDE && !best; limit += 16) best = maxRects(rects, SIDE, limit);
  if (!best) throw new Error(`the effects no longer fit one ${SIDE}x${SIDE} atlas`);
  const W = SIDE;
  const H = Math.ceil(best.height / 4) * 4;
  rects.forEach((rect, k) => {
    [rect.x, rect.y] = best.pos[k];
  });
  const indices = new Uint8Array(W * H);
  for (const rect of rects)
    for (let y = 0; y < rect.h; y++)
      for (let x = 0; x < rect.w; x++)
        indices[(rect.y + y) * W + rect.x + x] = rect.data[y * rect.w + x];
  const pal = palette.hex.map((hex) =>
    hex ? [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) : [0, 0, 0],
  );
  const alpha = palette.hex.map((hex) => (hex ? 255 : 0));
  const png = encodeIndexedPng(W, H, indices, pal, alpha);
  const json = {
    frames: {},
    meta: {
      app: 'tools/art/combat-fx',
      image,
      format: 'RGBA8888',
      size: { w: W, h: H },
      scale: '1',
    },
  };
  for (const fr of frames) {
    const { rect } = fr;
    json.frames[fr.name] = {
      frame: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
      rotated: false,
      trimmed: true,
      spriteSourceSize: { x: fr.sx, y: fr.sy, w: rect.w, h: rect.h },
      sourceSize: { w: fr.w, h: fr.h },
    };
  }
  return {
    png,
    json,
    anims,
    stats: {
      width: W,
      height: H,
      decodedBytes: W * H * 4,
      pngBytes: png.length,
      frames: frames.length,
      uniqueRects: rects.length,
      colors: palette.hex.length - 1,
    },
  };
}
