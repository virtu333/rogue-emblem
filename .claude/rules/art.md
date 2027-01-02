---
paths:
  - 'tools/art/**'
  - 'tools/imagen-pipeline/**'
  - 'assets/sprites/**'
  - 'assets/portraits/**'
  - 'src/art/keyart/**'
  - 'src/ui/LivingPicture.js'
  - 'src/ui/BossPictures.js'
  - 'src/ui/CampCourt.js'
  - 'src/ui/CampPlateHost.js'
  - 'src/ui/openPicture.js'
  - 'tests/ActVista.test.js'
  - 'tests/BossPicturePainters.test.js'
  - 'tests/BossPictures.test.js'
  - 'tests/CampScene.test.js'
  - 'tests/e2e/boss-pictures.spec.js'
  - 'tools/imagen-generate.js'
  - 'tools/imagen-process.js'
---

# Making art

- **Look:** SNES-era pixel art. `assets/sprites/traced/` holds the unit sprites drawn on the map (one atlas, 128 px frames, `docs/specs/traced-sprites.md`) and `assets/portraits/pc98/` the portraits; the classic 32x32 files beside them are fallbacks. Sides are told apart by palette: player blue, enemy red, NPC green.
- **Where art is made:** `tools/art/` has one folder per kind (sprite-trace, pc98, icons, lord-outfits, moments, caravan, combat-fx...). `tools/art/gen/geminiImage.mjs` is the one client for generated references (its README has the rules and quota). Past feedback on looks: `docs/taste-guide.md`.
- **How tall a unit stands on the map** is set by kind in `tools/art/sprite-trace/size-fits.mjs`, measured to the crown of the head (`heads.mjs`), and the critical hits are resized with it: steps in `docs/specs/traced-sprites.md`, "Sizes". Tests: `tests/TracedSpriteMass.test.js`, `tests/FigureSize.test.js`.
- **The older batch pipeline** (`tools/imagen-pipeline/`): `npm run imagen:generate` (`imagen:generate:dry` for a dry run) reads the prompts in its `manifest.json` and writes 4 samples an asset to `output/raw/` beside it; `npm run imagen:process` resizes, removes backgrounds and writes `output/processed/`. It needs `GEMINI_API_KEY` in the environment. `tools/imagen-generate.js` and `tools/imagen-process.js` are older copies that no npm script runs.
- **Living pictures** (`docs/specs/living-pictures.md`; `ui/LivingPicture.js`, beats `art/keyart/pictureBeats.js`): a painting that moves, over the whole screen and under the dialogue: the hollow sun (the prologue's ending), the Lieutenant's mirrors before his battle and as he falls, the eye before the last battle (`ui/BossPictures.js`). Presentation only, shown when the lines are first said in a run (short for a save that has met the boss), never waited on past 2.5 s, its code and first frame included (`ui/openPicture.js`): without one the card and lines play over the map as before. Paintings become plates in `tools/art/moments/`. Tests: `tests/BossPictures.test.js`, `BossPicturePainters.test.js`, `e2e/boss-pictures.spec.js`.
- **Act vistas are painted in code** (`art/keyart/actVista.js`, kit `plateKit.js`: the Ink & Ember ramps, Bayer dithering, a Uint32 raster): one per act (and `prologue`, the sun still whole) behind its act card (`CeremonyController.showActCard`, `.ce-vista`). Each is composed for its box (`mountKeyArtBackdrop` `fit: 'compose'`), deterministic for (size, seed), never Math.random; only a short list of rectangles moves per frame and reduced motion shows one frozen frame. Tests: `tests/ActVista.test.js`.
- **The Home Base camp is a painting** (`assets/ui/moments/camp`, built by `tools/art/camp/build.py`; the paintings are in the project's review folder, `reviews/home-base-camp`). `art/keyart/campScene.js` moves its fire, pennant, sparks, stars and sun; `ui/CampPlateHost.js` shows it; `ui/CampCourt.js` stands the lords in it at places given in percent of the painting (`homeBaseModel.js`). The painting is a 560 px square and a sprite's square is 128 of those pixels (`--fig` in `homeBase.css`), so people and ground share one pixel size: keep that ratio. Whatever else stands in the camp goes in `.mh-stage`. Tests: `tests/CampScene.test.js`.
