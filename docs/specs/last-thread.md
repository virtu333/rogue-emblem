# The last thread

What a Black Sun run with Edric and Sera can end in. First playable version: the words are the draft
script's and some pictures are stand-ins. Everything it says and every number is in
`data/lastThread.json`; `enabled: false` there turns all of it off, and the run plays as it did.

## Playing one part

`?devScene=lastthread` (the dev server and deploy previews, never the live site) is a page of links to
each part, with the choices that are still open as switches. `utils/devLastThread.js` builds the army
and the save for a part; nothing it does touches the player's own saves.

## Who can take the road

`lastThreadOn(run)`: Black Sun (NG+ included), Edric and Sera the two starting lords in either order,
Sera alive. It is read from the run each time and never stored. Scenes written for a person who has
fallen are said by the strongest living lord, else the strongest recruit (`ui/lastThread/lines.js`).

| Stop | What happens | Where |
|---|---|---|
| Acts I to IV, a captain's marked stop | A line before; after the win a keepsake and two lines | `LastThreadBattle`, `keepsakeCard` |
| Each act's end | A short talk after the act's own lines | `LastThreadBattle.betweenActs` |
| Any rewind | Costs Sera 1 current HP, never her last; one exchange in speech bubbles | `payForRewind`, `onRewound` |
| The Landing | The night before; with all four keepsakes, who he is | `LastThreadMap` |
| The Lieutenant | With four keepsakes, Sera beside him can Talk, and the battle ends as a win | `LastThreadBattle.talk` |
| The Ruins | What Hagen did, if he was named | `LastThreadMap` |
| The last door | Four rewinds given up, one tap each. With fewer than four, the ordinary battle | `LastThreadMap.door` |
| The Entity | The last battle, below | `engine/LastBattle.js` |

The record is `run.lastThread` (a `RUN_FORMAT_FIELDS` key, absent until something is written): the
keepsakes, the people who stood up again because of a rewind, the promise, `named`, `tied`, `given`,
`won`. Deaths are recorded in the rewind's own write (`BattleRewindTransaction.js`), and go again when
the battle they happened in is taken back to the map.

## The last battle

`battleParams.lastBattle` is set for a tied run's finale only. The phases, in `state.phase`:

1. `nameless`. Every unit loses its name (the class shows), its epithet, one skill and 1 in each stat.
   What was taken is on `unit._taken`, and the serializer writes the unit whole, so a save never holds
   a nameless soldier. The Entity stands on a bar of `firstBar` and cannot go below 1.
2. `taken`. That bar is empty: it fills again to `secondBar`, the army loses half its health and goes
   back to where it began, and the copies, Hollowed and Grasping Limbs come. Turn ends, no enemy acts.
   The rules settle and are saved before anything is drawn.
3. `named`. Sera's Ring: names, skills, stats and health come back, the copies lose theirs, Emrys joins
   for this battle only, and `visionsBack` rewinds return. The second bar can now go to 0.

Both bars scale with what the run gives the Entity (`plainHP` is an unchanged Black Sun run's). If Sera
falls, the bar becomes the ordinary one with the damage so far kept, and the win is an ordinary win.
Emrys kneels at 1 HP and cannot die. A rewind restores the phase with the board.

The rules are pure and tested directly (`tests/LastThread.test.js`). The headless harness does not run
this battle yet: `HeadlessBattle.js` is at its line budget.

## The ending

`Ending.js` plays eight scenes after the victory is saved: `blow`, `give`, `cloth`, `under`, `fate`,
`rescue`, `dawn`, `fin`. The units never move: what the map scenes move are pictures. Each scene has a
Skip, and a scene that fails to draw is passed over. Closing the game during it loses only the show.

The cutscenes are code: a shot is `{ ms, paint(f, t, stage) }` on one 480x270 picture
(`FilmStage.js`, `src/art/lastThread/`). Reduced motion shows each shot's `rest` moment.

`run.lastThread.won` is written with the victory. The payout reads it: `rules.reward.first` or
`.again`, flat, not multiplied by the rung, and the milestone `lastThread:done` is earned in the same
write. From then on the loom at camp is whole, Home Base has its own track, the battle's two scenes are
short, and the ending asks whether to watch it.

## Sound

The keys are `TRUE_FINALE` (`utils/musicConfig.js`) and `ui/lastThread/cues.js`.
`BattleMusicController` has three calls for the battle: `holdTheme` (phase 1), `hush` (phase 2) and
`release` (the bell, or `at: 'ordinary'` when the battle becomes an ordinary one).

## Left out of this version

- The first thing bought from Hagen that night is not free.
- The talk is written for Edric and Sera; other pairs keep the game's usual lines.
- `cloth` shots 2 and 3, both `rescue` shots and the last picture are made from stills that existed.
