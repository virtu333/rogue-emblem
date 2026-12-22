// The dressing of the map HP bars: the case, the lit edge and the chunk a blow just took.
// It only reads the bars' rectangles, so each test names a way it could show the wrong HP.
import { describe, expect, it, vi } from 'vitest';
import { HP_BAR_STYLE as STYLE, followTrail, freshTrail, planHpBar } from '../src/ui/hpBarModel.js';
import { HpBarDressing, attachHpBarDressing } from '../src/ui/HpBarDressing.js';

const after = STYLE.holdMs + STYLE.drainMs;

describe('followTrail', () => {
  it('holds the lost chunk still, drains it, then forgets it', () => {
    let step = followTrail(freshTrail(1), 0.4, 1000);
    expect(step).toMatchObject({ lostTo: 1, hot: true });
    step = followTrail(step.trail, 0.4, 1000 + STYLE.holdMs + STYLE.drainMs / 2);
    expect(step.hot).toBe(false);
    expect(step.lostTo).toBeGreaterThan(0.4);
    expect(step.lostTo).toBeLessThan(1);
    step = followTrail(step.trail, 0.4, 1000 + after);
    expect(step).toMatchObject({ lostTo: 0.4, hot: false });
    expect(step.trail).toEqual(freshTrail(0.4));
  });

  it('adds a second blow to the first and starts its beat again', () => {
    const first = followTrail(freshTrail(1), 0.7, 0);
    const second = followTrail(first.trail, 0.3, STYLE.holdMs - 10);
    expect(second).toMatchObject({ lostTo: 1, hot: true });
    expect(followTrail(second.trail, 0.3, STYLE.holdMs + 100).hot).toBe(true);
  });

  it('shows no loss on a heal or a refilled bar, even mid-drain', () => {
    const hurt = followTrail(freshTrail(0.5), 0.1, 0);
    expect(followTrail(hurt.trail, 1, 50)).toEqual({
      trail: freshTrail(1),
      lostTo: 1,
      hot: false,
    });
  });
});

describe('planHpBar', () => {
  it('puts the lost chunk right after the fill, inside the bar', () => {
    const plan = planHpBar({ x: 10, y: 20, width: 26, height: 4 }, 0.5, 1);
    expect(plan.gleam).toEqual([[10, 20, 13, 1]]);
    expect(plan.lost).toEqual([[23, 20, 13, 4]]);
  });

  it('lights nothing on an empty bar and loses nothing on a steady one', () => {
    expect(planHpBar({ x: 0, y: 0, width: 26, height: 4 }, 0, 0)).toMatchObject({
      gleam: [],
      lost: [],
    });
  });
});

function fakeScene({ reduceMotion = false } = {}) {
  const handlers = {};
  const layers = [];
  return {
    layers,
    handlers,
    time: { now: 0 },
    registry: { get: () => ({ getReduceMotion: () => reduceMotion }) },
    events: {
      on: (name, fn) => (handlers[name] = fn),
      once: (name, fn) => (handlers[name] = fn),
      off: (name) => delete handlers[name],
    },
    add: {
      graphics: () => {
        const g = {
          scene: {},
          rects: [],
          clears: 0,
          setDepth: () => g,
          clear: () => ((g.rects = []), g.clears++),
          fillStyle: (color, alpha) => (g.style = [color, alpha]),
          fillRect: (...r) => g.rects.push([...r, ...g.style]),
          destroy: () => (g.scene = null),
        };
        layers.push(g);
        return g;
      },
    },
    playerUnits: [],
    enemyUnits: [],
    npcUnits: [],
  };
}
const box = (width, more = {}) => ({
  scene: {},
  x: 100,
  y: 50,
  width,
  height: 4,
  scaleX: 1,
  scaleY: 1,
  alpha: 1,
  visible: true,
  ...more,
});
const unit = (ratio, more) => ({ hpBar: { bg: box(26, more), fill: box(26 * ratio, more) } });

describe('HpBarDressing', () => {
  it('redraws only when a bar moved or changed', () => {
    const scene = fakeScene();
    scene.playerUnits = [unit(1)];
    const dressing = new HpBarDressing(scene);
    dressing.update(0);
    dressing.update(16);
    expect(scene.layers[0].clears).toBe(1);
    scene.playerUnits[0].hpBar.bg.x += 8;
    dressing.update(32);
    expect(scene.layers[0].clears).toBe(2);
  });

  it('gives nothing away of a bar the fog hides, or of a boss card’s clear anchor', () => {
    const scene = fakeScene();
    scene.enemyUnits = [unit(0.5, { visible: false }), unit(0.5, { alpha: 0 })];
    new HpBarDressing(scene).update(0);
    for (const g of scene.layers) expect(g.rects).toEqual([]);
  });

  it('draws the lost chunk after a blow, and none under Reduce motion', () => {
    for (const reduceMotion of [false, true]) {
      const scene = fakeScene({ reduceMotion });
      scene.enemyUnits = [unit(1)];
      const dressing = new HpBarDressing(scene);
      dressing.update(0);
      scene.enemyUnits[0].hpBar.fill.width = 13;
      dressing.update(16);
      expect(scene.layers[1].rects).toHaveLength(reduceMotion ? 0 : 1);
    }
  });

  it('is attached once, lets go at shutdown, and a failed draw leaves the plain bars', () => {
    const scene = fakeScene();
    const dressing = attachHpBarDressing(scene);
    expect(attachHpBarDressing(scene)).toBe(dressing);
    scene.handlers.shutdown();
    expect(scene.handlers.postupdate).toBeUndefined();
    const broken = fakeScene();
    broken.playerUnits = [unit(1)];
    broken.add.graphics = () => {
      throw new Error('no context');
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const next = new HpBarDressing(broken);
    expect(() => next.update(0)).not.toThrow();
    expect(() => next.update(16)).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
