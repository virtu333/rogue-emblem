// The lords' own critical hits, each with the weapon they are known for. Filmed rather than
// drawn: a pose goes by its frame's number in the clip, and every move places it itself
// (stage.js has the brushes; index.js says what a move is made of).
import { cl, ease, io, lerp, rng, seg } from './brush.js';
import { nowIn, round } from './stage.js';

/** A curve through `points` (Catmull-Rom), u from 0 to 1. */
function curve(points, u) {
  const n = points.length - 1;
  const s = Math.min(n - 1e-6, u * n);
  const i = Math.floor(s);
  const t = s - i;
  const at = (j) => points[Math.max(0, Math.min(n, j))];
  return [0, 1].map((k) => {
    const [a, b, c, d] = [at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k]];
    return (
      0.5 *
      (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
    );
  });
}

/** What an echo that has lost its hold lets go of. */
const EMBERS = ['#fff0bd', '#f0a24a', '#8fd6cf'];

/**
 * One of Edric's two echoes: himself in the colour of the glass, there for a moment, then
 * blown apart from the back.
 */
function echo(s, q, poses, from, die, path, seed) {
  if (q < from || q > die + 230) return;
  const pose = nowIn(poses, q)[1];
  const born = seg(q, from, from + 70);
  const dead = seg(q, die, die + 200);
  const [dx, dy] = path(seg(q, from, die));
  const random = rng(seed);
  const loose = [];
  const [width] = s.body.cell;
  s.remade(pose, dx, dy, 0.4 + 0.5 * born, (rgba, at, x, y) => {
    const n = random();
    const edge = n * 0.5 + (1 - x / width) * 0.5 - dead * 1.1;
    if (dead && edge < 0) {
      rgba[at + 3] = 0;
      if (n < 0.2 && edge > -0.34) loose.push([x, y, -edge, n]);
      return;
    }
    if (dead && edge < 0.08) {
      [rgba[at], rgba[at + 1], rgba[at + 2]] = [243, 190, 110];
      return;
    }
    const light = (rgba[at] * 0.3 + rgba[at + 1] * 0.59 + rgba[at + 2] * 0.11) / 255;
    const own = lerp(1, 0.45, born);
    rgba[at] = lerp(rgba[at], 60 + light * 150, own);
    rgba[at + 1] = lerp(rgba[at + 1], 150 + light * 105, own) * 0.95;
    rgba[at + 2] = lerp(rgba[at + 2], 150 + light * 90, own);
  });
  const [fx, fy] = s.body.feet;
  for (const [x, y, age, n] of loose)
    s.px(
      dx + (x - fx) / s.by - age * 24 * (0.5 + n * 5),
      dy + (y - fy) / s.by - age * 40 * (0.4 + n * 4),
      EMBERS[n < 0.06 ? 0 : n < 0.12 ? 1 : 2],
      n < 0.06 ? 2 : 1,
      n < 0.06 ? 2 : 1,
      1 - age / 0.34,
    );
}

const FAR = 122; // how far Edric's dash takes him

const edric = {
  // Three of him: one leaps, one spins, and the last is the one that is there
  weapon: 'Sword',
  hit: 620,
  after: 470,
  home: 'flash',
  tint: '#8fd6cf',
  reach: [170, 200],
  LEAP: [
    [30, 's39'],
    [75, 's42'],
    [120, 's45'],
    [175, 's48'],
    [225, 's54'],
    [262, 'S56'],
  ],
  SPIN: [
    [95, 'm16'],
    [135, 'm20'],
    [175, 'm24'],
    [210, 'm26x'],
    [245, 'm28x'],
    [280, 'm36'],
  ],
  OWN: [
    [0, 'd9'],
    [40, 'd12'],
    [80, 'd15'],
    [130, 'd18'],
    [375, 'm24'],
    [412, 'm26x'],
    [447, 'm28x'],
    [482, 'd45'],
    [516, 'd46'],
    [550, 'd48'],
    [590, 'd49'],
    [620, 'd51'],
    [665, 'd52'],
    [710, 'd54'],
    [770, 'd57'],
    [830, 'd60'],
    [890, 'd66'],
  ],
  init() {
    const r = rng(12);
    return Array.from({ length: 60 }, () => [r(), r(), r(), r()]);
  },
  along: (t, H) =>
    t < 375
      ? 0
      : t < 482
        ? lerp(0, 8, seg(t, 375, 482))
        : lerp(8, FAR, ease(seg(t, 482, H + 10)) ** 1.15),
  draw(s, q) {
    const { H } = s;
    const gone = Math.min(H + 330, s.through);
    const far = FAR;
    const along = (t) => s.held(edric.along(t, H));
    const pose = nowIn(edric.OWN, q)[1];
    const dx = along(q);
    echo(s, q, edric.LEAP, 30, 300, (u) => [lerp(-4, 40, u * u), lerp(-4, -6, u)], 21);
    s.sweep(q, 392, 500, dx + 2, false);
    if (q < gone) {
      if (q > 482 && q < H + 110)
        for (const [ago, alpha] of [
          [66, 0.22],
          [44, 0.36],
          [22, 0.55],
        ]) {
          if (q - ago < 470) continue;
          const fade = alpha * (1 - seg(q, H + 20, H + 110));
          s.cell(nowIn(edric.OWN, q - ago)[1], along(q - ago), 0, {
            colour: '#48b0a8',
            alpha: fade,
          });
        }
      const leaving = seg(q, gone - 60, gone);
      s.cell(pose, dx, 0, { colour: leaving > 0.5 ? '#fff6da' : leaving > 0 ? '#8fd6cf' : null });
    } else {
      const since = q - gone;
      const colour = since < 33 ? '#fff6da' : since < 66 ? '#8fd6cf' : null;
      // the clip leaves him a step to the right, turned about
      s.cell(since < 90 ? 'd90' : 'd93', 27, 0, { colour, mirror: true });
      for (const [a, b, c, d] of s.memo) {
        const u = since / (120 + 200 * c);
        const size = d < 0.4 ? 2 : 1;
        if (u <= 1)
          s.px(
            far - 26 + a * 70 - u * 18 * d,
            -8 - b * 50 - u * 16,
            d < 0.3 ? '#fff0bd' : '#8fd6cf',
            size,
            size,
            1 - u,
          );
      }
    }
    s.sweep(q, 392, 500, dx + 2, true);
    echo(s, q, edric.SPIN, 95, 375, (u) => [lerp(-2, 34, u), lerp(3, 13, ease(u))], 22);
    s.slash(q, -36, [-10, far - 10], [40, far + 44]);
    s.sparks(s.foe.x, -34, q);
  },
};

const rowan = {
  // Backs his horse up as far as it goes, and rides clean through; home the long way round
  weapon: 'Lance',
  hit: 690,
  freeze: 90,
  after: 760,
  reach: [235, 240],
  POSES: [
    [0, '8'],
    [50, '10'],
    [85, '12'],
    [120, '14'],
    [160, '16'],
    [210, '20'],
    [300, '28'],
    [395, '32'],
    [425, '34'],
    [455, '36'],
    [482, '38'],
    [508, '40'],
  ],
  draw(s, q) {
    const { H } = s;
    // with someone behind him he backs up no further than his own tile
    const back = s.shut.behind ? -16 : -66;
    const gallop = (t) => String(42 + ((Math.floor(t / 26) * 2) % 22));
    const pose = (t) => (t >= 534 ? gallop(t - 534) : nowIn(rowan.POSES, t)[1]);
    const along = (t) =>
      t < 508
        ? lerp(0, back, io(seg(t, 120, 420)))
        : t < H
          ? lerp(back, -10, seg(t, 490, H) ** 1.25)
          : -10 + (t - H) * 0.62;
    const gone = s.shut.past ? seg(q, H + 70, H + 150) : seg(q, H + 190, H + 290);
    if (gone < 1) {
      const dx = along(q);
      s.shadow(dx + 2, q > 508 ? 28 : 22, 0.4 * (1 - gone));
      if (q > 530)
        for (const [ago, alpha] of [
          [78, 0.18],
          [52, 0.3],
          [26, 0.45],
        ])
          s.cell(pose(q - ago), along(q - ago), 0, {
            colour: '#3d6fb8',
            alpha: alpha * seg(q, 530, 600) * (1 - gone),
          });
      if (q > 508) {
        const r = rng(50 + Math.floor(q / 42));
        for (let i = 0; i < 18; i++) {
          const z = r();
          const y = -r() * 10 * z - 1;
          s.px(
            dx - 24 - z * 50,
            y,
            '#ceba96',
            2,
            1 + Math.floor(r() * 2),
            0.6 * (1 - z) * (1 - gone),
          );
        }
      }
      s.cell(pose(q), dx, 0, { alpha: 1 - gone });
      const g = Math.sin(seg(q, 210, 340) * Math.PI);
      if (g > 0.01) s.glint(along(q) - 25, -132, 11 * g, 3 * g);
      const u = seg(q, H - 40, H + 170);
      if (u > 0 && u < 1) {
        const h = Math.max(1, Math.round(4 * (1 - u)));
        const from = lerp(-30, 110, ease(seg(u, 0.25, 1)));
        const to = lerp(40, 190, ease(cl(u * 4)));
        s.px(from, -52 - (h >> 1), '#fff6da', to - from, h);
        if (h > 2) s.px(from + 8, -52, '#ffffff', to - from - 16, 1);
      }
    }
    if (q > H + 330) {
      const u = ease(seg(q, H + 330, H + 640));
      const dx = lerp(s.shut.behind ? -8 : -150, 0, u);
      const seen = seg(q, H + 330, H + 420);
      const now = q < H + 560 ? gallop(q - H) : q < H + 610 ? '38' : q < H + 670 ? '10' : '8';
      s.shadow(dx + 2, 26, 0.4 * seen);
      if (u < 0.8)
        for (const [ago, alpha] of [
          [22, 0.2],
          [11, 0.35],
        ])
          s.cell(now, dx - ago, 0, { colour: '#3d6fb8', alpha: alpha * seen });
      s.cell(now, dx, 0, { alpha: seen });
    }
    s.sparks(s.foe.x - 10, -50, q);
  },
};

const ROCKS = ['#6d6250', '#4a4338', '#8f826a'];

const cael = {
  // Both hands, over his head, and down; the ground does not take it well
  weapon: 'Axe',
  hit: 730,
  freeze: 130,
  after: 700,
  POSES: (H) => [
    [0, '8'],
    [60, '12'],
    [95, '16'],
    [130, '18'],
    [165, '20'],
    [230, '28'],
    [380, '44'],
    [415, '46'],
    [450, '48'],
    [485, '50'],
    [520, '54'],
    [620, '60'],
    [660, '62'],
    [695, '64'],
    [H - 4, '66'],
    [H + 26, '70'],
    [H + 330, '80'],
    [H + 400, '92'],
    [H + 470, '96'],
    [H + 530, '100'],
    [H + 600, '108'],
  ],
  init() {
    const r = rng(12);
    const cracks = Array.from({ length: 11 }, (_, i) => {
      const a = -0.25 + (i / 10) * (Math.PI + 0.5);
      const length = 18 + r() * 26;
      const path = [[0, 0]];
      for (let j = 1; j <= 5; j++)
        path.push([
          (Math.cos(a) * length * j) / 5 + (r() - 0.5) * 7,
          (Math.sin(a) * length * 0.42 * j) / 5 + (r() - 0.5) * 2.4,
        ]);
      return path;
    });
    const rocks = Array.from({ length: 26 }, () => ({
      x: (r() - 0.5) * 40,
      vx: (r() - 0.5) * 80,
      vy: 80 + r() * 130,
      size: 2 + Math.floor(r() * 3),
      colour: ROCKS[Math.floor(r() * 3)],
      late: r() * 0.05,
    }));
    return { cracks, rocks };
  },
  back(s, q) {
    const { H } = s;
    const x = s.foe.x - 2;
    const open = seg(q, H, H + 90);
    const fade = 1 - seg(q, H + 430, H + 690);
    if (open)
      for (const path of s.memo.cracks)
        for (let j = 1; j < path.length && open >= j / 6; j++) {
          const [[a, b], [c, d]] = [path[j - 1], path[j]];
          s.line(x + a, 1 + b, x + c, 1 + d, '#07060b', fade);
          const glow = fade * (1 - seg(q, H + 160, H + 420));
          s.line(x + a, 2 + b, x + c, 2 + d, j < 3 ? '#e0832f' : '#6e1a28', glow);
        }
    const ring = seg(q, H + 10, H + 260);
    if (ring > 0 && ring < 1)
      round(90, (a, i) => {
        const r = 12 + ring * 64;
        if ((i * 7) % 10 >= ring * 10)
          s.px(x + Math.cos(a) * r, Math.sin(a) * r * 0.34, '#e2cda6', 2, 1, 0.9 * (1 - ring));
      });
  },
  draw(s, q) {
    const { H } = s;
    const x = s.foe.x - 2;
    const poses = cael.POSES(H);
    const pose = nowIn(poses, q)[1];
    const air = q > 415 && q < H;
    const lift = (t) => (t > 415 && t < H ? 30 * Math.sin(Math.PI * seg(t, 415, H) ** 0.9) : 0);
    const along = (t) => -22 * io(seg(t, 415, H)) + 22 * seg(t, H + 590, H + 600);
    if (q < H + 590) s.shadow(lerp(0, 18, seg(q, 415, H)), air ? 15 : 24, air ? 0.28 : 0.42);
    const gather = seg(q, 180, 370);
    if (gather > 0 && q <= 415) {
      const r = rng(3);
      for (let i = 0; i < 16; i++) {
        const z = (q / 260 + r()) % 1;
        const a = r() * 2 * Math.PI;
        const d = 26 * (1 - z);
        const colour = i % 3 ? '#e0832f' : '#fff0bd';
        s.px(-46 + Math.cos(a) * d, -8 + Math.sin(a) * d * 0.7, colour, 1, 1, z * gather);
      }
    }
    if (q > 660 && q < H + 70)
      for (const [ago, alpha] of [
        [54, 0.28],
        [27, 0.48],
      ]) {
        const was = nowIn(poses, q - ago)[1];
        if (was !== pose) s.cell(was, along(q - ago), -lift(q - ago), { colour: '#9a2233', alpha });
      }
    s.cell(pose, along(q), -lift(q));
    const g = Math.sin(seg(q, 540, 650) * Math.PI);
    if (g > 0.01) s.glint(-34, -86 - lift(q), 10 * g, 3 * g);
    const t = (q - H) / 1000;
    if (t > 0)
      for (const rock of s.memo.rocks) {
        const z = t - rock.late;
        const y = -rock.vy * z + 420 * z * z;
        if (z < 0 || y > 7) continue;
        const at = x + rock.x + rock.vx * z;
        s.px(at, y, '#07060b', rock.size + 1, rock.size + 1);
        s.px(at, y, rock.colour, rock.size, rock.size);
      }
    s.sparks(x - 8, -20, q);
  },
};

const voss = {
  // Over backwards out of reach, and three arrows on the way down
  weapon: 'Bow',
  hit: 640,
  after: 760,
  reach: [190, 120],
  POSES: (H) => [
    [0, '21'],
    [50, '24'],
    [80, '27'],
    [110, '30'],
    [140, '33'],
    [175, '36'],
    [210, '39'],
    [290, '42'],
    [315, '44'],
    [340, '47'],
    [365, '48'],
    [390, '51'],
    [420, '54'],
    [450, '60'],
    [H - 62, '75'],
    [H + 205, '78'],
    [H + 232, '80'],
    [H + 262, '83'],
    [H + 290, '84'],
    [H + 318, '86'],
    [H + 346, '87'],
    [H + 400, '90'],
    [H + 500, '108'],
    [H + 570, '111'],
    [H + 640, '117'],
  ],
  draw(s, q) {
    const { H, foe } = s;
    const poses = voss.POSES(H);
    const pose = nowIn(poses, q)[1];
    const lift = (t) => -16 * io(seg(t, 290, 420)) * (1 - io(seg(t, H + 190, H + 320)));
    const along = 34 * io(seg(q, H + 480, H + 650));
    const air = q > 290 && q < H + 318;
    const under = air ? -18 : q < 290 ? 0 : lerp(-34, 0, seg(q, H + 480, H + 650));
    s.shadow(under, air ? 14 : 20, air ? 0.26 : 0.42);
    if (air && q < 430)
      for (const [ago, alpha] of [
        [60, 0.25],
        [30, 0.42],
      ]) {
        const was = nowIn(poses, q - ago)[1];
        if (was !== pose) s.cell(was, along, lift(q - ago), { colour: '#5b8a3c', alpha });
      }
    s.cell(pose, along, lift(q));
    const g = Math.sin(seg(q, 470, H - 62) * Math.PI);
    if (g > 0.01) for (const d of [-4, 0, 4]) s.glint(20, -83 + lift(q) + d, 6 * g, 1);
    for (const [i, late] of [0, 85, 170].entries()) {
      const z = seg(q, H - 62 + late, H + late);
      if (z <= 0) continue;
      const [x0, x1] = [22, foe.x - 10];
      const [y0, y1] = [-83 + lift(H - 60) + (i - 1) * 4, foe.y - 44 + i * 9];
      const [x, y] = [lerp(x0, x1, z), lerp(y0, y1, z)];
      const trace = 1 - seg(q, H + late, H + late + 150);
      if (trace > 0) {
        s.line(x0, y0, x, y, '#fff0bd', trace * 0.85);
        s.line(x0, y0 + 1, x, y + 1, '#e8c98a', trace * 0.4);
      }
      const fade = 1 - seg(q, H + 330, H + 470);
      const slope = (y1 - y0) / Math.max(1, x1 - x0);
      for (let j = 0; j < 20; j++) {
        const colour = j < 3 ? '#e9ecf2' : j > 16 ? '#e8e2d0' : '#8a5a34';
        const in4 = z >= 1 ? 4 : 0;
        s.px(x + in4 - j, y - j * slope, colour, 1, j > 16 || j === 1 ? 2 : 1, fade);
      }
      const hit = seg(q, H + late, H + late + 100);
      if (hit > 0 && hit < 1) {
        const reach = Math.round(10 * (1 - hit)) + 2;
        s.px(x1 - reach, y1, '#fff0bd', reach * 2, 1);
        s.px(x1, y1 - reach, '#fff0bd', 1, reach * 2);
      }
      s.sparks(x1, y1, q - late, { from: i * 9, n: 9 });
    }
  },
};

const ICE = ['#e9fbff', '#a5dcf0', '#4f93c4', '#cfeffb'];

const kira = {
  // She reads one line, and winter stands up around the foe; she shuts the book
  weapon: 'Tome',
  anywhere: true,
  hit: 860,
  freeze: 60,
  after: 640,
  POSES: (H) => [
    [0, '6'],
    [60, '8'],
    [100, '10'],
    [140, '12'],
    [300, '24'],
    [420, '36'],
    [560, '60'],
    [770, '66'],
    [795, '70'],
    [828, '72'],
    [H - 4, '74'],
    [H + 60, '76'],
    [H + 110, '80'],
    [H + 170, '84'],
    [H + 250, '92'],
    [H + 450, '100'],
    [H + 510, '104'],
    [H + 570, '6'],
  ],
  init() {
    const r = rng(31);
    const spikes = (n, low, high, spread) =>
      Array.from({ length: n }, (_, i) => ({
        x: lerp(-spread, spread, (i + 0.5) / n) + (r() - 0.5) * 5,
        h: low + r() * (high - low),
        half: 3 + r() * 3.2,
        late: Math.abs((i + 0.5) / n - 0.5) * 2,
        lean: (r() - 0.5) * 8,
      }));
    return {
      behind: spikes(7, 32, 58, 24),
      before: spikes(8, 12, 28, 24),
      cage: spikes(6, 54, 72, 18),
      shards: Array.from({ length: 80 }, () => ({
        x: (r() - 0.5) * 46,
        y: r() * 68,
        vx: (r() - 0.5) * 190,
        vy: 20 + r() * 130,
        size: 1 + Math.floor(r() * 3.6),
        colour: ICE[Math.floor(r() * 4)],
        life: 0.35 + r() * 0.4,
      })),
    };
  },
  grown: (q, late) =>
    0.34 * ease(seg(q, 230 + late * 100, 370 + late * 100)) +
    0.66 * ease(seg(q, 560 + late * 80, 690 + late * 80)),
  back(s, q) {
    const { H, foe, memo } = s;
    if (q < H + 20)
      for (const i of memo.behind)
        s.ice(foe.x + i.x, foe.y, i.h * kira.grown(q, i.late), i.half, i.lean);
    const frost = ease(seg(q, 240, 700)) * (1 - seg(q, H + 300, H + 620));
    if (frost <= 0) return;
    const r = rng(6);
    for (let i = 0; i < 190; i++) {
      const a = r() * 2 * Math.PI;
      const d = Math.sqrt(r()) * 46 * frost;
      const colour = ICE[i % 3 ? 1 : 0];
      s.px(foe.x + Math.cos(a) * d, foe.y + Math.sin(a) * d * 0.36, colour, 2, 1, 0.65);
    }
  },
  draw(s, q) {
    const { H, foe, memo } = s;
    if (q < H + 20) {
      for (const i of memo.before)
        s.ice(foe.x + i.x, foe.y, i.h * kira.grown(q, i.late), i.half, i.lean, 0.88);
      const shut = ease(seg(q, 730, 830));
      for (const i of memo.cage)
        s.ice(foe.x + i.x, foe.y, i.h * shut, i.half * 1.4, i.lean * 0.6, 0.74);
    }
    const snow = seg(q, 200, 400) * (1 - seg(q, H + 300, H + 560));
    if (snow > 0) {
      const r = rng(17);
      for (let i = 0; i < 34; i++) {
        const x = ((r() * 210 - q * (0.018 + r() * 0.03) + 900) % 210) - 82;
        const y = ((r() * 120 + q * (0.03 + r() * 0.03)) % 120) - 118;
        s.px(foe.x + x - 68, foe.y + y, '#e9fbff', 1, 1, snow * (0.4 + r() * 0.5));
      }
    }
    s.shadow(0, 16);
    s.cell(nowIn(kira.POSES(H), q)[1], 0);
    const shine = 1 - seg(q, H - 4, H + 120);
    if (shine > 0 && q >= H - 4) s.glint(30, -52, 9 * shine, 3 * shine);
    const t = (q - H - 20) / 1000;
    if (t > 0)
      for (const p of memo.shards) {
        if (t > p.life) continue;
        const x = foe.x + p.x + p.vx * t * (1 - t * 0.4);
        const y = foe.y + Math.min(3, -p.y - p.vy * t + 330 * t * t);
        s.px(x, y, p.colour, p.size, p.size, 1 - (t / p.life) ** 3);
        if (p.size > 2) s.px(x, y, '#ffffff');
      }
  },
};

const sera = {
  // Threads from everywhere at once, drawn tight, and cut
  weapon: 'Light',
  anywhere: true,
  hit: 860,
  freeze: 90,
  after: 700,
  POSES: (H) => [
    [0, '4'],
    [60, '8'],
    [110, '12'],
    [170, '20'],
    [215, '24'],
    [250, '28'],
    [285, '30'],
    [315, '32'],
    [345, '34'],
    [380, '36'],
    [420, '40'],
    [460, '44'],
    [495, '46'],
    [530, '48'],
    [800, '66'],
    [830, '68'],
    [H - 4, '70'],
    [H + 70, '72'],
    [H + 150, '76'],
    [H + 210, '84'],
    [H + 440, '92'],
    [H + 480, '96'],
    [H + 520, '100'],
    [H + 570, '104'],
    [H + 630, '4'],
  ],
  init() {
    const r = rng(23);
    return Array.from({ length: 15 }, (_, i) => {
      const a = -Math.PI * (0.02 + (0.96 * (i + 0.5 * r())) / 15) + (i % 5 === 4 ? Math.PI : 0);
      const d = 105 + r() * 50;
      return {
        x: Math.cos(a) * d,
        y: -34 + Math.sin(a) * d * 0.95,
        fx: (r() - 0.5) * 18,
        fy: 12 + r() * 40,
        late: i * 16,
        sag: 6 + r() * 10,
      };
    });
  },
  draw(s, q) {
    const { H, foe, memo } = s;
    s.shadow(0, 17);
    const cut = seg(q, H, H + 180);
    const lit = seg(q, 640, 700);
    if (cut < 1) {
      const hand = q < 830 ? [22, -36] : [-16, -30];
      const threads = memo.map((p) => [p, foe.x + p.x, foe.y + p.y, true]);
      for (let i = 0; i < 3; i++)
        threads.push([
          { fx: -6 + i * 6, fy: 20 + i * 13, late: 60 + i * 50, sag: 8 },
          ...hand,
          false,
        ]);
      for (const [p, x0, y0, far] of threads) {
        const on = ease(seg(q, 230 + p.late, 430 + p.late));
        if (!on) continue;
        const [x1, y1] = [foe.x + p.fx, foe.y - p.fy];
        const taut = seg(q, 620, 660);
        const shiver = taut && q < H ? (Math.floor(q / 33 + p.late) % 2) * seg(q, 700, 830) : 0;
        const bend = p.sag * (1 - taut) + shiver;
        const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) || 1;
        for (let i = 0; i <= n * on; i++) {
          const z = i / n;
          if (cut && Math.abs(z - 0.5) < cut * 0.6) continue;
          const x = lerp(x0, x1, z);
          const y = lerp(y0, y1, z) + Math.sin(z * Math.PI) * bend;
          const bead = Math.abs(((q * 0.0022 + p.late * 0.01) % 1) - z) < 0.035;
          const end = far ? cl(z * 3.2) : 1;
          const bright = bead || (lit > 0.9 && i % 9 === 0);
          const alpha = end * (bead ? 0.95 : lerp(0.35, 1, lit));
          s.px(x, y, bright ? '#fffbe6' : '#f3cb6c', 1, 1, alpha);
          if (lit > 0.5) s.px(x, y + 1, '#8a5420', 1, 1, end * 0.55);
        }
      }
    }
    const knot = Math.sin(seg(q, 640, 760) * Math.PI);
    if (knot > 0.01)
      for (const p of memo.slice(0, 6)) s.glint(foe.x + p.fx, foe.y - p.fy, 6 * knot, 2 * knot);
    s.cell(nowIn(sera.POSES(H), q)[1], 0);
    const t = (q - H) / 1000;
    if (t > 0 && t < 0.8) {
      const r = rng(40);
      for (let i = 0; i < 70; i++) {
        const a = r() * 2 * Math.PI;
        const v = 20 + r() * 110;
        const life = 0.25 + r() * 0.5;
        if (t > life) continue;
        const x = foe.x + Math.cos(a) * v * t * (1.4 - t);
        const y = foe.y - 34 + Math.sin(a) * v * t * (1.4 - t) + 30 * t * t;
        s.px(x, y, i % 3 ? '#f3cb6c' : '#fffbe6', i % 4 ? 1 : 2, 1, 1 - t / life);
      }
    }
  },
};

/** The way her pegasus takes without her: up, over on its back, and down to where she lands. */
const LOOP = [
  [-14, -76],
  [-62, -84],
  [-118, -112],
  [-138, -168],
  [-104, -214],
  [-58, -206],
  [-46, -150],
  [-56, -96],
  [-51, -58],
];

const astrid = {
  // Out of the saddle and down on the foe; the pegasus loops and has her back before she looks
  weapon: 'Lance',
  hit: 800,
  freeze: 100,
  after: 940,
  sky: 250,
  reach: [200, 130],
  ALOFT: (H) => [
    [0, '0'],
    [50, '6'],
    [90, '9'],
    [130, '12'],
    [170, '15'],
    [210, '24'],
    [250, '27'],
    [285, '30'],
    [320, '33'],
    [350, '34'],
    [380, 'r36'],
    [430, 'r38'],
    [470, 'r41'],
    [500, 'r42'],
    [530, 'r44'],
    [565, 'r48'],
    [600, 'r51'],
    [632, '53'],
    [690, '54'],
    [722, '57'],
    [750, '60'],
    [778, '62'],
    [H - 6, '63'],
    [H + 18, '64'],
    [H + 80, '66'],
    [H + 150, '69'],
  ],
  HOME: (H) => [
    [H + 290, 'b27'],
    [H + 335, 'b30'],
    [H + 372, 'b33'],
    [H + 410, 'b36'],
    [H + 450, 'b39'],
    [H + 490, 'b42'],
    [H + 530, 'b45'],
    [H + 570, 'b48'],
    [H + 610, 'b51'],
    [H + 650, 'b54'],
    [H + 700, 'b57'],
    [H + 750, 'b60'],
    [H + 800, 'b63'],
    [H + 885, '0'],
  ],
  /** Where the cell of one pose lies, from where she began. */
  at(t, H) {
    if (t < 400) {
      const beat = t < 150 ? 2 * seg(t, 40, 140) : 0;
      const sink = -7 * seg(t, 0, 90) + 7 * seg(t, 200, 320);
      const hover = -10 * (1 - io(seg(t, 0, 150))); // as her sprite does
      return [0, hover + sink + beat - 26 * io(seg(t, 150, 400))];
    }
    if (t < 690) {
      const u = io(seg(t, 400, 640));
      return [lerp(0, -14, u), lerp(-26, -52, u)];
    }
    if (t <= H) {
      const u = seg(t, 690, H) ** 1.7;
      return [lerp(-14, -17, u), lerp(-52, -34, u)];
    }
    const u = seg(t, H + 18, H + 80);
    return [lerp(-17, -34, u), lerp(-34, 0, u ** 1.5)];
  },
  draw(s, q) {
    const { H } = s;
    if (q >= 380 && q < H + 295) {
      const u = seg(q, 380, H + 295);
      const [x, y] = curve(LOOP, u);
      const [x2, y2] = curve(LOOP, Math.min(1, u + 0.03));
      const way = Math.atan2(y2 - y, x2 - x);
      const back = u > 0.52; // over the top, and flying our way again
      const beat = Math.floor(q / 85) % 2;
      const pose = back ? (beat ? 'pb27' : 'pb30') : q < 430 ? 'p36' : beat ? 'p38' : 'p39';
      const lean = back
        ? cl(way - 0.5, -0.3, 0.5) * (1 - seg(u, 0.86, 1))
        : q < 430
          ? 0
          : Math.max(0, way < 0 ? way + Math.PI : way);
      const step = Math.PI / 12; // pixels keep their look in a few fixed turns
      s.figure(pose, x, y, Math.round(lean / step) * step);
      s.shadow(x, 11, 0.18);
    }
    if (q < H + 290) {
      const poses = astrid.ALOFT(H);
      const [dx, dy] = astrid.at(q, H);
      if (q >= 380) s.shadow(lerp(-2, 26, seg(q, 690, H)), q < H ? 12 : 18, q < H ? 0.25 : 0.4);
      if (q > 722 && q < H + 70)
        for (const [ago, alpha] of [
          [60, 0.22],
          [40, 0.34],
          [20, 0.5],
        ]) {
          const t = q - ago;
          if (t < 690) continue;
          const fade = alpha * (1 - seg(q, H, H + 70));
          s.cell(nowIn(poses, t)[1], ...astrid.at(t, H), { colour: '#7f9fd8', alpha: fade });
        }
      s.cell(nowIn(poses, q)[1], dx, dy);
      const g = Math.sin(seg(q, 632, 730) * Math.PI);
      if (g > 0.01) s.glint(42, -98, 10 * g, 3 * g);
      const dive = seg(q, 725, H);
      if (dive > 0 && q < H + 40) {
        const r = rng(5);
        for (let i = 0; i < 9; i++) {
          const a = r() * 46 - 23;
          const length = 20 + r() * 40;
          const z = r() * 50;
          const x = dx + 22 + a * 0.7 - z * 0.7;
          s.px(x, dy - 66 - a * 0.7 - z, '#dfe9ff', 1, length * 0.35 * dive, 0.5);
        }
      }
    } else {
      const pose = nowIn(astrid.HOME(H), q)[1];
      const u = io(seg(q, H + 560, H + 860));
      s.shadow(pose === '0' ? 0 : lerp(28, 0, u), 20, 0.35);
      if (pose === '0') s.cell('0', 0, lerp(-7, -10, seg(q, H + 885, H + 940)));
      else s.cell(pose, lerp(-34, -48, u), lerp(0, 20, u));
    }
    if (q > 380) {
      const r = rng(61);
      for (let i = 0; i < 14; i++) {
        const z = (q - 380 - r() * 520) / 1100;
        const x = -50 + r() * 80 + Math.sin(z * 9 + i) * 6;
        const y = -130 + r() * 50 + z * 100;
        if (z < 0 || z > 1) continue;
        s.px(x, y, '#f2f5ff', 2, 1, 1 - z);
        s.px(x + 1, y + 1, '#b9c6e6', 2, 1, 0.8 * (1 - z));
      }
    }
    s.sparks(s.foe.x - 14, -32, q);
  },
};

export default { edric, rowan, cael, voss, kira, sera, astrid };
