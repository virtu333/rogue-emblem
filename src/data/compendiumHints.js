// The Compendium's "???" pages: the words written by hand (ui/compendiumHintModel.js puts
// them together with what the data says). A mystery page is two lines: a riddle for what the
// thing is, and where to look for it.
//
// An item's riddle is its own `lore` line, so the page reads the same once it is found; only
// a line that says the name is replaced here. A skill's own `lore` is not used: it is read once the
// skill is found, so a skill a scroll teaches borrows the scroll's, and the rest are written here. Voice: docs/lore-style-guide.md
// (found texts, at most 85 characters, no double quotes). Nothing here may name the thing, or
// tell what waits in the last battle (tests/CompendiumHints.test.js).
//
// Say what the thing is made of, how it is worn or who kept it, then stop: no twist, joke or
// reversal as the last line. A line someone speaks may be dry, rarely.

/** Riddles for items whose own lore says their name. */
export const ITEM_RIDDLES = {
  'Silver Sword': 'Pale metal over a steel core. The grip has been rewrapped four times.',
  'Gale Blade': 'The grass lies flat in front of whoever draws it.',
  Lancehook: 'The guard is notched deep, and worn bright where spear shafts have been caught.',
  Twinsworn: 'Forged for two princes who would share nothing. It strikes once for each of them.',
  'Steel Lance': 'Requisition: 300 ash shafts, 300 heads. Fitted at the provincial armory.',
  'Silver Lance':
    'Cast from old gate metal and carried at parades. Torch soot still marks the socket.',
  Axehook: 'The barb below its point takes a haft by the beard. The border clans spit at it.',
  'Steel Axe': 'Stamped by the hundred for the garrisons. The heads come packed in straw.',
  Tidebreaker: 'It held the clan pass the spring the empire came. The haft is cut with the names.',
  'Silver Bow': "A hunting lord's gift, pale along the limbs. It is strung now with border hemp.",
  Starfall: 'Strung on a night of falling lights. The bowyer marked where each one landed.',
  Greycord: "One knot to a verse, tied by the court's readers. It runs longer than the book.",
  Firstwind: 'A storm, written down. Fliers who hear the page turn come down out of the sky.',
  Endword: 'Written for one thing under the sacred ground. The other pages are ash.',
  'Hand Axe': 'Short in the haft, nicked along the edge, and weighted to leave the fingers.',
  'Charging Cut Scroll':
    'Axe drill, front rank: run through his square and finish the swing beyond it.',
  "Hermit's Bow": 'Found in a watchtower with one line of writing beside it: stand apart.',
  'Dueling Blade Scroll':
    'A footwork chart in brown ink, each step marked with where his point will pass.',
  'Vaulting Thrust Scroll': "Lancer's drill, drawn in mid-air. The landing page is torn out.",
  'Guardsplitter Scroll': 'Siege notes: once his shield arm drops, see that it stays down.',
  'War Cry Scroll': 'A breath mark, one long line across the page, and a note: front rank first.',
  'Joint Shot Scroll': 'Field anatomy for archers: every gap in the armor, circled in red.',
  'Rattle Scroll': "Witch-hunter's pamphlet: how to make a caster lose their place.",
  "Hunter's Focus Scroll":
    'A breathing count, pencilled in the margin: in on four, hold on four, loose.',
  Endgame: 'War-college primer, final chapter. Frost has sealed the last two pages together.',
  Threadlight: 'A little of noon, spun fine enough to close a wound or stitch a vision shut.',
  'Last Watch': "Sentry's log, before dawn: all quiet. Bow strung. Names counted twice.",
  "Tollkeeper's Knife":
    'Its owner charged by the head at a bridge on the road. The hilt is notched for each.',
  Cinderstring: 'Strung with the last thread taken from a pyre. It burns brightest late.',
  'Unrelieved Line':
    'The Iron Captain held one road for nine years. The shaft is worn to his grip.',
  'Sealed Orders':
    "The Dark Rider's dispatch case. Couriers who looked inside were mute by morning.",
  'Proof of the Halls':
    'The Blade Lord hung it on his wall. The duelists still dispute who should hold it.',
  Hollowsong: "A hymn copied out by the court's singers. Something listens when it is read aloud.",
  Wyrmscale: 'One plate shed by a dragon, drilled at the corners so it can be sewn over the heart.',
  'Blessed Vestment': 'Temple linen, prayed over once and worn under the mail.',
  'Mounted Seal':
    'Requisition for one steed, hoof or wing. Saddle and tack issued on the same form.',
  'Shield Ring': 'Beaten from a plate that outlived the three men who carried it.',
  'Fatethread Pendant': "Thumbed blank by the dying. The goddess's name was spent.",
  "Sisters' Mantle":
    'Sewn at a temple for a son they never had. The hem has been let down many times.',
  "Courier's Boots": 'Resoled four times. Dust from every road in the empire is in the stitching.',
  'Blood Gem': 'Warm to the hand. Those who wear it pay less of themselves for an art.',
  'Soothing Stone': 'His mother warmed it for his cot. It never quite cooled again.',
  "Duelist's Glove": 'Etiquette of the halls: one thrown, one opponent, no seconds.',
  "Warden's Buckler": 'The gate guard catch the first blow on it. The rim is dented in one place.',
  'Anchor Stone': "Ship's iron on a cord. Its wearer leaves deep footprints.",
  'Silver Whetstone':
    "Smith's advice: decide what the edge should be before you wet it. It works once.",
  'Helmcleaver Scroll':
    "Quartermaster's note: headgear requisitions doubled the year this was issued.",
  'Longshot Scroll':
    "Hunter's tally of arrows sent through brush and bramble, kept over forty winters.",
  Mightroot: 'Teamsters chew it before a long haul. It stains the teeth. Keep from recruits.',
  'Moontide Amulet':
    'Some nights it hums, some it is quiet. Its owner scratched a tally on the back.',
  'Warding Charm': "A novice's first knot, tied too tight to undo. Hexes can't find the ends.",
  'Warded Advance Scroll': "Mage-knight's drill: go in with the prayer already on the blade.",
  'Ensnare Scroll': "Border warden's notes: wet the roots, ask them once, and stand clear.",
  // What the last battles hold stays there.
  Foregone: 'This page was cut out close to the spine. The stub has been pressed flat.',
  'Eldritch Grasp': 'The entry is a single line, scratched out until the paper tore.',
  'Twisting Vortex': 'A drawing was here. Each copy of it shows something different.',
  'Grasping Coil': "Archivist's note: found on this shelf at morning. No record of its filing.",
};

/** Riddles for skills no scroll teaches. */
export const SKILL_RIDDLES = {
  charisma: 'The levy shoot straighter when he is standing near. They say so among themselves.',
  foresight: 'She reads the page and the far bank of the river at the same time.',
  resolve: 'Company saying: stand further back once the old captain is bleeding.',
  renewal_aura: 'Those who camp beside her wake with fewer scars than they went to sleep with.',
  crit_plus_15: 'The masters find the one gap in the plate, and breathe out before the cut.',
  sure_shot: 'An oak stands in front of the butts. The arrows are all in the target behind it.',
  lethality: "Coroner's note: one wound, narrow, under the left arm. No other mark found.",
  pavise: "The garrison's plates are dented at the rim, where the blows were turned.",
  aegis: 'Hex-fire broke on him like rain on slate. His horse went on grazing.',
  colossus: 'His practice posts are oak set in stone. The yard replaces them every month.',
  discipline: 'Dress ranks. Mind your spacing. Eyes level with the man beside you.',
  renewal: 'At matins the bruise was yellow. By vespers the skin was clean.',
  vigilance: 'He sleeps with one boot on and his back to the wall. It has been eleven years.',
  spell_harmony: 'One voice carries a verse. Three standing close can crack a window with it.',
  dance: 'Too tired to lift your arm? Watch the feet. There. Now go again.',
  canto: 'The riders struck and wheeled away. Their hoofprints run on past the body.',
  half_canto: "Archer's habit: take the shot, then take half the road home.",
  commanders_gambit: 'War-college exam: the enemy has answered your move. Now move again.',
  tactical_advantage: 'Stand where she points. She walked the ground before dawn and chalked it.',
  draconic_aura: 'Every man within two spears of it held his weapon a little lower.',
  aether: 'With the first stroke he took back what he had lost. The second split the shield.',
  flare: 'The wards were found whole, every stitch in place, and scorched from the inside.',
  ride_down: 'Give the horse a long run of open ground. Lower the lance at the last ten paces.',
  skyward: 'High and alone, with no wing beside it, the mount slips between the arrows.',
  intimidate: 'They fought him and walked away. Their hands shook until the next morning.',
  divine_charge: 'He hit the line on the left, and a man on the right stood up again.',
  seraph_strike: 'The lance hangs a moment over plate and prayer, then falls on the thinner.',
  unyielding: 'Clan law allows one swing at him. The law is cut into the doorpost of the hall.',
  duelist_stance: 'Side on, weight back, heel against the chalk. Let him come to you.',
  armored_blow: 'Visor down. Walk at them in step with the drum, and keep walking.',
  fury: 'The clans bind their wounds late. They say the axe runs truer while they bleed.',
  fiendish_blow: 'The horses are taught to run toward burning straw. It takes a full winter.',
  skirmisher: 'First to loose and first to leave. The saddles are worn smooth on one side.',
  drain: "The candle burned down, and the reader's face had colour in it again.",
  fortify_aura: 'Shoulder to shoulder with the monk, even the cook held.',
  pathfinder: 'The deer go this way, sir. See where the moss is worn. Follow me.',
  zombie_drain: 'It was half gone when it bit him. By dusk its wounds had closed.',
  dragon_scale: 'Nine spears bent on its flank. The smith keeps them in a row above the forge.',
  unfathomed: "Archivist's note: this shelf was measured twice. It is deeper than the wall.",
  measured_step: 'Lend a hand, then clear the road for the man behind. His knees still allow it.',
  steal: 'The strap was cut clean. He noticed at supper, when he reached for his flask.',
};

const RAW_RECRUITS = "In raw recruits' hands, ours and theirs.";
const NO_RECORD = 'No one who saw it wrote down where.';
const SUNDERED = 'In enemy hands, once the border is behind you.';

/**
 * Where to look for what no spoils or shop holds. `meta` is a few words for the page's head
 * (a road an easier difficulty never takes).
 */
export const ITEM_PLACES = {
  'Iron Sword': { text: RAW_RECRUITS },
  'Iron Lance': { text: RAW_RECRUITS },
  'Iron Axe': { text: RAW_RECRUITS },
  'Iron Bow': { text: RAW_RECRUITS },
  Fire: { text: RAW_RECRUITS },
  Glimmer: { text: 'In the hands of anyone new to prayer.' },
  Heal: { text: "In a young healer's hands." },
  'Sunder Sword': { text: SUNDERED },
  'Sunder Lance': { text: SUNDERED },
  'Sunder Axe': { text: SUNDERED },
  'Sunder Bow': { text: SUNDERED },
  'Adder Bow': { text: "In enemy archers' hands, in the fens and past them." },
  'Fire Breath': { text: "A dragon's own. They wake late in the war.", meta: 'Dusk and harder' },
  'Toxic Breath': { text: 'It comes out of the ones who get up again after they fall.' },
  'Ancient Breath': { text: "An elder dragon's own, near the capital.", meta: 'Dusk and harder' },
  Gravesong: {
    text: 'In the hands of whoever is raising the dead, late in the war.',
    meta: 'Dusk and harder',
  },
  Greycord: { text: "In the court circle's hands, below the capital." },
  'Ironfall Maul': { text: 'Something at the bottom of the Sunken Mine still holds it.' },
  'Gold Pouch': { text: "In an enemy's pocket. A thief must get there before he falls." },
  Threadlight: { text: "Made for Sera's hand. It is given to her when she is promoted." },
  Foregone: { text: NO_RECORD },
  'Eldritch Grasp': { text: NO_RECORD },
  'Twisting Vortex': { text: NO_RECORD },
  'Grasping Coil': { text: NO_RECORD },
};

/** The same for skills. */
export const SKILL_PLACES = {
  measured_step: 'An old knight of the border, long retired. He rides ahead.',
  unfathomed: NO_RECORD,
};

/**
 * Kept in the catalog for old saves only: nothing in the game gives one any more, so each is
 * listed once a save has met it, and never as a mystery nobody could solve.
 */
export const OUT_OF_PRINT = [
  'Jian',
  'Hatchet',
  'Steal Scroll',
  'Stifle Scroll',
  'Warded Advance Scroll',
];

/**
 * How each deed is done. `{n}` and `{m}` are the numbers of its condition in deeds.json, first
 * and second. `riddle` stands in for a deed's own lore where that says its name.
 */
export const DEED_HINTS = {
  held_the_line: {
    riddle: 'Three nights they came. Three mornings, the same boots in the same mud.',
    how: 'Be attacked by two foes or more on each of {n} enemy turns in a row.',
  },
  untouched: { how: 'Face {n} strikes in one battle and take no wound.' },
  would_not_fall: { how: 'Be struck down to 1 HP, and live to see the battle won.' },
  red_harvest: { how: 'Fell {n} foes in one battle.' },
  giantslayer: { how: 'Fell a foe {n} levels above your own.' },
  bossbane: { how: 'Strike the last blow on a boss.' },
  avenger: { how: 'Fell the foe who killed a comrade, before the battle is over.' },
  lordshield: {
    how: 'Be attacked while standing beside the commander, on {n} enemy turns of one battle.',
  },
  keen_edge: { how: 'Land {n} critical hits in one battle.' },
  deathblow: { how: 'Land {n} critical hits in one run.' },
  mender: { how: 'Heal your comrades for {n} HP in one run.' },
  lantern: {
    riddle: 'Where that light hangs, the wounded walk. Let it hang a while longer.',
    how: 'Heal your comrades for {n} HP in one run.',
  },
  tempo: {
    riddle: "'How are you still on your feet?' 'How are you? Go.'",
    how: 'Give a comrade another turn, {n} times in one run.',
  },
  greenwood: {
    riddle: 'Leaf and root and bowstring hum; they keep good faith with those who come.',
    how: 'Fell {n} foes while standing in Forest, in one run.',
  },
  heights: { how: 'Fell {n} foes while standing on a Mountain, in one run.' },
  mire: { how: 'Fell {n} foes while standing in Swamp or Bog, in one run.' },
  weapon_family: {
    riddle: 'Tally marks cut into the haft, then onto a second strip of leather.',
    how: 'Fell {n} foes with one kind of weapon, in one run.',
  },
  veteran: { how: 'Fight {n} battles in one run.' },
  last_of_them: {
    how: 'March out {n} strong or more, lose {m}, and win as the only one left beside the lords.',
  },
};
