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
  boss_the_emperor_g: 1.13,
  // a smaller head took his height (repaints.mjs)
  boss_warchief_g: 0.83,
  // helmet to hoof as tall as the Dark Rider; the height rule would count their lances
  boss_iron_captain_g: 0.65,
  boss_knight_commander_g: 0.65,
  boss_the_lieutenant_g: 0.61,
  boss_blade_lord_g: 0.61,
};
