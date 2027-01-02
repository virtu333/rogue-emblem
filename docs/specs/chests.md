# Treasure chests on battle maps

About three in ten of the ordinary battles hold a chest: a side goal off the main road, with a
guard or two, that pays better than the act's usual drops. Rules in `engine/ChestSystem.js` and
`engine/ChestStops.js`, the battle's side in `ui/ChestController.js`.

## Opening one

A closed chest is its own terrain (`Chest`, index 20, which no move type enters), so walks, pushes,
warps, arrivals and the enemy AI treat its tile as a wall.

| Way in | Who | What happens |
|---|---|---|
| **Break Chest** | Any of the player's units with a usable weapon that reaches the chest, while nobody stands on it | Always works and spends the action. The ground that was under the chest comes back with the item lying on it. The first of the player's units to **end an action** there takes it. |
| **Steal: Chest** | A player unit with Steal (the Thief, and the Assassin and Trickster who keep it) | It may walk onto the closed chest (`movementOptionsFor` → `chests`). Steal then takes the item: one action in all. It may also stand there and do something else. |

- Foes never stand on a closed chest, even one with Steal, and never take the item. They may walk
  over a broken one.
- Winning counts as ending the action: a unit that strikes the winning blow from the broken chest's
  tile takes the item (so does anyone else of the army standing there). A battle won with nobody on
  it leaves the item behind.
- What it holds is not shown before it is taken.
- Breaking costs no weapon wear and gives no XP.
- The chest gives its item as the village does: at the end of the action, before the save
  (`BattleActionCompletion`), so Canto onto the tile counts once the ride ends there.

## The item

Drawn when the map is made, from the act's `chestPool` (`data/lootTables.json`): weighted entries,
each one item (`item`) or a list of a loot table (`from`, of act `of`). `npm run validate:data`
checks every name.

| Act | Accessory of the next act | Stat booster | Epic weapon | Skill scroll | Legend weapon |
|---|---|---|---|---|---|
| I | 40% | 30% | 30% | none | none |
| II | 40% | 20% | 20% | 20% | none |
| III | 27% | 18% | 18% | 18% | 18% |
| IV | 30% (its own) | 20% | none | 20% | 30% |

Act I has no skill scroll: one sells for 1,250 gold, and a run starts with 200.

- Goes to: an accessory to the army's accessories and a scroll to its scrolls; a weapon the taker can use, or a consumable, to
  their bag; anything else to the convoy. With no room anywhere the take is refused ("Bag and
  convoy full"), and a broken chest's item stays on its tile.
- A one-per-run weapon carries a second choice, used when the run already has the first.
  Taking one is recorded at the victory (`LegendaryOwnership.adoptHeldLegendaries`), never mid-battle,
  where a rewind can still take it back.
- A weapon arrives forged once under Smith's Exile (`arrivalCopy`).
- The item's uid is fixed with the map, so making it draws nothing, and a rewind makes the same one.

## Where they are

`assignChests` runs over the finished road (after `BattleGoalMix`, and again for a redraw's new
rows) and sets `battleParams.hasChest` on each stop's own roll (`CHEST_CHANCE`, keyed by its battle
seed). Never on the opening battle, or a stop that holds a village, a merchant, a recruit, an
ambush, an event's fight, a set piece, the Eclipse or the Lieutenant's mark; never in the prologue
or Act V. The stop reads "Chest" on the route map. In 150 generated First Light runs a full road
held 2.2, and one run in ten held none.

`placeChest` runs on the finished map, on a stream keyed by battle seed and template, so no map, foe
or roll of an existing seed moves:

1. **Tile**: open ground (Plain, Floor or Sand), a detour of 4 to 8 steps off the shortest way from
   the army to its goal and at least 6 from the army, relaxed in two steps when a map has none. Never
   on a tile the map names, and never where a wall would cut ground off for anyone.
2. **Guards**: one or two of the map's own soldiers are moved beside it with `aiMode: 'guard'`.
   None are added, a boss, a captain or a grouped foe with orders is never moved, and at most a third
   of a garrison stands guard.

A map with no fitting ground (1 in 300) gets no chest, and the route map drops the word once that
map is locked.

Guarding one does not make the fight easier: the same 114 battles in Acts I and II, with and without
a chest the simulated player ignores, are won equally often (90% and 90% in Act I, 53% and 47% in
Act II) and last half a turn longer.

## Saves

`config.chest` is locked with the map; `scene._chestState` (`closed` | `open` | `taken`) is in every
checkpoint with the map's terrain, so a resume and a Vision rewind restore the chest, its tile, the
bags, the convoy, the accessories and the scrolls together. Both need the run-format capability `chest`, which
an older build refuses. `hasChest` alone is inert: an older build plays the stop without one.

## Trying one

`?devScene=battle&preset=fresh&template=open_field&act=1&chest=1&seed=7` puts a chest on the map
and a Thief in the army. Other review routes never hold a chest, since its guards move.

Tests: `tests/ChestSystem.test.js`, `tests/ChestBattle.test.js`, `tests/harness/HeadlessChest.test.js`.
