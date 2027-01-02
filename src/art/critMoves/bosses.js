// Critical hits of three men who have only one each (see index.js for what a move is made of).
import { D1, D2, D3, cl, cracks, dust, ease, io, lerp, ring, rng, seg, star } from './brush.js';

const GOLD = ['#fff0bd', '#f3cb6c', '#d9a441'];
const TURN = 2 * Math.PI;

/**
 * A lance of gold standing on its point at (x, y), `long` high, its other end `lean` to one side.
 * That end is a ball, like a crown's.
 */
function goldLance(ctx, x, y, long, { lean = 0, wide = 3, seen = 1, white = false } = {}) {
  const head = Math.round(long * 0.3);
  const from = Math.round(long * (1 - seen));
  for (let i = from; i < long; i++) {
    const half =
      i < head
        ? wide * Math.min(1, (i + 1) / (head * 0.62)) * (i > head * 0.7 ? 0.6 : 1)
        : i < head + 2
          ? wide * 1.2
          : i > long - 6
            ? [2, 3, 3, 3, 2, 1][i - long + 6] - (wide < 5 ? 1 : 0)
            : wide * 0.3;
    const shaft = i >= head + 2 && i <= long - 6;
    const n = Math.max(0, Math.round(half));
    const at = Math.round(x + (lean * i) / long);
    ctx.fillStyle = white ? '#fff6da' : shaft ? '#a8701f' : '#4a2c0c';
    ctx.fillRect(at - n - 1, Math.round(y - i), n * 2 + 3, 1);
    if (white) continue;
    ctx.fillStyle = '#c98a2c';
    ctx.fillRect(at - n, Math.round(y - i), n * 2 + 1, 1);
    ctx.fillStyle = '#f3cb6c';
    ctx.fillRect(at - n, Math.round(y - i), n + 1, 1);
    ctx.fillStyle = '#fff6da';
    if (n > 1) ctx.fillRect(at - 1, Math.round(y - i), 1, 1);
  }
}

/** The Emperor's crown of lances: [which way from the foe, which falls how late]. */
const CROWN = [3, 0, 2, 5, 1, 4].map((place, late) => ({ way: (place / 6) * TURN, late }));
const FALLS = 700; // the first of them lets go; the great one lands with the blow
/** They hang clear of him when his foe is straight below. */
const above = (foe) => (foe.y > 0 && foe.x < 32 ? foe.y + 8 : 0);
const PAID = 300; // how long after the blow they turn back to gold dust

/** The crown's lances on the far side of the foe (`front` false) or on the near one. */
function crown(ctx, q, H, x, y, front, up) {
  for (const { way, late } of CROWN) {
    if (Math.sin(way) > 0 !== front) continue;
    const born = 250 + late * 42;
    if (q < born || q > H + PAID + 90) continue;
    const fall = seg(q, FALLS + late * 32, FALLS + late * 32 + 64) ** 2;
    const turn = way - 1.1 * (1 - io(seg(q, 250, FALLS - 40)));
    const rx = lerp(36, 27, fall);
    const hang = 74 + up + 2 * Math.sin(q / 90 + way);
    const px = x + Math.cos(turn) * rx;
    const py = y + Math.sin(turn) * 9 - hang * (1 - fall);
    const gone = seg(q, H + PAID - 40, H + PAID + 90);
    ctx.globalAlpha = 1 - gone;
    goldLance(ctx, px, py, 46, {
      lean: Math.cos(turn) * lerp(3, 9, fall),
      seen: ease(seg(q, born, born + 150)),
      white: q < born + 90 || gone > 0 || (fall > 0 && fall < 1),
    });
    ctx.globalAlpha = 1;
    if (q < born + 130) star(ctx, px, py - 6, Math.round(6 * (1 - seg(q, born, born + 130))), 1);
    dust(ctx, px, py, q, FALLS + late * 32 + 64, D1.slice(late * 5, late * 5 + 5), GOLD);
  }
}

export default {
  // The Blade Lord: one flash, and he is already behind you
  blade: {
    weapon: 'Sword',
    hit: 770,
    home: 'flash',
    tint: '#be3c4a',
    hold: 270,
    poses: (H) => [
      [0, 1],
      [70, 2],
      [135, 3],
      [265, 4],
      [395, 5],
      [560, 7],
      [620, 8],
      [680, 9],
      [H - 12, 10],
    ],
    along: (q) => (q < 395 ? 0 : 118),
    front(ctx, q, H, X, F) {
      const y = F - 48,
        u = seg(q, 375, 420),
        d = seg(q, 420, H);
      if (q >= 375 && q < H + 30) {
        ctx.fillStyle = u < 1 ? '#ffffff' : '#ffd9d2';
        const h = u < 1 ? 3 : 1;
        ctx.globalAlpha = u < 1 ? 1 : 0.9 * (1 - d * 0.55);
        ctx.fillRect(
          Math.round(X + lerp(-30, -10, d)),
          y - (h >> 1),
          Math.round(lerp(300 * ease(u), lerp(190, 86, ease(d)), u < 1 ? 0 : 1)),
          h,
        );
        ctx.globalAlpha = 1;
      }
      if (q > 150 && q < 380) {
        const g = seg(q, 150, 380);
        for (const [a, b, dd, e] of D1.slice(0, 14)) {
          const v = (g * 1.2 + dd) % 1;
          ctx.globalAlpha = 0.8 * Math.sin(v * Math.PI);
          ctx.fillStyle = e < 0.5 ? '#d8455a' : '#7d1f33';
          ctx.fillRect(
            Math.round(X - 50 + a * 190 - v * 26),
            Math.round(F - 90 + b * 70 + v * 22 + Math.sin(v * 9 + a * 6) * 3),
            2,
            1,
          );
        }
        ctx.globalAlpha = 1;
        const s = seg(q, 300, 372);
        if (s > 0 && s < 1) star(ctx, X + 22, F - 29, Math.round(7 * Math.sin(s * Math.PI)));
      }
      if (q >= H - 16 && q < H + 60)
        star(ctx, X + 118 + 15, F - 47, Math.round(6 * (1 - seg(q, H - 16, H + 60))));
      const k = seg(q, H, H + 230);
      if (k > 0 && k < 1) {
        const h = Math.max(1, Math.round(7 * (1 - k))),
          w = lerp(60, 150, ease(k));
        for (let i = -w / 2; i < w / 2; i++) {
          const t = 1 - Math.abs(i) / (w / 2),
            hh = Math.max(1, Math.round(h * t));
          ctx.fillStyle = hh > 3 ? '#ffffff' : hh > 1 ? '#ffd9d2' : '#d8455a';
          ctx.fillRect(Math.round(X + 64 + i), Math.round(y - i * 0.0 - hh / 2), 1, hh);
        }
      }
      if (q > H)
        for (const [a, b, dd, e] of D2) {
          const v = (q - H) / (300 + 400 * dd);
          if (v > 1) continue;
          ctx.globalAlpha = 1 - v;
          ctx.fillStyle = e < 0.3 ? '#ffd9d2' : e < 0.7 ? '#d8455a' : '#7d1f33';
          ctx.fillRect(
            Math.round(X + 64 + (a - 0.5) * (24 + 96 * ease(v))),
            Math.round(y + (b - 0.6) * 60 * ease(v) + 40 * v * v),
            e < 0.4 ? 3 : 2,
            e < 0.4 ? 2 : 1,
          );
        }
      ctx.globalAlpha = 1;
    },
  },
  // The Lieutenant: the hit lands before he moves
  lt: {
    weapon: 'Sword',
    hit: 400,
    home: 'flash',
    tint: '#d62c3a',
    hold: 620,
    poses: (H) => [
      [0, 0],
      [110, 1],
      [H + 150, 2],
    ],
    body(q, H, echo) {
      const P = [
          [2, 2],
          [3, 16],
          [4, 32],
          [5, 52],
          [6, 84],
          [7, 112],
          [8, 124],
        ],
        t0 = H + 150,
        st = 42;
      if (q < t0) return false;
      const n = Math.min(P.length - 1, Math.floor((q - t0) / st));
      for (let i = 0; i < n; i++) {
        const age = q - t0 - i * st,
          a = 0.78 * (1 - seg(age, 120, 420));
        if (a > 0) echo(P[i][0], i % 2 ? '#961a2c' : '#d62c3a', P[i][1], 0, a);
      }
      const k = n < P.length - 1 ? P[n][0] : q < t0 + 460 ? 8 : 10;
      return [k, P[n][1]];
    },
    front(ctx, q, H, X, F) {
      const y = F - 44,
        cx = X + 64;
      if (q > 120 && q < H) {
        const g = seg(q, 120, H);
        for (const [a, b, d, e] of D1.slice(0, 20)) {
          const v = (g * 1.1 + d) % 1;
          ctx.globalAlpha = 0.9 * Math.sin(v * Math.PI);
          ctx.fillStyle = e < 0.5 ? '#ff5a5a' : '#8d1b2a';
          const px = X + (a - 0.5) * 70,
            py = F - 90 * b;
          ctx.fillRect(Math.round(px), Math.round(py), 1, 2 + Math.round(e * 3));
        }
        ctx.globalAlpha = 1;
      }
      const u = seg(q, H - 34, H + 260);
      if (u > 0 && u < 1) {
        const L = lerp(20, 96, ease(cl(u * 5))),
          h = 6 * (1 - u) + 1;
        for (let i = -L; i < L; i++) {
          const t = 1 - Math.abs(i) / L,
            hh = Math.max(1, Math.round(h * t));
          ctx.fillStyle = hh > 4 ? '#ffffff' : hh > 2 ? '#ff9a8a' : '#e0263a';
          ctx.fillRect(Math.round(cx + i), Math.round(y + i * 0.42 - hh / 2), 1, hh);
        }
      }
      const o = 1 - seg(q, H + 170, H + 430);
      if (q > H && o > 0) {
        ctx.globalAlpha = o;
        const r = rng(91);
        for (let n = 0; n < 11; n++) {
          let a = (n / 11) * (2 * Math.PI) + r() * 0.4,
            px = cx,
            py = y;
          const L = (14 + r() * 34) * ease(seg(q, H, H + 70));
          for (let i = 0; i < L; i++) {
            if (r() < 0.09) a += (r() - 0.5) * 1.1;
            px += Math.cos(a);
            py += Math.sin(a);
            ctx.fillStyle = i < 8 ? '#ffffff' : i % 4 ? '#dfe9f5' : '#9fb4cf';
            ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
          }
        }
        for (const [rr, c] of [
          [14, '#dfe9f5'],
          [27, '#9fb4cf'],
        ]) {
          const k = seg(q, H + 20, H + 90);
          for (let i = 0; i < 44 * k; i++) {
            const a = (i / 44) * (2 * Math.PI);
            const q2 = rr + ((i * 7) % 5) - 2;
            ctx.fillStyle = c;
            if (i % 5)
              ctx.fillRect(
                Math.round(cx + Math.cos(a) * q2),
                Math.round(y + Math.sin(a) * q2),
                1,
                1,
              );
          }
        }
        ctx.globalAlpha = 1;
      }
      if (q > H + 170)
        for (const [a, b, d, e] of D2.slice(0, 46)) {
          const v = (q - H - 170) / (330 + 300 * d);
          if (v > 1) continue;
          ctx.globalAlpha = 1 - v;
          ctx.fillStyle = e < 0.4 ? '#ffffff' : e < 0.8 ? '#bfd0e6' : '#e0263a';
          const z = e < 0.3 ? 3 : e < 0.7 ? 2 : 1;
          ctx.fillRect(
            Math.round(cx + (a - 0.5) * (50 + 50 * v)),
            Math.round(y + (b - 0.5) * 56 + 70 * v * v),
            z,
            Math.max(1, z - 1),
          );
        }
      ctx.globalAlpha = 1;
    },
  },
  // The Emperor: he does not stir from his place. He lifts his lance, a crown of golden ones
  // gathers over his foe, he points, and they fall; what they were made of comes back to him
  emperor: {
    weapon: 'Lance',
    hit: 1000,
    home: 'stay',
    tint: '#f3cb6c',
    hold: 540,
    sky: 215,
    anywhere: true,
    poses: (H, foe) => [
      [0, 0],
      [60, 1],
      [150, 2],
      [290, 3],
      [420, 4],
      // he points at one beside him; for one above or below he brings his lance down on its foot
      ...(foe.x > 32
        ? [
            [620, 5],
            [670, 6],
            [H - 20, 7],
            [H + 170, 8],
          ]
        : [[H - 30, 9]]),
      [H + 330, 9],
      [H + 420, 10],
    ],
    back(ctx, q, H, X, F, dx, dy, foe) {
      const [x, y] = [X + foe.x, F + foe.y];
      const o = Math.min(seg(q, 240, 420), 1 - seg(q, H, H + 120));
      if (o > 0)
        for (const [r, n] of [
          [30, 0],
          [24, 1],
        ])
          ring(
            ctx,
            x,
            y - 2,
            r + 20 * (1 - ease(seg(q, 240, 480))),
            0.33,
            o * (n ? 0.5 : 0.9),
            GOLD,
          );
      cracks(ctx, q, H, x, y, { reach: 1.5, stay: 300 });
      crown(ctx, q, H, x, y, false, above(foe));
    },
    front(ctx, q, H, X, F, dx, dy, foe) {
      const [x, y] = [X + foe.x, F + foe.y];
      // the light at his lance's point as he lifts it
      const lit = seg(q, 170, 560);
      if (lit > 0 && lit < 1) star(ctx, X - 22, F - 96, Math.round(13 * Math.sin(lit * Math.PI)));
      // gold drawn up out of the ground beneath them both
      const up = seg(q, 160, FALLS);
      if (up > 0 && up < 1)
        for (const [a, b, d, e] of D3) {
          const v = (up * 1.5 + d) % 1;
          ctx.globalAlpha = 0.9 * Math.sin(v * Math.PI) * Math.min(1, 5 * (1 - up));
          ctx.fillStyle = GOLD[Math.floor(e * 3)];
          const px = lerp(X - 40, x + 44, a);
          ctx.fillRect(Math.round(px), Math.round(F - v * (60 + 60 * b)), e < 0.4 ? 2 : 1, 2);
        }
      ctx.globalAlpha = 1;
      crown(ctx, q, H, x, y, true, above(foe));
      // the great one
      const born = seg(q, 520, 700);
      const fall = seg(q, H - 62, H) ** 2;
      const gone = seg(q, H + PAID - 40, H + PAID + 90);
      if (born > 0 && gone < 1) {
        const hang = 96 + above(foe) + 10 * ease(seg(q, H - 190, H - 70)); // it rises a little first
        ctx.globalAlpha = 1 - gone;
        goldLance(ctx, x, y + 1 - hang * (1 - fall), 84, {
          wide: 5,
          seen: ease(born),
          white: born < 0.6 || gone > 0 || (fall > 0 && q < H + 40),
        });
        ctx.globalAlpha = 1;
      }
      // the blow: a pillar of light, and the ground gives way in a ring
      const k = seg(q, H - 20, H + 230);
      if (k > 0 && k < 1) {
        const w = Math.max(1, Math.round(26 * (1 - k) ** 2));
        ctx.globalAlpha = 0.85 * (1 - k);
        ctx.fillStyle = '#f3cb6c';
        ctx.fillRect(Math.round(x - w / 2) - 3, Math.round(y - 205), w + 6, 205);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(x - w / 2), Math.round(y - 205), w, 205);
        for (const r of [34, 62]) ring(ctx, x, y - 1, r * ease(k), 0.33, 1 - k, GOLD);
      }
      dust(ctx, x, y + 2, q, H, D2, GOLD);
      // and it is all paid back to him
      const t0 = H + PAID - 30;
      if (q > t0)
        for (const [a, b, d, e] of D2) {
          const v = seg(q, t0 + 130 * d, t0 + 130 * d + 250 + 90 * b);
          if (v <= 0 || v >= 1) continue;
          const far = io(v);
          const sx = x + (a - 0.5) * 60;
          const sy = y - b * 62;
          ctx.globalAlpha = 1 - 0.5 * v;
          ctx.fillStyle = GOLD[Math.floor(e * 3)];
          ctx.fillRect(
            Math.round(lerp(sx, X - 18, far)),
            Math.round(lerp(sy, F - 52, far) - Math.sin(v * Math.PI) * (16 + 34 * e)),
            e < 0.4 ? 3 : 2,
            e < 0.4 ? 3 : 2,
          );
        }
      ctx.globalAlpha = 1;
    },
  },
};
