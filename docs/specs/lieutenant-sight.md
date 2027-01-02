# The Lieutenant's sight

What the Lieutenant does in his own battle beside fighting, and from afar at his marked stops: he lays red threads that root the
army, and he counts down to a turn his side takes twice. Both are shown a full turn or more
ahead: the fight is about where the army stands when they come.

| | First Light | Dusk | Nightfall | Black Sun |
|---|---|---|---|---|
| Red threads laid at most every | none | 3 turns | 2 turns | 2 turns |
| Double turn every | none | none | 4th turn | 3rd turn |

At his marked stops (docs/specs/lieutenant-marks.md):

| | Nightfall, Acts II to IV | Black Sun, Acts I to IV |
|---|---|---|
| Red threads laid at most every | 2 turns | 2 turns |
| Double turn every | none | 3rd turn |

`difficulty.json` `lieutenantSight` per rung: `{ doubleTurn: null | { every }, threads: null |
{ every } }` (shape, validation and the difficulty screen's lines: `engine/LieutenantSightConfig.js`,
a leaf module), and `lieutenantMarkSight`, the same shape, for the marked stops.
`RunManager.getBattleParams` carries the one that applies (`lieutenantSightParam`); `MapGenerator`
locks it into the config only of a map that seats its holder. Rules:
`engine/LieutenantSight.js`, pure, no random stream.

## Who holds it

`livingSightHolder`: The Lieutenant in his own battle; at a marked stop, where he is not on the map,
the captain on the throne (`lieutenantSight.by: 'captain'` in the locked config). Everything below
ends when the holder falls, a Revival Stone's refill not counting as a fall. So a marked fight asks
what his own does: reach the one who holds it, or be standing well when the count runs out. The
route map's card says what the stop plays ("Red threads", "Double turns", each explained on a tap).

A run begun before `lieutenantMarkSight` existed has none in its own snapshot of the rung, and plays
its marked stops as plain elites.

## The double turn

- While he lives, every `every`th enemy phase is doubled: when every foe has acted, all of them
  are readied and act again (`takeSecondGo`). Only the acting is doubled. Hazards, poison, raises,
  recovery and waves happen once.
- The count is the turn number's, so it is known from turn 1 and nothing has to start it. HUD:
  "Double turn in 3", "Double turn in 1", "Double turn next", then "Foes act twice".
- On the turn before it, Danger and Threat Sight read both moves (`ThreatForecast.eachStop`,
  `ctx.foesGoTwice`): "2 foes can reach in two moves". Who a foe goes for on its second move
  depends on its first, so "targets you" is left out that turn. The second walks are one search
  from every stop at once (`ThreatForecast.eachStop`), exact on every seize map. A caster that
  spends the last cast holding it to its post on the first go is read as walking on the second.
- The holder's fall ends it at once: mid-count, or in the middle of a second go, when the foes
  still to act take no more of it (`secondGoIsOver`, asked before each foe acts).

Why it does not wait for his first health bar to break: in simulated Nightfall gates that bar
breaks around turn 7 of 10, with three or four foes left, and he seldom outlives it by four turns.
Counted from the first turn, the first double comes while there is still a field to clear.

## The red threads

- At an enemy phase's start he lays threads on a tile and its four neighbours, where they would
  catch the most of the army (`threadTiles`; ties go to a tile with somebody on it, then the one
  nearest him). They show through the player's turn and close as the next enemy phase begins.
- Whoever still stands there is rooted through their next turn: an ordinary root (`ThreadBind.
  bindWithThreads` with no burn), so Unbinding cures it, a Warding Charm turns it aside, and it
  costs no HP. The held can still fight and use items.
- They never close on a doubled phase nor the one before it, so nobody is rooted on the turn they
  have to fall back. On Black Sun that leaves one closing in three turns.

## Saves

`lieutenantSightState = { doubled, threads, laidOn, lastProcessedTurn }` rides the battle
checkpoint and the Vision snapshot (`BattleSnapshotState`, validated in `BattleStateSnapshot`). A
phase already processed does nothing again, and a resume in the middle of a doubled phase goes on
from the foe that was next. All three keys are `inert` in `RunFormat`: an older client fights him
without his sight.

## Drawing

`ui/LieutenantSightController.js`: the tiles (crossed threads over a dark wash, outlined as one
patch), the banners, the HUD line (`model()`, read by `DesktopBattlePanel`, `MobileBattleHUD` and
`battleDetails`). `ui/ThreadbindController.js` draws the binding on a held unit: Sera's gold on
foes, his red on the army. His two lines for it are `bossBarks['The Lieutenant'].again`.

## Seeing it

`?devScene=nodemap&preset=late_act&descent=1&difficulty=hard&seed=42&descentRow=5` stands before
his gate (`difficulty=dusk&descentRow=4` for Dusk's finale).

Tests: `tests/LieutenantSight.test.js`, `tests/LieutenantSightController.test.js`, and his real
battles, and a marked stop's, in `tests/harness/LieutenantSightBattle.test.js`;
closing the game inside a double turn in `tests/EnemyPhaseLifecycle.test.js`; the two-move reach in
`tests/SecondWalk.test.js`. Harness: `headlessConjuring.js`
(`processLieutenantSight`, `foesActAgain`).
