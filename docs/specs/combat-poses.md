# Combat poses and tome tiers

The map sprites' atlas holds six frames a sprite: four idle, `windup`, `strike`. A battle
adds the rest of the attack at runtime, cut from the rest pose's own pixels, so 359 sprites
gain 15 to 27 poses each for one 49 KB table and no new pictures.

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
- **`src/ui/unitPoses.js`** adds the poses to the sprite's texture as frames on small canvases of
  their own (about 190 KB of memory for a sprite with a side set and a body set), 3 ms at a
  time while the player thinks, or at once if a strike needs them. The scene's stop frees them.
- **`src/ui/CombatStances.js`** (owned by `CombatFxController`) chooses the pose and turns the two
  units to face each other; every sprite is drawn facing right. They turn back 450 ms after
  the last blow.
- Without a rig, a canvas or the chunk, a battle plays the two baked frames.

| Setting | What plays |
|---|---|
| Normal, Fast | everything |
| Low effects | poses, no streaks and no circles |
| Instant | the baked frames, units still turn |
| Reduce motion | the baked `strike` frame only |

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
`tools/art/combat-fx/lib/families/tomes.mjs`. An impact's frames after the first stay within
340 ms (`tests/CombatFxPlan.test.js`).

## Rules

Presentation only: nothing here draws `Math.random`, and no battle state waits on a pose.

Tests: `SpriteRig` (the table against the shipped atlas, every body's poses), `UnitPoses`,
`CombatStances`, `CombatFxFamilies`; in the browser `combat-fx.spec.js`.
