// Reflections on the mirror lake: each test names a way one could lie about a unit.
import { describe, expect, it, vi } from 'vitest';
import { UNIT_REFLECTION, planUnitReflection } from '../src/art/unitReflectionModel.js';
import { LAG_MS, UNIT_REFLECTION_DEPTH, UnitReflections } from '../src/ui/UnitReflections.js';

/** A figure in a 12x20 frame: a red head (rows 4-7) over a blue body (rows 8-15), to the left. */
function figure() {
  const w = 12;
  const h = 20;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 4; y <= 15; y++)
    for (let x = 2; x <= 5; x++)
      data.set(y < 8 ? [220, 20, 20, 255] : [20, 20, 220, 255], (y * w + x) * 4);
  return [data, w, h];
}
const px = (plan, x, y) => [
  ...plan.data.slice((y * plan.width + x) * 4, (y * plan.width + x) * 4 + 4),
];

describe('planUnitReflection', () => {
  it('stands the unit on its head: feet at the water line, head at the far end', () => {
    const plan = planUnitReflection(...figure());
    expect(plan.foot).toBe(15);
    const col = plan.pad + 1; // frame columns 2-3
    const [r0, , b0, a0] = px(plan, col, 0);
    expect(b0).toBeGreaterThan(r0);
    expect(a0).toBeGreaterThan(150);
    const [r1, , b1] = px(plan, col, plan.height - 1);
    expect(r1).toBeGreaterThan(b1);
    expect(plan.height).toBe(Math.round((12 * UNIT_REFLECTION.squash) / UNIT_REFLECTION.shrink));
  });

  it('fades with depth and mirrors a unit that faces left', () => {
    const plan = planUnitReflection(...figure());
    expect(px(plan, plan.pad + 1, 0)[3]).toBeGreaterThan(px(plan, plan.pad + 1, 2)[3]);
    const flipped = planUnitReflection(...figure(), { flipX: true });
    expect(px(flipped, flipped.pad + 1, 0)[3]).toBe(0);
    expect(px(flipped, flipped.pad + 4, 0)[3]).toBeGreaterThan(150); // columns 8-9 of 12
  });

  it('gives an empty frame none', () => {
    expect(planUnitReflection(new Uint8ClampedArray(64), 4, 4)).toBeNull();
  });
});

function image(key) {
  const img = {
    scene: {},
    visible: true,
    texture: { key },
    width: 24,
    isCropped: false,
    crop: null,
  };
  img.setOrigin = () => img;
  img.setDepth = (d) => ((img.depth = d), img);
  img.setScale = (x, y) => ((img.scaleX = x), (img.scaleY = y), img);
  img.setPosition = (x, y) => ((img.x = x), (img.y = y), img);
  img.setAlpha = (a) => ((img.alpha = a), img);
  img.setVisible = (v) => ((img.visible = v), img);
  img.setTexture = (k) => ((img.texture.key = k), img);
  img.setCrop = (...a) => ((img.crop = a.length ? a : null), (img.isCropped = a.length > 0), img);
  img.destroy = () => (img.scene = null);
  return img;
}

function unitAt(x, y) {
  return {
    graphic: {
      scene: {},
      type: 'Image',
      visible: true,
      alpha: 1,
      x,
      y,
      originX: 0.5,
      originY: 0.5,
      displayWidth: 48,
      displayHeight: 48,
      flipX: false,
      frame: { name: 'idle1', cutWidth: 96, cutHeight: 96, realWidth: 96, realHeight: 96 },
    },
  };
}

/** A lake of 6x6 floor tiles; `walls` are 'col,row' tiles with no water. */
function lake(units, { reduceMotion = false, walls = [] } = {}) {
  const made = [];
  const scene = {
    playerUnits: units,
    enemyUnits: [],
    npcUnits: [],
    events: { on: () => {}, off: () => {}, once: () => {} },
    registry: { get: () => ({ getReduceMotion: () => reduceMotion }) },
    grid: {
      offsetX: 0,
      offsetY: 0,
      getTerrainAt: (c, r) => ({ name: walls.includes(`${c},${r}`) ? 'Wall' : 'Floor' }),
    },
    add: { image: (x, y, key) => (made.push(image(key)), made.at(-1)) },
  };
  const ctl = new UnitReflections(scene);
  ctl._textureFor = (frame, flip) => {
    const key = `r:${frame.name}:${flip ? 1 : 0}`;
    ctl.plans.set(key, { foot: 80, pad: 2, height: 30, shrink: 2 });
    return key;
  };
  return { ctl, made, scene };
}

describe('UnitReflections', () => {
  it('starts at the feet, under the units and the ranges', () => {
    const { ctl, made } = lake([unitAt(80, 80)]);
    ctl.update(0);
    // Sprite top 56, foot row 80 of 96 at half size: the row below it.
    expect(made[0].y).toBeCloseTo(56 + 81 * 0.5);
    expect(made[0].depth).toBe(UNIT_REFLECTION_DEPTH);
    expect(UNIT_REFLECTION_DEPTH).toBeLessThan(3);
  });

  it('follows a walk a moment late and comes to rest under the unit', () => {
    const unit = unitAt(80, 80);
    const { ctl, made } = lake([unit]);
    ctl.update(0);
    const rest = made[0].x;
    unit.graphic.x = 112;
    ctl.update(16);
    ctl.update(LAG_MS - 1);
    expect(made[0].x).toBe(rest);
    ctl.update(16 + LAG_MS);
    expect(made[0].x).toBe(rest + 32);
  });

  it('keeps step with the unit under Reduce motion', () => {
    const unit = unitAt(80, 80);
    const { ctl, made } = lake([unit], { reduceMotion: true });
    ctl.update(0);
    const rest = made[0].x;
    unit.graphic.x = 112;
    ctl.update(16);
    expect(made[0].x).toBe(rest + 32);
  });

  it('goes at once when fog takes the unit, and comes back where the unit is seen again', () => {
    const unit = unitAt(80, 80);
    const { ctl, made } = lake([unit]);
    ctl.update(0);
    unit.graphic.visible = false;
    ctl.update(16);
    expect(made[0].visible).toBe(false);
    unit.graphic.x = 144; // it moved unseen: the old place must never flash up
    ctl.update(32);
    unit.graphic.visible = true;
    ctl.update(48);
    expect(made[0].visible).toBe(true);
    expect(made[0].x).toBeCloseTo(144 - 24 - 2 * 0.5);
  });

  it('goes while nothing of the unit is drawn: a critical hit of its own plays', () => {
    const unit = unitAt(80, 80);
    const { ctl, made } = lake([unit]);
    const textureFor = ctl._textureFor;
    ctl._textureFor = (frame, flip) => (frame.name === 'pose-none' ? null : textureFor(frame, flip)); // prettier-ignore
    ctl.update(0);
    expect(made[0].visible).toBe(true);
    unit.graphic.frame = { ...unit.graphic.frame, name: 'pose-none' };
    ctl.update(16);
    ctl.update(16 + LAG_MS);
    expect(made[0].visible).toBe(false);
  });

  it('ends at a wall below, and falls whole over open water', () => {
    const near = lake([unitAt(80, 80)], { walls: ['2,3'] });
    near.ctl.update(0);
    // Feet at 96.5, the tile's edge at 96: no water left to lie in.
    expect(near.made[0].crop?.[3] ?? 0).toBe(0);
    expect(near.made[0].isCropped).toBe(true);
    const open = lake([unitAt(80, 80)]);
    open.ctl.update(0);
    expect(open.made[0].isCropped).toBe(false);
  });

  it('leaves with its unit, and all go quietly when one cannot be drawn', () => {
    const units = [unitAt(80, 80), unitAt(144, 80)];
    const { ctl, made, scene } = lake(units);
    ctl.update(0);
    scene.playerUnits = [units[0]];
    ctl.update(16);
    expect(made.map((m) => Boolean(m.scene))).toEqual([true, false]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ctl._textureFor = () => {
      throw new Error('no canvas');
    };
    units[0].graphic.x += 32;
    expect(() => {
      ctl.update(32);
      ctl.update(400);
    }).not.toThrow();
    expect(made.every((m) => !m.scene)).toBe(true);
    warn.mockRestore();
  });
});
