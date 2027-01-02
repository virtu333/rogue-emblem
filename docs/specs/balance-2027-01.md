# Balance pass (January 2027)

The owner asked for a balance sweep (2027-01-02) and set every number here.

## Skills and Astrid

| | Was | Now | Worth before | Worth now |
|---|---|---|---|---|
| Drain | Heals 25% of damage dealt | 20% | 12.9 | 10.4 |
| Juggernaut | +3 damage | +2 damage | 11.2 | 8.0 |
| Hellfire Charge | +5 Atk when attacking | +6 | 8.4 | 9.3 |
| Skirmisher | +10 Hit, +5 Avoid when attacking | +15, +10 | 2.4 | 3.0 |
| Unyielding | Foes can't double | The same, and +1 Def and Res | 0.3 | 2.5 |
| Defiant | +4 Def and Res at a quarter of HP or less | At half HP or less | 0.7 | 2.5 |
| Spellward | Skill% chance to halve magic | 2 x Skill + 20% | 0.2 | 0.8 |
| Stifle, Warded Advance | | Retired: nothing gives them | 0.0, 0.3 | |
| Astrid | 8 base Speed | 10 | | |

"Worth" is damage added plus health saved, in percent of a health bar, over one attack made and one
taken, from about 1,400 sampled fights replayed on the same dice. Spellward scores low because few
blows are magic. Against a spell it is worth about 2 Resistance in Act II, 3 in Act III and 4 to 5
from Act IV on (before: 1, 1 and 2), on the average hero.

Unyielding is meant for slow units, which the average hero in these fights is not. Saved heroes,
scrolls and accessories keep a retired skill (`.claude/rules/skills-and-arts.md`).

## Two axe arts

| | Was | Now | Worth using before | Now |
|---|---|---|---|---|
| Gamble (4 HP, −15 Hit) | +7 Atk | +10 | 25% | 41% |
| Shieldwall Strike (6 HP, halves the answer) | +15 Hit | +15 Hit, +4 Atk | 9% | 27% |

"Worth using" is the share of 91 simulated axe attacks, those a plain strike would not surely win,
where the art raised the chance of a kill by 20 points or more. No enemy carries either art.

## Enemies

Of what the sweep found among enemies, two changes went in and one was turned down.

| Foe | Change |
|---|---|
| Fighter, Warrior, Berserker, from Act II on | +4 Skill (`enemies.json` `classStatBonuses`) |
| Berserker King (Act III) | +10 HP, +3 Defense, +2 Skill of his own (`statBonus`), so +6 Skill with his class's |
| Iron Wall (Act III) | None: the owner wants him to need a mage |

Rules: `src/engine/EnemySpawnStats.js`. Act I, the player's recruits of those classes and arena
challengers are as they were.

## Why

Armies gain Avoid faster than axe fighters gain Skill. Over 877 simulated runs an enemy Fighter's
chance to hit fell act by act, while sword foes never averaged below 68%.

| | Act I | Act II | Act III | Act IV |
|---|---|---|---|---|
| Enemy Fighter's chance to hit | 63% | 47% | 32% | 21% |
| Health an axe attack took, before | | 10.7% | 9.3% | 6.1% |
| Health an axe attack took, +4 Skill | | 13.6% | 12.1% | 8.5% |

The Act III bosses each fought the same 170 armies:

| | Damage he dealt in the battle | Turns | Battles not finished in 24 turns |
|---|---|---|---|
| Berserker King, before | 7.4 | 14.3 | 4% |
| Berserker King, now | 15.2 | 15.9 | 8% |
| Blade Lord | | | 7% |
| Iron Wall | 45 | | 51% |

Armies with a mage failed to finish the Iron Wall in 39% of their battles, those without in 68%
(Nightfall: 7% and 64%).

Whole runs with the changes, on the same 567 seeds (First Light, Dusk and Nightfall), are no harder
overall: heroes fall about as often in each act as before. An enemy axe fighter does about a third
more damage per exchange, and the Berserker King's battle went from 6.3 to 15.4 damage dealt and
from 16.0 to 18.2 turns.

The simulated player seldom promotes and leaves gold unspent, so these compare one version with
another. They don't say how hard the game is for a person.
