// Weapons marked by hand, for the drawings whose weapon the shape rules (lib/motion.mjs
// weaponOf) misread: a blade drawn in the coat's own colours, a haft that runs behind the
// body, a bow whose curve breaks the line. Texture px of the 128 px cell; `lib/rig.mjs`
// markedWeapon says how a mark selects pixels.
//
//   grip, tip   the hand and the business end
//   width       half-width of the band taken along `from` (else grip) -> tip, default 1.6
//   path        a curve instead of that line (a bow): points the band follows
//   box, not    boxes [x0, y0, x1, y1] added and left out
//   wood        boxes where a haft was traced in the horse's, hair's or skin's colours, which
//               a mark never takes otherwise
//   body        boxes of the figure's own pixels that the weapon cuts off from the rest (a shin
//               below a blade lying across it): a swing leaves them where they are
//   hem         the last row whose back edge is loose cloth, when a boot below it reads as cloth
//   bare        px from the grip that the drawing hides (a blade behind a head)
//   gone        boxes of the weapon that a swing leaves behind and must not draw: the far end
//               of a haft held in two hands, which would sweep out of the other side
//   false       nothing in the drawing to swing: the body strikes on its own
const line = (grip, tip, width = 1.6, more = {}) => ({ grip, tip, width, ...more });

export const WEAPON_MARKS = {
  // --- lords
  voss_g: line([50, 57], [92, 80], 3.2, { from: [54, 60] }),
  voss_promoted_g: line([54, 57], [90, 80], 2.8, { from: [57, 60] }),
  sera_promoted_g: line([79, 54], [82, 27], 1.6, { from: [78, 82], box: [[75, 26, 90, 43]] }),
  sera_promoted__hollow_sun_vestments: line([74, 56], [78, 31], 1.7, {
    from: [71, 84],
    box: [[71, 29, 85, 44]],
  }),
  edric: line([49, 58], [37, 73], 3.1, { from: [47, 61] }),
  rowan_promoted_s: line([65, 48], [103, 71], 2.2, {
    from: [62, 44],
    box: [
      [84, 57, 90, 64],
      [90, 60, 95, 66],
      [94, 63, 99, 69],
      [98, 66, 104, 74],
    ],
    wood: [[89, 63, 106, 76]],
  }),
  rowan_promoted__black_banner: line([59.6, 46.6], [100.5, 72.7], 2, {
    box: [
      [83, 58, 89, 64],
      [87, 60, 92, 67],
      [91, 63, 96, 68],
      [94, 66, 100, 74],
    ],
    wood: [[86, 64, 102, 76]],
  }),
  rowan__black_banner: false,
  astrid_g: line([82.4, 56.9], [101.9, 64.9], 2.5, { from: [78.9, 54.6] }),
  astrid__storm_rider: line([82.8, 58.4], [106.9, 68.7], 2.5, { from: [78.3, 54.9] }),
  astrid_promoted__storm_rider: line([80.8, 58.4], [104.9, 68.7], 2.5, { from: [76.3, 54.9] }),
  cael_g: line([77, 60], [95, 75], 2.1, {
    from: [76, 60],
    to: [93, 68],
    box: [[82, 61, 103, 80]],
    gone: [[27, 47, 43, 57]],
  }),
  cael_promoted_g: line([74, 62], [84, 77], 2.1, {
    to: [83, 69],
    box: [[77, 65, 91, 81]],
    gone: [[40, 19, 50, 33]],
  }),
  cael__old_guard: line([81.8, 60.8], [92.1, 75.2], 2.1, {
    to: [89, 64.9],
    box: [[84, 59, 101, 77]],
    gone: [[27, 45, 41, 55]],
  }),
  cael_promoted__old_guard: false,
  voss__winter_ranger: false,
  voss_promoted__winter_ranger: false,
  kira_g: false,
  kira_promoted_g: false,
  kira__field_marshal: false,
  kira_promoted__field_marshal: false,
  // --- foot
  cleric_a: line([78, 48], [80, 31], 2, { from: [75, 69], box: [[74, 30, 85, 44]] }),
  cleric_b: line([77, 49], [78, 31], 2, { from: [74, 70], box: [[73, 30, 84, 48]] }),
  bishop_a: line([80, 54], [80, 27], 1.6, { from: [79, 82], box: [[74, 26, 87, 45]] }),
  general_a: line([47.2, 51.5], [46.1, 8.6], 2.1, {
    from: [48.3, 59.2],
    box: [
      [42.8, 7.5, 49.4, 25.1],
      [37.3, 24, 45, 47.1],
    ],
  }),
  general_e: line([45.7, 51.2], [43.5, 7.9], 2.1, {
    from: [46.8, 59],
    box: [
      [40.2, 6.8, 46.8, 23.4],
      [34.6, 22.3, 43.5, 45.6],
    ],
  }),
  knight_e: line([42.5, 60.8], [29.9, 80.3], 3.7, { from: [41.4, 63.1] }),
  hero_e: line([46, 58], [31, 78], 3.7, { from: [46, 59] }),
  mage_a: false,
  mage_e: false,
  sage_a: false,
  sage_b: false,
  sage_e: false,
  warlock_b: false,
  warlock_e: false,
  bard_a: false,
  bard_b: false,
  bard_e: false,
  necromancer_e: false,
  circle_adept_e: false,
  iron_guardian_e: false,
  soldier_a: line([44.6, 52], [40.1, 13], 2.1, {
    from: [47.9, 81],
    box: [[38, 11, 45, 29]],
    not: [[51, 60, 81, 88]],
  }),
  soldier_b: line([45.2, 52.6], [41.8, 14.6], 3.2, {
    from: [48.5, 82.7],
    box: [[40, 11, 46, 29]],
    not: [
      [50, 31, 83, 79],
      [53, 79, 83, 88],
    ],
  }),
  soldier_e: line([47, 57], [43, 16], 1.9, {
    from: [51, 82],
    box: [[39, 15, 47, 32]],
    not: [[54, 64, 81, 88]],
  }),
  mercenary_a: line([51, 38], [94, 19], 4.4, {
    from: [71, 28],
    box: [
      [71, 17, 95, 25],
      [74, 17, 95, 31],
    ],
    bare: 27,
  }),
  mercenary_b: line([52, 39], [93, 19], 4.6, { from: [74, 26], box: [[73, 16, 94, 31]], bare: 29 }),
  mercenary_e: line([51, 39], [91, 22], 4.5, { from: [74, 28], bare: 25 }),
  fighter_a: line([74, 55], [89, 41], 2.1, { to: [84, 52], box: [[81, 41, 100, 67]] }),
  fighter_b: line([75, 58], [89, 44], 2, { to: [84, 53], box: [[80, 40, 102, 69]] }),
  fighter_e: line([77, 52], [89, 39], 2.1, { to: [85, 48], box: [[82, 38, 102, 67]] }),
  berserker_a: line([79, 60], [93, 73], 2, { to: [87, 65], box: [[83, 54, 103, 85]] }),
  berserker_b: line([77, 60], [91, 72], 2, { to: [86, 65], box: [[81, 57, 102, 86]] }),
  berserker_e: line([76, 61], [91, 73], 2, { to: [86, 66], box: [[81, 56, 101, 87]] }),
  warrior_a: line([78, 55], [92, 41], 2.1, { to: [89, 45], box: [[85, 37, 102, 60]] }),
  warrior_b: line([76, 55], [92, 41], 2.1, { to: [88, 45], box: [[84, 38, 102, 60]] }),
  warrior_e: line([80, 55], [94, 41], 2.1, { to: [90, 45], box: [[86, 38, 103, 63]] }),
  battle_monk_b: line([51, 59], [43, 71], 1.8, {
    from: [54, 56],
    to: [45, 65],
    box: [[36, 61, 50, 77]],
    gone: [
      [73, 24, 86, 41],
      [78, 35, 89, 51],
    ],
  }),
  battle_monk_a: line([52, 59], [43, 69], 1.8, {
    from: [55, 54],
    to: [46, 64],
    box: [[36, 60, 49, 78]],
    gone: [[77, 22, 88, 41]],
  }),
  battle_monk_e: line([49, 60], [43, 71], 1.8, {
    from: [54, 54],
    to: [46, 65],
    box: [[37, 61, 47, 78]],
    gone: [
      [77, 24, 89, 40],
      [81, 39, 89, 49],
    ],
  }),
  zombie_e: line([76, 63], [89, 52], 2, { from: [78, 62], to: [85, 58], box: [[78, 52, 97, 73]] }),
  revenant_e: line([79, 63], [103, 75], 4, { from: [82, 66] }),
  hollowed_e: line([78, 49], [80, 22], 2.6, {
    from: [76, 84],
    box: [[77, 20, 82, 36]],
    not: [[53, 20, 73, 88]],
    wood: [
      [76, 20, 82, 45],
      [73, 53, 80, 88],
    ],
  }),
  knight_a: line([47.7, 49.2], [45.5, 12.8], 2.1, {
    from: [49.8, 66.3],
    box: [
      [42.3, 11.8, 47.7, 27.8],
      [37, 26.7, 46.6, 43.9],
    ],
  }),
  knight_b: line([47.8, 47], [44.6, 12.2], 2.1, {
    from: [48.8, 64.9],
    box: [
      [41.5, 11.2, 47.8, 27],
      [36.2, 23.8, 45.7, 42.8],
    ],
  }),
  hero_a: line([49.1, 55.6], [29.3, 76.5], 3.4, { from: [45.8, 57.8] }),
  hero_b: line([54, 61], [36, 79], 3.3, { from: [52, 63] }),
  skeleton_e: line([73, 59], [92, 41], 3.5, { from: [76, 55] }),
  general_b: line([45.4, 52.3], [43.2, 7.8], 2.1, {
    from: [46.5, 57.8],
    box: [
      [41, 6.7, 46.5, 23.4],
      [35.4, 23.4, 42.1, 45.6],
    ],
  }),
  hunter_a: line([49, 63], [37, 75], 2.2),
  hunter_b: line([50, 61], [38, 74], 2.2),
  hunter_e: line([46, 62], [34, 72], 3, { from: [47, 62] }),
  assassin_b: line([83, 59], [96, 69], 2.1),
  mage_b: false,
  archer_a: bow(
    [85, 52],
    [
      [94, 23],
      [90, 31],
      [92, 38],
      [91, 44],
      [87, 51],
      [83, 57],
      [79, 67],
    ],
    2.5,
  ),
  archer_b: bow(
    [85, 54],
    [
      [92, 25],
      [90, 31],
      [92, 39],
      [90, 45],
      [87, 54],
      [83, 59],
      [81, 65],
    ],
    2.3,
  ),
  archer_e: bow(
    [86, 54],
    [
      [92, 34],
      [89, 39],
      [90, 47],
      [86, 54],
      [84, 60],
      [80, 67],
    ],
    2.2,
  ),
  sniper_a: bow(
    [89, 53],
    [
      [96, 24],
      [92, 28],
      [94, 37],
      [93, 43],
      [89, 50],
      [85, 62],
      [84, 65],
    ],
    2.4,
  ),
  sniper_b: bow(
    [87, 51],
    [
      [92, 23],
      [90, 26],
      [92, 36],
      [91, 42],
      [89, 49],
      [85, 58],
      [83, 63],
    ],
    2.5,
  ),
  sniper_e: bow(
    [90, 51],
    [
      [95, 25],
      [94, 28],
      [95, 39],
      [93, 48],
      [87, 60],
      [84, 66],
    ],
    2.5,
  ),
  // --- mounted
  pegasus_knight_a: line([64, 45], [100, 67], 2.4, { from: [62, 44] }),
  pegasus_knight_b: line([64, 46], [100, 67], 2.4, { from: [62, 45] }),
  pegasus_knight_e: line([63, 45], [103, 68], 2.2, { from: [61, 44] }),
  wyvern_rider_a: line([64.3, 47], [90, 58.8], 1.8, { from: [61.1, 44.9] }),
  wyvern_rider_b: line([65, 47.5], [90.8, 59.3], 1.8, { from: [62.8, 46.4] }),
  paladin_a: line([73.5, 37], [67, 2.3], 2.2, {
    box: [
      [65.9, 1.2, 72.4, 15.3],
      [68, 11, 88.6, 29.4],
    ],
    wood: [[65.9, 1.2, 76.7, 37]],
  }),
  paladin_b: line([72.4, 35.8], [68, 0.9], 2.2, {
    box: [
      [65.8, -0.2, 73.5, 14],
      [69.1, 10.7, 89.8, 27.1],
    ],
    wood: [[65.8, -0.2, 76.7, 35.8]],
  }),
  bow_knight_a: bow(
    [79, 36],
    [
      [84, 17],
      [83, 22],
      [84, 28],
      [81, 34],
      [76, 39],
      [71, 43],
    ],
    2,
    { wood: [[69, 28, 86, 45]] },
  ),
  bow_knight_e: bow(
    [78, 36],
    [
      [81, 18],
      [80, 22],
      [81, 28],
      [78, 35],
      [75, 40],
      [71, 44],
    ],
    2,
    { wood: [[69, 16, 84, 45]] },
  ),
  wyvern_lord_a: line([70.4, 49.6], [106.5, 70.4], 2.4, { from: [67.1, 47.5] }),
  wyvern_lord_b: line([71.9, 49], [107.9, 72.9], 2.4, { from: [68.7, 46.8] }),
  wyvern_lord_e: line([70.2, 48.6], [107.5, 72.1], 2.3, { from: [65.9, 45.4] }),
  falcon_knight_a: line([64.9, 48.2], [104.3, 65.7], 2.4, { from: [62.8, 47.1] }),
  falcon_knight_b: line([65.6, 46.4], [104.9, 65.5], 2.5, { from: [62.2, 45.2] }),
  wyvern_rider_e: false,
  paladin_e: line([71.6, 37], [68.4, -0.1], 2.1, {
    box: [
      [65.1, -1.2, 70.5, 13],
      [68.4, 11.9, 81.5, 21.8],
      [77.1, 19.6, 86.9, 28.3],
    ],
    wood: [[65.1, -1.2, 77.1, 34.9]],
  }),
  falcon_knight_e: line([65.7, 47.8], [101.9, 67.5], 2.2, { from: [64.6, 46.7] }),
  // long blades lacquered in the coat's colours, in the hand behind the saddle
  great_knight_a: line([45, 51], [28, 72], 2.6),
  great_knight_b: line([47, 51], [28, 73], 2.6),
  great_knight_e: line([46, 51], [28, 74], 2.6),
  dark_knight_a: line([58, 48], [98, 70], 1.9, {
    box: [[85, 60, 100, 71]],
    wood: [[66, 50, 74, 60]],
  }),
  dark_knight_b: line([57.7, 46.7], [98.9, 68.4], 2.1, { wood: [[67.4, 48.8, 78.3, 59.7]] }),
  dark_knight_e: line([57.3, 47.1], [97.7, 67.8], 2),
  // --- the Lieutenant's hooded soldiers
  hood_soldier: line([48, 52], [46, 14], 1.9, { from: [47, 87], box: [[42, 13, 50, 31]] }),
  hood_general: line([37.8, 49.5], [36.7, 15.4], 2, {
    from: [38.9, 83.6],
    box: [[32.2, 14.3, 41.1, 41.8]],
  }),
  hood_paladin: line([46, 37], [46, 8], 1.1, {
    from: [46, 69],
    box: [[43, 7, 49, 20]],
    wood: [[45, 7, 47, 70]],
    // the sash's far end, which only the lance joins to the rest
    gone: [[36, 40, 44, 47]],
  }),
  hood_warrior: line([75, 55], [90, 42], 3.2, {
    from: [73, 57],
    to: [84, 46],
    box: [[79, 38, 98, 60]],
  }),
  hood_hero: line([42, 55], [24, 79], 4, { from: [39, 58] }),
  // --- bosses
  boss_blade_lord_g: {
    grip: [55, 53],
    tip: [93, 70],
    path: [
      [57, 54.5],
      [61, 56.7],
      [65, 59.2],
      [69, 61.6],
      [73, 63.9],
      [77, 65.8],
      [81, 67.5],
      [85, 68.8],
      [93, 70],
    ],
    width: 1.5,
    box: [[41, 44, 50, 49]],
  },
  boss_iron_captain_g: line([57, 35], [45, 3], 2.2, {
    from: [62, 46],
    box: [
      [39, 15, 50, 36],
      [44, 2, 52, 15],
    ],
    wood: [[50, 16, 62, 33]],
  }),
  boss_iron_wall_g: line([40, 49], [39, 13], 1.6, { from: [41, 81], box: [[35, 11, 42, 28]] }),
  boss_the_emperor_g: line([41, 44.7], [41, 5.6], 2.2, {
    from: [41, 82.5],
    box: [[36.6, 3.9, 46.3, 28.7]],
  }),
  boss_warchief_g: false,
  boss_knight_commander_g: line([58, 38], [40, 5], 2, {
    box: [
      [40, 18, 50, 38],
      [39, 5, 47, 16],
      [46, 17, 52, 28],
    ],
  }),
  boss_archmage_g: line([82, 55], [87, 46], 0.8, { box: [[76, 40, 95, 53]] }),
  boss_the_lieutenant_g: line([56, 58.5], [92, 76], 1.6, {
    from: [57, 59.2],
    body: [[70, 76, 86, 90]],
    hem: 74,
  }),
};

/** Where a spell leaves the body, for the drawings whose foremost hand is not the one casting. */
export const CAST_MARKS = {
  kira_promoted_g: [90.5, 30.4],
  mage_b: [83, 44],
  mage_e: [85, 38],
  sage_a: [83, 36],
  sage_b: [84, 38],
  sage_e: [86, 38],
  warlock_a: [86, 32],
  warlock_b: [84, 35],
  warlock_e: [83, 34],
  necromancer_e: [79, 42],
  boss_archmage_g: [85, 46],
};

function bow(grip, path, width, more = {}) {
  return { grip, tip: path[0], path, width, ...more };
}
