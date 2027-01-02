# Pages with blanks in the Compendium

Some bosses have a story. Theirs is a page in the Compendium's Foes list with blanks that fill as
the player goes about the world. When all but one are filled, a lord can talk to the boss, once a
save. That fills the last blank, his name, and he goes by it from then on.

The Iron Wall has one. Two more are finished and **held back** (`held: true` in the data) until the
last battle they wait for is in the game: the Lieutenant's, and Sera's under her entry in Lords. To
add another, add an entry to `data/profiles.json`: nothing lists them by name.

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

## The Lieutenant's page and Sera's

They work as above, but for these:

- **Nothing on the Lieutenant's fills by itself.** Three blanks are questions: one is answered with
  a book or a scroll the save has found, two with a place it has walked. Some have two right
  answers; the page quotes the one the player gave. His last blank is his name, and it comes from
  the story (a milestone), whatever else is still blank. He has no Talk, and no boss battle seats
  him sooner. In battle he keeps the name he had: only the page uses his own.
- **Sera's is open from the start**, under what the Lords list already says of her. Three blanks fill
  when she has said something at a place (`PlaceRecord.js`, the third number), so she has to be in
  the army when it is won, and at one place only the second visit counts. One is a question. Her
  last comes from the story as well.
- The three wrong answers are counted for each page, over all its questions. A place that is wrong
  for one blank can be right for another.

**While a page is held** `Profiles.profileOf` answers null for it, so no list, card, map or battle
knows of it. `showHeldProfiles()` turns both on for the review links and the tests. To put them in
the game, delete the two `held` lines: the last blanks read the milestones `lastThread:named` and
`lastThread:done`, and nothing has to be called.

On the title screen the page shows what the slot that knows the most knows, and can't be answered.

## Helping the player get there

- **Missing places turn up more.** Once a page is open, each place a blank still waits for takes half
  the stops it fits (`PlaceNames.stampPlaces`, `wanted`) until it is on the map. A place where a lord has yet to speak
  is still missing, and so are the right places of a question while none of them has been walked. The roll has its
  own stream, so a save that wants nothing keeps the names its seed always had.
- **He comes next.** While he would talk, his act's boss battle seats him (`battleParams.storyBoss`,
  read by `SeatedBoss.js`; the draw is still spent, and a route's own `bossName` wins).

`Profiles.leanRunToProfiles` hands both to the run as `runManager.profileWants`, beside each run
save. It is not saved: it is worked out again from the meta save.

## Rules (`engine/Profiles.js`, pure)

`meta.profiles`: `{ <profile id>: { met, answered, misses, named } }`. It holds only what nothing
else remembers; the rest is read from `placesWalked`, `storyFlags` and `milestones`. `answered`
lists the answered blanks by id, as `<id>:<answer>` where more than one is right. Two copies of a save keep
everything either one knows, and the larger number of wrong answers.

- The page is opened by `BossTalkController.greetBoss` when the battle has its units.
- `named` is written in `PostCombatController.recordBossFall`, after the win is on disk. Leaving
  the game during the talk, or a save that fails, leaves the battle as it stood before Talk.
- The boss unit's `name` never changes (rewards, kills, trophies and dialogue find him by it). What
  is drawn goes through `DeedTitles.unitDisplayName`, which reads `unit.knownAs`.
- `tests/Profiles.test.js` holds the data to what the game has: places, bosses, skills, and lines
  of at most 90 characters.

## Data (`data/profiles.json`, by the boss's or lord's catalog name)

`id` (also the portrait's), `act`, `name`, `unmet` (the "???" row's line), `ready` (the last
blank's line once all the others are filled), `blanks` and `talk`. A lord has `lord: true` and none
of `act`, `name` and `unmet`.

A blank has `id`, `label`, `hint`, and one way to fill it:

- `from`: a list of `{ place }` (quotes that place's first line), `{ place, talk, line }` (that talk
  there has been heard; quotes that line of it), `{ boss, text }` or `{ milestone, name, text }`. A `letter`
  (`button`, `title`, `lines`) and `found` (the line before it) go with something a boss carried.
- `answer`: `{ skill }`, `{ place: [ids] }` (with `line` when it quotes another than the first) or
  `{ item: [catalog names] }`. An item's or a skill's own lore is what the page quotes.
- `talk: true`, with `text`.

Exactly one blank comes last: the one with `talk`, or with `last: true` beside its `from`.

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
  filled, the question open. Answer it in the Compendium, then enter the battle. The held pages are
  on, with the Lieutenant's questions to answer and two of Sera's blanks filled; winning the battle
  with her alive fills a third.
- `?devScene=battle&preset=profile&story=ready&seed=7&devNode=boss`: his battle with Talk ready.
- The same with `story=named`: a run after the talk.
- `?devScene=nodemap&preset=profile&story=named&seed=7`: every page full (`ready`: all but the last
  blank).

Tests: `tests/Profiles.test.js`, `tests/BossTalk.test.js`, `tests/ProfilePage.test.js`,
`tests/e2e/boss-profile.spec.js`.
