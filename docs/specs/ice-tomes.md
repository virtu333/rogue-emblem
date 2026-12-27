# Ice tomes

Two tomes that trade Might for a slow. Dave's ask (2026-12-27): "one or two more ice tomes - maybe
they are lower on power but can reduce enemy movement by 1 or something".

| Tome | Tier | Mt | Hit | Wt | Price | Found | The fire tome of its tier |
|---|---|---|---|---|---|---|---|
| Hoarfrost | Steel | 5 | 90 | 3 | 1,200 | Act I and II loot and shops | Wildfire 7 / 85 / 4 |
| Deepwinter | Silver | 8 | 85 | 5 | 2,200 | Act III and IV loot and shops | Conflagration 10 / 80 / 6 |

## The slow

- A hit takes 1 Move from its foe through the foe's next phase, then it is gone. It works on a
  counter too: that one lands in the foe's own phase, so it shortens the phase after.
- Hits never add up. A second one starts the slow again.
- Move never goes below 1. A foe with 1 Move is not touched.
- Bosses are slowed like anyone. Bodies that never walk (the Entity, the Iron Guardian, Grasping
  Limbs) are not, nor is a foe whose accessory turns statuses aside ("Immune!").
- Beside Holder of the Breach (−2 to foes standing next to its wielder) the deeper cut counts,
  not both. A foe's own Move buff and the slow add up.
- It is not a status condition: Unbinding does nothing for it.
- Foes, recruits and mercenaries never carry these tomes: `getWeaponByTier` hands out no weapon
  with a `special`.

Threadbind stops a foe outright, twice a battle. The slow is the mild one, every turn.

## How it is built

- Data: a weapon rule `{ kind: 'afterCombat', effect: 'slow', mov: -1 }` (`EpicWeapons`), which
  adds a `weapon_slow` step to the post-combat pipeline the scene and the harness share.
- `engine/MoveSlow.js` (pure) holds the rules. The slow is a timed MOV cut
  (`TimedWeaponArtBuffs`) written into the unit's own Move, so the enemy AI, the danger area, the
  attack preview, Threat Sight and pinned reaches read it with no code of their own, and it rides
  checkpoints and rewinds with the unit. It ends as the striker's side's phase begins, never as
  the foe's does, so what the preview shows is what the foe then has.
- `TimedWeaponArtBuffs` now adds the strongest buff to the deepest cut (a buff used to hide a cut)
  and records the change that really landed after the floor, so Move is given back exactly.
- A Zombie's remains keep its Move without timed buffs (`statsWithoutTimedBuffs`): it used to
  rise with Holder of the Breach's slow for good.
- An older build loads a save that holds one of these tomes and plays it as a plain tome, so no
  run-format capability is needed.

## What the player sees

The forecast's foe side says "If hit: 5 → 4 Move on its next turn"; a slowed foe wears a snowflake
badge (`ui/SlowBadges.js`, which asks each frame who is slowed, hidden with the unit in fog) and
its details say "Slowed · −1 Move through its next turn." The spells use Kira's ice effect and
sound (`fxFamilies` `ice`). Each tome has its own large picture; the small icon is Endgame's, the
icon sheet being full (`WEAPON_ICON_REUSE`).

## How much it does

Measured on 603 boards (Dusk and Black Sun, Acts I to IV, the army advanced, a unit two tiles from
the foe it struck): the slowed foe can reach 2.6 of the army instead of 3.1 (15% fewer), and
strikes someone else than it would have in 12% of cases. It almost always still strikes, since
the caster stands two tiles away. At −2 the figures are 2.2 (29% fewer) and 22%. So the slow
shields the units behind the front line; it does not switch a foe off. `mov` in weapons.json is
the lever if that turns out too mild.

Tests: `tests/IceTomes.test.js`, `tests/EpicWeaponsBattle.test.js` (scene and harness),
`tests/harness/PreviewMatchesEnemyPhase.test.js` (a third of the foes slowed on every board).
