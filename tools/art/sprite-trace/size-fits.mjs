// Figures that stood more than a tenth above or below the others of their kind (2026-12-29).
// The build keeps a drawing within 12 % of map size pixel for pixel (lib/trace.mjs EXACT), and
// measures a body with its raised sword or its banner, so a few designs landed well off their
// neighbours. `id: scale` = the scale from the source drawing, in place of the height rule's.
export const SIZE_FITS = {
  // too tall: 84 px among riders of 73
  rowan_promoted__black_banner: 0.87,
  // too small
  voss__winter_ranger: 0.8,
  voss_promoted__winter_ranger: 0.79,
  myrmidon_a: 0.3,
  myrmidon_b: 0.31,
  myrmidon_e: 0.33,
  soldier_a: 0.64,
  soldier_b: 0.64,
  knight_e: 1.15,
  cavalier_e: 1.12,
  cleric_e: 1.1,
  // a smaller head took his height (repaints.mjs)
  boss_warchief_g: 0.83,
  // helmet to hoof as tall as the Dark Rider; the height rule would count their lances
  boss_iron_captain_g: 0.65,
  boss_knight_commander_g: 0.65,
  boss_the_lieutenant_g: 0.61,
  boss_blade_lord_g: 0.61,
  // banners and plumes over the head counted as height, so the figure under them came out small (2027-01-02)
  general_a: 0.72,
  general_b: 0.72,
  general_e: 0.72,
  hood_general: 0.69,
  knight_a: 0.52,
  knight_b: 0.55,
  paladin_a: 0.67,
  paladin_b: 0.67,
  paladin_e: 0.66,
  // raised wings counted as height
  astrid_g: 0.9,
  astrid_promoted_g: 0.93,
  astrid__storm_rider: 0.89,
  astrid_promoted__storm_rider: 0.89,
  falcon_knight_a: 0.77,
  falcon_knight_b: 0.72,
  falcon_knight_e: 0.71,
  // a long lance or a tail made them too wide for the rule
  wyvern_rider_a: 0.61,
  wyvern_rider_b: 0.63,
  wyvern_lord_a: 0.71,
  wyvern_lord_b: 0.72,
  wyvern_lord_e: 0.71,
  dark_knight_b: 0.55,
  dark_knight_e: 0.61,
  // small beside the others of their kind (their eyes: repaints.mjs)
  special_old_knight: 1.2,
  hero_a: 1.1,
  sera: 1.08,
  boss_the_emperor_g: 1.22,
  dragon_lord_e: 0.95,
  // too tall and broad: a head over the other lords
  edric_promoted_s: 0.93,
  edric_promoted__ashen_crown: 0.93,
};
