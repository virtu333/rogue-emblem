---
paths:
  - 'data/mapTemplates.json'
  - 'data/mapSizes.json'
  - 'data/terrain.json'
  - 'data/turnBonus.json'
  - 'src/engine/MapGenerator.js'
  - 'src/engine/TemplateLayout.js'
  - 'src/engine/EnemyFormations.js'
  - 'src/engine/Grid.js'
  - 'src/engine/IceMovement.js'
  - 'src/engine/TurnBonusCalculator.js'
  - 'src/engine/HoldActivation.js'
  - 'src/engine/EngagementScan.js'
  - 'src/ui/forcedMoveProbes.js'
  - 'src/utils/devReviewArmy.js'
  - 'tests/CaravanPassable.test.js'
  - 'tests/EnemyFormations.test.js'
---

# Battle maps, terrain and par

- **mapTemplates.json** holds: 33 zone-based templates (18 rout, 11 seize, 4 escape) incl. tundra/volcanic/castle; 8 formation shapes (Corner Camp, Three Roads, Three Roads Keep, Caught in the Open, Two Camps, the Long Road, Two Gates, the Warband: enemy groups, seeded choices, mirroring; all drawn in runs but the Warband, `enabled: false`; a group's `captain` makes a rout map a defeat of its captains (`BattleObjectives`, the `defeatObjective` run-format capability); docs/specs/map-variety.md, review `&template=<id>`, which fields the act's full army: `utils/devReviewArmy.js`, `&army=N`)
- **mapSizes.json** holds: 10 map size templates by act/phase
- **terrain.json** holds: 20 terrain types (incl. Ice, Lava Crack, Floor, Pillar, Ballista, Swamp, Bog, Acidic Swamp/Bog, and the Vigil's Abyss at index 19: fliers only; the large-maps Gate is reserved index 20)
- **turnBonus.json** holds: Turn par calculation config
- **mapTemplates.json** — Castle templates (corridor_siege, castle_ruins, great_hall) gated to act2+ via `"acts"` field. Escape templates require an `escapeZone` and use endless `repeatingWaves` pursuit reinforcements (active on Normal too — they ARE the objective pressure). `"caravan": false` (chokepoint, great_hall) keeps a template off nodes that rolled a Merchant Caravan (`pickTemplateForNode`); `generateBattle` redraws a caravan node's layout (up to `CARAVAN_PLACEMENT_ATTEMPTS`) before giving up, and a locked map with no caravan drops the route-map tag (`RunManager._settleCaravanPromise`).
  - Optional `enabled: false` (never randomly drawn; a named battle still plays it), `extraEnemies` (1-4 foes over the rolled count, under the density cap), `sizeByAct` (the template's own map size per act, up to 20x13; the act's size roll is still taken), a split start (two `playerSpawn` zones, slots alternating; Formation's spares `playerSpawnBoundsList`, dealt evenly between the groups), `choices` (seeded layout options) and `mirror: 'y'`, and an enemy zone's `group` (`chase` | `hold` with `wakeTurn` | `guard`, an optional `role` front | ranged | flank weighing its classes, filler split by share; hold packs numbered from 100, kept out of `assignHolders`) are `engine/TemplateLayout.js` (`docs/specs/map-variety.md`); a group's `formation` (`strongpoint` | `screen` | `pincer`: `engine/EnemyFormations.js`, placed after every slot's draws, a throne zone's strongpoint ringing the throne) also has the opening checked: `engine/EngagementScan.js` `scanOpening` models the first two phases and `coverOpening` moves any foe the army can strike on turn 1 that fewer than two others answer, no draw (`tests/EnemyFormations.test.js`); a template naming none takes no extra draw and generates as before.
- **terrain.json Ice** — Slides are priced (`engine/IceMovement.js`): stepping onto Ice costs the tile, the first tile slid past it is free, each further tile costs its move cost, and a slide the unit can no longer pay for stops on the ice and ends the move. `Grid.computeMovementRange` (also the harness grid's, never a copy) marks those tiles `slideStop`; `reconstructRangePath` carries the mark on the path's last tile, and `computeEffectivePath` stops a slide early only on a marked path (an A* path always slides to its end). `FogAmbush.pathCostTo` prices slides the same way, so Canto's remaining MOV agrees.
  - A unit another unit's action puts on Ice (Shove, Smite, a weapon-art push or ram) slides too, free, over the same slide: `IceMovement.slideAcrossIce` is the one slide (walking's `resolveIceSlide` and the forced `traceForcedSlide` call it), `ForcedMovement.traceForcedMove` composes a push with it; fliers don't slide, the slide ends on the first non-Ice tile (hazards included) or stops on the last Ice tile at an edge, a unit or ground the move type can't stand on, and a slid tile counts as a tile of the push. A unit moving itself (Pull's puller, art advance/retreat/through/swap, Swap) and teleports don't slide.
  - Previews trace the slide over known units only (`ui/forcedMoveProbes.js`); execution traces the real board, so a hidden unit stops it like a walk's ambush (`docs/specs/utility-abilities.md`).
  - A player's own slide meets the real board the same way (`FogAmbush.fogMoveCut`, which `BattleScene._ambushCut` calls for the walk and for Canto): a hidden unit on a slid tile holds the slide even for a Pass unit (Pass walks through a foe, never slides through one), so the unit rests on the last free ice tile and is ambushed there, and the move ends where it is cut; a hidden unit on the ice entry tile is a normal step for Pass (as a seen occupant is) and the slide starts on the next ice tile, repriced from there, and a step the allowance can no longer pay stops the unit before that unit.
- **The Merchant Caravan is walked through** — every player unit (with or without Pass) crosses the merchant's tile as an ally's and never stops on it; foes and every other NPC stay blocked. `Grid.walksThrough` is the one occupancy rule (own side, the merchant for a player mover, Pass foes), read by `computeMovementRange` and `computePath`; unit-position maps mark the merchant through `PlayerKnowledge.unitPositionEntry` (`isCaravan`), which the scene's previews and the harness both use, and the AI builds its own map without it. A merchant the fog hides is walked through too (`PassMovement.passesHiddenUnit`), but on the last tile or a slid tile it cuts the move as any hidden unit does. Forced moves (Swap, Blink, Shove, Pull, Smite, art pushes) still treat it as blocking (`tests/CaravanPassable.test.js`).
- **turnBonus.json** — Par formula uses sqrt enemy scaling (capped at linear), area/terrain penalties, then `*0.8` and optional difficulty multiplier. See `TurnBonusCalculator.js:calculatePar()` for current logic. Late pressure (`latePressure`): XP/gold decay once more than `startOverPar` (2) turns over par; boss enrage from turn max(par + `bossEnrageMinOverPar` 1, min(`bossEnrageTurn` 12, par + `bossEnrageOverPar` 2)), so never before par + 1 (no par: turn 12; `TurnBonusCalculator.getBossEnrageTurn`, the one rule every reader calls).
