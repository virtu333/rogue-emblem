// takenBack.js — what the last battle's turning point looks like on the map: everything runs
// backwards to where the battle began, and the Entity's bar fills up again, longer
// (ui/lastThread/LastThreadBattle.js). The rules are settled before any of it plays: the units
// already stand where they are going, so a skipped or failed drawing only loses the show.

import { safeBattlePresentation } from '../safeBattlePresentation.js';

const GHOST_EVERY = 90;
const GOLD = 0xffc24a;
const DEPTH = 940; // over the board and its units, under menus

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Every drawn part of a unit that moves with it. */
export const partsOf = (unit) =>
  [
    unit.graphic,
    unit.label,
    unit.factionIndicator,
    unit.hpBar?.bg,
    unit.hpBar?.fill,
    ...(unit.affixPips || []),
  ].filter((part) => part && part.active !== false);

/** The rewind the player knows, in its own colours: black over the whole map, and bands of
 * gold light running up it. */
function veil(scene) {
  const shade = scene.add.graphics().setDepth(DEPTH);
  shade._forceWorldCamera = true; // upright, the other camera is only a band of the canvas
  const draw = ({ k, t }) => {
    const { x, y, width, height } = scene.cameras.main.worldView;
    shade.clear();
    shade.fillStyle(0x070403, 0.62 * k);
    shade.fillRect(x, y, width, height);
    for (let i = 0; i < 9; i++) {
      const at = (((i / 9 - t * (0.7 + (i % 3) * 0.35)) % 1) + 1) % 1;
      shade.fillStyle(0xffc24a, (i % 2 ? 0.1 : 0.17) * k);
      shade.fillRect(x, y + at * height, width, i % 3 ? 1.5 : 4);
    }
  };
  return { draw, destroy: () => shade.destroy() };
}

/**
 * @param {object} scene  the battle
 * @param {{ unit: object, from: number[], to: number[] }[]} moves  the army's way back
 * @param {{ ms: number, grow: (k: number) => void, live: () => boolean }} o  `ms`: how long it
 *   takes; `grow`: the bar's second life, 0..1
 */
export async function playTakenBack(scene, moves, { ms, grow, live }) {
  const settle = () => {
    for (const { unit } of moves)
      safeBattlePresentation('back at the start', () => scene.updateUnitPosition(unit), { scene });
    grow(1);
  };
  if (scene._reduceMotion?.() || !scene.tweens?.addCounter) {
    settle();
    return;
  }
  const at = ([col, row]) => scene.grid.gridToPixel(col, row);
  const runs = moves.map(({ unit, from, to }) => {
    const [a, b] = [at(from), at(to)];
    return { unit, dx: b.x - a.x, dy: b.y - a.y, parts: partsOf(unit), done: 0 };
  });
  const cover = safeBattlePresentation('rewind veil', () => veil(scene), { scene });
  let ghosted = 0;
  const step = (raw) => {
    if (!live()) return;
    // Slow to start, then all at once, the way a thread comes off a reel.
    const k = raw < 0.5 ? 4 * raw ** 3 : 1 - (-2 * raw + 2) ** 3 / 2;
    for (const run of runs) {
      const by = k - run.done;
      run.done = k;
      for (const part of run.parts) {
        part.x += run.dx * by;
        part.y += run.dy * by;
      }
    }
    const now = raw * ms;
    if (now - ghosted > GHOST_EVERY) {
      ghosted = now;
      for (const { unit, dx, dy } of runs)
        if ((dx || dy) && unit.graphic)
          scene._combatFx?.ghost?.(unit, {
            x: unit.graphic.x,
            y: unit.graphic.y,
            alpha: 0.5,
            fadeMs: 380,
            color: GOLD,
          });
    }
    cover?.draw?.({ k: Math.min(1, raw * 6, (1 - raw) * 5), t: raw * 2.4 });
    grow(k);
  };
  await Promise.race([
    new Promise((resolve) => {
      scene.tweens.addCounter({
        from: 0,
        to: 1,
        duration: ms,
        ease: 'Linear',
        onUpdate: (tween) => safeBattlePresentation('rewind step', () => step(tween.getValue()), { scene }), // prettier-ignore
        onComplete: resolve,
      });
    }),
    wait(ms + 1500),
  ]);
  safeBattlePresentation('rewind veil ends', () => cover?.destroy?.(), { scene });
  if (live()) settle();
}
