---
paths:
  - 'data/lastThread.json'
  - 'src/**/lastThread/**'
  - 'src/engine/LastThread.js'
  - 'src/engine/LastBattle.js'
  - 'src/engine/TakenNames.js'
  - 'src/engine/Truce.js'
  - 'src/utils/devLastThread.js'
  - 'tests/LastThread*'
  - 'tests/Truce.test.js'
---

# The last thread

Spec: `docs/specs/last-thread.md`. Play a part with `?devScene=lastthread`.

- Words and numbers are in `data/lastThread.json`; the rules are `engine/LastThread.js` (the road) and
  `engine/LastBattle.js` (the battle), pure. `ui/lastThread/LastThreadBattle.js` is made by
  `lastThreadOf(scene)` and is a no-op in every other battle: a call to it from a shared file is one line.
- **Settle, save, then show.** Each turn of the battle (the bar refilled, the bell, his name, the win) is
  applied and saved before its scene. A scene only draws, and Skip or a failure loses only the drawing.
- **A nameless unit still has its name** in `unit._taken`. Whatever must know who a unit is reads
  `trueNameOf` / `lookOf` (`engine/TakenNames.js`), never `unit.name`; the serializer writes it whole.
- **The one who joins is never saved with the roster**: he leaves the field in `beforeVictory`.
- The payout (`engine/RunPayout.js`) pays `rules.reward` from `run.lastThread.won` and earns
  `lastThread:done` in the same write. Don't earn it anywhere else: what the payout is worth reads it.
- `rules.plainHP` is the Entity's HP on an unchanged Black Sun run. Change it with `enemies` tuning
  (`entityKit`), or both bars of this battle move.
- **The truce at his door** (`engine/Truce.js`) is a flag on the units. What an enemy might do is asked in
  several places (the AI, the intents, the danger zone, waves, his red threads): each asks
  `keepsTruce` / `truceHolds`, and a new one must too.
- A lord met (`hasMetLord`) and a lord in the cloth (`lordsOnTheLoom`) are two facts; don't merge them.
- A speakerless line in the data is an action, and shows in italics.
- Map objects at a depth the UI camera pins (500 and up, and some lower) drift off their tiles on a
  scaled or upright board: the threads and the veil set `_forceWorldCamera`.
- `TRUE_FINALE` in `utils/musicConfig.js` names every track and cue, with the moment a cue's blow falls.
- Tests: `tests/LastThread.test.js`, `tests/LastThreadPictures.test.js`, `tests/Truce.test.js`,
  `tests/BattleMusicController.test.js` ("the Entity with a second bar"), `tests/e2e/last-thread.spec.js`.
