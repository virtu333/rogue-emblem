// Critical hits by weapon, for anyone (see index.js for what a move is made of).
//
// A fighter with no drawings of its own (an enemy, a boss, a promoted lord), or with a weapon
// its drawings do not show (a Hunter's bow, a General's axe, a thrown javelin), plays one of
// these. Its poses are cut from its own map sprite as its ordinary attacks are, with the
// weapon it really uses in its hand (spriteRig/arms.js):
//   rest, duck, cock, swing, hit, follow   and `open`: the blow with nothing in the hand
import { drawArm } from '../spriteRig/arms.js';
import {
  D1,
  D2,
  D3,
  EARTH,
  GROUND,
  burst,
  cracks,
  cut,
  dust,
  ease,
  gather,
  io,
  lerp,
  ring,
  rush,
  seg,
  shade,
  star,
  streak,
  through,
} from './brush.js';
import ranged from './ranged.js';

const STEEL = ['#ffffff', '#eef4ff', '#b9cdf0', '#6f8fc9'];
const GOLD = ['#ffffff', '#fff0bd', '#f3cb6c', '#e0832f'];

/** A blade of air on its way: a crescent at (x, y), its horns behind it. */
function crescent(ctx, x, y, tall, thick, tone, alpha = 1) {
  ctx.globalAlpha = alpha;
  for (let j = -tall; j <= tall; j++) {
    const k = 1 - (j / tall) ** 2;
    const w = Math.max(1, Math.round(thick * k));
    const front = Math.round(x - (1 - k) * tall * 0.55);
    ctx.fillStyle = tone[1];
    ctx.fillRect(front - w, Math.round(y + j), w, 1);
    ctx.fillStyle = tone[3];
    ctx.fillRect(front - Math.ceil(w / 2), Math.round(y + j), Math.ceil(w / 2), 1);
  }
  ctx.globalAlpha = 1;
}

const pulse = (u) => Math.sin(Math.PI * u);
const steel = (tone) => tone ?? ['#3b5687', '#6f8fc9', '#b9cdf0', '#ffffff'];

/** The same long aim at a foe straight above or below. */
function steepBow(way) {
  const rise = way === 'up' ? -1 : 1;
  return {
    weapon: 'Bow',
    anywhere: true,
    hit: 600,
    hold: 330,
    home: 'stay',
    tint: '#6e96dc',
    poses: (H) => [
      [0, 'duck'],
      [165, 'rest'],
      [215, `${way}-swing`],
      [H - 40, `${way}-hit`],
      [H + 200, `${way}-follow`],
      [H + 320, 'rest'],
    ],
    // a step away from the foe, and the shot pushes back once more
    lift: (q, H) => -rise * (5 * ease(seg(q, 165, 260)) + 4 * pulse(seg(q, H - 40, H + 160))),
    front(ctx, q, H, X, F, _dx, _dy, foe) {
      const tip = [X + 14, F + (rise < 0 ? -76 : -12)];
      const to = [X + foe.x, F + foe.y - 34];
      dust(ctx, X, F + 1, q, 165, D1, EARTH);
      gather(ctx, seg(q, H - 330, H - 60), ...tip, 38, ['#ffffff', '#cfe3ff', '#8fb4ee'], {
        list: D3.slice(0, 26),
        glint: 11,
      });
      const past = [to[0] + (to[0] - tip[0]) * 0.1, to[1] + rise * 34];
      streak(ctx, seg(q, H - 40, H + 210), tip, past, 5, ['#dbe9ff']);
      // the air it goes through
      for (const [k, late] of [
        [0.45, 0],
        [0.68, 40],
        [0.9, 80],
      ]) {
        const u = seg(q, H - 40 + late * 0.5, H + 150 + late);
        if (u <= 0 || u >= 1) continue;
        const at = [lerp(tip[0], to[0], k), lerp(tip[1], to[1], k)];
        ring(ctx, ...at, 4 + 15 * ease(u), 0.32, 1 - u, ['#cfe3ff', '#ffffff']);
      }
      const r = seg(q, H, H + 220);
      if (r > 0 && r < 1) ring(ctx, ...to, 8 + 30 * ease(r), 1, 1 - r, ['#cfe3ff', '#ffffff']);
    },
  };
}

const moves = {
  // ------------------------------------------------------------------------------ at hand --

  // A sword: two cuts, and through
  sword: {
    weapon: 'Sword',
    hit: 560,
    hold: 250,
    home: 'flash',
    tint: '#9db4d8',
    poses: (H) => [
      [0, 'duck'],
      [70, 'cock'],
      [150, 'swing'],
      [180, 'hit'],
      [230, 'follow'],
      [300, 'duck'],
      [340, 'cock'],
      [H - 70, 'swing'],
      [H - 35, 'hit'],
      [H + 110, 'follow'],
    ],
    along: (q, H) =>
      q < 300
        ? 16 * ease(seg(q, 130, 180))
        : lerp(16, -10, io(seg(q, 300, 400))) + 126 * ease(seg(q, H - 90, H + 15)) ** 1.1,
    trail: [130, 680],
    front(ctx, q, H, X, F, dx) {
      cut(ctx, seg(q, 140, 300), X + 24, F - 42, 44, 42, -1.9, 1.1, 6, STEEL);
      gather(ctx, seg(q, 320, H - 60), X + dx - 8, F - 62, 30, STEEL.slice(0, 3), {
        list: D3.slice(0, 26),
        glint: 8,
      });
      streak(ctx, seg(q, H - 25, H + 200), [X + 14, F - 38], [X + 158, F - 38], 6, ['#dbe9ff']);
      dust(ctx, X + 8, F + 1, q, H - 80, D1, EARTH);
    },
  },
  // An axe: up, and down with all of it
  axe: {
    weapon: 'Axe',
    hit: 600,
    hold: 340,
    home: 'step',
    tint: '#ce9660',
    poses: (H) => [
      [0, 'duck'],
      [60, 'cock'],
      [250, 'duck'],
      [300, 'cock'],
      [H - 70, 'swing'],
      [H - 25, 'hit'],
      [H + 70, 'follow'],
      [H + 260, 'duck'],
    ],
    along: (q, H) => 14 * io(seg(q, 300, H - 20)),
    lift: (q, H) =>
      -44 * Math.sin(Math.PI * seg(q, 300, H - 8)) ** 0.9 -
      (q > 70 && q < 250 ? Math.round(0.5 + 0.5 * Math.sin(q / 20)) : 0),
    trail: [310, 620],
    back(ctx, q, H, X, F, dx) {
      if (q > 300 && q < H) shade(ctx, X + dx, F, 16, 0.3);
    },
    front(ctx, q, H, X, F, dx) {
      gather(ctx, seg(q, 60, 270), X + dx - 8, F - 74, 34, GOLD, { list: D3.slice(0, 30) });
      dust(ctx, X + 2, F + 1, q, 300, D1, EARTH);
      cut(ctx, seg(q, H - 75, H + 110), X + 18, F - 48, 54, 56, -2.3, 1.05, 11, GOLD);
      dust(ctx, X + 64, F + 1, q, H, D2, GROUND);
      cracks(ctx, q, H, X + 64, F, { reach: 1.3 });
      const r = seg(q, H, H + 240);
      if (r > 0 && r < 1)
        ring(ctx, X + 64, F - 1, 14 + 64 * ease(r), 0.28, 1 - r, ['#f2e6c2', '#ffffff']);
    },
  },
  // A lance: three, before it knows of the first
  lance: {
    weapon: 'Lance',
    hit: 620,
    hold: 330,
    home: 'step',
    tint: '#9db4d8',
    poses: (H) => [
      [0, 'duck'],
      [70, 'cock'],
      [170, 'hit'],
      [215, 'cock'],
      [270, 'hit'],
      [315, 'cock'],
      [H - 40, 'swing'],
      [H - 15, 'hit'],
      [H + 200, 'follow'],
    ],
    along: (q, H) =>
      through(
        [
          [140, 0],
          [175, 12],
          [215, 4],
          [275, 14],
          [330, -12],
          [H - 50, -14],
          [H, 20],
        ],
        q,
      ),
    trail: [550, 700],
    front(ctx, q, H, X, F, dx) {
      for (const [t, y] of [
        [165, -48],
        [265, -32],
      ]) {
        streak(ctx, seg(q, t, t + 130), [X + 34, F + y], [X + 104, F + y], 3, ['#cfe0ff']);
        const s = seg(q, t + 20, t + 120);
        if (s > 0 && s < 1) star(ctx, X + 66, F + y, Math.round(7 * Math.sin(s * Math.PI)));
      }
      gather(ctx, seg(q, 340, H - 40), X + dx + 42, F - 40, 32, STEEL.slice(0, 3), {
        list: D3.slice(0, 26),
      });
      streak(ctx, seg(q, H - 28, H + 200), [X + 30, F - 40], [X + 176, F - 40], 7, ['#dbe9ff']);
      dust(ctx, X - 10, F + 1, q, H - 45, D1, EARTH);
      const r = seg(q, H, H + 220);
      if (r > 0 && r < 1)
        ring(ctx, X + 70, F - 40, 6 + 26 * ease(r), 1.6, 1 - r, ['#cfe0ff', '#ffffff']);
    },
  },
  // In the saddle, with any of them: past the foe
  ride: {
    hit: 600,
    hold: 250,
    home: 'flash',
    tint: '#9db4d8',
    poses: (H) => [
      [0, 'duck'],
      [90, 'cock'],
      [H - 70, 'swing'],
      [H - 30, 'hit'],
      [H + 110, 'follow'],
    ],
    along: (q, H) =>
      q < 360 ? -18 * ease(seg(q, 90, 330)) : lerp(-18, 122, seg(q, 360, H + 60) ** 1.35),
    lift: (q, H) => (q > 360 && q < H ? -3 * Math.abs(Math.sin(q / 30)) : 0),
    trail: [370, 690],
    front(ctx, q, H, X, F, dx) {
      gather(ctx, seg(q, 110, 350), X + dx + 10, F - 66, 34, STEEL.slice(0, 3), {
        list: D3.slice(0, 26),
      });
      rush(ctx, seg(q, 360, H + 60), X + dx + 50, F - 8, ['#ffffff', '#cfe0ff']);
      for (const [x, t] of [
        [-16, 365],
        [10, 430],
        [52, 500],
      ])
        dust(ctx, X + x, F + 1, q, t, D1.slice(0, 16), EARTH);
      streak(ctx, seg(q, H - 35, H + 200), [X + 16, F - 42], [X + 180, F - 42], 7, ['#dbe9ff']);
    },
  },

  // -------------------------------------------------------------------------------- thrown --

  // A lance let go at the top of a leap
  hurl: {
    weapon: 'Lance',
    anywhere: true,
    hit: 680,
    hold: 420,
    home: 'stay',
    tint: '#9db4d8',
    poses: (H) => [
      [0, 'duck'],
      [70, 'cock'],
      [300, 'duck'],
      [345, 'cock'],
      [H - 130, 'open'],
      [H + 60, 'duck'],
      [H + 200, 'rest'],
    ],
    along: (q) => -12 * ease(seg(q, 60, 180)) + 12 * io(seg(q, 345, 520)),
    lift: (q, H) => -34 * Math.sin(Math.PI * seg(q, 340, H + 60)),
    front(ctx, q, H, X, F, dx, dy, foe, tone) {
      const look = steel(tone);
      gather(ctx, seg(q, 80, 320), X + dx + 30, F - 42, 38, [look[3], look[2], look[1]], {
        list: D3.slice(0, 34),
      });
      dust(ctx, X, F + 1, q, 345, D1, EARTH);
      const from = [X + 14, F - 72];
      const to = [X + foe.x, F + foe.y - 32];
      const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const k = seg(q, H - 130, H);
      if (k > 0 && q < H + 20) {
        const [x, y] = [lerp(from[0], to[0], k), lerp(from[1], to[1], k)];
        for (const [back, alpha] of [
          [34, 0.25],
          [18, 0.5],
        ])
          if (k > 0.15)
            drawArm(ctx, 'lance', x - c * back, y - s * back, angle, { alpha, colour: look[2] });
        drawArm(ctx, 'lance', x, y, angle);
      }
      const behind = [to[0] + c * 64, to[1] + s * 64];
      streak(ctx, seg(q, H - 110, H + 170), from, behind, 6, [look[2]]);
      // it stands in the ground behind the foe
      if (q >= H + 20)
        drawArm(ctx, 'lance', to[0] + 30, F + foe.y - 20, 1.15, {
          alpha: 1 - seg(q, H + 250, H + 420),
        });
      const r = seg(q, H, H + 240);
      if (r > 0 && r < 1) ring(ctx, to[0], to[1], 8 + 34 * ease(r), 1, 1 - r, [look[2], '#ffffff']);
      dust(ctx, to[0] + 30, F + foe.y + 1, q, H + 20, D1, GROUND);
      const again = seg(q, H + 190, H + 330);
      if (again > 0 && again < 1)
        star(ctx, X + 20, F - 52, Math.round(7 * Math.sin(again * Math.PI)));
    },
  },
  // An axe sent round, which comes back to the hand
  whirl: {
    weapon: 'Axe',
    anywhere: true,
    hit: 680,
    hold: 560,
    home: 'stay',
    tint: '#ce9660',
    poses: (H) => [
      [0, 'duck'],
      [70, 'cock'],
      [H - 330, 'swing'],
      [H - 290, 'open'],
      [H + 340, 'swing'],
      [H + 380, 'cock'],
      [H + 500, 'rest'],
    ],
    along: (q, H) =>
      -8 * ease(seg(q, 60, 180)) +
      14 * ease(seg(q, H - 340, H - 290)) * (1 - seg(q, H + 320, H + 500)),
    front(ctx, q, H, X, F, dx, _dy, foe, tone) {
      const look = tone ?? ['#a5521e', '#e0832f', '#f3cb6c', '#ffffff'];
      gather(ctx, seg(q, 80, H - 340), X + dx - 6, F - 72, 36, [look[3], look[2], look[1]], {
        list: D3.slice(0, 34),
      });
      dust(ctx, X + 12, F + 1, q, H - 300, D1, EARTH);
      const hand = [X + 26, F - 50];
      const to = [X + foe.x, F + foe.y - 36];
      const way = (t) => {
        const out = seg(t, H - 290, H);
        const back = seg(t, H + 30, H + 350);
        // out low and in an arc, home over the top
        const k = t < H + 30 ? out : 1 - back;
        const bow = (t < H + 30 ? 14 : -38) * Math.sin(Math.PI * k);
        return [lerp(hand[0], to[0], k) + (k === 1 ? 6 : 0), lerp(hand[1], to[1], k) + bow];
      };
      if (q > H - 290 && q < H + 350) {
        for (const [ago, alpha] of [
          [50, 0.22],
          [25, 0.45],
        ])
          if (q - ago > H - 290)
            drawArm(ctx, 'axe', ...way(q - ago), (q - ago) / 26, { alpha, colour: look[2] });
        const [x, y] = way(q);
        // the circle its edge draws
        for (let i = 0; i < 60; i++) {
          const a = q / 26 - (i / 60) * 4.2;
          ctx.globalAlpha = 0.9 * (1 - i / 60);
          ctx.fillStyle = i < 20 ? look[3] : look[2];
          ctx.fillRect(Math.round(x + Math.cos(a) * 17), Math.round(y + Math.sin(a) * 17), 2, 2);
        }
        ctx.globalAlpha = 1;
        drawArm(ctx, 'axe', x, y, q / 26);
      }
      burst(ctx, q - H, to[0], to[1] + 16, [look[3], look[2], look[1]], { wide: 60, tall: 46 });
      const r = seg(q, H, H + 220);
      if (r > 0 && r < 1)
        ring(ctx, to[0], to[1], 10 + 34 * ease(r), 1, 1 - r, [look[2], '#ffffff']);
      const caught = seg(q, H + 340, H + 450);
      if (caught > 0 && caught < 1)
        star(ctx, X + 22, F - 56, Math.round(10 * Math.sin(caught * Math.PI)));
    },
  },
  // A blade that cuts from where it stands: twice, and the air goes on
  gale: {
    weapon: 'Sword',
    anywhere: true,
    hit: 680,
    hold: 340,
    home: 'stay',
    tint: '#9db4d8',
    poses: (H) => [
      [0, 'duck'],
      [60, 'cock'],
      [210, 'swing'],
      [240, 'hit'],
      [300, 'follow'],
      [350, 'duck'],
      [380, 'cock'],
      [H - 190, 'swing'],
      [H - 160, 'hit'],
      [H - 90, 'follow'],
      [H + 250, 'rest'],
    ],
    along: (q, H) =>
      10 * ease(seg(q, 205, 245)) * (1 - seg(q, 340, 420)) +
      14 * ease(seg(q, H - 190, H - 155)) * (1 - seg(q, H + 200, H + 340)),
    front(ctx, q, H, X, F, _dx, _dy, foe, tone) {
      const look = steel(tone);
      gather(ctx, seg(q, 70, 210), X - 6, F - 64, 34, [look[3], look[2], look[1]], {
        list: D3.slice(0, 26),
      });
      gather(ctx, seg(q, 380, H - 190), X - 8, F - 66, 46, [look[3], look[2], look[1]], {
        list: D2,
        glint: 12,
      });
      const hue = [look[3], look[3], look[2], look[1]];
      cut(ctx, seg(q, 200, 340), X + 22, F - 42, 40, 42, -1.9, 1.1, 6, hue);
      cut(ctx, seg(q, H - 200, H - 50), X + 22, F - 44, 46, 50, -2.1, 1.2, 9, hue);
      const [tx, ty] = [X + foe.x, F + foe.y - 36];
      for (const [t0, t1, tall, thick] of [
        [245, H - 190, 20, 9],
        [H - 155, H, 32, 14],
      ]) {
        const k = seg(q, t0, t1);
        if (k <= 0 || k >= 1) continue;
        const at = (u) => [lerp(X + 44, tx, u), lerp(F - 42, ty, u)];
        for (const back of [0.16, 0.08])
          if (k > back) crescent(ctx, ...at(k - back), tall * (1 - back), thick * 0.6, look, 0.4);
        crescent(ctx, ...at(k), tall, thick, look);
      }
      const first = seg(q, H - 190, H - 60);
      if (first > 0 && first < 1) star(ctx, tx, ty, Math.round(12 * Math.sin(first * Math.PI)));
      // both cuts open on the foe
      for (const [late, side] of [
        [0, 1],
        [40, -1],
      ])
        streak(
          ctx,
          seg(q, H - 15 + late, H + 210 + late),
          [tx - 34, ty + 30 * side],
          [tx + 34, ty - 30 * side],
          5,
          [look[2]],
        );
      burst(ctx, q - H, tx, ty + 24, [look[3], look[2], look[1]], { wide: 70, tall: 60 });
      const r = seg(q, H, H + 240);
      if (r > 0 && r < 1) ring(ctx, tx, ty, 8 + 40 * ease(r), 1, 1 - r, [look[2], '#ffffff']);
    },
  },

  // ------------------------------------------------------------------------ from a distance --

  // The archer's long aim and the mage's column, in anyone's hands
  bow: {
    ...ranged.bow,
    poses: (H) => [
      [0, 'duck'],
      [165, 'rest'],
      [215, 'swing'],
      [H - 40, 'hit'],
      [H + 200, 'follow'],
      [H + 320, 'rest'],
    ],
  },
  bowUp: steepBow('up'),
  bowDown: steepBow('down'),
  spell: {
    ...ranged.mage,
    poses: (H) => [
      [0, 'duck'],
      [110, 'cock'],
      [260, 'swing'],
      [H - 60, 'hit'],
      [H + 200, 'follow'],
      [H + 320, 'rest'],
    ],
  },
};

export default moves;
