# Accessory balance pass (December 2026)

The owner asked whether the Anchor Stone should give Defense too, and what else needed balancing
(2026-12-30). Five accessories change.

| Accessory | Was | Now | Why |
|---|---|---|---|
| Anchor Stone | +2 Atk in fights | +2 Atk, +2 Def in fights | It fought about as well as Veteran's Crest, same price, which costs no Move and no swapping |
| Bounty Hunter's Mark | 300 gold a kill | 100 | One wearer earned more than the whole army's kill gold in Act III (about 1,400 against 870 a battle) |
| Phalanx Band | +2 Def, +2 Res | +3 Def, +3 Res | A 3,500 legendary, and with an ally always adjacent only a little better than a Shield Ring |
| Sisters' Mantle | 2,000 gold | 1,500 | Protects about as well as a Shield Ring (1,500) |
| Fatethread Pendant | 1,000 gold | 1,500 | At least as good as a Shield Ring |

## What was measured

160 simulated runs, 40 a rung, gave the fights; about 10,000 were replayed with every accessory
on the same unit. Then 1,018 whole battles in Acts I to III, one wearer changed and nothing else.
Change in how often the wearer falls, in points (34.9% with no accessory; one standard error):

| Accessory | Falls |
|---|---|
| Soothing Stone | -9.1 (1.0) |
| Anchor Stone, new | -8.3 (1.2) |
| Vampire's Bloodshard | -8.2 (0.9) |
| Anchor Stone, old | -5.9 (1.1) |
| Fatethread Pendant | -4.6 (0.9) |
| Shield Ring | -4.2 (0.9) |
| Sisters' Mantle | -3.6 (0.8) |
| Diamond Medallion | -3.1 (0.6) |
| Veteran's Crest | -3.0 (1.0) |

With an ally always adjacent: Phalanx Band -5.8 (0.8) before, -8.4 (0.9) now.

Single fights give an HP bonus fresh every time and show nothing for Move or healing over turns,
so those need whole battles. The script rarely keeps units side by side, so formation items look
weaker than in a player's hands. What Move and swapping are worth was judged, not measured.

## Left alone

- **Counter Seal**: foes were fast enough to strike twice in only 1 to 3% of late fights, but it
  is meant for slow, sturdy units on the harder rungs (owner decision).
- **Diamond Medallion**: slightly below a Shield Ring, since it needs two foes near.
- **Picket Buckler**: beats Nullify Ring on average, on a flier too (owner agrees it is fine).
- **Soothing Stone, Vampire's Bloodshard, Grudge Locket**: strongest in long, costly battles.

## Saves

`AccessoryCatalogMigration.migrateSavedAccessoryNumbers` gives saved copies the new bonuses. All
three live in `combatEffects`, read live; an accessory's `effects` are already added to its
wearer's saved stats. That is why the Anchor Stone's Defense is a bonus in fights, like its
Attack. Saved copies keep the price they were made with.

Tests: `tests/AccessoryBalancePass.test.js`.
