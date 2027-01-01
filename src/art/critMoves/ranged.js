// Critical hits from a distance (see index.js for what a move is made of).
import { D1, D2, D3, EARTH, cl, dust, ease, lerp, seg, star } from './brush.js';

export default {
  // The archer: a step back, a long aim, one shot
  bow: {
    weapon: 'Bow',
    hit: 600,
    home: 'stay',
    tint: '#6e96dc',
    hold: 330,
    poses: (H) => [
      [0, 1],
      [70, 2],
      [165, 3],
      [215, 4],
      [255, 5],
      [H - 215, 6],
      [H - 40, 7],
      [H + 50, 8],
      [H + 150, 9],
      [H + 290, 10],
    ],
    along: (q) => -10 * ease(seg(q, 70, 200)),
    lift: (q) => -9 * Math.sin(Math.PI * seg(q, 70, 175)),
    trail: [70, 190],
    front(ctx, q, H, X, F, _dx, _dy, foe) {
      dust(ctx, X - 8, F + 1, q, 165, D1, EARTH);
      const y = F - 41,
        g = seg(q, H - 230, H - 70);
      if (g > 0 && g < 1) {
        const L = Math.round(9 * Math.sin(g * Math.PI));
        star(ctx, X + 33, y, L);
        for (const [a, , d, e] of D3.slice(0, 18)) {
          const u = seg(g, d * 0.5, d * 0.5 + 0.5);
          if (u <= 0 || u >= 1) continue;
          const r = 38 * (1 - u),
            z = e < 0.5 ? 2 : 1;
          ctx.globalAlpha = 0.3 + 0.7 * u;
          ctx.fillStyle = e < 0.5 ? '#cfe3ff' : '#fff6da';
          ctx.fillRect(
            Math.round(X + 33 + Math.cos(a * (2 * Math.PI)) * r),
            Math.round(y + Math.sin(a * (2 * Math.PI)) * r),
            z,
            z,
          );
        }
        ctx.globalAlpha = 1;
      }
      const u = seg(q, H - 40, H + 210);
      if (u <= 0 || u >= 1) return;
      const way = (x) => y + (foe.y * (x - X - 30)) / Math.max(1, foe.x - 30);
      const h = Math.max(1, Math.round(4 * (1 - u)));
      const from = lerp(X + 28, X + foe.x + 77, ease(seg(u, 0.2, 1)));
      const to = lerp(X + 30, X + foe.x + 87, ease(cl(u * 4.5)));
      for (const [thick, colour] of h > 2
        ? [
            [h, '#dbe9ff'],
            [h >> 1, '#ffffff'],
          ]
        : [[h, '#dbe9ff']]) {
        ctx.fillStyle = colour;
        for (let x = Math.round(from); x < to; x++)
          ctx.fillRect(x, Math.round(way(x) - thick / 2), 1, thick);
      }
      // the air it goes through
      for (const [back, t] of [
        [66, 0],
        [36, 40],
        [6, 80],
      ]) {
        const v = seg(q, H - 40 + t * 0.5, H + 150 + t);
        const x = X + foe.x - back;
        if (v <= 0 || v >= 1 || x < X + 30) continue;
        ctx.globalAlpha = 1 - v;
        ctx.fillStyle = '#cfe3ff';
        const r = 3 + Math.round(13 * ease(v));
        for (let n = 0; n < 26; n++) {
          const a = (n / 26) * 2 * Math.PI;
          ctx.fillRect(
            Math.round(x + Math.cos(a) * r * 0.35),
            Math.round(way(x) + Math.sin(a) * r),
            1,
            1,
          );
        }
        ctx.globalAlpha = 1;
      }
    },
  },
  // The mage: a ring on the ground, and what comes down in it
  mage: {
    weapon: 'Tome',
    anywhere: true,
    sky: 345,
    hit: 640,
    home: 'stay',
    tint: '#78bef0',
    hold: 360,
    poses: (H) => [
      [0, 1],
      [80, 2],
      [150, 3],
      [235, 4],
      [285, 5],
      [360, 6],
      [H - 95, 7],
      [H + 80, 8],
      [H + 190, 9],
      [H + 300, 10],
    ],
    lift: (q, H) => -3 * seg(q, 285, 420) * (1 - seg(q, H - 120, H - 95)),
    back(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const k = seg(q, 235, H - 60),
        o = 1 - seg(q, H + 220, H + 380);
      if (k > 0 && o > 0) {
        ctx.globalAlpha = o;
        const cx = X + foe.x,
          cy = F - 2 + foe.y,
          r = 44 * ease(k),
          sp = q / 420;
        for (let i = 0; i < 180; i++) {
          const a = (i / 180) * (2 * Math.PI);
          if (i / 180 > k * 1.15) break;
          ctx.fillStyle = i % 3 ? tone[2] : tone[3];
          ctx.fillRect(
            Math.round(cx + Math.cos(a - 1.57) * r),
            Math.round(cy + Math.sin(a - 1.57) * r * 0.32),
            2,
            1,
          );
          if (i % 2)
            ctx.fillRect(
              Math.round(cx + Math.cos(a - 1.57) * r * 0.7),
              Math.round(cy + Math.sin(a - 1.57) * r * 0.7 * 0.32),
              1,
              1,
            );
        }
        for (let n = 0; n < 6; n++) {
          const a = (n / 6) * (2 * Math.PI) + sp;
          const nx = cx + Math.cos(a) * r * 0.85,
            ny = cy + Math.sin(a) * r * 0.85 * 0.32;
          ctx.fillStyle = tone[3];
          ctx.fillRect(Math.round(nx) - 1, Math.round(ny) - 1, 3, 2);
        }
        for (let n = 0; n < 3; n++)
          for (let m = 0; m < 40; m++) {
            const a = n * 2.094 - sp * 0.6,
              b = a + 2.094,
              u = m / 40;
            ctx.fillStyle = tone[1];
            ctx.fillRect(
              Math.round(cx + lerp(Math.cos(a), Math.cos(b), u) * r * 0.66),
              Math.round(cy + lerp(Math.sin(a), Math.sin(b), u) * r * 0.66 * 0.32),
              1,
              1,
            );
          }
        ctx.globalAlpha = 1;
      }
    },
    front(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const g = seg(q, 285, H - 90);
      if (g > 0 && g < 1)
        for (const [a, , d, e] of D3) {
          const u = (g * 2.2 + d) % 1;
          ctx.globalAlpha = Math.min(1, g * 3) * u;
          ctx.fillStyle = e < 0.5 ? tone[2] : '#fff';
          const r = 40 * (1 - u);
          ctx.fillRect(
            Math.round(X - 24 + Math.cos(a * (2 * Math.PI) + u * 2) * r),
            Math.round(F - 70 + Math.sin(a * (2 * Math.PI) + u * 2) * r),
            e < 0.25 ? 3 : 2,
            e < 0.25 ? 3 : 2,
          );
        }
      ctx.globalAlpha = 1;
      if (g > 0.45 && g < 1)
        star(ctx, X - 24, F - 70, Math.round(7 * Math.sin(((g - 0.45) / 0.55) * Math.PI)));
      const s = q - H,
        cx = X + foe.x,
        ground = F + foe.y;
      if (s > -50 && s < 330) {
        const a = seg(s, -50, 0),
          z = seg(s, 60, 330),
          w = Math.round(lerp(3, 34, a) * (1 - z ** 1.6));
        const top = ground - 340;
        for (const [k, c] of [
          [1, tone[1]],
          [0.72, tone[2]],
          [0.4, '#ffffff'],
        ]) {
          const ww = Math.round(w * k);
          if (ww < 1) continue;
          ctx.fillStyle = c;
          for (let y = top; y < ground - 2; y += 2) {
            const j = Math.round(Math.sin(y * 0.23 + q * 0.05 + k * 4) * 2 * (1 - k * 0.6));
            ctx.fillRect(Math.round(cx - ww / 2 + j), y, ww, 2);
          }
        }
      }
      if (s > 0)
        for (const [a, b, d, e] of D2) {
          const u = s / (260 + 300 * d);
          if (u > 1) continue;
          ctx.globalAlpha = 1 - u;
          ctx.fillStyle = e < 0.35 ? '#fff' : e < 0.7 ? tone[2] : tone[1];
          const z = e < 0.3 ? 3 : e < 0.6 ? 2 : 1;
          ctx.fillRect(
            Math.round(cx + (a - 0.5) * (30 + 70 * ease(u))),
            Math.round(ground - 4 - b * 78 * ease(u) - u * 16),
            z,
            z,
          );
        }
      ctx.globalAlpha = 1;
    },
  },
};
