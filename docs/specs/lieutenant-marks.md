# The Lieutenant's marked stops

The Lieutenant is a seer: he sees the road before the army walks it. On the two hardest rungs he
uses that. Each act's route map opens with one battle he has already reached.

## What the player sees

- **A ring of red thread round one stop**, from the act's first step: two strands twisted round
  the medal and its diamond (`ui/lieutenantRing.js`). It does not fade with distance as other
  futures do. There is no thread across the map, only the ring.
- **The kind of stop still comes first.** It is an elite, drawn and named as one. The card then
  says that he sent his soldiers there, and the italic line is his own (`nodeFlavor.marked`).
- **The fight is an elite seize battle**: a captain on the throne, the elite loot (pick 2 of 4),
  and at least a third of the garrison in the hooded look (docs/specs/hooded-soldiers.md).
- **His sight is on the field**: red threads on both rungs, and on Black Sun the double turn every
  3rd turn, until the captain falls (docs/specs/lieutenant-sight.md, `lieutenantMarkSight`).
- The difficulty screen lists the acts, and Help has a "Red ring" entry.

## Rules (`engine/LieutenantMark.js`, `engine/LieutenantSoldiers.js`)

- **Where**: `difficulty.json` `lieutenantMarkActs`: Nightfall Acts II to IV, Black Sun Acts I to
  IV. The list is part of the run's own snapshot, so a run begun before it meets no mark. Never
  the prologue or the Descent.
- **When**: once, as the act's map is drawn (`RunManager._buildActNodeMap`), on the stream
  `lieutenant-mark:<seed>:<act>:<redraws>`. No other stop, seed or draw of the map changes. It
  stays where it is for the act.
- **Which stop**: an ordinary battle the party can reach and can also pass by, never in the first
  two rows, the Ruins or the boss. He prefers the middle rows, a stop with no elite before or
  after it, and one without a village or a caravan, and settles for less when a map has none.
  About one map in a hundred leaves him nothing.
- **What he does to it**: the battle is built again as an elite seize battle
  (`convertNodeToRoutBattle` with `objective: 'seize'`) and carries
  `battleParams.lieutenantMark: true`. Everything else about it is an ordinary elite's, so its
  numbers, captain and loot follow the elite's tables.
- **His soldiers**: while fewer than a third of the garrison are classes with the hooded drawing,
  a foot soldier the map drew stands as the nearest of those, tier for tier
  (`classAtMarkedStop`). No draw is made for it. Riders, fliers, casters and healers stay.
- **The Eclipse never takes it and no event redraws it** (`nodeFallExemption` says `marked`).
- **Redraw road** sets a new mark on the new road when his was still ahead.
- **Saves**: the key is `inert` in `RunFormat.js`. An older client plays the same elite fight
  without the ring or the hoods.

## Decisions (Dave, 2027-01-01)

- The mark is set at the start of the act and stays put. Measured on 2,400 maps, a mark that
  followed the party found a battle a road could avoid less than half the time; a fixed one
  nearly always does, and a random road walks into it about one time in three.
- Only a ring on the map: a long thread to it was drawn and dropped.

## Review

`?devScene=nodemap&preset=late_act&seed=7&difficulty=lunatic` opens Act II with a mark.

Tests: `tests/LieutenantMark.test.js`.
