---
paths:
  - 'src/**/*[Nn]gPlus*'
  - 'src/**/*[Oo]mens*'
  - 'tests/**/NgPlus*'
  - 'tests/**/Omens*'
  - 'src/engine/KeptForges.js'
  - 'src/engine/ShopForgeWake.js'
  - 'src/engine/HeatParams.js'
---

# NG+ and Knots (Omens)

`docs/specs/ng-plus.md` (§12 as built). Bought at Home Base's NG+ tab (1750 Valor + 1750 Supply after a Black Sun win, `purchasedUpgrades.ng_plus`, never refunded). Each Black Sun win stores its survivors (`meta.ngPlus.pendingRide`, written in the payout; Black Sun only since 2026-10-18, `NG_PLUS_RUNGS`: a ride or NG+ run saved on Nightfall before still plays out); "Who rides again?" sends 1 lord + 2 recruits to the Barracks, each keeping 1 skill and 1 item per ride (caps 10 skills/5 abilities, 5 weapons/3 consumables/1 accessory).

- An NG+ run (Black Sun, army upgrades on) brings up to 2 recruit veterans (Barracks Wing, a tiered NG+ tab buy, raises it to 6; Seer's Lantern adds up to +5 Vision to every run: `NG_PLUS_UPGRADES`, priced +400 a tier, never refunded) (level 1, base class, saved growths/traits/Mark, nothing rolled; a record's growths are innate, `growthsBasis: 'innate'`: the unit's own roll (`rolledGrowths`) plus its traits' growth changes, and the new run adds its own scaled growth upgrades and blessings; an older record without it is a legacy veteran, its growths kept as saved with nothing added; the marker has a second copy in the meta key `ngPlusInnateGrowths`, which a pre-marker build keeps while dropping the record's own, `restoreInnateGrowths`) and every Barracks lord's kit; a member who falls leaves the Barracks, except the commander a defeat takes, who only goes back one ride (`setBackIds`).
- State and rules `engine/NgPlusState.js` (meta, pure), run side `engine/NgPlusRun.js` (`run.ngPlus`, the `ngPlus` run-format capability, plus `ngPlusEcho` for every run this build writes (an NG+ save from before reads as Echo 0, its forges awake): local-only); UI `ui/NgPlusPanel.js` + `ui/ngPlusModel.js`; review `?devScene=homebase&preset=ngplus` (`utils/devNgPlusFixtures.js`: a Black Sun win's survivors).
- **Echo and kept forges** (§13): every member in the run adds its `rides` to `run.ngPlus.echo`, and `getBattleParams` adds the `difficulty.json` `ngPlus.echo` step it reaches (enemy levels, bosses too, stats, count, boss stones; `engine/NgPlusEcho.js`); a kept weapon's forges past the act's `ngPlus.keptForgeAwake` limit sleep in `_dormantForges` and wake each `advanceAct` (`engine/KeptForges.js`; the run's own forges land at once, sleeping forges counting toward the caps; the Barracks stores it awake with every forge it has, the run's own included, `carriedCopy`).
- A shop's smith wakes sleeping forges early: up to the act's awake limit per shop (shared by the army, apart from its forge uses, saved as the shop state's `wakesUsed`), each the earliest sleeping forge at that stat's forge price (`engine/ShopForgeWake.js`, §13.1); the act start then wakes only the rest.
- **The Pack** (§15): each Barracks veteran's saved loadout (`record.pack` `{ wield, convoy, equip, home }`, `NgPlusState.setPack`, applied by `NgPlusRun.applyKit`; a kept accessory is worn unless left home, and what is left home stays in the record and out of the run: §16); forge views count sleeping forges (`ForgeSystem.forgeSlots` / `forgeStatusLine`: "Fully forged 15/15 · 13 asleep"); a forge of a stat with no room left wakes a sleeping forge of that stat early (pull forward, `ForgeSystem.forgePullsForward`, inside `applyForge`; §15.1). Measure with `node sim/ngplus.js` (harvest Nightfall survivors as a stand-in, then play NG+ starts against ordinary Black Sun runs, paired).
- Echo's battle params are applied in `engine/HeatParams.js` (with the Omens'), last in `getBattleParams`.

`docs/specs/omens.md`. The player reads **Knots** ("Knots: Heat N", the pause list's "Knots · Heat N"); ids, data, saves and the capability keep `omens`. Opt-in ranked challenge modifiers summed into Heat, on Nightfall and Black Sun after a Black Sun win (`beatLunatic`); data `difficulty.json` `omens` (14 Omens, each rank whole, `validateOmensConfig` refuses a boon).

- `RunManager.startRun({ omens: { id: rank } })` → `overlayRunOmens` saves `run.omens = { v: 1, ranks, heat, effects }` and lays the lever effects over the run's difficulty modifiers (Act overrides that set a key too); the rest are read with `omenEffect` (Hunted wave and affixes in `HeatParams`, Vision and the Eclipse share once at start in `applyOmensAtStart`, Grave Road in `ruinsReviveBlock`, the Rite's start in `_riteStart`). Only the ranks the start can pay count (`payableOmenRanks`: Spent Thread's Vision; Heat follows). Thin Ranks cuts after a set piece's deploy cap (`Omens.omenDeployCut`, `runDeployLimits`); Iron Tide reaches random maps only. Run-format capability `omens` (local-only).
- A won run's Heat is the meta milestone `heat:<rung>:<heat>` (`bestHeatOn`) and the victory record's `heat`. Echo never counts as Heat. Not built: Armed Host, Far Reach, Shieldbearers, Captains' Roll, Hollow Hearts, Heat rewards, the true ending.
