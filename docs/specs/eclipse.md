# The Eclipse — a visible run clock

Status: built (branch `claude/eclipse`). Approved direction (user, 2026-09-25); owner:
gameplay wave 1. This document is the spec as given, refined to what shipped. Every
deviation is listed in [Deviations](#deviations-from-the-approved-spec) with its reason.

## Why

Today the clock is hidden: turn par quietly decays XP and gold ("late pressure")
two turns over par, and players learn about it from a footnote. The design log's
rule is *punish the clock, not the unit*. The Eclipse makes that rule visible and
strategic: every turn spent in battle darkens the Hollow Sun, and the darkness
visibly takes the land ahead of you. Fast, clean play keeps the map open; slow
play loses villages, chapels and recruits — but the eclipsed nodes that replace
them are harder fights with better spoils, so darkness is also opportunity.

## Vocabulary (player-facing)

- **Eclipse** — the meter. Drawn as the Hollow Sun with an ink disc eating it.
- **Shadow** — the number, 0–100 for the run. Never shown as a percentage.
- **Phases** (by run shadow): **Pale** 0–24, **Waning** 25–49, **Umbral** 50–74,
  **Totality** 75–99, **Hollow** 100 (cap).
- **Eclipsed** — a node the dark has taken.

## Rules

### 1. Gaining shadow (only battle time darkens the sun)

At battle **victory commit** (`RunManager.completeBattle`, next to `totalTurns`;
callers pass `{ turnCount, turnPar }`):

```
grace = eclipse.graceUnderPar                         // 3
gain  = max(0, turnsTaken - max(1, par - grace))
gain  = min(gain, eclipse.maxGainPerBattle)           // 6
gain  = round(gain * eclipse.difficultyGain[difficultyId])   // 1 / 1 / 1
```

An S-rank clear (par−3 or better) adds nothing ("Sun held"); each turn past that adds 1.
Battles with no par add `eclipse.noParGain` (1). A caller that passes no turn count adds
nothing. Tutorial runs never gain shadow (`startRun({ tutorialMode: true })` disables the
Eclipse; the tutorial battle itself has no RunManager).

Committed at victory only — never mid-battle — so Vision rewind, suspend/resume and
"Continue from Map" are correct for free (they restore `turnNumber`/`turnPar`; the run
value is untouched until the win). Defeat ends the run.

During battle the HUD shows the **projected** gain for the current turn
(`RunManager.projectShadowGain(turnNumber, turnPar)`, recomputed every frame), e.g.
`Shadow +2`, or `Sun holds` while inside the grace window. That is what the act gathers;
when the global meter's cap stops part of it the label adds what the sun itself takes
(`projectedMeterGain`): `Shadow +6 (sun +3)` near the cap, `Shadow +6 (land only)` at it.
The victory band uses the same wording.

### 2. Losing shadow (the sun flares)

- Act boss defeated: `−eclipse.bossRelief` (3), applied at the same commit, after the
  battle's gain. Includes the final act's boss.
- Church **Kindle** service: pay `eclipse.kindlePrice[act]` (400/700/1000/1300/1500)
  to remove `eclipse.kindleAmount` (8) shadow, once per church node (not at the pre-boss
  Ruins). A real gold sink. It is shown only once there is at least half a Kindle's worth
  of shadow to lift (`EclipseSystem.kindleOffered`), or where this chapel was already kindled.
- Floor 0, cap 100 (`eclipse.cap`, applied to the gain before relief). Shadow changes
  nowhere else, with three exceptions that all go through `EclipseSystem.commitShadow`:
  - a story **Event**'s `shadow` effect (`engine/EventEffects.js`; docs/specs/event-nodes.md
    §5): a gain raises the meter (to the cap) and the act's pressure like a battle's gain, a
    relief lowers both like Kindle, then `applyEclipseNow()` lets the dark take whatever the
    new pressure reaches (the event's own node is the current node, so it never falls). With
    the Eclipse off it is a no-op. It runs when the choice is made, before any battle the
    outcome starts, so a battle revert keeps it (it is part of the entry state);
  - an **Ill Omen** burden (`engine/Burdens.js`): each of its next victories adds its
    `extraShadow` to that battle's gain, at the victory commit, before the cap
    (`lastEclipseCommit.burdenShadow` says how much of the gain it was);
  - a church's Kindle, as above.
- Both relief sources lower the act's pressure too (§3), floored at 0 independently.

### 3. The dark takes the map (per act)

**Act pressure** (`eclipse.actShadow`) is its own number, separate from the capped global
meter (review R2, 2026-09-25). It starts at 0 when an act's map is generated
(`advanceAct` → `beginActShadow`), takes the **whole** per-victory gain (never limited by
the global cap), and is lowered by in-act relief: Kindle removes `kindleAmount` from both
numbers; an act boss's relief is applied to both at the same commit (moot for the act's
pressure, since the act ends with its boss — the next act starts at 0 either way, while
the relief carries on in the global meter the next act inherits). Act pressure drives node
falls for this act, so every act opens on a fresh land and then darkens as you spend time
in it, **even when the sun is already Hollow** (an act opening at 97 used to be able to
gather only 3, below every threshold). `actStartShadow` (global shadow at act start) is
still written for older readers of the save but no longer drives anything.

Commit, in `EclipseSystem.commitShadow`:

```
meter = min(cap, shadow + gain);  shadow = max(0, meter - relief)
actShadow = max(0, actShadow + gain - relief)          // no cap
```

Every node has a deterministic **fall threshold** in act-shadow units, computed (never
stored — legacy saves need no node migration):

```
laneBase  = { outer (lanes 0,4): 5, inner (1,3): 12, center (2): 22 }
rowTerm   = round(eclipse.rowBias * (1 - row / (rows - 1)))      // rowBias 4
jitter    = fnv1a(`eclipse:${runSeed}:${nodeId}`) mod (eclipse.jitter + 1)   // 0..4
threshold = laneBase + rowTerm + jitter
```

After every shadow change (victory commit, boss relief, Kindle, act start, and
idempotently on load) `applyEclipse` runs. A node **falls** when
`actShadow >= threshold` (act pressure, §3) and it is none of: the start node, the boss, the pre-boss RUINS,
completed, the current node (`currentNodeId`), the battle in progress
(`battleInProgress.nodeId`), `encounterLocked`, or already eclipsed.

Falling **transforms** the node, never deletes it: the graph, edges and boss reachability
are untouched.

| Was | Becomes | Label (`data/eclipse.json` `falls`) |
|---|---|---|
| BATTLE | same encounter, `battleParams.isEclipsed`, `isElite` | Eclipsed battle |
| SHOP (incl. ambush) | rout BATTLE, `isEclipsed`, `isElite` (ambush flags dropped) | Burned village |
| CHURCH | rout BATTLE, `isEclipsed`, `isElite` | Desecrated chapel |
| RECRUIT | rout BATTLE (no recruit), `isEclipsed`, `isElite` | Lost to the dark |
| COLOSSEUM | rout BATTLE, `isEclipsed`, `isElite` | Silent arena |

`node.eclipse = { fellAtShadow, fromType, label, seen: false }` lets the Loom play the fall
once and say what was lost.

Converted battle params come from `convertNodeToRoutBattle` — the village-ambush
conversion, extracted from `NodeMapGenerator` into a shared helper (rout params, per-row
level range, biome-rolled template, fog roll, battle seed; draw order preserved) — run
under its own seeded stream `eclipse-node:${runSeed}:${nodeId}` with the
`_withNodeMapSeed` install/restore pattern. The node-map and battle RNG streams are never
consumed; `generateNodeMap` output is byte-identical to before for every seed (verified
across 6000 generator calls, and by `RunManagerEclipse.test.js`).

Eclipsed battles: elite loot (4 choose 2) and elite gold (keyed off `isElite`), plus
`eclipse.eclipsedEnemyLevelBonus` (+1), and at least one tier-1 affix on up to
`eclipse.eclipsedAffixCount` (2) enemies whatever the difficulty's chance or act gating.
Caravan/village micro-objectives never appear on converted service nodes (fresh params);
a fallen battle keeps its own.

### 4. The sun darkens the world (global phase)

The run phase adds, via `RunManager.getBattleParams` (keys only added when non-zero, so a
Pale run's params are unchanged):

- `enemyLevelBonus` += `eclipse.phaseEnemyLevelBonus[phase]` ([0,0,1,1,2]).
- `eclipseAffix`: Normal uses Hard's affix gating from Umbral on; every difficulty gets +1
  max affix per unit at Totality and Hollow (`eclipse.phaseAffix`).
- `eclipsePhaseIndex`: the battle's atmosphere darkens per phase (exposure, vignette,
  saturation, night darkness nudges in `atmosphereConfig.ECLIPSE_PHASE_NUDGE`) —
  presentation only, never in the tutorial.

### 5. Alongside the par clock

Late pressure stays on while the Eclipse runs (design change 2026-09-25, reversing the
original "Eclipse replaces the hidden clock" rule): past par, XP and gold decay per
`turnBonus.json` `latePressure`, with the "Taking too long" hint and the pressure suffix
on the turn label. Par, the S/A/B/C rating and rating bonus gold, boss enrage and the
anti-turtle AI are unchanged. A slow battle therefore costs twice: in the battle's own
rewards and in the shadow it commits to the run.

## State

`RunManager.eclipse = { version: 2, shadow: 0, actStartShadow: 0, actShadow: 0, enabled: true, kindledNodeIds: [] }`

- Constructor default; reset in `startRun` (disabled for `tutorialMode`); `advanceAct`
  sets `actStartShadow = shadow` and `actShadow = 0`, then applies; serialized in
  `toJSON`; guarded `normalizeEclipseState` in `fromJSON` (legacy saves: enabled, shadow 0,
  actStartShadow 0 — a mid-run legacy save simply starts its clock now). A version-1 save
  (no `actShadow`) derives it as `max(0, shadow - actStartShadow)`, exactly what its act
  had gathered under the old rule, so its falls and countdowns carry on unchanged; saved
  act pressure is kept uncapped (clamped to 0..9999 against corrupt data).
- Save → load → save is byte-identical (`PersistenceBoundaryContracts` green;
  `RunManagerEclipse.test.js`).
- `lastEclipseCommit` (not persisted) records `{ before, gain, relief, after, meterGain,
  actBefore, actAfter, fell }` for the sims.

## Data

`data/eclipse.json` (+ `public/data` mirror, `DataLoader`, `tests/testData.js`,
`DataLoaderBlessings` mock map, `schemas/eclipse.schema.json` under `validate:data`):
`cap`, `graceUnderPar`, `maxGainPerBattle`, `noParGain`, `difficultyGain`, `bossRelief`,
`kindleAmount`, `kindlePrice`, `laneBase`, `rowBias`, `jitter`, `fallWarning`, `phases`,
`phaseEnemyLevelBonus`, `phaseAffix`, `eclipsedEnemyLevelBonus`, `eclipsedAffixCount`,
`eclipsedAffixTier`, `falls` (labels + toast nouns). With no Eclipse data the system is
inert.

## Presentation (Ink & Ember)

Captures: `docs/art-direction/gameplay/eclipse/`.

- **Loom header** — a medallion (`src/art/eclipse/eclipseSun.js`, the Hollow Sun
  corona language of the title and the Loom): a gold sun with an ink disc sliding across
  it in proportion to shadow; crimson fractures from Umbral; at 100 only the corona is
  left. Phase in Press Start 2P, the number beside it. Collapses to a 28px glyph + number
  at ≤900px. Opens the explainer card (what darkens it, what this phase does now, how much
  shadow until the next knot within reach falls — in act pressure, attainable at the cap —
  the five-phase scale) over the loom. At the cap it adds "The sun can darken no further,
  but the land still can".
- **Loom nodes** — eclipsed: black medal, thin gold corona rim, ember cracks, the place's
  silhouette burnt brown, a small hollow sun painted under it on the weave; `ECLIPSED`
  under reachable ones. Nodes within `fallWarning` (3) act shadow of falling get a crescent
  bite on the frame (deeper as the fall nears); the inspect card says "The dark takes this
  in N more shadow". The fallen lanes' ground darkens (ink dither swallowing grain and warp
  threads, an unlight bruise pooling in from the fallen outer edge) and the futures past
  the next choices dissolve further.
- **Fall ceremony** — on the loom's first visible frame, unseen falls bleed to ink one
  after another (rim flare, ink bloom, cracks ignite) with ember sparks on the fx layer,
  then one line names the loss ("The dark takes the village and 2 more."). Reduced motion:
  instant swap + the line. Marked seen and saved when it has played; covering the loom
  finishes it early. A one-time teaching note follows the first fall of a save.
- **Battle HUD** — the desktop's side panel (an eclipsed-sun glyph + `Shadow +N` beside the goal) and
  the phone counters row (a separate element under the parsed counters). The
  `Turn: N / Par: P (R)` label is unchanged. A one-time contextual hint the first time a
  projection rises above 0.
- **Victory band** — appends `Sun held` or `Shadow +N`, and `Sun flares −3` on an act boss.
- **Act card** — "ACT III · UMBRAL".
- **Run end + records** — the run-end card and result menu show the final phase and shadow;
  victory records keep `shadow` (whitelisted in `mergeRunRecords`) and the records menu
  shows it.
- **Help** — `runReference` entry "The Eclipse" and a Goals-tab page.
- **Canvas fallbacks** — the Phaser node map lists "Phase · shadow" and tints eclipsed
  nodes; the in-battle canvas campaign map draws them as ink discs with a gold rim.

## Tuning (sim evidence)

`node sim/eclipse.js --seeds 60 [--difficulty hard|lunatic]` walks real node maps with
RunManager (real par from generated battles, real commits and falls) under fixed rating
profiles. Normal, act-end shadow (average; phase mix):

| Profile | Act I | Act II | Act III | Final | Knots taken / run (ahead) | Services lost (ahead) |
|---|---|---|---|---|---|---|
| S (par−3) | 0 Pale | 0 Pale | 0 Pale | 0 Pale | 0 | 0 |
| A (par) | 14.4 Pale | 29.6 Waning 83% | 45.4 Waning 75% / Umbral 25% | 45.4 | 18.7 (3.3) | 8.6 (1.7) |
| B (par+2) | 26.9 Waning 68% | 57.3 Umbral 78% | 86.8 Totality 98% | 88.5 | 35.5 (12.3) | 15.1 (6.0) |
| C (par+5) | 34.0 Waning | 71.9 Umbral 62% / Totality 37% | 96.5 Totality | 96.7 | 37.7 (16.1) | 16.4 (7.9) |

Hard/Lunatic (four acts): A ends Act IV at 60.9 (Umbral 97%). Knots and services are after the act-pressure change
(deviation 11); the sim now also prints each act's end-of-act pressure and falls (e.g.
Normal B/C: act pressure ~30/~38 per act, ~13 knots per act from Act II on, including
Act III where the meter sits at the cap). "Ahead" counts knots still
reachable by the party when they fell. Targets met: A-rank ends Act I Pale, reaches Waning
in Act II and ends the run around Umbral (Waning/Umbral border on Normal's three acts,
Umbral on Hard/Lunatic); S-rank keeps every map whole; consistent C-rank reaches Totality
by Act III (usually during Act II).

Full-run harness (`sim:fullrun:pr`): the driver now passes `turnCount`/`turnPar` and
HeadlessBattle tracks par (same formula and wave bumps as BattleScene). The scripted agent
is a very slow player (~10 turns a battle on Normal, ~26 on the Hard invincible slice):
`progression_invincible` ends at 29.5 shadow (act ends 0 / 11.7 / 29.2), the Hard ambush
slice at 97 (Totality by Act III). The ambush slice's `max_avg_gold` window moved
33000 → 52200 (see `docs/harness-thresholds.md` for the attribution).

## Deviations from the approved spec

1. **`maxGainPerBattle` 10 → 6, `bossRelief` 10 → 3.** With the spec's numbers an at-par
   A-rank player ended the run at ~17 shadow (Pale) and C-rank sat pinned at the cap from
   Act II. Relief is the only lever that moves A without breaking "S-rank holds the sun",
   and the cap is what keeps a turtle from hitting Hollow in Act I. Sim table above.
2. **`rowBias` 4, `jitter` 4, `fallWarning` 3** — values the spec left open or implied.
3. **Guaranteed affixes** respect the difficulty's own affix exclusions (Normal never gets
   Haste/Deathburst/Teleporter) and the class/mutual exclusion rules; an enemy that already
   rolled an affix counts toward the guarantee.
4. **"Normal uses Hard gating"** means Hard's whole gating row (chance, max, tier pool —
   and therefore no Act I exclusion).
5. **Unknown turn count adds nothing** (legacy callers that omit `turnCount`); a known turn
   count without a par adds `noParGain`.
6. **The battle in progress is exempt** from falls (load-time application with a suspended
   battle), alongside the spec's list.
7. **Kindle is church-only** (not the pre-boss Ruins camp, which also opens the church
   menu).
8. **Boss card unchanged**; only the act card carries the phase.
9. **Atmosphere nudges are code constants** (`ECLIPSE_PHASE_NUDGE`), like the rest of
   `atmosphereConfig`: presentation, not game data.
10. The explainer's "next fall" counts only knots the party can still reach (what the player
    can act on); the view model also reports the next fall anywhere.
11. **Act pressure is separate from the capped meter** (review R2, lead decision
    2026-09-25). The original rule (`shadow - actStartShadow`) saturated near the cap: an
    act opening at 97 could never let a node fall and its countdown was unattainable. Sim
    effect (60 seeds, `sim/eclipse.js`): unchanged act-end shadow and phase mix for every
    profile (the meter is untouched); only runs that reach the cap lose more land — Normal
    C-rank 36.5 → 37.7 knots/run (services 15.9 → 16.4), Hard/Lunatic B 41.0 → 48.4
    (services 17.9 → 20.8), Hard/Lunatic C 36.7 → 51.3 (services 16.0 → 22.4). S and A
    ranks never reach the cap and are identical. Kindle is still refused when the sun
    itself is clear (act pressure above a clear sun needs >100 act shadow followed by a
    dozen Kindles in one act — unreachable).

## Tests

- `tests/EclipseSystem.test.js` — gain (S/A/B/C, no par, cap, tutorial, difficulty
  scale), phases, state normalization, threshold determinism/range/row bias, exemptions,
  the transformation table, idempotence, the caller's `Math.random` never touched and
  conversions independent of ambient RNG, outer lanes first, battle modifiers, Kindle,
  view model, toast copy.
- `tests/RunManagerEclipse.test.js` — commit gain/relief/cap/off, falls at commit, edges
  and boss reachability after any falls, `advanceAct`, node-map generation unchanged,
  battle params, save round trip + legacy defaults + load application sparing the battle in
  progress, seen marking, victory record, late pressure neutral/unchanged, church Kindle.
- `tests/AffixEngineEclipse.test.js` — unchanged without overrides, guarantee, Hard gating,
  +1 max affix.
- `tests/EclipseUi.test.js` — Loom model/labels/frames, copy, victory band, act card, run
  end, sidebar parser, HUD projection, records whitelist, atmosphere, medallion art
  determinism (no `Math.random`).
- `tests/e2e/eclipse.spec.js` — Loom medallion + eclipsed nodes + ceremony (plays once,
  saved seen) + inspect + explainer at 1280×800 and 844×390; reduced motion; battle HUD
  projection on desktop and phone; at the cap (Hollow, act pressure 3): explainer
  countdown + a slow victory still gathering act pressure, and the `(land only)` HUD.
- Review R2 regressions: `RunManagerEclipse.test.js` "act pressure vs the global cap"
  (the review reproduction — seed 42, shadow 100 / actStartShadow 97 version-1 save,
  outer-lane shop `act3_6_0` threshold 8 — falls on the next slow victory; an act opening
  at 97 after boss relief; cap boundaries; Kindle on both; determinism with no
  `Math.random` draws; round trip beyond the cap), `EclipseSystem.test.js` (commit /
  projection / act start / legacy derivation), `EclipseUi.test.js` (labels, explainer,
  victory band, HUD at the cap).
