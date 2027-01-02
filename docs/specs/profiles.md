# A boss's page in the Compendium

Some bosses have a story. Theirs is a page in the Compendium's Foes list with blanks that fill as
the player goes about the world. When all but one are filled, a lord can talk to the boss, once a
save. That fills the last blank, his name, and he goes by it from then on.

So far the Iron Wall has one. To add another, add an entry to `data/profiles.json`: nothing lists
them by name.

## What the player sees

- **Not met**: the boss is a "???" row in Foes, like a weapon not found yet.
- **Met** (the army has stood in a battle with him): a small card says a page has opened. The page
  has a hint for each blank, and a count ("2 of 5"). A save that had already beaten him, or fallen
  to him, starts with it open, and with every blank it has earned.
- **Most blanks fill by themselves** from places walked and bosses beaten, with the small card
  each time. A blank can have more than one way in; the first that holds is the one quoted.
- **One blank is a question.** The player picks from the skills this save has found. Three wrong
  answers, then none until any battle is won, which gives all three back. A wrong skill stays grey
  until the Compendium is closed.
- **A letter** found on another boss is read where it was found (after that boss's first fall) and
  again from the page.
- **Talk**: with every other blank filled, any lord right beside him has Talk, above Attack. It
  ends the battle as a win: the same gold, EXP and payout as killing him, one of his trophy weapon
  in the convoy, the word RELIEVED on the victory band, and no defeat lines.
- **Later runs**: he is fought as before. His name card, health bar, forecast, speech and the
  run's end use his own name, and he has lines of his own (`when: { bossNamed: true }`).
  He can't be talked to again.

On the title screen the page shows what the slot that knows the most knows, and can't be answered.

## Helping the player get there

- **Missing places turn up more.** Once he is met, each place a blank still waits for takes half
  the stops it fits (`PlaceNames.stampPlaces`, `wanted`) until it is on the map. The roll has its
  own stream, so a save that wants nothing keeps the names its seed always had.
- **He comes next.** While he would talk, his act's boss battle seats him (`battleParams.storyBoss`,
  read by `SeatedBoss.js`; the draw is still spent, and a route's own `bossName` wins).

`Profiles.leanRunToProfiles` hands both to the run as `runManager.profileWants`, beside each run
save. It is not saved: it is worked out again from the meta save.

## Rules (`engine/Profiles.js`, pure)

`meta.profiles`: `{ <profile id>: { met, answered, misses, named } }`. It holds only what nothing
else remembers; the rest is read from `placesWalked` and `storyFlags`. Two copies of a save keep
everything either one knows, and the larger number of wrong answers.

- The page is opened by `BossTalkController.greetBoss` when the battle has its units.
- `named` is written in `PostCombatController.recordBossFall`, after the win is on disk. Leaving
  the game during the talk, or a save that fails, leaves the battle as it stood before Talk.
- The boss unit's `name` never changes (rewards, kills, trophies and dialogue find him by it). What
  is drawn goes through `DeedTitles.unitDisplayName`, which reads `unit.knownAs`.
- `tests/Profiles.test.js` holds the data to what the game has: places, bosses, skills, and lines
  of at most 90 characters.

## Data (`data/profiles.json`, by the boss's catalog name)

`id` (also his portrait's), `act`, `name`, `unmet` (the "???" row's line), `ready` (the last
blank's line once he would talk), `blanks` and `talk`.

A blank has `id`, `label`, `hint`, and one way to fill it:

- `from`: a list of `{ place }` (quotes that place's first line) or `{ boss, text }`. A `letter`
  (`button`, `title`, `lines`) and `found` (the line before it) go with something a boss carried.
- `answer`: `{ skill }`.
- `talk: true`, with `text`. Exactly one blank has it.

`talk.lines` are `{ who: 'lord' | 'boss', line }`; `as: { <Lord>: line }` is what one lord says
instead. `talk.left` is the closing line.

Hints are written as `docs/lore-style-guide.md` says: plain, and true without giving the answer.

## Places

The Compendium's Places list (`ui/placeReference.js`) has every named place the player has walked,
with the lines seen so far and what the army has said there, and counts the rest
(`docs/specs/named-places.md`).

## Review

Dev server and deploy previews only (`utils/devProfileReview.js`):

- `?devScene=nodemap&preset=profile&seed=7`: the route map one step before him, three of five
  filled, the question open. Answer it in the Compendium, then enter the battle.
- `?devScene=battle&preset=profile&story=ready&seed=7&devNode=boss`: his battle with Talk ready.
- The same with `story=named`: a run after the talk.

Tests: `tests/Profiles.test.js`, `tests/BossTalk.test.js`, `tests/ProfilePage.test.js`,
`tests/e2e/boss-profile.spec.js`.
