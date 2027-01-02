# Rogue Dawn: guide for coding agents

Rogue Dawn (once "Emblem Rogue" / "Rogue Emblem") is a tactical RPG for the browser, phones and tablets: Fire Emblem's grid combat inside a roguelike run. Phaser 3, JavaScript ES modules, Vite, all content in JSON. The live site is https://emblem-rogue.netlify.app (Netlify deploys `main`); Capacitor wraps the same build for iOS and Android.

Players have real saves on their devices, so correct saves and reproducible battles matter more here than a fast or clever change.

## Where the detail is

This file holds what every task needs. Each system's own rules, traps and test names are in `.claude/rules/`. Claude Code loads a rule by itself when you open one of that system's files. It does not when you only search or edit through the shell, or open a file many systems share (`BattleScene.js`, `RunManager.js`, `MapGenerator.js`, `Combat.js`), so read the rule for what you are changing:

| You are changing | Rule file |
|---|---|
| The run or meta save, save slots, suspend and resume, cloud sync, the app backup | `saves.md` |
| The prologue chapters, their teaching, routing, replays, or notes taught in Act I | `prologue.md` |
| New Game+, the Barracks, Echo, kept forges, or Knots / Heat | `ng-plus-and-knots.md` |
| The Act V route, its gate, or the Rite | `descent.md` |
| Black Sun's road with Edric and Sera: keepsakes, the last battle, the ending | `last-thread.md` |
| The Vigil battle, its wards, words and summons, or those two enemy classes | `vigil.md` |
| Enemy pools and levels, bosses, Revival Stones, the Necromancer, the Entity, affixes | `enemies-and-bosses.md` |
| Blessings of any kind, trade cards, twisted cards, the Old Sanctum, gifts with a catch | `blessings.md` |
| Weapons, staves, consumables, accessories, forging and wear, loot, carried items, Steal, discarding | `items.md` |
| Skills, abilities, weapon arts, traits, Marks, class data, the skill loadout, forced moves | `skills-and-arts.md` |
| Map templates and formations, terrain, ice, par, moving through units | `battle-maps.md` |
| An authored battle map, or a battle won by defeating named foes | `set-pieces.md` |
| An event node, its choices and effects, burdens, contracts, Dark Omens | `events.md` |
| Node generation, node types, named places, redrawing the road, the Eclipse | `route-map.md` |
| The four rungs and anything keyed by them | `difficulty.md` |
| Recruits, mercenaries, the arena, the revival price | `recruits-and-services.md` |
| Upgrades, Valor and Supply, rerolls, the Wardrobe, the run-end road, Compendium discovery | `meta-progression.md` |
| Dialogue, lines spoken in battle or on the road, biographies, naming anything | `story-and-names.md` |
| Scores, stingers, which track plays, sound effects | `music-and-sound.md` |
| Anything drawn, animated or previewed in a battle | `battle-presentation.md` |
| Sprites, portraits, icons, painted scenes, generated references | `art.md` |
| Any menu, overlay or HUD panel, CSS, phones and portrait mode | `menus.md` |
| The survivors mode, or the opening and in-between films | `modes-and-films.md` |
| BattleScene, RunManager, NodeMapScene or the headless harness | `code-structure.md` |
| Writing or running tests, browser lanes, CI | `testing.md` |
| A balance sim, its drivers or its policies | `sims.md` |

In those files and here, a path such as `engine/Combat.js` or `ui/menuMotion.js` is under `src/`.

Specs are in `docs/specs/`. Read `docs/ui-principles.md` before changing a screen, and `docs/taste-guide.md` (guidelines, not hard rules) before art, menu, story or film work. The rest: `docs/lore-style-guide.md`, `docs/portrait-battles.md`, `docs/mobile-controls-spec.md`, `docs/ios-development.md`, `docs/android-development.md`, and the original design in `docs/emblem_rogue_gdd.docx`. `ROADMAP.md` holds long-term ideas; its status and counts date from early 2026.

## Map of the repository

- `data/*.json`: all game content, the source of truth. `public/data/` is a generated copy: after an edit run `npm run sync-data` and `npm run validate:data` (`npm run build` syncs too). The schemas are in `schemas/`.
- `src/engine/`: the rules, as pure modules with no Phaser. `src/scenes/`: Phaser scenes. `src/ui/`: controllers, menus (DOM) and pure `*Model.js` files. `src/art/`: what is painted in code. `src/utils/`, `src/cloud/`, `src/data/` (help and prologue text).
- `assets/`: art and sound, copied to `public/assets/` by `npm run sync-assets`. `References/` is raw material, not in git.
- `tests/`: Vitest unit tests, with `harness/` (battles and runs without a screen), `sim/` and `e2e/` (Playwright). `sim/`: balance simulations. `tools/`: build, art, music and CI scripts.

Scenes run Boot → Title → SlotPicker → HomeBase → DifficultySelect → BlessingSelect → NodeMap ↔ Battle → RunComplete → Title. `?devScene=` and `?qaStep=` open one directly in dev and on deploy previews.

`npm run dev` starts the game. Node 20.19 or newer.

## Rules that cross every system

- **Rules live in `src/engine/`, once.** A new rule is a pure function that both the scene and the test harness (`tests/harness/HeadlessBattle.js`) import, never a scene method the harness copies. The engine never imports `src/ui/`, `src/scenes/` or Phaser (lint enforces it; two older files are exempt). Results are worked out first and drawn afterwards.
- **`Math.random` is the battle's dice.** Its stream is saved, so a stray draw changes what a player's resumed or rewound battle rolls. Presentation never draws from it, and neither do Phaser's own effects (`camera.shake`, emitters): use a seeded generator or `withPresentationRandom`. A new random choice in a run gets its own stream keyed from the run seed, so existing seeds keep their maps, loot and offers.
- **Drawing never changes game state.** HP changes go through `engine/UnitHealth.js`; a drawing step that fails must not stop the turn (`safeBattlePresentation`).
- **A preview shows only what the player knows.** Anything shown before a commit reads `engine/PlayerKnowledge.js`; only execution and the enemy AI see units hidden by fog.
- **Saves outlive the code.** A new key in a run save goes in `RUN_FORMAT_FIELDS` (`engine/RunFormat.js`), one in the meta save in `META_SAVE_RULES` (`engine/MetaSaveFields.js`). Saves store whole items, so a changed catalog number or a renamed item needs a migration (`engine/SavedItemRules.js`, `engine/ItemNameMigration.js`). Handle a refused save: never drop the result of a call that saves.
- **Ids and internal names never change**, though display names may: `emblem_rogue_*` storage keys, `__emblemRogue*` globals, the `@emblem-rogue.local` auth domain, the bundle ID `com.davechen.emblemrogue`, the npm package, the repository and the Netlify site. The player-facing name is `GAME_TITLE` in `src/utils/gameIdentity.js` (`tests/GameIdentity.test.js`).
- **Items are found by catalog name**, which a forged, worn or imbued copy changes: go through `utils/itemNames.js`.
- **Distance between units is `EntitySystem.combatDistance`**, because the Entity fills 3x3 tiles.
- **Nothing assumes one act, one road or one commander.** Acts, pools, loot and difficulty are data (`ACT_CONFIG`, `difficulty.json`); compare rungs with `isDifficultyAtLeast`. A scripted battle or the prologue is told apart only through the three predicates in `engine/ScriptedBattle.js`.
- **Large files only shrink.** BattleScene, RunManager, NodeMapScene and HeadlessBattle have line budgets (`tests/FileSizeBudget.test.js`). Put a new flow in a controller with `create()` and `destroy()`.

## Combat formulas

Tests work their expected numbers by hand from these. Halves and fifths round down.

```
Physical damage = (STR + weapon Might) - enemy DEF
Magical damage  = (MAG + weapon Might) - enemy RES
Hit rate        = weapon Hit + SKL × 2 + LCK - enemy Avoid
Avoid           = SPD × 2 + LCK + terrain bonus
Critical rate   = SKL / 2 + weapon Crit - enemy LCK + skill bonuses   (-15 against a boss)
Critical damage = 3 × normal damage   (against the Entity: half the rate, 1.5 × damage)
Attack Speed    = SPD - max(0, weapon Weight - STR / 5)   (+ weapon and skill SPD bonuses; staves: SPD)
Double attack   = attacker Attack Speed >= defender Attack Speed + 5
```

Doubling reads Attack Speed, never raw SPD: `calculateEffectiveSpeed` and `followUpSpeedThreshold` in `Combat.js` (`DOUBLE_ATTACK_SPD_THRESHOLD`; the Pursuit Ring lowers it, `preventEnemyDouble` effects block the foe's double, and Riposte forces a defender's double). A weapon art follows up only with a lead of 10 (`WEAPON_ART_FOLLOW_UP_SPD_THRESHOLD`), as a plain strike; a `noFollowUp` art never does. Sims read `getCombatForecast(...).attacker.doubles` rather than recompute it.

**Weapon triangle:** Swords beat Axes, Axes beat Lances, Lances beat Swords: +10 Hit and +1 damage with the advantage, -10 and -1 against it. At Mastery rank, +15/+2 and -5/-1. Magic and Bows are outside it.

A run ends when its commander falls (Edric unless the player chose another lord); every other unit can be lost for good.

## Tests and pull requests

- `npm test -- tests/<file>.test.js` runs one file; `npm run test:unit`, `test:harness` and `test:sim` run the suites; `npm run test:e2e:lane -- <lane>` runs browser specs.
- A bug fix comes with a test that fails without it. Assert outcomes (what the player sees, what is saved), with expected values worked out independently of the code. Never skip, disable or loosen a test to get a green run.
- Before a pull request run `npm run format:check`, `npm run lint`, and the suites and `check:*` scripts your change touches. CI (`.github/workflows/ci.yml`) runs all of them but `check:content`, which is for accessory and loot-table edits.
- A draft pull request skips the browser lanes, so its green check is not a signal to merge: mark it ready and wait for that run. Bring `main` in only when there is a conflict; each merge runs every lane again.
- A new browser spec goes in a lane in `tests/e2e/lanes.json`.

## Keeping this file useful

Facts about one system go in its rule file, added where they belong and replacing what they supersede; write the current behaviour, not its history. This file stays under 200 lines, and leaves counts out unless something checks them. `tests/AgentInstructions.test.js` holds the size and checks that the rules' paths and the files named here exist.
