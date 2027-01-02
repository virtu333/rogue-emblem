# Hooded soldiers

The opening film's hooded, red-eyed soldiers are enemies in the game: the Lieutenant's own
troops. It is **a look only**. A hooded Sniper is a Sniper, with the same numbers, weapons, name
and AI; no rule, map, save format or random draw knows about the hood.

## Where they are

| Place | Who wears it |
|---|---|
| The Glass, his mirror lake (wherever it is fought) | every enemy that has the drawing, reinforcements too |
| Forest Ambush and Hunter's Woods in Act III, the red woods | every enemy that has the drawing: about two in a battle of ten, among ordinary troops |
| A stop the Lieutenant marked, in any act (docs/specs/lieutenant-marks.md) | every enemy that has the drawing: a third of the garrison at least, because that stop swaps foot soldiers for these classes |
| The run's first recruit stop in Act I (docs/specs/prologue-chapter.md, "Into the first run") | every Soldier: one at least, because the last slot becomes one when the map drew none |
| Any other battle from Act II on | the same, in about one battle in five |
| The prologue's third chapter, The Seer on the Road | all three Soldiers: his men are after Sera |
| The rest of Act I, the rest of the prologue, the arena | nobody |

Eight classes have the drawing: Soldier, Swordmaster, Hero, General, Paladin, Warrior, Sniper
and Sage (`HOODED_CLASSES`). Everyone else keeps today's look, so a Wyvern Lord at the lake is an
ordinary one. Bosses and named captains keep their own art.

## How it works

- `src/art/hoodedSoldiers.js` decides, per battle, from its place or a stable hash of the run
  and the node (never `Math.random`, which is the battle RNG). The place is the place look's
  (`placeLookFor`), so a red wood and its soldiers cannot come apart.
- `ui/BattlePortraitVariants.js` stores the choice once, as the unit is placed, as its face:
  `unit.portraitVariant = 'enemy_sniper__hood'`. A resume or a rewind keeps it. A battle that was
  suspended before the look existed keeps the faces it has.
- `TracedSprites.tracedKeyFor` shows the map sprite of the same name, or `…__hood-corrupt` for an
  enemy with affixes. The face pool a class draws from (`src/data/portraitVariants.json`) does not
  list the hoods, so nobody wears one by chance.
- An older client does not know the face and draws one of the class's ordinary ones.

## Decisions

- **The prologue names its own.** The rule above never dresses a scripted battle; a prologue
  enemy wears the hood when `data/prologue.json` says `"hood": true`
  (`EnemySpawnGear.applySpawnLoadout`), so it is the same soldiers every time.

- **Iron plate and a wine-red hood.** The film's armour is violet, which in the game already means
  a corrupted enemy.
- **The eyes are redrawn after the trace** (`tools/art/sprite-trace/lib/hood.mjs`): at map size the
  slash is two or three pixels, too small for the tracer to keep. Violet on a corrupted one.
- **A battle is his or it is not.** The first rule dressed a share of the soldiers, but a red wood
  fields only about two of the eight classes, so one wood in four had no hood at all. Now no two
  Soldiers in one battle are dressed differently either.
- **Weapons stay the class's own**, and the hoods are a little smaller than first drawn, so a class
  still reads by its outline and its weapon.

## Art

- Map sprites: `docs/art/sprite-candidates-2026-12-27/sources/hood_<class>.png`, recipes in
  `tools/art/sprite-trace/roster.mjs` (`HOODED_SOLDIERS`), weapon marks in `weapon-marks.mjs`.
  Rebuild with `node tools/art/sprite-trace/cli.mjs bake`, then `rigs`.
- Portraits: `docs/art/portrait-variant-sources/enemy_<class>__hood.png`. Rebuild with
  `node tools/art/pc98/build.mjs --only <ids>`, then `npm run sync-assets`.

## Review

`?devScene=battle&preset=battle_smoke&setPiece=the_glass&act=5&difficulty=dusk` (the lake),
`?devScene=battle&preset=battle_smoke&template=forest_ambush&act=3` (a red wood). `&hooded=all`
dresses every enemy that has the drawing on any map, `&hooded=off` nobody.

Tests: `tests/HoodedSoldiers.test.js`.
