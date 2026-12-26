// smear — the streak a weapon leaves in the air between two poses (pure).
//
// Drawn from where the weapon really was: `from` and `to` are placeWeapon's marks (grip, tip,
// angle), so a dagger leaves a short streak and a greatsword a long one, and the bright end
// always lies on the blade. A smear picture is bigger than the sprite's cell by `SMEAR_PAD`
// px on every side, because a long blade sweeps outside it; both share a centre. Neutral
// steel, so a weapon art can tint it.
import { makeImage, packRgba } from './rigPixels.js';
import { SMEAR_PAD } from './smearPad.js';

export { SMEAR_PAD };

const TONES = {
  edge: packRgba(255, 255, 255, 240),
  lit: packRgba(226, 236, 248, 205),
  body: packRgba(172, 192, 220, 150),
  tail: packRgba(134, 154, 188, 105),
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dithered = (x, y, keep) => BAYER[(y & 3) * 4 + (x & 3)] < keep * 16;

const ARC = {
  // how far in from the tip the streak is at the blade, as a share of the weapon's length
  arc: { depth: 0.62, overlap: 0.35 },
  head: { depth: 0.5, overlap: 0.3 },
};

function turnBetween(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

const lerp = (a, b, t) => a + (b - a) * t;

/** A blade's arc from one pose to the next: thick and white at the blade, thin behind it. */
export function arcSmear(size, from, to, style = 'arc', k = 1) {
  const { depth, overlap } = ARC[style] || ARC.arc;
  const side = size + SMEAR_PAD * 2;
  const img = makeImage(side, side);
  const sweep = turnBetween(from.angle, to.angle);
  if (Math.abs(sweep) < 0.05) return img;
  // the streak still hangs a little behind where the last pose left the blade
  const total = sweep * (1 + overlap);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const wx = x - SMEAR_PAD;
      const wy = y - SMEAR_PAD;
      // the hand moves too: find the moment the blade pointed at this pixel, twice over
      let t = 1;
      let r = 0;
      for (let turn = 0; turn < 3; turn++) {
        const gx = lerp(from.grip[0], to.grip[0], t);
        const gy = lerp(from.grip[1], to.grip[1], t);
        r = Math.hypot(wx - gx, wy - gy);
        const swept = turnBetween(to.angle, Math.atan2(wy - gy, wx - gx)) / total + 1;
        if (swept < -0.2 || swept > 1.2) {
          t = -1;
          break;
        }
        t = Math.max(0, Math.min(1, swept));
      }
      if (t <= 0.02) continue;
      const tip = lerp(from.reach, to.reach, t) + 0.5;
      const thick = tip * depth * t ** 1.3;
      if (r > tip || r < tip - Math.max(1, thick)) continue;
      const inward = (tip - r) / Math.max(1, thick); // 0 at the tip's own path
      let tone;
      if (t > 0.45 && tip - r < 1.6 * k) tone = TONES.edge;
      else if (t > 0.7 && inward < 0.55) tone = TONES.lit;
      else if (t > 0.35) tone = TONES.body;
      else tone = TONES.tail;
      if (t < 0.45 && !dithered(x, y, t / 0.45 + 0.15)) continue;
      if (inward > 0.7 && !dithered(x, y, 0.6)) continue;
      img.px[y * side + x] = tone;
    }
  return img;
}

// Speed lines beside a thrust: [px off its line, length, tone]
const THRUST = [
  [-3, 20, 'lit'],
  [3, 17, 'lit'],
  [-6, 11, 'body'],
  [6, 9, 'body'],
];

/** A thrust: speed lines running up to the point. */
export function thrustSmear(size, from, to, scale = 1) {
  const side = size + SMEAR_PAD * 2;
  const img = makeImage(side, side);
  const ux = Math.cos(to.angle);
  const uy = Math.sin(to.angle);
  const gone = Math.hypot(to.tip[0] - from.tip[0], to.tip[1] - from.tip[1]);
  const share = Math.min(1, 0.45 + gone / (14 * scale));
  for (const [at, length, tone] of THRUST) {
    const off = at * scale;
    const long = length * scale * share;
    for (let k = 0; k < long; k++) {
      const back = 4 + Math.abs(off) * 0.8 + k;
      const x = Math.round(to.tip[0] - ux * back - uy * off) + SMEAR_PAD;
      const y = Math.round(to.tip[1] - uy * back + ux * off) + SMEAR_PAD;
      if (x < 0 || y < 0 || x >= side || y >= side) continue;
      if (k > long * 0.6 && !dithered(x, y, 0.55)) continue;
      img.px[y * side + x] = k < 3 && tone === 'lit' ? TONES.edge : TONES[tone];
    }
  }
  return img;
}

/** The smear of one kind of weapon between two marks, or null for a kind that leaves none. */
export function smearBetween(size, from, to, style, k = 1) {
  if (!from || !to || !style) return null;
  return style === 'thrust' ? thrustSmear(size, from, to, k) : arcSmear(size, from, to, style, k);
}
