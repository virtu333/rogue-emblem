# The Lieutenant's and the Emperor's own classes

The Lieutenant was a Hero and the Emperor a General, the same classes the player's recruits and
their own soldiers hold. Each now has a class nobody else can.

| | The Lieutenant: **Glasswalker** | The Emperor: **Autocrat** |
|---|---|---|
| Before | Hero | General |
| Against that class | more Magic, Speed and Resistance; less Strength and Skill; the same HP | more Magic, Speed and Resistance; less Defense; the same HP |
| Movement, weapons | Infantry, Swords (Master) | Armored, Lances (Master), Tomes |
| Skill | Forestall (`vantage`) | Shieldwall (`pavise`) |
| Carries | Foregone alone | his lance; on Nightfall and Black Sun a tome too, where a General had an axe |

Average stats on Black Sun, the seat's own +2 to each included:

| | HP | STR | MAG | SKL | SPD | DEF | RES | LCK |
|---|---|---|---|---|---|---|---|---|
| Hero (before) | 46 | 26 | 6 | 25 | 24 | 18 | 12 | 16 |
| **Glasswalker** | 46 | 19 | 24 | 20 | 28 | 17 | 18 | 16 |
| General (before) | 53 | 28 | 5 | 16 | 10 | 34 | 16 | 13 |
| **Autocrat** | 53 | 27 | 21 | 18 | 15 | 30 | 17 | 13 |

The Autocrat's 15 Speed and 30 Defense on Black Sun are the owner's numbers.
`tests/BossClasses.test.js` holds both and the comparisons of the first table.

## Foregone and Every Ending

**Foregone** is a Magic sword: it strikes with Magic against Resistance, and keeps the Silver
Sword's might, hit, crit, weight and range. Without that the Glasswalker's Magic would do nothing.
Its icon keeps the all-red blade (`itemGrammar.mjs`: no pale core, which other Magic swords have).

It carries **Every Ending** (`legend_every_ending`): one blow at +8 Attack and +20 Hit, and half
of it to each foe on the tiles either side of the target around him (the `arc` of Sweeping
Cleave); never the unit behind him. 6 HP, once a turn, twice a battle, no second strike. He
doubles most units, so against a lone target it does less than his two plain blows. The danger is
standing at his side beside a friend.

## How it works

- The classes are data (`classes.json`), and so is who holds them (`enemies.json` `className`).
  `enemySkills` on a promoted class lists skills an enemy of it always knows. It is not the
  skill's `classInnate`: a skill whose innate classes are all enemy-only can no longer be taught.
- Nobody else reaches them: `ENEMY_ONLY_CLASS_NAMES` (seals, events, recruits) and
  `isNeverCopiedClass` (waves, arena). They have no class sprite; `TracedSprites.js` shows the
  boss wherever his class is shown.
- **Runs already under way** (`engine/BossClasses.js`): a locked map keeps its spawns, so on load
  `reseatLockedBosses` seats the two as their new class. A battle in progress keeps its units as
  saved, the old Foregone included. A save that holds either class needs the `bossClass`
  capability (`RunFormat.js`), so an older build refuses it instead of opening a map with no boss.
- Seating one draws as many dice as seating a Hero or a General did.
- The AI picks between weapons by what each one strikes with (`usesMagic`), so a Magic sword is
  weighed with Magic against Resistance.

## Review routes

- `?devScene=battle&preset=late_act&act=5&descent=1&devNode=gate&difficulty=lunatic&seed=42`: the
  Lieutenant at his door
- `?devScene=battle&preset=late_act&act=4&devNode=boss&difficulty=lunatic&seed=42`: the Emperor

`&act=N` with `devNode=boss` or `gate` brings an army of that act, its lords promoted.
