// Prompts for the generated "moments": blessing card paintings and service vignettes.
// Subjects are taken from each blessing's shrine lore (data/blessings.json) and each
// service's place. Pure data; tools/art/moments/generate.mjs sends them.

export const WORLD =
  '1990s Japanese PC-98 computer game illustration: painted pixel art with a limited palette, visible ' +
  'ordered dithering in gradients, clean dark ink linework, flat cel shading. A dusk-lit, melancholy ' +
  'fantasy world going dark; the only warm light is candle, forge and ember gold. Palette: deep ink ' +
  'violet-black, ember gold, crimson, verdigris green, cold steel blue, bone white. Low warm key light ' +
  'from the upper left, shadows lean violet. No text, no letters, no runes, no logo, no border, no ' +
  'frame, no UI, no skulls.';

// Cards are cropped to a square window (phone) or a tall window (desktop), so the
// subject sits in the centre with calm space around it. The study's Field Medic kept an
// inner panel (a doorway framing the figure): compositions avoid door and window frames
// around the subject and ask for a painting that runs to every edge.
export const CARD =
  `${WORLD} Tarot-like card painting, art only (the card frame is drawn later). One clear subject ` +
  'with a strong silhouette, centred in the middle of the image, with quiet dark space around it so ' +
  'the picture still reads when cropped to a square. Where sky shows, a black eclipse sun with a thin ' +
  'gold corona (the Hollow Sun). Full-bleed: the painting runs edge to edge on all four sides; no ' +
  'white margin, no inner panel, no picture-in-picture, no doorway or window framing the subject, no ' +
  'card border.';

export const SCENE =
  `${WORLD} Wide establishing vignette of a place, no people facing the viewer, the subject in the ` +
  'right half with darker, quieter space on the left for menu text, strong depth, one warm focal light.';

/** Blessing card subjects, by blessing or start gift id. */
export const CARDS = {
  steady_hands:
    "an archer's gloved hands drawing a bowstring, the arrow perfectly steady, over a still shrine pool that mirrors the eclipse sun",
  coin_of_fate:
    'a worn stone shrine altar with a small heap of offered coins in candlelight, one gold coin spinning in the air above an open pilgrim hand',
  blessed_vigor:
    "a pair of worn marching boots set neatly before a small roadside shrine, a green levy soldier's cloak folded beside them, one lit candle",
  swift_instinct:
    "a courier's pale blue feather drifting down past a shrine lantern while a hooded runner's silhouette sprints down the stone steps behind it",
  field_medic:
    "close-up of a hooded shrine sister's hands pressing a small clay jar of green salve into a soldier's open palm, votive candles glowing softly behind them",
  iron_oath:
    'an armoured gauntlet laid palm-down on a black anvil stone, sworn, warm ember light rising from below',
  scout_blessing:
    'a warden with a hooded lantern stepping out from between dark forest trees onto a shrine path, the eclipse sun above the treetops',
  scholar_vow:
    "a novice's desk in a candlelit shrine library: an open book, a quill, a tall stack of books, a single candle",
  rally_cry:
    'a crimson war banner planted at a shrine door, a curved war horn raised against the eclipse sky, sparks drifting',
  war_veteran:
    'a dented bronze helmet with an ember-red plume hung on a shrine wall beside a notched old sword, votive candles beneath',
  frugal_smith:
    "a smith's hammer stamping a maker's mark into a glowing blade on an anvil, a few coins stacked at the anvil's foot",
  arsenal_pact:
    'a gleaming silver sword laid across a stone shrine altar on a pale cloth, cold moonlit silver against the dark',
  pilgrim_coin:
    'a scallop-shell pilgrim token on a knotted cord, held above a roadside stall with coins and brass scales',
  merchant_bane:
    'a small cursed pouch of gold coins spilling across a shrine counter, the robed seller turned away into shadow',
  nomad_pact:
    'a lone banner on a travelling staff planted beside a roadside milestone, an open road winding away into dusk hills',
  terrain_mastery:
    'an old fort wall of mossy stone grown through with the roots of a sacred grove, a lantern and a mason trowel resting on the wall',
  quartermaster_cache:
    'a row of golden elixir flasks packed in straw on a tithe-barn shelf beside an open ledger, candlelight',
  forbidden_tome:
    'an ancient book bound in iron chains on a crypt shelf, faint violet light leaking from between its pages, dust',
  blood_forge:
    'a sword blade being quenched in a stone basin of dark red blood at a black forge, a hiss of steam and sparks',
  war_tutelage:
    'a war-college lectern with an open manual of sword forms, two practice blades crossed on the wall behind, one candle',
  armory_stash:
    'an open wooden crate of grey whetstones packed in straw in a shrine cellar, relic shelves above, a hanging lantern',
  scroll_archive:
    "a hidden stone niche stacked with rolled scrolls sealed in ember wax, a seer's hand drawing one out",
  focused_curriculum:
    'a wooden practice sword and a quill laid across a training-hall floor whose boards are worn smooth in one repeated footwork pattern, dawn light',
  // The second set (December 2026, MiniMax image-01, tools/art/moments/generateMinimax.mjs):
  // the shrine cards that had none, then every earned blessing.
  slow_fuse:
    'a long coiled fuse smouldering across frosty flagstones, one bright orange spark creeping along it toward a small sealed clay firepot, thin smoke curling up in the cold',
  gamblers_toss:
    'a single gold coin caught spinning high in the air above two offering bowls on a stone shrine step, one bowl heaped with gold, the other nearly empty',
  bloodless_art:
    'an open book of sword forms on a stone lectern, a dry white quill resting across clean pale pages, a single red drop drying on the stone beside it, candlelight',
  phalanx_rite:
    'five round bronze shields overlapped edge to edge like roof tiles in a tight wall, spear points rising above them, seen from the front, low ember light on the rims',
  duelists_creed:
    'one lone duelist seen from behind, standing in an empty ring of raked sand with a slender rapier lowered, a single bronze bell hanging above',
  late_bloom:
    'an ancient bare black tree on a small hill, one single branch in full golden blossom, its long pale roots reaching deep down through the dark earth to a hidden pool of water',
  dawn_tithe:
    'a stone sundial at first light, gold coins stacked neatly along the edge of its long shadow, a thin line of golden dawn on the horizon behind it',
  lone_banner:
    'one tiny weary soldier climbing a bare ridge alone, carrying a huge tattered crimson banner on a tall pole over the shoulder, vast empty dusk sky',
  cavaliers_hour:
    'a lone armoured rider on a galloping black warhorse in side silhouette, lance level, crimson cloak streaming, dust and sparks at the hooves, low gold horizon',
  saints_reserve:
    "a tall carved wooden healer's staff topped with a glowing green gem, standing upright in the centre on a stone altar step, one last lit gold candle beside it among many burnt-out black candle stubs",
  cutpurses_luck:
    'a gloved hand lifting a fat leather purse by its cut cord, a small curved knife in the other hand, gold coins slipping out and falling through lantern light',
  open_roll:
    'a blank parchment roll spread across a clean bare wooden camp table, one steel helmet with a blue plume standing at its left end and one bronze helmet with a red plume at its right end, a single candle between them, nothing else on the table',
  watchers_grace:
    'a tall stone watchtower alone on a dark hill at night, one bright gold lantern burning in its top window, its beam falling across a sleeping camp of small tents',
  patient_dawn:
    'a small monk seen from behind sitting still on a flat rock above a calm sea, an unlit lantern beside him, a slow pale gold dawn just beginning at the horizon',
  twin_chapel:
    'two small stone altars side by side beneath one shared arched roof, one lit with gold candles, the other lit with blue-violet candles, a worn floor between them',
  omen_reader:
    'old wrinkled hands holding a shallow bronze bowl of grey ash, ember-red sparks inside it tracing a ring like an eclipse, thin smoke rising in the dusk',
  lottery_loot:
    'an open iron-bound treasure chest standing alone on a clean marble floor, brilliant gold light pouring up out of it, a single golden ticket of folded paper floating in the light above it, a jewelled sword hilt and a crown inside',
  unbroken_banner:
    'a torn war banner stitched together from many patches of different coloured cloth, still standing upright on a broken battlefield among fallen spears, wind pulling at it',
  second_dawn:
    'two suns over a wide dark sea, a pale fading one high above and a brilliant golden one rising again at the horizon, a tiny kneeling pilgrim on the shore',
  hollow_hourglass:
    'a tall black iron hourglass standing on a dusty road, its glowing golden sand streaming upward from the lower bulb to the upper bulb',
  tithe_box:
    'a heavy old wooden offering box bound in iron with a coin slot, overflowing with gold coins at the foot of a chapel pillar, candles burning around it',
  lantern_of_the_road:
    'a single old iron lantern with a bright gold flame hanging from a short crooked wooden post beside a forest crossroads at night, a wide warm circle of light pushing back thick violet fog, no wires, no cables, no other posts',
  crest_of_the_road:
    'a round bronze medallion engraved with a winding footpath leading to a rising sun, pinned on the breast of a worn dark blue wool travelling cloak, close view, warm lantern light',
  saints_reliquary:
    'an ornate silver reliquary casket with a crystal window, a soft green-gold glow shining from inside, set on dark velvet on a stone altar',
  mercenary_ledger:
    'a thick battered leather ledger lying closed on a sand-strewn arena bench, a dagger stabbed upright through its cover, scattered coins, torchlight',
  smiths_covenant:
    'two hands clasped in a firm oath above a glowing anvil, one the bare scarred hand of a smith, the other in a steel gauntlet, a shining flawless sword lying on the anvil below, sparks',
  thiefs_lantern:
    "a hooded thief in black silhouette holding up a small shuttered iron lantern, one narrow cone of gold light escaping it and falling on a fat coin purse hanging from a rich merchant's belt, night alley",
  seers_eye:
    'a large glass eye with a glowing violet iris resting on a black cloth on a tripod stand, mist swirling around it, tiny dark soldiers reflected in the glass',
  darkened_dawn:
    'a black sun with a burning crimson corona rising over a ruined city skyline where dawn should be, long black shadows reaching across the red plain, birds scattering',
  blood_covenant:
    'a circle of armoured hands reaching in over a dark stone table around one parchment, each palm marked with a red cut, a dish of dark red ink in the middle',
  chronicle_ii:
    'a huge open chronicle on a stone desk whose blank pages rise and turn into a winding road, a tiny young soldier with a pack walking up it into gold light',
  kingmakers_oath_ii:
    "an old priest's hands lowering a plain golden crown toward a kneeling knight with bowed head seen from behind, a candlelit stone altar beyond",
  hollow_sun_favor_ii:
    "gold coins raining down out of a black eclipse sun with a thin gold corona into two cupped open hands, dark wolves' eyes glinting in the shadow below",
  forced_march:
    'a long column of tired soldiers seen from behind, small dark silhouettes with spears and packs, marching over a hill road at dusk past a cold unlit campfire',
  bulwark:
    'a gigantic knight in immensely thick layered dark steel plate armour seen from the front, helmet lowered, planted behind a massive tower shield bristling with broken arrows',
  way_of_the_art:
    'a lone swordmaster in profile in a wide low stance, one flowing ribbon of gold light tracing the curved path of the blade through the dark around the body',
  gamblers_edge:
    'one huge six-sided cube die of carved ivory with round black pips, balanced on one corner in the exact centre of a dark wooden tavern table, scattered gold coins, one candle, violet shadow',
  the_chosen_few:
    'three splendid knights in shining silver armour standing together on a stone stair in bright gold light, a crowd of dim grey soldiers left in shadow behind them',
  the_levy:
    'a ragged crowd of medieval peasants in silhouette climbing over the crest of a bare grassy hill at sunset, holding up pitchforks, scythes and long crude wooden spears against a burning orange sky, open country only',
  stone_vow:
    'an armoured gauntlet laid flat, palm down, on a great mossy foundation stone at the foot of a castle wall, one candle burning on the stone beside it',
  collectors_eye:
    "a brass jeweller's loupe held in fine pale-gloved fingers over a glowing red gemstone on black velvet, the gem huge and brilliant through the lens",
  featherweight:
    'a slender pale silver sword floating weightless above still dark water, balanced on a single drifting white feather, faint ripples below',
  reckless_edge:
    'a bare silver longsword plunging through a storm of orange sparks, its round shield split in two on the ground below, nobody holding it',
  shield_wall:
    'a front row of armoured soldiers standing shoulder to shoulder, big round overlapping steel shields locked rim over rim, helmets and spears showing above them, seen straight from the front, arrows bouncing off',
  standard_of_the_sun_ii:
    'a huge square silk war banner filling the centre, a great golden sun with rays embroidered on its dark crimson cloth, glowing with its own light, held up on a dark hilltop above a ring of small soldiers',
  oathbound_steel:
    'a longsword gripped in an armoured fist, the hand bound to the hilt by a wrapped iron chain and a red ribbon with a wax seal, blade pointing up',
  siegebreaker:
    'a huge iron battering ram cast as a horned ram head smashing through tall wooden castle gates, splinters and dust flying, blazing dusk light pouring through the breach behind it, seen from inside the gate',
  smiths_exile:
    'a lone exiled smith seen from behind walking down an empty snowy road at dusk with a heavy anvil strapped on the back, hammer in hand, trailing glowing embers in the footprints',
  // Start gifts, by gift id (data/blessings.json `gifts`; Armory Stash shares the card above).
  sealed_reliquary:
    'a small ornate silver casket, firmly closed and bound with a crossed crimson ribbon, one round red wax seal medallion pressed on the front where the ribbons meet, a thin line of gold light escaping under the lid',
  fallen_hoard:
    "a fallen knight's empty dented helmet and gauntlet lying in grass beside a spilled purse of rings and jewels, tiny torches of riders approaching on the dark hill behind",
  strangers_scroll:
    'three rolled scrolls tied with red cord lying on a wet doorstep in lantern light, a hooded stranger leaning on a crutch walking away into the rain',
  marked_blade:
    'a gleaming silver longsword lying across dark cloth, a crimson handprint-shaped stain wrapped around the base of its blade, a black wax seal beside it, cold light',
  pilgrims_wager:
    'close view of an open weathered hand tossing one large shining gold coin up into the air, behind it a road forking in two at dusk, one branch lit warm gold, the other vanishing into black shadow',
};

/** Service vignettes (six places). */
export const VIGNETTES = {
  forge:
    'a village forge at dusk: a heavy anvil with a glowing orange blade on it, sparks in the air, a hammer, bellows, racks of swords and axes on the wall, embers in the hearth',
  church:
    'a small stone chapel: rows of votive candles before a worn goddess statue whose face is chipped away, a round stained window showing a black eclipse sun with a thin gold corona',
  shop: 'a frontier village shop counter under a canvas awning at dusk: shelves of potion vials, a weapon rack, brass scales, a coin tray, a hanging lantern',
  arena:
    'a colosseum gate seen from the tunnel: an iron portcullis half raised, sand arena beyond under a dusk sky, torches in brackets, crimson banners',
  ruins:
    'overgrown shrine ruins at night, broken columns and a collapsed dome, a few lanterns and relic goods laid out on a cloth, violet mist',
  caravan:
    'a covered merchant caravan wagon stopped on a dusk road, lanterns hanging from the canopy, open crates of goods, a tethered horse in silhouette',
};

// ── Event vignettes (docs/specs/event-art.md item 2): one wide header illustration per
// story Event in data/events.json, prompted from the event's intro. The Event page
// (src/ui/EventMenu.js) shows it as a band, so the scene is composed for a very wide crop:
// the subject sits right of centre, and the left third is quieter ink for the page's edge.
export const EVENT =
  `${WORLD} Ultra-wide cinematic header illustration of a roadside scene, one story moment, ` +
  'composed for a very wide short crop: the subject sits right of centre at a readable size, the ' +
  'left third is quieter and darker, a low horizon, strong depth, one warm focal light. Any ' +
  'people are small, anonymous figures seen from behind, from the side or in silhouette, never ' +
  'facing the viewer, never recognisable real people; signs, books and banners carry no writing ' +
  'at all. Full-bleed to every edge.';

/** Event vignette subjects, by event id (the first ten, then the twelve Phase 2D events). */
export const EVENTS = {
  old_swordmaster:
    'a woodyard at dusk: a very old woman with a white braid, seen from the side in a plain brown ' +
    'cloak, splitting a log on a chopping block with a wooden practice sword; neat stacks of split ' +
    'firewood, a small cottage with one lit window behind her, chips of wood in the air',
  abandoned_armory:
    'a garrison armoury left in a hurry, seen from the yard at dusk: the heavy door ajar, a pair of ' +
    'boots by the step, a cold iron pot on dead embers, racks of spears and swords visible inside, ' +
    'and deep in the dark a barred inner door with a thin line of violet light under it',
  twin_altar:
    'a standing stone with two faces carved back to back, one face turned to a gold sunrise glow, ' +
    'the other turned to deep violet shadow beneath a black eclipse sun with a thin gold corona; ' +
    'small offerings of candles, bread, ribbons and coins at the foot of both faces, many more ' +
    'before the dark face',
  wounded_courier:
    'an imperial courier in crimson lacquered armour slumped against a mossy stone milestone beside ' +
    'a road at dusk, an arrow through his thigh, one gloved fist tightly clutching a sealed letter ' +
    'with a red wax seal, his horse standing in silhouette behind; no gore',
  deserters_fire:
    'six imperial deserters sitting close around a campfire too small for them in a dusk clearing, ' +
    'crimson lacquered armour pieces dropped in the grass, hands open and empty, wary faces turned ' +
    'toward the dark road, long firelit shadows, nobody holding a weapon',
  the_echo:
    'a crossroads at dusk with a cairn of stacked stones, a battered soldier helmet resting on top, ' +
    'and beside it a faint translucent pale-violet ghostly figure of a young soldier seen from ' +
    'behind, half dissolved into mist, ghost light fading into the road',
  toll_bridge:
    'a rope bridge across a deep river gorge at dusk, a small timber toll hut at the near end with ' +
    'a hanging lantern, and a lone man in silhouette beside it holding a crossbow across his arm ' +
    'and an open ledger book, mist over the water',
  moneylender:
    'a gilded merchant cart on a dusk road with four armoured guards standing at its sides, an ' +
    'ornate chest open on the cart showing gold, a thin man in a long dark coat and very fine pale ' +
    'gloves seen in profile holding a ledger, lanterns on poles, a small cold smile in the lamplight',
  drill_yard:
    'an empty, abandoned military drill yard at dusk with nobody in it, no people at all: straw ' +
    'training dummies slumped on posts, a raked ' +
    'sand pit, a rack of blunted practice blades, a blank wooden signboard on two posts with no ' +
    'writing, a low barracks building with shuttered windows behind',
  quiet_road:
    'an empty country road winding between low hills at dusk, an old stone well with a wooden ' +
    'bucket beside the road, a few small birds perched on the rim of the well and on a hawthorn ' +
    'tree, peaceful and still, soft gold light low on the horizon',
  // Phase 2D events (docs/specs/event-nodes-phase2.md): the twelve added after the first ten.
  sunken_mine:
    'the mouth of a flooded mine shaft in a rocky hillside at dusk: a timber frame over black ' +
    'still water, a rope ladder dropping into it, three tallow torches nailed to the frame, one ' +
    'guttering, cold pale mist breathing out of the dark; nobody in sight, a lone pickaxe leaning ' +
    'on the frame',
  plague_village:
    'a small village gate at dusk seen from the road, no smoke rising from any chimney, a grey ' +
    'rag tied to the gatepost, shuttered cottages behind it with every window dark, one faint ' +
    'yellow candle in a single upstairs window, a thin low mist across the lane, quiet and ' +
    'still; no bodies, no gore',
  merc_contract:
    'a mercenary captain in battered mismatched armour with a sellsword cloak, seen from the side, ' +
    'leaning on a roadside stone milestone and picking his teeth with a nail, a blank paper pinned ' +
    'to the milestone beside him with no writing on it, a few free-company soldiers resting by a ' +
    'cold campfire in the distance, a dusk road',
  cartographer:
    'a woman cartographer seen from the side sitting on the tailboard of a small covered cart at ' +
    'dusk, inking a large map spread across her knees with one pen, another pen behind her ear, ' +
    'rolled maps and ink bottles on the cart, a lantern hanging from a hoop; the map shows only ' +
    'drawn lines of roads and rivers and no writing, a quiet road behind',
  chained_shelf:
    "a shuttered scholar's shop front at dusk on a quiet village lane: a dusty window where a " +
    'single book sits on a short iron chain on a shelf, its pages lifting and turning on their own ' +
    'with a faint violet glow rising from between them, books behind it on dark shelves, a closed ' +
    'door, nobody in sight; no writing anywhere',
  hollow_herald:
    'a lone man in a long grey hooded robe seen from behind standing in the middle of an empty ' +
    'road at dusk, both palms raised to a sky whose edges are darkening and in which a black ' +
    'eclipse sun with a thin gold corona hangs, a few dying embers of gold on the horizon, long ' +
    'shadow stretching toward the viewer, calm and quiet',
  wandering_smith:
    'a travelling smith at a handcart forge set up in the lee of a broken stone wall at dusk, ' +
    'seen from the side in a leather apron, working the bellows with one foot while hammering a ' +
    'glowing blade on a small anvil on the cart, sparks in the air, tools hanging from the cart, ' +
    'the warm forge glow lighting the ruined wall',
  turncoat:
    'a man in plain imperial grey tunic sitting calmly on a grassy road verge at dusk, seen in ' +
    'profile, his boots set neatly beside him, both open empty hands resting on his knees in ' +
    'plain sight, no weapon anywhere, his helmet on the grass, a long empty road behind him ' +
    'under a gold-and-violet sky',
  old_faces:
    'a long grassy ridge at dusk: a small ragged figure in an ill-fitting coat running down the ' +
    'slope toward the viewer with one arm raised, and behind him at the crest several imperial ' +
    'riders on horseback in crimson lacquered armour in dark silhouette, fanning out, spears ' +
    'against the sunset sky, tall grass, dust',
  deserters_revenge:
    'a narrow sunken road between two steep banks at dusk, an ambush place: coils and lengths of ' +
    'rope strung across the road and looped over stakes and a leaning tree, many dark silhouettes ' +
    'of waiting men crouched along the bank tops with lanterns hooded, one gold lantern glow, ' +
    'tension and stillness; no one hanging, no gore',
  collectors:
    "a river ford at dusk with a cart stopped at the water's edge, four tall men in long dark " +
    'coats and fine pale gloves standing in a row seen from the side and behind, and a small ' +
    'clerk at a folding table with a wooden abacus and a closed ledger, lanterns on poles, mist ' +
    'on the water, polite and menacing, no writing',
  bad_map:
    'a crossroads at dusk with a weathered signpost, a large map pinned to the post showing only ' +
    'drawn lines of crossing roads, tidy and with crossings marked by small ink crosses and ' +
    'arrows pointing the wrong ways, no words or letters at all, a long empty road in each ' +
    'direction, one road ending at a dark cliff edge, a faint warm lantern glow',
  // Act V, the Descent (docs/specs/act-v-descent.md §7): the three events of the stair below the
  // capital. Underground, so the road is a stair; every inscription is drawn as marks only.
  came_this_far:
    'the landing of an ancient stone stair deep below the capital: a great rough wall of dark ' +
    'stone cut with row on row of tiny carved name-marks in many different hands, an untidy ' +
    'field of scratches that cannot be read, the last row stopping halfway across; a single ' +
    'small candle burning on the floor at the foot of the wall, one small hooded figure seen from ' +
    'behind studying it, worn steps going down into violet dark on the left',
  last_lantern:
    'a narrow ancient stone stair descending into violet-black darkness, a single hooded iron ' +
    'lantern still lit and set square in the middle of one step, its gold light pooling on the ' +
    'worn stone, a small scrap of blank paper pinned under it; the stair continues down into ' +
    'unlight on the left, a faint far-off ring of violet glow at the very bottom; nobody in ' +
    'sight, still and quiet',
  seers_last_page:
    'a slanted wooden reading desk at the turn of a stone stair underground, stacked with many ' +
    'identical open notebooks, their pages covered in small unreadable scribbles, a quill, an ' +
    'ink bottle and one guttering candle, a stool pushed back, the stair turning away behind it ' +
    'into violet dark; nobody in sight; no legible writing at all',
};

/**
 * Re-prompts for the Phase 2D events after the first four takes were reviewed (the first four
 * keep the subject above, so their raws stay reproducible; takes from `from` on use `subject`;
 * a list holds several, the latest one whose `from` has been reached wins).
 * Why each was redone is in docs/art-direction/events/README.md.
 */
export const EVENT_RETAKES = {
  turncoat: {
    from: 5,
    subject:
      'a man in a plain imperial grey tunic sitting calmly on the grassy verge of a muddy country ' +
      'road at dusk, seen in profile, his boots set neatly beside him and his helmet on the grass, ' +
      'both open empty hands resting on his knees in plain sight, no weapon anywhere, a long rutted ' +
      'dirt track behind him under a gold-and-violet sky; the road is plain earth with wheel ruts, ' +
      'no painted lines or markings of any kind, no fire, no candle',
  },
  sunken_mine: {
    from: 5,
    subject:
      'the mouth of a flooded mine shaft in a rocky hillside at dusk, the whole timber frame ' +
      'visible with open dusk sky above it: a rope ladder dropping down into black still water that ' +
      'has risen to fill the shaft, three tallow torches nailed to the frame, one guttering, cold ' +
      'pale mist breathing out of the dark and drifting low over the water; nobody in sight',
  },
  merc_contract: {
    from: 5,
    subject:
      'a mercenary captain in battered mismatched armour with a sellsword cloak, seen from the ' +
      'side, the whole figure fully inside the frame with clear dusk sky above his head, leaning ' +
      'on a roadside stone milestone and picking his teeth with a nail, a blank paper pinned to the ' +
      'milestone beside him with no writing on it, a few free-company soldiers resting by a cold ' +
      'campfire in the distance, a dusk road',
  },
  came_this_far: {
    from: 5,
    subject:
      'the landing of an ancient stone stair deep underground: a great rough wall of dark stone ' +
      'scored from floor to ceiling with hundreds of short vertical scratches and tally strokes in ' +
      'uneven rows, crude cut marks only, no letterforms, no glyphs, no characters, no runes and no ' +
      'script of any kind, the last row stopping halfway across; a single small candle burning on ' +
      'the floor at the foot of the wall, one small hooded figure seen from behind kneeling before ' +
      'it, the left third of the picture dark worn steps going down into violet dark',
  },
  last_lantern: {
    from: 5,
    subject:
      'inside a vaulted stone stairwell deep underground, a solid stone ceiling and walls close ' +
      'around, no sky and no outdoor landscape anywhere, no people, no handrail: a narrow ancient ' +
      'stair turning down into violet-black dark, one hooded iron lantern still lit and set square ' +
      'in the middle of a step with its gold light pooling on the worn stone, a small blank scrap ' +
      'of paper under it, and far below a faint ring of violet glow; the left third dark and empty',
  },
  hollow_herald: [
    {
      from: 5,
      subject:
        'a lone man in a long grey hooded robe seen from behind standing in the middle of an empty ' +
        'road at dusk, both palms raised to a sky whose edges are darkening; a black eclipse sun with ' +
        'a thin gold corona hangs fully inside the frame with dark sky above it, deep ink-violet ' +
        'dusk, a few dying embers of gold on the low horizon, a long shadow; nothing else on the ' +
        'road: no fire, no camp, no pot, no lantern',
    },
    {
      from: 9,
      subject:
        'a lone man in a long grey hooded robe seen from behind standing on an empty dirt road at ' +
        'dusk, right of centre, both palms raised to the sky; a black eclipse sun with a thin gold ' +
        'corona hangs fully inside the frame above him; very dark overall, deep ink-violet sky and ' +
        'black silhouettes of bare trees and distant ruins, a band of ember gold low on the horizon ' +
        'behind him, a long shadow on the road, the left third of the picture dark and empty; no ' +
        'mist, no haze, no grey sky, no fire, no lantern, nothing else on the road',
    },
  ],
  old_faces: {
    from: 5,
    subject:
      'a long grassy ridge at dusk: a small ragged figure in an ill-fitting coat running down the ' +
      'slope away from the viewer with one arm raised, and behind him on the ridge several imperial ' +
      'riders on horseback in crimson lacquered armour in dark silhouette, fanning out, their ' +
      'spears and helmets fully inside the frame with clear sky above them, tall grass, dust',
  },
  chained_shelf: {
    from: 5,
    subject:
      "a shuttered scholar's shop front at dusk on a quiet village lane: a dusty window with a " +
      'single book sitting in the vertical middle of the frame on a shelf, held by a short iron ' +
      'chain that is clearly visible, its pages lifting and turning on their own with a faint ' +
      'violet glow rising from between them, books on dark shelves behind it, a closed door, ' +
      'nobody in sight; no writing anywhere',
  },
};

/** The subject of an event vignette's take (a retake may swap it; see EVENT_RETAKES). */
export function eventSubject(id, take = 1) {
  const entry = EVENT_RETAKES[id];
  const retakes = entry ? [].concat(entry) : [];
  const latest = retakes.filter((r) => take >= r.from).pop();
  return latest ? latest.subject : EVENTS[id];
}

/** Prompt text for one moment; `take` > 1 asks for another composition of the same subject. */
export function momentPrompt(kind, subject, take = 1) {
  const head = kind === 'card' ? CARD : kind === 'event' ? EVENT : SCENE;
  const variant = take > 1 ? ` Alternative composition ${take}.` : '';
  return `${head}\nSubject: ${subject}.${variant}`;
}
