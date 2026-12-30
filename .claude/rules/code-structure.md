---
paths:
  - 'src/scenes/BattleScene.js'
  - 'src/scenes/NodeMapScene.js'
  - 'src/engine/RunManager.js'
  - 'tests/harness/HeadlessBattle.js'
  - 'tests/FileSizeBudget.test.js'
  - 'src/engine/RunPayout.js'
  - 'src/engine/RunSaves.js'
  - 'src/engine/RunBlessings.js'
  - 'src/engine/RunHeldBlessings.js'
  - 'src/engine/StartingArmy.js'
  - 'src/engine/RecruitNames.js'
  - 'src/engine/RunRestore.js'
  - 'src/engine/RunBlessingState.js'
  - 'src/engine/RunStartBlessingEffects.js'
  - 'src/engine/RunStores.js'
  - 'src/ui/VigilController.js'
  - 'tests/BlessingEffectFingerprints.test.js'
  - 'tests/ImportCycles.test.js'
  - 'tests/helpers/menuDom.js'
  - 'tools/importCycleBaseline.json'
---

# The large files and how to shrink them

These files are large, and each has a line budget that only goes down (`tests/FileSizeBudget.test.js`; when a PR frees room, lower the budget). New work goes into a controller or an engine module.

- **BattleScene.js** — a new rendering or multi-step flow is a controller in `src/ui/` (`create()` builds and binds, `destroy()` removes every Phaser object and listener; `ui/VigilController.js` is an example), never inline. A new rule is a pure function in `src/engine/` that the scene and `tests/harness/HeadlessBattle.js` both import; when one moves out, delete the harness's copy.
- **NodeMapScene.js** — NodeMapMenu draws the route map. ChurchController/ShopController own lifecycle and persistence, and draw nothing; ShopController also holds a shop's price changes and Restock; ChurchMenu/ShopMenu and ArenaMenu are the sole service renderers. Menus are DOM only: no screen keeps a canvas copy for a page without a DOM. Do not restore one for tests: use `tests/helpers/menuDom.js` (`installMenuDom`), rendering-only test adapters and real engine commands.
- **RunManager.js** — The run-start blessing effects are a handler table (`engine/RunStartBlessingEffects.js`, pinned by `tests/BlessingEffectFingerprints.test.js`). Gold, the convoy, shop state and a fallen unit's bags are `engine/RunStores.js`; the end-of-run payout is `engine/RunPayout.js`; a run's save in its slot is `engine/RunSaves.js` (callers still import it from RunManager.js, whose `loadRun` hands it `fromJSON`); what `fromJSON` does and every conversion of an older save are `engine/RunRestore.js` (a new conversion goes there, and in `tests/harness/OldSavesConvertEverywhere.test.js`), with the blessing state's defaults in `engine/RunBlessingState.js`; the army a run begins with is `engine/StartingArmy.js`; unit names and ids are `engine/RecruitNames.js`; offering, choosing and applying blessings and start gifts is `engine/RunBlessings.js`, and what held blessings do as the run goes on is `engine/RunHeldBlessings.js`. RunManager keeps a one-line method for each moved function, and moved code calls its siblings through the run (`run.addToConvoy(...)`), never the local function, so a test or scene that wraps the method is heard. The exception is loading, which calls the `migrate*` functions in `RunRestore.js` directly.
- **Import rules:** no `src/engine/` import of `src/ui/`, `src/scenes/` or Phaser (`eslint.config.js`; `Grid.js` and `LootRewardCommands.js` predate the rule and are exempt: add no third), and no new static import cycle (`tests/ImportCycles.test.js` against `tools/importCycleBaseline.json`; `npm run check:cycles -- --write` after breaking one).
