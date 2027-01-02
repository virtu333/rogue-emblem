---
paths:
  - 'src/ui/**/*.css'
  - 'src/ui/*Menu*.js'
  - 'src/ui/*Overlay.js'
  - 'src/ui/*Panel*.js'
  - 'src/ui/Mobile*.js'
  - 'src/ui/menuMotion.js'
  - 'src/utils/uiDepths.js'
  - 'src/utils/escPriority.js'
  - 'src/utils/motionRoot.js'
---

# Menus, layout and motion

What a screen shows, and how quietly: `docs/ui-principles.md`. Text overflow, clipping and stacking are the bugs that keep coming back here, so look at a changed screen with:

- the longest class, weapon and skill names (9px `'Press Start 2P'` is wide: about 8px a character);
- the 640x480 base size, and upright on a phone (`docs/portrait-battles.md`). `html.portrait-ui` keys every portrait layout, and every such rule sits inside `@media (orientation: portrait)` (`tests/PortraitCssGating.test.js`). Portrait is on by default on phones, off on tablets and computers (Settings → Portrait mode or `?portrait=1|0` changes it; the iPad app stays landscape); battles turn the board by a Grid presentation transform, and an orientation switch re-opens from the battle checkpoint. Upright browser specs live in the `portrait` e2e lane and share `tests/e2e/portraitHelpers.js`;
- a list with no items, one item, and more than fit.

Depths come from `uiDepths.js`, never a literal, and close handlers stack through `escPriority.js` so Escape never leaks to the layer below. Phone controls: `docs/mobile-controls-spec.md`.

- **A passing note never lies over a phone's buttons** (`ui/phoneNotePlace.js`, for `HintDisplay.showMinorHint` and `PortraitBattleController`'s note): in a battle it lies over the top of the map, below the prologue guide or a field note, and elsewhere just above the buttons it would cover. A new thing docked over the map goes in its `DOCKED`;
- **A desktop battle has one side panel and nothing over the map** (`ui/DesktopBattlePanel.js`, `docs/specs/desktop-battle.md`): menus, forecast, goal, unit and terrain are DOM there as on the phone's rail. `battleRail(scene)` (`ui/battleRail.js`) is whichever of the two a battle has; `scene._mobileBattleHud` alone means touch. Look at a change at 1440x900, 1280x720 and 640x480 (`tests/e2e/desktop-battle-panel.spec.js`).
- **Motion** in CSS asks the game's Reduce motion, never the device: `:where(html.re-still) .x` for the still form, `:where(html:not(.re-still)) .x` for a motion (`utils/motionRoot.js` mirrors the setting onto `<html>`; `tests/StillRootCss.test.js` refuses `@media (prefers-reduced-motion)` in `src`). Code asks `sceneReduceMotion(scene)` / `reduceMotionOf(settings)` there, never `matchMedia` (`tests/MotionRoot.test.js`). Menu entrances, row stagger and the press sink are `ui/menuMotion.css` (opacity and pseudo-elements only, never a box a test measures); a number that changes (gold, Valor, Supply) goes through `ui/countUp.js` `showCount`, which keeps the final text in the DOM
- **Scene changes close on a veil** (`utils/sceneVeil.js`, `ui/sceneVeil.css`, `DOM_UI_DEPTHS.VEIL`): `startSceneLazy` closes it beside the next scene's load (at most 110 ms more) and opens it once that scene is created; a battle waits for its painted terrain (capped). Never takes input; off under Reduce motion. Tests: `tests/SceneVeil.test.js`.
