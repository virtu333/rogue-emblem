import { SIZE_FITS } from './size-fits.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { LINES } from '../portrait-variants/catalog.mjs';
import { PERSON_FITS } from './person-fits.mjs';

// Roster: which reference figure each traced sprite comes from, and the per-figure
// segmentation recipe (see lib/segment.mjs). Source priority (owner direction,
// 2026-09-24): the newest "detailed map sprite" candidates first, then the latest
// revision of each class sheet, then the original class sheets, then rebuilt art.
//
//   C   docs/art/sprite-candidates-2026-09-22/sources — newest map-scale candidates (Edric,
//       Sera, player Archer, enemy Knight), generated against the owner's on-map reference
//   L   class-sprite-review-2026-09-22/legibility-v2/sheets — sword-class silhouette revision
//   P2  .../player-set-2/sheets, P3 .../player-set-3/sheets — later player design passes
//   RV  .../revision/sheets — archer revision (with an enemy design)
//   S   .../sheets — the original reviewed class sheets (Player A / Player B / Enemy)
//   R   docs/art/rebuilt-sprite-sources — the full-size rebuilt lords and bosses (the game
//       ships them baked to 64 px, docs/mobile-memory-budget.md)
// `figures` = number of figures on a sheet (split on transparent gutters, left to right).
const CS = 'docs/art/class-sprite-review-2026-09-22';
const C = (name) => `docs/art/sprite-candidates-2026-09-22/sources/${name}.png`;
const L = (name) => `${CS}/legibility-v2/sheets/${name}.png`;
const P2 = (name) => `${CS}/player-set-2/sheets/${name}.png`;
const P3 = (name) => `${CS}/player-set-3/sheets/${name}.png`;
const RV = (name) => `${CS}/revision/sheets/${name}.png`;
const S = (name) => `${CS}/sheets/${name}.png`;
const R = (name) => `docs/art/rebuilt-sprite-sources/${name}.png`;
//   G   docs/art/sprite-candidates-2026-09-25/sources — map-size redraws of the lords and
//       bosses that R could only give through a strong reduction (tools/art/sprite-trace/
//       gen-refs.mjs: style board + the unit's rebuilt sprite and portrait as identity),
//       stored as their recovered pixel grid at 6x
const G = (name) => `docs/art/sprite-candidates-2026-09-25/sources/${name}.png`;

//   H   docs/art/sprite-candidates-2026-12-27/sources — drawings finished by hand on their own
//       pixel grid (the Lieutenant, slim, after his portrait and the opening film's sheet;
//       the generated figure under him: prompts.json there)
const H = (name) => `docs/art/sprite-candidates-2026-12-27/sources/${name}.png`;
// the Archmage after his portrait, 2026-12-29 (docs/art/sprite-candidates-2026-12-29)
const H2 = (name) => `docs/art/sprite-candidates-2026-12-29/sources/${name}.png`;
// the Iron Captain and the Knight Commander from their own full-size sprites (R), 2027-01-02:
// the lance slid down to fit the map's height (docs/art/sprite-candidates-2027-01-02)
const H4 = (name) => `docs/art/sprite-candidates-2027-01-02/sources/${name}.png`;

// Mount overrides (normalised boxes): the horse / pegasus body is its own material so
// faction and corruption treatments leave a white pegasus white and a bay horse bay.
const HORSE = [
  { slot: 'mount', box: [0, 0.5, 1, 1], from: ['leather', 'sub', 'skin', 'hair'] },
  { slot: 'mount', box: [0.7, 0.25, 1, 0.55], from: ['leather', 'sub', 'skin', 'hair'] },
];
const PEGASUS = [
  { slot: 'mount', box: [0, 0.5, 1, 1], from: ['armor', 'linen', 'skin', 'metal'] },
  { slot: 'mount', box: [0, 0.2, 0.42, 0.62], from: ['armor', 'linen', 'skin', 'metal'] },
  { slot: 'mount', box: [0.62, 0.15, 0.9, 0.55], from: ['armor', 'linen', 'skin', 'hair'] },
];
// A lance with a flag on it, held beside the rider: steel and wood, so neither counts as his height.
const FLAG_LANCE = [
  { slot: 'metal', box: [0, 0, 0.29, 0.16], from: ['armor', 'linen'] },
  { slot: 'wood', box: [0, 0, 0.29, 0.41], from: ['main', 'sub', 'trim', 'leather', 'skin'] },
  { slot: 'wood', box: [0.22, 0.12, 0.37, 0.41], from: ['leather', 'skin'] },
];
// A thin blade across the body, for a drawing whose colour rules read it as cloth: one box a
// row of the w x h drawing from hilt to point, `sag` px below the straight line for a curve.
// The Lieutenant's is his cape's red, the Blade Lord's katana lies over his coat.
const along = (w, h, [x0, y0], [x1, y1], sag = 0) =>
  Array.from({ length: y1 - y0 + 1 }, (_, i) => {
    const k = i / (y1 - y0);
    const x = x0 + (x1 - x0) * k - sag * 4 * k * (1 - k);
    return { slot: 'metal', box: [(x - 3) / w, (y0 + i) / h, (x + 4) / w, (y0 + i + 1) / h] };
  });
const RED_BLADE = along(97, 118, [38, 71], [94, 98]);
const KATANA = along(99, 117, [40, 63], [96, 90], 6);

export const ROSTER = {
  sources: {
    special_old_knight: {
      src: 'docs/art/sprite-candidates-2026-09-30/sources/special_old_knight.png',
      kind: 'mounted',
      main: 'blue',
      hair: 'silver',
      armor: true,
      head: [0.3, 0.15, 0.61, 0.4],
      pose: 'lance',
      rects: [
        ...HORSE,
        { slot: 'metal', box: [0.87, 0, 1, 0.15], from: ['armor', 'linen'] },
        { slot: 'wood', box: [0.68, 0.24, 0.87, 0.36], from: ['trim', 'leather', 'main'] },
        { slot: 'wood', box: [0.56, 0.35, 0.7, 0.45], from: ['trim', 'leather', 'main'] },
      ],
    },
    // --- lords ---------------------------------------------------------------------------
    // owner notes on this candidate: less gold trim on the base lord; the sword at the length it
    // was drawn (it was once cut to 0.8 and read as too short)
    edric: {
      src: C('edric'),
      kind: 'infantry',
      main: 'teal',
      hair: 'brown',
      armor: true,
      muteTrim: true,
    },
    edric_promoted: {
      src: R('lord_edric_promoted'),
      kind: 'infantry',
      main: 'teal',
      hair: 'brown',
      armor: true,
    },
    sera: { src: C('sera'), kind: 'mage', main: 'purple', hair: 'red' },
    kira: { src: R('lord_kira'), kind: 'infantry', main: 'purple', hair: 'silver' },
    // --- sword classes: legibility-v2 silhouettes -------------------------------------------
    myrmidon_a: { src: L('myrmidon'), figure: 0, kind: 'infantry', main: 'blue', hair: 'black' },
    // lavender-white hair reads as steel and the dark face as leather: box them
    myrmidon_b: {
      src: L('myrmidon'),
      figure: 1,
      kind: 'infantry',
      main: 'blue',
      hair: 'silver',
      head: [0.27, 0.13, 0.68, 0.36],
      rects: [
        { slot: 'hair', box: [0.27, 0.13, 0.68, 0.26], from: ['metal', 'linen', 'sub', 'armor'] },
        { slot: 'skin', box: [0.4, 0.2, 0.68, 0.36], from: ['leather'] },
      ],
    },
    myrmidon_e: { src: L('myrmidon'), figure: 2, kind: 'infantry', main: 'red', hair: 'silver' },
    mercenary_a: { src: L('mercenary'), figure: 0, kind: 'infantry', main: 'blue', hair: 'brown' },
    mercenary_b: { src: L('mercenary'), figure: 1, kind: 'infantry', main: 'blue', hair: 'black' },
    mercenary_e: {
      src: L('mercenary'),
      figure: 2,
      kind: 'infantry',
      main: 'red',
      hair: null,
      armor: true,
      eyes: false,
    },
    thief_a: { src: L('thief'), figure: 0, kind: 'crouch', main: 'blue', hair: null },
    thief_b: { src: L('thief'), figure: 1, kind: 'crouch', main: 'blue', hair: 'green' },
    thief_e: { src: L('thief'), figure: 2, kind: 'crouch', main: 'red', hair: null },
    // --- later player designs (player-set-2/3, candidates); enemies from the newest sheet
    //     that has one ---------------------------------------------------------------------
    fighter_a: {
      src: P2('fighter'),
      figure: 0,
      figures: 2,
      kind: 'infantry',
      main: 'blue',
      hair: 'red',
    },
    fighter_b: {
      src: P2('fighter'),
      figure: 1,
      figures: 2,
      kind: 'infantry',
      main: 'blue',
      hair: 'black',
    },
    fighter_e: { src: S('fighter'), figure: 2, kind: 'infantry', main: 'red', hair: null },
    knight_a: {
      src: P2('knight'),
      figure: 0,
      figures: 2,
      kind: 'heavy',
      main: 'blue',
      hair: 'silver',
      armor: true,
    },
    knight_b: {
      src: P2('knight'),
      figure: 1,
      figures: 2,
      kind: 'heavy',
      main: 'blue',
      hair: null,
      armor: true,
    },
    knight_e: {
      src: C('knight'),
      kind: 'heavy',
      main: 'red',
      hair: null,
      armor: true,
      eyes: false,
    },
    archer_a: { src: C('archer'), kind: 'infantry', main: 'blue', hair: 'brown' },
    archer_b: { src: RV('archer'), figure: 1, kind: 'infantry', main: 'blue', hair: 'black' },
    archer_e: {
      src: RV('archer'),
      figure: 2,
      kind: 'infantry',
      main: 'red',
      hair: null,
      eyes: false,
    },
    mage_a: { src: P2('mage'), figure: 0, figures: 2, kind: 'mage', main: 'blue', hair: 'green' },
    mage_b: { src: P2('mage'), figure: 1, figures: 2, kind: 'mage', main: 'blue', hair: 'silver' },
    mage_e: { src: S('mage'), figure: 2, kind: 'mage', main: 'red', hair: null },
    cleric_a: { src: P2('cleric'), figure: 0, figures: 2, kind: 'mage', main: 'blue', hair: null },
    cleric_b: { src: P2('cleric'), figure: 1, figures: 2, kind: 'mage', main: 'blue', hair: 'red' },
    cleric_e: { src: S('cleric'), figure: 2, kind: 'mage', main: 'red', hair: null },
    cavalier_a: {
      src: P3('cavalier'),
      figure: 0,
      figures: 2,
      kind: 'mounted',
      main: 'blue',
      hair: 'black',
      armor: true,
      rects: HORSE,
    },
    cavalier_e: {
      src: S('cavalier'),
      figure: 2,
      kind: 'mounted',
      main: 'red',
      hair: null,
      armor: true,
      eyes: false,
      head: [0.3, 0.1, 0.5, 0.3],
      rects: HORSE,
    },
    pegasus_knight_a: {
      src: P3('pegasus-knight'),
      figure: 0,
      figures: 2,
      kind: 'flyer',
      main: 'blue',
      hair: 'black',
      armor: true,
      rects: PEGASUS,
    },
    pegasus_knight_e: {
      src: S('pegasus-knight'),
      figure: 2,
      kind: 'flyer',
      main: 'red',
      hair: null,
      armor: true,
      eyes: false,
      head: [0.45, 0.02, 0.62, 0.25],
      rects: PEGASUS,
    },
    // --- promotion line for the seeded recruits (original sheet: no later revision) --------
    swordmaster_a: {
      src: S('swordmaster'),
      figure: 0,
      kind: 'infantry',
      main: 'blue',
      hair: 'brown',
      head: [0.44, 0.0, 0.64, 0.2],
    },
    swordmaster_b: {
      src: S('swordmaster'),
      figure: 1,
      kind: 'infantry',
      main: 'blue',
      hair: 'red',
      head: [0.3, 0.0, 0.62, 0.24],
    },
    swordmaster_e: {
      src: S('swordmaster'),
      figure: 2,
      kind: 'infantry',
      main: 'red',
      hair: 'black',
    },
    // --- bosses (rebuilt art) --------------------------------------------------------------
    boss_blade_lord: {
      src: R('boss_blade_lord'),
      kind: 'boss',
      main: 'red',
      hair: 'black',
      armor: true,
    },
    boss_iron_wall: {
      src: R('boss_iron_wall'),
      kind: 'boss',
      main: 'red',
      hair: null,
      armor: true,
    },
    // --- earlier sources of the same units, kept for the source-comparison sheet -----------
    edric_rebuilt: { src: R('lord_edric'), kind: 'infantry', main: 'teal', hair: 'brown' },
    sera_rebuilt: { src: R('lord_sera'), kind: 'mage', main: 'purple', hair: 'red' },
    myrmidon_v1: { src: S('myrmidon'), figure: 0, kind: 'infantry', main: 'blue', hair: 'brown' },
    knight_v1: {
      src: S('knight'),
      figure: 2,
      kind: 'heavy',
      main: 'red',
      hair: null,
      armor: true,
      eyes: false,
    },
    knight_v1a: {
      src: S('knight'),
      figure: 0,
      kind: 'heavy',
      main: 'blue',
      hair: 'brown',
      armor: true,
    },
    pegasus_v1: {
      src: S('pegasus-knight'),
      figure: 0,
      kind: 'flyer',
      main: 'blue',
      hair: 'brown',
      armor: true,
      rects: PEGASUS,
    },
    cavalier_v1: {
      src: S('cavalier'),
      figure: 0,
      kind: 'mounted',
      main: 'blue',
      hair: 'brown',
      armor: true,
      rects: HORSE,
    },
    archer_v1: { src: S('archer'), figure: 0, kind: 'infantry', main: 'blue', hair: 'brown' },
  },
};

// --- full battlefield roster (2026-09-24: traced sprites are the default art) -------------
// Every class a unit can have on the battlefield gets a traced sprite. Generic classes
// read Player A / Player B / Enemy from the reviewed class sheets unless a later pass (or
// a candidate) already supplies that figure above; enemy-only creatures have one design.

// White horses keep their own coat under every faction and grade (same boxes as HORSE).
const WHITE_HORSE = HORSE.map((r) => ({ ...r, from: ['armor', 'linen', 'skin', 'metal'] }));

const PLAYER_A = { main: 'blue', hair: 'brown' };
const PLAYER_B = { main: 'blue', hair: 'red' };
// Enemy designs are hooded or helmeted: no hair mass, no stamped eyes on a visor.
const ENEMY = { main: 'red', hair: null, armor: true, eyes: false };

/**
 * Generic classes: [runtime key, sheet id, kind, overrides { all, a, b, e }].
 * Runtime key = class name lower-cased with underscores (TracedSprites.tracedKeyFor).
 */
export const GENERIC_CLASSES = [
  ['myrmidon', 'myrmidon', 'infantry'],
  // generated for the class added 2026-09-26 (tools/art/sprite-trace/gen-class-sheet.mjs)
  ['soldier', 'soldier', 'infantry'],
  ['mercenary', 'mercenary', 'infantry'],
  ['thief', 'thief', 'crouch'],
  ['fighter', 'fighter', 'infantry'],
  ['knight', 'knight', 'heavy'],
  ['archer', 'archer', 'infantry'],
  ['mage', 'mage', 'mage'],
  ['cleric', 'cleric', 'mage'],
  ['cavalier', 'cavalier', 'mounted', { all: { armor: true, rects: HORSE } }],
  ['pegasus_knight', 'pegasus-knight', 'flyer', { all: { armor: true, rects: PEGASUS } }],
  ['wyvern_rider', 'wyvern-rider', 'flyer', { all: { armor: true } }],
  ['dancer', 'dancer', 'infantry'],
  ['swordmaster', 'swordmaster', 'infantry'],
  ['general', 'general', 'heavy', { all: { armor: true }, a: { hair: null, eyes: false } }],
  ['warrior', 'warrior', 'infantry', { all: { armor: true } }],
  ['paladin', 'paladin', 'mounted', { all: { armor: true, rects: WHITE_HORSE } }],
  ['sniper', 'sniper', 'infantry'],
  ['sage', 'sage', 'mage'],
  ['bishop', 'bishop', 'mage'],
  // the blade lies across the cloak; a bent leg is the longer line otherwise
  ['assassin', 'assassin', 'infantry', { a: { weaponAt: [0.49, 0.64] }, b: { hair: 'blond' } }],
  ['bard', 'bard', 'infantry'],
  [
    'falcon_knight',
    'falcon-knight',
    'flyer',
    {
      all: { armor: true, rects: PEGASUS },
      // the lance lies level along the mount; the shape rules otherwise take a hind leg
      a: { weaponAt: [0.88, 0.66] },
      // the wing's upper feathers read as plate, which the empire paints in iron
      e: {
        rects: [...PEGASUS, { slot: 'mount', box: [0, 0, 0.4, 0.45], from: ['armor', 'metal'] }],
      },
    },
  ],
  ['wyvern_lord', 'wyvern-lord', 'flyer', { all: { armor: true } }],
  ['hero', 'hero', 'infantry', { all: { armor: true } }],
  ['duelist', 'duelist', 'infantry'],
  ['great_knight', 'great-knight', 'mounted', { all: { armor: true } }],
  ['berserker', 'berserker', 'infantry'],
  ['dark_knight', 'dark-knight', 'mounted', { all: { armor: true, rects: HORSE } }],
  ['bow_knight', 'bow-knight', 'mounted', { all: { rects: HORSE } }],
  ['warlock', 'warlock', 'mage'],
  ['battle_monk', 'battle-monk', 'infantry'],
  ['trickster', 'trickster', 'infantry'],
  ['hunter', 'hunter', 'infantry'],
];

/** Enemy-only creatures (one design each): [runtime key, sheet id, kind, recipe]. */
export const ENEMY_ONLY_CLASSES = [
  ['zombie', 'zombie', 'infantry', { main: 'red', hair: null, eyes: false }],
  ['revenant', 'revenant', 'infantry', { main: 'red', hair: null, armor: true, eyes: false }],
  // dragons are beasts, not riders: big on purpose, so the mounted kind's mass budget
  // (lib/place.mjs) leaves them at the height rule alone
  [
    'dragon',
    'dragon',
    'mounted',
    { main: 'red', hair: null, eyes: false, linen: false, mass: false },
  ],
  [
    'dragon_lord',
    'dragon-lord',
    'mounted',
    { main: 'red', hair: null, eyes: false, linen: false, mass: false },
  ],
  // Phase 3 (3I), enemy-only classes that ship later: sheets made by gen-class-sheet.mjs. The
  // Necromancer is a robed caster (the mage rig: tome raised): only the crimson lining and sash
  // are the faction area, the violet-black robe stays its own cloth (`sub`, ramp from its
  // pixels), the bone-white sash is linen. The Skeleton is bare bone: skull, ribs and limbs are
  // linen (never skin: the person ramps would turn the skull peach), only its rags are faction
  // crimson.
  [
    'necromancer',
    'necromancer',
    'mage',
    {
      main: 'red',
      hair: null,
      eyes: false,
      rects: [{ slot: 'sub', box: [0, 0, 1, 1], from: ['main'], where: 'violet' }],
    },
  ],
  [
    'skeleton',
    'skeleton',
    'infantry',
    {
      main: 'red',
      hair: null,
      eyes: false,
      rects: [
        { slot: 'linen', box: [0, 0, 1, 1], from: ['skin'] },
        // the dull red pinpoints in the sockets are socket (ink); left as faction cloth they
        // tint the bone ramp red and grow into the cheek: the skull is all bone
        { slot: 'ink', box: [0.1, 0, 0.62, 0.25], from: ['main'], where: 'red' },
        { slot: 'linen', box: [0.1, 0, 0.62, 0.25], from: ['main', 'skin'] },
      ],
    },
  ],
  // Act V "The Descent" (docs/specs/act-v-descent.md §5). The Circle Adept is the mage rig (the
  // tome held to the chest): its ash-grey surplice is its own cloth, only the squared crimson
  // mantle and stole are the faction area. The Hollowed is the levy soldier's rig (a lance held
  // slack): the crimson coat is the faction area, the slack ash-grey face and hands stay as drawn.
  ['circle_adept', 'circle-adept', 'mage', { main: 'red', hair: null, eyes: false }],
  [
    'hollowed',
    'hollowed',
    'infantry',
    {
      main: 'red',
      hair: null,
      eyes: false,
      // the spear's one-pixel shaft is painted leather brown; read as wood it survives the
      // reduction whole instead of breaking into dashes below the hand
      rects: [{ slot: 'wood', box: [0.78, 0, 1, 1], from: ['leather'] }],
    },
  ],
];

// Later player passes for figures the class table would otherwise read from `S`.
Object.assign(ROSTER.sources, {
  cavalier_b: {
    src: P3('cavalier'),
    figure: 1,
    figures: 2,
    kind: 'mounted',
    main: 'blue',
    hair: 'black',
    armor: true,
    rects: HORSE,
  },
  pegasus_knight_b: {
    src: P3('pegasus-knight'),
    figure: 1,
    figures: 2,
    kind: 'flyer',
    main: 'blue',
    hair: 'brown',
    armor: true,
    rects: PEGASUS,
  },
  wyvern_rider_a: {
    src: P3('wyvern-rider'),
    figure: 0,
    figures: 2,
    kind: 'flyer',
    main: 'blue',
    hair: 'black',
    armor: true,
  },
  wyvern_rider_b: {
    src: P3('wyvern-rider'),
    figure: 1,
    figures: 2,
    kind: 'flyer',
    main: 'blue',
    hair: 'black',
    armor: true,
  },
  dancer_a: {
    src: P3('dancer'),
    figure: 0,
    figures: 2,
    kind: 'infantry',
    main: 'blue',
    hair: 'black',
  },
  dancer_b: {
    src: P3('dancer'),
    figure: 1,
    figures: 2,
    kind: 'infantry',
    main: 'blue',
    hair: 'red',
  },
});

for (const [cls, sheet, kind, o = {}] of GENERIC_CLASSES) {
  const all = o.all || {};
  const add = (id, figure, recipe) => {
    ROSTER.sources[id] ||= { src: S(sheet), figure, kind, ...recipe };
  };
  add(`${cls}_a`, 0, { ...PLAYER_A, ...all, ...(o.a || {}) });
  add(`${cls}_b`, 1, { ...PLAYER_B, ...all, ...(o.b || {}) });
  add(`${cls}_e`, 2, { ...all, ...ENEMY, ...(o.e || {}) });
}
for (const [cls, sheet, kind, recipe] of ENEMY_ONLY_CLASSES)
  ROSTER.sources[`${cls}_e`] ||= { src: S(sheet), kind, ...recipe };

// --- person fits (2026-09-26): person-fits.mjs extends each player design's skin and
// hair to the whole figure (bare arms, a ponytail, a beard) so a person's colours land
// everywhere the design shows skin or hair.
// Every player design gets the default fit (skin and hair grown by colour) unless its
// entry says otherwise; enemy designs (hooded, helmeted) never wear a person.
for (const [cls] of GENERIC_CLASSES)
  for (const id of [`${cls}_a`, `${cls}_b`]) {
    const fit = PERSON_FITS[id] || PERSON_FITS.default;
    const e = ROSTER.sources[id];
    const { rects, faceRects, match, ...rest } = fit;
    // faceRects join the recipe overrides (before the face and its eyes are found)
    if (faceRects) e.rects = [...(e.rects || []), ...faceRects];
    if (rects) e.fitRects = [...(e.fitRects || []), ...rects];
    if (match) e.match = [...(e.match || []), ...match];
    Object.assign(e, rest);
  }
for (const id of Object.keys(PERSON_FITS))
  if (id !== 'default' && !ROSTER.sources[id]) throw new Error(`PERSON_FITS: unknown source ${id}`);

// --- lords: identity first (the portraits), then source priority ----------------------------
// The lord-class sheets were drawn as the named lords, but Voss and Cael there are young,
// bare-headed recruits while every portrait (and the rebuilt sprite) shows the bearded
// hooded ranger and the helmeted veteran, and the sheet Kira wears navy where her
// portrait wears plum, so those three keep the rebuilt art. `_s` = the class-sheet
// figure; both candidates are compared in docs/art-direction/sprites-v3/lord_sources.
Object.assign(ROSTER.sources, {
  edric_promoted_s: {
    src: S('great-lord'),
    figure: 0,
    figures: 2,
    kind: 'infantry',
    main: 'teal',
    hair: 'brown',
    armor: true,
  },
  sera_promoted: { src: R('lord_sera_promoted'), kind: 'mage', main: 'purple', hair: 'red' },
  sera_promoted_s: {
    src: S('light-priestess'),
    figure: 0,
    figures: 2,
    kind: 'mage',
    main: 'purple',
    hair: 'red',
  },
  kira_s: {
    src: S('tactician'),
    figure: 0,
    figures: 2,
    kind: 'mage',
    main: 'blue',
    hair: 'silver',
  },
  kira_promoted: { src: R('lord_kira_promoted'), kind: 'infantry', main: 'purple', hair: 'silver' },
  kira_promoted_s: {
    src: S('grandmaster'),
    figure: 0,
    figures: 2,
    kind: 'mage',
    main: 'blue',
    hair: 'silver',
  },
  voss: { src: R('lord_voss'), kind: 'infantry', main: 'green', hair: 'black', armor: true },
  voss_promoted: {
    src: R('lord_voss_promoted'),
    kind: 'infantry',
    main: 'green',
    hair: 'black',
    armor: true,
  },
  rowan: { src: R('lord_rowan'), kind: 'mounted', main: null, hair: 'red', rects: HORSE },
  rowan_s: {
    src: S('chevalier'),
    figure: 0,
    figures: 2,
    kind: 'mounted',
    main: 'blue',
    hair: 'red',
    armor: true,
    rects: HORSE,
  },
  rowan_promoted: {
    src: R('lord_rowan_promoted'),
    kind: 'mounted',
    main: null,
    hair: 'red',
    armor: true,
    rects: HORSE,
  },
  rowan_promoted_s: {
    src: S('holy-knight'),
    figure: 0,
    figures: 2,
    kind: 'mounted',
    main: 'blue',
    hair: 'red',
    armor: true,
    rects: HORSE,
  },
  astrid: {
    src: R('lord_astrid'),
    kind: 'flyer',
    main: 'blue',
    hair: 'silver',
    armor: true,
    rects: PEGASUS,
  },
  astrid_s: {
    src: S('sky-lancer'),
    figure: 0,
    figures: 2,
    kind: 'flyer',
    main: 'blue',
    hair: 'silver',
    armor: true,
    rects: PEGASUS,
  },
  astrid_promoted: {
    src: R('lord_astrid_promoted'),
    kind: 'flyer',
    main: 'blue',
    hair: 'silver',
    armor: true,
    rects: PEGASUS,
  },
  astrid_promoted_s: {
    src: S('seraph-knight'),
    figure: 0,
    figures: 2,
    kind: 'flyer',
    main: 'blue',
    hair: 'silver',
    armor: true,
    rects: PEGASUS,
  },
  cael: { src: R('lord_cael'), kind: 'infantry', main: 'red', hair: null, armor: true },
  cael_promoted: {
    src: R('lord_cael_promoted'),
    kind: 'infantry',
    main: 'red',
    hair: null,
    armor: true,
  },
});

// --- bosses (rebuilt art; the Entity from the revision pass) ---------------------------------
const BOSS = { kind: 'boss', main: 'red', armor: true };
Object.assign(ROSTER.sources, {
  boss_archmage: { src: R('boss_archmage'), ...BOSS, hair: 'silver', armor: false },
  boss_berserker_king: { src: R('boss_berserker_king'), ...BOSS, hair: 'red' },
  boss_dark_rider: {
    src: R('boss_dark_rider'),
    ...BOSS,
    kind: 'mounted',
    hair: null,
    eyes: false,
    rects: HORSE,
  },
  boss_iron_captain: {
    src: R('boss_iron_captain'),
    ...BOSS,
    kind: 'mounted',
    hair: null,
    rects: HORSE,
  },
  boss_knight_commander: {
    src: R('boss_knight_commander'),
    ...BOSS,
    kind: 'mounted',
    hair: null,
    rects: WHITE_HORSE,
  },
  boss_the_emperor: { src: R('boss_the_emperor'), ...BOSS, hair: 'blond' },
  boss_the_lieutenant: { src: R('boss_the_lieutenant'), ...BOSS, hair: 'black' },
  boss_warchief: { src: R('boss_warchief'), ...BOSS, hair: null },
  // The Iron Guardian (an enemy-only boss-tier class, a 2x2 body): a keeper of black iron
  // drawn by gen-class-sheet.mjs, traced on its own 2x2 placement (lib/place.mjs 'guardian').
  // Its blue-black plate is its own iron (`keep`): the imperial iron swap would grey it.
  iron_guardian_e: {
    src: S('iron-guardian'),
    kind: 'guardian',
    main: 'red',
    hair: null,
    armor: true,
    eyes: false,
    keep: ['armor'],
  },
  entity: {
    src: RV('entity'),
    figure: 0,
    figures: 1,
    kind: 'entity',
    main: 'purple',
    hair: null,
    eyes: false,
    linen: true,
  },
});

// --- map-size redraws (2026-09-25): `<id>_g` = the same unit from G at trace scale
// 0.55-0.9 instead of 0.1-0.45 (faces, straps and weapons survive as drawn). The recipe
// is the R/sheet recipe of the same unit; composition-specific boxes are re-fitted.
const GENERATED = {
  kira: {},
  kira_promoted: {},
  // his face is another drawing's (head-fits.mjs HEADS_FROM)
  voss: { hair: 'brown' },
  // the auto head box lands on the bow tip: box the head
  voss_promoted: { hair: 'brown', head: [0.36, 0.05, 0.66, 0.28] },
  cael: {},
  cael_promoted: {},
  sera_promoted: {},
  astrid: { rects: PEGASUS },
  astrid_promoted: { rects: PEGASUS },
  // R's picture is a twentieth taller than its grid (`aspect`)
  boss_iron_captain: {
    src: H4('boss_iron_captain'),
    rects: [...HORSE, ...FLAG_LANCE],
    aspect: 1.057,
  },
  // grey dapple horse, silver hair and the gold of his rank
  boss_knight_commander: {
    src: H4('boss_knight_commander'),
    rects: [...WHITE_HORSE, ...FLAG_LANCE],
    hair: 'silver',
    keep: ['trim'],
  },
  boss_dark_rider: { rects: HORSE },
  boss_iron_wall: {},
  // the full-size art with a katana in place of its basket-hilted sword
  boss_blade_lord: {
    src: H4('boss_blade_lord'),
    rects: KATANA,
    keep: ['trim', 'metal', 'armor', 'linen'],
  },
  // the Emperor's gold plate and crown are his; the empire's iron swap would grey them
  boss_the_emperor: { keep: ['trim', 'armor'] },
  boss_the_lieutenant: {
    src: H4('boss_the_lieutenant'),
    rects: RED_BLADE,
    keep: ['metal', 'armor', 'linen'],
  },
  // drawn after his portrait: no beard, a grey face, a plum robe with patterned bands, and
  // a little over the height of other mages (he stood 80 px where most bosses stand 70)
  boss_archmage: {
    src: H2('boss_archmage'),
    main: 'purple',
    keep: ['trim', 'metal', 'armor', 'linen'],
  },
  boss_warchief: {},
  boss_berserker_king: {},
};
for (const [id, fit] of Object.entries(GENERATED)) {
  // lords whose rebuilt entry is named after the lord (kira) or the class sheet (_s)
  const base = ROSTER.sources[id] || ROSTER.sources[`${id}_s`];
  const { figure: _f, figures: _n, head: _h, rects: _r, ...recipe } = base;
  ROSTER.sources[`${id}_g`] = { ...recipe, src: G(id), ...fit };
}

// Voss's face, drawn from his portraits at one source pixel per sprite pixel; only the head is worn
ROSTER.sources.voss_face = { ...ROSTER.sources.voss, src: H2('voss'), exact: true, hair: 'brown' };

/** Named lords: [name, base source, promoted source, why]. */
export const LORDS = [
  [
    'edric',
    'edric',
    'edric_promoted_s',
    '09-22 candidate; Great Lord sheet (rebuilt+ is not a grid)',
  ],
  ['sera', 'sera', 'sera_promoted_g', '09-22 candidate; map-size redraw of the Light Priestess'],
  ['kira', 'kira_g', 'kira_promoted_g', 'map-size redraws of the rebuilt plum-coated tactician'],
  ['voss', 'voss_g', 'voss_promoted_g', 'map-size redraws, the face drawn from his portraits'],
  ['rowan', 'rowan_s', 'rowan_promoted_s', 'class sheets: same ginger cavalier, faces survive'],
  ['astrid', 'astrid_g', 'astrid_promoted_g', 'map-size redraws: pale-haired rider, lance level'],
  ['cael', 'cael_g', 'cael_promoted_g', 'map-size redraws of the helmeted veteran'],
];

// --- lord outfits (the Wardrobe, docs/specs/lord-outfits.md) ---------------------------------
// `<lord>[_promoted]__<outfit>` = the lord's map sprite in an outfit, drawn at map size from
// the lord's own sprite (tools/art/lord-outfits/sprites.mjs). The recipe is the lord's own
// source's; the cloth family follows the outfit. A tier with no chosen source yet is not
// baked, and the game falls back to the lord's own figure (ui/TracedSprites.tracedKeyFor).
const O = (name) => `docs/art/sprite-candidates-2026-10-27/sources/${name}.png`;
// Edric is his own sprite in the outfit's colours (recolours.mjs), so he keeps his age and build (owner,
// 2026-12-29: the generated one "looks younger and skinnier - maybe too much of each").
const OWN_SPRITE = {
  edric__ashen_crown: { ...ROSTER.sources.edric, recolourOf: 'edric' },
  edric_promoted__ashen_crown: {
    ...ROSTER.sources.edric_promoted_s,
    recolourOf: 'edric_promoted_s',
  },
};
const OUTFIT_FITS = {
  edric__ashen_crown: {},
  kira__field_marshal: { main: 'red' },
  voss__winter_ranger: { main: null, hair: 'brown' },
  sera__hollow_sun_vestments: { main: null },
  rowan__black_banner: { main: null },
  astrid__storm_rider: {
    main: 'blue',
    // the far wing's edge beside the hair, then the lance's bare shaft beyond the horse's neck
    rects: [
      ...PEGASUS,
      { slot: 'mount', box: [0.565, 0, 0.75, 0.3], from: ['metal', 'armor', 'linen', 'sub'] },
      { slot: 'metal', box: [0.716, 0.58, 0.86, 0.69], from: ['mount', 'sub', 'main'] },
    ],
  },
  cael__old_guard: { main: 'green' },
};
export const LORD_OUTFIT_SPRITES = [];
for (const [lord, base, promoted] of LORDS)
  for (const [tier, source] of [
    ['', base],
    ['_promoted', promoted],
  ])
    for (const fitKey of Object.keys(OUTFIT_FITS).filter((k) => k.startsWith(`${lord}__`))) {
      const outfit = fitKey.slice(lord.length + 2);
      const id = `${lord}${tier}__${outfit}`;
      if (!existsSync(O(id))) continue;
      const { figure: _f, figures: _n, head: _h, rects, ...recipe } = ROSTER.sources[source];
      const mounted = recipe.kind === 'mounted' || recipe.kind === 'flyer';
      ROSTER.sources[id] = {
        ...recipe,
        ...(mounted && rects ? { rects } : {}),
        ...OUTFIT_FITS[fitKey],
        src: O(id),
        ...OWN_SPRITE[id],
        // the lord's own weapon and attack pose (poseFor)
        poseFrom: source,
      };
      LORD_OUTFIT_SPRITES.push({ key: `lord_${id}`, source: id });
    }

// --- the Lieutenant's hooded soldiers (docs/specs/hooded-soldiers.md) -------------------------
// `enemy_<class>__hood` (and `-corrupt`): the opening film's soldiers, eight classes. Drawn violet
// on violet so plate, hood and horse part cleanly; the plate then takes the empire's iron (a
// violet plate reads as a corrupted unit) and the hood keeps its own plum (lib/hood.mjs).
const HOOD_PLATE = {
  slot: 'armor',
  box: [0, 0, 1, 1],
  from: ['main', 'sub', 'leather', 'accent', 'skin'],
  where: 'lilac',
};
const HOOD_CLOTH = {
  slot: 'sub',
  box: [0, 0, 1, 1],
  from: ['main', 'skin', 'leather', 'accent'],
  where: 'plum',
};
const HOOD_HORSE = [
  { slot: 'mount', box: [0, 0.5, 1, 1], from: ['leather', 'sub', 'skin', 'hair'] },
  { slot: 'mount', box: [0.7, 0.25, 1, 0.55], from: ['leather', 'sub', 'skin', 'hair'] },
  { slot: 'mount', box: [0, 0.6, 1, 1], from: ['main', 'sub', 'leather', 'skin'], where: 'dark' },
];
export const HOODED_SOLDIERS = [
  ['soldier', 'infantry'],
  ['swordmaster', 'infantry'],
  ['hero', 'infantry'],
  ['general', 'heavy'],
  ['paladin', 'mounted'],
  ['warrior', 'infantry'],
  ['sniper', 'infantry'],
  ['sage', 'mage'],
];
for (const [cls, kind] of HOODED_SOLDIERS)
  ROSTER.sources[`hood_${cls}`] = {
    src: `docs/art/sprite-candidates-2026-12-27/sources/hood_${cls}.png`,
    kind,
    main: 'red',
    hair: null,
    armor: true,
    eyes: false,
    rects: [HOOD_PLATE, ...(kind === 'mounted' ? HOOD_HORSE : []), HOOD_CLOTH],
    hooded: true,
    poseFrom: `${cls}_e`,
  };

// --- size (size-fits.mjs) ---------------------------------------------------------------------
for (const [id, scale] of Object.entries(SIZE_FITS)) ROSTER.sources[id].scale = scale;

/** Named bosses (enemies.json bosses): runtime key boss_<name> -> source. */
export const BOSSES = {
  boss_iron_captain: 'boss_iron_captain_g',
  boss_warchief: 'boss_warchief_g',
  boss_knight_commander: 'boss_knight_commander_g',
  boss_archmage: 'boss_archmage_g',
  boss_dark_rider: 'boss_dark_rider_g',
  boss_blade_lord: 'boss_blade_lord_g',
  boss_iron_wall: 'boss_iron_wall_g',
  boss_berserker_king: 'boss_berserker_king_g',
  boss_the_emperor: 'boss_the_emperor_g',
  boss_the_lieutenant: 'boss_the_lieutenant_g',
  boss_the_entity: 'entity',
};

/**
 * Portrait people on the map (2026-09-26): a generic player unit's sprite is the person
 * its portrait shows. Every class bakes one sprite per person of its portrait pool
 * (src/data/portraitVariants.json `classes`), keyed `<class>-<person>`, with that
 * person's skin and hair (tools/art/portrait-variants/catalog.mjs `sprite`) on the
 * design of their gender. The runtime resolves the person through the same function as
 * the portrait (src/engine/PortraitVariants.js displayedPerson), so the two cannot
 * disagree, including after a reclass.
 */
export const PORTRAIT_VARIANTS = JSON.parse(
  readFileSync(new URL('../../../src/data/portraitVariants.json', import.meta.url), 'utf8'),
);

/** person id -> { person, gender, skin, hair, bald } (the catalog, one place). */
export const PEOPLE = Object.fromEntries(
  Object.values(LINES).flatMap((line) =>
    Object.entries(line.people).map(([person, p]) => [
      person,
      { person, gender: p.g, skin: p.sprite.skin, hair: p.sprite.hair, bald: !!p.sprite.bald },
    ]),
  ),
);

/**
 * Which reviewed player design (A / B) is drawn as a man and which as a woman. The
 * class-sheet prompts (docs/art/class-sprite-review-2026-09-22 catalogs) put the man
 * left (A) and the woman centre (B) everywhere but the player-set-3 Pegasus Knight
 * (A a woman, B a bearded man). The General's A wears a closed helm (no face at all).
 */
export const DESIGN_GENDER = {
  default: { m: 'a', f: 'b' },
  pegasus_knight: { m: 'b', f: 'a' },
};

export const designFor = (cls, gender) =>
  (DESIGN_GENDER[cls] || DESIGN_GENDER.default)[gender === 'f' ? 'f' : 'm'];

/** The people a class bakes (its portrait pool), by runtime class key. */
export function peopleForClass(cls) {
  const name = Object.keys(PORTRAIT_VARIANTS.classes).find(
    (c) => c.toLowerCase().replace(/ /g, '_') === cls,
  );
  return name ? PORTRAIT_VARIANTS.classes[name] : [];
}

/** Bake entry of one person in one class (promotion adds the gold circlet). */
export function personEntry(cls, person, faction = 'player') {
  const who = PEOPLE[person];
  if (!who) throw new Error(`Unknown portrait person: ${person}`);
  const design = designFor(cls, who.gender);
  const promoted = PROMOTED_CLASSES.has(cls);
  const colours = { hair: who.hair, skin: who.skin, bald: who.bald };
  return {
    key: faction === 'npc' ? `npc_${cls}-${person}` : `${cls}-${person}`,
    source: `${cls}_${design}`,
    faction,
    identity: promoted ? { ...colours, accent: 'gold', band: true } : colours,
    // recorded in the runtime manifest (tests hold it to the catalog)
    person: {
      id: person,
      g: who.gender,
      skin: who.skin,
      hair: who.hair,
      ...(who.bald ? { bald: true } : {}),
      design,
    },
  };
}

/** Promoted-tier classes (data/classes.json), by runtime key. */
export const PROMOTED_CLASSES = new Set(
  JSON.parse(readFileSync(new URL('../../../data/classes.json', import.meta.url), 'utf8'))
    .filter((c) => c.tier === 'promoted')
    .map((c) => c.name.toLowerCase().replace(/ /g, '_')),
);

/** Every runtime texture: { key, source, faction, keepMain, corrupt, identity }. */
export function bakeEntries() {
  const out = [];
  out.push({
    key: 'special_old_knight',
    source: 'special_old_knight',
    faction: 'player',
    keepMain: true,
  });
  for (const [name, base, promoted] of LORDS) {
    out.push({ key: `lord_${name}`, source: base, faction: 'player', keepMain: true });
    out.push({ key: `lord_${name}_promoted`, source: promoted, faction: 'player', keepMain: true });
  }
  for (const { key, source } of LORD_OUTFIT_SPRITES)
    out.push({ key, source, faction: 'player', keepMain: true });
  for (const [cls] of GENERIC_CLASSES) {
    // one sprite per portrait person of the class (promotion keeps the person and adds
    // the gold circlet)
    for (const person of peopleForClass(cls)) out.push(personEntry(cls, person));
    out.push({ key: `enemy_${cls}`, source: `${cls}_e`, faction: 'enemy' });
    out.push({
      key: `enemy_${cls}-corrupt`,
      source: `${cls}_e`,
      faction: 'corrupted',
      corrupt: true,
    });
    out.push({ key: `npc_${cls}`, source: `${cls}_a`, faction: 'npc' });
  }
  for (const [cls] of ENEMY_ONLY_CLASSES) {
    // the plain `<cls>` texture is only the traced-sprite key table's complete set (a class
    // the player can never hold: UnitManager forbids a reclass into an enemy-only class,
    // and recruits, event joins and boss recruits never draw one)
    out.push({ key: cls, source: `${cls}_e`, faction: 'player' });
    out.push({ key: `enemy_${cls}`, source: `${cls}_e`, faction: 'enemy' });
    out.push({
      key: `enemy_${cls}-corrupt`,
      source: `${cls}_e`,
      faction: 'corrupted',
      corrupt: true,
    });
  }
  for (const [cls] of HOODED_SOLDIERS) {
    const source = `hood_${cls}`;
    out.push({ key: `enemy_${cls}__hood`, source, faction: 'enemy', keepMain: true });
    out.push({
      key: `enemy_${cls}__hood-corrupt`,
      source,
      faction: 'corrupted',
      keepMain: true,
      corrupt: true,
    });
  }
  // The Iron Guardian: the enemy and the corrupted (affixed) enemy; no player key (a
  // boss-tier class no unit of the army can hold)
  out.push({ key: 'enemy_iron_guardian', source: 'iron_guardian_e', faction: 'enemy' });
  out.push({
    key: 'enemy_iron_guardian-corrupt',
    source: 'iron_guardian_e',
    faction: 'corrupted',
    corrupt: true,
  });
  // The Entity keeps its own colours (it is not an imperial soldier)
  out.push({ key: 'enemy_entity', source: 'entity', faction: null });
  for (const [key, source] of Object.entries(BOSSES))
    out.push(
      source === 'entity'
        ? { key, source, faction: null }
        : { key, source, faction: 'enemy', keepMain: true },
    );
  return out;
}

/** Review helper: a runtime key, or a plain class key (design A, player faction). */
export function reviewEntry(key, entries) {
  return (
    entries.find((e) => e.key === key) ||
    (ROSTER.sources[`${key}_a`] ? { key, source: `${key}_a`, faction: 'player' } : null)
  );
}

// --- attack poses: the weapon each design is drawn holding ---------------------------------
// (the drawn weapon, not the class's first proficiency: the reviewed Dark Knight and
// Great Knight hold swords, the Battle Monk an axe, the Hunter a sword with the bow slung)
const POSE_BY_CLASS = {
  myrmidon: 'sword',
  soldier: 'lance',
  mercenary: 'sword',
  // daggers and a dance read as a lunge at map size
  thief: 'none',
  fighter: 'axe',
  knight: 'lance',
  archer: 'bow',
  mage: 'tome',
  cleric: 'staff',
  cavalier: 'lance',
  pegasus_knight: 'lance',
  wyvern_rider: 'lance',
  dancer: 'none',
  swordmaster: 'sword',
  general: 'lance',
  warrior: 'axe',
  paladin: 'lance',
  sniper: 'bow',
  sage: 'tome',
  bishop: 'staff',
  assassin: 'sword',
  bard: 'tome',
  falcon_knight: 'lance',
  wyvern_lord: 'lance',
  hero: 'sword',
  duelist: 'sword',
  great_knight: 'sword',
  berserker: 'axe',
  dark_knight: 'sword',
  bow_knight: 'bow',
  warlock: 'tome',
  battle_monk: 'axe',
  trickster: 'sword',
  hunter: 'sword',
  zombie: 'axe',
  revenant: 'sword',
  necromancer: 'tome',
  skeleton: 'sword',
  circle_adept: 'tome',
  hollowed: 'lance',
  // the Guardian's maul (Axes): the attack pose swings it
  iron_guardian: 'axe',
  dragon: 'breath',
  dragon_lord: 'breath',
};
const POSE_BY_SOURCE = {
  edric: 'sword',
  edric_promoted: 'sword',
  edric_promoted_s: 'sword',
  sera: 'staff',
  sera_promoted: 'staff',
  sera_promoted_s: 'staff',
  kira: 'tome',
  kira_s: 'tome',
  kira_promoted: 'tome',
  kira_promoted_s: 'tome',
  voss: 'sword',
  voss_promoted: 'sword',
  rowan: 'lance',
  rowan_s: 'lance',
  rowan_promoted: 'staff',
  rowan_promoted_s: 'lance',
  astrid: 'lance',
  // the class-sheet sky lancer shows no clear lance at map size (the cape is the only
  // long line): she lunges
  astrid_s: 'none',
  astrid_promoted: 'lance',
  astrid_promoted_s: 'lance',
  cael: 'axe',
  cael_promoted: 'axe',
  boss_archmage: 'tome',
  boss_berserker_king: 'axe',
  boss_blade_lord: 'sword',
  boss_dark_rider: 'lance',
  boss_iron_captain: 'lance',
  boss_iron_wall: 'lance',
  boss_knight_commander: 'lance',
  boss_the_emperor: 'lance',
  boss_the_lieutenant: 'sword',
  boss_warchief: 'axe',
  entity: 'none',
};

/** The attack pose of a roster source (sword, lance, axe, bow, tome, staff, breath, none). */
export function poseFor(sourceId) {
  const e = ROSTER.sources[sourceId];
  if (e?.pose) return e.pose;
  if (e?.poseFrom) return poseFor(e.poseFrom);
  if (POSE_BY_SOURCE[sourceId]) return POSE_BY_SOURCE[sourceId];
  // a map-size redraw holds the same weapon as the unit it redraws
  if (sourceId.endsWith('_g')) return poseFor(sourceId.slice(0, -2));
  const cls = sourceId.replace(/_(a|b|e|v1a?|rebuilt)$/, '');
  return POSE_BY_CLASS[cls] || 'none';
}
