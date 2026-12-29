// The dressing of the map HP bars: the case, the lit edge and the chunk a blow just took.
// It only reads the bars' rectangles, so each test names a way it could show the wrong HP.
import { describe, expect, it, vi } from 'vitest';
import {
  HP_BAR_STYLE as STYLE,
  followGain,
  followTrail,
  freshGain,
  freshTrail,
  planHpBar,
  unitsWithHeadBelow,
} from '../src/ui/hpBarModel.js';
import { createBoardTransform } from '../src/utils/boardOrientation.js';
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

describe('followGain', () => {
  it('lights what a heal gave back, holds it, then settles it into the bar', () => {
    let step = followGain(freshGain(0.4), 0.9, 1000);
    expect(step.gainFrom).toBe(0.4);
    step = followGain(step.gain, 0.9, 1000 + STYLE.holdMs + STYLE.drainMs / 2);
    expect(step.gainFrom).toBeGreaterThan(0.4);
    expect(step.gainFrom).toBeLessThan(0.9);
    step = followGain(step.gain, 0.9, 1000 + after);
    expect(step).toEqual({ gain: freshGain(0.9), gainFrom: 0.9 });
  });

  it('adds a second heal to the first, and a blow puts the light out', () => {
    const first = followGain(freshGain(0.2), 0.5, 0);
    const second = followGain(first.gain, 0.8, 50);
    expect(second.gainFrom).toBe(0.2);
    expect(followGain(second.gain, 0.6, 60)).toEqual({ gain: freshGain(0.6), gainFrom: 0.6 });
  });

  it('stays dark while a Revival Stone refills the bar from empty, frame by frame', () => {
    let gain = followGain(freshGain(0.3), 0, 0).gain;
    for (let i = 1; i <= 20; i++) {
      const step = followGain(gain, i / 20, i * 16);
      expect(step.gainFrom).toBe(i / 20);
      gain = step.gain;
    }
    // A heal later on is lit again.
    const hurt = followGain(gain, 0.5, 1000).gain;
    expect(followGain(hurt, 0.7, 1200).gainFrom).toBe(0.5);
  });
});

describe('planHpBar', () => {
  it('lights the healed end of the fill, or the empty part a planned heal would fill', () => {
    const bar = { x: 10, y: 20, width: 26, height: 4 };
    expect(planHpBar(bar, 1, 1, { gainFrom: 0.5 }).gain).toEqual([[23, 20, 13, 4]]);
    expect(planHpBar(bar, 0.5, 0.5, { healTo: 1 }).gain).toEqual([[23, 20, 13, 4]]);
    expect(planHpBar(bar, 0.5, 0.5).gain).toEqual([]);
  });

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

const standing = (col, row, more = {}) => ({
  col,
  row,
  graphic: { visible: true, alpha: 1, depth: 10 + row * 0.01 },
  ...more,
});

describe('unitsWithHeadBelow', () => {
  it('names the unit above, not the one below it, beside it or two tiles away', () => {
    const [above, below, beside, far] = [
      standing(3, 1),
      standing(3, 2),
      standing(4, 1),
      standing(3, 4),
    ];
    expect([...unitsWithHeadBelow([above, below, beside, far])]).toEqual([above]);
  });

  it('reads the board as it is drawn: an upright phone turns it', () => {
    // Turned so column 0 is at the bottom, the unit with the higher column stands above.
    const [above, below, underOnTheMap] = [standing(4, 2), standing(3, 2), standing(3, 3)];
    const board = createBoardTransform(16, 10, 'ccw');
    expect([...unitsWithHeadBelow([above, below, underOnTheMap], board)]).toEqual([above]);
  });

  it('gives away no unit the fog hides, and none in the player’s hand', () => {
    for (const graphic of [{ visible: false, alpha: 1 }, { visible: true, alpha: 0 }, null])
      expect(unitsWithHeadBelow([standing(3, 1), standing(3, 2, { graphic })]).size).toBe(0);
  });

  it('measures a big body from its own bottom edge', () => {
    const guardian = standing(5, 5, { footprint: { width: 2, height: 2 } });
    expect(unitsWithHeadBelow([guardian, standing(6, 7)]).has(guardian)).toBe(true);
    expect(unitsWithHeadBelow([guardian, standing(7, 7)]).size).toBe(0);
    const over = standing(6, 4);
    expect([...unitsWithHeadBelow([guardian, over])]).toEqual([over]);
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
          setDepth: (d) => ((g.depth = d), g),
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

  it('shows each heal target what the staff would give back, and only while choosing', () => {
    const scene = fakeScene();
    const staff = { type: 'Staff', healBase: 5 };
    const hurt = { ...unit(0.5), currentHP: 10, stats: { HP: 20 } };
    const other = { ...unit(0.5), currentHP: 10, stats: { HP: 20 } };
    Object.assign(scene, {
      playerUnits: [hurt, other],
      healTargets: [hurt],
      selectedUnit: { stats: { MAG: 0 }, weapon: staff },
      getActiveHealStaff: () => staff,
      battleState: 'SELECTING_HEAL_TARGET',
    });
    const dressing = new HpBarDressing(scene);
    dressing.update(0);
    const lit = () => scene.layers.flatMap((g) => g.rects).filter((r) => r[4] === STYLE.gain);
    // 10 to 15 of 20 HP: a quarter of the 26 px bar, past its half.
    expect(lit().map((r) => r.slice(0, 4))).toEqual([[100, 48, 7, 4]]);
    scene.battleState = 'PLAYER_IDLE';
    dressing.update(16);
    expect(lit()).toEqual([]);
  });

  describe('with someone right below', () => {
    const part = (y, width, depth) => {
      const p = box(width, { y, depth });
      p.setDepth = (d) => ((p.depth = d), p);
      return p;
    };
    const placed = (col, row, ratio = 1) =>
      standing(col, row, {
        hpBar: { bg: part(row * 32 + 28, 26, 12), fill: part(row * 32 + 28, 26 * ratio, 13) },
      });
    /** The depths of what is drawn of the bar whose box starts at `top`, lowest first. */
    const drawnAt = (scene, top) =>
      scene.layers
        .filter((g) => g.rects.some((r) => r[1] === top || r[1] === top - 1))
        .map((g) => g.depth)
        .sort((a, b) => a - b);

    it('puts the whole bar over its own unit and behind the one below, whose bar stays on top', () => {
      const scene = fakeScene();
      const [above, below] = [placed(3, 1), placed(3, 2)];
      scene.enemyUnits = [above, below];
      new HpBarDressing(scene).update(0);
      const [ink, light] = drawnAt(scene, 58);
      const order = [above.graphic, { depth: ink }, above.hpBar.bg, above.hpBar.fill];
      const depths = [...order, { depth: light }, below.graphic].map((o) => o.depth);
      expect(depths).toEqual([...depths].sort((a, b) => a - b));
      expect(new Set(depths).size).toBe(6);
      expect(above.hpBar.bg.y).toBe(60);
      expect([below.hpBar.bg.depth, below.hpBar.fill.depth]).toEqual([12, 13]);
    });

    it('comes back over everything once that unit is gone', () => {
      const scene = fakeScene();
      const [above, below] = [placed(3, 1), placed(3, 2)];
      scene.enemyUnits = [above, below];
      const dressing = new HpBarDressing(scene);
      dressing.update(0);
      scene.enemyUnits = [above];
      dressing.update(16);
      expect([above.hpBar.bg.depth, above.hpBar.fill.depth]).toEqual([12, 13]);
      expect(Math.min(...drawnAt(scene, 58))).toBeGreaterThan(11);
    });

    it('stays over every head while it shows a blow', () => {
      const scene = fakeScene();
      const [above, below] = [placed(3, 1), placed(3, 2)];
      scene.playerUnits = [above];
      scene.enemyUnits = [below];
      const dressing = new HpBarDressing(scene);
      dressing.update(0);
      above.hpBar.fill.width = 13;
      dressing.update(16);
      expect(above.hpBar.bg.depth).toBe(12);
      dressing.update(16 + after);
      expect(above.hpBar.bg.depth).toBeLessThan(below.graphic.depth);
    });

    it('goes back to the plain bars when the drawing fails', () => {
      const scene = fakeScene();
      const above = placed(3, 1);
      scene.enemyUnits = [above, placed(3, 2)];
      scene.add.graphics = () => {
        throw new Error('no context');
      };
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      new HpBarDressing(scene).update(0);
      warn.mockRestore();
      expect([above.hpBar.bg.depth, above.hpBar.fill.depth]).toEqual([12, 13]);
    });
  });

  it('lights a heal as it lands, and not under Reduce motion', () => {
    for (const reduceMotion of [false, true]) {
      const scene = fakeScene({ reduceMotion });
      scene.playerUnits = [unit(0.5)];
      const dressing = new HpBarDressing(scene);
      dressing.update(0);
      scene.playerUnits[0].hpBar.fill.width = 26;
      dressing.update(16);
      const lit = scene.layers.flatMap((g) => g.rects).filter((r) => r[4] === STYLE.gain);
      expect(lit).toHaveLength(reduceMotion ? 0 : 1);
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
