import { describe, it, expect, vi } from 'vitest';
import {
  BattleLightLayer,
  GLOW_KEY,
  LIGHT_LAYER_DEPTH,
  ambientLight,
  ensureGlowTexture,
  lampLight,
  storedLight,
} from '../src/art/BattleLightLayer.js';
import { lightBlendMode } from '../src/art/blendModes.js';
import { LIGHT_PRESETS } from '../src/art/atmosphereConfig.js';

function makeTarget() {
  const t = {
    calls: [],
    depth: 0,
    alpha: 1,
    destroyed: false,
    texture: { setFilter: vi.fn() },
    setOrigin: () => t,
    setDisplaySize: () => t,
    setDepth: (d) => ((t.depth = d), t),
    setBlendMode: () => t,
    setAlpha: (a) => ((t.alpha = a), t),
    clear: () => (t.calls.push('clear'), t),
    fill: () => (t.calls.push('fill'), t),
    erase: () => (t.calls.push('erase'), t),
    draw: () => (t.calls.push('draw'), t),
    drawFrame: () => (t.calls.push('drawFrame'), t),
    destroy: () => (t.destroyed = true),
    setFilter: vi.fn(),
  };
  return t;
}

const OPEN = [
  [0, 1, 0],
  [0, 0, 0],
];
const WALLED = [
  [2, 2, 2],
  [0, 0, 0],
];

function makeScene({ fog = false, layout = OPEN } = {}) {
  const listeners = {};
  const textures = new Map();
  const rts = [];
  const flames = [];
  const slopes = [];
  const terrain = [{ name: 'Plain' }, { name: 'Lava Crack' }, { name: 'Wall' }];
  const unit = (faction, col, row, extra = {}) => ({
    faction,
    currentHP: 10,
    graphic: { x: 16 + col * 32, y: 16 + row * 32, visible: true, alpha: 1 },
    ...extra,
  });
  const scene = {
    _battleSession: 1,
    grid: {
      cols: 3,
      rows: 2,
      offsetX: 0,
      offsetY: 0,
      terrainRevision: 0,
      fogEnabled: fog,
      visibleSet: new Set(['0,0']),
      isVisible(col, row) {
        return this.visibleSet.has(`${col},${row}`);
      },
      getTerrainAt: (col, row) => terrain[layout[row][col]],
    },
    playerUnits: [unit('player', 0, 0)],
    npcUnits: [],
    enemyUnits: [unit('enemy', 2, 1)],
    textures: {
      exists: (k) => textures.has(k),
      remove: (k) => textures.delete(k),
      addDynamicTexture: (k) => {
        const t = makeTarget();
        textures.set(k, t);
        return t;
      },
      createCanvas: (k) => {
        const tex = {
          stops: [],
          getContext: () => ({
            createRadialGradient: () => ({
              addColorStop: (at, color) =>
                tex.stops.push([at, Number(color.split(',')[3].slice(0, -1))]),
            }),
            fillRect() {},
          }),
          refresh() {},
          setFilter() {},
        };
        textures.set(k, tex);
        return tex;
      },
    },
    add: {
      renderTexture: () => {
        const t = makeTarget();
        rts.push(t);
        return t;
      },
      image: () => {
        const flame = makeTarget();
        flame.setTint = () => flame;
        flames.push(flame);
        return flame;
      },
    },
    make: {
      graphics: () => {
        const g = {
          fillGradientStyle: (...corners) => (g.corners = corners),
          fillRect: (...rect) => (g.rect = rect),
          destroy: () => (g.destroyed = true),
        };
        slopes.push(g);
        return g;
      },
      image: () => ({
        setDisplaySize() {},
        setAlpha() {},
        setTint() {},
        clearTint() {},
        destroy() {},
      }),
    },
    events: {
      on: (e, fn) => (listeners[e] ||= new Set()).add(fn),
      off: (e, fn) => listeners[e]?.delete(fn),
      emit: (e, ...a) => [...(listeners[e] || [])].forEach((fn) => fn(...a)),
      listeners,
    },
  };
  return { scene, rts, textures, unit, flames, slopes };
}

describe('BattleLightLayer', () => {
  it('sits above fog and below the danger zone, ranges, rings and units', () => {
    expect(LIGHT_LAYER_DEPTH).toBeGreaterThan(3);
    expect(LIGHT_LAYER_DEPTH).toBeLessThan(4);
    const { scene, rts } = makeScene();
    new BattleLightLayer(scene, LIGHT_PRESETS.ashfall).create();
    expect(rts.map((r) => r.depth).every((d) => d > 3 && d < 4)).toBe(true);
  });

  it('redraws only when something changed', () => {
    const { scene } = makeScene();
    const layer = new BattleLightLayer(scene, LIGHT_PRESETS.ashfall).create();
    const start = { ...layer.stats };
    for (let i = 0; i < 10; i++) scene.events.emit('update', i * 16);
    expect(layer.stats).toEqual(start);
    scene.playerUnits[0].graphic.x += 32; // a unit moved
    scene.events.emit('update', 200);
    expect(layer.stats.unitRedraws).toBe(start.unitRedraws + 1);
    expect(layer.stats.staticRedraws).toBe(start.staticRedraws);
    scene.grid.terrainRevision += 1; // a cell changed
    scene.events.emit('update', 216);
    expect(layer.stats.staticRedraws).toBe(start.staticRedraws + 1);
    layer.destroy();
  });

  it('only your units and allies carry light; dead, hidden and enemy units do not', () => {
    const { scene, unit } = makeScene();
    scene.npcUnits = [unit('npc', 1, 1)];
    scene.playerUnits.push(unit('player', 1, 0, { currentHP: 0 }));
    scene.playerUnits.push(unit('player', 2, 0));
    scene.playerUnits.at(-1).graphic.visible = false;
    const layer = new BattleLightLayer(scene, LIGHT_PRESETS.ashfall).create();
    expect(layer._litUnits().map((l) => l.kind)).toEqual(['player', 'ally']);
    layer.destroy();
  });

  it('the Entity bleeds unlight only in presets that define it', () => {
    const { scene, unit } = makeScene();
    scene.enemyUnits.push(unit('enemy', 1, 1, { isEntity: true }));
    const ash = new BattleLightLayer(scene, LIGHT_PRESETS.ashfall).create();
    expect(ash._litUnits().some((l) => l.kind === 'entity')).toBe(false);
    ash.destroy();
    const deep = new BattleLightLayer(scene, LIGHT_PRESETS.deep).create();
    expect(deep._litUnits().some((l) => l.kind === 'entity')).toBe(true);
    deep.destroy();
  });

  it('fogged emitters stay dark and refresh when fog visibility changes', () => {
    const { scene } = makeScene({ fog: true });
    const layer = new BattleLightLayer(scene, LIGHT_PRESETS.ashfall).create();
    expect(layer._emitters).toHaveLength(0); // the lava cell (1,0) is fogged
    scene.grid.visibleSet = new Set(['0,0', '1,0']);
    scene.events.emit('update', 16);
    expect(layer._emitters).toHaveLength(1);
    layer.destroy();
  });

  it('a torch flickers without redrawing the light, and only when enabled', () => {
    const { scene, flames } = makeScene({ layout: WALLED });
    const layer = new BattleLightLayer(scene, { ...LIGHT_PRESETS.hall, flicker: true }).create();
    expect(flames.length).toBeGreaterThan(0);
    const before = { ...layer.stats };
    scene.events.emit('update', 1000);
    const lit = flames[0].alpha;
    scene.events.emit('update', 1300);
    expect(flames[0].alpha).not.toBe(lit);
    expect(layer.stats).toEqual(before);
    layer.setOptions({ flicker: false });
    const live = flames.filter((f) => !f.destroyed);
    const held = live[0].alpha;
    scene.events.emit('update', 1900);
    expect(live[0].alpha).toBe(held);
    layer.destroy();
    expect(flames.every((f) => f.destroyed)).toBe(true);
  });

  it('every hour lays one map-sized picture over the map, the low sun included', () => {
    const sky = [
      [1.4, 1.1, 0.8],
      [1, 0.9, 0.8],
      [1, 0.9, 0.8],
      [0.6, 0.7, 0.8],
    ];
    for (const preset of Object.values(LIGHT_PRESETS)) {
      const { scene, rts, slopes } = makeScene();
      const layer = new BattleLightLayer(scene, { ...preset, sky }).create();
      expect(rts).toHaveLength(1);
      expect(slopes).toHaveLength(1);
      expect(slopes[0].destroyed).toBe(true);
      // The sun's corner is brighter than the far one, in the order Phaser fills a gradient.
      const [near, , , far] = slopes[0].corners;
      expect(near >> 16).toBeGreaterThan(far >> 16);
      layer.destroy();
    }
  });

  it('destroy releases objects, the cached texture and the update listener', () => {
    const { scene, rts, textures } = makeScene();
    const layer = new BattleLightLayer(scene, LIGHT_PRESETS.deep).create();
    const key = layer.staticKey;
    expect(textures.has(key)).toBe(true);
    layer.destroy();
    expect(rts.every((r) => r.destroyed)).toBe(true);
    expect(textures.has(key)).toBe(false);
    expect(scene.events.listeners.update.size).toBe(0);
  });

  it('rebuilds itself when the battle replaces its grid', () => {
    const { scene, rts } = makeScene();
    const layer = new BattleLightLayer(scene, LIGHT_PRESETS.ashfall).create();
    const firstObjects = rts.length;
    scene.grid = { ...scene.grid, cols: 4, visibleSet: new Set(), getTerrainAt: () => null };
    scene.events.emit('update', 16);
    expect(rts.length).toBe(firstObjects * 2);
    expect(rts.slice(0, firstObjects).every((r) => r.destroyed)).toBe(true);
    expect(scene.events.listeners.update.size).toBe(1);
    layer.destroy();
  });

  it('is a no-op without a grid or render textures (headless)', () => {
    const layer = new BattleLightLayer({ grid: null }, {}).create();
    expect(layer.light).toBeNull();
    expect(layer.objects).toEqual([]);
    expect(() => layer.update(0)).not.toThrow();
    expect(() => layer.destroy()).not.toThrow();
  });
});

// What the screen shows: the blend is light x paint + paint x light, both 0..1, and the
// texture holds half the light.
const shown = (paint, light) => {
  const stored = storedLight(light);
  return [16, 8, 0].map((shift, k) =>
    Math.min(255, Math.round((2 * paint[k] * ((stored >> shift) & 255)) / 255)),
  );
};

describe('light on the painted ground', () => {
  const warm = 0xffb064;

  it('daylight leaves the paint as it is', () => {
    expect(shown([120, 90, 40], [1, 1, 1])).toEqual([120, 90, 40]);
  });

  it('black stays black under a lamp, at dawn and at night: light never lays a haze', () => {
    for (const light of [lampLight(warm, 0.3), [1.38, 1.06, 1.16], ambientLight(0.7, 0x2a4188)])
      expect(shown([0, 0, 0], light)).toEqual([0, 0, 0]);
  });

  it('a lamp warms the ground: brighter in its own hue, never bluer', () => {
    const [r, g, b] = lampLight(warm, 0.3);
    expect(r).toBeGreaterThan(1.3);
    expect(g).toBeGreaterThan(1);
    expect(b).toBeLessThan(1.1);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it('a light and a shade keep their distance: contrast is a ratio the hour does not change', () => {
    const night = ambientLight(0.5, 0x404080);
    const lit = shown([200, 200, 200], night);
    const dark = shown([50, 50, 50], night);
    for (let k = 0; k < 3; k += 1) expect(lit[k] / dark[k]).toBeCloseTo(4, 0);
  });

  it('light tops out at twice the paint', () => {
    expect(storedLight([9, 2, 0])).toBe(0xffff00);
  });
});

describe('the fade from lit to dark', () => {
  /** How much of a lamp is left at `t` of its reach, read off the picture stamped for it. */
  const painted = () => {
    const { scene, textures } = makeScene();
    ensureGlowTexture(scene);
    const { stops } = textures.get(GLOW_KEY);
    return (t) => {
      const i = stops.findIndex(([at]) => at >= t);
      if (i <= 0) return stops[0][1];
      const [[a, va], [b, vb]] = [stops[i - 1], stops[i]];
      return va + ((vb - va) * (t - a)) / (b - a);
    };
  };

  it('a pool of light thins out to nothing, with no rim where it ends', () => {
    const left = painted();
    expect(left(0)).toBe(1);
    expect(left(1)).toBe(0);
    // The last tenth of the reach is where an eye finds the edge of a pool.
    expect(left(0.9)).toBeLessThan(0.05);
  });

  it('it fades all the way, with no flat middle and no sudden drop', () => {
    const left = painted();
    for (let t = 0.1; t < 0.95; t += 0.1) {
      const drop = left(t) - left(t + 0.1);
      expect(drop).toBeGreaterThan(0);
      expect(drop).toBeLessThan(0.16);
    }
  });

  it('no lamp is more than twice as bright as the dark around it', () => {
    const brightness = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    for (const [name, p] of Object.entries(LIGHT_PRESETS)) {
      const dark = brightness(ambientLight(p.darkness, p.color));
      const lit = brightness(lampLight(p.unitLight, p.glowStrength));
      expect([name, lit / dark < 2]).toEqual([name, true]);
    }
  });
});

describe('lightBlendMode', () => {
  it('adds twice-multiply to a WebGL renderer once, and falls back to multiply without one', () => {
    const calls = [];
    const renderer = {
      gl: { DST_COLOR: 774, SRC_COLOR: 768, FUNC_ADD: 32774 },
      addBlendMode: (...args) => calls.push(args) + 28,
    };
    const scene = { sys: { game: { renderer } } };
    expect(lightBlendMode(scene)).toBe(29);
    expect(lightBlendMode(scene)).toBe(29);
    expect(calls).toEqual([[[774, 768], 32774]]);
    expect(lightBlendMode({})).toBe(2);
  });

  it('a cast shadow is drawn last, over the lamps, as strongly as asked, and only when there', () => {
    const { scene, rts, textures } = makeScene();
    const drawn = [];
    scene.make.image = ({ key }) => {
      const image = { key };
      for (const name of ['setOrigin', 'setDisplaySize', 'setTint']) image[name] = () => image;
      image.setAlpha = (a) => ((image.alpha = a), image);
      image.destroy = () => {};
      return image;
    };
    const cast = { key: 'his-shadow', strength: 0.4 };
    const layer = new BattleLightLayer(scene, { ...LIGHT_PRESETS.moonlit, cast }).create();
    const target = rts[0];
    target.draw = (image) => drawn.push([image.key, image.alpha]);
    layer.setOptions({ cast });
    expect(drawn.some(([key]) => key === 'his-shadow')).toBe(false); // no such texture yet
    textures.set('his-shadow', {});
    drawn.length = 0;
    layer.setOptions({ cast });
    expect(drawn.at(-1)).toEqual(['his-shadow', 0.4]);
    expect(drawn.length).toBeGreaterThan(1); // the lamp under it
    drawn.length = 0;
    layer.setOptions({ cast: null });
    expect(drawn.some(([key]) => key === 'his-shadow')).toBe(false);
    layer.destroy();
  });
});
