// Critical hits of two men who have only one each (see index.js for what a move is made of).
import { D1, D2, cl, ease, lerp, rng, seg, star } from './brush.js';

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
      [395, 5],
      [560, 7],
      [620, 8],
      [680, 9],
      [H - 12, 10],
    ],
    along: (q) => (q < 395 ? 0 : 118),
    front(ctx, q, H, X, F) {
      const y = F - 42,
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
        if (s > 0 && s < 1) star(ctx, X + 14, F - 36, Math.round(7 * Math.sin(s * Math.PI)));
      }
      if (q >= H - 16 && q < H + 60)
        star(ctx, X + 118 + 6, F - 34, Math.round(6 * (1 - seg(q, H - 16, H + 60))));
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
};
