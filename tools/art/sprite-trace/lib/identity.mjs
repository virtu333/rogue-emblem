// Seeded recruit identity within a traced design: which of the class's reviewed
// designs (A / B) the person wears, their hair and skin ramps, and an optional
// headband. Promotion keeps the seed, so the same person is recognisable as a
// Swordmaster. Identity colours never use the faction hues (steel blue, crimson,
// verdigris) or Edric's teal. Pure.
import { SLOT } from './slots.mjs';

export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const HAIRS = [
  'hairBrown',
  'hairBlack',
  'hairChestnut',
  'hairAuburn',
  'hairAsh',
  'hairSilver',
  'hairSlate',
];
export const SKINS = ['skinFair', 'skinWarm', 'skinOlive', 'skinTan', 'skinDeep'];
export const BANDS = [null, null, 'rustCloth', 'oliveCloth', 'boneCloth', 'plumCloth'];

/** rollIdentity(seed, designs = 2) -> { design, hair, skin, band } */
export function rollIdentity(seed, designs = 2) {
  const rnd = mulberry32(seed);
  const design = Math.floor(rnd() * designs);
  const hair = HAIRS[Math.floor(rnd() * HAIRS.length)];
  const skin = SKINS[Math.floor(rnd() * SKINS.length)];
  const band = BANDS[Math.floor(rnd() * BANDS.length)];
  return { design, hair, skin, band };
}

/**
 * Headband: a one-pixel band of `accent` across the hair just above the face — drawn
 * (or above row `brow`) in index space so it takes the light, outline and motion like everything else.
 */
export function addHeadband(sp, brow = null) {
  // face top: first row (from the top) containing skin in the head region
  const hair = sp.bounds((s) => s === SLOT.hair);
  const skin = sp.bounds((s) => s === SLOT.skin || s === SLOT.eye);
  if (!hair || !skin) return sp;
  // topmost skin pixel of the face (skin whose row is within the hair's vertical span)
  let faceTop = brow ?? -1;
  for (let y = hair.y; y < hair.y + hair.height + 2 && faceTop < 0; y++)
    for (let x = hair.x; x < hair.x + hair.width; x++)
      if (sp.at(x, y) === SLOT.skin) {
        faceTop = y;
        break;
      }
  if (faceTop < 0) return sp;
  // the band goes round the head, not along a ponytail: from the face's front edge back over
  // about its own width again. The face is the front-most skin of the brow rows (the figure
  // faces right); a bare shoulder behind it is no part of the head.
  const front = [];
  for (let x = hair.x; x < hair.x + hair.width; x++)
    for (let y = faceTop; y < faceTop + 3; y++)
      if (sp.at(x, y) === SLOT.skin || sp.at(x, y) === SLOT.eye) {
        front.push(x);
        break;
      }
  const x1 = front[front.length - 1];
  let x0 = x1;
  for (let i = front.length - 1; i >= 0 && x0 - front[i] <= 3; i--) x0 = front[i];
  const nape = x0 - Math.max(3, Math.round((x1 - x0 + 1) * 0.8));
  const out = sp.clone();
  const y = faceTop - 1;
  let back = -1;
  for (let x = Math.max(hair.x, nape); x <= Math.min(hair.x + hair.width - 1, x1 + 3); x++)
    if (out.at(x, y) === SLOT.hair) {
      out.set(x, y, SLOT.accent, back < 0 ? 2 : 3);
      if (back < 0) back = x;
    }
  // the knot's tails hang at the back of the head (the figure faces right)
  if (back >= 0) {
    out.set(back - 1, y + 1, SLOT.accent, 2);
    out.set(back - 1, y + 2, SLOT.accent, 1);
  }
  return out;
}

/** Top row of the face (first skin row inside the hair's vertical span), or -1. */
export function faceTopRow(sp) {
  const hair = sp.bounds((s) => s === SLOT.hair);
  if (!hair) return -1;
  for (let y = hair.y; y < hair.y + hair.height + 2; y++)
    for (let x = hair.x; x < hair.x + hair.width; x++) if (sp.at(x, y) === SLOT.skin) return y;
  return -1;
}

/**
 * Bald crown: hair above the brow becomes scalp (skin, one step lighter: the crown
 * catches the light); hair from the brow down (sides, a beard) keeps the hair ramp.
 * A band or circlet drawn before stays on the scalp. `like`: the middle colours the skin and
 * hair are drawn in (lib/person.mjs), so the scalp is lit as the face is.
 */
export function makeBald(sp, like = {}) {
  const top = faceTopRow(sp);
  if (top < 0) return sp;
  const out = sp.clone();
  for (let y = 0; y < top; y++)
    for (let x = 0; x < sp.w; x++)
      if (out.at(x, y) === SLOT.hair) {
        const lab = out.labAt(x, y);
        const scalp =
          lab && like.skin && like.hair
            ? [like.skin[0] + 3 + (lab[0] - like.hair[0]) * 0.6, like.skin[1], like.skin[2]]
            : null;
        out.set(x, y, SLOT.skin, Math.min(4, out.shadeAt(x, y) + 1), scalp);
      }
  return out;
}
