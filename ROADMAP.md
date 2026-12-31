# Rogue Dawn - Roadmap

> **Historical.** The state, priorities and counts here are from early 2026, and much of the list has shipped. The ideas are kept for reference. For the game as it is, see `CLAUDE.md` and `.claude/rules/`.

## Current State

Phases 1-9 complete. 3873 tests across 199 files on `main` baseline (Mar 3, 2026). Deployed to Netlify with Supabase auth + cloud saves. 60 meta upgrades across 6 categories, 113 weapons, 52 skills (7 trigger types), 29 accessories (10 stat + 19 combat), 52 classes (21 base + 30 promoted + 1 boss-tier), 15 terrain types (includes indoor + ballista), 16 map templates (8 rout + 8 seize, 4 biomes), 75 weapon arts, 12 enemy affixes, 23 blessings, 15 consumables, 38 music tracks, difficulty modes (Normal/Hard/Lunatic), Act 4 complete, battle actions (Trade/Swap/Dance), turn bonus system, boss recruit event, tutorial hints, convoy system, terrain hazards (Ice/Lava Crack), reinforcement system, scene router/guard, dual currency meta, FE GBA-style combat forecast, colosseum mercenary arena, entity multi-tile boss, ballista siege weapons, castle biome, recruit promotion, BattleScene decomposition (10 extracted controllers), narrative flavor surfaces. For architecture details, data file reference, and build order, see **CLAUDE.md**.

## Priority Order (Feb 2026)

Organized by impact and logical sequencing:

### Done
1. ~~**Playtest Bugfixes (P0)**~~ - Canto+Wait, stale tooltip, enemy range, node freeze
2. ~~**UI Polish (P1)**~~ - V-overlay tabs, combat forecast, weapon proficiency, forge hover
3. ~~**Anti-Juggernaut & Balance (Wave 0)**~~ - XP scaling, Sunder weapons, enemy skills, shop frequency
4. ~~**Church Upgrades**~~ - Heal/Revive/Promote 3-service menu
5. ~~**Playtest Fixes (Feb 2026)**~~ - Weapon reference integrity, proficiency enforcement, music overlap, volume curve, recruit spawn bias
6. ~~**Playtest Fixes (Feb 2026, follow-up batch)**~~ - Recruit card mojibake, fort guard AI, touch tap targeting, fog undo, Master Seal gating, music overlap recovery, cloud-sync hardening
6a. ~~**Wave 1 Stabilization Gate**~~ - Audio overlap, scene-transition spam, save/cloud correctness
6b. ~~**Wave 2 Low-Risk Content**~~ - Enemy affixes, recruit naming/dialogue scaffold
6c. ~~**Wave 3B Convoy MVP + Wave 3A Wyvern Foundation**~~ - Convoy 5+5 slots, Wyvern classes, enemy/recruit pools
6d. ~~**Wave 4 Weapon Arts (phases 1-2)**~~ - all 75 catalog arts now have shipped mechanics; final deferred placeholders (Tier 3 status + bespoke trio) closed Jun 2026 (`docs/reports/weapon_arts_deferred_closure_spec_2026-06-11.md`)
6e. ~~**Scene-Router + transition hardening**~~ - SceneRouter, SceneGuard, cleanup audits, leak-gate e2e
7. ~~**Act 4 Hard-Mode Acceleration**~~ - All 4 phases shipped (contract alignment, terrain hazards, Act 4 progression, reinforcement system). See `docs/act4-hardmode-rollout-plan.md`.
8. ~~**Recruit Promotion + Castle Biome**~~ - Context-aware recruit promotion at recruit/boss nodes, indoor terrain (Floor/Pillar/Ballista), 3 castle templates, biome selection logic
9. ~~**Colosseum Mercenary Arena**~~ - New node type with merc generation, promotion scaling, arena ladder, overlay UI
10. ~~**Entity Multi-Tile Boss**~~ - 3x3 footprint eldritch boss for Lunatic, splash damage, dual weapons, crit resistance
11. ~~**Ballista Siege Weapons + Zombie Revival**~~ - Mountable ballistas, zombie revival mechanic, dragon breath cone AoE, castle tileset art
12. ~~**Narrative Scaffolding**~~ - 6 flavor surfaces across combat/loot/recruit/shop/church/boss events
13. ~~**BattleScene Decomposition**~~ - Extracted 10 controllers (original 5: VisionRewindController, ForecastOverlay, DeployScreenOverlay, BossRecruitOverlay, LootScreenController; Slices 3-5: PostCombatController, TransitionRecoveryController, LootFlowController, WeaponArtController, InputController), BattleScene reduced from ~10,600 to ~9,800 lines
14. ~~**P0 Hardening + Playtest Fixes**~~ - Abandon Run freeze, Colosseum overlay flow, class innate protection, UI overflow fixes

### Now (Current Sprint)
**Narrative Depth Phase 1 (B+A)** — run-aware narrative flags + lord voice expansion. See "Narrative Depth Workstream" below.

### Next (1-3 Months)
9. **Dynamic Recruit Nodes** - Roster-aware recruit frequency. Natural follow-on after Act 4 extends the run length.
10. **Difficulty Follow-up (Part B+)** - Balance iteration, Lunatic rollout timing, expanded difficulty-aware tuning hooks after Act 4 stabilizes.
11. **Expanded Skills** - Command skills, on-kill triggers (tactical depth)
12. ~~**Status Staves + Countermeasures**~~ - Complete Jun 2026. Enemy Sleep/Silence staves + Herb/Remedy consumables shipped with the status-staff wave; the countermeasure rollout (Restore staff, Warding Charm status-immunity accessory, cure-item loot availability) closed in `docs/reports/status_countermeasures_restore_spec_2026-06-12.md`. Berserk/Plant staves and Pure Water superseded (rationale in that spec; root via weapon arts covers the Plant niche).

### Later (3-6+ Months)
13. **Additional Map Objectives** - Defend, Survive, Escape after Act 4 stabilization
14. **Secret Act + Narrative** - Void terrain, Warp Tiles, Null Zones, Chronophage boss, dialogue system, true ending (See `docs/specs/difficulty_spec.md` section 5-6)
15. **Elite/Miniboss Nodes + Post-Act** - Endgame content and difficulty curve (seize maps already cover much of this niche)
16. **Meta-Progression Expansion** - Full GDD section 9.2 vision + Act 4/Lunatic-specific sinks
17. **QoL** - Undo movement, battle log, battle speed (ongoing). **TODO:** Right-click guard remaining in overlay files (~77 sites across RosterOverlay, HelpOverlay, UnitDetailOverlay, SettingsOverlay, PauseOverlay, DialogueOverlay, etc.)
18. **Acts 2 & 3 content tuning** + Post-Act + Final Boss design
19. **Special Characters** + Lord selection
20. **Full battle animations**
21. **Additional biomes** (coastal, desert, cave, castle per act - See `docs/gdd/gdd_biomes_maps.md`)
22. **Campaign system**
23. **Endless mode + Lunatic+** - Post-Lunatic content (See `docs/specs/difficulty_spec.md` section 12.3)

---

## Narrative Depth Workstream (Jul 2026)

Goal: make the story hold up across repeated runs. The light story scaffold (`docs/specs/light_story_scaffold_spec.md`) shipped the skeleton (act transitions, boss lines, run-complete, node flavor); this workstream adds depth on top of it. All content stays data-driven in `dialogue.json`-style JSON; delivery reuses the existing DialogueOverlay.

**Canon decision:** the story canonically acknowledges the roguelike loop. Sera's visions frame each run as another timeline she is steering; the imperial conflict, the ritual/summoning, and the Entity are all tied to the loop itself. Boss "memory" of prior runs is diegetic, not a wink.

**Phase 1 (now) — Run-aware narrative + lord voice (B+A):**
- Persistent story flags in meta progression (runs completed, defeats by boss, bosses slain, first clears, lord deaths) drive dialogue variant selection with fallback to base keys (missing variant = show base line, never blocks).
- Bosses react to rematches/prior kills; Sera's run-start vision references how the last run ended; run-complete lines evolve.
- Every lord gets a voice: per-lord variants for act transitions and run-complete, weighted toward the chosen commander; lords other than Sera/Edric get real dialogue presence.

**Phase 2 (next) — Mid-battle story beats (E):**
- Boss lines at HP thresholds, commander/lord combat quips, named-boss vs named-lord exchanges. Touches BattleScene — must land as an extracted controller per decomposition rules.

**Phase 3 (later) — Item/enemy lore flavor text (D, Elden Ring-style):**
- Short lore descriptions for weapons, scrolls, potions/consumables, accessories, and enemies/bosses — worldbuilding through item text rather than exposition. Surfaced in inspection/detail overlays and/or a Compendium/Help lore tab.

**Rejected:** camp/rest conversations (Support Bonds-style pair scenes) — not the direction for this game.

---

## Parallel Workstreams (Feb 15, 2026)

Work is intentionally split across parallel agents. Roadmap source of truth remains this file plus merged code on `main`.

1. ~~**Blessings stabilization stream**~~ [complete] Contract validated end-to-end; telemetry + act hit bonus integration landed.
2. ~~**Harness/regression stream**~~ [complete] Deterministic harness stable through all Wave 2-4 + Act 4 merges.
3. ~~**Difficulty follow-up stream**~~ [complete] Normal/Hard/Lunatic all shipped with unlock gating.
4. **Integration cadence** - Small PRs, frequent rebase on `main`, no cross-stream contract breaks (harness/Wave 2 surfaces treated as external).
5. ~~**Economy rebalance stream**~~ [complete] Turn bonus payout correction, kill-gold tuning, church promote pricing, and late-game forge sink expansion landed.

---

## Implementation Waves

### Completed Waves (Summary)
- **Wave 2A-C** (Accessories, Weapons, Forging) - Complete. 18 accessories, 52 weapons, forge system with shop tab + loot whetstones
- **Wave 2D** (Stat Boosters) - Complete. 7 stat boosters in consumables.json, loot-only (not in shops)
- **Wave 2 (Map Generation Enhancements 2A-2E)** - Complete. Terrain-aware enemy placement, template affinity, boss throne AI/guards, recruit visibility safety, and template-driven fog
- **Wave 4A** (On-Defend Skills, New Skills) - Complete. 21 skills, 6 trigger types, 9 class innate skills, 8 scrolls
- **Wave 6A** (Home Base UI) - Complete. 6-tab UI, expanded meta tabs and progression support (current total: 60 upgrades)
- **Wave 7A-B** (Inspection Panel, Danger Zone) - Complete
- **Wave 1** (Battle Actions) - Complete. Trade, Swap, Dance + Canto + Shove/Pull implemented
- **Wave 1.5** (Turn Bonus) - Complete. Par calculation, S/A/B/C rating, bonus gold on loot screen
- **Boss Recruit Event** - Complete. 3 recruit candidates after act boss, lord chance, 29 tests
- **Tutorial Hints** - Complete. 12 contextual hints, HintManager + HintDisplay
- **Loot Rebalance + Stat Boosters** - Complete. Act 1/2 pool restructuring, 7 stat boosters
- **Meta Rework Phase A** - Complete. Repricing, prerequisites, milestones
- **Wave P0** (Playtest Bugfixes) - Complete. Canto+Wait, stale tooltip, enemy range, recruit node freeze
- **Wave 0** (Balance + Anti-Juggernaut) - Complete. Sunder weapons, XP scaling, enemy skills, shop frequency, promoted recruits, guaranteed shop consumables
- **Wave P1** (UI Polish) - Complete. Weapon proficiency display, V-overlay Stats/Gear tabs, shop forge hover stats, guaranteed Vulnerary/Elixir
- **Church Upgrades** - Complete. 3-service menu: Heal All (free), Revive Fallen (1000G), Promote (3000G)
- **Playtest Fixes (Feb 2026)** - Complete. FE GBA-style combat forecast with weapon cycling, weapon reference integrity after JSON round-trips (relinkWeapon), proficiency enforcement across all equip/heal/relink paths, music overlap singleton boot guard, quadratic volume curve, HP persistence hint, recruit spawn bias toward players
- **Playtest Fixes (Feb 2026 follow-up)** - Complete on `main`. Recruit card separator text corruption fix, seize-only fort guard assignment, touch-down tap targeting, fog visibility rollback on move cancel, Master Seal gating for battle promotion, and same-key music overlap recovery
- **Cloud Sync Hardening (Meta Currency)** - Complete on `main`. Timestamped meta payload (`savedAt`), serialized per-table cloud writes, and safer cloud-fetch error handling to reduce silent currency rollback risk
- **Wave 6 Blessings Stabilization** - Complete on `main`. Blessings telemetry + act hit bonus integration landed with analytics coverage
- **Wave 8 Part A (Difficulty Foundation)** - Complete on `main`. Normal/Hard selector, `difficulty.json` contract, deterministic modifier plumbing, run-state persistence, and victory-only Hard unlock gating
- **Startup/Mobile Reliability Hardening** - Complete on `main`. startup telemetry/runtime flags, asset warmup + scene loader split, and watchdog recovery flow

---

## NOW: Stabilization + Content Ramp

Difficulty foundation and blessings integration are now merged on `main`; active work is stabilization confidence plus next content ramp.

1. Preserve blessing + difficulty contract invariants (`docs/blessings_contract.md`, `docs/specs/difficulty_spec.md` Part A).
2. Enforce Wave 1 stabilization gate on all gameplay merges touching scenes/audio/startup/run-state/cloud sync.
3. Run full-suite + harness validation on each merge touching startup, run-state, mode modifiers, or scene transitions.
4. Keep mobile-safe input/scene-loading parity as a non-regression gate for new UI features.
5. Use playtest telemetry to tune Hard economic pressure and blessing pacing before Lunatic rollout.
6. Gate major scene/gameplay merges on SceneRouter adoption and transition leak checks (`SceneGuard` + harness parity).

### Wave 1 Gate (Required Before Major Feature Merges)
- [x] Audio overlap and orphaned-track recovery guards/diagnostics landed on `Title -> Continue/New -> NodeMap -> Battle` and return paths.
- [x] Scene transition spam-click race coverage present (automated) and manual smoke paths added.
- [x] Save/cloud conflict path hardened and observable (timeout/retry/version mismatch paths).
- [x] Test baselines remain green; current repo baseline is 3873 tests across 199 files (Mar 3, 2026).
- [x] Harness/sim smoke passes (`npm run test:harness`, `npm run test:sim` on Feb 12, 2026).
- [x] Two consecutive QA passes with no repro on known crash paths.
- [x] SceneRouter adoption complete for scene transitions (single entrypoint for start/transition/sleep/wake paths, with reason codes).
- [x] Transition cleanup audits are in place: input handlers, tweens, timers, listeners, and scene-local objects.
- [x] Post-transition leak checks run in e2e harness with bounded budgets (listeners/objects/tweens/sound deltas).
- [x] On crash/repro, `SceneGuard` emits last-50 transition/state actions and overlay/input/tween diagnostics.
- [x] Full-run harness exists and is required for merge classes touching scenes, transitions, mode modifiers, and run-state.

### Wave 1.5 Reliability Hardening (Execution Priority: immediate, pre-content)
- [x] Add a canonical `SceneRouter` integration test matrix and migrate remaining manual `scene.start/sleep/wake` callsites.
- [x] Enforce cleanup assertions in `SceneGuard` for every scene transition (active listeners, timers, overlays, tweens, audio channels).
- [x] Add transition-level instrumentation tests for stale overlay/input bleed after pause/resume and scene churn.
- [x] Publish crash bundle artifact (`sceneState`, last 50 events, overlay deltas) for every CI failure in affected suites.
- [ ] Add budgeted leak thresholds per scene and fail fast when exceeded during full-run harness execution.

### Wave 2 Scope (Low-Risk / High-Impact)
- [x] Enemy affixes runtime wiring from `affixes.json` (difficulty-gated, exclusion rules, scaling).
- [x] Affix UI indicator + inspection visibility.
- [x] Recruit naming pools + dialogue scaffold integration (`dialogue.json` data + loader/test coverage).
- [x] Deterministic tests for spawn, exclusions, and serialization.
- [x] Post-merge QA confirms no startup/audio/scene transition regressions.

QA evidence (Feb 12, 2026):
- Pass 1: `npm run test:unit`, `npm run test:harness`, `npm run test:sim` all green.
- Pass 2: repeated `npm run test:unit`, `npm run test:harness`, `npm run test:sim`; all green.

### Open Engineering Tickets
- [x] **TICKET: Boss recruit test suite regression triage (non-blocking for UI overlays)**
  - File: `tests/BossRecruitSystem.test.js`
  - Current state: resolved via `63b80ed`; suite is green (32 passing tests on Feb 12, 2026).
  - Scope: completed candidate pool contract compatibility update (`generateBossRecruitCandidates`) and restored green suite.
  - Priority: P2 (address before next boss-recruit/affix/recruit-system logic merge; not a blocker for NodeMap church/village panel UX fixes)
- [ ] **TICKET: Pause transition telemetry reason normalization (deferred debt)**
  - Context: scene pause callbacks emit uppercase reason labels (`SAVE_EXIT` / `ABANDON_RUN`) while recovery prompt telemetry currently emits normalized values (`save_exit` / `abandon_run`).
  - Accepted for now: pause transition event names are already distinct, so dashboards can disambiguate without reason normalization.
  - Revisit trigger: if telemetry consumers begin keying on `reason` values directly, or if pause transition events are consolidated.
- [ ] **TICKET: Extract shared recruit-node spawn helper for runtime/headless parity**
  - Context: `src/scenes/BattleScene.js` and `tests/harness/HeadlessBattle.js` currently duplicate recruit-node spawn logic (regular + lord paths + meta effects).
  - Goal: centralize recruit-node unit construction in one helper to reduce parity drift risk and test brittleness.
  - Scope: preserve deterministic RNG behavior for both runtime and headless harness callers.

### Wave 3-4 Planned Sequence
- **Wave 3B (Convoy MVP):** core convoy model + persistence, overflow routing, node/deploy access UI, and defensive transaction hardening are now on `main`. Remaining follow-up is cap tuning + incremental UX polish.
- **Wave 3A (Wyvern Foundation, Reclass Deferred):** Wyvern classes, enemy pool/recruit integration, and loot table compatibility are on `main`; class-state hardening for promotion/save-load paths is also landed (moveType/proficiency normalization + legal weapon relink). Remaining work is movement/pathing QA polish and sprite finalization. Defer Second Seal/Reclass.
  - TEMP: Wyvern Rider/Lord battle sprites currently use split blue/red placeholder art. Replace with finalized class-specific sprite set in Wave 3A polish.
- **Wave 4 (Weapon Arts):** Complete. All 75 catalog arts have fully implemented mechanics; the final deferred placeholders (Tier 3 on-hit status, All or Nothing gambit, Annihilate triangle-ignore/kill-buff, Divine Flare RES-pierce/dark-effectiveness) closed Jun 2026 (`docs/reports/weapon_arts_deferred_closure_spec_2026-06-11.md`, `docs/weapon-arts-expansion-status.md`). Data contract + combat/menu flow + forecast parity + act/meta unlock progression are shipped. Home Base informational Arts tab was intentionally removed to reduce UI clutter. Difficulty-aware enemy art usage frequency tuning and polish wrap-up hardening landed. Phase 1 catalog expansion (17 new arts, Tome/Light-compatible magic arts, `combatMods.statScaling`) and Phase 2 tactical-depth implementation (effectiveness/no-counter/range modifiers, 12 additional arts) both shipped.
- **Art production track for Wave 3A/4:** use Imagen API pipeline prompt at `docs/references/imagen-asset-pipeline-prompt.md` and keep `assets/` as source of truth.
- ~~**Deferred until Wave 4 stabilizes:** status staves + countermeasure rollout.~~ Closed Jun 2026 (`docs/reports/status_countermeasures_restore_spec_2026-06-12.md`).

---

## DONE: Act 4 Hard-Mode Acceleration

All phases complete on `main` as of Feb 15, 2026.

- **Rollout plan:** `docs/act4-hardmode-rollout-plan.md` (4 phases, phase-gated)
- **GDD vision docs:** `docs/gdd/` (ported from GDDExpansion, with implementation status headers)
- **Spec:** `docs/specs/difficulty_spec.md` section 8 (Act 4 Hard+ Only)
- Phase 1 (Contract Alignment): ✅ shipped
- Phase 2 (Terrain Hazards + Tilesets): ✅ shipped
- Phase 3 (Act 4 Progression): ✅ shipped
- Phase 4 (Reinforcement System): ✅ shipped (reinforcement + hybrid boss-arena slices complete; follow-on tuning tracked in normal balance passes)

### Wave 7: Additional Map Objectives (Escape Shipped)
**Priority:** Medium - Adds battle variety
**Effort:** 2 weeks

- [ ] `objective: 'defend'` - protect tile for N turns, reinforcements every 2-3 turns, turn counter UI
- [ ] `objective: 'survive'` - endure N turns, heavier reinforcement waves, kill-scaled rewards
- [x] `objective: 'escape'` - ✅ shipped (hybrid rule: all living Lords must exit via escape squares;
      non-lords may exit early for act-scaled gold; endless `repeatingWaves` pursuit reinforcements
      make routing structurally unprofitable; elite loot identity; 3 templates; 12% of
      special-objective-eligible nodes)
- [x] Map templates for shipped objectives (pursuit_road, river_flight, hunters_woods)
- [ ] Bonus objectives: under-par turns or no losses -> extra gold/XP

**Success Criteria:**
- [ ] ~30% of battles use non-Rout/Seize objectives
- [ ] Defend maps feel tense (wave defense)
- [x] Escape maps reward speed over kills (pursuit waves carry heavy XP decay; evac gold + fast
      elite completion bonus reward running)

---

### Wave 8: Difficulty Foundation (Part A) - Shipped
**Status:** Complete on `main` (Feb 11, 2026)

1. Source of truth remains `docs/specs/difficulty_spec.md` Part A and `docs/wave8_difficulty_kickoff.md`.
2. Delivered scope: Normal/Hard/Lunatic selectable (Lunatic requires Hard victory). Full 5-act sequence. `difficulty.json` data contract, run-state persistence, deterministic modifier wiring, and test gates.
3. Latest hardening: Hard unlock now requires true run victory; startup/watchdog flow updated for reliability.

---

### Wave 9: Special Terrain Hazards - Shipped
**Status:** Complete on `main` (Phase 2 of Act 4 acceleration)

#### 9A: New Terrain Types
- [x] Add to terrain.json: Ice (sliding), Lava Crack (end-turn damage)
- [x] Implement hazard behavior in Grid/turn flow (movement preview + deterministic resolution)
- [x] Add terrain to mapTemplates.json (Tundra + Volcano biome templates)
- [x] Add biome-specific tilesets/art mapping for new terrains
- [ ] Defer Cracked Floor/Pit/Rift Portal and Quicksand to later extension scope

#### 9B: Boss Arena Features
- [x] Add fixed-boss map contract scaffolding (`hybridArena`, `phaseTerrainOverrides`)
- [x] Keep fixed boss encounters as explicit exception path via scripted reinforcements through shared scheduler APIs

**Success Criteria:**
- [x] Terrain hazards create tactical decisions (risk damage for shortcut?)
- [ ] Boss battles feel unique and memorable

---

### Wave 10: Meta-Progression Expansion
**Priority:** Medium - Full GDD section9.2 vision
**Effort:** 2-3 weeks

- [ ] Home Base scrolling support if upgrades overflow tab area
- [ ] Current effects summary at top of each tab
- [ ] Lord Weapon Proficiency - unlock second weapon type (300-500 Supply)
- [ ] Lord Weapon Mastery - upgrade primary to Mastery pre-promotion (400 Valor)
- [ ] Base Class Innate Skill unlocks (10 upgrades, 150-250 Supply each)
- [ ] Promoted Class Innate Skill unlocks (10 upgrades, 200-350 Supply each)
- [x] Extra Skill Slot - gate 2nd lord skill slot behind 300 Valor upgrade (shipped)
- [ ] Better Shop Inventory - higher tier items 1 act earlier (2 tiers, 200->400 Supply)
- [ ] Extra Node Events - +1 RECRUIT guaranteed per act (350 Supply)
- [ ] NPC Warriors - recruit battle NPCs gain +2 all stats (200 Supply)
- [ ] Special Characters: `data/specialChars.json` — Gaspar veteran starter implemented; [spec](docs/specs/veteran-knight.md). Other named units remain planned.
- [ ] Tests for new upgrade types, special character creation, equip slot meta

---

### Wave 11: QoL & Polish (Ongoing)
**Priority:** Low-Medium - Nice-to-haves
**Effort:** 1-2 days each

- [ ] **Anti-Refresh Exploit** - Prevent browser refresh from resetting battles (reviving dead units, retrying with no consequence). Current state: refresh mid-battle returns to NodeMapScene with pre-battle roster intact. Preferred approach: save deployed roster snapshot on battle entry ("battle-in-progress" flag); on reload, restore with casualties locked in. Future upgrade path: full mid-battle turn-by-turn suspend saves (serialize grid positions, HP, turn count, fog state). See discussion notes in memory.
- [ ] Undo Movement - store pre-move position, cancel returns unit if no action taken
- [ ] Battle Log - scrollable log of combat results, level-ups, skill activations, defeats
- [ ] Battle Speed Controls - fast mode toggle (2x animations), persist via SettingsManager
- [ ] Auto-End Turn - button to skip remaining units (all units have acted or can't act)
- [ ] Keybind customization - rebind ESC, D, R, etc. via SettingsOverlay

---

## Known Deviations from GDD

| Item | GDD Says | Implementation | Reason |
|------|----------|---------------|--------|
| Inventory cap | 4 items | `INVENTORY_MAX = 5` | Extra slot for flexibility; may revert |
| Act 1 enemy levels | 1-5 | 1-3 (per-node: row0=[1,1], row1=[1,2], row2=[1,3], row3+=[2,3]) | Balance: original range too lethal |
| Knight in Act 1 | In pool | Removed from pool (still boss class) | Balance: too tanky for L1 party |
| Boss stat bonus | Not specified | `BOSS_STAT_BONUS = 2` (was 3) | Balance: 3 was overwhelming |
| Rescue mechanic | Classic rescue (carry + halved stats) | Simple swap (exchange positions) | Simpler; may upgrade later |
| Sim scripts location | `tools/balance/` | `sim/` | Better separation of concerns |
| Weight formula | Not specified | Reworked to `weight - STR/5` | Late-game viability of heavy weapons |
| Church services | Heal only | Heal + Revive (1K) + Promotion (3K) | Makes church nodes worth visiting |
| Sunder weapons | Not in GDD | Enemy-only, halves target DEF | Anti-juggernaut mechanic from playtesting |

---

## Residual Risk / Test Gaps

- **Heal action hidden for non-proficient staff (no scene-level test):** `hasStaff()`/`getStaffWeapon()` now enforce `canEquip`, so the Heal button won't appear for units without Staff proficiency. This is validated by unit tests on the helpers, but no integration test explicitly asserts "Heal action hidden in BattleScene action menu." Validated by behavior inference + manual playtesting for now.
- **Early-map Sera survivability (Normal) reviewed, no immediate stat change (Feb 14, 2026):** opener pressure can still create 2-hit lethal lines on Sera in first-map Fighter-heavy cases, but bumping her to Edric-adjacent bulk was deferred to preserve role identity and avoid broad early-game re-tuning. Keep this tracked under Difficulty Follow-up (Part B+) and prefer encounter-side knobs first if tuning is needed.

---

## Long-Term Vision (6-12+ Months)

- **Full Battle Animations** - Side-view combat animations (64x64 or 96x96) for each class. Combat resolution already decoupled from animation
- **Additional Biomes** - Castle/fortress, cave/dungeon, forest, volcanic, tundra biomes beyond grassland. Map generator takes biome parameter
- **Narrative & Dialogue** - Brief dialogue at rest/recruitment/boss events. Simple text box with speaker portrait, no VN engine
- **Difficulty Modes** - Normal/Hard/Lunatic modifier layers, currency multiplier (Valor + Supply), Act 4, Secret Act, extended leveling, new enemies (Zombies/Dragons), status staves. Full spec: `docs/specs/difficulty_spec.md`. Foundation (modifier layer) ships early; content (Act 4+) ships after objectives/terrain waves.
- **Story Scaffold** - Light narrative: per-Lord motivation, recruitment dialogue, boss encounter lines. Data in `dialogue.json`. Spec: `docs/specs/light_story_scaffold_spec.md`
- **Campaign System** - Multiple campaigns with different biome progressions, boss rosters, enemy pools. Campaign = JSON config
- **Additional Lords** - Kira, Voss, Sera playable (data exists in lords.json). Lord selection at run start
- **Deadly Arsenal + Lord Selection Follow-up** - When lord selection ships, rework Deadly Arsenal to upgrade the selected main lord's baseline Steel weapon into that lord's Personal Weapon path (instead of Edric-only replacement logic).
- **Special Characters** - Named units with fixed growths and personal skills, unlocked via meta-progression
- **Monetization** - If commercial: cosmetic palette swaps, campaign DLC. Never sell gameplay advantages
- **Mobile Web Support** - Spec complete: `docs/mobile-controls-spec.md`. Approach: HTML overlay panels in landscape letterbox space (no d-pad, no canvas changes). Context-sensitive action buttons replace all 11 keyboard shortcuts. Hidden on desktop. ~16-21 hour effort. Architecture guardrails active now: avoid hardcoded 640x480 layout assumptions in new work, centralize scene/layout scaling math, and add touch-parity input paths for new controls.
- **iOS Port** - Capacitor wrapper after mobile web support stable (6-week effort, see `docs/ios-port-spec.md`). Mobile controls HTML overlay works identically in Capacitor's WKWebView — no additional changes needed.

---

## Roadmap Decisions & Tradeoffs

### Why Map Generation Next?
- Map gen improvements affect 100% of battles. Boss throne AI is nearly mandatory for seize maps. Guard enemies + terrain-aware placement make every fight feel smarter.

### Why Keep Blessings Separate From Difficulty?
- Blessings are run-shaping modifiers and difficulty is a baseline challenge layer. Keeping them separate preserves clearer balancing and avoids coupling unrelated tuning axes.

### Why Difficulty Foundation Before Next Content Waves?
- The numeric modifier layer (enemy stats, gold, prices, XP, fog, enemy count) touches only existing systems - zero new features required. Shipping it after Elite Nodes means every subsequent wave is difficulty-aware from the start. Hard is fully playable with just the modifier layer (same acts, tighter economy, tougher enemies). Act 4/Secret Act content ships later when terrain hazards and new enemy types are ready.

### Why Status Staves in Later?
- Status effects are a significant new combat system (3 conditions, hit formula, AI targeting, countermeasure items). They add the most value alongside Act 4's harder enemies where status management becomes a core tactical concern. Countermeasure items (Herbs, Pure Water, Remedy) should be available in shops before status staves appear on enemies.

### Why Enforce Mobile-Safe Architecture Now (Even With Mobile Deferred)?
- Deferring mobile release is fine; deferring mobile-safe architecture is expensive. New gameplay/UI work must avoid locking in desktop-only assumptions so eventual mobile support does not require scene rewrites.
- Guardrail policy for new features: avoid fixed-canvas literals in feature logic/layout placement, route controls through reusable input abstractions, and ensure every keyboard-only action has a clickable/touch-capable equivalent.
- Mobile controls spec (`docs/mobile-controls-spec.md`) defines the HTML overlay approach: landscape-only, context-sensitive buttons in letterbox side panels, Phaser game event bridge. Implementation is independent of Act 4 and can proceed in parallel.

### Asset Source of Truth Policy
- `assets/` is the canonical source of truth for game assets.
- `public/` should be treated as generated/deployment-facing output where needed, not an independently authored mirror of the same assets.
- New asset pipeline work should prevent drift between authored assets and runtime-served assets.

### Cloud Save Concurrency Policy
- Adopt **versioned optimistic concurrency** for cloud saves (run/meta/settings payloads).
- Save records should carry a revision/version token; writes succeed only if client revision matches server revision. On mismatch, client refetches latest, resolves per-slot merge policy, and retries with incremented revision.
- Rationale: protects against silent lost updates from concurrent save operations (multi-tab, rapid fire-and-forget writes, cross-device overlap) while avoiding heavy locking.
- Tradeoff: higher implementation complexity (revision checks + retry/merge flow), but materially stronger data correctness than whole-object last-write-wins upserts.

---

## Next Actions

1. ~~**Waves P0/P1/Wave 0** (Bugfixes, UI Polish, Balance)~~ [done] Done
2. ~~**Church Upgrades + Playtest Fixes (Feb 2026)**~~ [done] Done
3. ~~**Wave 2** (Map Generation Enhancements)~~ [done] Done
4. ~~**Wave 6** (Blessings)~~ [done] Core + telemetry integration merged on `main`
5. ~~**Wave 8** (Difficulty Foundation Part A)~~ [done] Selector + modifier layer + unlock gating merged on `main`
6. ~~**Wave 1 Stabilization Gate**~~ [done] Audio/scene/save/cloud + transition spam QA + merge gates
7. ~~**Wave 1.5 Reliability Hardening**~~ [done] SceneRouter + transition leak + crash traceability
8. ~~**Wave 2 Low-Risk Content**~~ [done] Enemy affixes + recruit naming scaffold
9. ~~**Wave 3B**~~ [done] Convoy MVP -> ~~**Wave 3A**~~ [done] Wyvern foundation (reclass deferred)
10. ~~**Wave 4**~~ [done] Weapon Arts complete — all 75 catalog arts have shipped mechanics (deferred placeholders closed Jun 2026)
11. ~~**Act 4 Hard-Mode Acceleration**~~ [done] All 4 phases shipped on `main` (Feb 15, 2026). See `docs/act4-hardmode-rollout-plan.md`
12. **Dynamic Recruit Nodes** — Roster-aware recruit frequency (after Act 4)
13. **Difficulty Follow-up (Part B+)** -> Status Staves -> Additional Objectives (Defend/Survive/Escape) -> Secret Act -> Meta Expansion

## Deployment

Auto-deploys via Netlify GitHub integration. Pushing to `main` triggers build + publish automatically. No manual `netlify deploy` needed.

