# Crit poses

The pictures behind the critical hits of classes and lords (`docs/specs/combat-poses.md`,
"Critical hits"). Each script writes sheets to `assets/sprites/crits/` and their colours to
`src/art/critMoves/casts.json`; commit the two together and run `npm run sync-assets`.

| | From | Script | Lists |
|---|---|---|---|
| Classes and bosses | twelve drawn poses a fighter, a GIF or one still sheet | `build.py` | `recipes.json` |
| Lords | frames cut from filmed clips | `lords.py` | `lords.json` |

The raw material is in `References/crit-poses/`, which is not in git. Both scripts need Python
with numpy, scipy and Pillow.

## Another fighter

1. Ask an image tool for one picture of twelve poses, four across and three down, with one map
   sprite as the reference, on flat magenta (green for a fighter in red or purple). The prompt
   names each of the twelve poses: `example-prompts.json` holds eight that worked, and
   `example-lineup.png` the reference picture they share. `job` in `recipes.json` is the picture's
   number at Higgsfield, where it can be fetched again. A GIF of 800 x 640 and 12 frames works too.
   Only our own sprites go in as references. Pose 12 must be the unit standing as its sprite does.
2. Save it as `References/crit-poses/<body>.png` (or `.gif`), add `<body>` to `recipes.json` (the
   sprite it was drawn from, the backdrop, `leave` for looks that are another body's, and `move`
   when it does not have one of its own name) and run
   `python3 tools/art/crit-poses/build.py --only <body> --sheet review.png`. The tool draws the
   sprite's own pixels, only larger; the script measures how large and cuts one picture pixel for
   each. Every sprite with the same outline is recoloured with it. Look at `review.png`.
   In a still every pose is set down on the ground; `air` lists those with nobody on it (0 is the
   first). `swap` takes a pose from a second picture: `{"3": "<body>-2.png"}`.
   `shade` darkens what is too pale in a part of a pose (left, top, right and bottom, from the feet).
   `rub` takes a part out that the fighter does not have, `shaft` gives a dark level shaft its
   second row (a pale blade gets one by itself), and `behind` draws a part once more, moved by so
   much, behind the rest: the Emperor's levelled lance came without its back end.
   `wide` is for a pose drawn past the edge of its cell, and for the neighbour it reaches into: how
   many more picture pixels to read to the left and to the right of it (`{"6": [20, 90], "7": [0, 0]}`).
   `grid` is for a picture with other than four by three poses, `home` then names the two it ends in
   (on its way back, and at rest), and `nudge` moves a pose by so many pixels (right, down). A sprite
   of 192 px (a 2x2 body) gets a larger cell by itself: the Iron Guardian is six poses, `[3, 2]`.
   `also` names looks with a slightly different outline, such as a corrupted one with its glow.
3. Give the body a move in `src/art/critMoves/`, unless it shares one, and a line in `src/utils/devCritShow.js`.
   `tests/CritMoves.test.js` checks the rest, such as that it ends where the unit stands.

## The weapons anyone can take up

`node tools/art/crit-poses/arms.mjs` cuts a sword, an axe, a lance and a bow from four map sprites
into `src/art/spriteRig/arms.json`, for the shared critical hits. Run it again only when one of
those four sprites is traced anew.
