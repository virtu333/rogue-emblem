// artMoves — how weapon arts are performed, as data (pure, no Phaser).
//
// Every weapon art belongs to one shared family: a way of closing on the foe (leap, spin,
// dash, flurry), of holding a blow back (focus), or of sending one (volley, eruption). A
// family is a short list of keys the striker passes through before the blow lands, and the
// cues drawn on the way. ui/ArtMoves.js plays it; strikePlan gives it its time.
//
//   key: at     when, as a share of the move's time (0..1)
//        along  px toward the foe (the blow lands at the last key)
//        side   px across that line
//        lift   px off the ground
//        ease   how the way TO this key is taken
//        step   the pose from here on: cock, swing, hit, follow (and a flurry's cock2, hit2)
//        set    the direction it is swung in when that is not the strike's own
//        turned the body shows its back
//        streak false: no streak is drawn with the pose
//   cue: at, id: 'gather' light drawn to the weapon; 'spin' the ring of the blade; 'rush'
//        torn air and afterimages; 'cut' one light cut on the foe; 'leap' the feet leave
//
// `sound` is when the weapon is heard. The families reuse the poses every unit already has.

const key = (at, along, step, more = {}) => Object.freeze({ at, along, step, ...more });
const cue = (at, id) => Object.freeze({ at, id });

export const ART_MOVES = Object.freeze({
  // Crouch, go up with the weapon over the head, come down on the foe.
  leap: {
    ms: 330,
    keys: [
      key(0, 0, 'cock'),
      key(0.26, -4, 'cock'),
      key(0.62, 7, 'cock', { lift: 25, ease: 'out', set: 'down', streak: false }),
      key(0.76, 10, 'cock', { lift: 26, ease: 'lin', set: 'down', streak: false }),
      key(1, 15, 'swing', { lift: 0, ease: 'in', set: 'down' }),
    ],
    cues: [cue(0.26, 'leap')],
    sound: 0.76,
    ground: true,
  },
  // Wind back, then once right round with the weapon at arm's length.
  spin: {
    ms: 260,
    keys: [
      key(0, 0, 'cock'),
      key(0.36, -5, 'cock', { ease: 'out' }),
      key(0.52, -1, 'swing', { ease: 'lin' }),
      key(0.66, 3, 'hit', { ease: 'lin', turned: true, streak: false }),
      key(0.86, 7, 'follow', { ease: 'lin', turned: true, streak: false }),
      key(1, 10, 'swing', { ease: 'lin' }),
    ],
    cues: [cue(0.36, 'spin')],
    sound: 0.4,
  },
  // Sink back, then cross the ground in one burst.
  dash: {
    ms: 210,
    keys: [
      key(0, 0, 'cock'),
      key(0.52, -9, 'cock', { ease: 'out' }),
      key(1, 14, 'swing', { ease: 'in' }),
    ],
    cues: [cue(0.56, 'rush')],
    sound: 0.56,
    // the blow carries on through for this many px before the unit falls back
    through: 7,
  },
  // Quick light cuts from both sides before the one that counts.
  flurry: {
    ms: 270,
    keys: [
      key(0, 0, 'cock'),
      key(0.14, -3, 'cock', { ease: 'out' }),
      key(0.27, 9, 'swing', { side: -6, ease: 'in' }),
      key(0.36, 10, 'hit', { side: -6, ease: 'lin' }),
      key(0.5, 8, 'swing2', { side: 6, ease: 'inOut' }),
      key(0.62, 10, 'hit2', { side: 6, ease: 'lin' }),
      key(0.82, 4, 'cock', { ease: 'inOut' }),
      key(1, 12, 'swing', { ease: 'in' }),
    ],
    cues: [cue(0.27, 'cut'), cue(0.52, 'cut')],
    sound: 0.2,
  },
  // Hold the blow back until the weapon catches the light, then give it everything.
  focus: {
    ms: 250,
    keys: [
      key(0, 0, 'cock'),
      key(0.66, -5, 'cock', { ease: 'out' }),
      key(1, 12, 'swing', { ease: 'in' }),
    ],
    cues: [cue(0, 'gather')],
    sound: 0.66,
    ring: true,
  },
  // The same for a bow or a spell: the light gathers, and the shot goes.
  aim: {
    ms: 220,
    keys: [
      key(0, 0, 'cock'),
      key(0.8, -3, 'swing', { ease: 'out' }),
      key(1, 2, 'swing', { ease: 'in' }),
    ],
    cues: [cue(0, 'gather')],
    sound: 0.8,
    ring: true,
  },
  // Draw on the sky; the arrows come down on the foe (and around it).
  volley: {
    ms: 170,
    keys: [
      key(0, 0, 'cock', { set: 'up' }),
      key(0.8, -3, 'swing', { ease: 'out', set: 'up' }),
      key(1, 1, 'swing', { ease: 'in', set: 'up' }),
    ],
    cues: [cue(0, 'gather')],
    sound: 0.8,
    // the shafts' way up and down, in place of the arrow's flight
    rain: { ms: 250, count: 7, spread: 13 },
  },
  // A spell that opens the ground under the foe.
  eruption: {
    ms: 220,
    keys: [
      key(0, 0, 'cock'),
      key(0.8, -3, 'swing', { ease: 'out' }),
      key(1, 2, 'swing', { ease: 'in' }),
    ],
    cues: [cue(0, 'gather')],
    sound: 0.8,
    ground: true,
  },
});

/** Families a melee blow can take, and the ones that need something in the air. */
const RANGED = new Set(['aim', 'volley', 'eruption']);

const list = (family, ids) => ids.map((id) => [id, family]);

/** Weapon art id -> family. Every art in data/weaponArts.json is listed. */
export const ART_FAMILY = Object.freeze(
  Object.fromEntries([
    ...list('leap', [
      'lance_vaulting_thrust',
      'axe_smash',
      'axe_helm_splitter',
      'axe_rending_cleave',
      'axe_diamond_axe',
      'axe_crown_splitter',
      'toppling_blow',
      'legend_doom_thrust',
      'legend_cataclysm',
      'legend_annihilate',
    ]),
    ...list('spin', [
      'sword_grounder',
      'sword_windsweep',
      'axe_wild_swing',
      'axe_wild_abandon',
      'axe_sweeping_cleave',
      'legend_storm_blade',
      'legend_life_drain',
      'legend_dawnwave',
      'legend_every_ending',
    ]),
    ...list('dash', [
      'sword_advancing_strike',
      'sword_lunge',
      'sword_shadow_gambit',
      'lance_piercing_drive',
      'lance_tempest_lance',
      'lance_hit_and_run',
      'lance_overrun',
      'lance_skewer',
      'lance_battering_ram',
      'lance_override',
      'axe_rushing_blow',
      'legend_phantom_rush',
      'legend_piercing_charge',
    ]),
    ...list('flurry', [
      'sword_comet_edge',
      'sword_finesse_blade',
      'sword_dragonhaze',
      'sword_astra_strike',
      'legend_gemini_tempest',
      'legend_galeforce_assault',
    ]),
    ...list('focus', [
      'sword_precise_cut',
      'sword_wrath_strike',
      'sword_dueling_blade',
      'sword_hexblade',
      'sword_seal_speed',
      'sword_poison_strike',
      'sword_courtbreaker',
      'lance_countering_strike',
      'lance_knightkneeler',
      'lance_vengeance',
      'lance_shatter_slash',
      'lance_glowing_ember',
      'lance_longearche',
      'lance_last_bastion',
      'lance_lunar_brace',
      'legend_blood_lance',
      'axe_gamble',
      'axe_war_cry',
      'axe_armored_strike',
      'axe_pavise_strike',
      'axe_rallying_blow',
    ]),
    ...list('aim', [
      'bow_longshot',
      'bow_heavy_draw',
      'bow_hunters_focus',
      'bow_encloser',
      'bow_ward_arrow',
      'bow_break_shot',
      'bow_waning_shot',
      'bow_seal_magic',
      'bow_deadeye',
      'bow_all_or_nothing',
      'bow_horizon_shot',
      'magic_focused_bolt',
      'magic_resonance',
      'magic_purifying_light',
      'magic_seraphim',
      'magic_healing_light',
      'magic_mire',
      'magic_silence_strike',
      'magic_nosferatu',
      'magic_starless_flame',
      'magic_aegis_bolt',
      'light_sanctuary',
      'light_threadbind',
      'light_dawns_judgment',
      'light_benediction',
      'legend_divine_flare',
    ]),
    ...list('volley', [
      'bow_curved_shot',
      'bow_hunters_volley',
      'legend_starfall_volley',
      'legend_hermit_fan',
      'legend_barrage',
    ]),
    ...list('eruption', [
      'magic_burning_quake',
      'magic_radiant_burst',
      'legend_tempest',
      'legend_cataclysm_bolt',
      'legend_stormcall',
    ]),
  ]),
);

/**
 * The family an art is performed in with the weapon it is used with. Some arts are shared
 * between weapon types (Skewer on a bow, Hamstring on a lance), and a thrown lance or axe
 * never leaves its tile, so what is sent through the air falls back to `aim` and what is
 * struck by hand to `focus`.
 */
export function artFamilyFor(art, { ranged = false, bow = false } = {}) {
  const family = ART_FAMILY[art?.id] || (art ? 'focus' : null);
  if (!family) return null;
  if (!ranged) return RANGED.has(family) ? 'focus' : family;
  if (!RANGED.has(family)) return 'aim';
  return family === 'volley' && !bow ? 'aim' : family;
}

const EASE = {
  lin: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
};

/** Where the striker is and how it stands at `u` (0..1) of a move. */
export function sampleMove(move, u) {
  const keys = move.keys;
  let i = 0;
  while (i + 1 < keys.length && u >= keys[i + 1].at) i++;
  const from = keys[i];
  const to = keys[i + 1] || from;
  const t = to === from ? 1 : Math.min(1, Math.max(0, (u - from.at) / (to.at - from.at)));
  const k = (EASE[to.ease] || EASE.lin)(t);
  const mix = (name) => (from[name] || 0) + ((to[name] || 0) - (from[name] || 0)) * k;
  // A pose belongs to the stretch that leads to its key: the weapon is over the head on the
  // way up, not once the unit is there.
  return { along: mix('along'), side: mix('side'), lift: mix('lift'), pose: to };
}
