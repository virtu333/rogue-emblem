// roadThread.js — the run's road as one thread of the loom (pure Canvas2D): the acts left to
// right, a knot at each act's gate, the Hollow Sun at the far end. This run's thread is live
// gold and frays where it was cut; the stretch another run once walked past that is settled,
// darker gold up to its own cut; the rest is undyed. `ends` (optional) draws every past run as
// its own strand instead, so the rope thins as the road goes on.
//
// `road` = { acts: ['I', ...], at, best, ends?, held }: `at` and `best` count acts walked
// (2.4: Act III, four tenths in); `held` is a won run.
import { LOOM_RAMP as C, drawThread, hashString, mulberry32, rope } from './loomThreads.js';

const PAD_L = 6;
const PAD_R = 22;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function roadLayout(W, H, acts) {
  const x0 = PAD_L;
  const x1 = W - PAD_R;
  const mid = H * 0.42;
  const y = (x) => {
    const u = (x - x0) / (x1 - x0);
    return mid + Math.sin(u * Math.PI) * 5 + Math.sin(u * 9.2 + 0.6) * 1.6;
  };
  return { x0, x1, y, x: (at) => x0 + ((x1 - x0) * Math.min(acts, Math.max(0, at))) / acts };
}

function path(L, from, to, { shift = () => 0, slackEnd = 0, slackStart = 0 } = {}) {
  const n = Math.max(2, Math.ceil(to - from));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const x = from + ((to - from) * i) / n;
    const e = clamp01(1 - (to - x) / 24);
    const b = clamp01(1 - (x - from) / 16);
    pts.push({ x, y: L.y(x) + shift(x) + slackEnd * e * e + slackStart * b * b });
  }
  let s = 0;
  return pts.map((p, i) => {
    if (i) s += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    const q = pts[Math.min(i + 1, n)];
    const r = pts[Math.max(i - 1, 0)];
    const len = Math.hypot(q.x - r.x, q.y - r.y) || 1;
    const tx = (q.x - r.x) / len;
    const ty = (q.y - r.y) / len;
    return { ...p, s, nx: -ty, ny: tx, tx, ty };
  });
}

/** Loose fibres off a cut end: `dir` 1 past a run's end, -1 back off the thread beyond it. */
function fray(ctx, p, { colours, dir = 1, reach = 13, drop = 9, seed = 'fray', w = 1 }) {
  const r = mulberry32(hashString(seed));
  ctx.save();
  ctx.lineCap = 'round';
  colours.forEach((colour, i) => {
    const k = colours.length > 1 ? i / (colours.length - 1) - 0.5 : 0;
    const len = reach * (0.55 + r() * 0.5);
    const fall = drop * (0.15 + r() * 0.6) + k * 9;
    ctx.strokeStyle = colour;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(p.x - dir * 2, p.y + k * 2);
    ctx.quadraticCurveTo(p.x + dir * len * 0.55, p.y + k * 5, p.x + dir * len, p.y + fall);
    ctx.stroke();
  });
  ctx.restore();
}

function knot(ctx, x, y, state) {
  const [rim, body, light] =
    state === 'lit'
      ? [C.gold2, C.gold4, C.gold6]
      : state === 'old'
        ? [C.gold1, C.gold2, C.gold3]
        : [C.ink4, C.ink1, null];
  const R = 5;
  ctx.fillStyle = C.ink0;
  ctx.beginPath();
  ctx.arc(x, y, R + 1.5, 0, 7);
  ctx.fill();
  ctx.fillStyle = state === 'ahead' ? C.ink6 : rim;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, 7);
  ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, R - 1.4, 0, 7);
  ctx.fill();
  if (light) {
    ctx.fillStyle = light;
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 2, 1);
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 1, 2);
  }
}

function sun(ctx, x, y, whole) {
  const R = 9;
  const g = ctx.createRadialGradient(x, y, R * 0.6, x, y, R * 2.3);
  g.addColorStop(0, whole ? 'rgba(255,240,189,0.75)' : 'rgba(243,203,108,0.4)');
  g.addColorStop(0.4, whole ? 'rgba(220,160,68,0.35)' : 'rgba(179,112,44,0.16)');
  g.addColorStop(1, 'rgba(7,6,11,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - R * 2.4, y - R * 2.4, R * 4.8, R * 4.8);
  ctx.beginPath();
  ctx.arc(x, y, R, 0, 7);
  ctx.fillStyle = whole ? C.gold5 : C.ink0;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = whole ? C.gold6 : C.gold3;
  ctx.stroke();
}

const LIVE = { under: C.gold0, body: C.gold3, hatch: C.gold5, sheen: C.gold6, w: 3.4 };
const OLD = { under: C.ink0, body: C.gold1, hatch: C.gold3, sheen: C.gold3, w: 3 };

/** `t` 0..1 runs the thread out; 1 is the still picture. */
export function drawRoadThread(ctx, { W, H, dpr = 1, road, t = 1 }) {
  const acts = road.acts.length;
  const L = roadLayout(W, H, acts);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const run = clamp01(t / 0.78);
  const eased = 1 - (1 - run) ** 2.2;
  const snap = clamp01((t - 0.78) / 0.22);
  const target = road.held ? L.x1 - 8 : L.x(road.at) - (Number.isInteger(road.at) ? 20 : 0);
  const x = L.x0 + (target - L.x0) * eased;
  const cut = !road.held && snap > 0;
  const sorted = road.ends ? [...road.ends].sort((a, b) => a - b) : null;
  const best = sorted ? Math.max(...sorted, 0) : road.best || 0;
  const bestX = Math.min(L.x(best), L.x1 - 14);
  const beaten = road.held || best <= road.at;

  // The thread not yet spun, from the furthest cut on.
  const from = road.held ? x : Math.max(beaten ? (cut ? target + 15 : x) : bestX + 14, x);
  if (from < L.x1 - 10)
    drawThread(ctx, 'future', path(L, from, L.x1 - 9), { seedKey: 'road-ahead' });

  if (sorted) {
    // Every run a strand of the rope. The shortest lie outermost, so each peels away where it
    // was cut without crossing the ones that went on.
    const n = sorted.length;
    sorted.forEach((end, i) => {
      const side = i % 2 ? 1 : -1;
      const lane = side * (2.4 + Math.floor((n - 1 - i) / 2) * 2.5);
      const pts = path(L, L.x0, Math.min(L.x(end), L.x1 - 14), {
        slackEnd: side * 6,
        shift: () => lane,
      });
      ctx.save();
      ctx.lineCap = 'round';
      for (const [w, colour] of [
        [2.8, C.ink0],
        [1.5, i % 3 ? C.gold2 : C.gold3],
      ]) {
        ctx.lineWidth = w;
        ctx.strokeStyle = colour;
        ctx.beginPath();
        pts.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      }
      ctx.restore();
      fray(ctx, pts.at(-1), {
        colours: [C.gold3, C.gold2],
        reach: 6,
        drop: side * 5,
        seed: `s${i}`,
      });
    });
  } else if (!beaten) {
    // Settled gold all the way: this run's thread is spun over it, then parts from it.
    const start = cut ? target + 13 : x;
    const pts = path(L, start, bestX, { slackEnd: 5, slackStart: cut ? 4 * snap : 0 });
    rope(ctx, pts, OLD);
    fray(ctx, pts.at(-1), { colours: [C.gold3, C.gold2, C.gold2], reach: 9, seed: 'best' });
    if (cut)
      fray(ctx, pts[0], { colours: [C.gold2, C.gold2], dir: -1, reach: 5, drop: 5, seed: 'b0' });
  }

  // This run's.
  if (x > L.x0 + 2) {
    const pts = path(L, L.x0, x, { slackEnd: cut ? 5 * snap : 0 });
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = C.gold4;
    ctx.shadowColor = C.gold4;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 5;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.restore();
    rope(ctx, pts, LIVE);
    if (cut)
      fray(ctx, pts.at(-1), {
        colours: [C.gold5, C.gold4, C.blood4, C.gold4, C.gold5],
        reach: 14 * snap,
        drop: 7 * snap,
        seed: 'cut',
        w: 1.1,
      });
  }
  for (let i = 1; i < acts; i++) {
    const kx = L.x(i);
    const state =
      x >= kx - 1 && road.at > i - 0.001 && !(road.at === i && !road.held)
        ? 'lit'
        : best > i
          ? 'old'
          : 'ahead';
    knot(ctx, kx, L.y(kx), state);
  }
  sun(ctx, L.x1, L.y(L.x1), road.held && run >= 1);
}
