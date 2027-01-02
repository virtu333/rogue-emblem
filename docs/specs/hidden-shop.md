# Hidden shops on battle maps

Some ordinary battles hold a trader's stall: three rare items, of which the army may buy one. Rules
in `engine/HiddenShop.js`, its stops in `engine/ChestStops.js`, the battle's side in
`ui/HiddenShopController.js` and `ui/HiddenShopMenu.js`.

## Buying

- A player unit standing on the stall has **Shop** in its menu. Looking is free: a unit that only
  looked may still act, or take its move back.
- Buying is the unit's action, and the stall closes. One purchase a battle.
- It is paid from the run's gold. What this battle has earned so far comes with the victory, so it
  does not count yet.
- The item goes where a chest's would (`chests.md`, "The item"); with no room anywhere it cannot be
  bought. An unarmed buyer equips a weapon it can use, and Smith's Exile forges it, as in any shop.
- The stall is no terrain: the ground keeps its rules, everyone may cross it, and a foe standing on
  it only keeps the player out. Foes never buy. No soldier is moved to guard it, since the detour
  and the gold are its price.
- A purchase counts as a shop's for the Self-Reliant achievement, at the victory
  (`recordVictoryFeats`), so a rewind takes it back too.

## What it sells

Three shelves an act (`data/lootTables.json` `hiddenShop`), each a step above the act's usual drops:

| Act | Accessory | Weapon | Scroll |
|---|---|---|---|
| I | of Act II | Epic | seven milder skills |
| II | of Act III | Epic | of Act III |
| III | of Act IV | Legend | of Act III |
| IV | of Act IV | Legend | of Act IV |

Act I lists its scrolls by name: none of the strong early ones, and none of the skills Act I never shows.

The map draws up to five names a shelf. As the battle starts each shelf settles on the first the
army can use and lacks: a weapon someone can wield and the run has not had, an accessory or a scroll
it does not hold. The names are then saved with the battle, so a recruit never changes them.

**Price:** 75% of what a shop of the act asks (`actShopPrice`, the rung's multiplier and the
blessings' discount). That stays above the half an item sells for. Legend weapons have no catalog
price, so their shelf gives one (6,000 before the act's markup).

## Where they are

Each stop that could hold a chest and has none rolls `HIDDEN_SHOP_CHANCE` from its own battle seed.
The route map never says so: the first the player knows is the stall on the map. It stands by the
chest's rule for a tile (`pickSideTile`: open ground, off the road, away from the army), on a stream
of its own, so no map, foe or roll of an existing seed moves.

Measured over 100 generated First Light roads, walked at random to the end of Act III: one shop a run
on average, and none in four runs of ten. Nightfall, with its fourth act: 1.2, and none in three of ten.

## Saves

`battleParams.hasHiddenShop`, `config.hiddenShop` and a checkpoint's `hiddenShopState` are all inert:
an older build plays the same map without a stall. A resume and a Vision rewind restore the stall
with the gold, the bags, the convoy, the accessories and the scrolls. Names in `wares` are renamed
with the catalog (`ItemNameMigration`).

## Trying one

`?devScene=battle&preset=fresh&template=open_field&act=1&shop=1&seed=7` puts a stall on the map and
2,500 gold in the purse.

The headless battle knows nothing of stalls: its simulated players never buy from one.

Tests: `tests/HiddenShop.test.js`, `tests/HiddenShopBattle.test.js`.
