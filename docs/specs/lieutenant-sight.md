# The Lieutenant's sight

What the Lieutenant does in his own battle beside fighting: he lays red threads that root the
army, and he counts down to a turn his side takes twice. Both are shown a full turn or more
ahead: the fight is about where the army stands when they come.

| | First Light | Dusk | Nightfall | Black Sun |
|---|---|---|---|---|
| Red threads laid at most every | none | 3 turns | 2 turns | 2 turns |
| Double turn every | none | none | 4th turn | 3rd turn |

`difficulty.json` `lieutenantSight` per rung: `{ doubleTurn: null | { every }, threads: null |
{ every } }` (shape, validation and the difficulty screen's lines: `engine/LieutenantSightConfig.js`,
a leaf module). `RunManager.getBattleParams` carries it on final-act battles; `MapGenerator` locks
it into the config only of a map that seats The Lieutenant as a boss. Rules:
`engine/LieutenantSight.js`, pure, no random stream.

## The double turn

- While he lives, every `every`th enemy phase is doubled: when every foe has acted, all of them
  are readied and act again (`takeSecondGo`). Only the acting is doubled. Hazards, poison, raises,
  recovery and waves happen once.
- The count is the turn number's, so it is known from turn 1 and nothing has to start it. HUD:
  "Double turn in 3", "Double turn in 1", "Double turn next", then "Foes act twice".
- On the turn before it, Danger and Threat Sight read both moves (`ThreatForecast.stopsOf`,
  `ctx.foesGoTwice`): "2 foes can reach in two moves". Who a foe goes for on its second move
  depends on its first, so "targets you" is left out that turn.
- His fall ends it at once, mid-count.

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
patch), the banners, the HUD line (`model()`, read by `DesktopBattleHud`, `MobileBattleHUD` and
`battleDetails`). `ui/ThreadbindController.js` draws the binding on a held unit: Sera's gold on
foes, his red on the army. His two lines for it are `bossBarks['The Lieutenant'].again`.

## Seeing it

`?devScene=nodemap&preset=late_act&descent=1&difficulty=hard&seed=42&descentRow=5` stands before
his gate (`difficulty=dusk&descentRow=4` for Dusk's finale).

Tests: `tests/LieutenantSight.test.js`, `tests/LieutenantSightController.test.js`, and his real
battles in `tests/harness/LieutenantSightBattle.test.js`. Harness: `headlessConjuring.js`
(`processLieutenantSight`, `foesActAgain`).
