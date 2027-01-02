// Critical hits of the bosses who hold the early and middle acts, one each (see index.js). They
// are `draw` moves: each puts itself, and whatever answers it, where it likes.
import {
  D1,
  D2,
  D3,
  EARTH,
  burst,
  cl,
  cracks,
  cut,
  dust,
  ease,
  gather,
  io,
  lerp,
  ring,
  rng,
  rush,
  seg,
  shade,
  star,
  streak,
  through,
} from './brush.js';

/** The pose at `q` of [[from, pose], ...]. */
const now = (list, q) => list.findLast(([t]) => t <= q)?.[1] ?? 11;
const gold = ['#fff0bd', '#f3cb6c', '#d9a441'];
const steel = ['#f4f7fb', '#b9c4d6', '#76839b'];
const white = '#ffffff';
/** White, then its colour, as it leaves and as it is back. */
const flash = (since, tint) => (since < 33 ? white : since < 66 ? tint : null);

/** Everything painted from here on ends at the ground line `y`: what is under it is under. */
function above(s, y, paint) {
  const { ctx } = s;
  ctx.save();
  ctx.beginPath?.();
  ctx.rect?.(0, 0, s.width, Math.round(y));
  ctx.clip?.();
  paint();
  ctx.restore();
}

// ------------------------------------------------------------------------- the Iron Captain --

const IRON = ['#1c222c', '#39424f', '#5f6b7b', '#8f9bab', '#c3ccd6', '#eef3f8'];
/** His old guard: [how long before the blow it is at the foe, how far up, how solid]. */
const GUARD = [
  [170, -17, 0.72],
  [85, 11, 0.82],
  [0, -2, 0.95],
];
const RIDE = 0.62; // sprite px a ms

function guard(s, q) {
  const { H, foe, ctx } = s;
  for (const [early, up, solid] of GUARD) {
    const t = q - (H - early);
    const dx = foe.x + t * RIDE - 20; // his lance is there before him
    const k = Math.min(seg(dx, foe.x - 168, foe.x - 92), 1 - seg(dx, foe.x + 52, foe.x + 142));
    if (k <= 0) continue;
    const y = foe.y + up;
    const pose = Math.floor((q + early) / 62) % 2 ? 6 : 7;
    for (const [ago, a] of [
      [54, 0.2],
      [27, 0.36],
    ])
      s.cell(pose, dx - ago * RIDE, y, { colour: IRON[3], alpha: a * k * solid });
    s.cell(pose, dx, y, { colour: IRON, alpha: k * solid });
    // what its hooves throw up is mist, not earth
    for (const [a, b, d, e] of D1.slice(0, 16)) {
      const v = (q / 260 + d) % 1;
      ctx.globalAlpha = 0.6 * k * (1 - v);
      ctx.fillStyle = IRON[3 + Math.floor(e * 3)];
      const z = 1 + Math.round(3 * b);
      const x = s.x + dx - 10 - a * 46 - v * 24;
      ctx.fillRect(Math.round(x), Math.round(s.y + y - 1 - v * 13 * b), z, z > 2 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
  }
}

// -------------------------------------------------------------------------- the Warchief -----

/** Slabs of the ground round the foe: [x, how far back, how high, how broad, lean, how late]. */
const SLABS = [
  [-26, -5, 62, 11, -15, 0],
  [27, -6, 74, 12, 17, 40],
  [3, -9, 50, 14, 5, 70],
  [-17, 7, 30, 10, -12, 30],
  [19, 8, 36, 11, 13, 60],
];

/** A broken slab, `up` of it out of the ground: one face in the light, and a slanting top. */
function slab(ctx, x, y, tall, half, lean, up) {
  const sunk = Math.round(tall * (1 - up)); // what is under the ground is its foot
  for (let i = Math.max(0, sunk); i < tall; i++) {
    const k = i / tall;
    const w = half * (1 - 0.3 * k);
    const mid = x + lean * k ** 1.2;
    const at = y - (i - sunk);
    // the top is broken off at a slant, high on the side it leans to
    const cut = Math.max(0, i - tall + 13) / 13;
    const left = Math.round(mid - w + (lean > 0 ? cut * w * 1.9 : 0));
    const right = Math.round(mid + w - (lean > 0 ? 0 : cut * w * 1.9));
    const n = Math.max(1, right - left);
    const edge = Math.round(left + n * (0.42 + 0.1 * Math.sin(i * 0.35 + x)));
    ctx.fillStyle = '#1d170d';
    ctx.fillRect(left - 1, at - (cut ? 1 : 0), n + 2, cut ? 2 : 1);
    ctx.fillStyle = (i * 3 + x) % 23 < 2 ? '#4b4129' : '#b3a475';
    ctx.fillRect(left, at, Math.max(1, edge - left), 1);
    ctx.fillStyle = (i * 5 + x) % 31 < 3 ? '#3a321f' : '#675b3d';
    ctx.fillRect(edge, at, Math.max(0, right - edge), 1);
    ctx.fillStyle = '#efe3ba';
    if (i > 5) ctx.fillRect(left, at, 1, 1);
  }
}

const FIRST = 330; // the first blow, into the ground

function slabs(s, q, front) {
  const { H, ctx, foe } = s;
  if (q >= H) return;
  for (const [x, back, tall, half, lean, late] of SLABS) {
    if (back > 0 !== front) continue;
    const t0 = FIRST + 130 + late;
    const up = through(
      [
        [t0, 0],
        [t0 + 70, 1.12],
        [t0 + 130, 1],
      ],
      q,
    );
    if (up <= 0) continue;
    // the laugh shakes them
    const jolt = q > H - 60 ? 0 : Math.round(Math.sin(q / 17 + x) * 0.5);
    slab(ctx, Math.round(s.x + foe.x + x + jolt), Math.round(s.y + foe.y + back), tall, half, lean, up); // prettier-ignore
  }
}

// ------------------------------------------------------------------- the Knight Commander ----

const TURNS = 400; // he has pulled up beyond his foe and wheels round

// ------------------------------------------------------------------------------ the Archmage --

const PAGES = (() => {
  const r = rng(412);
  return Array.from({ length: 26 }, (_, i) => ({
    from: 205 + i * 15,
    way: (i / 26) * Math.PI * 2 * 3 + r() * 0.5,
    high: 12 + ((i * 7) % 26) * 2.3,
    wide: 36 + r() * 9,
    turn: r() * 6,
    arc: 24 + r() * 40,
  }));
})();
const SHEETS = ['#fff6da', '#e8d6a8', '#b99f6c'];

/** One loose page, `seen` of its width to be seen (its back is darker). */
function page(ctx, x, y, seen, tone, hot) {
  const w = Math.max(1, Math.round(7 * Math.abs(seen)));
  const [px, py] = [Math.round(x - w / 2), Math.round(y - 4)];
  // a soft edge: a dark one is half the page at the size of the map
  ctx.fillStyle = '#8a7148';
  ctx.fillRect(px - 1, py - 1, w + 2, 10);
  ctx.fillStyle = hot ? white : seen > 0 ? SHEETS[0] : SHEETS[1];
  ctx.fillRect(px, py, w, 8);
  if (w < 4 || hot) return;
  ctx.fillStyle = seen > 0 ? tone[0] : SHEETS[2];
  for (const line of [1, 3, 5]) ctx.fillRect(px + 1, py + line, w - 2 - (line === 5 ? 2 : 0), 1);
}

/** Where page `p` is at `q`: [x, y, its depth (under 0 behind the foe), its width]. */
function pageAt(s, p, q) {
  const { H, foe } = s;
  const out = io(seg(q, p.from, p.from + 250));
  const shut = ease(seg(q, H - 95, H)) ** 2;
  const speed = q / 260 + Math.max(0, q - 600) / 170;
  const way = p.way + speed;
  const wide = p.wide * (1 - 0.9 * shut);
  const x = foe.x + Math.cos(way) * wide;
  const y = foe.y - lerp(p.high, 34, shut) + Math.sin(way) * 11 * (1 - shut) - 2;
  return [
    lerp(17, x, out),
    lerp(-38, y, out) - Math.sin(out * Math.PI) * p.arc,
    out < 1 ? 1 : Math.sin(way),
    Math.cos(q / 70 + p.turn),
  ];
}

function pages(s, q, front) {
  const { H, ctx } = s;
  if (q >= H) return;
  for (const p of PAGES) {
    if (q < p.from) continue;
    const [x, y, depth, seen] = pageAt(s, p, q);
    if (depth >= 0 === front) page(ctx, s.x + x, s.y + y, seen, s.tone, q > H - 45);
  }
}

/** The ruled circle under the foe: two rings, strokes between them, and signs that turn. */
function circle(s, q) {
  const { H, ctx, foe, tone } = s;
  const [x, y] = [s.x + foe.x, s.y + foe.y - 1];
  const k = seg(q, 430, 760);
  const gone = seg(q, H + 90, H + 300);
  if (k <= 0 || gone >= 1) return;
  const tight = 1 - 0.3 * ease(seg(q, H - 95, H)) + 0.5 * ease(seg(q, H, H + 260));
  ctx.globalAlpha = 1 - gone;
  for (const [r, n, c] of [
    [52, 150, 2],
    [41, 120, 1],
    [22, 70, 2],
  ])
    for (let i = 0; i < n * k; i++) {
      const a = (i / n) * 2 * Math.PI - 1.6;
      ctx.fillStyle = tone[q > H - 60 && q < H + 60 ? 3 : c];
      ctx.fillRect(Math.round(x + Math.cos(a) * r * tight), Math.round(y + Math.sin(a) * r * tight * 0.36), 2, 1); // prettier-ignore
    }
  for (let n = 0; n < 12 * k; n++) {
    const a = (n / 12) * 2 * Math.PI + q / 900;
    const [px, py] = [x + Math.cos(a) * 46.5 * tight, y + Math.sin(a) * 46.5 * tight * 0.36];
    ctx.fillStyle = tone[3];
    const sign = (n * 5) % 4;
    ctx.fillRect(Math.round(px - 1), Math.round(py - 1), sign === 1 ? 1 : 3, 1);
    ctx.fillRect(Math.round(px), Math.round(py - 1), 1, sign === 2 ? 2 : 3);
    if (sign === 3) ctx.fillRect(Math.round(px - 1), Math.round(py + 1), 2, 1);
  }
  ctx.globalAlpha = 1;
}

// --------------------------------------------------------------------------- the Dark Rider --

const BLACK = ['#07050b', '#120c1a', '#22162f'];
const SUNK = 290; // he is under
const RISES = 590; // and comes up beneath his foe
const SINKS = 300; // how long after the blow he goes again
/** Where he comes down: a lance's length short of his foe, or on it if someone is there. */
const lands = ({ foe, shut }) => foe.x - (shut.near ? 20 : 46);

/** A pool of shadow with a ragged edge, lying at (x, y) from where he began. */
function pool(s, x, y, rx, q, alpha = 1) {
  const { ctx } = s;
  if (rx < 2 || alpha <= 0) return;
  const ry = rx * 0.3;
  const r = rng(17);
  for (let j = -Math.ceil(ry); j <= ry; j++) {
    const half = rx * Math.sqrt(Math.max(0, 1 - (j / ry) ** 2));
    const lick = 3 * Math.sin(q / 60 + j * 1.9) + r() * 4;
    for (const [share, colour, a] of [
      [1, BLACK[2], 0.75],
      [0.86, BLACK[0], 0.95],
    ]) {
      const w = Math.round((half + lick) * share);
      if (w < 1) continue;
      ctx.globalAlpha = a * alpha;
      ctx.fillStyle = colour;
      ctx.fillRect(Math.round(s.x + x - w), Math.round(s.y + y + j), w * 2, 1);
    }
  }
  ctx.globalAlpha = 1;
}

/** Shreds of dark thrown up with him. */
function shreds(ctx, k, x, y, wide, tall) {
  if (k <= 0 || k >= 1) return;
  for (const [a, b, d, e] of D2) {
    const u = cl(k * 1.3 - 0.3 * d);
    if (u <= 0 || u >= 1) continue;
    const z = Math.max(1, Math.round((5 - 2 * e) * (1 - u)));
    const out = ease(u);
    ctx.fillStyle = e < 0.2 ? '#a33442' : e < 0.4 ? '#4a3560' : BLACK[Math.floor(e * 3)];
    ctx.fillRect(
      Math.round(x + (a - 0.5) * wide * (0.3 + out)),
      Math.round(y - b * tall * out + 40 * u * u),
      z,
      z + Math.round(4 * (1 - u) * b),
    );
  }
}

// ---------------------------------------------------------------------------- the Iron Wall --

const SHIELD = [9, -63, 29, -2]; // where it is on his standing sprite, from his feet
const GREY = ['#22262e', '#434a56', '#6d7683', '#a3acb8', '#dfe5ec'];
/** The shields that close in: [from, to (from the foe), how far back, when, seen from behind]. */
const SHIELDS = [
  [-6, -5, -12, 540, 1],
  [70, 30, -2, 590, -1],
  [-46, -27, 6, 640, 1],
  [44, 19, 9, 690, -1],
];

/** The wall that stands up behind the foe, a course at a time, and goes back down. */
function wall(s, q) {
  const { H, ctx, foe } = s;
  const [x, y] = [s.x + foe.x + 34, s.y + foe.y + 3];
  const down = io(seg(q, H + 250, H + 430));
  const broke = q >= H;
  for (let row = 0; row < 9; row++) {
    const up = ease(seg(q, 255 + row * 26, 320 + row * 26));
    if (up <= 0) continue;
    const top = y - row * 10 - 10 * up + 96 * down;
    for (let n = 0; n < 5; n++) {
      const wide = 13;
      const px = x - 30 + n * wide + (row % 2 ? 6 : 0) - row * 0.8;
      // crenels at the top
      if (row === 8 && n % 2) continue;
      const shove = broke ? ((n * 7 + row * 5) % 5) * ease(seg(q, H, H + 60)) : 0;
      const by = top + shove * 0.4;
      const tall = Math.min(10, y + 1 - by);
      if (tall <= 0) continue;
      const tone = (n * 3 + row * 5) % 4;
      ctx.fillStyle = '#191c22';
      ctx.fillRect(Math.round(px + shove), Math.round(by), wide, Math.round(tall));
      ctx.fillStyle = ['#59616d', '#4d545f', '#656e7b', '#535b66'][tone];
      ctx.fillRect(Math.round(px + shove) + 1, Math.round(by) + 1, wide - 2, Math.max(0, Math.round(tall) - 2)); // prettier-ignore
      ctx.fillStyle = '#8d97a5';
      ctx.fillRect(Math.round(px + shove) + 1, Math.round(by) + 1, wide - 3, 1);
      ctx.fillRect(Math.round(px + shove) + 1, Math.round(by) + 1, 1, Math.max(0, Math.round(tall) - 3)); // prettier-ignore
    }
  }
}

function shields(s, q, front) {
  const { H, ctx, foe } = s;
  for (const [from, to, back, when, side] of SHIELDS) {
    if (back > 0 !== front || q < when - 110) continue;
    const k = ease(seg(q, when - 110, when)) ** 2;
    const gone = seg(q, H + 40, H + 260);
    const x = foe.x + lerp(from + 20 * Math.sign(to), to, k) + Math.sign(to) * 30 * ease(gone);
    const y = foe.y + back - 31 + 22 * gone * gone;
    const colour = q > when - 20 && q < when + 30 ? '#f4f7fb' : GREY;
    s.piece(11, SHIELD, x, y, {
      colour,
      alpha: seg(q, when - 110, when - 50) * 0.94 * (1 - gone),
      wide: side * 0.8,
      angle: Math.sign(to) * 0.5 * gone,
    });
    const hit = seg(q, when, when + 110);
    if (hit > 0 && hit < 1)
      star(ctx, s.x + x, s.y + y + 26, Math.round(7 * Math.sin(hit * Math.PI)));
  }
}

// ---------------------------------------------------------------------- the Berserker King ---

const THROWN = 190;
const CAUGHT = 800;

/** His axe with nobody at it: cut from his standing sprite, with the handle his hand hides. */
function axe(s, x, y, angle) {
  const { ctx } = s;
  const a = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4); // an eighth of a turn at a time
  const [c, d] = [Math.cos(a), Math.sin(a)];
  for (let i = 0; i < 24; i++) {
    const [hx, hy] = [-7 - i * 0.42, 8 + i];
    const [px, py] = [s.x + x + hx * c - hy * d, s.y + y + hx * d + hy * c];
    ctx.fillStyle = '#1a0e08';
    ctx.fillRect(Math.round(px) - 2, Math.round(py) - 1, 4, 3);
  }
  for (let i = 0; i < 23; i++) {
    const [hx, hy] = [-7 - i * 0.42, 8 + i];
    const [px, py] = [s.x + x + hx * c - hy * d, s.y + y + hx * d + hy * c];
    ctx.fillStyle = i % 5 ? '#6b3c26' : '#a5764c';
    ctx.fillRect(Math.round(px) - 1, Math.round(py), 2, 1);
  }
  ctx.save();
  ctx.beginPath?.();
  // not the fist below it
  s.piece(11, [22, -72, 40, -40], x + 4.5 * c, y + 4.5 * d, { angle: a });
  s.piece(11, [13, -72, 22, -48], x - 9 * c + 4 * d, y - 9 * d - 4 * c, { angle: a });
  ctx.restore();
}

function thrownAxe(s, q, hand) {
  const up = seg(q, THROWN, 400);
  const down = seg(q, 610, CAUGHT);
  if (up <= 0 || down >= 1 || (up >= 1 && down <= 0)) return;
  const spin = (q / 1000) * 26;
  if (up < 1) axe(s, lerp(10, hand, up * 0.4), -96 - 190 * ease(up), spin);
  else {
    const y = -300 + 196 * down ** 1.6;
    axe(s, hand, y, spin);
    // it comes down whistling
    s.px(hand - 9, y - 46, '#dfe5ec', 1, 24, 0.6);
    s.px(hand + 8, y - 54, '#dfe5ec', 1, 30, 0.5);
  }
}

/** What a fist leaves in the air: a blunt white wedge and a ring about it. */
function knock(ctx, q, t0, x, y, size) {
  const k = seg(q, t0, t0 + 150);
  if (k <= 0 || k >= 1) return;
  const r = rng(t0);
  for (let n = 0; n < 9; n++) {
    const a = (n / 9) * 2 * Math.PI + r() * 0.5;
    const [from, to] = [size * ease(k) * 0.6, size * (0.5 + 0.7 * ease(k)) * (0.7 + 0.5 * r())];
    for (let i = from; i < to; i++) {
      ctx.fillStyle = i < to * 0.75 ? white : '#f3cb6c';
      const w = k < 0.5 ? 2 : 1;
      ctx.fillRect(Math.round(x + Math.cos(a) * i), Math.round(y + Math.sin(a) * i), w, w);
    }
  }
}

export default {
  // The Iron Captain never leaves his post. He gives the order, and his old guard rides
  captain: {
    weapon: 'Lance',
    anywhere: true,
    hit: 960,
    after: 760,
    sky: 190,
    reach: [190, 190],
    back(s, q) {
      const { H, ctx, foe } = s;
      // a grey mist lies over the ground they come across
      const o = Math.min(seg(q, 330, 560), 1 - seg(q, H + 120, H + 420));
      if (o <= 0) return;
      for (const [a, b, d, e] of [...D2, ...D3]) {
        const x = (a - 0.5) * 290 + 26 * Math.sin(q / 500 + d * 9);
        const w = 24 + b * 60;
        ctx.globalAlpha = o * (0.07 + 0.13 * e);
        ctx.fillStyle = IRON[3 + Math.floor(e * 3)];
        ctx.fillRect(Math.round(s.x + foe.x + x - w / 2), Math.round(s.y + foe.y + (d - 0.5) * 30), Math.round(w), 2); // prettier-ignore
      }
      ctx.globalAlpha = 1;
    },
    draw(s, q) {
      const { H, ctx, foe } = s;
      const poses = [
        [0, 11],
        [70, 1],
        [180, 2],
        [290, 3],
        [470, 4],
        [560, 5],
        [H + 210, 8],
        [H + 350, 9],
        [H + 590, 10],
        [H + 690, 11],
      ];
      s.cell(now(poses, q), 0);
      // the order: the light runs up the lance as he lifts it
      const lit = seg(q, 200, 420);
      if (lit > 0 && lit < 1)
        star(ctx, s.x - 2, s.y - 112, Math.round(11 * Math.sin(lit * Math.PI)));
      const call = seg(q, 290, 520);
      if (call > 0 && call < 1)
        for (const r of [34, 58])
          ring(ctx, s.x + 2, s.y - 66, r * ease(call), 1, 0.7 * (1 - call), steel);
      guard(s, q);
      // each that rides through takes its share; the third lands the blow
      for (const [n, early] of [170, 85, 0].entries()) {
        const t = seg(q, H - early - 12, H - early + (n === 2 ? 190 : 110));
        const y = s.y + foe.y - 40 + [-9, 8, 0][n];
        streak(ctx, t, [s.x + foe.x - 54, y + 3], [s.x + foe.x + 66, y - 3], n === 2 ? 8 : 4, [IRON[4], white]); // prettier-ignore
      }
      burst(ctx, q - H, s.x + foe.x, s.y + foe.y - 22, IRON.slice(2), { wide: 110 });
      s.sparks(foe.x, foe.y - 36, q);
    },
  },

  // The Warchief breaks the ground under his foe, laughs, and lets the axe drink a second time
  warchief: {
    weapon: 'Axe',
    hit: 1000,
    after: 560,
    freeze: 60,
    sky: 170,
    reach: [130, 150],
    back(s, q) {
      const { H, ctx, foe } = s;
      const [x, y] = [s.x + foe.x, s.y + foe.y];
      // the crack runs from his axe to the foe
      const run = seg(q, FIRST, FIRST + 130);
      const o = 1 - seg(q, H + 200, H + 420);
      if (run > 0 && o > 0) {
        ctx.globalAlpha = o;
        const r = rng(8);
        let py = s.y - 2;
        for (let i = 0; i < (foe.x - 24) * run; i++) {
          if (i % 3 === 0) py = cl(py + Math.round((r() - 0.5) * 4), s.y - 5, s.y + 3);
          ctx.fillStyle = '#1d170d';
          ctx.fillRect(Math.round(s.x + 26 + i), py, 1, 3);
          if (i % 5 < 2) ctx.fillStyle = '#d2572c';
          ctx.fillRect(Math.round(s.x + 26 + i), py + 1, 1, 1);
        }
        ctx.globalAlpha = 1;
      }
      cracks(ctx, q, FIRST + 110, x, y, { reach: 1.6, lit: '#d2572c', stay: H - FIRST + 60 });
      slabs(s, q, false);
    },
    draw(s, q) {
      const { H, ctx, foe } = s;
      const [x, y] = [s.x + foe.x, s.y + foe.y];
      const poses = [
        [0, 11],
        [60, 1],
        [FIRST - 45, 2],
        [FIRST + 90, 3],
        [440, 4],
        [560, 5],
        [620, 4],
        [680, 5],
        [770, 6],
        [860, 7],
        [H - 30, 8],
        [H + 110, 9],
        [H + 330, 10],
        [H + 440, 11],
      ];
      const dx = through(
        [
          [H - 50, 0],
          [H, 12],
          [H + 320, 12],
          [H + 440, 0],
        ],
        q,
      );
      s.cell(now(poses, q), dx, q > 440 && q < 760 ? -Math.round(Math.abs(Math.sin(q / 55))) : 0);
      cut(ctx, seg(q, FIRST - 60, FIRST + 110), s.x + 2, s.y - 38, 46, 48, -2.3, 1.1, 7, [white, '#f2c9a0', '#a33442']); // prettier-ignore
      dust(ctx, s.x + 36, s.y + 1, q, FIRST, D1, EARTH);
      slabs(s, q, true);
      for (const [n, at] of [-22, 20].entries())
        dust(ctx, x + at, y + 2, q, FIRST + 140 + n * 40, D1.slice(n * 12, n * 12 + 14), EARTH);
      // his laugh
      for (const t0 of [500, 590, 680]) {
        const k = seg(q, t0, t0 + 130);
        if (k <= 0 || k >= 1) continue;
        for (const [a, b] of [
          [-0.9, 1],
          [-0.45, 1.2],
          [0, 1],
        ])
          for (let i = 0; i < 5; i++)
            s.px(7 + Math.cos(a) * (11 + 9 * k + i) * b, -66 + Math.sin(a) * (11 + 9 * k + i), '#fff0bd'); // prettier-ignore
      }
      gather(ctx, seg(q, 830, H - 30), s.x - 30, s.y - 40, 34, ['#f3cb6c', '#d2572c', '#a33442']);
      // the second blow goes through stone and foe alike
      streak(ctx, seg(q, H - 20, H + 210), [s.x + 4, y - 30], [x + 74, y - 36], 13, ['#d2572c', '#fff6da']); // prettier-ignore
      const t = q - H;
      if (t > 0)
        for (const [n, [a, b, d, e]] of D2.entries()) {
          const u = t / (360 + 260 * d);
          if (u > 1) continue;
          // chunks, all one way
          const z = e < 0.25 ? 7 : e < 0.6 ? 4 : 2;
          const px = x + (a - 0.5) * 56 + (40 + 90 * b) * ease(u);
          const py = Math.min(y - 5 + 14 * e, y - 6 - 40 * d - 70 * b * u + 150 * u * u);
          ctx.globalAlpha = 1 - u ** 3;
          ctx.fillStyle = '#3f3621';
          if (z > 2) ctx.fillRect(Math.round(px), Math.round(py) + 1, z + 1, z - 1);
          ctx.fillStyle = n % 3 ? '#a89a6d' : '#6e6243';
          ctx.fillRect(Math.round(px), Math.round(py), z, z - 1);
          ctx.fillStyle = '#e5d8ad';
          ctx.fillRect(Math.round(px), Math.round(py), z >> 1, 1);
        }
      ctx.globalAlpha = 1;
      s.sparks(foe.x, foe.y - 34, q);
    },
  },

  // The Knight Commander knows when the second push comes: through, round, and through again
  commander: {
    weapon: 'Lance',
    hit: 1000,
    after: 440,
    freeze: 60,
    sky: 170,
    reach: [170, 210],
    draw(s, q) {
      const { H, ctx, foe } = s;
      const y = s.y + foe.y;
      // with no room to turn beyond his foe he is home at once, and comes again from there
      const round = !s.shut.past;
      const beyond = round ? foe.x + 86 : foe.x + 20;
      const from = round ? beyond : -14;
      const poses = [
        [0, 11],
        [60, 1],
        [150, 2],
        [205, 3],
        [245, 4],
        [330, 3],
        [TURNS, 5],
        [520, 6],
        [720, 7],
        [780, 8],
        [840, 7],
        [900, 8],
        [H - 40, 9],
        [H + 250, 10],
      ];
      const at = (t) =>
        t < 720 && (round || t < TURNS)
          ? through(
              [
                [60, 0],
                [150, -10],
                [330, lerp(-10, beyond, 0.8)],
                [TURNS + 20, beyond],
              ],
              t,
            )
          : lerp(from, round ? 0 : beyond, seg(t, 735, H + 90) ** 1.35);
      const home = H + (round ? 300 : 130);
      const back = round && q >= 520 && q < home;
      const colour =
        flash(Math.abs(q - home), gold[1]) ?? (round ? null : flash(Math.abs(q - TURNS), steel[1]));
      if (q >= home) s.cell(q < home + 90 ? 10 : 11, 0, 0, { colour });
      else {
        if (q > 740 ? q < H + 110 : q > 160 && q < 390)
          for (const [ago, a] of [
            [75, 0.18],
            [45, 0.3],
            [20, 0.45],
          ])
            s.cell(now(poses, q - ago), at(q - ago), 0, { colour: q > 740 ? gold[1] : steel[1], alpha: a, mirror: back }); // prettier-ignore
        s.cell(now(poses, q), at(q), 0, { mirror: back, colour });
      }
      const X = s.x + at(q);
      // out: an ordinary charge, and an ordinary cut
      rush(ctx, seg(q, 160, 390), X - 12, s.y - 6, steel);
      dust(ctx, s.x - 14, s.y + 2, q, 150, D1.slice(0, 16), EARTH);
      streak(ctx, seg(q, 225, 380), [s.x + foe.x - 50, y - 38], [s.x + foe.x + 56, y - 42], 5, steel); // prettier-ignore
      if (round) dust(ctx, s.x + beyond + 16, s.y + 2, q, TURNS - 20, D1.slice(8, 26), EARTH);
      // he lifts the lance, and the light goes down it to the point
      gather(ctx, seg(q, 520, 735), s.x + from + (round ? -34 : 34), s.y - 66, 46, gold, {
        glint: 15,
        rate: 1.7,
      });
      // back: everything he has
      const way = round ? 1 : -1;
      const k = seg(q, 745, H + 130);
      if (k > 0 && k < 1) {
        ctx.save();
        if (round) {
          ctx.translate(2 * X, 0);
          ctx.scale(-1, 1);
        }
        rush(ctx, k, X - 8, s.y - 4, gold, { tall: 86, long: 170 });
        ctx.restore();
      }
      dust(ctx, s.x + from, s.y + 2, q, 735, D2.slice(0, 30), EARTH);
      streak(ctx, seg(q, H - 30, H + 230), [s.x + foe.x + 92 * way, y - 44], [s.x + foe.x - 84 * way, y - 36], 14, [gold[1], white]); // prettier-ignore
      const o = seg(q, H, H + 240);
      if (o > 0 && o < 1)
        for (const r of [30, 54]) ring(ctx, s.x + foe.x, y - 38, r * ease(o), 1, 1 - o, gold);
      burst(ctx, q - H, s.x + foe.x, y - 20, gold, { wide: 90 });
      s.sparks(foe.x, foe.y - 36, q);
    },
  },

  // The Archmage reads the middle pages, the ones nobody else kept, and shuts the book on them
  archmage: {
    weapon: 'Tome',
    also: 'Light',
    anywhere: true,
    hit: 1040,
    after: 620,
    sky: 190,
    reach: [110, 130],
    back(s, q) {
      const { H, ctx, foe } = s;
      const dim = Math.min(seg(q, 430, 760), 1 - seg(q, H + 60, H + 260));
      if (dim > 0) shade(ctx, s.x + foe.x, s.y + foe.y, 58, 0.45 * dim);
      circle(s, q);
      pages(s, q, false);
    },
    draw(s, q) {
      const { H, ctx, foe, tone } = s;
      const [x, y] = [s.x + foe.x, s.y + foe.y];
      const poses = [
        [0, 11],
        [60, 1],
        [180, 2],
        [330, 3],
        [520, 4],
        [620, 5],
        [800, 6],
        [H - 20, 7],
        [H + 150, 8],
        [H + 260, 9],
        [H + 470, 10],
        [H + 560, 11],
      ];
      s.cell(now(poses, q), 0);
      // what he reads stands up out of the book as light
      const lit = seg(q, 170, 700);
      if (lit > 0 && lit < 1)
        for (const [a, b, d, e] of D1) {
          const v = (lit * 2.2 + d) % 1;
          ctx.globalAlpha = Math.sin(v * Math.PI) * Math.sin(lit * Math.PI);
          ctx.fillStyle = tone[1 + Math.floor(e * 3)];
          ctx.fillRect(Math.round(s.x + 18 + (a - 0.5) * 20), Math.round(s.y - 42 - v * (20 + 34 * b)), 1, 2); // prettier-ignore
        }
      ctx.globalAlpha = 1;
      pages(s, q, true);
      gather(ctx, seg(q, 800, H - 20), s.x + 1, s.y - 81, 30, tone.slice(1), { glint: 12 });
      // shut: a clap of light where the pages met, and they come down burnt
      const k = seg(q, H - 15, H + 250);
      if (k > 0 && k < 1) {
        for (const [r, n] of [
          [30, 0],
          [60, 1],
        ])
          ring(ctx, x, y - 32, r * ease(k), 1, (1 - k) * (n ? 0.6 : 1), tone.slice(1));
        // a blade of light, pointed at both ends
        for (const [share, colour] of [
          [1, tone[1]],
          [0.72, tone[2]],
          [0.42, white],
        ])
          for (let i = -66; i <= 40; i++) {
            const w = Math.round(44 * share * (1 - k) ** 2 * (1 - Math.abs(i + 4) / (i < -4 ? 62 : 44)) ** 0.8); // prettier-ignore
            if (!(w > 0)) continue;
            ctx.fillStyle = colour;
            ctx.fillRect(Math.round(x - w / 2), Math.round(y - 36 + i), w, 1);
          }
        star(ctx, x, y - 34, Math.round(46 * (1 - k) ** 2), 2);
      }
      const clap = seg(q, H - 15, H + 130);
      if (clap > 0 && clap < 1) star(ctx, s.x + 12, s.y - 40, Math.round(9 * (1 - clap)));
      const t = q - H;
      if (t > 0)
        for (const [a, b, d, e] of D2.slice(0, 44)) {
          const u = t / (330 + 290 * d);
          if (u > 1) continue;
          const px = x + (a - 0.5) * (40 + 100 * ease(u)) + 5 * Math.sin(u * 9 + b * 6);
          const py = y - 34 - (b - 0.4) * 70 * ease(u) + 46 * u * u;
          const w = Math.max(1, Math.round(5 * Math.abs(Math.cos(u * 9 + e * 6))));
          ctx.globalAlpha = 1 - u ** 3;
          ctx.fillStyle = u < 0.25 ? white : e < 0.45 ? SHEETS[Math.floor(e * 6)] : tone[1 + Math.floor(e * 3)]; // prettier-ignore
          ctx.fillRect(Math.round(px), Math.round(py), w, e < 0.5 ? 4 : 2);
        }
      ctx.globalAlpha = 1;
      s.sparks(foe.x, foe.y - 34, q);
    },
  },

  // The Dark Rider came out of the dark and will go back into it: under, and up
  rider: {
    weapon: 'Lance',
    anywhere: true,
    lands: true,
    hit: 980,
    after: 640,
    freeze: 50,
    sky: 210,
    reach: [150, 150],
    back(s, q) {
      const { H, foe } = s;
      const to = lands(s);
      // his own shadow opens, runs along the ground, and opens again under the foe
      const k = io(seg(q, SUNK + 30, 500));
      if (q < RISES + 190) {
        const open = q < SUNK ? 40 * ease(seg(q, 90, 210)) : lerp(40, 20, seg(q, SUNK, SUNK + 60));
        const wide = q < 500 ? open : lerp(20, 50, ease(seg(q, 500, RISES)));
        pool(s, lerp(0, foe.x, k), lerp(0, foe.y, k), wide * (1 - seg(q, RISES + 90, RISES + 190)), q); // prettier-ignore
        // what it leaves behind as it runs
        if (k > 0 && k < 1)
          for (const ago of [0.1, 0.2, 0.3]) {
            const then = Math.max(0, k - ago);
            pool(s, lerp(0, foe.x, then), lerp(0, foe.y, then), 15 - ago * 30, q, 0.5 - ago);
          }
      }
      const t = H + SINKS;
      pool(s, to, foe.y, 40 * ease(seg(q, t - 90, t)) * (1 - seg(q, t + 110, t + 190)), q);
      pool(s, 0, 0, 40 * ease(seg(q, t + 60, t + 130)) * (1 - seg(q, t + 230, t + 320)), q);
    },
    draw(s, q) {
      const { H, ctx, foe } = s;
      const [x, y] = [s.x + foe.x, s.y + foe.y];
      const to = lands(s);
      const t = H + SINKS;
      if (q < SUNK) {
        const poses = [
          [0, 11],
          [50, 1],
          [110, 2],
          [180, 3],
        ];
        above(s, s.y, () => s.cell(now(poses, q), 0, 96 * seg(q, 170, SUNK) ** 1.6));
      } else if (q >= RISES && q < t + 110) {
        // straight up through the foe, over, and down on it from short of it
        const up = seg(q, RISES, 790);
        const down = seg(q, 830, H) ** 2;
        const dx = q < 830 ? lerp(foe.x - 6, to - 8, io(seg(q, 660, 830))) : lerp(to - 8, to, down);
        const dy = q < 830 ? lerp(84, -78, ease(up)) : lerp(-78, 0, down);
        const poses = [
          [0, 4],
          [700, 5],
          [790, 6],
          [880, 7],
          [H - 30, 8],
          [H + 120, 9],
          [t - 60, 3],
        ];
        const sink = 96 * seg(q, t, t + 110) ** 1.6;
        above(s, q < 700 || q > t ? y + 1 : s.height, () => {
          if (q < H)
            for (const [ago, a] of [
              [50, 0.3],
              [25, 0.5],
            ])
              if (q - ago > RISES)
                s.cell(now(poses, q - ago), dx, foe.y + dy + (q < 790 ? ago * 0.9 : -ago * 0.9 * down), { colour: BLACK[1], alpha: a }); // prettier-ignore
          s.cell(now(poses, q), dx, foe.y + dy + sink);
        });
      } else if (q >= t + 110) {
        const up = ease(seg(q, t + 110, t + 230));
        above(s, s.y, () => s.cell(q < t + 250 ? 10 : 11, 0, 96 * (1 - up)));
      }
      shreds(ctx, seg(q, RISES - 20, RISES + 330), x, y, 86, 130);
      shreds(ctx, seg(q, 200, 420), s.x, s.y, 66, 44);
      shreds(ctx, seg(q, t + 20, t + 220), s.x + to, y, 66, 44);
      const eye = seg(q, 760, 880);
      if (eye > 0 && eye < 1) star(ctx, s.x + to + 38, y - 163, Math.round(12 * Math.sin(eye * Math.PI))); // prettier-ignore
      // the blow comes down out of the black, and red runs out from under it
      streak(ctx, seg(q, H - 60, H + 170), [s.x + to - 2, y - 150], [x + 14, y - 2], 11, ['#a33442', '#ffd9d2']); // prettier-ignore
      const k = seg(q, H, H + 260);
      if (k > 0 && k < 1)
        for (const r of [34, 62]) ring(ctx, x, y - 1, r * ease(k), 0.34, 1 - k, ['#a33442', BLACK[2], '#d8455a']); // prettier-ignore
      burst(ctx, q - H, x, y - 8, ['#d8455a', '#7d1f33', BLACK[2], BLACK[1]], { wide: 96 });
      s.sparks(foe.x, foe.y - 30, q);
    },
  },

  // The Iron Wall, as he always said it: walls, then shields, then me
  wall: {
    weapon: 'Lance',
    hit: 1060,
    after: 560,
    freeze: 70,
    sky: 170,
    reach: [130, 160],
    back(s, q) {
      const { H, ctx, foe } = s;
      wall(s, q);
      dust(ctx, s.x + foe.x + 34, s.y + foe.y + 3, q, 270, D2.slice(0, 30), ['#8d97a5', '#59616d', '#c3ccd6']); // prettier-ignore
      dust(ctx, s.x + foe.x + 34, s.y + foe.y + 3, q, H + 280, D2.slice(30, 60), ['#8d97a5', '#59616d', '#c3ccd6']); // prettier-ignore
      shields(s, q, false);
    },
    draw(s, q) {
      const { H, ctx, foe } = s;
      const [x, y] = [s.x + foe.x, s.y + foe.y];
      const poses = [
        [0, 11],
        [70, 1],
        [215, 2],
        [330, 3],
        [450, 4],
        [560, 5],
        [720, 6],
        [800, 7],
        [910, 8],
        [H - 25, 9],
        [H + 330, 10],
        [H + 450, 11],
      ];
      const dx = through(
        [
          [790, 0],
          [840, 16],
          [H - 40, 14],
          [H, 24],
          [H + 320, 24],
          [H + 450, 0],
        ],
        q,
      );
      s.cell(now(poses, q), dx);
      // walls: the shield comes down and the ground answers
      dust(ctx, s.x + 24, s.y + 2, q, 220, D1.slice(0, 18), EARTH);
      const k = seg(q, 215, 420);
      if (k > 0 && k < 1) ring(ctx, s.x + 24, s.y - 1, 46 * ease(k), 0.3, 1 - k, steel);
      // shields: the spear goes up for them
      const lit = seg(q, 450, 640);
      if (lit > 0 && lit < 1) star(ctx, s.x - 19, s.y - 94, Math.round(12 * Math.sin(lit * Math.PI))); // prettier-ignore
      shields(s, q, true);
      // then he
      rush(ctx, seg(q, 790, 900), s.x + dx, s.y - 8, steel, { long: 60 });
      gather(ctx, seg(q, 900, H - 25), s.x + 30, s.y - 52, 30, steel, { glint: 11 });
      streak(ctx, seg(q, H - 25, H + 220), [s.x + 22, y - 44], [x + 66, y - 42], 12, [steel[1], white]); // prettier-ignore
      const o = seg(q, H, H + 240);
      if (o > 0 && o < 1)
        for (const r of [26, 48]) ring(ctx, x + 6, y - 42, r * ease(o), 1, 1 - o, steel);
      burst(ctx, q - H, x + 8, y - 24, ['#dfe5ec', '#a3acb8', '#6d7683', '#f3cb6c'], { wide: 96 });
      s.sparks(foe.x, foe.y - 40, q);
    },
  },

  // The Berserker King throws his axe away. He has until it comes down
  king: {
    weapon: 'Axe',
    hit: 960,
    after: 520,
    freeze: 70,
    sky: 210,
    reach: [130, 140],
    back(s, q) {
      const { H, ctx, foe } = s;
      cracks(ctx, q, H, s.x + foe.x, s.y + foe.y, { reach: 2.2, lit: '#ff7a3c', stay: 300 });
    },
    draw(s, q) {
      const { H, ctx, foe } = s;
      const [x, y] = [s.x + foe.x, s.y + foe.y];
      const near = foe.x - 34; // at arm's length
      const poses = [
        [0, 11],
        [50, 1],
        [THROWN - 15, 2],
        [320, 3],
        [400, 4],
        [500, 5],
        [600, 6],
        [680, 7],
        [745, 6],
        [CAUGHT, 8],
        [H - 60, 9],
        [H + 250, 10],
        [H + 370, 11],
      ];
      const dx = through(
        [
          [320, 0],
          [400, near],
          [H + 270, near],
          [H + 370, 0],
        ],
        q,
      );
      const hop = (a, b, h) => -h * Math.sin(seg(q, a, b) * Math.PI);
      const dy = hop(320, 400, 16) + hop(800, H, 30) + hop(H + 270, H + 370, 10);
      if ((q > 320 && q < 420) || (q > 820 && q < H + 30))
        s.cell(now(poses, q - 30), lerp(dx, 0, q < 420 ? 0.35 : 0), dy - 9, { colour: '#a33442', alpha: 0.35 }); // prettier-ignore
      s.cell(now(poses, q), dx, dy);
      // the roar
      const roar = seg(q, THROWN, 330);
      if (roar > 0 && roar < 1)
        for (const r of [22, 40, 60])
          ring(ctx, s.x + 4, s.y - 62, r * ease(roar), 1, 0.8 * (1 - roar), ['#ff7a3c', '#f3cb6c', '#a33442']); // prettier-ignore
      thrownAxe(s, q, near + 6);
      // left, right, and both
      knock(ctx, q, 405, x - 8, y - 46, 20);
      knock(ctx, q, 505, x - 2, y - 34, 24);
      knock(ctx, q, 685, x, y - 22, 34);
      dust(ctx, x, y + 2, q, 690, D1, EARTH);
      const got = seg(q, CAUGHT - 15, CAUGHT + 110);
      if (got > 0 && got < 1) star(ctx, s.x + dx + 8, s.y - 104, Math.round(15 * Math.sin(got * Math.PI))); // prettier-ignore
      cut(ctx, seg(q, H - 70, H + 120), s.x + dx - 2, y - 44, 52, 62, -2, 1.2, 10, [white, '#ffb26a', '#a33442']); // prettier-ignore
      const k = seg(q, H, H + 260);
      if (k > 0 && k < 1)
        for (const r of [38, 70]) ring(ctx, x, y - 1, r * ease(k), 0.34, 1 - k, ['#ff7a3c', '#f3cb6c', '#5f5638']); // prettier-ignore
      for (const [n, at] of [-20, 0, 22].entries())
        dust(ctx, x + at, y + 2, q, H + n * 20, D2.slice(n * 22, n * 22 + 24), EARTH);
      burst(ctx, q - H, x, y - 6, ['#fff0bd', '#ffb26a', '#ff7a3c', '#a33442'], { wide: 120, tall: 110 }); // prettier-ignore
      s.sparks(foe.x, foe.y - 28, q);
    },
  },
};
