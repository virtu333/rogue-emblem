# Crit poses

The pictures behind the critical hits of classes and lords (`docs/specs/combat-poses.md`,
"Critical hits"). Each script writes sheets to `assets/sprites/crits/` and their colours to
`src/art/critMoves/casts.json`; commit the two together and run `npm run sync-assets`.

| | From | Script | Lists |
|---|---|---|---|
| Classes and bosses | a drawn GIF of twelve poses a fighter | `build.py` | `recipes.json` |
| Lords | frames cut from filmed clips | `lords.py` | `lords.json` |

The raw material is in `References/crit-poses/`, which is not in git. Both scripts need Python
with numpy, scipy and Pillow.

## Another fighter

1. Ask an image tool for a GIF of 800 x 640 and 12 frames with one map sprite as the reference, on
   flat magenta (green for a fighter in red or purple). The prompt names each of the twelve
   poses: `requests/` holds those used and those still to draw, `lineups/` the reference pictures.
   Only our own sprites go in as references. Pose 12 must be the unit standing as its sprite does.
2. Save it as `References/crit-poses/<body>.gif`, add `<body>` to `recipes.json` (the sprite it
   was drawn from, the backdrop, looks to leave out) and run
   `python3 tools/art/crit-poses/build.py --only <body> --sheet review.png`. The tool draws the
   sprite's own pixels, only larger; the script measures how large and cuts one picture pixel for
   each. Every sprite with the same outline is recoloured with it. Look at `review.png`.
3. Give the body a move in `src/art/critMoves/` and a line in `src/utils/devCritShow.js`.
   `tests/CritMoves.test.js` checks the rest, such as that it ends where the unit stands.
