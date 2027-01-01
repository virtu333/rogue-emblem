// Critical hits of the promoted classes (see index.js for what a move is made of). Each has
// something of the class it came from, and one thing more.
import {
  D1,
  D2,
  D3,
  EARTH,
  GROUND,
  arcs,
  burst,
  cl,
  column,
  cracks,
  dust,
  ease,
  gather,
  io,
  lerp,
  puff,
  ring,
  rush,
  seg,
  shade,
  spikes,
  spinRing,
  star,
  streak,
} from './brush.js';
import ranged from './ranged.js';

const STEEL = ['#ffffff', '#eef4ff', '#b9cdf0', '#6f8fc9'];
const GOLD = ['#ffffff', '#fff0bd', '#f3cb6c', '#e0832f'];
const TURN = 2 * Math.PI;

/** An edge's path that opens over `k` and closes behind itself. */
function cut(ctx, k, x, y, rx, ry, a0, a1, width, colours) {
  if (k <= 0 || k >= 1) return;
  const open = { from: ease(seg(k, 0.35, 1)), to: ease(seg(k, 0, 0.42)) };
  arcs(ctx, x, y, rx, ry, a0, a1, open, width * (1 - seg(k, 0.4, 1)) + 1, colours);
}

/** The pose a list of [from, pose] is at. */
const poseAt = (list, q) => list.findLast(([from]) => from <= q)[1];

/** Smoothly through [[when, value], ...]. */
function through(list, q) {
  const i = list.findLastIndex(([t]) => t <= q);
  if (i < 0) return list[0][1];
  if (i === list.length - 1) return list[i][1];
  return lerp(list[i][1], list[i + 1][1], io(seg(q, list[i][0], list[i + 1][0])));
}

/** Where a charge through the foe is at. */
const charge = (q, H, start, back) =>
  q < start ? back * ease(seg(q, 60, start)) : lerp(back, 126, seg(q, start, H + 70) ** 1.35);

/** A mark on the ground about the foe, drawn round as `k` goes from 0 to 1. */
function seal(ctx, k, o, x, y, r, tone, turn = 0) {
  if (k <= 0 || o <= 0) return;
  ctx.globalAlpha = o;
  for (let i = 0; i < 160 * Math.min(1, k * 1.15); i++) {
    const a = (i / 160) * TURN - 1.57 + turn;
    ctx.fillStyle = tone[i % 3 ? 2 : 3];
    ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.32), 2, 1);
  }
  ctx.globalAlpha = 1;
}

/** What falls out of a raised thing or off a beast at speed: slow, and going out. */
function drift(ctx, q, t0, t1, x, y, wide, colours) {
  for (const [a, b, d, e] of D1) {
    const t = lerp(t0, t1, d);
    const u = (q - t) / (260 + 260 * e);
    if (u <= 0 || u >= 1) continue;
    ctx.globalAlpha = 1 - u;
    ctx.fillStyle = colours[Math.floor(e * colours.length)];
    const z = b < 0.4 ? 2 : 1;
    ctx.fillRect(Math.round(x(t) + (a - 0.5) * wide), Math.round(y - b * 50 - 14 * u), z, z);
  }
  ctx.globalAlpha = 1;
}

export default {
  // ------------------------------------------------------------------------------ on foot --

  // The swordmaster: two cuts before anyone has moved, once round, and through
  swordmaster: {
    weapon: 'Sword',
    hit: 640,
    hold: 280,
    home: 'flash',
    tint: '#7fa6e6',
    poses: (H) => [
      [0, 0],
      [45, 1],
      [135, 2],
      [215, 3],
      [300, 4],
      [350, 5],
      [410, 6],
      [H - 66, 7],
      [H + 60, 8],
      [H + 150, 9],
    ],
    along: (q, H) =>
      q < 300
        ? 24 * ease(seg(q, 110, 160))
        : lerp(24, 116, ease(seg(q, H - 130, H + 10)) ** 1.15) - 14 * io(seg(q, 300, 470)),
    trail: [110, 760],
    back(ctx, q, _H, X, F, dx) {
      spinRing(ctx, q - 110, X + dx + 2, F - 36, false);
    },
    front(ctx, q, H, X, F, dx) {
      cut(ctx, seg(q, 120, 250), X + 40, F - 40, 34, 40, 1.1, -1.3, 6, STEEL);
      cut(ctx, seg(q, 205, 335), X + 40, F - 42, 36, 38, -1.5, 1.6, 6, STEEL);
      if (q > 135 && q < 320)
        star(ctx, X + 62, F - 38, Math.round(7 * Math.abs(Math.sin(seg(q, 135, 320) * TURN))));
      spinRing(ctx, q - 110, X + dx + 2, F - 36, true);
      // all three cuts open at once
      const u = seg(q, H - 20, H + 210);
      streak(ctx, u, [X + 20, F - 38], [X + 160, F - 38], 6, ['#dbe9ff']);
      streak(ctx, seg(q, H, H + 190), [X + 40, F - 8], [X + 92, F - 70], 4, ['#b9cdf0']);
      streak(ctx, seg(q, H + 20, H + 210), [X + 42, F - 70], [X + 90, F - 8], 4, ['#b9cdf0']);
    },
  },
  // The duelist: a salute, and then the point is simply there
  duelist: {
    weapon: 'Sword',
    hit: 720,
    hold: 380,
    home: 'step',
    tint: '#d9bd7c',
    poses: (H) => [
      [0, 0],
      [60, 1],
      [180, 2],
      [300, 3],
      [380, 4],
      [450, 5],
      [540, 6],
      [H - 30, 7],
      [H + 90, 8],
      [H + 190, 9],
      [H + 320, 10],
    ],
    along: (q, H) =>
      q < H - 60 ? -10 * ease(seg(q, 430, 540)) : lerp(-10, 16, ease(seg(q, H - 60, H))),
    trail: [650, 800],
    front(ctx, q, H, X, F, dx) {
      // light runs up the blade as it is raised
      const g = seg(q, 150, 330);
      if (g > 0 && g < 1)
        star(ctx, X + 5, F - lerp(48, 84, ease(g)), Math.round(9 * Math.sin(g * Math.PI)));
      gather(ctx, seg(q, 470, H - 40), X + dx + 42, F - 44, 30, GOLD.slice(0, 3), {
        list: D3.slice(0, 24),
        glint: 8,
      });
      const u = seg(q, H - 34, H + 200);
      streak(ctx, u, [X + 40, F - 42], [X + 172, F - 42], 5, ['#fff0bd']);
      // the thrust goes out as a flower of thin cuts about the foe
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1)
        for (let n = 0; n < 8; n++) {
          const a = (n / 8) * TURN + 0.39;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          for (let i = 8 + 34 * ease(seg(r, 0.2, 1)); i < 14 + 34 * ease(cl(r * 2.5)); i++) {
            ctx.fillStyle = i % 3 ? '#f3cb6c' : '#ffffff';
            ctx.fillRect(Math.round(X + 66 + c * i), Math.round(F - 42 + s * i), 1, 1);
          }
        }
      if (r > 0 && r < 1)
        ring(ctx, X + 66, F - 42, 6 + 26 * ease(r), 1, 1 - r, ['#fff0bd', '#f3cb6c']);
    },
  },
  // The assassin: gone, and two cuts from behind
  assassin: {
    weapon: 'Sword',
    hit: 640,
    hold: 290,
    after: 560,
    home: 'flash',
    tint: '#46557e',
    poses: () => [[0, 1]],
    body(q, H, echo) {
      const list = [
        [0, 1],
        [60, 2],
        [130, 3],
        [190, 0], // in the smoke
        [300, 5],
        [350, 4],
        [400, 6],
        [500, 7],
        [H - 24, 8],
        [H + 130, 9],
        [H + 250, 10],
      ];
      const place = (t) => {
        if (t < 300) return [0, 0];
        const fall = seg(t, 300, 400);
        const x = t < 400 ? lerp(140, 118, fall) : lerp(112, 104, ease(seg(t, H - 40, H)));
        return [x, -62 * (1 - fall * fall)];
      };
      if (q > 320 && q < 470)
        for (const [ago, alpha] of [
          [50, 0.25],
          [25, 0.45],
        ])
          if (q - ago > 300) echo(poseAt(list, q - ago), '#46557e', ...place(q - ago), alpha, true);
      return [poseAt(list, q), ...place(q), q > 250];
    },
    front(ctx, q, H, X, F) {
      const dark = ['#8d97b8', '#4c5676', '#2a3150'];
      puff(ctx, q - 165, X + 2, F, dark);
      puff(ctx, (q - H - 310) * 1.8, X, F, dark);
      const wake = seg(q, 250, 340);
      if (wake > 0 && wake < 1)
        star(ctx, X + 128, F - 76, Math.round(6 * Math.sin(wake * Math.PI)));
      streak(ctx, seg(q, 395, 540), [X + 104, F - 34], [X + 30, F - 34], 4, ['#c5cfee']);
      const k = seg(q, H - 50, H + 140);
      cut(ctx, k, X + 88, F - 42, 50, 46, -1.1, -4.1, 8, [
        '#ffffff',
        '#dfe8ff',
        '#8ea0d6',
        '#46557e',
      ]);
      streak(ctx, seg(q, H - 10, H + 180), [X + 98, F - 72], [X + 36, F - 6], 5, ['#c5cfee']);
    },
  },
  // The trickster: the one who bows is not the one who cuts
  trickster: {
    weapon: 'Sword',
    hit: 680,
    hold: 300,
    after: 560,
    home: 'flash',
    tint: '#6e8fd6',
    poses: () => [[0, 1]],
    body(q, H, echo) {
      const real = [
        [0, 1],
        [170, 2],
        [290, 3],
        [385, 0],
        [470, 5],
        [530, 6],
        [H - 24, 7],
        [H + 90, 8],
        [H + 190, 9],
        [H + 280, 10],
      ];
      // the false one is still taking its bow as it comes apart
      if (q >= 385 && q < 560) echo(3, '#8fb0f0', 0, -6 * seg(q, 385, 560), 1 - seg(q, 385, 560));
      const back = q > 385;
      const x = back ? lerp(118, 106, ease(seg(q, H - 60, H))) : 0;
      const hop = back ? -16 * Math.sin(Math.PI * seg(q, 530, H - 20)) : 0;
      return [poseAt(real, q), x, hop, back];
    },
    front(ctx, q, H, X, F) {
      const snap = seg(q, 300, 385);
      if (snap > 0 && snap < 1)
        star(ctx, X + 20, F - 66, Math.round(10 * Math.sin(snap * Math.PI)));
      // it falls apart into cards
      for (const [at, x] of [
        [385, 0],
        [H + 330, 0],
      ])
        for (const [a, b, d, e] of D3) {
          const u = (q - at) / (260 + 240 * d);
          if (u <= 0 || u >= 1) continue;
          ctx.globalAlpha = 1 - u * u;
          ctx.fillStyle = e < 0.4 ? '#f7ecd2' : e < 0.7 ? '#6e8fd6' : '#c8a24c';
          const turn = Math.abs(Math.sin(u * 9 + a * 6));
          ctx.fillRect(
            Math.round(X + x + (a - 0.5) * (24 + 70 * ease(u))),
            Math.round(F - 8 - b * 56 - 20 * ease(u) + 34 * u * u),
            Math.max(1, Math.round(4 * turn)),
            5,
          );
        }
      ctx.globalAlpha = 1;
      const wake = seg(q, 440, 540);
      if (wake > 0 && wake < 1)
        star(ctx, X + 128, F - 30, Math.round(7 * Math.sin(wake * Math.PI)));
      const k = seg(q, H - 60, H + 130);
      cut(ctx, k, X + 86, F - 42, 50, 36, -0.7, -3.9, 7, [
        '#ffffff',
        '#f7ecd2',
        '#8fb0f0',
        '#6e8fd6',
      ]);
      streak(ctx, seg(q, H - 16, H + 180), [X + 104, F - 36], [X + 10, F - 36], 5, ['#dbe6ff']);
    },
  },
  // The hunter: the thrown knife only makes it look up
  hunter: {
    weapon: 'Sword',
    hit: 640,
    hold: 340,
    home: 'step',
    tint: '#8a7a5c',
    poses: (H) => [
      [0, 0],
      [45, 1],
      [115, 2],
      [200, 3],
      [300, 4],
      [385, 5],
      [H - 90, 6],
      [H - 18, 7],
      [H + 80, 8],
      [H + 170, 9],
      [H + 290, 10],
    ],
    along: (q, H) => lerp(0, 22, io(seg(q, 300, H - 10))),
    lift: (q, H) => -30 * Math.sin(Math.PI * seg(q, 380, H - 12)),
    trail: [330, 720],
    back(ctx, q, H, X, F, dx) {
      if (q > 385 && q < H) shade(ctx, X + dx, F, 14, 0.28);
    },
    front(ctx, q, H, X, F) {
      const t = seg(q, 205, 290);
      if (t > 0 && t < 1) {
        const x = Math.round(lerp(X + 26, X + 64, t));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, F - 47, 7, 2);
        ctx.fillStyle = '#9fb4cf';
        ctx.fillRect(x - 14, F - 46, 13, 1);
      }
      const hurt = seg(q, 285, 420);
      if (hurt > 0 && hurt < 1) {
        star(ctx, X + 66, F - 46, Math.round(8 * Math.sin(hurt * Math.PI)));
        ring(ctx, X + 66, F - 46, 3 + 14 * ease(hurt), 1, 1 - hurt, ['#dfe8f5', '#ffffff']);
      }
      dust(ctx, X + 4, F + 1, q, 385, D1, EARTH);
      cut(ctx, seg(q, H - 60, H + 130), X + 26, F - 44, 48, 44, -1.9, 0.9, 8, STEEL);
      streak(ctx, seg(q, H - 20, H + 180), [X + 34, F - 62], [X + 104, F - 16], 5, ['#dfe8f5']);
      dust(ctx, X + 62, F + 1, q, H, D1, GROUND);
    },
  },
  // The warrior: one from each side
  warrior: {
    weapon: 'Axe',
    hit: 720,
    hold: 390,
    home: 'step',
    tint: '#c98f56',
    poses: (H) => [
      [0, 0],
      [60, 1],
      [135, 2],
      [235, 3],
      [350, 4],
      [425, 5],
      [500, 6],
      [H - 22, 7],
      [H + 110, 8],
      [H + 210, 9],
      [H + 330, 10],
    ],
    along: (q, H) => 8 * ease(seg(q, 205, 255)) + 8 * ease(seg(q, H - 60, H)),
    lift: (q, H) => -12 * Math.sin(Math.PI * seg(q, 500, H - 8)),
    trail: [640, 760],
    front(ctx, q, H, X, F, dx) {
      cut(ctx, seg(q, 190, 360), X + 14, F - 44, 50, 46, -2.3, 0.9, 7, STEEL);
      dust(ctx, X + 50, F + 1, q, 240, D1, EARTH);
      // it never stops: round the legs and up the other side
      cut(ctx, seg(q, 330, 510), X + 8, F - 30, 52, 44, 0.9, 3.9, 6, STEEL);
      gather(ctx, seg(q, 480, H - 30), X + dx - 6, F - 88, 34, GOLD, { list: D3.slice(0, 30) });
      cut(ctx, seg(q, H - 80, H + 110), X + 20, F - 46, 56, 56, -2.2, 1.05, 11, GOLD);
      dust(ctx, X + 66, F + 1, q, H, D2, GROUND);
      cracks(ctx, q, H, X + 64, F, { reach: 1.3 });
      const r = seg(q, H, H + 240);
      if (r > 0 && r < 1)
        ring(ctx, X + 64, F - 1, 14 + 66 * ease(r), 0.28, 1 - r, ['#f2e6c2', '#ffffff']);
    },
  },
  // The berserker: round and round, and then up
  berserker: {
    weapon: 'Axe',
    hit: 800,
    hold: 400,
    home: 'step',
    tint: '#c4553c',
    poses: (H) => [
      [0, 0],
      [60, 1],
      [150, 2],
      [205, 3],
      [255, 4],
      [300, 2],
      [340, 3],
      [378, 4],
      [414, 2],
      [448, 3],
      [482, 4],
      [520, 5],
      [610, 6],
      [H - 14, 7],
      [H + 120, 8],
      [H + 220, 9],
      [H + 340, 10],
    ],
    along: (q, H) => 6 * seg(q, 150, 500) + 12 * io(seg(q, 515, H - 10)),
    lift: (q, H) => -58 * Math.sin(Math.PI * seg(q, 512, H - 6)) ** 0.85,
    trail: [150, 830],
    whirl(ctx, q, x, y, front) {
      const k = seg(q, 140, 540);
      if (k <= 0 || k >= 1) return;
      const head = (q - 150) / 25;
      for (let i = 0; i < 150; i++) {
        const u = i / 150;
        const a = head - u * (2 + 3 * k);
        if (Math.sin(a) > 0 !== front) continue;
        ctx.globalAlpha = Math.min(1, 4 * k, 6 * (1 - k)) * (1 - u * 0.5);
        ctx.fillStyle = u < 0.3 ? '#fff0bd' : u < 0.65 ? '#f3a24a' : '#b8432c';
        const r = 46 + 6 * k;
        const w = Math.max(1, Math.round((3 + 3 * k) * (1 - u)));
        ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * 13), 3, w);
      }
      ctx.globalAlpha = 1;
    },
    back(ctx, q, H, X, F, dx) {
      this.whirl(ctx, q, X + dx, F - 34, false);
      if (q > 520 && q < H) shade(ctx, X + dx, F, 18, 0.3);
    },
    front(ctx, q, H, X, F, dx) {
      this.whirl(ctx, q, X + dx, F - 34, true);
      const spin = seg(q, 200, 520);
      if (spin > 0 && spin < 1)
        for (const [a, b, d, e] of D2.slice(0, 40)) {
          const u = (spin * 3 + d) % 1;
          ctx.globalAlpha = (1 - u) * spin;
          ctx.fillStyle = EARTH[Math.floor(e * 3)];
          const out = 20 + 44 * u;
          ctx.fillRect(
            Math.round(X + dx + Math.cos(a * TURN + q / 60) * out),
            Math.round(F - 2 - u * 26 * b + Math.sin(a * TURN + q / 60) * out * 0.2),
            2,
            2,
          );
        }
      ctx.globalAlpha = 1;
      cut(ctx, seg(q, H - 70, H + 110), X + 22, F - 52, 56, 62, -2.4, 1.1, 12, [
        '#ffffff',
        '#ffe0b0',
        '#f3a24a',
        '#b8432c',
      ]);
      dust(ctx, X + 66, F + 1, q, H, D2, GROUND);
      dust(ctx, X + 66, F + 1, q, H + 60, D3, GROUND);
      cracks(ctx, q, H, X + 66, F, { reach: 1.9, lit: '#f3a24a' });
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1)
        ring(ctx, X + 66, F - 1, 16 + 84 * ease(r), 0.28, 1 - r, ['#f3a24a', '#fff0bd']);
    },
  },
  // The general: the shield first, and then the mountain
  general: {
    weapon: 'Lance',
    hit: 820,
    hold: 430,
    home: 'step',
    tint: '#96aad2',
    poses: (H) => [
      [0, 0],
      [80, 1],
      [190, 2],
      [300, 3],
      [410, 4],
      [490, 5],
      [H - 170, 6],
      [H - 18, 7],
      [H + 130, 8],
      [H + 330, 9],
      [H + 430, 10],
    ],
    along: (q, H) =>
      through(
        [
          [90, 0],
          [185, -6],
          [225, 20],
          [390, 20],
          [500, 2],
          [H - 90, 2],
          [H, 14],
        ],
        q,
      ),
    lift: (q, H) => (q > H - 240 && q < H - 70 ? -Math.round(0.5 + 0.5 * Math.sin(q / 16)) : 0),
    trail: [190, 260],
    front(ctx, q, H, X, F, dx) {
      const b = seg(q, 215, 400);
      if (b > 0 && b < 1) {
        for (const wide of [10, 22])
          ring(ctx, X + 50, F - 34, 6 + wide * 1.6 * ease(b), 1.5, 1 - b, ['#cfe0ff', '#ffffff']);
        star(ctx, X + 50, F - 34, Math.round(16 * (1 - b)));
      }
      dust(ctx, X + 24, F + 1, q, 222, D1, EARTH);
      gather(ctx, seg(q, 500, H - 70), X + dx + 30, F - 48, 62, ['#ffffff', '#cfe0ff', '#f3cb6c'], {
        list: D2,
        glint: 14,
        rate: 2.6,
      });
      cut(ctx, seg(q, H - 70, H + 110), X + 14, F - 40, 58, 46, -1.3, 1.0, 12, [
        '#ffffff',
        '#eef4ff',
        '#b9cdf0',
        '#f3cb6c',
      ]);
      dust(ctx, X + 66, F + 1, q, H, D2, GROUND);
      dust(ctx, X + 66, F + 1, q, H + 60, D3, GROUND);
      cracks(ctx, q, H, X + 64, F, { reach: 1.6, lit: '#cfe0ff' });
      spikes(
        ctx,
        q,
        H,
        F,
        [
          [X + 26, 22, 30],
          [X + 42, 38, 10],
          [X + 58, 50, 0],
          [X + 76, 54, 10],
          [X + 94, 38, 30],
          [X + 112, 24, 55],
          [X + 128, 12, 80],
        ],
        { mid: X + 66 },
      );
      const r = seg(q, H, H + 280);
      if (r > 0 && r < 1)
        ring(ctx, X + 66, F - 1, 20 + 96 * ease(r), 0.28, 1 - r, ['#f2e6c2', '#ffffff']);
    },
  },

  // --------------------------------------------------------------------------- in the saddle --

  // The paladin: the lance goes up like a banner, and then it comes down
  paladin: {
    weapon: 'Lance',
    hit: 680,
    hold: 260,
    home: 'flash',
    tint: '#e2c77c',
    poses: (H) => [
      [0, 0],
      [70, 1],
      [160, 2],
      [290, 3],
      [380, 4],
      [450, 5],
      [500, 6],
      [550, 5],
      [H - 45, 6],
      [H - 8, 7],
      [H + 90, 8],
      [H + 180, 9],
    ],
    along: (q, H) => charge(q, H, 450, -14),
    lift: (q, H) => (q > 450 && q < H ? -3 * Math.abs(Math.sin(q / 30)) : 0),
    trail: [480, 760],
    back(ctx, q, H, X, F, dx) {
      // light stands behind the raised lance
      const k = seg(q, 170, 300) * (1 - seg(q, 380, 470));
      if (k <= 0) return;
      for (let n = 0; n < 12; n++) {
        const a = (n / 12) * TURN + q / 900;
        for (let i = 14; i < 14 + 44 * k; i += 2) {
          ctx.globalAlpha = k * 0.7 * (1 - (i - 14) / 46);
          ctx.fillStyle = n % 2 ? '#fff0bd' : '#f3cb6c';
          const [x, y] = [X + dx + 4 + Math.cos(a) * i, F - 84 + Math.sin(a) * i];
          ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
        }
      }
      ctx.globalAlpha = 1;
    },
    front(ctx, q, H, X, F, dx) {
      const g = seg(q, 180, 380);
      if (g > 0 && g < 1) star(ctx, X + dx + 4, F - 92, Math.round(13 * Math.sin(g * Math.PI)));
      rush(ctx, seg(q, 450, H + 60), X + dx + 60, F - 8, ['#ffffff', '#fff0bd', '#f3cb6c']);
      drift(ctx, q, 460, H + 80, (t) => X + charge(t, H, 450, -14), F - 6, 50, GOLD.slice(0, 3));
      for (const [i, t] of [
        [-10, 455],
        [25, 525],
        [70, 590],
        [118, 660],
      ])
        dust(ctx, X + i, F + 1, q, t, D1.slice(0, 16), EARTH);
      streak(ctx, seg(q, H - 40, H + 210), [X + 14, F - 46], [X + 196, F - 46], 7, ['#fff0bd']);
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1) {
        ctx.globalAlpha = 1 - r;
        column(ctx, q, X + 66, F, Math.round(110 * ease(cl(r * 3))), 12 * (1 - r), [
          '#8a6420',
          '#d9a441',
          '#f3d98a',
        ]);
        ctx.globalAlpha = 1;
      }
    },
  },
  // The dark knight: a hoof on the ground, twice, and low out of it
  dark_knight: {
    weapon: 'Lance',
    hit: 660,
    hold: 270,
    home: 'flash',
    tint: '#4a3d78',
    poses: (H) => [
      [0, 0],
      [60, 1],
      [130, 2],
      [190, 1],
      [240, 2],
      [300, 3],
      [400, 4],
      [450, 5],
      [495, 6],
      [540, 5],
      [H - 50, 6],
      [H - 8, 7],
      [H + 100, 8],
      [H + 190, 9],
    ],
    along: (q, H) => charge(q, H, 410, -20),
    lift: (q, H) => (q > 410 && q < H ? -2 * Math.abs(Math.sin(q / 26)) : 0),
    trail: [430, 760],
    back(ctx, q, H, X, F) {
      // the ground it has crossed burns dark behind it
      const at = charge(Math.min(q, H + 70), H, 410, -20);
      if (q < 430) return;
      for (const [a, b, d, e] of [...D2, ...D1]) {
        const x = lerp(-20, 126, a);
        if (x > at) continue;
        const u = ((q - 430) / 260 + d) % 1;
        const o = (1 - seg(q, H + 140, H + 330)) * (1 - u);
        if (o <= 0) continue;
        ctx.globalAlpha = o;
        ctx.fillStyle = e < 0.25 ? '#c9a6f0' : e < 0.6 ? '#6a3fa0' : '#2a1d4a';
        const z = Math.max(1, Math.round(4 * (1 - u)));
        ctx.fillRect(Math.round(X + x), Math.round(F - 2 - u * (12 + 20 * b) - z / 2), z, z);
      }
      ctx.globalAlpha = 1;
    },
    front(ctx, q, H, X, F, dx) {
      for (const t of [165, 275]) dust(ctx, X + 20, F + 1, q, t, D1.slice(0, 20), EARTH);
      for (const t of [165, 275]) {
        const s = seg(q, t, t + 90);
        if (s > 0 && s < 1) star(ctx, X + 22, F - 4, Math.round(7 * Math.sin(s * Math.PI)));
      }
      gather(ctx, seg(q, 290, 420), X + dx + 36, F - 42, 40, ['#f1e4ff', '#b58ae0', '#6a3fa0'], {
        list: D3.slice(0, 30),
      });
      rush(ctx, seg(q, 410, H + 60), X + dx + 60, F - 8, ['#ffffff', '#b58ae0', '#6a3fa0']);
      streak(ctx, seg(q, H - 40, H + 220), [X + 10, F - 42], [X + 200, F - 42], 8, [
        '#b58ae0',
        '#ffffff',
      ]);
      burst(ctx, q - H, X + 66, F - 16, ['#f1e4ff', '#b58ae0', '#6a3fa0'], { wide: 50, tall: 50 });
    },
  },
  // The great knight: no faster than it must, and both hooves at the end of it
  great_knight: {
    weapon: 'Lance',
    hit: 900,
    hold: 420,
    home: 'step',
    tint: '#8fa4c8',
    poses: (H) => [
      [0, 0],
      [90, 1],
      [210, 2],
      [320, 3],
      [420, 4],
      [485, 5],
      [550, 4],
      [610, 5],
      [675, 6],
      [H - 20, 7],
      [H + 130, 8],
      [H + 310, 9],
      [H + 420, 10],
    ],
    along: (q, H) =>
      q < 400
        ? -22 * ease(seg(q, 200, 380))
        : lerp(-22, 4, seg(q, 400, 675) ** 1.2) + 10 * ease(seg(q, H - 70, H)),
    lift: (q, H) =>
      q < 675
        ? -3 * Math.abs(Math.sin(seg(q, 400, 675) * TURN))
        : -8 * Math.sin(Math.PI * seg(q, 675, H - 6)),
    trail: [690, 930],
    front(ctx, q, H, X, F, dx, dy) {
      for (const [i, t] of [
        [-24, 405],
        [-14, 490],
        [-2, 570],
        [6, 650],
      ])
        dust(ctx, X + i, F + 1, q, t, D1, EARTH);
      const g = seg(q, 690, H - 30);
      if (g > 0 && g < 1)
        star(ctx, X + dx + 40, F + dy - 38, Math.round(12 * Math.sin(g * Math.PI)));
      cut(ctx, seg(q, H - 70, H + 110), X + 24, F - 44, 54, 48, -1.5, 1.0, 11, STEEL);
      dust(ctx, X + 56, F + 1, q, H, D2, GROUND);
      dust(ctx, X + 76, F + 1, q, H + 50, D3, GROUND);
      cracks(ctx, q, H, X + 60, F, { reach: 1.8, lit: '#f2e6c2' });
      // the ground goes away from under it in a wave
      spikes(
        ctx,
        q,
        H,
        F,
        [
          [X + 38, 18, 0],
          [X + 56, 30, 20],
          [X + 74, 40, 45],
          [X + 92, 44, 75],
          [X + 110, 36, 105],
          [X + 128, 24, 135],
          [X + 144, 12, 165],
        ],
        { mid: X + 40, lean: 0.0025, stay: 170 },
      );
      for (const late of [0, 90]) {
        const r = seg(q, H + late, H + 260 + late);
        if (r > 0 && r < 1)
          ring(ctx, X + 50, F - 1, 18 + 88 * ease(r), 0.28, 1 - r, ['#f2e6c2', '#ffffff']);
      }
    },
  },
  // The falcon knight: past it once, and back out of the sky
  falcon_knight: {
    weapon: 'Lance',
    sky: 280,
    hit: 900,
    hold: 420,
    home: 'stay',
    tint: '#9db4e6',
    poses: () => [[0, 1]],
    flight: (H) => ({
      x: [
        [150, 0],
        [215, -14],
        [345, 132],
        [440, 150],
        [640, -40],
        [H - 170, -44],
        [H - 6, 14],
        [H + 190, 14],
        [H + 420, 0],
      ],
      y: [
        [100, 0],
        [210, -24],
        [335, -6],
        [460, -150],
        [640, -168],
        [H - 170, -158],
        [H - 6, 0],
        [H + 190, 0],
        [H + 300, -24],
        [H + 420, 0],
      ],
    }),
    body(q, H, echo) {
      const list = [
        [0, 11],
        [35, 1],
        [120, 2],
        [205, 3],
        [350, 4],
        [440, 2],
        [500, 3],
        [620, 5],
        [H - 190, 6],
        [H - 22, 7],
        [H + 110, 8],
        [H + 210, 9],
        [H + 360, 10],
        [H + 440, 11],
      ];
      const way = this.flight(H);
      const at = (t) => [through(way.x, t), through(way.y, t)];
      const back = (t) => t > 440 && t < 620; // it comes about up there
      if ((q > 230 && q < 420) || (q > H - 170 && q < H + 50))
        for (const [ago, alpha] of [
          [60, 0.2],
          [40, 0.33],
          [20, 0.5],
        ])
          echo(poseAt(list, q - ago), '#9db4e6', ...at(q - ago), alpha, back(q - ago));
      return [poseAt(list, q), ...at(q), back(q)];
    },
    back(ctx, q, H, X, F) {
      const way = this.flight(H);
      const up = Math.min(1, -through(way.y, q) / 150);
      if (q < H + 430) shade(ctx, X + through(way.x, q), F, lerp(26, 10, up), lerp(0.4, 0.18, up));
    },
    front(ctx, q, H, X, F) {
      dust(ctx, X, F + 1, q, 130, D1, EARTH);
      // the first pass only opens its guard
      rush(ctx, seg(q, 210, 380), X + through(this.flight(H).x, q) + 50, F - 24, [
        '#ffffff',
        '#bcd2f5',
      ]);
      streak(ctx, seg(q, 265, 430), [X + 10, F - 52], [X + 150, F - 46], 4, ['#bcd2f5']);
      const wake = seg(q, H - 260, H - 150);
      if (wake > 0 && wake < 1)
        star(ctx, X - 4, F - 172, Math.round(12 * Math.sin(wake * Math.PI)));
      for (const [a, b, d, e] of D1.slice(0, 22)) {
        const u = (q - 300 - d * 420) / (620 + 300 * e);
        if (u <= 0 || u >= 1) continue;
        ctx.globalAlpha = 1 - u * u;
        ctx.fillStyle = e < 0.5 ? '#ffffff' : '#c9d6ee';
        ctx.fillRect(
          Math.round(X - 40 + a * 190 + Math.sin(u * 8 + a * 9) * 6),
          Math.round(F - 170 + b * 70 + 120 * u),
          3,
          1,
        );
      }
      ctx.globalAlpha = 1;
      streak(ctx, seg(q, H - 60, H + 170), [X - 20, F - 124], [X + 92, F - 14], 8, ['#bcd2f5']);
      dust(ctx, X + 68, F + 1, q, H, D2, GROUND);
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1)
        ring(ctx, X + 66, F - 2, 14 + 70 * ease(r), 0.28, 1 - r, ['#dbe9ff', '#ffffff']);
    },
  },
  // The wyvern lord: a roar, and nothing above you
  wyvern_lord: {
    weapon: 'Lance',
    sky: 330,
    hit: 960,
    hold: 420,
    home: 'stay',
    tint: '#4f5f8c',
    poses: () => [[0, 1]],
    body(q, H, echo) {
      const list = [
        [0, 11],
        [35, 1],
        [170, 3],
        [380, 1],
        [430, 5],
        [H - 190, 6],
        [H - 16, 7],
        [H + 100, 8],
        [H + 220, 9],
        [H + 390, 10],
        [H + 440, 11],
      ];
      const place = (t) => {
        if (t < 430) return [t > 170 && t < 380 ? Math.round(Math.sin(t / 9)) : 0, 0];
        if (t < 640) return [-14 * seg(t, 430, 640), -400 * seg(t, 430, 640) ** 1.7];
        if (t < H - 190) return [0, -400];
        if (t < H) return [lerp(-46, 14, seg(t, H - 190, H)), -330 * (1 - seg(t, H - 190, H - 12))];
        const back = seg(t, H + 200, H + 420);
        return [14 * (1 - back), -18 * Math.sin(Math.PI * back)];
      };
      if (q > H - 180 && q < H + 40)
        for (const [ago, alpha] of [
          [48, 0.25],
          [24, 0.45],
        ])
          echo(6, '#4f5f8c', ...place(q - ago), alpha * (1 - seg(q, H, H + 40)));
      return [poseAt(list, q), ...place(q), false];
    },
    back(ctx, q, H, X, F) {
      if (q < 430) return shade(ctx, X, F, 36, 0.4);
      if (q < 640) return shade(ctx, X, F, lerp(36, 9, seg(q, 430, 640)), 0.35);
      const u = seg(q, 640, H);
      if (q < H) shade(ctx, X + 66 * ease(seg(q, 640, 760)), F, lerp(9, 54, u * u), 0.2 + 0.45 * u);
    },
    front(ctx, q, H, X, F) {
      // the roar: it can be seen
      for (const late of [0, 55, 110]) {
        const k = seg(q, 180 + late, 360 + late);
        if (k <= 0 || k >= 1) continue;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = late === 55 ? '#8ea0d6' : '#eef4ff';
        for (let n = 0; n < 40; n++) {
          const a = -1.05 + (n / 40) * 1.7;
          const r = 8 + 62 * ease(k);
          ctx.fillRect(
            Math.round(X + 34 + Math.cos(a) * r),
            Math.round(F - 50 + Math.sin(a) * r),
            2,
            2,
          );
        }
        ctx.globalAlpha = 1;
      }
      dust(ctx, X + 4, F + 1, q, 190, D1, EARTH);
      dust(ctx, X, F + 1, q, 432, D2, EARTH);
      const v = seg(q, H - 170, H);
      if (v > 0 && v < 1)
        for (const [a, b, d, e] of D1) {
          const u = (v * 2 + d) % 1;
          ctx.globalAlpha = 0.8 * Math.sin(u * Math.PI);
          ctx.fillStyle = e < 0.5 ? '#ffffff' : '#9db0e0';
          ctx.fillRect(
            Math.round(X + 20 + a * 80),
            Math.round(F - 200 + u * 190 - d * 40),
            1 + (e < 0.4),
            Math.round(10 + b * 20),
          );
        }
      ctx.globalAlpha = 1;
      streak(ctx, seg(q, H - 50, H + 170), [X - 20, F - 130], [X + 88, F - 4], 9, ['#9db0e0']);
      dust(ctx, X + 68, F + 1, q, H, D2, GROUND);
      dust(ctx, X + 68, F + 1, q, H + 50, D3, GROUND);
      cracks(ctx, q, H, X + 68, F, { reach: 1.7, lit: '#9db0e0' });
      for (const late of [0, 80]) {
        const r = seg(q, H + late, H + 290 + late);
        if (r > 0 && r < 1)
          ring(ctx, X + 68, F - 1, 16 + 96 * ease(r), 0.28, 1 - r, ['#dbe9ff', '#ffffff']);
      }
    },
  },

  // ------------------------------------------------------------------------ from a distance --

  // The sniper: everything holds still, and so does the foe
  sniper: {
    weapon: 'Bow',
    hit: 800,
    hold: 350,
    home: 'stay',
    tint: '#6e96dc',
    poses: (H) => [
      [0, 0],
      [70, 1],
      [165, 2],
      [275, 3],
      [360, 4],
      [440, 5],
      [H - 170, 6],
      [H - 40, 7],
      [H + 70, 8],
      [H + 180, 9],
      [H + 300, 10],
    ],
    along: (q) => -8 * ease(seg(q, 265, 340)),
    front(ctx, q, H, X, F, dx, dy, foe, tone) {
      // the ring closes on its mark, and the line to it is already there
      const k = seg(q, 400, H - 40);
      const [fx, fy] = [X + foe.x, F - 38 + foe.y];
      if (k > 0 && k < 1) {
        const r = lerp(44, 12, ease(k));
        ctx.globalAlpha = Math.min(1, k * 4);
        for (let n = 0; n < 4; n++) {
          const a = (n / 4) * TURN + (1 - ease(k)) * 1.6;
          ctx.fillStyle = '#ffffff';
          for (let i = -0.32; i < 0.32; i += 0.05)
            ctx.fillRect(
              Math.round(fx + Math.cos(a + i) * r),
              Math.round(fy + Math.sin(a + i) * r),
              2,
              2,
            );
          ctx.fillStyle = '#9fc2ff';
          for (let i = r + 3; i < r + 9; i++)
            ctx.fillRect(Math.round(fx + Math.cos(a) * i), Math.round(fy + Math.sin(a) * i), 1, 1);
        }
        const from = X + 36;
        for (let x = from; x < lerp(from, fx - r, ease(k)); x += 5) {
          ctx.fillStyle = '#9fc2ff';
          ctx.fillRect(Math.round(x), Math.round(lerp(F - 42, fy, (x - from) / (fx - from))), 2, 1);
        }
        ctx.globalAlpha = 1;
      }
      ranged.bow.front(ctx, q, H, X, F, dx, dy, foe, tone);
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1) {
        ring(ctx, fx, fy, 8 + 42 * ease(r), 1, 1 - r, ['#dbe9ff', '#9fc2ff', '#ffffff']);
        star(ctx, fx, fy, Math.round(22 * (1 - r)));
      }
    },
  },
  // The sage: two circles, one for the sky and one for the ground
  sage: {
    weapon: 'Tome',
    also: 'Light',
    anywhere: true,
    sky: 345,
    hit: 780,
    hold: 370,
    home: 'stay',
    tint: '#9fc8f0',
    poses: (H) => [
      [0, 0],
      [60, 1],
      [140, 2],
      [240, 3],
      [325, 4],
      [410, 5],
      [500, 6],
      [H - 90, 7],
      [H + 90, 8],
      [H + 200, 9],
      [H + 320, 10],
    ],
    lift: (q, H) => -4 * seg(q, 410, 540) * (1 - seg(q, H - 110, H - 90)),
    back(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const [x, y] = [X + foe.x, F - 2 + foe.y];
      const o = 1 - seg(q, H + 220, H + 380);
      seal(ctx, seg(q, 330, H - 160), o, x, y, 46, tone, q / 700);
      seal(ctx, seg(q, 400, H - 120), o, x, y, 30, tone, -q / 500);
    },
    front(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      // the circle it draws in the air before it
      const drawn = seg(q, 140, 330);
      const gone = 1 - seg(q, H - 110, H - 40);
      if (drawn > 0 && gone > 0) {
        ctx.globalAlpha = gone;
        const r = 24 - 10 * (1 - gone);
        for (let i = 0; i < 70 * drawn; i++) {
          const a = -1.9 + (i / 70) * TURN + Math.max(0, q - 330) / 300;
          ctx.fillStyle = tone[i % 4 ? 2 : 3];
          ctx.fillRect(
            Math.round(X + 30 + Math.cos(a) * r * 0.7),
            Math.round(F - 44 + Math.sin(a) * r),
            2,
            2,
          );
        }
        ctx.globalAlpha = 1;
      }
      gather(ctx, seg(q, 410, H - 80), X + 2, F - 86, 44, [tone[2], '#ffffff', tone[3]]);
      const [x, ground] = [X + foe.x, F + foe.y];
      // three lights about the foe first, then the one they were calling
      for (const [n, t] of [170, 120, 70].entries()) {
        const s = seg(q, H - t, H - t + 190);
        if (s <= 0 || s >= 1) continue;
        const a = n * 2.1 + 0.5;
        column(ctx, q, x + Math.cos(a) * 34, ground + Math.sin(a) * 11, 340, 9 * (1 - s), tone);
      }
      const s = q - H;
      if (s > -40 && s < 340)
        column(
          ctx,
          q,
          x,
          ground,
          340,
          lerp(3, 36, seg(s, -40, 0)) * (1 - seg(s, 60, 340) ** 1.6),
          tone,
        );
      burst(ctx, s, x, ground, ['#ffffff', tone[2], tone[1]], { wide: 90 });
      const r = seg(q, H, H + 280);
      if (r > 0 && r < 1) ring(ctx, x, ground - 2, 20 + 60 * ease(r), 0.32, 1 - r, tone.slice(2));
    },
  },
  // The warlock: a hand pressed to the ground, and the ground reaches up
  warlock: {
    weapon: 'Tome',
    anywhere: true,
    hit: 820,
    hold: 380,
    home: 'stay',
    tint: '#6a5a9a',
    poses: (H) => [
      [0, 0],
      [70, 1],
      [170, 2],
      [255, 3],
      [350, 4],
      [475, 5],
      [570, 6],
      [H - 70, 7],
      [H + 90, 8],
      [H + 210, 9],
      [H + 330, 10],
    ],
    back(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const o = 1 - seg(q, H + 230, H + 400);
      if (q < 255 || o <= 0) return;
      // what runs out from under the hand, and lies in wait about the foe
      const k = ease(seg(q, 260, 520));
      const [x, y] = [X + foe.x, F - 2 + foe.y];
      for (const [a, b, d, e] of [...D2, ...D3]) {
        const at = a * 1.05;
        if (at > k * 1.1) continue;
        const wave = Math.sin(at * 9 + q / 90 + d * 6) * 3;
        ctx.globalAlpha = o * (0.55 + 0.45 * b);
        ctx.fillStyle = e < 0.2 ? tone[2] : e < 0.5 ? tone[1] : '#120c1e';
        const px = lerp(X + 12, x, Math.min(1, at));
        const py = lerp(F - 2, y, Math.min(1, at));
        ctx.fillRect(Math.round(px + (b - 0.5) * 12), Math.round(py + wave * 0.5), 5, 2);
      }
      const r = 42 * ease(seg(q, 430, 600));
      for (let j = -Math.round(r * 0.3); r > 1 && j <= r * 0.3; j++) {
        const w = Math.round(r * Math.sqrt(Math.max(0, 1 - (j / (r * 0.3)) ** 2)));
        ctx.globalAlpha = 0.7 * o;
        ctx.fillStyle = '#120c1e';
        ctx.fillRect(Math.round(x - w), Math.round(y + j), w * 2, 1);
      }
      ctx.globalAlpha = 1;
      if (r > 1) seal(ctx, 1, o, x, y, r, tone, -q / 400);
    },
    front(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const [x, y] = [X + foe.x, F + foe.y];
      gather(ctx, seg(q, 480, H - 70), X - 14, F - 74, 36, [tone[3], tone[2], tone[1]]);
      // five fingers that come up round the foe, and close
      const up = ease(seg(q, H - 190, H - 40));
      const shut = ease(seg(q, H - 50, H + 10));
      const o = 1 - seg(q, H + 150, H + 300);
      if (up > 0 && o > 0) {
        ctx.globalAlpha = o;
        for (const [n, tall] of [
          [-2, 62],
          [-1, 84],
          [0, 92],
          [1, 84],
          [2, 62],
        ]) {
          const foot = x + n * 17;
          for (let i = 0; i < tall * up; i++) {
            const k = i / tall;
            const bend = n * (10 * Math.sin(k * Math.PI) - 15 * k * k * shut);
            const w = Math.max(1, Math.round(8 * (1 - k) ** 0.7));
            const px = Math.round(foot + bend - w / 2 + Math.sin(i / 7 + q / 60));
            ctx.fillStyle = k > 0.88 ? tone[3] : '#1a1230';
            ctx.fillRect(px, Math.round(y - i), w, 1);
            ctx.fillStyle = k > 0.88 ? tone[3] : tone[1];
            ctx.fillRect(px, Math.round(y - i), Math.max(1, w >> 2), 1);
          }
        }
        ctx.globalAlpha = 1;
      }
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1) {
        star(ctx, x, y - 40, Math.round(24 * (1 - r)));
        ring(ctx, x, y - 40, 8 + 44 * ease(r), 1, 1 - r, tone.slice(1));
      }
      burst(ctx, q - H, x, y - 10, [tone[3], tone[2], tone[1]], { wide: 80 });
    },
  },
  // The bishop: arms wide, and it grows light
  bishop: {
    weapon: 'Light',
    anywhere: true,
    sky: 345,
    hit: 800,
    hold: 380,
    home: 'stay',
    tint: '#f0dca0',
    poses: (H) => [
      [0, 0],
      [70, 1],
      [160, 2],
      [260, 3],
      [370, 4],
      [440, 5],
      [540, 6],
      [H - 80, 7],
      [H + 90, 8],
      [H + 210, 9],
      [H + 330, 10],
    ],
    back(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const o = 1 - seg(q, H + 220, H + 390);
      const [x, y] = [X + foe.x, F - 2 + foe.y];
      seal(ctx, seg(q, 440, H - 90), o, x, y, 44, tone);
      // a light of its own stands behind the one who prays
      const k = seg(q, 180, 420) * (1 - seg(q, H - 110, H - 30));
      if (k > 0) {
        for (let i = 0; i < 150; i++) {
          ctx.globalAlpha = 0.45 * k * (1 - i / 150);
          const w = Math.round(26 * (1 - i / 210));
          ctx.fillStyle = i % 2 ? '#fff6da' : '#f3d98a';
          ctx.fillRect(Math.round(X - w), Math.round(F - 2 - i), w * 2, 1);
        }
        ctx.globalAlpha = 1;
      }
    },
    front(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const [x, y] = [X + foe.x, F + foe.y];
      gather(ctx, seg(q, 440, H - 70), X + 16, F - 84, 46, ['#ffffff', '#fff0bd', '#f3cb6c'], {
        glint: 12,
      });
      // thin shafts find it, one by one, before the whole sky does
      for (let n = 0; n < 6; n++) {
        const s = seg(q, H - 260 + n * 34, H + 40);
        if (s <= 0 || s >= 1) continue;
        ctx.globalAlpha = 0.85 * Math.min(1, s * 5);
        const side = (n % 2 ? 1 : -1) * (34 - n * 5);
        for (let i = 0; i < 330; i += 2) {
          ctx.fillStyle = i % 6 ? tone[2] : '#ffffff';
          ctx.fillRect(Math.round(x + side + side * (i / 330) * 1.6), Math.round(y - 4 - i), 2, 2);
        }
        ctx.globalAlpha = 1;
      }
      const s = q - H;
      if (s > -40 && s < 380)
        column(
          ctx,
          q,
          x,
          y,
          340,
          lerp(4, 48, seg(s, -40, 10)) * (1 - seg(s, 90, 380) ** 1.5),
          tone,
        );
      burst(ctx, s, x, y, ['#ffffff', '#fff0bd', tone[2]], { wide: 90 });
      for (const [a, b, d, e] of D1.slice(0, 18)) {
        const u = (s - d * 120) / (420 + 200 * e);
        if (u <= 0 || u >= 1) continue;
        ctx.globalAlpha = 1 - u * u;
        ctx.fillStyle = e < 0.6 ? '#ffffff' : '#f3d98a';
        ctx.fillRect(
          Math.round(x - 50 + a * 100 + Math.sin(u * 8 + a * 9) * 5),
          Math.round(y - 120 + b * 40 + 90 * u),
          3,
          1,
        );
      }
      ctx.globalAlpha = 1;
    },
  },
  // The battle monk: the staff comes down here, and the light comes up there
  battle_monk: {
    weapon: 'Light',
    anywhere: true,
    hit: 800,
    hold: 380,
    home: 'stay',
    tint: '#f0dca0',
    poses: (H) => [
      [0, 0],
      [50, 1],
      [120, 2],
      [195, 3],
      [265, 4],
      [330, 3],
      [390, 4],
      [455, 5],
      [540, 6],
      [H - 170, 7],
      [H + 90, 8],
      [H + 210, 9],
      [H + 330, 10],
    ],
    lift: (q, H) => -16 * Math.sin(Math.PI * seg(q, 540, H - 165)),
    back(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const o = 1 - seg(q, H + 220, H + 380);
      seal(ctx, seg(q, H - 110, H), o, X + foe.x, F - 2 + foe.y, 42, tone);
    },
    front(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      // the staff goes round
      const twirl = seg(q, 185, 455);
      if (twirl > 0 && twirl < 1)
        for (const ph of [0, Math.PI])
          arcs(ctx, X + 2, F - 36, 36, 34, ph + q / 42 - 2.2, ph + q / 42, { from: 0, to: 1 }, 3, [
            '#f3cb6c',
            '#f3d98a',
            '#fff6da',
          ]);
      gather(ctx, seg(q, 455, H - 180), X + 4, F - 92, 40, ['#ffffff', '#fff0bd', '#f3cb6c'], {
        glint: 11,
      });
      const slam = H - 165;
      const [sx, sy] = [X + 22, F - 1];
      const [x, y] = [X + foe.x, F + foe.y];
      dust(ctx, sx, sy + 2, q, slam, D1, GROUND);
      const r0 = seg(q, slam, slam + 220);
      if (r0 > 0 && r0 < 1)
        ring(ctx, sx, sy, 8 + 40 * ease(r0), 0.3, 1 - r0, ['#fff0bd', '#ffffff']);
      // it runs along the ground to the foe
      const run = seg(q, slam, H - 20);
      const o = 1 - seg(q, H + 80, H + 240);
      if (run > 0 && o > 0) {
        const n = Math.ceil(Math.hypot(x - sx, y - sy) / 2);
        for (let i = 0; i < n * run; i++) {
          const k = i / n;
          const head = run - k < 0.2;
          const [px, py] = [lerp(sx, x, k), lerp(sy, y - 2, k) + Math.sin(i * 1.3) * 2.2];
          ctx.globalAlpha = o;
          ctx.fillStyle = head ? '#ffffff' : i % 3 ? tone[2] : tone[1];
          const tall = head ? 4 + Math.round(10 * (1 - (run - k) * 5)) : 2;
          ctx.fillRect(Math.round(px), Math.round(py - tall), 2, tall + 1);
        }
        ctx.globalAlpha = 1;
      }
      const s = q - H;
      if (s > -30 && s < 340) {
        const wide = lerp(4, 34, seg(s, -30, 10)) * (1 - seg(s, 70, 340) ** 1.5);
        column(ctx, q, x, y, Math.round(150 * ease(seg(s, -30, 60))), wide, tone);
      }
      burst(ctx, s, x, y, ['#ffffff', '#fff0bd', tone[2]], { wide: 80, tall: 100 });
      const r = seg(q, H, H + 260);
      if (r > 0 && r < 1) ring(ctx, x, y - 2, 18 + 54 * ease(r), 0.32, 1 - r, tone.slice(2));
    },
  },
};
