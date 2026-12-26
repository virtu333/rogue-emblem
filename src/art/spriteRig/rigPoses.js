// rigPoses — how each kind of weapon is swung, as data (pure).
//
// A pose is a few numbers applied to a sprite's rig (rigPixels.js). Everything is written for
// a figure facing right, as every sprite is drawn; the game mirrors the whole sprite when it
// strikes left.
//
//   aim      the weapon's direction in degrees (0 forward, -90 up, 90 down); unset leaves it
//            as drawn
//   turn     degrees added to the drawn direction (a weapon that only sags or lifts, a bow)
//   along    px the weapon is pushed along its own line (a thrust)
//   hand     [forward, down] px the hand moves; `front` moves it to the front of the body
//   lean     px the shoulders move forward (back when negative)
//   crouch   px the body sinks (rises when negative); stride px the front leg steps; rise px
//            a mount rears
//   stream   px loose cloth and hair trail behind
//   flare    a light at the weapon's tip (a staff) or the casting hand (a tome)
//   draw     the bowstring: 1 drawn with an arrow nocked, 0 loosed
//
// A strike runs cock -> swing -> hit -> follow. `side` strikes forward; `up` and `down` strike
// at a foe on the row above or below (a kind without them strikes as at the side). `body`
// holds what a unit does when it is struck at. `SMEARS` says which pose each motion smear
// ends in, and where it starts.
//
// Lengths are in px of a cell drawn at 1.5 art px a world px, as the first poses were; the
// rig stretches them to the density its sprites ship at (`scaledPose`).

const BODY = Object.freeze({
  hurt: { lean: -3, crouch: 1, turn: 14, rise: 1 },
  duck: { lean: -4, crouch: 3, turn: -10, stream: 2 },
  guard: { lean: -1, crouch: 2, stride: 1 },
});

const SIDE = {
  sword: {
    cock: { aim: -128, lean: -2, crouch: 1, hand: [-1, -4], rise: 2 },
    swing: { aim: -48, lean: 2, stride: 2, hand: [2, -3], front: 0.5, stream: 2 },
    hit: { aim: 14, lean: 3, crouch: 1, stride: 4, front: 1, along: 1, stream: 3 },
    follow: { aim: 52, lean: 3, crouch: 2, stride: 4, front: 1, hand: [0, 1], stream: 1 },
    // the second blow of a double comes back up from where the first one ended
    cock2: { aim: 66, lean: 1, crouch: 3, stride: 3, front: 0.8, hand: [-1, 2] },
    swing2: { aim: 6, lean: 3, crouch: 1, stride: 4, front: 1, stream: 2 },
    hit2: { aim: -42, lean: 2, stride: 4, front: 1, hand: [0, -3], along: 1, stream: 3 },
    follow2: { aim: -74, lean: 1, stride: 3, front: 1, hand: [0, -5], stream: 1 },
  },
  axe: {
    cock: { aim: -118, lean: -2, crouch: 1, hand: [-1, -9], rise: 2 },
    swing: { aim: -55, lean: 2, stride: 2, hand: [2, -7], front: 0.5, stream: 2 },
    hit: { aim: 24, lean: 4, crouch: 2, stride: 4, front: 1, along: 1, stream: 3 },
    follow: { aim: 48, lean: 4, crouch: 3, stride: 4, front: 1, hand: [0, 2], stream: 1 },
  },
  lance: {
    cock: { aim: -2, lean: -2, crouch: 1, along: -6, rise: 2 },
    swing: { aim: 0, lean: 2, stride: 2, along: 3, stream: 2 },
    hit: { aim: 0, lean: 4, crouch: 1, stride: 5, along: 9, stream: 3 },
    follow: { aim: 2, lean: 3, crouch: 1, stride: 4, along: 5, stream: 1 },
  },
  bow: {
    cock: { lean: -2, crouch: 1, stride: 2, draw: 1 },
    swing: { lean: -2, crouch: 1, stride: 2, draw: 1 },
    hit: { lean: -1, stride: 2, draw: 0, stream: 2 },
    follow: { stride: 1, draw: 0, stream: 1 },
  },
  tome: {
    cock: { lean: -2, hand: [0, -3], stream: 1 },
    swing: { lean: -1, hand: [0, -4], flare: 1, stream: 2 },
    hit: { lean: 3, crouch: 1, stride: 2, hand: [2, -1], flare: 2, stream: 3 },
    follow: { lean: 2, stride: 2, hand: [1, 0], flare: 1, stream: 2 },
  },
  staff: {
    cock: { aim: -100, lean: -2, hand: [0, -3], stream: 1 },
    swing: { aim: -96, lean: -1, hand: [0, -5], flare: 1, stream: 2 },
    hit: { aim: -52, lean: 3, crouch: 1, stride: 2, hand: [2, -2], flare: 2, stream: 3 },
    follow: { aim: -60, lean: 2, stride: 2, hand: [1, -1], flare: 1, stream: 2 },
  },
  // claws, fangs, breath, a kick: the whole body is the weapon
  none: {
    cock: { lean: -3, crouch: 2, rise: 2 },
    swing: { lean: 2, stride: 2, stream: 2 },
    hit: { lean: 5, crouch: 1, stride: 5, stream: 3 },
    follow: { lean: 4, crouch: 1, stride: 4, stream: 1 },
  },
};

const UP = {
  // from the hip up past the face
  sword: {
    cock: { aim: 62, lean: -1, crouch: 3, hand: [0, 2], front: 0.4 },
    swing: { aim: -6, lean: 1, crouch: 1, stride: 1, front: 0.8, stream: 1 },
    hit: { aim: -66, lean: 1, crouch: -1, stride: 2, front: 0.9, hand: [0, -5], along: 1 },
    follow: { aim: -104, crouch: -1, stride: 2, front: 0.7, hand: [0, -6] },
    cock2: { aim: -118, lean: -1, crouch: 1, front: 0.3, hand: [0, -4] },
    swing2: { aim: -88, lean: 1, stride: 1, front: 0.6, hand: [0, -6], stream: 1 },
    hit2: { aim: -40, lean: 2, stride: 2, front: 1, hand: [1, -5], along: 1, stream: 2 },
    follow2: { aim: 4, lean: 2, crouch: 1, stride: 2, front: 1, hand: [0, -1], stream: 1 },
  },
  axe: {
    cock: { aim: 54, lean: -1, crouch: 3, hand: [0, 3], front: 0.4 },
    swing: { aim: -4, lean: 1, crouch: 1, stride: 1, front: 0.8, stream: 1 },
    hit: { aim: -62, lean: 1, crouch: -1, stride: 2, front: 0.9, hand: [0, -7], along: 1 },
    follow: { aim: -92, crouch: -1, stride: 2, front: 0.7, hand: [0, -9] },
  },
  lance: {
    cock: { aim: -58, lean: -1, crouch: 2, along: -5, rise: 2 },
    swing: { aim: -66, lean: 1, stride: 1, along: 3, stream: 1, rise: 2 },
    hit: { aim: -70, lean: 2, crouch: -1, stride: 2, along: 9, stream: 2, rise: 3 },
    follow: { aim: -68, lean: 1, stride: 2, along: 5, stream: 1, rise: 1 },
  },
  bow: {
    cock: { turn: -48, lean: -2, crouch: 1, stride: 2, draw: 1 },
    swing: { turn: -48, lean: -2, crouch: 1, stride: 2, draw: 1 },
    hit: { turn: -48, lean: -1, stride: 2, draw: 0, stream: 2 },
    follow: { turn: -36, stride: 1, draw: 0, stream: 1 },
  },
};

const DOWN = {
  // from over the head to the ground
  sword: {
    cock: { aim: -112, lean: -1, crouch: -1, hand: [0, -5], front: 0.2, rise: 2 },
    swing: { aim: -24, lean: 2, stride: 2, hand: [1, -3], front: 0.7, stream: 2 },
    hit: { aim: 62, lean: 3, crouch: 3, stride: 3, front: 0.9, along: 2, stream: 3 },
    follow: { aim: 96, lean: 2, crouch: 3, stride: 3, front: 0.7, hand: [0, 1], stream: 1 },
    cock2: { aim: 118, lean: 1, crouch: 3, stride: 2, front: 0.3, hand: [0, 1] },
    swing2: { aim: 92, lean: 2, crouch: 3, stride: 3, front: 0.6, hand: [0, 1], stream: 1 },
    hit2: { aim: 44, lean: 3, crouch: 2, stride: 3, front: 1, along: 2, stream: 3 },
    follow2: { aim: -10, lean: 2, crouch: 1, stride: 3, front: 1, hand: [0, -2], stream: 1 },
  },
  axe: {
    cock: { aim: -108, lean: -1, crouch: -1, hand: [0, -9], front: 0.2, rise: 2 },
    swing: { aim: -28, lean: 2, stride: 2, hand: [1, -6], front: 0.7, stream: 2 },
    hit: { aim: 60, lean: 4, crouch: 4, stride: 3, front: 0.9, along: 1, stream: 3 },
    follow: { aim: 78, lean: 4, crouch: 4, stride: 3, front: 0.8, hand: [0, 1], stream: 1 },
  },
  lance: {
    cock: { aim: 44, lean: -1, crouch: -1, along: -6, rise: 2 },
    swing: { aim: 52, lean: 2, stride: 2, along: 2, stream: 2 },
    hit: { aim: 56, lean: 3, crouch: 2, stride: 3, along: 8, stream: 3 },
    follow: { aim: 54, lean: 2, crouch: 2, stride: 3, along: 4, stream: 1 },
  },
  bow: {
    cock: { turn: 42, lean: -1, crouch: 1, stride: 2, draw: 1 },
    swing: { turn: 42, lean: -1, crouch: 1, stride: 2, draw: 1 },
    hit: { turn: 42, lean: 0, crouch: 1, stride: 2, draw: 0, stream: 2 },
    follow: { turn: 30, stride: 1, draw: 0, stream: 1 },
  },
};

const LENGTHS = ['lean', 'crouch', 'stride', 'along', 'rise', 'stream', 'flare'];

/** A pose with its lengths stretched `k` times (whole px, but for a push along the weapon). */
export function scaledPose(spec, k) {
  if (k === 1) return spec;
  const out = { ...spec };
  for (const name of LENGTHS)
    if (spec[name]) out[name] = name === 'along' ? spec[name] * k : Math.round(spec[name] * k);
  if (spec.hand) out.hand = spec.hand.map((v) => Math.round(v * k));
  return out;
}

/** The kinds of set a unit's poses are built in: a strike's direction, or its own body. */
export const POSE_SETS = Object.freeze(['side', 'up', 'down', 'body']);

/** Motion smears: name -> [pose it starts at, pose it is shown with]. */
export const SMEARS = Object.freeze({
  swing: ['cock', 'swing'],
  hit: ['swing', 'hit'],
  swing2: ['cock2', 'swing2'],
  hit2: ['swing2', 'hit2'],
});

/** How a weapon marks the air: a blade's arc, a haft with its edge at the end, a thrust. */
export const SMEAR_STYLE = Object.freeze({ sword: 'arc', axe: 'head', lance: 'thrust' });

/** The set a kind of weapon really has for a direction (breath and the like use the body). */
export function resolveSet(kind, set) {
  if (set === 'up' && !UP[kind]) return 'side';
  if (set === 'down' && !DOWN[kind]) return 'side';
  return POSE_SETS.includes(set) ? set : 'side';
}

/** The poses of a kind of weapon in a set: name -> spec. */
export function posesFor(kind, set = 'side') {
  const real = resolveSet(kind, set);
  if (real === 'body') return BODY;
  if (real === 'up') return UP[kind];
  if (real === 'down') return DOWN[kind];
  return SIDE[kind] || SIDE.none;
}
