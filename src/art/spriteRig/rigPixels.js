// rigPixels — the pixel work behind posed unit sprites (pure, no Phaser, no DOM).
//
// A traced map sprite ships as pictures: its rest pose and three more of its breath. Every
// pose is cut from the rest pose's own pixels while the game runs, so a new pose costs no
// art and every colour variant of a body (people, factions, outfits) poses alike. This
// module takes a picture apart (outline, weapon, body) and puts a posed one together:
// rows of the body shift, the weapon turns about the hand that holds it, and the outline is
// drawn again round the result in the sprite's own ink.
//
// A picture is `{ w, h, px }`: one packed colour per pixel, 0 where nothing is drawn. The
// packing is a canvas ImageData's bytes read as a Uint32Array on a little-endian machine
// (every device the game runs on): r | g << 8 | b << 16 | a << 24.

export const packRgba = (r, g, b, a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

const INK = [7, 6, 11]; // the art bible's darkest ink (fxPalette ART_RAMPS.ink[0])
// How far an outline pixel leans to ink from the material it borders: the lit (upper-left)
// side is softer. Only for a border the rest pose never drew (see `learnInk`).
const LIT_INK = 0.68;
const SHADE_INK = 0.86;
/** A weapon lying over the body is cut out of it by the body's own colour, inked. */
const OVERLAP_INK = 0.72;

// The neighbours an outline pixel takes its colour from, in the tracer's order
// (tools/art/sprite-trace/lib/render.mjs): the first filled one wins.
const OUTLINE_FROM = [
  [0, 1, true],
  [1, 0, true],
  [-1, 0, false],
  [0, -1, false],
];
const N4 = OUTLINE_FROM.map(([dx, dy]) => [dx, dy]);

export function makeImage(w, h) {
  return { w, h, px: new Uint32Array(w * h) };
}

export function cloneImage(img) {
  return { w: img.w, h: img.h, px: Uint32Array.from(img.px) };
}

export function pixelAt(img, x, y) {
  return x >= 0 && y >= 0 && x < img.w && y < img.h ? img.px[y * img.w + x] : 0;
}

function setPixel(img, x, y, c) {
  if (x >= 0 && y >= 0 && x < img.w && y < img.h) img.px[y * img.w + x] = c;
}

function towardInk(c, k) {
  const mix = (v, i) => Math.round(v + (INK[i] - v) * k);
  return packRgba(mix(c & 255, 0), mix((c >>> 8) & 255, 1), mix((c >>> 16) & 255, 2));
}

/** Opaque bounds { x, y, w, h } (null when empty). */
export function boundsOf(img) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      if (!img.px[y * img.w + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * Split a drawn sprite into its fill and its outline. The outline is every pixel on the
 * silhouette's edge, and every pixel inside that wears one of those same inks (the line
 * between an arm and the body, say). Returns { fill, inks,
 * bare: the pixels of parts drawn in ink alone, which stay in the fill }.
 */
export function splitOutline(img) {
  const { w, h, px } = img;
  const inks = new Set();
  const edge = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!px[i]) continue;
      if (N4.some(([dx, dy]) => !pixelAt(img, x + dx, y + dy))) {
        edge[i] = 1;
        inks.add(px[i]);
      }
    }
  const fill = cloneImage(img);
  for (let i = 0; i < w * h; i++) if (edge[i] || inks.has(px[i])) fill.px[i] = 0;
  // a part drawn in ink alone (a black shaft, a horse's far leg) borders no fill: it is the
  // figure, not its outline
  const bare = [];
  for (let i = 0; i < w * h; i++)
    if (px[i] && !fill.px[i] && !outlineSource(fill, i % w, (i / w) | 0)) bare.push(i);
  for (const i of bare) fill.px[i] = px[i];
  return { fill, inks, bare };
}

/**
 * The first filled neighbour an empty pixel would be outlined from: [colour, lit]. Ink at the
 * edge needs no outline: it is one.
 */
function outlineSource(fill, x, y, inks = null) {
  for (const [dx, dy, lit] of OUTLINE_FROM) {
    const c = pixelAt(fill, x + dx, y + dy);
    if (c && !inks?.has(c)) return [c, lit];
  }
  return null;
}

/**
 * The sprite's own ink: which outline colour each fill colour wears on its lit and its
 * shaded side, read from the picture. Drawing the outline again from it gives back the
 * picture exactly. The map's own `inks` are the colours that are outline already.
 */
export function learnInk(img, fill, inks) {
  const seen = new Map();
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const i = y * img.w + x;
      if (!img.px[i] || fill.px[i]) continue;
      const from = outlineSource(fill, x, y, inks);
      if (!from) continue;
      const id = from[0] * 2 + (from[1] ? 1 : 0);
      if (!seen.has(id)) seen.set(id, new Map());
      const tally = seen.get(id);
      tally.set(img.px[i], (tally.get(img.px[i]) || 0) + 1);
    }
  const ink = new Map();
  ink.inks = inks;
  for (const [id, tally] of seen) ink.set(id, usualInk([...tally]));
  return ink;
}

/** As good as the same ink to the eye: one grey line is often three greys a step apart. */
const alike = (a, b) =>
  Math.abs((a & 255) - (b & 255)) +
    Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)) +
    Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)) <
  30;

/** The ink most of the line wears, out of [colour, how often]; like inks count together. */
function usualInk(tally) {
  const most = (list, of) => list.reduce((best, each) => (of(each) > of(best) ? each : best));
  const like = (c) => tally.filter(([other]) => alike(c, other));
  const [kind] = most(tally, ([c]) => like(c).reduce((n, [, times]) => n + times, 0));
  return most(like(kind), ([, times]) => times)[0];
}

/** Draw the outline round a fill, in the sprite's own ink where it is known. */
export function drawOutline(fill, ink) {
  const out = cloneImage(fill);

  for (let y = 0; y < fill.h; y++)
    for (let x = 0; x < fill.w; x++) {
      const i = y * fill.w + x;
      if (fill.px[i]) continue;
      const from = outlineSource(fill, x, y, ink.inks);
      if (!from) continue;
      const [c, lit] = from;
      out.px[i] = ink.get(c * 2 + (lit ? 1 : 0)) ?? towardInk(c, lit ? LIT_INK : SHADE_INK);
    }
  return out;
}

/**
 * The body a removed weapon lay across: where the figure goes on above and below its band (or
 * before and behind), its own cloth or steel is carried over the gap, mirrored from the
 * nearer side, so a drawn blade never leaves a slit to see the ground through. `weapon` is
 * the band's pixel indices, `reach` the longest gap closed.
 */
export function closeBehind(img, rest, weapon, reach) {
  const { w, h } = img;
  const band = new Set(weapon);
  for (const i of weapon)
    for (const [dx, dy] of N4) {
      const x = (i % w) + dx;
      const y = ((i / w) | 0) + dy;
      if (pixelAt(rest, x, y) && !pixelAt(img, x, y)) band.add(y * w + x);
    }
  const was = cloneImage(img);
  const toward = (x, y, dx, dy) => {
    for (let n = 1; n <= reach; n++) if (pixelAt(was, x + dx * n, y + dy * n)) return n;
    return 0;
  };
  for (const i of band) {
    const x = i % w;
    const y = (i / w) | 0;
    if (y >= h || was.px[i]) continue;
    for (const [dx, dy] of [
      [0, -1],
      [-1, 0],
    ]) {
      const back = toward(x, y, dx, dy);
      const on = toward(x, y, -dx, -dy);
      if (!back || !on || back + on > reach + 1) continue;
      const [n, sx, sy] = back <= on ? [back, dx, dy] : [on, -dx, -dy];
      const mirrored = pixelAt(was, x + sx * (2 * n - 1), y + sy * (2 * n - 1));
      setPixel(img, x, y, mirrored || pixelAt(was, x + sx * n, y + sy * n));
      break;
    }
  }
  return img;
}

/** Holes a removed weapon leaves inside the body take a neighbour's colour. */
export function mendHoles(img) {
  const was = cloneImage(img);
  for (let y = 1; y < img.h - 1; y++)
    for (let x = 1; x < img.w - 1; x++) {
      if (pixelAt(was, x, y)) continue;
      const near = N4.map(([dx, dy]) => pixelAt(was, x + dx, y + dy)).filter(Boolean);
      if (near.length >= 3) setPixel(img, x, y, near[0]);
    }
  return img;
}

/**
 * Fill colours that happen to equal an outline ink were split off with the outline. Where
 * drawing the rest pose again would not give the picture back, the pixel was one of those.
 */
export function restoreInkColouredFill(img, fill, ink) {
  const back = drawOutline(fill, ink);
  for (let y = 1; y < img.h - 1; y++)
    for (let x = 1; x < img.w - 1; x++) {
      const i = y * img.w + x;
      if (back.px[i] === img.px[i] || fill.px[i] || !img.px[i]) continue;
      if (N4.every(([dx, dy]) => pixelAt(img, x + dx, y + dy))) fill.px[i] = img.px[i];
    }
  return fill;
}

/**
 * Pose the body: rows above `waist` lean `lean` px (the shoulders most) and sink `crouch`
 * px (a rise repeats the waist's row in the gap it opens); the legs open by `stride` px about `cx`; pixels in `still` (a mount) do not move.
 */
export function poseBody(fill, body, { lean = 0, crouch = 0, stride = 0 } = {}) {
  const out = makeImage(fill.w, fill.h);
  const { waist, top, foot, cx, still } = body;
  const legs = Math.max(1, foot - waist);
  const moved = [];
  for (let y = 0; y < fill.h; y++) {
    const upper = y < waist;
    const dx = upper ? leanAt(body, lean, y) : 0;
    const open = upper ? 0 : Math.round((stride * (y - waist + 1)) / legs);
    for (let x = 0; x < fill.w; x++) {
      const i = y * fill.w + x;
      const c = fill.px[i];
      if (!c) continue;
      if (still?.[i]) out.px[i] = c;
      else if (upper) {
        moved.push([x + dx, y + crouch, c]);
        if (crouch < 0 && y === waist - 1)
          for (let k = 1; k <= -crouch; k++) moved.push([x + dx, waist - k, c]);
      } else if (x >= cx && open) setPixel(out, x + open, y, c);
      else setPixel(out, x, y, c);
    }
    if (open > 0) {
      // cloth between the legs stretches; two separate legs simply part
      const back = pixelAt(fill, cx - 1, y);
      if (back && pixelAt(fill, cx, y))
        for (let k = 0; k < open; k++) setPixel(out, cx + k, y, back);
    }
  }
  for (const [x, y, c] of moved) setPixel(out, x, y, c);
  // a row that slid under its neighbour can leave a seam one pixel wide
  if (lean || crouch)
    for (let y = top; y <= waist + crouch; y++)
      for (let x = 1; x < out.w - 1; x++) {
        if (pixelAt(out, x, y)) continue;
        const l = pixelAt(out, x - 1, y);
        if (l && pixelAt(out, x + 1, y)) setPixel(out, x, y, l);
      }
  return out;
}

/** How far a row of the upper body moves when the body leans `lean` px. */
export function leanAt(body, lean, y) {
  if (y >= body.waist) return 0;
  const span = Math.max(1, body.waist - body.top);
  return Math.round(lean * (0.5 + (0.5 * (body.waist - y)) / span));
}

/**
 * Loose cloth and hair stream: on each of `rows` (rest-pose rows whose back edge is cloth)
 * the back edge grows up to `amount` px, longest in the middle of a run.
 */
export function streamCloth(img, body, rows, amount, crouch = 0) {
  if (!(amount > 0)) return img;
  // a crouch lowers the rows above the waist onto the ones below it: each row trails once
  const reaches = new Map();
  for (const [y0, n] of rows)
    for (let k = 0; k < n; k++) {
      const row = y0 + k + (y0 + k < body.waist ? crouch : 0);
      const reach = Math.round(amount * Math.sin((Math.PI * (k + 1)) / (n + 1)));
      reaches.set(row, Math.max(reach, reaches.get(row) ?? 0));
    }
  for (const [row, reach] of reaches) {
    let x = 0;
    while (x < img.w && !pixelAt(img, x, row)) x++;
    if (x >= img.w) continue;
    const c = pixelAt(img, x, row);
    for (let j = 1; j <= reach; j++) setPixel(img, x - j, row, c);
  }
  return img;
}

/**
 * Draw the weapon turned by `rot` about its grip, moved by (dx, dy) and pushed `along` its
 * own line. Each target pixel looks up the source pixel it came from, so a blade stays one
 * unbroken line. A thrust stretches the shaft back to the hand. Where the weapon crosses
 * the body it is cut out by a dark line. Returns where the grip and tip ended.
 */
export function placeWeapon(img, weapon, { rot = 0, dx = 0, dy = 0, along = 0 } = {}) {
  const [gx, gy] = weapon.grip;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const turned = weapon.angle + rot;
  const ax = Math.cos(turned);
  const ay = Math.sin(turned);
  const ox = dx + ax * along;
  const oy = dy + ay * along;
  const ux = Math.cos(weapon.angle);
  const uy = Math.sin(weapon.angle);
  const gap = Math.max(0, along);
  // a stretch of the weapon the drawing hides (behind a head, say) is drawn like the first
  // of it that shows
  const bare = weapon.bare || 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of bare ? [...weapon.pts, weapon.grip] : weapon.pts) {
    const rx = gx + (x - gx) * c - (y - gy) * s + ox;
    const ry = gy + (x - gx) * s + (y - gy) * c + oy;
    x0 = Math.min(x0, rx, rx - ax * gap);
    y0 = Math.min(y0, ry, ry - ay * gap);
    x1 = Math.max(x1, rx, rx - ax * gap);
    y1 = Math.max(y1, ry, ry - ay * gap);
  }
  const { w } = img;
  const lookup = (x, y) => weapon.map.get(Math.round(y) * w + Math.round(x));
  const placed = [];
  for (let Y = Math.max(0, Math.floor(y0) - 1); Y <= Math.min(img.h - 1, Math.ceil(y1) + 1); Y++)
    for (let X = Math.max(0, Math.floor(x0) - 1); X <= Math.min(w - 1, Math.ceil(x1) + 1); X++) {
      const tx = X - ox - gx;
      const ty = Y - oy - gy;
      const sx = gx + tx * c + ty * s;
      const sy = gy - tx * s + ty * c;
      let hit = lookup(sx, sy);
      if (!hit && gap) {
        const t = (sx - gx) * ux + (sy - gy) * uy;
        const off = Math.abs((sx - gx) * -uy + (sy - gy) * ux);
        if (t < 0 && t >= -gap - 0.5 && off <= 1.5) hit = lookup(sx - ux * t, sy - uy * t);
      }
      if (!hit && bare) {
        const t = (sx - gx) * ux + (sy - gy) * uy;
        if (t >= 0 && t < bare) hit = lookup(sx + ux * (bare - t), sy + uy * (bare - t));
      }
      if (hit) placed.push([X, Y, hit]);
    }
  const own = new Set(placed.map(([x, y]) => y * w + x));
  for (const [x, y] of placed)
    for (const [ddx, ddy] of N4) {
      const i = (y + ddy) * w + x + ddx;
      if (own.has(i)) continue;
      const under = pixelAt(img, x + ddx, y + ddy);
      if (under) setPixel(img, x + ddx, y + ddy, towardInk(under, OVERLAP_INK));
      own.add(i);
    }
  for (const [x, y, hit] of placed) setPixel(img, x, y, hit);
  const reach = weapon.reach + along;
  const grip = [gx + dx, gy + dy];
  return { grip, tip: [grip[0] + ax * reach, grip[1] + ay * reach], angle: turned, reach };
}

/** Islands of a few pixels left floating by a turn are dropped. */
export function dropSpecks(img, max = 3) {
  const seen = new Uint8Array(img.w * img.h);
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || !img.px[i]) continue;
    const island = [i];
    seen[i] = 1;
    for (let k = 0; k < island.length; k++) {
      const x = island[k] % img.w;
      const y = (island[k] / img.w) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!pixelAt(img, x + dx, y + dy)) continue;
          const j = (y + dy) * img.w + x + dx;
          if (seen[j]) continue;
          seen[j] = 1;
          island.push(j);
        }
    }
    if (island.length <= max) for (const j of island) img.px[j] = 0;
  }
  return img;
}

/** Tilt a whole figure up at the front by `rise` px (a horse rearing), about `x0`. */
export function tiltFront(img, rise, x0, x1) {
  if (!rise) return img;
  const out = makeImage(img.w, img.h);
  const span = Math.max(1, x1 - x0);
  for (let x = 0; x < img.w; x++) {
    const dy = -Math.round(rise * Math.max(0, Math.min(1.2, (x - x0) / span)));
    for (let y = 0; y < img.h; y++) {
      const c = img.px[y * img.w + x];
      if (c) setPixel(out, x, y + dy, c);
    }
  }
  return out;
}

/** Runs [gap, length, ...] back to pixel indices. */
export function indicesOf(runs = []) {
  const out = [];
  let at = 0;
  for (let k = 0; k < runs.length; k += 2) {
    at += runs[k];
    for (let n = 0; n < runs[k + 1]; n++) out.push(at++);
  }
  return out;
}
