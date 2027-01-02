# Combat poses, tome tiers and weapon arts

The map sprites' atlas holds four idle frames a sprite. A battle adds the attack at runtime,
cut from the rest pose's own pixels, so 359 sprites gain 15 to 27 poses each for one table
and no new pictures. Edric's strike to the side is drawn instead (below).

## Poses

- **Bodies are shared.** The 359 sprites come from 151 drawings (a class in blue and in red, a
  recolour, a corrupted copy). `src/art/spriteRig/rigs.json` has one record a body: which
  pixels are weapon, where the hand holds it, its kind. `node tools/art/sprite-trace/cli.mjs
  rigs` writes it (`--check` only compares); run it after a sprite is re-traced.
  `tools/art/sprite-trace/weapon-marks.mjs` marks the weapon by hand where the tracer
  misses part of it (Cael's axe, Edric's blade).
- **The engine** (`src/art/spriteRig/`, pure, a lazy chunk) turns pixels and a record into a
  pose, or into the streak a blade leaves. Sets: `side`, `up`, `down` (the strike is aimed at
  the foe), each `cock`, `swing`, `hit`, `follow` (a sword's second blow comes back the other
  way: `cock2` ...), and `body`: `hurt`, `duck`, `guard`.
- **Poses drawn for one sprite** take the place of a set cut from its rest pose. Edric's `side`
  set, in his first class and both its outfits, is six drawings from a filmed slash:
  `src/art/spriteRig/drawnPoses.json`, written by `tools/art/video-poses/build.mjs` (its README
  says how to film another) and read by `drawnPoses.js`. It has two steps no cut set has, which
  `CombatStances.between` shows when they exist: `coil` on the way in, `recover` on the way home.
  Its second blow is drawn as the first. Strikes up and down, blows taken and the promoted
  Edric are still cut.
- **`src/ui/unitPoses.js`** adds the poses to the sprite's texture as frames on small canvases of
  their own (about 340 KB of memory for a sprite with a side set and a body set), 3 ms at a
  time while the player thinks, or at once if a strike needs them. The scene's stop frees them.
- **The weapon is the one in use.** A sprite is drawn with one weapon; when its fighter strikes
  with another (a Hunter's bow, a General's axe, a Dark Knight's tome), the drawn one is taken
  out of the hand and the real one put in: `spriteRig/arms.js` has one each of sword, axe, lance
  and bow, and `armFor` says what a body takes up. Those poses are sets of their own
  (`pose-bow.side-hit`), built for the weapon a unit holds and for all an ally carries, because
  the player picks one just before the blow. A lance or an axe that is thrown has left the hand
  from the blow on (`open-lance.side`). A few bodies are drawn with nothing in the hand
  (`EMPTY_HANDS` there says where the hand is), and a few with a weapon that cannot be told from
  the body, which fight with nothing else. At rest every sprite stands as drawn.
- **`src/ui/CombatStances.js`** (owned by `CombatFxController`) chooses the pose and turns the two
  units to face each other; every sprite is drawn facing right. They turn back 450 ms after
  the last blow.
- Without a rig, a canvas or the chunk, a unit lunges in its idle frame.

| Setting | What plays |
|---|---|
| Normal, Fast | everything |
| Low effects | poses, no streaks and no circles |
| Instant | poses already built (none are built for it), units still turn |
| Reduce motion | the blow as one still pose |

An opening blow is 36 ms longer than before (25 ms at range).

## Tome tiers

`fxFamilyForWeapon(weapon, ctx)` is a weapon's effect family as its tier has it. `tiers` in
`FX_FAMILIES` replaces parts of the family for Steel (2) and Silver, Epic and Legend (3):

| | Iron | Steel | Silver and better |
|---|---|---|---|
| Fire | a fireball | a serpent that coils round the target and bursts | a pillar out of cracked ground |
| Light | a star | three shafts | a crown that falls with a column of light |

Every spell opens a circle at the caster's feet (`cast`), and tier 3 one round its target
(`mark`); neither is drawn for a unit the fog hides. The effects are in
`tools/art/combat-fx/lib/families/tomes.mjs`.

Kira's Endgame is ice (`ice`, `families/ice.mjs`), after her magic in the opening video: a spear
of ice, crystals left standing on the ground under its path (a projectile's `wake`), and a stand
of them that closes over the target, cracks and shatters. It is the only ice in the game and
only a look: the tome's numbers are untouched. Firstwind stays wind. An impact's frames after the first stay within
340 ms (`tests/CombatFxPlan.test.js`).

## Weapon arts

Every weapon art is performed in one of eight shared ways. `src/art/combatFx/artMoves.js` (pure)
holds them as keys (how far along, how high, which pose) and lists the family of each art in
`data/weaponArts.json`; `src/ui/ArtMoves.js` plays them on the poses above. A new art needs one
line in `ART_FAMILY` (`tests/ArtMoves.test.js` fails without it).

| Family | What the user does | Longer than a plain opening blow |
|---|---|---|
| `leap` | goes up, comes down on the foe | 170 ms |
| `flurry` | light cuts from both sides, then the blow | 110 ms |
| `spin` | once right round, weapon at arm's length | 100 ms |
| `focus` | holds the blow until the weapon catches the light | 90 ms |
| `dash` | crosses in one burst and carries on through | 50 ms |
| `aim`, `eruption` | the same light on a bow or a spell; an eruption opens the ground | 80 ms |
| `volley` | shoots at the sky and the arrows come down | 190 ms |

- Only the first strike of an exchange is performed. Fast halves it; Instant and Reduce motion
  add nothing and stand still; low effects keep the movement and drop what is drawn round it.
- **The scene names the art.** Combat events never say which art was used, so
  `_runCombatResolution` passes it to `animateStrike` with the user's first strike and
  `ProcVisualTheme.withArtActivation` puts it in front of the strike's procs. The name chip, the
  rune ring, a Legendary art's portrait and its own effect all hang on that entry. A portrait
  names the art, so the chip is left out beside it.
- **Area arts** (`src/ui/areaArtCast.js`): each foe caught shows a damage number, a flash and
  the `hurt` pose, and never moves. An art aimed at the ground is named and cast before its
  blows, after the strike is committed and paid for.
- A body drawn above its place says how high in `graphic._fxLift`, so its ground shadow
  (`ui/UnitShadows.js`) stays below it.
- The effects are in `tools/art/combat-fx/lib/families/arts.mjs`. The atlas is nearly full
  (1024 x 1008 of 1024 x 1024, packed tight by `lib/pack.mjs`), so a new effect needs room made
  first; the build stops if it no longer fits.

## Critical hits

The lords, every class a recruit can have (but the Cleric, who never attacks, and the Bow Knight)
every act's bosses and the Iron Guardian have a critical hit of their own, played on the map in place of the
ordinary blow.
Most classes come in two or more bodies that share one move; a promoted class has a move that
adds to that of the class it came from. `src/art/critMoves/` is pure: `casts.json` says which
sprite has which body and its colours (`move` when that has another name), a move (`lords.js`,
`onFoot.js`, `mounted.js`, `ranged.js`, `promoted.js`, `bosses.js`, `commanders.js`, `guardian.js`; the fields are listed in
`index.js`) says what the body does when, and `stage.js` paints any moment of it in sprite pixels. `src/ui/CritMoves.js` plays it: the unit's sprite shows
the empty frame `pose-none` while the move is drawn on two canvases, behind the units and before
them. `CombatChoreography` gives it two steps, `critMove` (to the blow) and `critEnd` (home);
number, HP bar and flash come at the blow as in any strike.

- **Who and when.** The sprite must be one of `casts.json`'s looks, hold the weapon the move is
  made for, and crit with an opening blow that is no weapon art. Normal speed, full motion and
  effects above low only. Anything else gets the shared one below; a second blow and what has no
  shared one (claws, breath) is the ordinary crit.
- **The Entity** has no poses (`entity.js`, `STILL`): its sprite stays as it is, and with any
  weapon an eye opens in the ground under its foe and shuts on it. A crit against the Entity is
  the ordinary one.
- **The Iron Guardian** fills 2x2 tiles and stays on them: its maul comes down in front of it, and a
  crack runs through the ground to its foe on whichever side. Its sheet is cut larger (`LARGE` in
  `build.py`) and its feet lie lower under its sprite's middle (`foot` in the move). How far apart
  two units are is measured from the nearest tile of a large body (`combatDistance`), for ordinary
  blows too.
- **With any weapon.** `shared.js` has a move for each: a sword, an axe and a lance at hand, one
  charge for everyone in the saddle, a bow, a spell, and for weapons that also reach two tiles a
  thrown lance, an axe that comes back and a sword whose cuts fly (in its spell family's colours).
  So a class's second weapon, a Javelin, an enemy, a boss's second weapon and a promoted lord all
  have one. The poses are the sprite's own runtime poses with the weapon it really uses in its
  hand, as in an ordinary blow. `critSheets.js` cuts these sheets while the battle idles.
- **Ready in time.** The sheets are made on the idle ticker, first for the weapon every unit
  holds, then for what an ally carries, until they take 12 MB. A crit whose sheet is not there has
  it made while its cut-in shows (`CombatChoreography.prepare`), or at once when no cut-in does;
  the sheets used longest ago make room. Only a picture still loading leaves the ordinary crit.
- **When drawing fails.** An error in a move or a sheet (a phone out of canvas memory) ends the
  move and never the strike: the blow lands, the unit is its own sprite again, and the rest of the
  battle has ordinary crits. The frame callback must catch its own errors: one that escapes it
  stops Phaser's loop for good, and no strike's error handling sees it.
- **Where.** Every move goes to the side. At a foe above or below (on an upright phone, one to
  the left or right), a fighter comes at it from a tile beside it that is seen, empty and one that
  fighter could stand on. A large unit counts for every tile it fills; a unit hidden by fog gives
  nothing away. With neither side free the crit is the ordinary one, and so is one by hand at a
  foe of several tiles. What is marked `anywhere` strikes from its own tile in any direction:
  spells, thrown weapons, the Emperor, who plants his lance for a foe above or below him, the
  Iron Captain, whose riders come for him, the Dark Rider, who rises under his foe, and the Iron
  Guardian. An
  archer is drawn shooting to one side; at a foe straight above or below every archer plays the
  shared shot up or down (`bowUp`, `bowDown`).
- **With someone past the foe.** A dash ends in the tile past its foe. With a unit, a wall or the
  edge of the map there (`shut.past`) it stops just through the foe and is home as the blow lands.
  Rowan backs up only as far as there is room (`shut.behind`), and the Knight Commander, who
  turns beyond his foe and comes back, makes both charges from his own side. The Dark Rider lands
  on the free side of a foe above or below (`lands`), or on its own tile with neither free
  (`shut.near`). What flies goes over anybody, and so do the Iron Captain's shades.
- **Time.** 0.9 to 1.9 s, against 1.1 for the ordinary crit. The weapon is heard as it lands.
- **Pictures.** `assets/sprites/crits/<body>.webp` (10 to 45 KB each) holds colour numbers, so the
  recolours of a body share one sheet. `src/ui/critSheets.js` colours the sheets of the units on
  the map while the battle idles. They are precached with the atlases, because sheet and
  `casts.json` must be of one deploy. Making more: `tools/art/crit-poses/README.md`.
- **Size.** A move is written in the pixels of the picture it was drawn with. Most fighters stand
  smaller on the map since (`docs/specs/traced-sprites.md`, "Sizes"), and their sheets are resized
  with them; `by` in `casts.json` says how much, and the stage paints a move's glints, streaks and
  sparks through it (`src/art/critMoves/scaled.js`), where the foe stands included.
- **Looking at them.** `?devScene=battle&preset=crits&seed=8` (also on a deploy preview) has a bar
  that plays any of them at a foe on any side.

## Rules

Presentation only: nothing here draws `Math.random`, and no battle state waits on a pose.

Tests: `WeaponCoverage` (every sprite with every weapon, range and direction, ordinary and
critical: a new sprite, class or weapon is checked without being named), `SpriteRig` (the table
against the shipped atlas, every body's poses), `UnitPoses`,
`DrawnPoses`, `CritMoves`, `CombatStances`, `CombatFxFamilies`, `ArtMoves`, `ProcChips`; in the browser `combat-fx.spec.js`.
