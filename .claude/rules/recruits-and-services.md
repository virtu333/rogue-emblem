---
paths:
  - 'data/recruits.json'
  - 'data/colosseum.json'
  - 'src/engine/Recruit*.js'
  - 'src/engine/CalledRecruits.js'
  - 'src/engine/RememberedNames.js'
  - 'src/ui/rememberedModel.js'
  - 'src/ui/NamesPanel.js'
  - 'src/ui/RememberMenu.js'
  - 'src/ui/runRememberView.js'
  - 'src/engine/RevivePricing.js'
  - 'src/engine/Colosseum*.js'
  - 'src/engine/Arena*.js'
  - 'src/ui/ArenaMenu.js'
---

# Recruits, revival and the Colosseum

- **recruits.json** holds: Recruit pools by act (act1-act4) + namePool
- **colosseum.json** holds: Arena tiers and caps, mercenary prices and rules, overrides per rung, node spawning (mercenary classes come from recruits.json `classPool`)
- **recruits.json** — `levelRange` overridden at spawn. Recruit scaling is anchored on the commander (`RecruitScaling.js`; Edric by name only when no unit is flagged), not simple lord-level mirroring.
- About half the recruit stops are a **Rescue** (`engine/BattleGoalMix.js`, `engine/RescueObjective.js`; `docs/specs/map-variety.md`, "Goals"): the recruit is a prisoner beside the Captor, foes leave them alone, and the battle is won when the Captor is down and a lord has Talked, in either order. `MapGenerator.seatRecruitNpc` stands any recruit on the field for the scene and the harness; a Rescue has no recruit guardian.
- **Remembered names** (`docs/specs/remembered-names.md`) — the book, the calls and the unmade choice are one meta key, changed only through `MetaProgressionManager` (`rememberName`, `setNameCall`, and `recordRememberedRunEnd` inside the payout's write); the rules are `engine/RememberedNames.js`. A run carries `run.calledNames`, fixed at its start (`engine/CalledRecruits.js`), or null, and with null every seed rolls as it always did.
  - A record holds who someone is (name, class line, traits, face, title) and nothing a run gave them. Whether a called name has been met is read off the run (`waitingCalled`), never stored.
  - A stop's recruit is swapped through `swapCalledAt` (`node.recruitAside` keeps the other one); the boss draft takes them in `prepareBossRecruit`. Anything new that names a recruit must go through `getPromisedRecruitNames`, which holds every name in the book.
  - Their class can be one the act's pool never lists: `calledClassFor` finds the class, and a line with no promotion (the Dancer) stays as it is.
  - Screens: the Home Base Names tab (`NamesPanel.js`), `RememberMenu.js` from the run-end screen (`runRememberView.js`), the swap on the route card (`LoomPanels.calledRecruitBlock`) and "Remembered" in the boss draft. Review `?devScene=homebase|victory|nodemap&preset=names`. Tests: `RememberedNames`, `CalledRecruits`, `RememberedModel`, `e2e/remembered-names`.
- **colosseum.json** — `crossActPoolAccess: true` pulls next-act recruit classes into merc generation. This means act2 can draw promoted act3 classes and must use promote-path handling. Arena bouts are fought to the finish, round by round (`engine/ArenaBout.js`, cap `arena.maxRounds`); the fee is paid at the start, the foe waiting in a tier is fixed per bout (`challengerForBout`, a stream keyed by run, node, tier and bout), a game closed between rounds opens on the same bout (`colosseumState.openBout`), and the forecast's odds come from a seeded simulation that never touches the run's `Math.random`, and are never shown as a percentage: the fighter says how it feels with a wide range of wins in ten (`ArenaMenu.arenaOddsText`).
  - Two bout caps, both read by rung (`ColosseumEngine.getMaxFights` / `getMaxFightsPerVisit`, `difficulty.<id>` over `arena`): `maxFightsPerUnit` (3; Black Sun 2) per fighter and `maxFightsPerVisit` (First Light 5, Dusk 4, Nightfall 4, Black Sun 3) for the whole node. Every rung needs a `maxFightsPerVisit`.
  - The visit count is never stored on its own: it is the sum of the node's saved `colosseumState.fightsPerUnit` (`arenaVisitBouts`), written when the fee is paid, so leave/re-enter/reload cannot reset it and a new act's nodes start at 0; `arenaEntryBlock` puts the visit's reason ("The crowd goes home: no more bouts here.") ahead of the unit's own, and the arena closes while the mercenary board stays open. A colosseum node spawns with `nodeGeneration.spawnChance` 0.70 (Act 1) / `spawnChanceByAct` 0.85 (Acts 2–4), set with the 10-row acts (`docs/specs/event-nodes.md` §1).
- **Revival price** (`engine/RevivePricing.js`, the one reader: church, Ruins, route card, sims) — full price 500 + 300 × effective level (+ 12 once promoted) + 15 × (E − 12)² past 12, to 50, so promoting never makes a unit cheaper to bring back below level 12; the first revival in each act that a hire would undercut costs the top of the act's mercenary price band at the rung's rate (× 1.5 promoted; a class multiplier such as the Dancer's is not counted; the final act prices as Act IV) and spends `run.reviveDiscountAct` (saved, `inert`; a save without it has none spent). The church's two and the Ruins' one (with its injury) are unchanged.
