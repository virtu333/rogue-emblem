// Where each recruit design's face is, by hand (2026-12-29). The tracer finds a face by its
// colours and took a hand, a spear head or a breastplate for one in a dozen of these drawings;
// a recruit's hair and skin are read from the face (lib/person.mjs), so it has to be right.
// Boxes are [x0, y0, x1, y1] in the 128 px picture's pixels before it is sized for the map
// (size-fits.mjs), x1 and y1 excluded:
//   face       the bare face and neck
//   skin       more bare skin the tracer files as something else (hands, arms)
//   hair       hair it files as something else
//   clothed    gloves, belts and cloth it files as skin or hair
//   brow       the row under a circlet, where the first row of the face is not it
//   hatted     the hair is under a helmet or a coif: nothing here is hair
// Checked by eye with tools/art/sprite-trace/dev/person-marks-sheet.mjs. Pure data.
export const PERSON_MARKS = {
  archer_a: { face: [58, 24, 67, 33], hair: [[53, 16, 71, 28]] },
  archer_b: { face: [63, 25, 70, 36] },
  assassin_a: { face: [73, 28, 81, 34], brow: 29 },
  assassin_b: { face: [68, 31, 75, 37], hair: [[55, 20, 80, 39]] },
  bard_a: { face: [63, 29, 74, 35], brow: 29 },
  bard_b: { face: [65, 27, 71, 36] },
  battle_monk_a: { face: [62, 32, 71, 40], brow: 32 },
  battle_monk_b: { face: [65, 33, 71, 41] },
  berserker_a: { face: [57, 29, 67, 37] },
  berserker_b: { face: [58, 31, 66, 43] },
  bishop_a: { face: [62, 45, 67, 49] },
  bishop_b: { face: [61, 45, 65, 49] },
  bow_knight_a: { face: [62, 20, 70, 27] },
  bow_knight_b: { face: [60, 15, 66, 23] },
  cavalier_a: { face: [60, 22, 67, 29] },
  cavalier_b: { face: [60, 21, 67, 30] },
  cleric_a: { face: [61, 34, 69, 42], hair: [[60, 26, 70, 34]] },
  cleric_b: { face: [58, 31, 68, 41] },
  dancer_a: { face: [60, 28, 70, 38] },
  dancer_b: {
    face: [61, 27, 68, 40],
    hair: [
      [50, 29, 61, 38],
      [68, 27, 73, 37],
    ],
  },
  dark_knight_a: { face: [60, 26, 66, 30], brow: 26 },
  dark_knight_b: { face: [62, 22, 70, 28] },
  duelist_a: { face: [67, 35, 75, 42], hair: [[63, 26, 81, 35]], brow: 34 },
  duelist_b: { face: [69, 34, 75, 41] },
  falcon_knight_a: { face: [64, 27, 70, 32], brow: 27 },
  falcon_knight_b: { face: [67, 26, 72, 32] },
  fighter_a: { face: [52, 25, 62, 42] },
  fighter_b: { face: [50, 26, 62, 36] },
  // a closed helm: nobody's face
  general_a: {},
  general_b: {},
  great_knight_a: { face: [64, 25, 71, 31] },
  great_knight_b: { face: [65, 25, 71, 31] },
  hero_a: { face: [64, 33, 73, 41] },
  hero_b: { face: [68, 30, 76, 43] },
  hunter_a: { face: [66, 29, 72, 37], brow: 28 },
  hunter_b: { face: [64, 29, 74, 39] },
  knight_a: { face: [61, 31, 71, 40], hatted: true },
  knight_b: { face: [61, 31, 70, 40], hair: [[54, 32, 61, 40]] },
  mage_a: { face: [59, 38, 67, 46] },
  mage_b: { face: [58, 36, 65, 47] },
  mercenary_a: { face: [60, 29, 71, 40] },
  mercenary_b: {
    face: [63, 30, 72, 41],
    clothed: [
      [43, 34, 56, 53],
      [58, 53, 75, 58],
      [75, 51, 88, 69],
    ],
  },
  myrmidon_a: { face: [61, 29, 69, 40] },
  myrmidon_b: { face: [60, 32, 69, 42] },
  paladin_a: { face: [56, 26, 60, 30] },
  paladin_b: { face: [57, 26, 63, 31] },
  pegasus_knight_a: { face: [61, 25, 68, 32] },
  pegasus_knight_b: { face: [63, 25, 70, 32] },
  sage_a: { face: [61, 33, 70, 40] },
  sage_b: { face: [62, 29, 70, 37] },
  sniper_a: { face: [61, 25, 71, 34] },
  sniper_b: { face: [61, 24, 71, 34], hair: [[39, 37, 50, 52]] },
  soldier_a: { face: [59, 33, 69, 41] },
  soldier_b: { face: [61, 35, 66, 41], hair: [[46, 34, 71, 45]] },
  swordmaster_a: { face: [68, 29, 76, 38] },
  swordmaster_b: { face: [65, 28, 74, 37] },
  thief_a: { face: [67, 45, 77, 56] },
  thief_b: { face: [67, 44, 79, 57] },
  trickster_a: { face: [67, 27, 78, 37] },
  trickster_b: { face: [67, 28, 75, 40] },
  warlock_a: { face: [57, 29, 67, 39] },
  warlock_b: { face: [60, 31, 66, 39] },
  warrior_a: { face: [57, 28, 66, 37] },
  warrior_b: { face: [56, 28, 65, 40] },
  wyvern_lord_a: { face: [64, 30, 69, 34] },
  wyvern_lord_b: { face: [63, 29, 69, 35] },
  wyvern_rider_a: { face: [59, 26, 70, 33] },
  wyvern_rider_b: { face: [62, 26, 69, 34] },
};
