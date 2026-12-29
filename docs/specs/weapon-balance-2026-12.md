# Weapon balance pass (December 2026)

The owner asked for a pass over the outliers (2026-12-29): Twinsworn felt too strong "at 11 might
and attacking twice on defense", and some weapons felt weak. Five weapons change one number each.

| Weapon | Was | Now | Why |
|---|---|---|---|
| Twinsworn | 11 Mt | 8 Mt | The other relics that strike twice are 2 below their Silver weapon; it was level with it, at 95 Hit |
| Wakelight | 5 Mt | 7 Mt | A rare find that fought worse than a Glimmer |
| Pilgrim's Lamp | 5 Mt | 7 Mt | The same |
| Conflagration | Wt 6 | Wt 5 | Early on it felled fewer foes than Fire, for three times the price |
| Crownlight | Wt 5 | Wt 4 | The same beside Glimmer |

The owner kept the tome change to one point: mages gain Speed and Strength as a run goes on, and
the gap closes by itself (from Act III on the tomes are level).

## What was measured

Fights came from 112 simulated runs (28 a rung), each replayed with every weapon of its type in
the unit's hand. "Contested" fights are those where at least one of the compared weapons did not
always fell the foe. Counting only the fights a Silver weapon fails makes Silver look worse than
it is.

Chance to fell the foe in one attack, contested fights:

| Acts III to V | | Acts I and II | |
|---|---|---|---|
| Silver Sword | 49% | Fire | 46% |
| Ragnarok, Daybreak | 57% | Conflagration, Wt 6 | 34% |
| Oathblade | 59% | Conflagration, Wt 5 | 44% |
| Twinsworn, 11 Mt | 78% | Glimmer | 55% |
| Twinsworn, 8 Mt | 69% | Crownlight, Wt 5 | 33% |
| | | Crownlight, Wt 4 | 46% |
| | | Wakelight, 5 Mt | 39% |
| | | Wakelight, 7 Mt | 47% |

When answering an attack in Acts III to V: Silver Sword 14%, Oathblade 26%, Twinsworn 32% at 11 Mt
and 26% at 8.

Enemy mages deal about the same with a lighter tome: they are rarely fast enough to strike twice.

## Left alone, and why

- **Ragnarok, Doomblade, Hermit's Bow** do the most over a whole battle because they answer near
  and far foes. Ragnarok measured the same at 12 Mt.
- **Tallyblade** starts below an Iron Sword and grows without a cap (owner decision,
  `epic-weapons.md`).
- **Namethief** hits softly, but its drain keeps the wielder alive.
- **Breachbolt** is weak as a plain weapon; its art Stormcall more than doubles what it takes off.

## Saves

`engine/LegendaryRelicMigration.js` gives copies already in a save the new number, by delta, so
forges and wear stay. An old copy is one whose number before its own forge and wear steps is still
the old catalog's.

A Crownlight forged to no weight at 5 carries five Weight forges, and at 4 there is room for four.
The fifth comes off: the weapon still weighs nothing, its forge slot is free again, and its price
stays. Left on, it came back as weight while a kept weapon's forges slept in NG+, and the weapon
changed on the next load. None of the other four can reach this: Might has no floor, and a
Conflagration at 5 has room for all five Weight forges.

Tests: `tests/WeaponBalancePass.test.js`, which takes each weapon through two NG+ rides and a
reload in every act.
