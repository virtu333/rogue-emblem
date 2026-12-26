// Weapons marked by hand, for the drawings whose weapon the shape rules (lib/motion.mjs
// weaponOf) misread: a blade drawn in the coat's own colours, a haft that runs behind the
// body, a bow whose curve breaks the line. Texture px of the 96 px cell; `lib/rig.mjs`
// markedWeapon says how a mark selects pixels.
//
//   grip, tip   the hand and the business end
//   width       half-width of the band taken along `from` (else grip) -> tip, default 1.2
//   path        a curve instead of that line (a bow): points the band follows
//   box, not    boxes [x0, y0, x1, y1] added and left out
//   wood        boxes where a haft was traced in the horse's, hair's or skin's colours, which
//               a mark never takes otherwise
//   bare        px from the grip that the drawing hides (a blade behind a head)
//   gone        boxes of the weapon that a swing leaves behind and must not draw: the far end
//               of a haft held in two hands, which would sweep out of the other side
//   false       nothing in the drawing to swing: the body strikes on its own
const line = (grip, tip, width = 1.6, more = {}) => ({ grip, tip, width, ...more });

export const WEAPON_MARKS = {
  // --- lords
  edric: line([33, 45], [25, 56], 2.2, { from: [32, 47] }),
  rowan_promoted_s: line([49, 36], [77, 55], 1.6, {
    from: [46, 33],
    box: [
      [64, 43, 68, 48],
      [68, 45, 72, 50],
      [71, 47, 75, 53],
      [74, 50, 78, 56],
    ],
    wood: [[67, 47, 79, 57]],
  }),
  rowan_promoted__black_banner: line([46, 33], [78, 54], 1.6, {
    box: [
      [65, 42, 69, 47],
      [68, 44, 72, 49],
      [71, 46, 75, 51],
      [74, 48, 78, 55],
    ],
    wood: [[67, 47, 79, 56]],
  }),
  rowan__black_banner: false,
  astrid_g: line([60, 45], [73, 50], 1.6, { from: [58, 44] }),
  astrid__storm_rider: line([61, 46], [76, 52], 1.6, { from: [58, 44] }),
  cael_g: line([57, 45], [70, 56], 1.5, {
    from: [56, 45],
    to: [68, 51],
    box: [[61, 46, 75, 60]],
    gone: [[21, 36, 31, 43]],
  }),
  cael_promoted_g: line([56, 47], [62, 58], 1.5, {
    to: [61, 52],
    box: [[58, 49, 67, 61]],
    gone: [[30, 15, 37, 25]],
  }),
  cael__old_guard: line([61, 47], [68, 57], 1.5, {
    to: [66, 50],
    box: [[62, 45, 75, 59]],
    gone: [[21, 36, 31, 42]],
  }),
  cael_promoted__old_guard: false,
  edric__ashen_crown: line([47, 51], [64, 62], 1.3),
  voss__winter_ranger: false,
  voss_promoted__winter_ranger: false,
  kira_g: false,
  kira_promoted_g: false,
  kira__field_marshal: false,
  kira_promoted__field_marshal: false,
  // --- foot
  soldier_a: line([36, 43], [33, 17], 1.4, {
    from: [38, 62],
    box: [[31, 15, 36, 27]],
    not: [[40, 48, 60, 66]],
  }),
  soldier_b: line([35, 42], [33, 17], 2.1, {
    from: [37, 62],
    box: [[31, 15, 36, 27]],
    not: [
      [38, 28, 60, 60],
      [40, 60, 60, 66],
    ],
  }),
  soldier_e: line([35, 43], [32, 13], 1.4, {
    from: [38, 61],
    box: [[29, 12, 35, 25]],
    not: [[40, 48, 60, 66]],
  }),
  mercenary_a: line([37, 28], [69, 14], 3.2, { from: [54, 20], box: [[54, 13, 70, 23]], bare: 20 }),
  mercenary_b: line([37, 29], [68, 15], 3.2, { from: [54, 21], box: [[53, 13, 69, 24]], bare: 20 }),
  mercenary_e: line([36, 29], [66, 16], 3.2, { from: [53, 21], bare: 18 }),
  fighter_a: line([57, 42], [67, 31], 1.5, { to: [63, 39], box: [[61, 31, 75, 51]] }),
  fighter_b: line([57, 43], [67, 32], 1.5, { to: [63, 39], box: [[61, 30, 77, 51]] }),
  fighter_e: line([58, 39], [66, 29], 1.5, { to: [63, 36], box: [[61, 28, 75, 50]] }),
  berserker_a: line([58, 45], [68, 55], 1.5, { to: [64, 49], box: [[61, 40, 76, 64]] }),
  berserker_b: line([57, 44], [67, 54], 1.5, { to: [63, 48], box: [[60, 41, 75, 64]] }),
  berserker_e: line([56, 45], [67, 54], 1.5, { to: [63, 50], box: [[60, 41, 75, 65]] }),
  warrior_a: line([58, 41], [68, 30], 1.5, { to: [65, 33], box: [[62, 27, 75, 45]] }),
  warrior_b: line([58, 41], [68, 30], 1.5, { to: [65, 33], box: [[62, 27, 75, 45]] }),
  warrior_e: line([60, 41], [70, 30], 1.5, { to: [67, 33], box: [[64, 28, 76, 47]] }),
  battle_monk_b: line([37, 42], [31, 51], 1.4, {
    from: [39, 39],
    to: [33, 47],
    box: [[26, 43, 36, 57]],
    gone: [
      [56, 14, 66, 27],
      [60, 22, 68, 35],
    ],
  }),
  battle_monk_a: line([37, 42], [31, 51], 1.4, {
    from: [40, 38],
    to: [33, 47],
    box: [[26, 43, 35, 58]],
    gone: [[57, 14, 66, 28]],
  }),
  battle_monk_e: line([36, 42], [31, 51], 1.4, {
    from: [39, 38],
    to: [33, 47],
    box: [[26, 43, 34, 58]],
    gone: [
      [58, 14, 68, 26],
      [62, 25, 68, 33],
    ],
  }),
  zombie_e: line([59, 46], [68, 37], 1.5, {
    from: [60, 45],
    to: [64, 42],
    box: [[60, 37, 74, 55]],
  }),
  revenant_e: line([62, 47], [79, 57], 2.9, { from: [64, 49] }),
  hollowed_e: line([59, 37], [60, 17], 1.9, {
    from: [57, 63],
    box: [[58, 15, 62, 27]],
    not: [[40, 15, 55, 66]],
    wood: [
      [57, 15, 62, 34],
      [55, 40, 60, 66],
    ],
  }),
  knight_a: line([37, 38], [35, 13], 1.5, {
    from: [38, 50],
    box: [
      [33, 12, 37, 23],
      [29, 22, 36, 34],
    ],
  }),
  knight_b: line([37, 37], [35, 13], 1.5, {
    from: [38, 50],
    box: [
      [33, 12, 37, 23],
      [29, 21, 36, 34],
    ],
  }),
  hero_a: line([35, 41], [20, 57], 2.6, { from: [33, 43] }),
  hero_b: line([39, 44], [25, 59], 2.6, { from: [37, 46] }),
  skeleton_e: line([55, 43], [69, 29], 2.2, { from: [58, 40] }),
  general_b: line([36, 43], [35, 13], 1.4, {
    from: [37, 46],
    box: [
      [33, 12, 37, 23],
      [29, 23, 34, 38],
    ],
  }),
  hunter_a: line([33, 48], [26, 58]),
  hunter_b: line([36, 47], [28, 57]),
  hunter_e: line([32, 46], [25, 56]),
  assassin_b: line([64, 44], [72, 51], 1.5),
  mage_b: false,
  archer_a: bow(
    [62, 40],
    [
      [68, 18],
      [65, 25],
      [67, 30],
      [66, 34],
      [63, 39],
      [61, 44],
      [58, 50],
    ],
  ),
  archer_b: bow(
    [64, 40],
    [
      [69, 18],
      [68, 22],
      [69, 29],
      [68, 33],
      [65, 40],
      [63, 44],
      [61, 49],
    ],
  ),
  archer_e: bow(
    [65, 38],
    [
      [69, 21],
      [67, 26],
      [68, 32],
      [65, 38],
      [63, 43],
      [60, 48],
    ],
  ),
  sniper_a: bow(
    [65, 40],
    [
      [70, 19],
      [67, 22],
      [69, 29],
      [68, 33],
      [65, 38],
      [63, 46],
      [62, 49],
    ],
  ),
  sniper_b: bow(
    [63, 40],
    [
      [67, 19],
      [65, 21],
      [67, 29],
      [66, 33],
      [64, 38],
      [62, 44],
      [61, 48],
    ],
  ),
  sniper_e: bow(
    [66, 40],
    [
      [70, 21],
      [69, 24],
      [70, 31],
      [68, 37],
      [65, 46],
      [63, 50],
    ],
  ),
  // --- mounted
  wyvern_rider_e: false,
  paladin_e: line([54, 31], [51, 6], 1.4, {
    box: [
      [49, 5, 53, 15],
      [51, 14, 60, 21],
      [57, 19, 64, 25],
    ],
    wood: [[49, 5, 57, 30]],
  }),
  falcon_knight_e: line([51, 39], [75, 52], 1.5, { from: [50, 38] }),
  dark_knight_e: line([62, 45], [72, 51], 1.5),
  // --- bosses
  boss_iron_captain_g: line([52, 28], [64, 7], 1.8, {
    from: [51, 29],
    to: [60, 14],
    box: [
      [42, 5, 66, 12],
      [47, 12, 62, 15],
    ],
  }),
  boss_iron_wall_g: line([31, 36], [29, 9], 1.2, { from: [32, 60], box: [[27, 8, 33, 20]] }),
  boss_the_emperor_g: line([33, 38], [33, 14], 1.3, { from: [33, 62], box: [[30, 13, 36, 27]] }),
  boss_warchief_g: false,
  boss_knight_commander_g: line([54, 26], [54, 6], 1.2, { box: [[55, 9, 61, 24]] }),
  boss_archmage_g: line([62, 39], [66, 30], 0.5, { box: [[58, 26, 72, 38]] }),
  boss_the_lieutenant_g: line([48, 42], [71, 59], 2.4, { from: [50, 44] }),
};

/** Where a spell leaves the body, for the drawings whose foremost hand is not the one casting. */
export const CAST_MARKS = {
  kira_promoted_g: [67, 25],
  mage_b: [63, 33],
  mage_e: [64, 28],
  sage_a: [63, 27],
  sage_b: [62, 29],
  sage_e: [63, 29],
  warlock_a: [63, 26],
  warlock_b: [62, 28],
  warlock_e: [61, 27],
  necromancer_e: [58, 32],
  boss_archmage_g: [65, 30],
};

function bow(grip, path) {
  return { grip, tip: path[0], path, width: 1.7 };
}
