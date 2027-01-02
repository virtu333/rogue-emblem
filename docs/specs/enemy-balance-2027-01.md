# Enemy balance pass (January 2027)

The owner asked for a balance sweep (2027-01-02). Of what it found among enemies, two changes went
in and one was turned down.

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
