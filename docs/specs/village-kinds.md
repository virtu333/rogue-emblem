# What villages give

Four villages in five hang out a sign and give something of their own. The race for them (the tile,
the two bandits, visited or razed) is the same for all: `village-bandit-objectives.md`. Rules in
`engine/VillageKinds.js`, the kind of each stop in `engine/ChestStops.js`, the battle's side in
`ui/VillageController.js`.

| Kind | What the visit gives |
|---|---|
| Plain (no sign) | The act's gold and a random consumable, as before |
| **Smith** | One free Might forge on the visitor's weapon: the one in hand, else the first in the bag that can take it |
| **Scholar** | A scroll: in Act I a basic weapon art, from Act II a skill or an art |
| **Healer** | Every one of the army on the map back to full HP, and a consumable. Winning the battle then mends a lingering injury |
| **Hunter** | An accessory of the act's own list |

- A signed village pays no gold. One with nothing to give this visitor (a smith and a unit with
  nothing to forge, or Smith's Exile) pays the act's village gold instead.
- **Scholar and hunter** draw up to eight names as the map is made (`lootTables.json`
  `villageGifts`). The visit gives the first the army lacks and can use: a skill someone does not
  know, an art that goes on a weapon someone carries and can wield. The item goes to the army's
  scrolls or accessories, which have no limit.
- Act I's scholar has no skill scroll, for the chests' reason (`chests.md`): one sells for 1,250
  gold, and a run starts with 200. Its art scrolls sell for 600.
- A Wounded unit gains nothing from the healer, as from any healing but a staff's.
- The injury ends at the victory commit (`burdenEffectsOnVictory`, `battle.healed`), where every
  burden settles, so a rewind or Continue from Map never has to give one back.

## What the player sees

The route map's tag says "Smith village" and what it gives. In battle the tile carries the kind's
name and sign, its terrain note says what a visit gives (`terrainAsSeen`), and Wait says what this
unit would get ("Free +1 Might", or the gold). The scroll or accessory is named once it is taken.

## Where they are

`assignChests` gives each village stop its kind from the stop's battle seed, so no map, bandit or roll
of an existing seed moves. A stop already drawn in a saved run stays plain, and so do the
prologue's villages and a stop the Lieutenant, an event or the Eclipse holds.

Measured over 100 generated First Light roads, walked at random to the end of Act III: 2.2 villages a
run, 1.9 of them signed, and no signed one in 13 runs of 100.

## Saves

`battleParams.villageKind` and the fields it puts on `config.villageTile` (`kind`, `wares`, `uid`)
are inert: an older build plays the stop as a plain village. The visit changes bags, HP, the convoy,
the scrolls and the accessories, which a resume and a Vision rewind already restore together.

## Trying one

`?devScene=battle&preset=fresh&template=open_field&act=1&village=smith&seed=7`, or `scholar`,
`healer`, `hunter`, `plain`.

Tests: `tests/VillageKinds.test.js`, `tests/VillageController.test.js`,
`tests/harness/HeadlessBattleVillage.test.js`.
