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
  boss_the_emperor_g: 1.13,
  boss_warchief_g: 0.83,
  // helmet to hoof as tall as the Dark Rider; the height rule would count their lances
  boss_iron_captain_g: 0.65,
  boss_knight_commander_g: 0.65,
  boss_the_lieutenant_g: 0.61,
  boss_blade_lord_g: 0.61,
  // banners and plumes over the head counted as height, so the figure under them came out small (2027-01-02)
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
  dragon_lord_e: 0.95,
};

// How tall a figure stands, from the crown of the head to the soles, in px of the 128 px picture
// (owner, 2027-01-02: "some of our foot soldiers, esp voss, seem too big relative to mounted
// units"). A rider's crown is at about 72, so a soldier beside one reaches his thigh and not his
// eyes; Fire Emblem's map sprites keep about the same five to four.
export const STANDS = { infantry: 60, mage: 55, heavy: 61, crouch: 49, boss: 66 };
/** Riders, as a share of the size they trace to (the same note: "a tad smaller"). */
export const RIDERS = 0.95;
export const RIDERS_OWN = {
  // his first words on her: "looks a bit big"
  astrid_g: 0.93,
  astrid_promoted_g: 0.93,
  astrid__storm_rider: 0.93,
  astrid_promoted__storm_rider: 0.93,
  // already the smallest riders
  wyvern_lord_a: 1,
  wyvern_lord_b: 1,
  wyvern_lord_e: 1,
  // beasts, big on purpose
  dragon_e: 1,
  dragon_lord_e: 1,
};
/** Figures meant to be taller or shorter than their kind. */
export const STANDS_OWN = {
  voss_g: 63,
  voss_promoted_g: 64,
  voss__winter_ranger: 63,
  voss_promoted__winter_ranger: 64,
  edric_promoted_s: 62,
  kira_g: 58,
  kira__field_marshal: 58,
  kira_promoted_g: 59,
  kira_promoted__field_marshal: 59,
  boss_berserker_king_g: 68,
  boss_iron_wall_g: 68,
  boss_archmage_g: 62,
  soldier_e: 58,
};
/** Where the crown is when something above it (a banner, a plume, a blade, a bow) is not a weapon to the tracer. */
export const CROWNS = {
  edric: 69,
  edric_promoted_s: 72,
  voss_g: 73,
  voss_promoted_g: 73,
  voss__winter_ranger: 72,
  voss_promoted__winter_ranger: 73,
  knight_a: 62,
  knight_b: 62,
  general_a: 59,
  general_b: 59,
  general_e: 59,
  hood_general: 62,
  mercenary_a: 65,
  mercenary_b: 62,
  mercenary_e: 62,
  myrmidon_a: 67,
  myrmidon_b: 62,
  myrmidon_e: 62,
  soldier_a: 65,
  soldier_b: 65,
  soldier_e: 63,
  hood_soldier: 62,
  boss_the_emperor_g: 66,
  boss_archmage_g: 65,
};
