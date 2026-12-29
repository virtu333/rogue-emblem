// Whose hair and skin a pixel is. A recruit's sprite is one drawing worn in another person's
// hair and skin, so both have to be known pixel by pixel: a strand left out keeps the
// drawing's red in black hair, a cheek filed as cloth keeps a pale patch on a brown face. The
// tracer's materials are found by rule and miss some of both. Here the face settles it: its
// place is known (person-marks.mjs), and the few colours it is drawn in (a traced drawing has
// 28 in all, lib/fewColours.mjs) tell bare arms from cream cloth and leather. Pure.
import { SLOT } from './slots.mjs';

const { ink: INK, eye: EYE, skin: SKIN, hair: HAIR, linen: LINEN, leather: LEATHER } = SLOT;

const chroma = (c) => Math.hypot(c[1], c[2]);
const hue = (c) => (Math.atan2(c[2], c[1]) * 180) / Math.PI;
/** Lightness counts for less than hue: a fold is the same material. */
const gap = (a, b) => Math.hypot((a[0] - b[0]) * 0.5, a[1] - b[1], a[2] - b[2]);

/** Could bare skin be drawn in this colour? (cream, tan, brown; never white, grey or red) */
export const fleshy = (c) => {
  const h = hue(c);
  return chroma(c) >= 9 && chroma(c) <= 50 && h >= 28 && h <= 92 && c[0] >= 16;
};

/** Middle colour by lightness of a list of Lab colours. */
const middle = (labs) => labs.slice().sort((a, b) => a[0] - b[0])[labs.length >> 1];

/** Groups of touching pixels (corners count) that `is` holds for: [[index]]. */
function patches(sp, is) {
  const seen = new Uint8Array(sp.w * sp.h);
  const out = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !is(start)) continue;
    const patch = [];
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const i = queue.pop();
      patch.push(i);
      const x = i % sp.w;
      const y = (i / sp.w) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = (y + dy) * sp.w + x + dx;
          if (!sp.inside(x + dx, y + dy) || seen[j] || !is(j)) continue;
          seen[j] = 1;
          queue.push(j);
        }
    }
    out.push(patch);
  }
  return out;
}

/**
 * findPerson(sprite, marks) -> { sprite, like }: the sprite with its hair and skin (and
 * nothing else) filed as such, and the middle colour each is drawn in.
 */
export function findPerson(sprite, marks) {
  if (!marks || !sprite.lab) return { sprite, like: {} };
  const sp = sprite.clone();
  const n = sp.w * sp.h;
  const slot = sp.slot;
  const labs = Array.from({ length: n }, (_, i) =>
    slot[i] ? sp.labAt(i % sp.w, (i / sp.w) | 0) : null,
  );
  const within = (i, box) => {
    const x = i % sp.w;
    const y = (i / sp.w) | 0;
    return x >= box[0] && x < box[2] && y >= box[1] && y < box[3];
  };
  const inAny = (i, boxes = []) => boxes.some((b) => within(i, b));
  const all = Array.from({ length: n }, (_, i) => i).filter((i) => labs[i]);

  if (!marks.face) {
    for (const i of all) if (slot[i] === SKIN || slot[i] === HAIR) slot[i] = LEATHER;
    return { sprite: sp, like: {} };
  }

  // the face's own tones: its lights, and what is within a shadow of them (brown hair over a
  // fair face is drawn in the same hue, only darker)
  const lit = all.filter((i) => within(i, marks.face) && slot[i] !== INK && fleshy(labs[i]));
  const counts = new Map();
  for (const i of lit) counts.set(labs[i].join(), (counts.get(labs[i].join()) || 0) + 1);
  const top = Math.max(
    ...lit.filter((i) => counts.get(labs[i].join()) >= 3).map((i) => labs[i][0]),
  );
  const flesh = lit.filter((i) => labs[i][0] > top - 32);
  const tones = [...new Map(flesh.map((i) => [labs[i].join(), labs[i]])).values()];
  const isFlesh = (i, by = 7) => fleshy(labs[i]) && tones.some((t) => gap(t, labs[i]) < by);

  for (const i of all) {
    const face = within(i, marks.face);
    if (inAny(i, marks.clothed)) {
      if (slot[i] === SKIN || slot[i] === HAIR) slot[i] = labs[i][0] > 70 ? LINEN : LEATHER;
    } else if (inAny(i, marks.skin) && fleshy(labs[i])) slot[i] = SKIN;
    else if (face && slot[i] !== INK && isFlesh(i, 0.01)) slot[i] = SKIN;
    else if (
      inAny(i, marks.hair) &&
      slot[i] !== INK &&
      !face &&
      chroma(labs[i]) >= 4 &&
      hue(labs[i]) > -30 &&
      hue(labs[i]) < 95
    )
      slot[i] = HAIR;
  }

  // the head of hair is the hair that touches it; a staff or a sleeve in its colour is not
  // hair, unless the hair's colour is one no cloth here has
  if (marks.hatted) {
    for (const i of all) if (slot[i] === HAIR) slot[i] = LEATHER;
  } else {
    const locks = patches(sp, (i) => slot[i] === HAIR).sort((a, b) => b.length - a.length);
    const crown = locks[0] || [];
    const own = middle(crown.map((i) => labs[i]) || []);
    for (const lock of locks.slice(1)) {
      const near = lock.some(
        (i) =>
          inAny(i, marks.hair) ||
          [-3, -2, -1, 0, 1, 2, 3].some((dy) =>
            [-3, -2, -1, 0, 1, 2, 3].some((dx) => crown.includes(i + dy * sp.w + dx)),
          ),
      );
      const vivid = own && chroma(own) > 25 && lock.every((i) => gap(labs[i], own) < 24);
      if (!near && !vivid) for (const i of lock) slot[i] = isFlesh(i) ? SKIN : LEATHER;
    }
  }

  // the hair's own tones settle what the face and the lines around it are drawn in
  const strands = [
    ...new Map(all.filter((i) => slot[i] === HAIR).map((i) => [labs[i].join(), labs[i]])).values(),
  ];
  const lock = middle(all.filter((i) => slot[i] === HAIR).map((i) => labs[i]));
  const inStrands = (i, by) => strands.some((c) => gap(c, labs[i]) < by);
  for (const i of all) {
    // a whole brow reads as eyes where a fringe shades it
    if (slot[i] === EYE && chroma(labs[i]) >= 16 && inStrands(i, 1)) slot[i] = HAIR;
    // the fringe's shadow on the face, a lock beside the ear
    if (slot[i] === SKIN && (!fleshy(labs[i]) || labs[i][0] < Math.min(36, top - 40)))
      slot[i] = inStrands(i, 8) ? HAIR : LEATHER;
  }
  // vivid hair (the red-haired designs) runs on through its darkest strands, which read as
  // lines or cloth: nothing else in these drawings is red
  const vivid = middle(strands);
  if (vivid && chroma(vivid) > 25) {
    const red = (i) => chroma(labs[i]) >= 10 && hue(labs[i]) > -30 && hue(labs[i]) < 34;
    let grown = true;
    while (grown) {
      grown = false;
      for (const i of all) {
        if (slot[i] === HAIR || slot[i] === SKIN || !red(i)) continue;
        const touches = [-1, 0, 1].some((dy) =>
          [-1, 0, 1].some((dx) => slot[i + dy * sp.w + dx] === HAIR),
        );
        if (touches) grown = !!(slot[i] = HAIR);
      }
    }
  }

  // bare arms and hands: a patch drawn mostly in the face's tones
  for (const patch of patches(sp, (i) => slot[i] === SKIN)) {
    if (patch.some((i) => within(i, marks.face) || inAny(i, marks.skin))) continue;
    if (patch.filter((i) => isFlesh(i, 4)).length < patch.length * 0.5)
      for (const i of patch) slot[i] = LINEN;
  }

  const colours = (s, box) =>
    all.filter((i) => slot[i] === s && (!box || within(i, box))).map((i) => labs[i]);
  return {
    sprite: sp,
    like: { skin: middle(colours(SKIN, marks.face)), hair: lock },
  };
}
