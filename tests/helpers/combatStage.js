// A recording stand-in for the battle scene and its sprites (no Phaser): waits and tweens
// settle at once and are kept in order, and every object made is kept in `created`.
import { vi } from 'vitest';

export function makeObject(kind, x = 0, y = 0) {
  const o = {
    kind,
    x,
    y,
    scaleX: 1,
    scaleY: 1,
    alpha: 1,
    depth: 0,
    visible: true,
    active: true,
    scene: {},
    tint: null,
    isTinted: false,
    anims: { isPlaying: false, timeScale: 1 },
    destroyed: false,
  };
  const chain = (name, fn) => {
    o[name] = vi.fn((...args) => {
      fn?.(...args);
      return o;
    });
  };
  chain('setDepth', (d) => (o.depth = d));
  chain('setBlendMode');
  chain('setRotation');
  chain('setScale');
  chain('setOrigin');
  chain('setFlipX');
  chain('setFrame', (f) => (o.frame = { name: f }));
  chain('setAlpha', (a) => (o.alpha = a));
  chain('setVisible', (v) => (o.visible = v));
  chain('setPosition', (px, py) => {
    o.x = px;
    o.y = py;
  });
  chain('setDisplaySize');
  chain('setTint', (c) => {
    o.tint = c;
    o.isTinted = true;
  });
  chain('setTintFill', (c) => {
    o.tint = c;
    o.isTinted = true;
  });
  chain('clearTint', () => {
    o.tint = null;
    o.isTinted = false;
  });
  chain('play', () => (o.anims.isPlaying = true));
  o.once = vi.fn();
  o.destroy = vi.fn(() => {
    o.destroyed = true;
    o.active = false;
    o.scene = undefined;
  });
  return o;
}

export function makeScene({ speed = 'normal', reduced = false, quality = 'high' } = {}) {
  const labels = [];
  const created = [];
  const tweens = [];
  const timers = [];
  const scene = {
    labels,
    created,
    tweenLog: tweens,
    registry: { get: (k) => (k === 'settings' ? { getBattleSpeed: () => speed } : null) },
    _reduceMotion: () => reduced,
    _effectsQuality: () => quality,
    sys: { isActive: () => true },
    turnManager: { turnNumber: 3 },
    grid: {
      getTerrainAt: () => ({ name: 'Plain' }),
      gridToPixel: (c, r) => ({ x: c * 32 + 16, y: r * 32 + 16 }),
    },
    cameras: { main: { width: 640, height: 480, zoom: 1, setZoom: vi.fn() } },
    textures: { exists: (k) => k === 'fx_atlas' },
    anims: { exists: () => false, create: vi.fn() },
    events: { on: vi.fn(), off: vi.fn() },
    time: {
      now: 0,
      delayedCall: vi.fn((ms, cb) => {
        const t = { ms, cb, remove: vi.fn(() => (t.removed = true)) };
        timers.push(t);
        return t;
      }),
    },
    tweens: {
      add: vi.fn((cfg) => {
        const t = { cfg, remove: vi.fn(() => (t.removed = true)) };
        tweens.push(t);
        return t;
      }),
      killTweensOf: vi.fn(),
    },
    add: {
      sprite: vi.fn((x, y) => {
        const o = makeObject('sprite', x, y);
        created.push(o);
        return o;
      }),
      image: vi.fn((x, y) => {
        const o = makeObject('image', x, y);
        created.push(o);
        return o;
      }),
    },
    _awaitSceneDelay: vi.fn(async (ms, { label } = {}) => {
      labels.push(label);
    }),
    _awaitSceneTween: vi.fn(async (cfg, { label } = {}) => {
      labels.push(label);
      const targets = Array.isArray(cfg.targets) ? cfg.targets : [cfg.targets];
      for (const t of targets)
        for (const k of ['x', 'y', 'alpha', 'u', 'p']) if (k in cfg) t[k] = cfg[k];
      cfg.onUpdate?.();
      cfg.onComplete?.();
    }),
  };
  return scene;
}

export function unit(name, faction, col, row) {
  const g = makeObject('unit', col * 32 + 16, row * 32 + 16);
  g.texture = { key: 'u', has: () => false };
  g.frame = { name: 'idle0' };
  g.displayHeight = 64;
  return { name, battleEntityId: name, faction, col, row, graphic: g, weapon: null };
}
