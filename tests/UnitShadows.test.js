// Unit ground shadows: each test names a way the shadow could lie about where a unit stands.
import { describe, expect, it, vi } from 'vitest';
import { UNIT_SHADOW, planUnitShadow } from '../src/art/unitShadowModel.js';
import { UNIT_SHADOW_DEPTH, UnitShadows } from '../src/ui/UnitShadows.js';

// A 1-px-wide figure: column x=2, rows 2..11 solid, feet on row 11, in a 6x14 frame.
function column(width = 6, height = 14, x = 2, top = 2, foot = 11) {
  const alpha = new Uint8ClampedArray(width * height);
  for (let y = top; y <= foot; y++) alpha[y * width + x] = 255;
  return alpha;
}
const at = (plan, x, y) => plan.data[(y * plan.width + x) * 4 + 3];

describe('planUnitShadow', () => {
  it('casts the head down and to the right of the feet, as the trees do', () => {
    const plan = planUnitShadow(column(), 6, 14);
    expect(plan.foot).toBe(11);
    // The head is 9 rows above the feet: it lands 9*(a, b) away.
    const hx = Math.round(2 + 9 * UNIT_SHADOW.a);
    const hy = Math.round(11 + 9 * UNIT_SHADOW.b);
    expect(at(plan, hx, hy)).toBe(Math.round(UNIT_SHADOW.castAlpha * 255));
    // Nothing up and to the left of the figure: the sun is upper-left.
    for (let y = 0; y < 11; y++) for (let x = 0; x < 2; x++) expect(at(plan, x, y)).toBe(0);
  });

  it('pools a deeper shade right under the feet', () => {
    const plan = planUnitShadow(column(), 6, 14);
    expect(at(plan, 2, 12)).toBe(Math.round(UNIT_SHADOW.contactAlpha * 255));
    expect(UNIT_SHADOW.contactAlpha).toBeGreaterThan(UNIT_SHADOW.castAlpha);
  });

  it('still casts to the right for a unit facing left', () => {
    const plan = planUnitShadow(column(), 6, 14, { flipX: true });
    // Mirrored column sits at x=3; its head's shadow still lands to its right.
    expect(at(plan, Math.round(3 + 9 * UNIT_SHADOW.a), Math.round(11 + 9 * UNIT_SHADOW.b))).toBe(
      Math.round(UNIT_SHADOW.castAlpha * 255),
    );
    expect(at(plan, 3, 12)).toBe(Math.round(UNIT_SHADOW.contactAlpha * 255));
    expect(at(plan, 0, 12)).toBe(0);
  });

  it('gives no shadow to an empty frame', () => {
    expect(planUnitShadow(new Uint8ClampedArray(16), 4, 4)).toBeNull();
  });
});

// --- the follower -------------------------------------------------------------------------

function fakeImage(props = {}) {
  const img = {
    scene: {},
    visible: true,
    alpha: 1,
    x: 0,
    y: 0,
    texture: { key: props.key },
    calls: 0,
    setOrigin() {
      return img;
    },
    setDepth(d) {
      img.depth = d;
      return img;
    },
    setTexture(k) {
      img.texture.key = k;
      return img;
    },
    setScale(sx, sy) {
      img.scaleX = sx;
      img.scaleY = sy;
      return img;
    },
    setPosition(x, y) {
      img.calls++;
      img.x = x;
      img.y = y;
      return img;
    },
    setAlpha(a) {
      img.alpha = a;
      return img;
    },
    setVisible(v) {
      img.visible = v;
      return img;
    },
    destroy() {
      img.scene = null;
    },
  };
  return img;
}

function sprite(over = {}) {
  return {
    scene: {},
    type: 'Image',
    visible: true,
    alpha: 1,
    x: 100,
    y: 200,
    originX: 0.5,
    originY: 0.5,
    displayWidth: 64,
    displayHeight: 64,
    flipX: false,
    // A trimmed atlas frame: 96x96 in full, a 40x48 cut at (30, 20).
    frame: {
      texture: { key: 'traced-x' },
      name: 'idle1',
      realWidth: 96,
      realHeight: 96,
      cutWidth: 40,
      cutHeight: 48,
      trimmed: true,
      data: { spriteSourceSize: { x: 30, y: 20 } },
    },
    ...over,
  };
}

function setup(units) {
  const handlers = {};
  const made = [];
  const scene = {
    playerUnits: units,
    enemyUnits: [],
    npcUnits: [],
    events: {
      on: (n, f) => (handlers[n] = f),
      off: () => {},
      once: () => {},
    },
    add: {
      image: (x, y, key) => {
        const img = fakeImage({ key });
        made.push(img);
        return img;
      },
    },
  };
  const ctl = new UnitShadows(scene);
  ctl._textureFor = vi.fn((g) => `shadow:${g.frame.name}:${g.flipX ? 1 : 0}`);
  return { ctl, made };
}

describe('UnitShadows', () => {
  it('lays the shadow on the sprite pixel grid, trim and all', () => {
    const unit = { graphic: sprite() };
    const { ctl, made } = setup([unit]);
    ctl.update();
    const s = made[0];
    expect(s.depth).toBe(UNIT_SHADOW_DEPTH);
    expect(s.scaleX).toBeCloseTo(64 / 96);
    // Sprite top-left (68, 168) plus the trim offset at display scale.
    expect(s.x).toBeCloseTo(68 + 30 * (64 / 96));
    expect(s.y).toBeCloseTo(168 + 20 * (64 / 96));
  });

  it('mirrors the trim offset for a sprite facing left', () => {
    const unit = { graphic: sprite({ flipX: true }) };
    const { ctl, made } = setup([unit]);
    ctl.update();
    expect(made[0].x).toBeCloseTo(68 + (96 - 30 - 40) * (64 / 96));
    expect(made[0].texture.key).toBe('shadow:idle1:1');
  });

  it('follows a walk and a fade, and hides with the unit (fog)', () => {
    const g = sprite();
    const unit = { graphic: g };
    const { ctl, made } = setup([unit]);
    ctl.update();
    g.x += 32;
    g.alpha = 0.5;
    ctl.update();
    expect(made[0].x).toBeCloseTo(100 + 32 - 32 + 20);
    expect(made[0].alpha).toBe(0.5);
    g.visible = false;
    ctl.update();
    expect(made[0].visible).toBe(false);
    g.visible = true;
    ctl.update();
    expect(made[0].visible).toBe(true);
  });

  it('goes while nothing of the unit is drawn (a critical hit of its own plays), and comes back', () => {
    const g = sprite();
    const { ctl, made } = setup([{ graphic: g }]);
    ctl._textureFor = (graphic) => (graphic.frame.name === 'pose-none' ? null : 'shadow');
    ctl.update();
    const idle = g.frame;
    g.frame = { ...idle, name: 'pose-none' };
    ctl.update();
    expect(made[0].visible).toBe(false);
    g.frame = idle;
    ctl.update();
    expect(made[0].visible).toBe(true);
  });

  it('stays on the ground, thinner, under a unit that leaps', () => {
    const g = sprite();
    const { ctl, made } = setup([{ graphic: g }]);
    ctl.update();
    const { y } = made[0];
    g.y -= 30;
    g._fxLift = 30;
    ctl.update();
    expect(made[0].y).toBeCloseTo(y);
    expect(made[0].alpha).toBeLessThan(1);
    expect(made[0].alpha).toBeGreaterThan(0.4);
    g.y += 30;
    g._fxLift = 0;
    ctl.update();
    expect([made[0].y, made[0].alpha]).toEqual([y, 1]);
  });

  it('does no work on a frame where nothing moved', () => {
    const unit = { graphic: sprite() };
    const { ctl, made } = setup([unit]);
    ctl.update();
    ctl.update();
    ctl.update();
    expect(made[0].calls).toBe(1);
    expect(ctl._textureFor).toHaveBeenCalledTimes(1);
  });

  it('removes the shadow of a unit that left the board', () => {
    const units = [{ graphic: sprite() }];
    const { ctl, made } = setup(units);
    ctl.update();
    units.pop();
    ctl.update();
    expect(made[0].scene).toBeNull();
    expect(ctl.shadows.size).toBe(0);
  });

  it('leaves the board as it was when drawing fails', () => {
    const unit = { graphic: sprite() };
    const { ctl, made } = setup([unit]);
    ctl.update();
    ctl._textureFor = () => {
      throw new Error('no canvas');
    };
    unit.graphic.x += 1;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ctl.update();
    expect(ctl.failed).toBe(true);
    expect(made[0].scene).toBeNull();
    warn.mockRestore();
  });
});
