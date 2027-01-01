// Critical hits of those who fight on foot (see index.js for what a move is made of).
import {
  D1,
  D2,
  D3,
  EARTH,
  GROUND,
  arcs,
  cl,
  dust,
  ease,
  io,
  lerp,
  puff,
  ring,
  seg,
  shade,
  spinRing,
  star,
} from './brush.js';
import { nowIn } from './stage.js';

const moves = {
  // The myrmidon: once round, through the foe, and back where it stood
  sword: {
    weapon: 'Sword',
    hit: 440,
    home: 'flash',
    tint: '#ce604a',
    hold: 250,
    poses: (H) => [
      [0, 1],
      [45, 2],
      [110, 3],
      [200, 4],
      [235, 5],
      [290, 6],
      [H - 70, 7],
      [H + 50, 8],
      [H + 130, 9],
    ],
    along: (q, H) =>
      q < 200
        ? 0
        : q < 330
          ? lerp(0, 8, seg(q, 200, 330))
          : lerp(8, 112, ease(seg(q, 330, H + 10)) ** 1.15),
    trail: [330, 550],
    back(ctx, q, H, X, F, dx) {
      spinRing(ctx, q, X + dx + 2, F - 36, false);
    },
    front(ctx, q, H, X, F, dx) {
      spinRing(ctx, q, X + dx + 2, F - 36, true);
      const u = seg(q, H - 30, H + 190);
      if (u > 0 && u < 1) {
        const y = F - 38,
          h = Math.max(1, Math.round(5 * (1 - u))),
          a = lerp(-10, 102, ease(seg(u, 0.25, 1))),
          e = lerp(40, 156, ease(cl(u * 5)));
        ctx.fillStyle = '#fff6da';
        ctx.fillRect(Math.round(X + a), y - (h >> 1), Math.round(e - a), h);
        if (h > 2) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(Math.round(X + a + 6), y - (h >> 2), Math.round(e - a - 12), h >> 1);
        }
      }
    },
  },
  // The fighter: drags the axe up, goes up with it, and comes down
  axe: {
    weapon: 'Axe',
    hit: 520,
    home: 'step',
    tint: '#ce9660',
    hold: 330,
    poses: (H) => [
      [0, 0],
      [30, 1],
      [60, 2],
      [120, 3],
      [290, 4],
      [335, 5],
      [H - 62, 6],
      [H - 8, 7],
      [H + 70, 8],
      [H + 150, 9],
    ],
    along: (q, H) => lerp(0, 12, seg(q, 290, H - 20)),
    lift: (q, H) =>
      -20 * Math.sin(Math.PI * seg(q, 290, H - 6)) -
      (q > 120 && q < 290 ? -Math.round(0.5 + 0.5 * Math.sin(q / 22)) : 0),
    trail: [335, 520],
    front(ctx, q, H, X, F) {
      const g = seg(q, 95, 335);
      if (g > 0 && g < 1) {
        const ax = X - 47,
          ay = F - 13;
        for (const [a, , d, e] of D3) {
          const u = (g * 1.9 + d) % 1;
          if (g * 1.9 + d < 0.35) continue;
          const r = 46 * (1 - u) ** 1.4;
          ctx.globalAlpha = 0.3 + 0.7 * u;
          ctx.fillStyle = e < 0.3 ? '#fff6da' : e < 0.65 ? '#f3cb6c' : '#e0832f';
          const z = u > 0.6 && e < 0.4 ? 3 : e < 0.7 ? 2 : 1;
          if (q < 300)
            ctx.fillRect(
              Math.round(ax + Math.cos(a * (2 * Math.PI) + u * 1.6) * r),
              Math.round(ay - 4 + Math.sin(a * (2 * Math.PI) + u * 1.6) * r * 0.8),
              z,
              z,
            );
        }
        ctx.globalAlpha = 1;
        for (const [a, b, d, e] of D1.slice(0, 16)) {
          const u = (g * 1.5 + d) % 1;
          if (q > 300) break;
          ctx.globalAlpha = 1 - u;
          ctx.fillStyle = e < 0.5 ? '#5f5638' : '#2b2618';
          ctx.fillRect(
            Math.round(X - 50 + a * 90),
            Math.round(F - u * (14 + b * 20)),
            e < 0.3 ? 2 : 1,
            e < 0.3 ? 2 : 1,
          );
        }
        ctx.globalAlpha = 1;
        if (g > 0.55 && q < 300)
          star(ctx, ax - 4, ay - 2, Math.round(10 * Math.sin(((g - 0.55) / 0.45) * Math.PI)));
      }
      const k = seg(q, H - 80, H + 110);
      if (k > 0 && k < 1)
        arcs(
          ctx,
          X + 20,
          F - 46,
          52,
          52,
          -2.2,
          1.05,
          { from: ease(seg(k, 0.35, 1)), to: ease(seg(k, 0, 0.42)) },
          8 * (1 - seg(k, 0.4, 1)) + 1,
          ['#ffffff', '#fff0bd', '#f3cb6c', '#e0832f'],
        );
      dust(ctx, X + 66, F + 1, q, H, D2, GROUND);
      const c = seg(q, H, H + 40),
        o = 1 - seg(q, H + 260, H + 420);
      if (c > 0 && o > 0) {
        ctx.globalAlpha = o;
        for (const [a, b, d, e] of D1.slice(0, 9)) {
          let px = X + 66,
            py = F - 1;
          const an = a * (2 * Math.PI),
            n = 6 + b * 16;
          ctx.fillStyle = e < 0.3 ? '#f3cb6c' : '#2b2618';
          for (let i = 0; i < n * c; i++) {
            px += Math.cos(an + Math.sin(i * 1.7 + d * 9) * 0.7) * 2;
            py += Math.sin(an + Math.sin(i * 1.7 + d * 9) * 0.7) * 0.8;
            ctx.fillRect(Math.round(px), Math.round(py), 2, 1);
          }
        }
        ctx.globalAlpha = 1;
      }
    },
  },
  // The thief: smoke, over the top, in the back
  thief: {
    weapon: 'Sword',
    hit: 560,
    home: 'flash',
    tint: '#5c6e96',
    hold: 290,
    after: 560, // the smoke it comes home in has cleared
    poses: (_H) => [[0, 1]],
    /** Head over heels above the foe: [from, pose, turned?]. */
    tumble: [
      [235, 3],
      [290, 4],
      [345, 3],
      [385, 4],
      [430, 5],
    ],
    body(q, H, echo) {
      const poses = [
        [0, 1],
        [65, 2],
        [150, 0], // in the smoke
        ...this.tumble,
        [H - 85, 6],
        [H - 22, 7],
        [H + 70, 8],
        [H + 150, 9],
        [H + 260, 10],
      ];
      const place = (t) => {
        if (t > H - 95) return [lerp(128, 110, ease(seg(t, H - 50, H))), 0];
        const u = seg(t, 215, H - 95);
        return [lerp(4, 128, u), t < 215 ? 0 : -74 * Math.sin(Math.PI * u)];
      };
      if (q > 235 && q < H - 60)
        for (const [ago, alpha] of [
          [54, 0.25],
          [27, 0.45],
        ])
          if (q - ago > 235)
            echo(nowIn(poses, q - ago)[1], '#5c6e96', ...place(q - ago), alpha, q - ago > 400);
      const [, pose, turned] = nowIn(poses, q);
      return [pose, ...place(q), q > 400, turned];
    },
    front(ctx, q, H, X, F, dx, dy, foe, tone, home) {
      puff(ctx, q - 128, X + 6, F);
      puff(ctx, (q - home + 20) * 1.8, X, F);
      const g = seg(q, H - 85, H - 20);
      if (g > 0 && g < 1) star(ctx, X + 156, F - 46, Math.round(6 * Math.sin(g * Math.PI)));
      const u = seg(q, H - 20, H + 170);
      if (u > 0 && u < 1) {
        const y = F - 37,
          h = Math.max(1, Math.round(5 * (1 - u))),
          a = lerp(X + 100, X - 20, ease(cl(u * 4))),
          e = lerp(X + 104, X - 10, ease(seg(u, 0.3, 1)));
        ctx.fillStyle = '#dfe8ff';
        ctx.fillRect(Math.round(a), y - (h >> 1), Math.round(e - a), h);
        if (h > 2) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(Math.round(a + 4), y - (h >> 2), Math.round(e - a - 8), h >> 1);
        }
      }
    },
  },
  // The dancer: two ribbons and one long step
  dancer: {
    weapon: 'Sword',
    hit: 640,
    home: 'step',
    tint: '#5682ce',
    hold: 330,
    poses: (H) => [
      [0, 1],
      [80, 2],
      [140, 3],
      [190, 4],
      [240, 3],
      [285, 4],
      [330, 5],
      [H - 170, 6],
      [H - 24, 7],
      [H + 70, 8],
      [H + 160, 9],
      [H + 290, 10],
    ],
    along: (q, H) => lerp(0, 10, seg(q, H - 170, H)),
    lift: (q, H) => -22 * Math.sin(Math.PI * seg(q, H - 170, H - 20)),
    trail: [470, 680],
    rib(ctx, q, H, X, F, dx, front) {
      const k = seg(q, 130, H - 150),
        o = 1 - seg(q, H + 60, H + 240);
      if (k <= 0 || o <= 0) return;
      const sp = q / 95;
      for (const [ph, c1, c2] of [
        [0, '#7fb4ff', '#3c6fc4'],
        [Math.PI, '#fff0bd', '#d79a3a'],
      ])
        for (let i = 0; i < 120; i++) {
          const u = i / 120,
            a = -sp + ph + u * 3.4 * Math.min(1, k * 2);
          if (Math.sin(a) > 0 !== front) continue;
          const r = 36 + 6 * Math.sin(u * 7 + q / 80),
            px = X + dx + Math.cos(a) * r,
            py = F - 40 - u * 16 + Math.sin(a) * 11 + (ph ? 10 : 0);
          ctx.globalAlpha = o * (1 - u * 0.75) * Math.min(1, k * 4);
          ctx.fillStyle = u < 0.5 ? c1 : c2;
          ctx.fillRect(Math.round(px), Math.round(py), 2, u < 0.5 ? 3 : 2);
        }
      ctx.globalAlpha = 1;
    },
    back(ctx, q, H, X, F, dx) {
      this.rib(ctx, q, H, X, F, dx, false);
    },
    front(ctx, q, H, X, F, dx) {
      if (q < H - 150) this.rib(ctx, q, H, X, F, dx, true);
      const k = seg(q, H - 60, H + 130);
      if (k > 0 && k < 1)
        arcs(
          ctx,
          X + 26,
          F - 44,
          50,
          34,
          -2.5,
          0.9,
          { from: ease(seg(k, 0.35, 1)), to: ease(seg(k, 0, 0.45)) },
          6 * (1 - k) + 1,
          ['#ffffff', '#dbe9ff', '#7fb4ff', '#3c6fc4'],
        );
      if (q > H - 20)
        for (const [a, b, d, e] of D2.slice(0, 44)) {
          const v = (q - H + 20) / (420 + 420 * d);
          if (v > 1) continue;
          ctx.globalAlpha = 1 - v;
          ctx.fillStyle = e < 0.4 ? '#ffd3e0' : e < 0.75 ? '#7fb4ff' : '#fff0bd';
          ctx.fillRect(
            Math.round(X + 64 + (a - 0.5) * (30 + 90 * ease(v)) + Math.sin(v * 9 + a * 9) * 4),
            Math.round(F - 30 - b * 52 * ease(v * 1.6 > 1 ? 1 : v * 1.6) + 44 * v * v),
            3,
            2,
          );
        }
      ctx.globalAlpha = 1;
    },
  },
  // The soldier: twirl, plant, thrust
  spear: {
    weapon: 'Lance',
    hit: 540,
    home: 'step',
    tint: '#7896c4',
    hold: 310,
    poses: (H) => [
      [0, 1],
      [55, 2],
      [100, 3],
      [145, 2],
      [185, 3],
      [230, 4],
      [320, 5],
      [H - 28, 7],
      [H + 70, 8],
      [H + 150, 9],
      [H + 270, 10],
    ],
    along: (q, H) =>
      q < H - 60 ? -8 * ease(seg(q, 320, 420)) : lerp(-8, 8, ease(seg(q, H - 60, H))),
    trail: [470, 620],
    front(ctx, q, H, X, F, dx) {
      const r = seg(q, 45, 235);
      if (r > 0 && r < 1)
        for (const ph of [0, Math.PI])
          arcs(
            ctx,
            X + 4,
            F - 44,
            42,
            38,
            ph + q / 38 - 2.4,
            ph + q / 38,
            { from: 0, to: 1 },
            4,
            ['#ffffff', '#dfe8f5', '#9fb4cf', '#9fb4cf'].reverse(),
          );
      dust(ctx, X - 14, F + 1, q, 232, D1, EARTH);
      const g = seg(q, 330, H - 50);
      if (g > 0 && g < 1) {
        for (const [a, , d, e] of D3.slice(0, 26)) {
          const u = (g * 2 + d) % 1;
          ctx.globalAlpha = u;
          ctx.fillStyle = e < 0.5 ? '#dfe8ff' : '#fff6da';
          const z = e < 0.5 ? 2 : 1;
          ctx.fillRect(
            Math.round(X + dx + 25 + Math.cos(a * (2 * Math.PI)) * 36 * (1 - u)),
            Math.round(F - 42 + Math.sin(a * (2 * Math.PI)) * 36 * (1 - u)),
            z,
            z,
          );
        }
        ctx.globalAlpha = 1;
        star(ctx, X + dx + 25, F - 41, Math.round(9 * Math.sin(g * Math.PI)));
      }
      const u = seg(q, H - 40, H + 190);
      if (u > 0 && u < 1) {
        const y = F - 45;
        for (const [oy, h0, m] of [
          [0, 7, 1],
          [-13, 2, 0.8],
          [12, 2, 0.7],
        ]) {
          const h = Math.max(1, Math.round(h0 * (1 - u))),
            a = lerp(X + 40, X + 150 * m, ease(seg(u, 0.25, 1))),
            e = lerp(X + 50, X + 180 * m, ease(cl(u * 5)));
          ctx.fillStyle = oy ? '#b9cdf0' : '#eef4ff';
          ctx.fillRect(
            Math.round(a),
            Math.round(y + oy - h / 2),
            Math.max(1, Math.round(e - a)),
            h,
          );
        }
        for (const [i, t] of [
          [46, 0],
          [84, 40],
        ]) {
          const v = seg(q, H - 30 + t, H + 150 + t);
          if (v > 0 && v < 1) {
            ctx.globalAlpha = 1 - v;
            ctx.fillStyle = '#dfe8ff';
            const r = 4 + 15 * ease(v);
            for (let n = 0; n < 34; n++) {
              const an = (n / 34) * (2 * Math.PI);
              ctx.fillRect(
                Math.round(X + i + Math.cos(an) * r * 0.35),
                Math.round(y + Math.sin(an) * r),
                2,
                2,
              );
            }
            ctx.globalAlpha = 1;
          }
        }
      }
    },
  },
  // The knight: one slow lance, and the ground breaks
  knight: {
    weapon: 'Lance',
    hit: 740,
    home: 'step',
    tint: '#96aad2',
    hold: 430,
    poses: (H) => [
      [0, 1],
      [120, 2],
      [200, 3],
      [290, 4],
      [360, 5],
      [H - 190, 6],
      [H - 70, 7],
      [H - 14, 8],
      [H + 120, 9],
      [H + 330, 10],
    ],
    along: (q, H) => lerp(0, 12, ease(seg(q, H - 100, H))),
    lift: (q, H) => (q > H - 190 && q < H - 75 ? -Math.round(0.5 + 0.5 * Math.sin(q / 16)) : 0),
    front(ctx, q, H, X, F) {
      dust(ctx, X + 20, F + 1, q, 122, D1, EARTH);
      const g = seg(q, 370, H - 80);
      if (g > 0 && g < 1) {
        const tx = X + 19,
          ty = F - 46;
        for (const [a, , d, e] of D2) {
          const u = (g * 2.6 + d) % 1;
          if (g * 2.6 + d < 0.4) continue;
          const r = 60 * (1 - u) ** 1.3;
          ctx.globalAlpha = 0.3 + 0.7 * u;
          ctx.fillStyle = e < 0.35 ? '#fff' : e < 0.7 ? '#cfe0ff' : '#f3cb6c';
          const z = e < 0.4 ? 3 : 2;
          ctx.fillRect(
            Math.round(tx + Math.cos(a * (2 * Math.PI) + u * 2) * r),
            Math.round(ty + Math.sin(a * (2 * Math.PI) + u * 2) * r),
            z,
            z,
          );
        }
        for (const [a, b, d, e] of D1) {
          const u = (g * 2 + d) % 1;
          ctx.globalAlpha = 1 - u;
          ctx.fillStyle = e < 0.5 ? '#5f5638' : '#2b2618';
          const z = e < 0.3 ? 3 : 2;
          ctx.fillRect(Math.round(X - 46 + a * 100), Math.round(F - u * (20 + b * 34)), z, z);
        }
        ctx.globalAlpha = 1;
        if (g > 0.5) {
          const z = Math.round(14 * Math.sin(((g - 0.5) / 0.5) * Math.PI));
          if (z > 4) star(ctx, tx, ty, z);
        }
      }
      const k = seg(q, H - 70, H + 110);
      if (k > 0.14 && k < 1)
        arcs(
          ctx,
          X + 14,
          F - 40,
          58,
          46,
          -1.3,
          1.0,
          { from: ease(seg(k, 0.4, 1)), to: ease(seg(k, 0, 0.4)) },
          11 * (1 - seg(k, 0.4, 1)) + 1,
          ['#ffffff', '#eef4ff', '#b9cdf0', '#f3cb6c'],
        );
      dust(ctx, X + 66, F + 1, q, H, D2, GROUND);
      dust(ctx, X + 66, F + 1, q, H + 60, D3, GROUND);
      if (q > H) {
        for (const [i, h0, t] of [
          [30, 20, 20],
          [44, 34, 0],
          [60, 46, 0],
          [78, 40, 10],
          [94, 26, 30],
          [110, 14, 50],
        ]) {
          const v = ease(seg(q, H + t, H + t + 80)) * (1 - seg(q, H + 200 + t, H + 340 + t)),
            h = Math.round(h0 * v);
          if (h < 1) continue;
          for (let y = 0; y < h; y++) {
            const w = Math.max(1, Math.round(9 * (1 - y / h0)));
            ctx.fillStyle = y > h - 3 ? '#f2e6c2' : w > 5 && y % 4 < 2 ? '#6e6242' : '#4a4230';
            ctx.fillRect(
              Math.round(X + i - w / 2 + (i - 66) * 0.012 * y * 4),
              Math.round(F + 1 - y),
              w,
              1,
            );
            ctx.fillStyle = '#9a8a5e';
            ctx.fillRect(
              Math.round(X + i - w / 2 + (i - 66) * 0.012 * y * 4),
              Math.round(F + 1 - y),
              1,
              1,
            );
          }
        }
        const r = seg(q, H, H + 260);
        if (r < 1) {
          ctx.globalAlpha = 1 - r;
          for (let n = 0; n < 90; n++) {
            const a = (n / 90) * (2 * Math.PI),
              R = 20 + 86 * ease(r);
            ctx.fillStyle = n % 3 ? '#f2e6c2' : '#fff';
            ctx.fillRect(
              Math.round(X + 66 + Math.cos(a) * R),
              Math.round(F - 1 + Math.sin(a) * R * 0.28),
              2,
              2,
            );
          }
          ctx.globalAlpha = 1;
        }
      }
    },
  },
  // The mercenary: a feint, a cut that scrapes up out of the ground, and over backwards out of it
  merc: {
    weapon: 'Sword',
    hit: 520,
    hold: 560,
    home: 'stay',
    tint: '#7896ce',
    poses: (H) => [
      [0, 0],
      [40, 1],
      [110, 2],
      [H - 95, 3],
      [H - 28, 4],
      [H + 70, 5],
      [H + 135, 7],
      [H + 205, 6],
      [H + 275, 7, true],
      [H + 345, 8],
      [H + 430, 9],
      [H + 560, 10],
      [H + 660, 11],
    ],
    along: (q, H) =>
      q < 250
        ? 6 * seg(q, 0, 100)
        : q < H + 50
          ? lerp(-4, 22, ease(seg(q, H - 110, H)))
          : lerp(22, 0, seg(q, H + 50, H + 430)),
    lift: (q, H) => -58 * Math.sin(Math.PI * seg(q, H + 40, H + 430)) ** 0.8,
    trail: [430, 930],
    front(ctx, q, H, X, F) {
      const g = seg(q, 225, H - 60);
      if (g > 0 && g < 1) {
        const tx = X + lerp(-46, 24, ease(seg(q, H - 120, H - 60)));
        for (const [a, b, d, e] of D3) {
          const u = (g * 3 + d) % 1;
          ctx.globalAlpha = 1 - u;
          ctx.fillStyle = e < 0.3 ? '#fff' : e < 0.7 ? '#f3cb6c' : '#e0832f';
          ctx.fillRect(
            Math.round(tx - u * (10 + 34 * a)),
            Math.round(F - 2 - u * (4 + 26 * b) + 18 * u * u),
            e < 0.5 ? 2 : 1,
            e < 0.5 ? 2 : 1,
          );
        }
        ctx.globalAlpha = 1;
        if (g < 0.75) star(ctx, X - 44, F - 6, Math.round(8 * Math.sin((g / 0.75) * Math.PI)));
      }
      const k = seg(q, H - 60, H + 150);
      if (k > 0.1 && k < 1)
        arcs(
          ctx,
          X + 28,
          F - 42,
          54,
          58,
          2.1,
          -1.25,
          { from: ease(seg(k, 0.35, 1)), to: ease(seg(k, 0, 0.42)) },
          9 * (1 - seg(k, 0.4, 1)) + 1,
          ['#ffffff', '#eef4ff', '#b9cdf0', '#6f8fc9'],
        );
      dust(ctx, X + 40, F + 1, q, H - 50, D1, EARTH);
      if (q > H)
        for (const [a, b, d, e] of D1) {
          const v = (q - H) / (260 + 260 * d);
          if (v > 1) continue;
          ctx.globalAlpha = 1 - v;
          ctx.fillStyle = e < 0.5 ? '#eef4ff' : '#b9cdf0';
          ctx.fillRect(
            Math.round(X + 64 + (a - 0.5) * 44),
            Math.round(F - 10 - b * 40 - 70 * ease(v)),
            1 + (e < 0.5),
            5 - Math.round(4 * v),
          );
        }
      ctx.globalAlpha = 1;
    },
  },
  // The hero: throws the sword up, goes after it, and brings it down with everything
  hero: {
    weapon: 'Sword',
    hit: 660,
    hold: 370,
    home: 'step',
    tint: '#b4c2e0',
    poses: (H) => [
      [0, 0],
      [60, 1],
      [150, 2],
      [235, 3],
      [350, 4],
      [410, 5],
      [470, 6],
      [H - 26, 7],
      [H + 110, 8],
      [H + 210, 9],
      [H + 320, 10],
    ],
    along: (q, H) => lerp(0, 20, io(seg(q, 340, H - 10))),
    lift: (q, H) => -52 * Math.sin(Math.PI * seg(q, 335, H - 8)) ** 0.85,
    trail: [520, 720],
    back(ctx, q, H, X, F, dx) {
      if (q > 335 && q < H) shade(ctx, X + dx, F, 16, 0.28);
    },
    front(ctx, q, H, X, F, dx, dy) {
      dust(ctx, X - 4, F + 1, q, 340, D1, EARTH);
      const g = seg(q, 235, 345);
      if (g > 0 && g < 1) star(ctx, X + 26, F - 96, Math.round(8 * Math.sin(g * Math.PI)));
      const c = seg(q, 405, 490);
      if (c > 0 && c < 1)
        star(ctx, X + dx + 6, F + dy - 84, Math.round(11 * Math.sin(c * Math.PI)));
      const k = seg(q, H - 70, H + 120);
      if (k > 0 && k < 1)
        arcs(
          ctx,
          X + 24,
          F - 44,
          56,
          54,
          -2.0,
          1.1,
          { from: ease(seg(k, 0.35, 1)), to: ease(seg(k, 0, 0.42)) },
          10 * (1 - seg(k, 0.4, 1)) + 1,
          ['#ffffff', '#eef4ff', '#b9cdf0', '#f3cb6c'],
        );
      dust(ctx, X + 62, F + 1, q, H, D2, GROUND);
      const r = seg(q, H, H + 240);
      if (r > 0 && r < 1)
        ring(ctx, X + 62, F - 1, 14 + 62 * ease(r), 0.28, 1 - r, ['#f2e6c2', '#ffffff']);
    },
  },
  // The bard: one chord, and the blade that was behind the lute
  bard: {
    weapon: 'Sword',
    hit: 640,
    hold: 360,
    home: 'step',
    tint: '#c99ad6',
    poses: (H) => [
      [0, 0],
      [70, 1],
      [170, 0],
      [215, 1],
      [300, 2],
      [350, 3],
      [400, 4],
      [450, 5],
      [500, 6],
      [H - 28, 7],
      [H + 90, 8],
      [H + 180, 9],
      [H + 310, 10],
    ],
    along: (q, H) => lerp(0, 20, ease(seg(q, H - 90, H))),
    trail: [540, 710],
    front(ctx, q, H, X, F) {
      // the notes go out and come down on the foe
      for (const [i, [a, b, d, e]] of D1.slice(0, 14).entries()) {
        const t0 = i % 2 ? 90 : 230,
          u = (q - t0 - d * 90) / (H - t0 - 40);
        if (u <= 0 || u >= 1) continue;
        const x = X + lerp(10, 64, u) + Math.sin(u * 7 + a * 6) * 12,
          y = F - 44 - b * 20 - 46 * Math.sin(u * Math.PI);
        ctx.globalAlpha = Math.min(1, (1 - u) * 3);
        ctx.fillStyle = e < 0.4 ? '#fff0bd' : e < 0.7 ? '#f3cb6c' : '#d7a6e6';
        ctx.fillRect(Math.round(x), Math.round(y), 3, 2);
        ctx.fillRect(Math.round(x) + 2, Math.round(y) - 6, 1, 6);
        if (e > 0.5) ctx.fillRect(Math.round(x) + 2, Math.round(y) - 6, 3, 1);
      }
      ctx.globalAlpha = 1;
      const k = seg(q, 420, 540);
      if (k > 0 && k < 1)
        arcs(
          ctx,
          X + 2,
          F - 44,
          34,
          30,
          -0.4,
          -4.4,
          { from: ease(seg(k, 0.35, 1)), to: ease(seg(k, 0, 0.5)) },
          5 * (1 - k) + 1,
          ['#ffffff', '#f2e0fa', '#c99ad6'],
        );
      const u = seg(q, H - 36, H + 180);
      if (u > 0 && u < 1) {
        const h = Math.max(1, Math.round(5 * (1 - u))),
          a = lerp(X + 30, X + 120, ease(seg(u, 0.25, 1))),
          e = lerp(X + 44, X + 140, ease(cl(u * 5)));
        ctx.fillStyle = '#f7ebff';
        ctx.fillRect(Math.round(a), Math.round(F - 46 - h / 2), Math.max(1, Math.round(e - a)), h);
      }
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1)
        ring(ctx, X + 64, F - 44, 8 + 34 * ease(r), 1, 1 - r, ['#f3cb6c', '#fff0bd', '#d7a6e6']);
    },
  },
};

// The same moves for bodies drawn in other poses (the second sheets of README.md).
export default {
  ...moves,
  thief_over: {
    ...moves.thief,
    // rolled up, and over
    tumble: [
      [235, 5],
      [280, 3],
      [322, 3, true],
      [364, 3],
      [406, 5],
    ],
  },
  dancer_turn: {
    ...moves.dancer,
    poses: (H) => [
      [0, 1],
      [80, 2],
      [150, 3],
      [210, 4],
      [275, 3],
      [330, 4],
      [400, 5],
      [H - 120, 6],
      [H - 24, 7],
      [H + 70, 8],
      [H + 160, 9],
      [H + 290, 10],
    ],
    lift: (q, H) => -5 * Math.sin(Math.PI * seg(q, 330, 400)) * (q < H ? 1 : 0),
  },
  knight_lift: {
    ...moves.knight,
    poses: (H) => [
      [0, 1],
      [120, 2],
      [200, 3],
      [290, 4],
      [360, 5],
      [H - 190, 6],
      [H - 18, 7],
      [H + 110, 8],
      [H + 220, 9],
      [H + 330, 10],
    ],
  },
};
