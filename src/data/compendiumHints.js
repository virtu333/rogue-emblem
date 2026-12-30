// The Compendium's "???" pages: the words written by hand (ui/compendiumHintModel.js puts
// them together with what the data says). A mystery page is two lines: a riddle for what the
// thing is, and where to look for it.
//
// An item's riddle is its own `lore` line, so the page reads the same once it is found; only
// a line that says the name is replaced here. Skills have no lore, so a skill a scroll teaches
// borrows the scroll's, and the rest are written here. Voice: docs/lore-style-guide.md
// (found texts, at most 85 characters, no double quotes). Nothing here may name the thing, or
// tell what waits in the last battle (tests/CompendiumHints.test.js).

/** Riddles for items whose own lore says their name. */
export const ITEM_RIDDLES = {
  'Silver Sword': "Collector's card: polished daily, drawn twice. Both times it was enough.",
  'Gale Blade': 'Its owners have stopped apologizing for the hats.',
  Lancehook: 'Catch the shaft on the crossguard. Walk up it. Say good morning.',
  Twinsworn: 'Forged for two princes who would share nothing, it learned to strike for both.',
  'Steel Lance': 'Heads, 300. Ash shafts, 300. Heads fitted to shafts: see next quarter.',
  'Silver Lance': 'Made to catch torchlight at parades. The war disagreed.',
  Axehook: 'Catch his haft by the beard and pull. The border clans spit at the sight of it.',
  'Steel Axe': "Heavy. Cheap. Always in stock. Don't ask why it's always in stock.",
  Tidebreaker: 'It held the clan pass when the empire came up like the sea. The sea went back.',
  'Silver Bow': "A hunting lord's gift. He hunted deer. Its new owner doesn't.",
  Starfall: 'Strung on a night of falling lights, it aims as if it remembers where they landed.',
  Greycord: 'One knot to a verse. It is longer than the book.',
  Firstwind: 'A storm, written down. Fliers who hear the page turn have already begun to fall.',
  Endword: 'Written for one thing under the sacred ground. The page says so. The rest is ash.',
  'Hand Axe': "Previously thrown. Some nicks. We don't ask where it landed.",
  'Charging Cut Scroll': 'Axe drill, front rank: if you stop in his square, you did it wrong.',
  "Hermit's Bow": 'It was found alone in a watchtower, with one line of writing: stand apart.',
  'Dueling Blade Scroll': "A footwork chart, every step marked 'and then he missed.'",
  'Vaulting Thrust Scroll': "Lancer's drill, drawn in mid-air. The landing page is torn out.",
  'Guardsplitter Scroll': 'Siege notes: once his shield arm drops, see that it stays down.',
  'War Cry Scroll': 'Mostly blank. The thing itself was too loud to write down.',
  'Joint Shot Scroll': 'Field anatomy for archers: every gap in the armor, circled in red.',
  'Rattle Scroll': "Witch-hunter's pamphlet: how to make a caster lose their place.",
  "Hunter's Focus Scroll":
    'A breathing count, pencilled in the margin: in on four, hold on four, loose.',
  Endgame: 'War-college primer, final chapter. The ink froze before anyone could finish it.',
  Threadlight: 'A little of noon, spun fine enough to close a wound or stitch a vision shut.',
  'Last Watch': "Sentry's log, before dawn: all quiet. Bow strung. Names counted twice.",
  "Tollkeeper's Knife": 'Its owner charged by the head at a bridge on the road, and so does it.',
  Cinderstring: "It was strung from a pyre's last thread. It burns brightest late.",
  'Unrelieved Line':
    'The Iron Captain held one road for nine years. Nobody came. Neither did they.',
  'Sealed Orders': "The Dark Rider's dispatch case. Whoever reads the contents stops talking.",
  'Proof of the Halls':
    "The Blade Lord's final argument. The duelists still dispute who should hold it.",
  Hollowsong: 'A hymn. It burns well, and something listens when it does.',
  Wyrmscale: 'Genuine dragon! Sew it over the heart. No refunds issued to the dead.',
  'Blessed Vestment':
    'Temple linen, prayed over once and holding it still. Wear it under the mail.',
  'Mounted Seal': 'Requisition for one steed, hoof or wing. Feed it first; it will remember.',
  'Shield Ring': 'Beaten from a plate that outlived the three men who carried it.',
  'Fatethread Pendant': "Thumbed blank by the dying. The goddess's name was spent.",
  "Sisters' Mantle": 'Sewn at a temple for a son they never had. It fits whoever needs it.',
  "Courier's Boots": 'Resoled four times. Whoever wore them was never caught, or paid.',
  'Blood Gem': 'It eases what an art costs you. What the jeweller costs you, it does not.',
  'Soothing Stone': 'His mother warmed it for his cot. It never quite cooled again.',
  "Duelist's Glove": 'Etiquette of the halls: one thrown, one opponent, no seconds, no help.',
  "Warden's Buckler":
    'The gate guard catch the first blow on it. The second they are paid to take.',
  'Anchor Stone': "Ship's iron on a cord. Heavy to carry, heavier to move.",
  'Silver Whetstone': "Smith's advice: tell it what you want. It listens, once.",
  'Helmcleaver Scroll':
    "Quartermaster's note: headgear requisitions rose sharply the year this was issued.",
  'Longshot Scroll': "Hunter's tally, kept through brush and bramble. The misses column is brief.",
  Mightroot: 'Chew one, haul one wagon. Chew two, start one fistfight. Keep from recruits.',
  'Moontide Amulet': 'Some nights it sings, some it sulks; its owner learned to count them.',
  'Warding Charm': "A novice's first knot, tied too tight to undo. Hexes can't find the ends.",
  'Warded Advance Scroll': "Mage-knight's drill: go in with the prayer already on the blade.",
  'Ensnare Scroll':
    "Border warden's notes: ask the roots nicely and they hold anything that walks.",
  // What the last battles hold stays there.
  Foregone: 'This page was cut out, cleanly, by someone who knew it would be looked for.',
  'Eldritch Grasp': 'The entry is a single line, scratched out until the paper tore.',
  'Twisting Vortex': 'A drawing was here. Everyone who copied it drew something different.',
  'Grasping Coil': "Archivist's note: do not refile. It was not on this shelf yesterday.",
};

/** Riddles for skills no scroll teaches. */
export const SKILL_RIDDLES = {
  charisma: 'They shoot straighter when he is standing near. Nobody has told him.',
  foresight: 'She reads the page and the far bank of the river at the same time.',
  resolve: 'Company saying: do not start celebrating when the old captain bleeds.',
  renewal_aura: 'Those who camp beside her wake with fewer scars than they went to sleep with.',
  crit_plus_15: 'The masters do not blink before the cut. It is not courage. It is arithmetic.',
  sure_shot: 'Behind the oak? Behind the wall? The arrow was not told there was an oak.',
  lethality: "Coroner's note: one wound. Small. I looked for the others all afternoon.",
  pavise: 'Garrison proverb: hit the gate all day, and the gate will go home for supper.',
  aegis: 'Hex-fire broke on him like rain on slate. His horse did not even look round.',
  colossus: 'Recruits ask how he hits so hard. He has never understood the question.',
  discipline: 'Dress ranks. Mind your spacing. You will thank me when the arrows come.',
  renewal: 'Matins, and the bruise is yellow. Vespers, and it is gone.',
  vigilance: 'He sleeps with one boot on. In eleven years nobody has needed to ask why.',
  spell_harmony: 'One voice carries a verse. Three standing close can crack a window with it.',
  dance: 'Too tired to lift your arm? Watch the feet. There. Now go again.',
  canto: 'Strike and be gone. A horse that stands still is only a tall target.',
  half_canto: 'Take the shot, then take half the road home. Never the whole of it.',
  commanders_gambit: 'War-college exam: the enemy has answered your move. Now move again.',
  tactical_advantage: 'Stand where she points. Do not ask. You will be asked how you knew.',
  draconic_aura: 'Every man within two spears of it held his weapon a little lower.',
  aether: 'First he took back what he had lost. Then he hit them for making him ask.',
  flare: 'No ward ever stitched has a word for noon.',
  ride_down: 'Give the horse a run at it. The lance only has to be there at the end.',
  skyward: 'Alone up there, with nobody to look after, there is nothing they can hit.',
  intimidate: 'They fought him and walked away. Their hands shook until the next morning.',
  divine_charge: 'He hit the line on the left, and a man on the right stood up again.',
  seraph_strike: 'Find what he forgot to cover: the plate or the prayer. There is always one.',
  unyielding: 'You get one swing at him. Clan law says so. He is the one who made it law.',
  duelist_stance: 'Side on. Weight back. Let him come to you and find you elsewhere.',
  armored_blow: 'The plate is not for standing still in. Walk at them. Keep walking.',
  fury: 'Do not wound him. If you wound him, do not stop there.',
  fiendish_blow: 'The horses learned to run toward the burning. That took the longest.',
  skirmisher: 'First to loose, first to leave. The rest is saddle sores.',
  drain: 'The candle burned down. The reader did not.',
  fortify_aura: 'Shoulder to shoulder with the monk, even the cook held.',
  pathfinder: 'There is no road here, sir. There is where the deer go. Follow me.',
  zombie_drain: 'It was half gone when it bit him. Afterward it was less gone.',
  dragon_scale: 'Bent: nine spears. Bill to follow, once we decide who to send it to.',
  unfathomed: "Archivist's note: this shelf was measured twice. It is deeper than the wall.",
  measured_step: 'Lend a hand, then get out of the way. The knees allow that much, on good days.',
  steal: 'He never felt it go. He was too busy watching the knife.',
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
export const OUT_OF_PRINT = ['Jian', 'Hatchet', 'Steal Scroll'];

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
