// Painted hero pictures (direction B, "PC-98 painted") for items shown large: the item
// detail panels of the shop, forge, rewards, convoy and unit details. One subject line
// per item id (catalog ids, tools/art/icons/lib/catalog.mjs). Scrolls, blessings and
// upgrades keep their pixel icon at 2x (the glyph on a scroll's seal is the point, and
// blessings have their own card paintings).

export const STYLE =
  'Single game item icon, 1990s Japanese PC-98 computer game art: hand-painted pixel art with a ' +
  'limited palette, clean dark ink outlines, flat cel shading with a little ordered-dither texture, ' +
  'warm low key light from the upper left, cool violet-blue shadows, muted dusk colours (ink violet, ' +
  'ember gold, crimson, verdigris green, steel blue, bone white). One object only, centred, fully ' +
  'visible, filling about 80% of the frame, no text, no letters, no runes, no border, no frame, no ' +
  'hands, no pedestal. Background: perfectly flat solid pure magenta (#FF00FF) with no shadow, ' +
  'gradient or floor.';

const DIAG = 'shown diagonally with the tip pointing to the upper right';
const BOOK = 'a closed book seen at a slight three-quarter angle, cover facing the viewer';
const STAFF = 'a magic staff shown diagonally with its head at the upper right';

export const HERO_SUBJECTS = {
  // Swords
  'iron-sword': `a plain iron arming sword, dull grey iron blade, simple iron crossguard, brown cord-wrapped grip, ${DIAG}`,
  'steel-sword': `a steel longsword with a cold blue-grey blade, steel crossguard and a dark cord grip, ${DIAG}`,
  rapier: `a slender steel rapier with a thin needle blade and a swept steel basket guard, ${DIAG}`,
  'silver-sword': `a bright silver longsword with a plain mirror-polished white-silver blade with no colour on it, silver crossguard, grip wrapped in grey cloth, ${DIAG}`,
  'keen-sword': `a katana-like sword made for killing strokes: a long, gently curved, single-edged mirror-silver blade with a wavy crimson temper line along the cutting edge, a small round black-iron disc guard, a long two-handed grip wrapped in black cord over crimson diamonds, a short blood-red tassel at the pommel, ${DIAG}`,
  jian: `a Chinese jian: a perfectly straight, slim, double-edged steel sword with a raised central ridge running to a fine point, a small bronze guard with gently upturned wings, a grip wrapped in dark cord, a round bronze pommel with a long crimson silk tassel hanging from it, ${DIAG}`,
  'gust-blade': `a steel short sword just swung, its plain straight steel blade trailing a pale sky-blue crescent gust of wind that curls off the edge and away toward the upper right, a plain steel crossguard, a grip wrapped in sky-blue cloth, ${DIAG}`,
  'gale-blade': `a short silver throwing sword whose blade sweeps in a curve like a gust of wind frozen in steel, pale sky-blue wind streaks spiralling around the blade, a sky-blue gem in a swept guard, a pale blue ribbon streaming from the pommel as if in a gale, ${DIAG}`,
  lancehook: `a steel sword made to catch lances: a plain straight double-edged blade, and one arm of its crossguard curving up alongside the blade into a long steel hook that could trap a lance shaft, the other arm short and straight, a dark leather grip, ${DIAG}`,
  oathblade: `a legendary broadsword with a gilded crossguard and an ember-gold glow along its fuller, ${DIAG}`,
  thunderbrand: `a silver magic sword whose blade is forged in the zig-zag shape of a lightning bolt, jagged stepped edges ending in a sharp point, crackling sky-blue electric arcs leaping from it, a storm-grey crossguard with a glowing sky-blue gem, ${DIAG}`,
  twinsworn: `a legendary sword with two slender parallel blades rising from one gilded hilt, ${DIAG}`,
  mailbane: `a deadly curved steel blade like a slim falchion, its back thick and ridged for strength, the curved edge razor-honed and narrowing to a hardened needle point made to slip between armour plates, a small steel crossguard, a grip wrapped in dark leather, a green gem pommel, ${DIAG}`,
  ragnarok: `a legendary Norse Viking sword: a broad pattern-welded blade with dark wavy damascus patterning and a wide fuller glowing ember-gold, a short thick straight guard and a heavy five-lobed gilt-bronze pommel both carved with interlaced knotwork, a grip bound in crimson leather and gold wire, ${DIAG}`,
  namethief: `a legendary black-steel sword with a violet glow along its edge and a gilded hilt, ${DIAG}`,
  'adder-blade': `a silver sword whose blade is stained with dripping green poison, ${DIAG}`,
  'sunder-sword': `a blackened iron sword with jagged saw teeth along the blade and a faint violet glint, ${DIAG}`,
  'eldritch-grasp': `a legendary sword of black metal whose blade bends like folded space, violet-black light at its edge, ${DIAG}`,
  // Lances
  'iron-lance': `an iron-headed lance with a leaf-shaped point on a long ash-wood shaft, ${DIAG}`,
  'steel-lance': `a steel lance with a cold blue-grey leaf point on a dark wood shaft, ${DIAG}`,
  'silver-lance': `a silver lance with a bright polished point and a small crossbar on a dark wood shaft, ${DIAG}`,
  javelin: `a short iron throwing javelin with a narrow point and a leather grip, ${DIAG}`,
  axehook: `a steel lance made to catch axes: a leaf-shaped point on a long dark wood shaft, and just below the point a curved steel bill hook sweeping out to one side and curling back toward the shaft, made to hook an axe by its beard and pull, ${DIAG}`,
  oathlance: `a legendary lance with a broad gilded double-edged head and a crimson tassel, ${DIAG}`,
  doomblade: `a legendary lance with a long dark sword-like head, a gilded collar and a black shaft, ${DIAG}`,
  'gae-bolg': `a legendary crimson-and-gold spear with many hooked barbs along its head, ${DIAG}`,
  horsebane: `a steel lance with a long hooked head and a green ribbon tied below it, ${DIAG}`,
  'keen-lance': `a barbed silver lance head on a dark wooden shaft with a crimson tassel, ${DIAG}`,
  'short-spear': `a light steel throwing spear made to be hurled: a slim barbless leaf-shaped head, a short thin ash shaft about an arm long, a leather throwing loop tied at its balance point, and three small grey feathers bound near the butt, ${DIAG}`,
  spear: `a silver throwing spear with a long slim head, ${DIAG}`,
  'sunder-lance': `a blackened iron lance with a jagged serrated head and a faint violet glint, ${DIAG}`,
  // Axes
  'iron-axe': `a single-bit iron bearded axe with bark still on its wooden haft, ${DIAG}`,
  'steel-axe': `a heavy steel bearded axe with a cold blue-grey head on a dark wood haft, ${DIAG}`,
  'silver-axe': `a polished silver war axe with a broad crescent head and silver bands on a dark haft, ${DIAG}`,
  hatchet: `a short steel throwing axe, ${DIAG}`,
  'keen-axe': `a silver axe with a thin, razor-ground edge and a crimson gem at the socket, ${DIAG}`,
  hammer: `a steel war hammer with a heavy square head and a spike on the back, ${DIAG}`,
  bladehook: `an unorthodox nimble steel axe made for fighting swordsmen: a light slender haft, a small crescent blade with a long curved hook-beard sweeping down to catch and wrench away sword blades, a short parrying spike on the back, a steel-blue finish, ${DIAG}`,
  oathaxe: `a legendary double-bladed battle axe with gilded heads, ${DIAG}`,
  tidebreaker: `a legendary mountain-clan great axe: a broad crescent head of dark blue-grey steel whose back is forged into a curling breaking wave, gilt bands where the head meets a long dark haft bound in deep-blue leather, an ember-gold glow along the cutting edge, ${DIAG}`,
  ruin: `a legendary great axe of dark iron with gilded edges and an ember glow, ${DIAG}`,
  'hand-axe': `a small well-used iron hand axe with a nicked edge, ${DIAG}`,
  tomahawk: `a silver throwing hatchet with a short curved blade and a leather-wrapped handle, ${DIAG}`,
  'sunder-axe': `a blackened iron axe with a jagged saw-toothed edge and a faint violet glint, ${DIAG}`,
  // Bows
  'iron-bow':
    'a simple strung longbow of pale yew wood, shown diagonally across the frame with an arrow nocked',
  'steel-bow':
    'a dark wood bow with steel fittings at the grip and tips, strung, shown diagonally across the frame with an arrow nocked',
  'silver-bow':
    'an elegant strung bow with silver-inlaid limbs, shown diagonally across the frame with an arrow nocked',
  'keen-bow':
    'a silver bow with a crimson grip and a crimson-fletched arrow nocked, shown diagonally across the frame with an arrow nocked',
  longbow:
    'a very tall strung yew longbow with a leather grip, shown diagonally across the frame with an arrow nocked',
  oathbow:
    'a legendary gilded recurve bow with two arrows nocked together, shown diagonally across the frame with an arrow nocked',
  starfall:
    'a legendary gilded longbow with small star sparks along its string, shown diagonally across the frame with an arrow nocked',
  'adder-bow':
    'a blackened bow with a green poison-dripping arrow nocked, shown diagonally across the frame with an arrow nocked',
  'sunder-bow':
    'a blackened bow with a jagged broad-headed arrow nocked, faint violet glint, shown diagonally across the frame with an arrow nocked',
  shortbow:
    'a short compact strung bow of dark wood, shown diagonally across the frame with an arrow nocked',
  'recurve-bow':
    'a horn-and-sinew recurve bow with double-curved limbs and silver fittings, shown diagonally across the frame with an arrow nocked',
  'hermits-bow':
    'a legendary double-curved gilded bow with an ember-gold string, shown diagonally across the frame with an arrow nocked',
  // Tomes
  fire: `${BOOK}: a red leather spellbook with a gold flame emblem and iron corners`,
  wildfire: `${BOOK}: a red spellbook with a flame emblem, steel corners and ember light from its pages`,
  conflagration: `${BOOK}: a thick crimson spellbook with a large flame emblem, silver corners, smoke curling from it`,
  witchfire: `${BOOK}: a crimson spellbook with a pale blue flame emblem, silver corners`,
  firstwind: `${BOOK}: a green spellbook with a gold spiral wind emblem, gilded corners, wind swirling around it`,
  breachbolt: `${BOOK}: a sky-blue spellbook with a lightning-bolt emblem, gilded corners, sparks`,
  'twisting-vortex': `${BOOK}: a violet-black spellbook with a spiral void emblem, gilded corners`,
  glimmer: `${BOOK}: a pale parchment-bound prayer book with a small gold four-pointed star`,
  brilliance: `${BOOK}: a white prayer book with a gold star emblem and steel corners, soft glow`,
  crownlight: `${BOOK}: a thick white prayer book with a radiant gold star and silver corners`,
  sunflare: `${BOOK}: a white prayer book with a crimson radiant sunburst emblem and hot light`,
  endword: `${BOOK}: a legendary white-and-gold prayer book with a radiant gold star, gilded corners, bright light`,
  // Staves
  heal: `${STAFF}: a wooden healing staff topped with a bronze ring holding a green gem`,
  solace: `${STAFF}: a dark wood healing staff with a steel ring holding a green gem`,
  farcall: `${STAFF}: a long healing staff with a silver ring holding a green gem`,
  remembrance: `${STAFF}: a dark wood staff with a silver crook holding a large green gem`,
  unbinding: `${STAFF}: a staff with a silver crescent head holding a pearl-white gem`,
  canticle: `${STAFF}: a legendary gilded staff with a green gem ringed by a golden halo`,
  'lullaby-staff': `${STAFF}: a black staff with a crescent-moon head and a violet gem`,
  'hush-staff': `${STAFF}: a plain black staff with a closed crescent head holding a dark violet gem, no rings`,
  'deliverance-staff': `${STAFF}: a dark wood staff with small silver wings around a sky-blue gem`,
  'fold-staff': `${STAFF}: a legendary gilded staff with golden wings around a sky-blue gem`,
  // Consumables
  poultice:
    'a field poultice: a folded pad of pale linen bandage soaked green with crushed healing herbs, a few fresh green leaves tucked in its folds, tied with a short length of brown twine',
  elixir: 'a round glass flask of glowing golden elixir with a gold cap',
  'sovereign-seal':
    'a royal wax seal: a thick round medallion of deep crimson wax stamped with a gold crown, a thin gilded rim, two long regal ribbons of purple and gold trailing from it',
  mightroot:
    'a single gnarled knobbly root, thick as a thumb, dark earthy brown bark split to show pale ember-orange flesh inside, a few fine rootlets at its tip, a faint warm ember glow from the split',
  'spellstone-dust': 'a small violet cloth pouch spilling sparkling lilac dust',
  'drill-primer': 'a small pale leather book with a gold clasp',
  'fleet-plume': 'a single pale sky-blue feather',
  wyrmscale:
    'one single large dragon scale, shaped like a broad rounded shield, glossy steel-blue with an iridescent green sheen, a raised central ridge and fine growth lines, its rough base edge still ragged where it was torn free',
  'warding-cord':
    'a short protective cord of braided red and white thread, tied in three tight decorative knots along its length, a small lilac glass bead threaded on the middle knot, loose frayed tassels at both ends',
  'blessed-vestment': 'a neatly folded green robe with gold trim',
  swiftsoles: 'a pair of light leather boots with small green wings at the ankles',
  'infantry-seal': 'a steel-blue wax seal stamped with a silver boot emblem, with ribbons',
  'mounted-seal': 'an earth-brown wax seal stamped with a silver horseshoe, with ribbons',
  herb: 'a sprig of fresh green medicinal herb',
  remedy:
    'a small round pewter tin of salve with grey metal all over, the lid painted with one large simple green three-leaved herb sprig, no cross and no other emblem anywhere',
  // Accessories
  'power-ring': 'a gold ring set with a round crimson gem',
  'magic-ring': 'a gold ring set with a round violet gem',
  'speed-ring': 'a gold ring set with a round sky-blue gem',
  'shield-ring': 'a plain polished gold ring set with a round steel-blue gem, a smooth plain band',
  'barrier-ring': 'a plain polished gold ring set with a round lilac gem, a smooth plain band',
  'skill-ring': 'a plain polished gold ring set with a round pearl-white gem, a smooth plain band',
  'fatethread-pendant':
    'a small worn gold sun-disc pendant with a hollow centre, its face rubbed smooth and blank by thumbs, hung on a fine crimson thread tied in a loop',
  'sisters-mantle': 'a folded white robe with green trim',
  'couriers-boots': 'a pair of sturdy brown leather boots with green trim',
  'picket-buckler': 'a lilac round shield with a gilded rim and a pearl diamond emblem',
  'veterans-crest': 'a bronze shield-shaped medal with a gold star, hanging from a blue ribbon',
  'wrath-band': 'a blackened metal bracer band with a crimson inlay',
  'counter-seal':
    'a round silver medal engraved with two short crossed blades, hanging from a grey ribbon',
  'pursuit-ring': 'a silver ring set with a marquise-cut sky-blue gem',
  'nullify-ring': 'a silver ring set with a square dark slate stone',
  'life-ring': 'a gold ring set with a marquise-cut green gem',
  'forest-charm': 'a green leaf-shaped wooden charm with a small green gem, on a cord',
  'blood-gem': 'a faceted crimson gem in a gold setting',
  'vampires-bloodshard': 'a jagged crimson crystal shard',
  'soothing-stone': 'a smooth green teardrop-shaped stone',
  'phoenix-brooch': 'an ember-gold winged brooch with a crimson gem',
  'recoil-guard':
    'a small crimson kite shield with a silver rim and a round silver boss in the centre',
  'bounty-hunters-mark':
    'a bronze diamond-shaped medal with a crimson eye emblem on a crimson ribbon',
  'moontide-amulet': 'a silver crescent-moon amulet on a chain',
  'gamblers-coin':
    'a gold coin whose face is split between a golden sun and a violet crescent moon',
  'vanguard-crest':
    'a silver shield-shaped medal with a crimson spearhead emblem, hanging from a crimson ribbon',
  'diamond-medallion':
    'a silver diamond-shaped medal with a sky-blue diamond emblem, on a blue ribbon',
  'hunters-cloak': 'a hooded green cloak with a bronze clasp, folded',
  'duelists-glove': 'a crimson leather gauntlet with a gold cuff',
  'warding-charm': 'an oval silver charm with a lilac gem',
  'mentors-band': 'a gold arm band inlaid with pearl',
  'mercury-sandals': 'a pair of silver winged sandals with sky-blue straps',
  'phalanx-band': 'a steel arm band inlaid with sky-blue enamel',
  // Forge
  'silver-whetstone': 'a grey whetstone bar with a bright silver streak along its top',
  'might-whetstone': 'a grey whetstone bar with a crimson streak along its top',
  'crit-whetstone': 'a grey whetstone bar with an ember-gold streak along its top',
  'hit-whetstone': 'a grey whetstone bar with a pearl-white streak along its top',
  'weight-whetstone': 'a grey whetstone bar with a sky-blue streak along its top',
  'vampiric-imbuing-stone': 'a cluster of crimson crystals growing from a grey stone base',
  'armorbane-imbuing-stone': 'a cluster of steel-blue crystals growing from a grey stone base',
  'cruel-imbuing-stone': 'a cluster of ember-gold crystals growing from a grey stone base',
  'venomous-imbuing-stone': 'a cluster of green crystals growing from a grey stone base',
  'binding-imbuing-stone':
    'a cluster of dull olive-green and muddy brown crystals, like dark moss agate, growing from a grey stone base',
  'warded-imbuing-stone': 'a cluster of lilac crystals growing from a grey stone base',
  'prismatic-stone':
    'a cluster of crystals in six colours (crimson, blue, gold, green, brown, lilac) on a grey stone base',
  gold: 'a small heap of gold coins',
  // Epic weapons, Daybreak, the lords' own weapons and the newer accessories (December 2026).
  godsend: `a slender steel lance blessed at a roadside shrine: a clean leaf-shaped steel head on a pale ash shaft, a white prayer ribbon and one small copper coin tied just below the head, ${DIAG}`,
  windward: `a sky-legion lance cut down short: a slim steel head flanked by two small swept steel wings, a sky-blue wrapped shaft sawn off short, a pale blue pennant streaming from it, ${DIAG}`,
  holdfast: `a stout steel war axe with a broad straight guard-like head that doubles as a shield edge, thick dark oak haft with heavy iron bands and scratched tally lines, green cloth wrap at the grip, head at the upper right`,
  endgame: `a worn war-college primer with a steel-grey leather cover, a chess king piece carved of clear pale blue ice set in its centre, sharp ice crystals growing from its corners and white frost spreading over the leather, a torn crimson ribbon bookmark, ${BOOK}`,
  // The ice tomes (docs/specs/ice-tomes.md).
  hoarfrost: `a plain soldier's field notebook with a pale grey canvas cover and a brass corner on each edge, thick white hoarfrost feathering inward from its edges, one six-armed snowflake of pale blue ice set in the centre of the cover, ${BOOK}`,
  deepwinter: `a heavy grimoire with a midnight-blue leather cover and silver clasps, a large jagged cluster of clear pale blue ice crystals bursting out of its centre, long icicles hanging from its lower edge, ${BOOK}`,
  threadlight: `a small white leather prayer book with a gilded clasp, a single bright golden thread wound around it and trailing off in a glowing loop, ${BOOK}`,
  'last-watch': `a short sturdy steel-limbed recurve bow for close range, dark violet leather grip, a tiny brass watch bell hanging from the grip, taut pale string, no arrow, shown diagonally`,
  'prodding-spear': `a drover's long spear with a blunt two-pronged iron goad head, a rough brown ash shaft wrapped in rawhide, a small brass cattle bell tied under the head, ${DIAG}`,
  'parrying-blade': `a guard's parrying sword, half of it guard: an oversized steel crossguard with two long upswept prongs and a side ring, a short stout blade with notches near the hilt, blue leather grip, ${DIAG}`,
  'rooks-bow': `a massive heavy longbow with grey stone-coloured limbs whose tips are carved like small square castle towers with battlements, thick iron bands at the grip, taut string, no arrow, shown diagonally`,
  'pilgrims-lamp': `a small dented bronze pilgrim's hand lamp with a ring handle, a warm steady gold flame burning behind its glass, a scallop shell charm hanging from the handle`,
  'tollkeepers-knife': `a broad single-edged toll keeper's long knife, plain steel blade with a brass coin set into the pommel and a row of small brass coins riveted along the guard, brown leather grip, ${DIAG}`,
  'thornwood-bow': `a bow bent from living blackthorn wood, twisting dark brown limbs covered in long thorns with a few small green leaves, taut pale string, no arrow, shown diagonally`,
  haulhook: `a throwing axe with a cruel barbed hook opposite its steel blade, a long loose iron chain trailing in a loop from the end of its short haft, head at the upper right`,
  'phalanx-pike': `a stout infantry pike with a thick oak shaft and a broad heavy leaf-shaped steel head, a bronze butt spike, crimson and gold cloth wound around the shaft in two places and a small round bronze shield charm hanging from it, ${DIAG}`,
  mirrorglass: `a spell book with a round silver mirror set into its dark violet cover, a cold pale reflection in the glass, bright silver page edges and silver corners, ${BOOK}`,
  cinderstring: `a thick charred black recurve bow with bright glowing ember-orange cracks along both limbs, strung with one unbroken thick rope of bright yellow-orange fire running straight from tip to tip, no arrow, shown diagonally`,
  treatybreaker: `a broad brutal steel war axe with four round red wax seals fixed along its brown haft, each trailing a short torn white parchment ribbon, a deep chip in the edge, head at the upper right`,
  'unrelieved-line': `a battered steel lance that has stood nine years: rust-streaked dark iron head with a square lug below it, a faded grey-blue banner strip knotted to a weathered shaft with nine notches, ${DIAG}`,
  'the-middle-pages': `the torn middle of a grimoire with no covers: a thick block of loose scorched pages bound only by dark cord stitching, orange sparks rising from the edges, blank scribble lines in the margins, seen at a slight three-quarter angle`,
  'sealed-orders': `a flat black leather dispatch case strapped shut, a violet wax seal with a horse head stamped on its flap, thin violet flame licking from under the flap, seen at a slight three-quarter angle`,
  'proof-of-the-halls': `an elegant duelling sword with a flawless straight silver blade, an open gilded ring guard shaped like a laurel wreath, a white silk grip and a small white tassel, ${DIAG}`,
  'second-push': `a cavalry lance with a long flared steel cone and silver vamplate hand guard, spiral crimson stripe on the shaft, a split crimson pennon streaming back, ${DIAG}`,
  'holder-of-the-breach': `an enormous blunt war axe whose square head is like a slab of castle wall edged with steel, grey stone texture and iron rivets, very thick short iron haft, head at the upper right`,
  'frightened-acclaim': `a savage double-bladed berserker axe with blood-red edges, dried flowers and torn ribbons thrown by a crowd tied around its black haft, head at the upper right`,
  futuresold: `an emperor's ornate black and gold sword, the blade glowing pale gold near the hilt and fading to dull cracked grey at its tip as if aged, a small golden hourglass set in the crossguard, ${DIAG}`,
  tallyblade: `a plain steel longsword with a long row of many small square notches filed all along one edge of its blade, plain iron crossguard, worn brown leather grip, ${DIAG}`,
  gorgemaw: `a monstrous axe whose steel head is an open beast's mouth with bone-white fangs and red gums, the cutting edge its lower jaw, dark sinewy haft, head at the upper right`,
  hollowsong: `a black hymn book with a black sun disc ringed by a thin gold corona on its cover, violet-orange fire curling from the page edges, a gold clasp, ${BOOK}`,
  wakelight: `a slim watchman's prayer book with a deep blue cover and a small round glowing gold lantern window set in the centre of it, soft light rays, brass corners, ${BOOK}`,
  daybreak: `a radiant legendary longsword, bright pale-gold blade shading to warm orange at its edges, a crossguard shaped like a rising half sun with short rays, ivory grip, ${DIAG}`,
  'gemini-ring':
    'two slim gold rings linked together side by side, one set with a small sky-blue gem and the other with a small crimson gem',
  'wardens-buckler':
    'a small round dark iron buckler with a castle gate emblem in raised steel at its centre, a deep dent on one side, a bronze rim',
  'briar-cloak':
    'a folded dark green travelling cloak woven through with thorny blackthorn briars, a black thorn clasp',
  'anchor-stone':
    'a heavy rough grey stone carved into the shape of a small ship anchor, hung on a thick knotted rope cord',
  'grudge-locket':
    'an old tarnished silver heart-shaped locket hanging open on a chain, its inside covered in tiny scratch marks, a dull crimson stone at its clasp',
  'onrush-charm':
    'a charm made of one long swift crimson-and-gold feather bound to a small gold ring with a streaming red cord',
  'gold-pouch':
    'a plump brown leather coin pouch with its drawstring knotted tight, a few gold coins spilling beside it',
};

export function heroPrompt(id, take = 1) {
  const subject = HERO_SUBJECTS[id];
  if (!subject) return null;
  return `${STYLE}\nThe item: ${subject}.${take > 1 ? ` Alternative rendering ${take}.` : ''}`;
}
