// The Entity's critical hit. It has no poses and does not stir: everything happens to the tile
// its foe stands on (`still`, see index.js).
import { D1, D2, burst, ease, io, lerp, ring, rng, seg } from './brush.js';

// its own colours, from its sprite: pale folds over violet, and amber in the dark between them
const FOLDS = ['#fff1d6', '#d9c3d6', '#a98cba', '#7a5d90', '#4a3560'];
const AMBER = ['#ffe27a', '#f6b21e', '#c9731a', '#6e3208'];
const DARK = '#0b0610';

const WIDE = 62; // from the middle of the eye to its corner
const OPEN = 25; // and to its lid, wide open
const SHUTS = 110; // how long before the blow the lids start to rise

/** How high a lid stands over the eye's middle line at `x`, as a share. */
const lid = (x) => Math.max(0, 1 - (x / WIDE) ** 2) ** 0.75;

/** The eye lying in the ground at the foe's feet, `open` from 0 to 1, looking `gaze` aside. */
function eye(s, x, y, open, gaze, narrow) {
  const { ctx } = s;
  for (let i = -WIDE; i <= WIDE; i++) {
    const h = Math.round(OPEN * open * lid(i));
    const rim = Math.round(1 + 4 * lid(i));
    const at = Math.round(x + i);
    // the folds about it
    for (const [n, colour] of [FOLDS[3], FOLDS[2], FOLDS[1], FOLDS[0]].entries()) {
      const r = Math.round((rim * (4 - n)) / 4);
      ctx.fillStyle = colour;
      ctx.fillRect(at, y - h - r, 1, r);
      ctx.fillRect(at, y + h, 1, r);
    }
    if (!h) continue;
    ctx.fillStyle = DARK;
    ctx.fillRect(at, y - h, 1, h * 2);
    ctx.fillStyle = '#241433';
    ctx.fillRect(at, y - Math.round(h * 0.55), 1, Math.round(h * 1.1));
    const from = i - gaze;
    for (const [n, r] of [25, 21, 15, 8].entries()) {
      if (Math.abs(from) > r) continue;
      const tall = Math.min(h, Math.round(r * 0.78 * Math.sqrt(1 - (from / r) ** 2)));
      ctx.fillStyle = AMBER[3 - n];
      ctx.fillRect(at, y - tall, 1, tall * 2);
    }
    const slit = lerp(7, 2, narrow);
    if (Math.abs(from) <= slit) {
      const tall = Math.min(h, Math.round(18 * (1 - (from / (slit + 1)) ** 2)));
      ctx.fillStyle = DARK;
      ctx.fillRect(at, y - tall, 1, tall * 2);
    }
  }
  if (open > 0.7) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(x + gaze + 7), y + 5, 4, 2);
  }
}

/** A lid standing up round the foe, `up` from 0 to 1: pale folds leaning together. */
function fold(s, x, y, up, near) {
  const { ctx } = s;
  const tall = near ? 78 : 92;
  const bands = near ? 7 : 6;
  const foot = near ? OPEN * 0.8 : -OPEN * 0.5;
  // from dark to light across one fold
  const tones = near ? [4, 3, 2, 1, 0, 0, 1, 2] : [4, 4, 3, 3, 2, 1, 2, 3];
  for (let i = -WIDE; i <= WIDE; i++) {
    // each fold has a tip of its own
    const tip = Math.abs(Math.sin(((i / WIDE) * 0.5 + 0.5) * Math.PI * bands));
    const h = Math.round((tall * lid(i) ** 0.7 - 16 + 16 * tip ** 0.6) * up);
    if (h < 2) continue;
    const base = Math.round(y + foot * lid(i));
    for (let j = 0; j < h; j++) {
      const lean = 1 - (0.3 * j) / tall; // they close towards the top
      const sway = 5 * Math.sin(j * 0.075 + (near ? 0 : 1.7));
      const at = (((i + sway) / lean / WIDE) * 0.5 + 0.5) * bands + 4;
      const across = at - Math.floor(at);
      ctx.fillStyle =
        across < 0.14 ? '#160c1f' : FOLDS[tones[Math.floor(((across - 0.14) / 0.86) * 8)]];
      if (h - j < 3) ctx.fillStyle = near ? FOLDS[0] : FOLDS[2];
      ctx.fillRect(Math.round(x + i), base - j - 1, 1, 1);
    }
    ctx.fillStyle = '#160c1f';
    ctx.fillRect(Math.round(x + i), base - h - 1, 1, 1);
  }
}

export default {
  // It turns over in its sleep: the ground under the foe is an eye, which opens, and shuts
  entity: {
    still: true,
    hit: 980,
    after: 560,
    sky: 150,
    reach: [130, 130],
    back(s, q) {
      const { H, ctx } = s;
      const [x, y] = [Math.round(s.x + s.foe.x), Math.round(s.y + s.foe.y - 4)];
      const gone = seg(q, H + 260, H + 520);
      // the light goes out of the ground first
      const dark = ease(seg(q, 0, 300)) * (1 - gone);
      const r = rng(5);
      for (let j = -44; j <= 44; j += 2) {
        const half = 118 * dark * Math.sqrt(1 - (j / 46) ** 2) + (r() * 9 - 4) * dark;
        if (half < 2) continue;
        for (const [share, alpha] of [
          [1, 0.34],
          [0.82, 0.4],
          [0.64, 0.5],
        ]) {
          ctx.globalAlpha = alpha * (1 - gone);
          ctx.fillStyle = DARK;
          const w = Math.round(half * share);
          ctx.fillRect(x - w, y + j, w * 2, 2);
        }
      }
      ctx.globalAlpha = 1;
      const open =
        (0.06 * seg(q, 220, 330) + 0.94 * io(seg(q, 400, 590))) *
        (1 - ease(seg(q, H - 60, H))) *
        (1 - gone);
      // to one side, to the other, and then at whoever stands on it
      const gaze =
        q < 760
          ? lerp(-32, 34, io(seg(q, 600, 680))) * seg(q, 560, 590)
          : lerp(34, 0, io(seg(q, 770, 830)));
      if (q > 220 && gone < 1) {
        const width = gone ? 1 - gone : ease(seg(q, 220, 400));
        ctx.save();
        ctx.beginPath?.();
        ctx.rect?.(x - WIDE * width, y - 60, WIDE * 2 * width, 120);
        ctx.clip?.();
        eye(s, x, y, open, gaze, seg(q, 820, 870));
        ctx.restore();
      }
      const up = ease(seg(q, H - SHUTS, H)) * (1 - io(seg(q, H + 110, H + 330)));
      if (up > 0) fold(s, x, y, up, false);
    },
    draw(s, q) {
      const { H, ctx } = s;
      const [x, y] = [Math.round(s.x + s.foe.x), Math.round(s.y + s.foe.y - 4)];
      // what light there was is drawn down into it
      const pull = seg(q, 560, H - 40);
      if (pull > 0 && pull < 1)
        for (const [a, b, d, e] of D1) {
          const v = (pull * 1.7 + d) % 1;
          ctx.globalAlpha = Math.sin(v * Math.PI);
          ctx.fillStyle = AMBER[Math.floor(e * 3)];
          const wide = (a - 0.5) * 150 * (1 - v * 0.7);
          ctx.fillRect(Math.round(x + wide), Math.round(y - (1 - v) * (40 + 70 * b)), 1, 2 + Math.round(e * 4)); // prettier-ignore
        }
      ctx.globalAlpha = 1;
      const up = ease(seg(q, H - SHUTS, H)) * (1 - io(seg(q, H + 110, H + 330)));
      if (up > 0) fold(s, x, y, up, true);
      const k = seg(q, H - 10, H + 240);
      if (k > 0 && k < 1) {
        // where the lids met
        const h = Math.max(1, Math.round(9 * (1 - k) ** 2));
        for (let i = -WIDE; i <= WIDE; i++) {
          const t = Math.max(1, Math.round(h * lid(i)));
          const at = y - 24 + Math.round(3 * Math.sin(i * 0.12));
          ctx.fillStyle = t > 4 ? '#ffffff' : t > 2 ? AMBER[0] : AMBER[1];
          ctx.fillRect(x + i, at - (t >> 1), 1, t);
        }
        for (const r of [60, 104]) ring(ctx, x, y + 2, r * ease(k), 0.36, 1 - k, FOLDS.slice(1, 4));
      }
      burst(ctx, q - H, x, y - 10, [AMBER[0], AMBER[1], FOLDS[1], FOLDS[2]], { wide: 110 });
      for (const [a, b, d] of D2.slice(0, 20)) {
        // embers of the dark, when it has shut
        const v = seg(q, H + 200 + 120 * d, H + 460 + 90 * b);
        if (v <= 0 || v >= 1) continue;
        ctx.globalAlpha = 1 - v;
        ctx.fillStyle = FOLDS[3];
        ctx.fillRect(Math.round(x + (a - 0.5) * 110), Math.round(y - v * 34 * b), 2, 2);
      }
      ctx.globalAlpha = 1;
    },
  },
};
