# Mobile beta release

> **Historical.** A log of the September 2026 betas. For making a build today, see `docs/ios-development.md`.

## Current release candidate — September 29, 2026 (upload pending)

Source: `fd2831f` on `main`, the merged [PR #161](https://github.com/virtu333/rogue-emblem/pull/161). This includes #159's changes and the maintenance merges #153–#160 since build 26. #159 and the superseded rotation-guard proposal #162 are closed.

Validation: the final #161 head (`755dd2c`) passed all 27 jobs in [PR CI](https://github.com/virtu333/rogue-emblem/actions/runs/36602452501), and the merged candidate has the identical file tree. Main passed 8,866 unit tests across 557 files (one skipped), production build, data validation/parity, lint/formatting, harness and simulations. All 27 jobs in [main CI](https://github.com/virtu333/rogue-emblem/actions/runs/36622300881) passed on this candidate. Require the latest CI run for the exact upload commit to finish green; the TestFlight workflow enforces this.

The earlier held-touch rotation failure was a test race with the long-press timer: Unit Details legitimately holds the orientation switch until it closes. The final browser specs separately cover a short held press with no release and a completed long press with the detail sheet open. The corrected rotation shard passed on main. Physical iPhone acceptance and a fresh native archive for this candidate remain outstanding.

Upload using the [TestFlight workflow](https://github.com/virtu333/rogue-emblem/actions/workflows/testflight.yml) on `main`: mode `upload`, build number blank (the workflow chooses the next available number), group `Public Playtest`. Record the resulting commit, version/build number, Apple processing result and external review/distribution status here after the run. Upload success and external tester availability are separate stages.

### What to Test — next upload

Paste this into **whats_new** as one line:

> Stronger recruits and larger late-game deployments; Battalion upgrades cost less, with credits for past purchases, and Expanded Ranks is retired with a one-time refund. Skills learned at the five-slot cap now go to a bench you can manage in the roster. Boss recruits and third-lord choices survive a reload, and act transitions save immediately. Trade opens with nothing held and lets you reorder a unit's bag; its first weapon is equipped. Church ceremonies no longer pass a skip tap to the menu underneath. Zombie remains show a countdown and can be smashed. Please load an existing save without uninstalling, check upgrades and skills, rotate during battle and Unit Details, and reload during recruit choices and act transitions. Report any lost progress, duplicate rewards, stuck controls or unreadable text with your phone model, iOS version, build number and the steps that caused it.

### Physical iPhone checks

- Upgrade from the installed beta without uninstalling. Resume an old battle and check roster, inventory, Gambler's Coin, skill bench/waiting-Oath migration and meta progression. Reload again: price-cut credits and the Expanded Ranks refund must not repeat.
- Turn the phone during a short touch, a long press with Unit Details open, and an enemy action. The board switches at a safe boundary; closing Unit Details permits the pending switch. A stale release must not select a unit, and the next fresh tap must work.
- Skip church and act ceremonies by touch. The same finger's trailing click must not activate Leave, View map or Menu beneath the ceremony.
- Force-close/relaunch during boss-recruit and third-lord choices, including after a reroll, and during the act card/story. Offered candidates and the spent reroll persist; a confirmed choice joins once; the next act resumes on its map.
- Reorder a unit's own bag in roster and battle trade. Check the equipped weapon, battle move lock, history and save/resume. Smash visible zombie remains and check their countdown and fog visibility.
- Play a battle → rewards → shop/church → next battle loop offline on a small phone. Check scrolling, long names, notch/home-bar clearance, audio after backgrounding, stronger recruits and late-game deploy limits. Also retain build 26's fog/ambush, placement Back to Map and difficulty-screen checks.

## Playtest fixes, fog ambush and the difficulty ladder — build 26

Version **0.1.0 (26)**, source `657f370c` ([PR #152](https://github.com/virtu333/rogue-emblem/pull/152)), uploaded successfully on September 28, 2026 at **17:58 Pacific** (September 29 at 00:58 UTC). The [TestFlight upload run](https://github.com/virtu333/rogue-emblem/actions/runs/36504560665) completed successfully. Apple processed the build as `VALID`; the workflow added it to **Public Playtest** and submitted external beta review. At that run's completion, review had been submitted; it did not yet establish external approval. Cloud was off (offline build).

Submitted What to Test:

> New difficulty ladder: First Light, Dusk (new, ends at the Emperor), Nightfall (now on to the Entity), Black Sun; please check your existing saves still load and old wins unlock the right rungs. Fog: hidden enemies no longer shape your blue range; walking into one stops you short ("Ambush!"). Rescue/Warp: the chosen ally glows gold and gold squares show where they can land. Oaths: if all 5 skill slots are full, the Oath now waits in the roster (gold mark on Roster) until you give up a skill or let it go. Placement: Menu now offers Back to Map before turn 1. Also: HP accessories can't be swapped to heal, weapon arts and scrolls read as short cards, battles no longer start in silence, many smaller playtest fixes. Tell us anything that feels off, especially fog, placement and loading an old save.

## Rename to Rogue Dawn — implemented September 25

The game is now **Rogue Dawn** (was "Rogue Emblem" on the title / "Emblem Rogue" on the home
screen). The app carries the new name everywhere a player sees it: home-screen label
(`CFBundleDisplayName`, Capacitor `appName`), title and auth lockups, How to Play, PWA manifest
and `<title>`. Unchanged on purpose: bundle ID `com.davechen.emblemrogue`, team, provisioning,
version scheme, and every storage key, so testers keep their saves and the build lands on the
same App Store Connect record. `CFBundleName` stays `$(PRODUCT_NAME)` (the target name, `App`);
iOS shows the display name. Build-archive paths below (`EmblemRogue-Beta-N`) are history.

Outside the repo (App Store Connect, owner only): App Information → Name "Rogue Dawn"
(and subtitle), TestFlight → Test Information (beta app description / What to Test copy),
and the store listing's keywords/description/screenshots before any public release.

## Compact sidebar and playtest fixes — build 20 (September 22)

Source commits: `2f1c0fe`, `e7048cf`. Version **0.1.0 (20)** archived at `/tmp/EmblemRogue-Beta-20.xcarchive`; all 819 web assets match the production build. Bundle identity/build, no development server, and explicit local-only cloud setting verified. Includes compact persistent terrain/objective/counters, selection-sensitive commands, Danger hold guidance, reward/equipment flows, outcome-first history labels and the targeted balance follow-ups.

Verification: 5,715 unit tests, 165 harness tests, eight sidebar/planning/escape browser cases, twelve preceding playtest-follow-up browser cases, production build/native sync and fresh production offline smoke passed. Targeted lint has zero errors. Physical iPhone acceptance remains outstanding. Tester notes: `/tmp/EmblemRogue-Build20-WhatToTest.txt`. Upload succeeded at **11:05 Pacific** (`/tmp/build20-upload.log`, `EXPORT SUCCEEDED`). Apple processing and external review completed. App Store Connect confirms **Testing** in **Public Playtest** (four testers), with tester notes saved and automatic notifications enabled. Build ID: `460e2e8d-da9b-444e-bbe5-1625e8426f9b`. GitHub push skipped.

## Balance and battle commands — build 19 (September 22)

Source commit: `c3c18b7`. Version **0.1.0 (19)** archived at `/tmp/EmblemRogue-Beta-19.xcarchive`; all 819 web assets match dist. Upload succeeded at 00:49 Pacific after retrying an Apple checksum/network failure. App Store Connect confirms **Testing**, assigned to Public Playtest (four testers), notes saved and automatic notifications enabled. Verification: 5,708 unit tests, 165 harness tests, 24 targeted mobile browser cases, all four PR simulation slices, data validation/parity, production build and native sync. Physical iPhone acceptance remains outstanding. Details: [balance release](balance-release-2026-09-22.md).

## Battlefield rewind and combat clarity — build 18 (September 21)

Source commit: `28712fc`. Version **0.1.0 (18)** archived at `/tmp/EmblemRogue-Beta-18.xcarchive`. All 819 web assets match a fresh build of the committed source. Bundle/version verified, no development server override, cloud explicitly disabled. Upload succeeded at **23:35 Pacific** (`/tmp/build18-upload.log`, `EXPORT SUCCEEDED`). Apple processing and external submission completed. App Store Connect reports **Testing**; Public Playtest assigned (four testers), notes saved, automatic notifications enabled. Build ID: `0b494398-b8e0-4824-b20e-3ca6517b1b37`.

Scope: battlefield history with action/turn stepping, recorded movement/combat cues, historical fog and safe rewind handoff; repeated-session texture cleanup and history text RNG isolation. Recent updates include explicit planned-hit counts, advancing enemy clerics, detailed weapon-art mechanics, Phantom Rush's 8 HP upfront cost, and an offscreen ready-unit locator. Sprite experiments are archived documentation only.

Verification: 5,681 unit tests, 165 harness tests, all four PR simulation slices, 47 focused browser cases plus production offline WebKit smoke, schema/parity, lint and production build passed. The broad browser suite is not green: 25 unresolved cases reproduce on the shipped baseline; two additional initial input failures passed isolated checks. Physical iPhone acceptance checks remain. Full findings and evidence: [release review](battlefield-rewind-release-review-2026-09-21.md).

## Sprite readability — build 17 (September 21)

Version **0.1.0 (17)** archived at `/tmp/EmblemRogue-Beta-17.xcarchive`; all 818 web assets match dist, bundle/version verified, no development server override, cloud explicitly disabled. Source changes: `d194606`, `a32fb2c`; accepted art direction: `1ffdeae`. Upload succeeded at **19:59 Pacific** (`/tmp/build17-upload.log`, `EXPORT SUCCEEDED`). Apple processing and external submission completed. App Store Connect confirms **Testing**, assigned to **Public Playtest** (four testers), with notes saved and automatic notifications enabled. Build ID: `9a81db30-da6d-4fcd-9dc6-5862fa8e57b0`. Public link: https://testflight.apple.com/join/UeWBYA5n.

Scope: consistent flyer/mage sizing, brighter player Archer/Myrmidon/Duelist/Knight colors with dark outlines, larger player Fighter/enemy Knight, corrected base Sera/Berserker King crop and feet. Blue outlines remain development-only. Tile sizes and gameplay unchanged.

Verification: three palette safety tests freshly passed; three muted headed sprite cases passed on the final source, including movement/rewind anchors and thirteen class/tier examples. Controlled terrain comparisons visually inspected. Targeted lint, production build, Capacitor sync and archive passed. Initial development signing attempt failed because no device profile is available; the documented unsigned-archive/distribution-export workflow succeeded at archive time. Tester notes: `/tmp/EmblemRogue-Build17-WhatToTest.txt`.

## Legendary lord traits and staff recovery — build 16 (September 21)

Version **0.1.0 (16)** archived at `/tmp/EmblemRogue-Beta-16.xcarchive`; all 818 web assets match dist, bundle/version verified, no development server override, cloud explicitly disabled. Upload succeeded at **19:02 Pacific** (`/tmp/build16-upload.log`, `EXPORT SUCCEEDED`). Source commit: `49c7402`. Apple processing and external submission completed. App Store Connect confirms **Testing**, assigned to **Public Playtest** (four testers), with tester notes saved and automatic notifications enabled. Build ID: `97d2bc3b-a7a1-4733-8ced-3174ca1af136`. Public link: https://testflight.apple.com/join/UeWBYA5n.
Scope: refill per-battle staff uses at victory, seven lord-specific legendary traits,
5% new-run chance with 300/600 Valor upgrades to 10%/15%, readable trait labels and
Compendium explanations. Existing lord traits are preserved; portraits unchanged.

Verification: 5,646 unit tests / 335 files, plus two new passing production staff-heal
cases; 219 timeline tests; 56 journey tests; 24 focused legendary/healing tests;
one muted headed mobile roster/Compendium/recovery case. Data schemas/parity and
production build pass. Targeted lint: zero errors, 11 existing warnings. Counts overlap.



## Timeline release — build 15 (September 21)

Version **0.1.0 (15)** archived at `/tmp/EmblemRogue-Beta-15.xcarchive`. All **818 web assets** match the production distribution; bundle identity/version and absence of a development server verified. Cloud explicitly disabled. Source feature commit: `31242d0`; release preparation: `641e4fc`. Upload succeeded at **17:52 Pacific** (`/tmp/build15-upload-retry.log`, `EXPORT SUCCEEDED`). The initial attempt hit an Apple server-side error before transfer; retrying the same archive succeeded. Apple processing and external submission completed. App Store Connect confirms **Testing**, assigned to **Public Playtest** (four testers), with tester notes saved and automatic notifications enabled. Build ID: `7fc13e09-f2b0-4050-8899-3404c57db150`. Public link: https://testflight.apple.com/join/UeWBYA5n.

Scope: free battle history and detached previews, player-action rewinds on Normal/Hard, turn-start rewinds on Lunatic, fixed outcomes for new battles, durable fatal decisions and free defeat reports. Enemy-action rewind destinations cancelled by Dave; enemy history remains review-only. Build also includes the previously uploaded build-14 changes.

Verification: **5,629 unit tests**, **219 timeline checks**, **165 harness tests**, and **four muted headed browser checks** passed in the completed feature wave (counts overlap). A fresh narrow adversarial spot-check found no blockers and passed **39 focused tests** covering atomic charge/target persistence, fatal/Accept Fate quota retry, and preview isolation/fog. No additional product patch was needed. Production build, Capacitor sync, and archive passed. Physical-phone scrolling, touch cancellation, old-save upgrade and long-history performance remain tester checks. Tester notes: `/tmp/EmblemRogue-Build15-WhatToTest.txt`.

## Build 14 — September 21, 2026

Version **0.1.0 (14)** uploaded successfully at **15:27 Pacific** (`/tmp/build14-upload.log`, `EXPORT SUCCEEDED`). Archive: `/tmp/EmblemRogue-Beta-14.xcarchive`; bundle/version and all 817 archived web assets verified against the built distribution. Cloud explicitly disabled. Source commit: `33e3cca`; remote proposal/test fixes reconciled in `efd4208`, no GitHub push. Apple processing and Public Playtest assignment are pending.

Scope: durable pending reward choices/drafts with map re-entry and safe save retry, pre-move submenu cancellation, persistent global Danger, roster equipment persistence and preview restoration, clearer arena/mercenary/equipment information, two-Vulnerary rewards, first-boss-reaching milestone and shop stock differentiation. Timeline remains deferred.

Verification: **5,510 unit tests / 327 files**, **56 journey tests**, production build/Capacitor sync/archive passed; lint zero errors (existing warnings). Two code-focused adversarial reviews completed and findings addressed. Muted 844×390 browser checks covered Item → Back → move, pinned Danger, multistep reward → map → reopen, Compendium, and a real Slot 1 pending bundle → page reload → same Sera selection → one claim → correct three carried Vulneraries and route advancement. Standalone dev fixture navigation was not counted as durable-save verification. Physical touch/device upgrade remain tester checks. Tester notes: `/tmp/EmblemRogue-Build14-WhatToTest.txt`.

## Build 13 — September 21, 2026 — Testing

Version **0.1.0 (13)** uploaded successfully at **12:08 Pacific** (`/tmp/build13-upload.log`, `EXPORT SUCCEEDED`). Archive: `/tmp/EmblemRogue-Beta-13.xcarchive`. Cloud explicitly disabled. Local commit: `63b85b9`; no GitHub push. App Store Connect confirms **Testing** in **Public Playtest** with four testers, notes saved and automatic notifications enabled. Build ID: `20a38907-4b02-49fa-ac84-70a7c0d8ced5`. Public link: https://testflight.apple.com/join/UeWBYA5n.

Scope: readable mobile inspection, clamped crit/kill quips, service-route spacing, and title button layout. Reviewer note: `docs/build13-review-note.md`. Verification: 5,690 tests / 342 files; nine headed browser cases; 1,000 seeded route-contract maps; targeted lint zero errors, theme/build/sync/archive passed. Tester notes: `/tmp/EmblemRogue-Build13-WhatToTest.txt`. Existing saved routes are preserved.

## Build 12 — September 21, 2026 — Testing

Version **0.1.0 (12)** archived at `/tmp/EmblemRogue-Beta-12.xcarchive`; bundle `com.davechen.emblemrogue` and build number verified. Production assets rebuilt after U7 and synced with cloud explicitly disabled. Signed upload succeeded at **11:28 Pacific** (`/tmp/build12-upload.log`, `EXPORT SUCCEEDED`). Processing and external review completed. App Store Connect confirms **Testing** in **Public Playtest**, with tester notes saved and automatic notifications enabled. Build ID: `0de7fc0d-97ad-409d-acb5-2ce972ad699b`. Public link: https://testflight.apple.com/join/UeWBYA5n.

Scope: remaining presentation/story/gameplay wave, September 21 adversarial-review fixes, and U7 threat intensity/pinning. Brief reviewer handoff: `docs/build12-review-note.md`; tester notes: `/tmp/EmblemRogue-Build12-WhatToTest.txt`. Release changes committed locally as `7273131`; no GitHub push.

Verification: **5,686 combined tests / 342 files**, **47 distinct headed browser cases** across presentation, input, fog, hints, reload and production offline smoke; all PR simulation slices passed earlier in this review wave. Data schemas/reference/theme and 27-file parity pass. Lint zero errors (309 existing warnings); targeted U7 lint clean. Production build, Capacitor sync and archive pass. Initial browser failures were corrected test contracts/setup: trait randomness in the speed matrix, persistent teaching-note acknowledgment, configured server address, stepped-threat record/copy and keyboard frame timing. No product failure was waived. U7 lifecycle/checkpoint/RNG review found no outstanding blocker.

Logs: `/tmp/build12-final-unit.log`, `/tmp/build12-presentation.log`, `/tmp/build12-followups.log`, `/tmp/build12-u7.log`, `/tmp/build12-contracts.log`, `/tmp/build12-final-contracts.log`, `/tmp/build12-reload-final.log`, `/tmp/build12-production-smoke.log`. Physical-phone upgrade/audio/safe-area/gesture checks remain tester priorities.

## Build 11 — September 21, 2026 — Testing

Version **0.1.0 (11)** archived at `/tmp/EmblemRogue-Beta-11.xcarchive`; bundle ID/version verified. Signed upload succeeded at **00:39 Pacific** (`/tmp/build11-upload.log`, `EXPORT SUCCEEDED`). Processing and external review completed. App Store Connect confirms **Testing** in **Public Playtest**, with What to Test saved and automatic tester notifications enabled. Build ID: `4f218261-1924-471e-b4c0-f3c560235162`. Public link: https://testflight.apple.com/join/UeWBYA5n. No GitHub commit/push.

Changes: presentation/onboarding checkpoint plus escape-map visibility, stat-booster/cure use, item-description audit and art details, revival catch-up, Act 1 boss rewind reward, and Vampiric 15% rounded down. Reviewer handoff: `docs/presentation-checkpoint-review-2026-09-20.md`. What to Test: `/tmp/EmblemRogue-Build11-WhatToTest.txt`.

Verification: 5,317 unit tests, 162 harness tests, all PR full-run simulation slices, 12 latest headed item/roster/escape checks and production offline phone smoke; data/schema/theme gates and production build/Capacitor sync/archive passed. Lint zero errors with existing warnings. Physical-device upgrade/audio/safe-area checks remain tester priorities.

## Build 10 — September 20, 2026 — Testing

Version **0.1.0 (10)** archived at `/tmp/EmblemRogue-Beta-10.xcarchive`; bundle version verified. Upload succeeded at **18:09 Pacific** (`/tmp/build10-upload.log`, `EXPORT SUCCEEDED`). Processing and external review completed. App Store Connect now confirms **Testing**, assigned to **Public Playtest** with automatic tester notifications enabled. What to Test notes were saved and submitted. Build ID: `8e3d4884-cabe-4547-a141-a88d31480fbd`. Distribution was completed after the user restored the App Store Connect session.

Changes: both UX contract audits, including service/arena/caravan persistence, resolved combat/promotion presentation checkpoints, movement/Canto/rewind integrity, shared fog/status/danger rules, contextual management information, cancelable touch controls/panning, save identity/conflict recovery and verified logout backup. Arena now grants threshold skills before saving. New optional save fields are backward-compatible; no new remote telemetry. No GitHub commit/push.

Verification: **5,291 unit tests**, **109 harness tests**, all PR simulation slices, **79 headed browser cases without retries**, production offline mobile smoke; formatting, lint (zero errors, 307 warnings), data/reference/theme parity, production build/Capacitor sync and Xcode archive passed. Independent reviewers found and helped fix cloud save-loss and sleeping-resume edge cases before packaging. Physical iOS behavior remains a tester priority.

GitHub: the branch is published as [PR #64](https://github.com/virtu333/rogue-emblem/pull/64) on September 21, 2026. The first CI run failed only in `e2e-smoke`: three contract specs pinned `http://127.0.0.1:3000` while the shared Playwright server binds `localhost`, which the Linux runner resolves to IPv6. The specs now use the shared base URL, two keyboard-traversal expectations in `ui-review-regressions.spec.js` were updated to the current focus contract, and the reclass reload contract dismisses the first-battle Field notes hint before tapping the map.

Reviewer note: `docs/ui-release-review-note.md`. Implementation/evidence: `docs/ux-contract-implementation.md`, `docs/ux-supplement-implementation.md`. Final browser artifacts: `/tmp/build10-final-browser`; tests log: `/tmp/build10-final-browser.log`. Submitted tester notes: `/tmp/EmblemRogue-Build10-WhatToTest.txt`. Public link: https://testflight.apple.com/join/UeWBYA5n

## Build 9 — September 20, 2026

Version 0.1.0 (9) archived at `/tmp/EmblemRogue-Beta-9.xcarchive`; CFBundleVersion and bundle identity verified. Upload succeeded September 20, 2026 at 13:51 Pacific; App Store Connect reports **Testing**, assigned to **Public Playtest**, with automatic tester notifications enabled and 4 invitations. Build ID: `88b75d02-2753-4a7b-9858-d019ff3414ab`. Processing and external review completed. Public link: https://testflight.apple.com/join/UeWBYA5n Upload log: `/tmp/build9-upload.log`.

Changes since build 8: prevent Compendium and other DOM menu taps from reaching covered game controls; isolate the full battle sidebar, compatibility rails and recovery UI; recover a canvas mouse press released over a menu; prevent held Confirm/Back from activating multiple layers; preserve focus when a picker choice becomes unavailable. No save schema or balance changes. No GitHub push.

Verification: 5,201 unit tests; 109 harness tests; all PR simulation slices; data/reference/theme parity; production build and Capacitor sync; lint zero errors (existing warnings); 83 unique headed browser cases across the audit and corrected test reruns; production offline phone smoke passed. Physical iOS validation remains a tester priority.

Tester notes: `/tmp/EmblemRogue-Build9-WhatToTest.txt`. Reviewer handoff: `docs/ui-release-review-note.md`. Detailed evidence: `docs/input-boundary-audit.md` and `docs/compendium-input-fix.md`.

## Build 8 — September 20, 2026

Version 0.1.0 (8) archived at `/tmp/EmblemRogue-Beta-8.xcarchive` with CFBundleVersion verified as 8. Upload succeeded September 20, 2026 at 12:42 Pacific (`/tmp/build8-upload.log`, `EXPORT SUCCEEDED`). Processing and external review completed. App Store Connect reports **Testing**, assigned to **Public Playtest**, with automatic tester notifications enabled. Build ID: `d4b93bb4-fceb-44b4-9d7d-3b29d4cffd72`. Public link: https://testflight.apple.com/join/UeWBYA5n

Changes since build 7: one-tap mobile unit actions on all terrain; contextual combat action descriptions; combat-weapon restoration when staff targeting is cancelled; unavailable abilities remain visible with uses/reasons and a working Back action; approved option 1 contrast outlines across battle sprites, lighter spent-unit tint and quieter Plain terrain. The option 2 density experiment was removed. No sprite size, save schema or balance changes in this checkpoint. No GitHub push.

Verification: 5,198 unit tests, 109 harness tests, all PR simulation slices, reference/data/theme parity, lint zero errors (existing warnings), production build and Capacitor sync. Headed browser release selection: 29 unique checks passed across the main run and corrected sprite-test rerun; production offline phone smoke passed. Two stale test assertions were updated for contrast texture names and independent portrait preload. Independent adversarial review found no outstanding blockers.

Tester notes: `/tmp/EmblemRogue-Build8-WhatToTest.txt`. Reviewer handoff: `docs/ui-release-review-note.md`. Combat coverage: `docs/combat-actions-browser-review.md`. Physical-device thumb input, sprite readability, controller use and carried-over saves remain playtest priorities.

## Build 7 — September 20, 2026

Version 0.1.0 (7) archived and uploaded successfully to App Store Connect at 09:39 Pacific. Archive: `/tmp/EmblemRogue-Beta-7.xcarchive`. Upload log: `/tmp/build7-upload.log` (`EXPORT SUCCEEDED`).

**Distribution complete:** App Store Connect reports **Testing** for 0.1.0 (7), assigned to Public Playtest on September 20, 2026 with automatic tester notifications enabled. What to Test notes were submitted. Build ID: `af6f2a11-503d-47ff-91db-57ab78f9f561`. Public link: https://testflight.apple.com/join/UeWBYA5n

Changes: result-screen teardown crash and post-dialogue shutdown race; native save/resume/result/hint UI; foreground audio recovery; combat-weapon restoration after staff actions; Normal Act 1 Cavalier exclusion until a third unit has joined. No save schema change, no GitHub push.

Verification: 5,183 unit tests; 109 harness tests; PR simulations; lint (zero errors), theme/reference/data parity and production build; 15 headed recovery/progression/scene cases, full mobile run loop and offline production smoke. Independent adversarial review completed and findings fixed.

### What to Test for build 7

- Resume an existing saved battle and start another run after defeat. Save selection, resume choices and results now use the updated interface.
- Switch to another app and return with music on, and repeat with music muted. If iOS requires it, the next tap should restore audio without resetting the track or volume.
- Have Sera heal, then receive an enemy attack at a valid tome range. She should re-equip her combat weapon after the staff action.
- On Normal, early Act 1 encounters should have no Cavaliers until another unit has joined. Existing generated battle saves are unchanged.
- Report unreadable text, stuck controls, or crashes with the build number and the preceding steps.

Review handoff: `docs/ui-release-review-note.md`. Plan and visible audit: `docs/run-resume-ui-plan.md`.

## Implemented

- Touch Home Base: commander/partner portraits, unlock states, starting-skill assignments and slot limits, upgrades, Begin Run, and return navigation. Existing meta progression methods own every mutation.
- Touch battle rewards: readable choices/descriptions and explicit confirmation, with existing recipient and reward rules.
- Shop: larger rows, tabs, recipient buttons and forge choices; clipped scrolling rows and separate footer actions. Touch drags do not sell/forge or choose a recipient.
- Shared weathered palette for roster/pause/Home Base/rewards. Mobile production builds enable rebuilt battle presentation; deterministic lab maps remain development-only.
- Scene cleanup fixes for reward transitions, and mobile Cancel advances campaign dialogue.
- Local-only play remains the default. The existing first-run shortcut goes directly to the campaign; Home Base becomes available on returning runs.

## Verification

Targeted unit coverage: 353 tests across meta progression, Home Base, loot, shop, dialogue and touch activation. Mobile browser coverage: 15 tests across Home Base, upgrades, roster and a scripted campaign loop. The separate production smoke test blocks external requests and starts a battle without dev/lab query flags.

The scripted loop uses isolated save data, a deterministic shop itinerary, and a fixture to finish combat. It checks real touch commands, reward navigation, spending, equipment, next-battle navigation and local persistence. It is not a combat balance or full-campaign playtest. Native iOS Simulator launch and an existing suspended-battle resume were also checked.

Run:

```sh
npx playwright test tests/e2e/mobile-home-base.spec.js tests/e2e/mobile-upgrades.spec.js tests/e2e/mobile-roster.spec.js tests/e2e/mobile-run-loop.spec.js
npm run ios:sync
npx playwright test --config playwright.release.config.js
```

## Packaging — historical initial beta

- Bundle ID: `com.davechen.emblemrogue`
- Version/build: `0.1.0 (3)`
- Apple team: `Y463W47P77`
- Landscape iPhone/iPad Capacitor app; assets bundled, no development server URL.
- Game app icon replaces the Capacitor placeholder.
- Uses no non-exempt encryption (`ITSAppUsesNonExemptEncryption = false`).

The first beta was archived with signing disabled at archive time, then successfully signed during the normal App Store Connect export using the account's Cloud Managed Apple Distribution certificate. Development provisioning currently has no registered device. The exported IPA is signed; the source archive is unsigned and Xcode Organizer cannot distribute it directly while its Team metadata is empty. Do not edit that metadata to bypass Organizer checks. The command-line export handles team selection using ExportOptions.

```sh
npm run ios:sync
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath /tmp/EmblemRogue-Beta.xcarchive \
  CODE_SIGNING_ALLOWED=NO archive
xcodebuild -exportArchive -archivePath /tmp/EmblemRogue-Beta.xcarchive \
  -exportOptionsPlist /path/to/ExportOptions.plist \
  -exportPath /tmp/EmblemRogue-Beta-export -allowProvisioningUpdates
```

ExportOptions values: method `app-store-connect`, destination `export`, teamID `Y463W47P77`, signingStyle `automatic`, manageAppVersionAndBuildNumber `false`. Use destination `upload` after the app record exists. Increment the build number before replacing a build already accepted by Apple.

## Release history

- Build 1: upload succeeded on September 17, 2026 (verified in the Xcode upload log).
- Build 2: UI cohesion and review fixes `82db34b`; release metadata `0d5a863`.
  Archived and uploaded September 18, 2026 at 14:25 Pacific. Apple completed
  processing and approved external beta review. Assigned to `Public Playtest`,
  with What to Test saved and automatic tester notification enabled.
  Verified **Testing** in the external group after approval.
  Public link: https://testflight.apple.com/join/UeWBYA5n

## Build 2 gates

- 5,100 unit tests; 109 harness tests; all PR full-run simulation slices passed.
- Reference/data parity and theme parity passed.
- 13 mobile browser checks and production offline/style check passed.
- ESLint has zero errors (existing warnings remain).

## Build 2: What to Test

This build unifies menus, dialogue, and route-map presentation and fixes mobile
service controls, combat forecasts, keyboard navigation, and scrolling behavior.

Please focus on:

- A complete Home Base → battle → rewards → shop/equipment → next battle loop.
- Physical iPhone: Compendium search with the software keyboard open, notch/home
  indicator clearance, and normal thumb taps versus scroll gestures in Shop/Church.
- Shop, Church, Colosseum, loot sub-screens, and Advanced management: overflowing
  text, clipped rows, missed taps, and reliable Back/Close behavior.
- Combat forecast: portrait size, scrollable details, weapon switching, Cancel,
  and explicit Confirm attack.
- Resume an existing save carried over from the previous TestFlight build.
  Please do not uninstall first; progress is saved locally.
- Older phones: cold-launch time and first route-map loading.
- Desktop keyboard, if available: Home Base → Difficulty → Blessing → Node map →
  Compendium → Settings, including arrows, Enter, Escape, M, and / for search.

When reporting a problem, include phone model, iOS version, the screen/action,
expected versus actual behavior, and a screenshot or recording when possible.

## Later maintenance (not release blockers)

- Migrate compatibility palette aliases to canonical names before removing them.
- Explicitly decide whether to retain non-DOM Phaser Home Base/node-map paths as
  test fallbacks or remove them together with dependent tests.

## First tester focus

- Small phone touch targets, notch clearance, readable descriptions and scroll/selection behavior.
- First-run tutorial and returning-player loadout, skill slots and upgrade costs.
- Rewards, inventory/convoy transfers, shop buy/sell/forge, and recipient cancellation.
- Suspend, force close, relaunch and Continue; airplane-mode play and save/resume.
- Real-device audio interruptions, performance, heat and battery. These have not yet been physically tested.
- Saves are device-local; uninstalling the app can remove progress. No cloud-sync promise.

Keep map sizes and balance unchanged for this beta. Further art and menu polish should follow tester feedback.

## Git publication status — historical initial beta

The release commits are on local `mobile-rebuild-checkpoint`. Pushing to
`virtu333/rogue-emblem` returned HTTP 403: the active GitHub CLI account
`davechenbhh` lacks write access. No merge was performed.

## Build 3 title-screen hotfix

Solid selected-button fill, separated title-menu rows, a pixel-font cursor instead
of an emoji, and repositioned sound hint. Text texture resolution is synchronized
with text style resolution for correct Canvas fallback rendering.

Validated: 5,100 unit tests; title-screen browser check at 844px and 667px widths;
visual screenshot review and touch navigation; production offline smoke passed.
Build 3 uploaded September 18, 2026 at 14:51 Pacific, approved and verified
**Testing** in Public Playtest. Hotfix notes saved; automatic notifications enabled.
Source commit: `9aeb140`. GitHub retry was blocked by automatic approval review
pending explicit destination/payload approval; the earlier account-access blocker
also remains.

## Build 4: native roster, party and rewards

Build 4 completes the rebuilt roster, deployment, recruitment and reward menus, with compact controls and unified styling.

Please test:
- Roster: promotion/reclass, skill and weapon-art scrolls, equipment, trading and convoy transfers, including full bags and blocked choices.
- Deployment and recruitment: inspect units, open/close Roster, retain selected units, skip optional recruits and reroll lord choices.
- Rewards: recipient selection, Back, forge/imbue/booster choices and both picks after elite battles. Try rapid taps and cancellation.
- Rotate with a menu open; check small-phone text, scrolling, notch clearance and the software keyboard in Compendium.
- Resume a save from build 3 without uninstalling; complete a battle-to-shop-to-next-battle loop offline.

Known behavior: closing/reloading during rewards retains the win but forfeits unclaimed loot. Saves are local to this device.

Please include phone model, iOS version, screen/action and a screenshot or recording with feedback.

Validation: checkpoint gates passed (5,117 unit tests, 109 harness tests, PR
simulation slices, parity/theme and browser suites). Independent adversarial
review found one elite reward focus issue; fixed and all six reward regressions
passed. Production offline smoke passed after iOS sync.

Distribution status: build 0.1.0 (4) uploaded successfully September 18, 2026
at 23:14 Pacific. External review submitted with Public Playtest selected and
automatic tester notifications enabled; App Store Connect reports **Testing**.
Build ID: `7b6b4e3f-fc71-488d-a81a-02ee09c3d797`.
Public link: https://testflight.apple.com/join/UeWBYA5n
No GitHub push requested or performed.

## Build 5: battle interaction and turn-start fixes

Build 5 fixes consumable and battle submenu interactions, adds native progression,
rewind and trade menus, improves reward icons/reference menus, and repairs Shop
preview and Colosseum input behavior.

A fast action during the turn banner could previously skip turn-start effects.
Player controls now unlock after effects finish, with stale-phase checks for
rewind, defeat and shutdown. Resume also protects generated text texture keys
against collisions after RNG reseeding, without changing gameplay randomness.

Validation: 5,137 unit tests across 275 files; 109 harness tests; all PR simulation
slices; data/reference/theme checks; lint zero errors (existing warnings remain);
production build and offline iPhone smoke. Final combined menu/reward/run-loop
suite: 13 passed; battle submenu phone/desktop: 9 passed. Independent review also
verified generated-text rendering/cleanup and the full save/resume loop, with no
remaining blocking findings.

Tester notes: `/tmp/EmblemRogue-Build5-WhatToTest.txt`.
Reviewer handoff: `docs/ui-release-review-note.md`.
Archive: `/tmp/EmblemRogue-Beta-5.xcarchive` (verified CFBundleVersion 5).
GitHub push skipped as requested. Physical-device playtesting remains the next
validation step for touch, controller, notch/rotation and carried-over saves.

Upload succeeded September 19, 2026 at 10:07 Pacific. App Store Connect build ID:
`41819793-220f-4d7b-b88a-af48ee8e9ac3`. Processing completed; external review submitted with Public Playtest selected
and automatic tester notifications enabled. App Store Connect reports **Testing**.
Public link: https://testflight.apple.com/join/UeWBYA5n

## Build 6: service readability and gameplay audit

Native Shop Buy/Sell/Forge and recipient confirmations replace scaled canvas
item tooltips. Church and Colosseum decision screens now use the same readable
menu kit. Battle equipment/consumable choices include stat/effect summaries.
Shop transactions/restocks and roster returns persist; promotions/revival retain
canonical costs, limits and eligibility with stale-choice checks.

Adversarial review added 35 command tests and checked economy parity, input
ownership, cleanup and save boundaries. Fixed roster/restock save gaps, combined
forge-discount cap, full-convoy recipient gating, promotion comparison details,
and arena header labels/stale callbacks. Final browser verification also caught
and fixed the staff summary's healer context.

Validation: 5,172 unit tests / 277 files; 109 harness tests; all PR simulation
slices; reference/data parity/theme gates; lint zero errors; production build.
Final phone service/submenu/progression suite 17 passed, native reward suite six
passed, complete touch run/shop/next-battle/local-resume passed, three desktop
checks passed, production offline smoke passed.

Archive `/tmp/EmblemRogue-Beta-6.xcarchive` verified CFBundleVersion 6.
Tester notes `/tmp/EmblemRogue-Build6-WhatToTest.txt`.
Coverage/plan `docs/shop-readability-plan.md`; reviewer handoff
`docs/ui-release-review-note.md`.

Arena intentionally retains save-on-Leave; persisting intermediate arena actions
also requires persisting per-visit fight/hire/XP limits. No balance/save-schema
changes. Physical-device testing remains for thumb accuracy, notch/rotation and
controller behavior. GitHub push skipped as requested.

Upload succeeded September 19, 2026 at 17:12:49 Pacific. App Store Connect build
ID: `6f7a106e-6713-4b31-a43b-5252f7a83257`. External review submitted with
Public Playtest selected and automatic tester notifications enabled. App Store
Connect reports **Testing** for 0.1.0 (6).
Public link: https://testflight.apple.com/join/UeWBYA5n
