# Named places

Every battle, elite, boss, recruit battle, shop and church of Acts I to IV stands on a named
place: a wood on a wooded map, a ford on a river map, a market for a shop. A run meets some of
them, the next run some of the same ones and some new ones, so the country becomes familiar.

A place changes nothing about the fight. It is a name, sometimes a line, and for a few places a
word from the army.

## What the player sees

- **What the stop is comes first.** The route card leads with the medal and the kind (BATTLE,
  ELITE, BOSS, SHOP, CHURCH), then the name, then a small line with the goal and the map
  ("Rout · Forest Ambush"). Names never appear on the map itself, only on the card.
- **An elite's medal is a red diamond** in every state, so it cannot be taken for a battle when it
  is dim. A shop is called a Shop everywhere; "village" means a village tile in a battle.
- **Act II goes by the empire's records.** A stop reads "Ninth Province, Marsh 19" until the save
  has won there; from then on it goes by its old name, with the number in the small line. The
  battle itself opens on the old name.
- **The dark takes letters.** A fallen stop keeps its name with some letters gone
  (`fadedLetters`: never a word's first letter, the same ones each time; a screen reader still
  hears the whole name).
- **Every place has a line of its own**: who lived there, how it came by its name, what is left.
  It is what the card says on the first visit. A place with one line takes turns with the road's
  lines after that; the few with two turn through their own. A stop the dark took says only what
  happened to it.
- **After a win the army may say a few words** at a place one of its lords knows, once a save.

## Data (`data/places.json`)

- `acts.<act>`: the places, `{ id, name, ground, lines }`. `lines` are the place's own, in visit
  order: at least one, and no two places say the same. A few also carry `after` (what the army
  says: `needs` the lords who must be alive in the army, `visit` the visit it waits for, `say` the
  lines; `@friend` is whoever leads, or another lord if the leader is speaking). Act II's also
  carry `province` and `number`.
- `templates`: each battle map's kinds of ground, best first. Every map in `mapTemplates.json` is
  listed; an empty list is a map that is a place already (the Emperor's Bastion).
- `records`, `provinces`: the words of an Act II record.

Names are at most 24 characters and unlike every other name in the game (`tests/NameClashes.test.js`);
lines are at most 90. A battle's name never sounds like a shop or a church.
`npm run validate:data` runs `engine/PlaceValidation.js`.

Write a line for its place alone: something a traveller could see, hear or be told there, plainly
said (`docs/lore-style-guide.md`). It must suit every map of its ground, so no gate at a crossing
and no bridge at a ford.

To add a place, add its entry: nothing else lists them. Never reuse or rename an id: saves count
visits by it.

## Names on a map (`engine/PlaceNames.js`)

`RunManager.ensurePlaces()` names every stop that has none and is called wherever the map changes:
the start, each act, a load, a redrawn road, a route edit, an extra shop, a fall. It draws on its own
keyed stream per node (`place:<act>:<redraws>:<node>`), so no map, battle or loot moves. A name is
used once on a map. `node.place` holds the id (`inert` in the run format: an older build ignores
it, and a save from before it is named on load).

- **A recruit stop has no name until its battle opens**, because its map is drawn only then
  (`lockBattleConfig`); its card leads with the person.
- **Events, the Ruins, the Colosseum and authored stops** (the prologue, the Descent, a set piece)
  keep the names they have.
- About one stop in six hundred finds no free name for its ground. It goes by its map's name.

A save with a boss's page open in the Compendium leans towards the places it still misses
(`wanted`, `docs/specs/profiles.md`), on a stream of its own (`place:<act>:<redraws>:<node>:wanted`).

## Visits (`engine/PlaceRecord.js`)

`meta.placesWalked`: `{ <id>: [visits, last run's key, talks heard] }`, counted beside each run
save, once a run. A stop the dark took is no visit. Two copies of a save keep the fuller count of
each place and every talk either has heard (`MetaSaveFields`).

The Compendium's Places list shows the places walked, with the lines seen so far
(`ui/placeReference.js`).

## Road lines (`engine/RoadLines.js`)

A line in `nodeFlavor`, `shopFlavor`, `churchFlavor` or `eliteVictory` is a string, which must make
sense at any stop of its kind, or `{ line, at: [...] }` / `{ line, not: [...] }` for one that names
something only some stops have (a gate, reeds, a cart). `at` and `not` list kinds of ground and
place ids. At least five lines must be left for every ground of an act (validated). Read a pool
through `linesFor` or `nextLineFor`, never directly.

Review: `?devScene=nodemap&preset=fresh` for the cards. Tests: `tests/PlaceNames.test.js`,
`tests/PlaceRecord.test.js`, the card in `tests/LoomModel.test.js`.
