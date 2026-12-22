// Regression tests: LevelUpPopup.show() must ALWAYS resolve. The promise used to settle only
// by the dismissing tap, so destroying the popup (or the scene shutting down mid-show) left
// awaiting callers hanging forever. Both surfaces it opens: the level-up ceremony card, and the
// plain result sheet a promotion gets.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMenuDom, press, makeEmitter } from './helpers/menuDom.js';
import { createSeededRng } from '../src/engine/BlessingEngine.js';
import { LevelUpPopup } from '../src/ui/LevelUpPopup.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();

let dom;
beforeEach(() => {
  vi.useFakeTimers();
  dom = installMenuDom(vi);
  _resetInputFocus();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  _resetInputFocus();
});

function makeScene() {
  return {
    gameData,
    events: makeEmitter(),
    registry: { get: () => null },
    textures: { exists: () => false },
  };
}

const unit = {
  name: 'Tester',
  className: 'Knight',
  stats: { HP: 20, STR: 8, MAG: 1, SKL: 5, SPD: 4, DEF: 9, RES: 2, LCK: 3 },
};
const gains = { gains: { HP: 1, STR: 1 }, newLevel: 4 };

async function settles(promise) {
  let settled = false;
  void promise.then(() => {
    settled = true;
  });
  await vi.advanceTimersByTimeAsync(0);
  return settled;
}

const surfaces = [
  ['the level-up card', false, '.ce-layer'],
  ['the result sheet', true, '.re-screen'],
];

describe.each(surfaces)(
  'LevelUpPopup resolution guarantees: %s',
  (_name, isPromotion, selector) => {
    const open = () => {
      const scene = makeScene();
      const popup = new LevelUpPopup(scene, unit, gains, isPromotion);
      const shown = popup.show();
      return { scene, popup, shown };
    };
    const onPage = () => dom.doc.querySelectorAll(selector);

    it('resolves when the player dismisses it (normal path)', async () => {
      const { shown } = open();
      expect(await settles(shown)).toBe(false);
      await vi.advanceTimersByTimeAsync(5000); // the gains are revealed
      expect(await settles(shown)).toBe(false);
      if (isPromotion) press(onPage()[0], 'Continue');
      else {
        onPage()[0].dispatchEvent(new dom.FakeEvent('pointerdown', { button: 0, pointerId: 1 }));
        await vi.advanceTimersByTimeAsync(1000);
      }
      expect(await settles(shown)).toBe(true);
    });

    it('resolves when destroy() is called mid-show', async () => {
      const { popup, shown } = open();
      expect(onPage().length).toBeGreaterThan(0);
      popup.destroy();
      expect(await settles(shown)).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(onPage()).toHaveLength(0);
    });

    it('resolves when the scene shuts down mid-show', async () => {
      const { scene, shown } = open();
      scene.events.emit('shutdown');
      expect(await settles(shown)).toBe(true);
    });

    it('double destroy is safe and the shutdown hook is unhooked', async () => {
      const { scene, popup, shown } = open();
      const hook = popup._onSceneShutdown;
      const off = vi.spyOn(scene.events, 'off');
      popup.destroy();
      popup.destroy();
      expect(await settles(shown)).toBe(true);
      expect(off.mock.calls.filter(([, fn]) => fn === hook)).toHaveLength(1);
    });
  },
);

it('does not leave a shutdown listener behind when building on a dead page throws', async () => {
  const scene = makeScene();
  const first = new LevelUpPopup(scene, unit, gains, true);
  void first.show(); // the scene's overlay stack hooks shutdown once, and keeps it
  first.destroy();
  const held = scene.events.count('shutdown');
  dom.doc.getElementById = () => null; // no host to draw in
  dom.doc.querySelector = () => null;
  const popup = new LevelUpPopup(scene, unit, gains, true);

  await expect(popup.show()).rejects.toThrow();
  expect(scene.events.count('shutdown')).toBe(held);
});

// A resumed enemy phase starts at the checkpoint seed without re-showing the
// acknowledged popup. Live play must leave that same stream untouched.
it.each(surfaces)(
  'keeps subsequent enemy hit/crit draws identical across a popup/resume boundary: %s',
  async (_name, isPromotion) => {
    const original = Math.random;
    try {
      Math.random = createSeededRng(941);
      const popup = new LevelUpPopup(makeScene(), unit, gains, isPromotion, ['Flurry'], { STR: 5 });
      const shown = popup.show();
      await vi.advanceTimersByTimeAsync(2000);
      popup.destroy();
      await shown;
      const live = Array.from({ length: 12 }, () => Math.random());
      Math.random = createSeededRng(941);
      const resumed = Array.from({ length: 12 }, () => Math.random());
      expect(live).toEqual(resumed);
    } finally {
      Math.random = original;
    }
  },
);
