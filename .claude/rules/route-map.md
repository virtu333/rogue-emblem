---
paths:
  - 'src/engine/NodeMapGenerator.js'
  - 'src/engine/PlaceNames.js'
  - 'src/engine/PlaceRecord.js'
  - 'src/engine/RouteRedraw.js'
  - 'src/engine/EclipseSystem.js'
  - 'data/eclipse.json'
  - 'data/places.json'
  - 'src/ui/NodeMapMenu.js'
  - 'src/ui/RouteGraph.js'
  - 'src/ui/loomModel.js'
  - 'src/engine/RoadLines.js'
  - 'src/engine/LieutenantMark.js'
  - 'src/engine/LieutenantSoldiers.js'
  - 'src/ui/lieutenantRing.js'
  - 'src/ui/RouteRedrawController.js'
  - 'tests/EventNodeGeneration.test.js'
---

# The route map and the Eclipse

- **eclipse.json** holds: The Eclipse (visible run clock): shadow gain/relief, fall thresholds, phases
- **places.json** holds: The named places of Acts I to IV (docs/specs/named-places.md): name, kind of ground, a line of its own (the road's lines take turns with it from the second visit); which ground each battle map is
- **Node map rows and types** — `ACT_CONFIG` rows: act1 9, acts 2–4 10, finalBoss 2 (rows 0–1 battles, `rows-2` the Ruins, `rows-1` the boss; with `descent.json` on, the final act is instead the Descent's authored route, built by `RunManager._buildActNodeMap`: see The Descent). A mixed row (2..rows-3) draws exactly one `Math.random()` against the cumulative `NODE_TYPE_WEIGHTS` in `constants.js` (battle < shop < church < else event; act1 .52/.58/.66, acts 2–4 .44/.57/.73), so an extra draw never shifts the node-map stream.
  - An `event` node (`docs/specs/event-nodes.md`) has null `battleParams` until a choice starts a battle, is never converted to a recruit, counts as non-combat in the service-streak repair, and can fall to the Eclipse (`falls.event`, "Swallowed road"). The repair turns a conflicting node into another non-combat type before a battle (`NON_COMBAT_ALTERNATIVES`). The table is tuned per path, not per node: a path meets the same fights, shops and churches as on the 8/9-row maps plus about one event (`tests/EventNodeGeneration.test.js` holds the baseline); retune with a path walk if a pass changes.
- **eclipse.json** — The Eclipse (`docs/specs/eclipse.md`, `EclipseSystem.js`): a battle's shadow is committed only at its victory (`completeBattle({ turnCount, turnPar })`), never mid-battle. Away from battle, events (`EventEffects`), a church's Kindle (`RunManager.kindleSun`) and shadow prices, twists and catches move it too. Node falls transform nodes (never delete); thresholds are computed from `runSeed` + node id; conversions run on their own seeded stream. Late-pressure XP/gold decay past par still applies while it runs.
- **Named places** (`docs/specs/named-places.md`; `data/places.json`, `engine/PlaceNames.js`, pure): every battle, shop and church of Acts I-IV carries `node.place` (not an authored or set-piece stop, or a map that is itself a place), drawn by ground on its own keyed stream; a name only, no rule reads it. Anything that adds a node, changes a node's type or drops one to the dark calls `RunManager.ensurePlaces()` after it. A recruit node has no map (so no name) until its battle locks. Visits are the meta key `placesWalked` (`engine/PlaceRecord.js`): Act II stops go by the empire's number until the save has won there. A road line (`nodeFlavor`, `shopFlavor`, `churchFlavor`, `eliteVictory`) that names something only some stops have is `{ line, at | not: [grounds or place ids] }`; read those pools through `engine/RoadLines.js`, never directly. An elite is `node.battleParams.isElite`; `node.isElite` is never set on a route node. A shop is a "Shop" in every word the player reads; "village" is the battle tile.
- **Goals** are mixed once the road is drawn (`engine/BattleGoalMix.js`, on a stream keyed by stop and redraw): it never adds, drops or moves a stop, and leaves alone any that holds a village, a caravan, an elite, an event's fight, a set piece or the Lieutenant's mark. Anything else that redraws part of a road calls it for the new rows, then `engine/ChestStops.js` `assignChests`, which marks the stops that hold a treasure chest or a hidden shop and gives each village its kind (`villageKind`).
- **Redraw road** (`docs/specs/route-redraw.md`; `engine/RouteRedraw.js`, pure; `ui/RouteRedrawController.js`) — a Valor sink, an entry in the route map's Menu (`routeRedrawPauseEntry`, PauseOverlay `routeRedraw`): the nodes between the party's row and the boss are drawn again (a fresh `generateNodeMap` spliced in, under `withEclipseSeed('route-redraw:<seed>:<act>:<n>:<attempt>')`, never `Math.random`), keeping the map's rules, never more recruit or Colosseum nodes ahead than before, Pilgrim's Road's shop and an Old Sanctum ahead restamped, the Eclipse reapplied, node-keyed run tables pruned of the old road's ids. 300/400/500/650/800 Valor, 5 a run (`run.routeRedraws`, `inert`); never the prologue, a no-upgrade run or the Descent. The run redraws, then `MetaProgressionManager.spendValor`, then the run save; a refusal at either step undoes the redraw (and refunds).
- **The Lieutenant's marked stop** (`docs/specs/lieutenant-marks.md`; `engine/LieutenantMark.js`, `engine/LieutenantSoldiers.js`, pure): on the rungs with `difficulty.json` `lieutenantMarkActs` (Nightfall Acts II-IV, Black Sun I-IV) `RunManager._buildActNodeMap` turns one ordinary battle a road can go round into an elite seize battle, on its own keyed stream, and stamps `battleParams.lieutenantMark` (`inert`). Its garrison is at least a third hooded classes (a mapping, no draw) and always wears the hood. `nodeFallExemption` answers `marked`, so the Eclipse, a start gift's fall and the Cartographer leave it; a redrawn road sets one again if it was ahead. Read it through `isLieutenantMark`. On the map it is a ring only (`ui/lieutenantRing.js`), and its card's line is his (`nodeFlavor.marked`). What the fight plays beside an elite's (red threads, double turns) is his sight: `enemies-and-bosses.md`. Tests: `tests/LieutenantMark.test.js`.
- **The boss stop names its boss** (`BattleScout.bossAt`, drawn by `ui/LoomPanels.js`): name and class, Acts I to III only, read from the map the battle will generate and never locking it. Past Act III the story names them; an authored `bossLine` (the prologue, the Descent) speaks for itself. Tests: `tests/BattleScout.test.js`.
