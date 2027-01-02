# Map variety: template groups, layout choices, mirroring

Status: built (October 2026; goals, captains and the castle and swamp versions January 2027). The survey and the full proposal (six shapes, later
slices) are in the project's review notes; this file records what the code does.

## Why

Every procedural template put the army on the left edge and the whole enemy force on the right,
and on rout maps every enemy charges from turn 1, so a battle played as one front. Eight
templates were one shape (a middle band with a crossing), 82% of Act IV rout maps because the
tundra and volcano biomes had only band templates.

## Template fields (engine/TemplateLayout.js, pure)

All optional; a template that names none draws and generates exactly what it did before.

| Field | Meaning |
|---|---|
| `enabled: false` | Never drawn by a random pick (`pickTemplate`, `pickTemplateForNode`, via `isTemplateDrawable`). A battle that names it (`templateId`, the dev route) still plays it. New shapes ship this way until they have been checked and played. |
| `minRow: N` | Never on an act's rows before N. |
| `weight: N` | N chances in the pick where another template has one (default 1). One draw either way. |
| `rescue: true` | Drawn only for a Rescue (see Goals). Needs the rout pool and exactly one captain, named Captor. |
| `choices: [{ id, options: [{ weight?, zones, features? }] }]` | One option per choice is taken for the battle and its zones/features added to the template's. One draw per choice. Option zones may add only an `enemySpawn` zone that carries a group; no Throne. |
| `mirror: 'y'` | The battle flips the template top to bottom half the time (one draw): zones, structures, `escapeZone`, features (`topRight` ↔ `bottomRight`) and reinforcement edges (`top` ↔ `bottom`). Refused beside the tile-placed fields (`hybridArena`, `phaseTerrainOverrides`, `entitySpawn`) and `scriptedWaves`. |
| `extraEnemies: N` | 1-4 more foes than the battle rolled, still under the map's density cap. No draw. |
| two `playerSpawn` zones | A split start: the army deploys in two groups. The deploy count is shared, the first zone taking the larger half (a zone too small passes its overflow to the other), and the slots alternate between the zones (Edric's first slot in the first zone, the second unit's in the second, ...), so auto-placement splits the army and Formation lets the player move units between groups. The generator opens a way from the first group to the second as it does to the foes, and Formation's spare tiles come from both zones, dealt so each group ends with as many tiles as it can (`FormationPlacement.pickFormationSpares`; one zone draws as before). No more than two. |
| `sizeByAct: { act2: [cols, rows], ... }` | The map's size in each act the template lists, in place of the act's size from `mapSizes.json` (a long, narrow road). 10x7 to 20x13: 20 columns fill the 640 px board, 13 rows is the final boss's arena. Needs `acts`, a size for each, and no `fixedSize`. No draw: the act's size roll is still taken first. |
| zone `group: { id, share, ai, wakeTurn?, role?, formation? }` | On an `enemySpawn` zone. Filler enemies are split among groups by share (largest remainder; a hold group below 2 folds into the largest other group). `ai`: `chase` (today's), `hold` (one hold pack, `engine/HoldActivation.js`: wakes when its Danger is entered, one is hurt or falls, or on `wakeTurn`, required on rout), `guard` (keeps its post). Clerics and Necromancers keep their own roles. `role` (`GROUP_ROLES`: `front` armour and foot soldiers, `ranged` archers, mages and the odd healer, `flank` riders and fliers) weighs the classes the group's foes are drawn from, in place of the template's `enemyWeights`; the act's pool still decides what exists. Same draws as without a role. |
| group `captain: { name }` | Rout templates only, on a base zone (never a choice's: the route map names the captains before the battle). The group's strongest foe (the earlier on a tie; a healer, Necromancer or Zombie only when the group has nobody else) becomes its captain: the name, an authored id `captain_<group id>` and the elite captain's level (`CaptainLevel.captainLevelFor`) when that is higher than its own. It keeps its group's orders and never carries. The map becomes a defeat of the captains (`BattleObjectives`, `{ id: 'captains', kind: 'defeat', targets, label }`: "the captains", or a lone one's own name), its legacy family still `rout`: kill the captains and the rest need not fall; waves keep coming, so a slow dive costs. Par is a rout's plus the template's `parBonus` (`battleParMapParams`): `defeat`'s base gave about three turns too many. Give a captain's group `ai: 'guard'`: in a hold or chase group the captain runs at the army and falls by turn 3. A captain group always fields its captain (a hold group a pack of two), taken from the largest group. The route card, the tooltip and the deploy screen read the captains from the template (`ObjectivePreview.previewObjectives(params, setPieces, mapTemplates)`); in battle each target wears a pale diamond first in its pip row. Never on a boss's map. No draw. |

| group `formation` | `strongpoint`, `screen` or `pincer`: the group stands together facing the army (see Formations and the opening). A template with one has its opening checked. |

The draws come from the battle's own seeded stream inside `generateBattle`, after the template
pick, and only for a template with `choices` or `mirror`. A template-group hold pack is numbered
from 100 (`TEMPLATE_GROUP_PACK_BASE`) and its spawns are kept out of the rung's
`assignHolders`, so the two never share a pack.

A locked map writes only fields every shipped client plays (`aiMode`, `holdPack`,
`holdPackSize`, `holdWakeTurn`) plus two inert records, `battleConfig.templateChoices` and
`enemySpawn.templateGroup` (`RUN_FORMAT_FIELDS`), and `battleConfig.mirrored` (read by the
formation's spare tiles).

A captains map also writes `battleConfig.objectives` and the captains' `authoredId` and `name`.
The model is the run-format guard's `defeatObjective` capability (`RunFormat.js`), so a run that
locks one is refused by an older client and kept off the cloud while
`CloudSync.CLOUD_SAFE_RUN_FORMAT` is 1, as a Descent run is. Most runs now lock one, so on a
build with cloud saves most runs stay on the device until that constant is raised.

`validateTemplateLayout` (run by `npm run validate:data`) refuses unknown keys, bad shares or
AI modes, a `wakeTurn` outside 2-12 or on a non-hold group, a rout hold group with no wake turn,
ungrouped enemy zones beside grouped ones, more than two `playerSpawn` zones, a captain off a rout
template, on a choice's zone or with a name over 18 characters, and the mirror/choice misuses
above.

## Formations and the opening

The owner's complaint on the first passes: a foe near the army's camp could be picked off on
the first player phase with nobody to punish it, because each group's foes took their own tiles
anywhere in their zone. Two fixes, both only for a template whose groups name a `formation`
(every other template draws and generates exactly as before).

**Formations** (`engine/EnemyFormations.js`, pure, `placeFormation`). A formation group's slots
draw class, level and gear as before, but take no tile in the slot loop; once every slot is
drawn, each formation group is placed in group order on its zone's free tiles, facing the army's
start (the frame's `f` is toward the army, `s` across its way):

- `strongpoint`: an anchor on the best cover (a tile's and its neighbours' DEF and Avoid), the
  strongest foe (the captain, `TemplateLayout.captainIndexOf`) on it, the rest within 3 of it
  and 2 of someone already placed: blades on the side facing the army, bows, tomes and staves
  behind. A zone that holds the throne rings the throne instead (the anchor beside it, no side
  favoured), so a seize garrison stands between every gate and its boss.
- `screen`: a line across the army's way at the front of the zone, neighbours two apart, the
  back line one step behind the gaps.
- `pincer`: two knots at the far ends of the zone across the army's way, the group dealt
  between them (front and back in turn), so whoever walks between is struck from both sides. Under
  four, one strongpoint.

Each pick is among the three best tiles within 2 points of the best, weighted 3:2:1 (one draw):
the shape is recognisable from across the map, its exact tiles are not. A member the shape cannot
fit takes the free tile nearest the group (no draw); one with nowhere to stand is dropped, as an
ordinary slot always was.

**The opening** (`engine/EngagementScan.js`, pure, `scanOpening`). A model of the first two
phases from the spawns alone: which foes the army can strike on its first phase (reach by act,
`PLAYER_REACH_BY_ACT`: foot move 4 then 5 from Act III and strike 1-2, riders 5 then 6, fliers;
foes block), and for each, how many other foes could answer the striker on the first enemy phase
from the tile that suits the striker best (`support`): a charging foe that can reach the tile, a
holder (its Danger zone wakes it, as does a packmate hurt), a guard only within 3 of its post, a
seize boss only within one tile of its throne, a healer never. It also gives each foe's contact
turn and counts start tiles boxed in by charging foes, for surveys. After the groups' orders and
the seize guard roll, `coverOpening` moves each foe the army can strike on turn 1 that fewer
than two others answer (`MIN_OPENING_SUPPORT`) to the free tile of its group's zone nearest its
group where it is out of reach or answered (no draw); a boss never moves.

Measured over 40 seeds per act (Nightfall, the act's full deploy): under the opening model, free
picks per map on Two Gates fell from 1.2-1.6 to 0, on the Warband from 0.2-0.4 to 0, everywhere
else to 0 (zero free picks under the opening model, which is only a model); the nearest
groupmate stands 1.2-1.5 tiles away, down from about 2. Generation costs about 1-3 ms more on a
formation map.

**Checked against the game's own rules** before the shapes were switched on (Oct 2026; a scratch
harness, not kept: real run armies from the full-run driver at Act II First Light, Act II and
Act III Nightfall, 6 seeds, fog forced off; every turn-1 strike `HeadlessBattle` allows, then
the real enemy phase with enemy Canto). The model counts foes that *can* answer; the AI chooses
its own targets, so the striker itself is often left alone while the army is struck elsewhere.
A strike after which no foe struck anyone in the enemy phase (a truly free pick) came 0-0.33
times a map on the shapes, against 0-0.5 on the live seize maps; Corner Camp's turn-1 strikes
are a brawl (2.7 strikable foes a map, the army always struck back). Pace with the scripted
tactician (invincible, 10 seeds a cell, Act II First Light to Act IV Nightfall): the first
fight comes on turn 1-3 (Three Roads' 3 is the slowest; live maps 1-2.5), and the turns from
two foes left to the end are within a turn or two of the live rout maps, except Three Roads,
whose road group guarded its post to the end (4-15 turns); it now holds until turn 5 instead.

## Shapes

| Id | Objective | Acts | State | Shape |
|---|---|---|---|---|
| `corner_camp` | rout | 2-4 | on | Army in a corner; a raiding party of riders (`flank`) charges down the near edge into it while the main force comes from the far corner; a third group either holds along the other near edge (wakes turn 3) or raids from the top middle (seeded). Two extra foes (they raise par as any foe does). Mirrored. |
| `three_roads` | rout (defeat) | 2-4 | on | Two walls split the map into a fast middle road (a ranged group guards it under the Road Captain, ballista) and two forest side lanes, each wall with one seeded gap. Par +3. |
| `three_roads_keep` | seize | 2-4 | on | Three Roads with a keep and the throne at the road's end; waves from top and bottom. Par +1. |
| `long_road` | seize | 2-4 | on | 20 columns long and 10-12 rows deep: a road through a pass between two cliff bands, a forest track along each edge. A picket of riders (`flank`) meets the army on the road, a ranged group waits on one track (seeded; the other track has a gap through its cliff) and wakes when you come near or on turn 4, and a `front` garrison guards the keep and its throne. Pursuit comes from behind (the left edge) on the higher rungs. One extra foe. |
| `two_gates` | seize | 2-4 | on | A walled keep in the middle with the throne at its centre; the army comes at it in two companies, one at the west gate and one at the south (mirrored: the north). A `front` garrison holds round the throne until the army comes in reach, riders (`flank`) sally from the far corner in a screen, and a seeded third gate (north or east) opens beside a ranged tower group that holds until disturbed or turn 3. 18x12 / 20x13 / 20x13. |
| `caught_in_the_open` | rout | 2-4 | on | Army a little in from the left on open ground, the main body ahead in a screen; riders (`flank`) wait in pods ahead above and below (or one big pod, seeded) and wake when you come near or on turn 3. 18x11 / 20x12 / 20x13. One extra foe. Mirrored. |
| `two_camps` | rout (defeat) | 2-4 | on | A ridge splits the far side into two camps: one charges, the other is a fortified `front` camp that guards its post under the Camp Captain. Which is which is mirrored; the ridge's gap is seeded. One extra foe. |
| `warband` | rout (defeat) | 2-4 | on | Two camps behind a ridge, each with a captain: the riders' camp (`flank`, holds until disturbed or turn 4) and the camp proper (`ranged`, guards its post). A `front` screen in the middle charges. Defeat both captains to win; the rest need not fall, but waves keep coming from the right and top. Mirrored. One extra foe. |
| `bandit_captain` | rout (defeat) | 1 | on | The Bandit Camp: a line of bandits charges out of the trees while their captain stays at the camp behind, guarding it. Not on the act's first stop; two chances in the pick. Mirrored, its side cover seeded. |
| `two_camps_hall`, `three_roads_hall`, `warband_hall` | rout (defeat) | 2-4 | on | The same shapes in a castle: floor, pillars and walls for grass, trees and hills. |
| `corner_camp_mire`, `caught_mire`, `warband_mire` | rout; rout; rout (defeat) | 2-4 | on | The same shapes in a swamp, with bog and swamp across the open ground. |
| `rescue_camp`, `rescue_cells`, `rescue_stockade` | rescue | 1-4; 2-4; 2-4 | on | Open country, a castle, a swamp. A squad charges from the middle; the Captor and their guards hold in the far corner beside the prisoner until disturbed or turn 6. Mirrored. |
| `snowbound_woods` | rout | 4 | live | Tundra forest ambush (not a band). |
| `ashen_ridge` | rout | 4 | live | Volcano ridge with a central ballista (not a band). |

The two live Act IV shapes cut the band share of Act IV rout maps from 82% to 63% (300 route
maps per act; Acts I-III unchanged).

## Goals (January 2027)

Left to the generator, 87% of the battles before a boss asked for the same thing: defeat everyone.
The captains maps above ask for one or two named foes instead, and `engine/BattleGoalMix.js` goes
over the finished road (`RunManager._buildActNodeMap`, and `RouteRedraw` for the rows it draws):

- **More Escapes.** One ordinary rout in five (from row 2; row 3 in Act I) becomes an Escape on a
  map of its own, at an ordinary battle's rewards. An Escape the generator drew is still an elite.
  Never beside another Escape, nor on a stop with a village or a caravan. In Act I the pursuit of
  every Escape starts two turns later.
- **Rescue.** Half the recruit stops (`battleParams.rescue`). The recruit is a prisoner beside the
  Captor; the battle is won when the Captor is down and a lord has Talked to the prisoner, in
  either order (`engine/RescueObjective.js`). Foes never strike, chase or wake for a prisoner, so a
  player who wants the experience can clear the field and Talk last. Once free they are a soldier
  like any other. The route card, the battle's goal line, the banner over the recruit, Help and the
  first recruit note all say so. An older client plays an ordinary recruit battle or a defeat.

Each stop rolls once on a stream keyed by the run's seed, the act, the redraw and the stop, so this pass moves no
road, map or loot. (The new maps join the pool, so a new run on an old seed can draw others.) Measured over 1,000 generated runs each: "defeat
everyone" is 50% of the battles before the boss on First Light (Act I 62%, II 46%, III 43%) and 52%
on Nightfall, where Act IV's snow and fire country has no captains map yet (65%). A First Light run
meets an Escape 75% of the time, a Rescue 77%, a captains map 99%. Any recruit battle that is no
Rescue stays a plain rout.

Harness win rates against the stop each stands in for (30 seeds, First Light, the scripted
tactician): in Act I the Bandit Camp 96% and the Escapes 82-89% against 86%, a Rescue 89% against
93%; in Act II a Rescue 53-67% against 73%. The other new maps (12 seeds) 33-75% against 25%.

## Checks

- `tests/TemplateLayout.test.js`: legacy templates unchanged and drawing nothing, exact mirror,
  switched-off templates never drawn, group counts and orders, rung packs kept apart, a hold
  group waking on its turn in the harness, determinism, the validator.
- `tests/TemplateCaptains.test.js`: one captain per captain group (its strongest, in its zone,
  at the captain level), no draw, the model and its family, the battle's end, the route map's and
  deploy screen's words, the split floor, the validator.
- `tests/BattleGoalMix.test.js`: the shares above, which stops may change, the keyed stream, a
  redraw, the prologue left alone. `tests/RescueObjective.test.js`: the win in either order, the
  foes' mercy and its end, the seat, the save, the words.
- `tests/EnemyFormations.test.js`: the scan's reach and answers worked by hand, the cover (moves a
  lone foe out of reach beside its group, inside its zone, no draw; leaves a boss), each shape's
  geometry, draws only from its stream, and every shipped formation map over acts, rungs and
  seeds: no foe the army can strike on turn 1 left unanswered, no group member alone.
- `tests/harness/TemplateBattles.test.js`: a run's army at the act's first route battle, fought
  as the node was and on each new shape (tactician and scripted agents): invariants, no hung
  battle, a win-rate floor; prints win rate and turns against par.
- A `?devScene=battle` route that names no map draws no captains map (`utils/devPlainMaps.js`): browser fixtures clear the field or place their own foes there.
- Review: `?devScene=battle&preset=battle_smoke&template=<id>&act=N` (Act I needs `preset=fresh`; a `rescue_*` map opens on the act's first recruit stop). The review fields the act's full deploy (`DEPLOY_LIMITS` max) so the foe count is a real battle's: the run's units levelled to the act and recruits from the act's `recruits.json` pool at its top level with the act's weapon tier (`utils/devReviewArmy.js`, seeded); `&army=N` sets the size, `&army=0` keeps the starter roster.

## Next

Further shapes (corner keep, side exit) and the
owner's later ideas (indoor rooms with treasure, soft clocks, encounter roles, map-quality
metrics in the harness).
