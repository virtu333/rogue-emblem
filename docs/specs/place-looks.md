# Place looks

Two places from the opening film are places in the game: the Lieutenant's mirror lake and the
red forest. A **place look** dresses one named map. It is paint and words only: the battle's
layout, terrain rules, `biome`, enemies, music and saves are what they were, and nothing in
`src/engine` reads it (`tests/PlaceLooks.test.js`).

| Look | Where | What it is |
|---|---|---|
| `mirror` | The Glass (`the_glass`), wherever it is fought | The hall's floor is still black water holding a sunrise that is not in the sky. Mirrors stay in the wall arches. Every unit has a reflection, a moment late |
| `autumn` | Forest Ambush and Hunter's Woods, Act III | Crimson and violet woods under violet light, with falling leaves |

`src/art/placeLooks.js` holds both looks and the rules for where each belongs
(`PLACE_LOOK_RULES`). A look is worked out from the battle's map id and act when it is drawn, so
it is never saved and a run in progress gets it too. Scenes ask `placeLookForScene(scene)`.

## What a look can set

- `terrain`: a painter biome of its own (`BIOMES.autumn`, `BIOMES.mirror`; `PLACE_BIOME_NAMES`
  keeps them out of the list of biomes a map can have).
- `grade`, `weather`: its mood and its weather (`atmosphereConfig.js`, `weatherConfig.js`). A
  place has no night, dusk or torchlight of its own; the Eclipse still darkens it.
- `dangerFill`: Danger darkens the tiles instead of reddening them. Red on red trees, or over
  the sunrise, hid the zone. Edges and hatching are unchanged.
- `reflections`: units are mirrored in the floor (`ui/UnitReflections.js`) in place of their
  ground shadows, and steps land in a splash.
- `terrainWords`: what a tile's name and note read as (`terrainAsSeen(scene, terrain)`). The
  lake's Floor reads "Still water. Shallow enough to walk on."

## Decisions

- **The wood's light is in its paint** (`art/terrain/tone.js`). A `tone` mixes a lit corner and
  a shaded one into the palette as the picture is written, dithered on the art's pixels. The
  first version used the sky wash and light layers of a dusk map, which a phone pays for on
  every frame. On a software renderer at phone size (relative numbers, not a phone's):

  | | before | with its look |
  |---|---|---|
  | Forest Ambush by day | 36 ms | 30 ms |
  | The Glass | 40 ms | 31 ms |

- **Crowns are a step darker than the film's**, so red foes stand out from red trees.
- **A reflection follows 130 ms late**, as the hall's mirrors do, and not at all late under
  Reduce motion. It is one small texture a sprite frame, the same cost as a shadow, and it is
  drawn only for a unit the player can see.
- **Act III**, because that is where the Lieutenant is first seen. About one route in four
  through that act meets one of the two woods.

## Review

`?devScene=battle&preset=battle_smoke&setPiece=the_glass&act=5&difficulty=dusk`,
`?devScene=battle&preset=battle_smoke&template=forest_ambush&act=3` (or `hunters_woods`).
`&place=off` shows a map without its look, `&place=autumn|mirror` puts a look on any map.

Tests: `tests/PlaceLooks.test.js`, `tests/UnitReflections.test.js`,
`tests/e2e/place-looks.spec.js` (the `art` lane).
