// Critical hits from a saddle (see index.js for what a move is made of).
import { D1, D2, EARTH, GROUND, cl, dust, ease, io, lerp, seg, shade, star } from './brush.js';

export default {
  // The cavalier: rears, and rides clean through
  horse: {
    weapon: 'Lance',
    hit: 520,
    home: 'flash',
    tint: '#6088ce',
    hold: 250,
    poses: (H) => [
      [0, 1],
      [70, 2],
      [200, 3],
      [310, 4],
      [355, 5],
      [400, 6],
      [440, 5],
      [H - 45, 6],
      [H - 8, 7],
      [H + 90, 8],
      [H + 190, 9],
    ],
    along: (q, H) =>
      q < 340 ? -16 * ease(seg(q, 60, 300)) : lerp(-16, 126, seg(q, 340, H + 70) ** 1.35),
    lift: (q, H) => (q > 340 && q < H ? -2 * Math.abs(Math.sin(q / 28)) : 0),
    trail: [370, 600],
    front(ctx, q, H, X, F, dx) {
      const g = seg(q, 150, 320);
      if (g > 0 && g < 1) star(ctx, X + dx + 21, F + -81, Math.round(9 * Math.sin(g * Math.PI)));
      const v = seg(q, 350, H + 60);
      if (v > 0 && v < 1)
        for (const [a, b, d, e] of D1.slice(0, 22)) {
          const u = (v * 2.4 + d) % 1,
            L = 6 + b * 18;
          ctx.globalAlpha = 0.8 * Math.sin(u * Math.PI);
          ctx.fillStyle = e < 0.4 ? '#ffffff' : '#bcd2f5';
          ctx.fillRect(Math.round(X + dx + 60 - u * 130), Math.round(F - 8 - a * 70), L, 1);
        }
      ctx.globalAlpha = 1;
      dust(ctx, X - 16, F + 1, q, 312, D1, EARTH);
      for (const [i, t] of [
        [10, 400],
        [45, 445],
        [85, 490],
        [120, 540],
      ])
        dust(ctx, X + i, F + 1, q, t, D1.slice(0, 16), EARTH);
      const u = seg(q, H - 40, H + 200);
      if (u > 0 && u < 1) {
        const y = F - 39,
          h = Math.max(1, Math.round(6 * (1 - u))),
          e = lerp(X + 40, X + 196, ease(cl(u * 4))),
          a = lerp(X + 10, X + 190, ease(seg(u, 0.25, 1)));
        ctx.fillStyle = '#dbe9ff';
        ctx.fillRect(Math.round(a), Math.round(y - h / 2), Math.round(e - a), h);
        if (h > 2) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(Math.round(a + 4), Math.round(y - h / 4), Math.round(e - a - 8), h >> 1);
        }
      }
    },
  },
  // The wyvern rider: watch the shadow
  wyvern: {
    weapon: 'Lance',
    sky: 330,
    hit: 800,
    home: 'stay',
    tint: '#566e96',
    hold: 420,
    poses: (_H) => [[0, 1]],
    body(q, H, echo) {
      const S = [
          [0, 1],
          [110, 2],
          [170, 3],
          [215, 2],
          [255, 3],
          [300, 4],
          [H - 210, 5],
          [H - 90, 6],
          [H - 16, 7],
          [H + 90, 8],
          [H + 210, 9],
          [H + 300, 3],
          [H + 390, 10],
          [H + 440, 11],
        ],
        k = S.findLast(([t]) => t <= q)[1];
      const P = (q) =>
        q < 110
          ? [0, 0]
          : q < 470
            ? [lerp(0, -14, seg(q, 110, 470)), -330 * seg(q, 110, 440) ** 1.9]
            : q < H - 210
              ? [0, -400]
              : q < H
                ? [lerp(-46, 14, seg(q, H - 210, H)), -330 * (1 - seg(q, H - 210, H - 12))]
                : q < H + 200
                  ? [14, 0]
                  : [
                      lerp(14, 0, seg(q, H + 200, H + 420)),
                      -18 * Math.sin(Math.PI * seg(q, H + 200, H + 420)),
                    ];
      if (q > H - 200 && q < H + 40)
        for (const [d, a] of [
          [48, 0.25],
          [24, 0.45],
        ]) {
          const p = P(q - d);
          echo(5, '#566e96', p[0], p[1], a * (1 - seg(q, H, H + 40)));
        }
      const p = P(q);
      return [k, p[0], p[1], 0];
    },
    back(ctx, q, H, X, F) {
      const up = seg(q, 110, 420);
      const sh = (cx, r, a) => {
        if (r < 2) return;
        ctx.globalAlpha = a;
        ctx.fillStyle = '#0c1020';
        for (let y = -Math.round(r * 0.3); y <= r * 0.3; y++) {
          const w = Math.round(r * Math.sqrt(Math.max(0, 1 - (y / (r * 0.3)) ** 2)));
          ctx.fillRect(Math.round(cx - w), Math.round(F - 2 + y), w * 2, 1);
        }
        ctx.globalAlpha = 1;
      };
      if (q > 110 && q < 430) sh(X, 40 * (1 - up * 0.75), 0.45 * (1 - up * 0.6));
      if (q >= 430 && q < H) {
        const u = seg(q, 430, H);
        sh(X + lerp(0, 64, ease(seg(q, 430, 600))), lerp(9, 50, u * u), lerp(0.2, 0.62, u));
      }
    },
    front(ctx, q, H, X, F) {
      dust(ctx, X, F + 1, q, 172, D2, EARTH);
      dust(ctx, X, F + 1, q, 258, D1, EARTH);
      const v = seg(q, H - 170, H);
      if (v > 0 && v < 1)
        for (const [a, b, d, e] of D1) {
          const u = (v * 2 + d) % 1;
          ctx.globalAlpha = 0.8 * Math.sin(u * Math.PI);
          ctx.fillStyle = e < 0.5 ? '#ffffff' : '#bcd2f5';
          ctx.fillRect(
            Math.round(X + 20 + a * 80),
            Math.round(F - 200 + u * 190 - d * 40),
            1 + (e < 0.4),
            10 + b * 20,
          );
        }
      ctx.globalAlpha = 1;
      dust(ctx, X + 68, F + 1, q, H, D2, GROUND);
      const r = seg(q, H, H + 280);
      if (r > 0 && r < 1) {
        ctx.globalAlpha = 1 - r;
        for (let n = 0; n < 100; n++) {
          const a = (n / 100) * (2 * Math.PI),
            R = 16 + 92 * ease(r);
          ctx.fillStyle = n % 3 ? '#dbe9ff' : '#fff';
          ctx.fillRect(
            Math.round(X + 68 + Math.cos(a) * R),
            Math.round(F - 1 + Math.sin(a) * R * 0.28),
            2,
            2,
          );
        }
        ctx.globalAlpha = 1;
      }
      const u = seg(q, H - 50, H + 150);
      if (u > 0 && u < 1)
        for (let i = 0; i < 110; i++) {
          const k = i / 110;
          if (k < ease(seg(u, 0.3, 1)) || k > ease(cl(u * 4))) continue;
          const w = Math.max(1, Math.round(7 * (1 - u) * Math.sin(k * Math.PI)));
          ctx.fillStyle = w > 3 ? '#fff' : '#bcd2f5';
          ctx.fillRect(
            Math.round(X + lerp(-20, 84, k) - w / 2),
            Math.round(F + lerp(-120, -4, k)),
            w,
            2,
          );
        }
    },
  },
  // The pegasus knight: up on three beats, a breath at the top, and a long slant down
  pegasus: {
    weapon: 'Lance',
    sky: 230,
    hit: 700,
    hold: 430,
    home: 'stay',
    tint: '#9db4e6',
    poses: (H) => [
      [0, 0],
      [70, 1],
      [130, 2],
      [185, 3],
      [250, 2],
      [305, 3],
      [360, 4],
      [H - 190, 5],
      [H - 110, 6],
      [H - 24, 7],
      [H + 110, 8],
      [H + 210, 9],
      [H + 300, 2],
      [H + 360, 9],
      [H + 430, 10],
    ],
    along: (q, H) =>
      q < H - 150
        ? -22 * io(seg(q, 150, 440))
        : q < H + 190
          ? lerp(-22, 16, seg(q, H - 150, H) ** 1.5)
          : lerp(16, 0, io(seg(q, H + 190, H + 420))),
    lift: (q, H) =>
      q < H - 150
        ? -96 * io(seg(q, 140, 470))
        : q < H + 190
          ? -96 * (1 - seg(q, H - 150, H - 6) ** 1.5)
          : -26 * Math.sin(Math.PI * seg(q, H + 190, H + 430)),
    trail: [540, 790],
    back(ctx, q, H, X, F, dx, dy) {
      shade(
        ctx,
        X + dx,
        F,
        lerp(26, 11, Math.min(1, -dy / 90)),
        lerp(0.4, 0.2, Math.min(1, -dy / 90)),
      );
    },
    front(ctx, q, H, X, F, dx, dy) {
      dust(ctx, X, F + 1, q, 150, D1, EARTH);
      const g = seg(q, H - 250, H - 130);
      if (g > 0 && g < 1) star(ctx, X + dx + 36, F + dy - 6, Math.round(9 * Math.sin(g * Math.PI)));
      // feathers it leaves in the air
      for (const [a, b, d, e] of D1.slice(0, 16)) {
        const u = (q - 360 - d * 320) / (620 + 300 * e);
        if (u <= 0 || u >= 1) continue;
        ctx.globalAlpha = 1 - u * u;
        ctx.fillStyle = e < 0.5 ? '#ffffff' : '#c9d6ee';
        ctx.fillRect(
          Math.round(X - 52 + a * 84 + Math.sin(u * 8 + a * 9) * 6),
          Math.round(F - 150 + b * 50 + 120 * u),
          3,
          1,
        );
      }
      ctx.globalAlpha = 1;
      const u = seg(q, H - 60, H + 150);
      if (u > 0 && u < 1)
        for (let i = 0; i < 100; i++) {
          const k = i / 100;
          if (k < ease(seg(u, 0.3, 1)) || k > ease(cl(u * 4))) continue;
          const w = Math.max(1, Math.round(6 * (1 - u) * Math.sin(k * Math.PI)));
          ctx.fillStyle = w > 3 ? '#ffffff' : '#bcd2f5';
          ctx.fillRect(
            Math.round(X + lerp(-26, 84, k)),
            Math.round(F + lerp(-100, -22, k) - w / 2),
            2,
            w,
          );
        }
      dust(ctx, X + 68, F + 1, q, H, D1, EARTH);
    },
  },
};
