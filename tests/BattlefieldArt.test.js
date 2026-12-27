import { describe, it, expect, vi } from 'vitest';
import {
  BattlefieldTerrainPainting,
  registerBattlefieldTerrainRenderer,
  getBattlefieldTerrainRenderer,
  setDefaultBattlefieldTerrainRenderer,
  terrainRendererFromCanvasFunction,
  terrainPresentationSeed,
  displayCellSize,
  paintBattlefieldTerrain,
  weatheredTerrainRenderer,
} from '../src/ui/BattlefieldArt.js';
import { PixelCanvas } from './helpers/pixelCanvas.js';
import { proceduralTerrainRenderer } from '../src/ui/proceduralTerrainRenderer.js';

function makeTile(key = 'terrain_plain') {
  const tile = {
    scene: {},
    texture: { key },
    frame: { name: '__BASE' },
    setTexture: vi.fn((k, f) => {
      tile.texture = { key: k };
      tile.frame = { name: f ?? '__BASE' };
      return tile;
    }),
    setDisplaySize: vi.fn(() => tile),
  };
  return tile;
}

function makeGrid() {
  const listeners = new Set();
  const grid = {
    cols: 3,
    rows: 2,
    biome: null,
    terrainData: [{ name: 'Plain' }, { name: 'Wall' }],
    mapLayout: [
      [0, 0, 1],
      [0, 1, 0],
    ],
    tiles: null,
    addTerrainListener: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    listeners,
  };
  grid.tiles = grid.mapLayout.map((row) => row.map(() => makeTile()));
  return grid;
}

function makeScene(grid) {
  const textures = new Map();
  return {
    grid,
    textures: {
      exists: (k) => textures.has(k),
      remove: (k) => textures.delete(k),
      addCanvas: (k, canvas) => {
        const frames = {};
        const tex = {
          canvas,
          frames,
          add: vi.fn((name, src, x, y, w, h) => (frames[name] = { x, y, w, h })),
          refresh: vi.fn(),
        };
        textures.set(k, tex);
        return tex;
      },
      map: textures,
    },
  };
}

function stubRenderer({ cells = false } = {}) {
  const fakeCanvas = {
    width: 144,
    height: 96,
    getContext: () => ({ clearRect() {}, drawImage() {} }),
  };
  return {
    id: 'stub',
    cellSize: 48,
    prepare: vi.fn(() => Promise.resolve({ atlas: true })),
    render: vi.fn(() => ({ canvas: fakeCanvas, painted: () => true })),
    ...(cells ? { renderCells: vi.fn() } : {}),
  };
}

describe('BattlefieldArt renderer seam', () => {
  it('ships the procedural renderer as the default, weathered on request', () => {
    expect(getBattlefieldTerrainRenderer()).toBe(proceduralTerrainRenderer);
    expect(getBattlefieldTerrainRenderer('missing')).toBe(proceduralTerrainRenderer);
    expect(getBattlefieldTerrainRenderer('weathered')).toBe(weatheredTerrainRenderer);
  });

  it('adapts a pure (input) => canvas renderer and can make it the default', () => {
    const fn = vi.fn(() => ({ width: 1, height: 1 }));
    const renderer = registerBattlefieldTerrainRenderer(
      terrainRendererFromCanvasFunction('procedural-test', fn),
    );
    expect(getBattlefieldTerrainRenderer('procedural-test')).toBe(renderer);
    const input = { mapLayout: [[0]], terrainData: [], biome: null, seed: 1, cols: 1, rows: 1 };
    const out = renderer.render(null, input);
    expect(fn).toHaveBeenCalledWith(input);
    expect(out.painted(0, 0)).toBe(true);
    setDefaultBattlefieldTerrainRenderer('procedural-test');
    expect(getBattlefieldTerrainRenderer()).toBe(renderer);
    setDefaultBattlefieldTerrainRenderer('procedural');
    expect(() => setDefaultBattlefieldTerrainRenderer('nope')).toThrow();
    expect(() => registerBattlefieldTerrainRenderer({ id: 'x' })).toThrow();
  });

  it('presentation seed is deterministic and never touches Math.random', () => {
    const random = vi.spyOn(Math, 'random');
    const a = terrainPresentationSeed(
      [
        [0, 1],
        [2, 3],
      ],
      'tundra',
    );
    const b = terrainPresentationSeed(
      [
        [0, 1],
        [2, 3],
      ],
      'tundra',
    );
    const c = terrainPresentationSeed(
      [
        [0, 1],
        [2, 4],
      ],
      'tundra',
    );
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('desktop (fixed camera) displays one texel per world pixel; phones keep 48', () => {
    expect(displayCellSize(48, { zoomable: false })).toBe(32);
    expect(displayCellSize(48, { zoomable: true })).toBe(48);
  });

  it('returns null where it cannot paint (no DOM / no tiles)', () => {
    expect(paintBattlefieldTerrain({}, null)).toBeNull();
  });
});

describe('BattlefieldTerrainPainting', () => {
  it('cuts one frame per cell and applies it to every tile, then restores on destroy', async () => {
    const grid = makeGrid();
    const scene = makeScene(grid);
    const renderer = stubRenderer();
    const painting = new BattlefieldTerrainPainting(scene, grid, renderer, { zoomable: true });
    await painting.start().ready;
    expect(painting.painted).toBe(true);
    const tex = scene.textures.map.get(painting.key);
    expect(Object.keys(tex.frames)).toHaveLength(6);
    expect(tex.frames['2,1']).toEqual({ x: 96, y: 48, w: 48, h: 48 });
    for (const [r, row] of grid.tiles.entries())
      for (const [c, tile] of row.entries()) {
        expect(tile.texture.key).toBe(painting.key);
        expect(tile.frame.name).toBe(`${c},${r}`);
      }
    painting.destroy();
    expect(grid.tiles.flat().every((t) => t.texture.key === 'terrain_plain')).toBe(true);
    expect(scene.textures.map.has(painting.key)).toBe(false);
    expect(grid.listeners.size).toBe(0);
  });

  it('a rebuilt tile gets its frame at once; neighbours repaint once per burst', async () => {
    const grid = makeGrid();
    const scene = makeScene(grid);
    const renderer = stubRenderer({ cells: true });
    const painting = new BattlefieldTerrainPainting(scene, grid, renderer, { zoomable: true });
    await painting.start().ready;
    // Grid.setTerrainAt replaced two tiles in one call stack (e.g. a checkpoint restore).
    grid.tiles[0][0] = makeTile('terrain_wall');
    grid.tiles[1][2] = makeTile('terrain_wall');
    for (const fn of grid.listeners) {
      fn(0, 0);
      fn(2, 1);
    }
    expect(grid.tiles[0][0].texture.key).toBe(painting.key);
    expect(grid.tiles[1][2].texture.key).toBe(painting.key);
    expect(renderer.renderCells).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(renderer.renderCells).toHaveBeenCalledTimes(1);
    const cells = renderer.renderCells.mock.calls[0][3];
    expect(cells).toHaveLength(6); // the 3x2 map: both 3x3 neighbourhoods, deduplicated
    expect(scene.textures.map.get(painting.key).refresh).toHaveBeenCalledTimes(1);
    painting.destroy();
  });

  it('whole-map renderers re-render on change', async () => {
    const grid = makeGrid();
    const scene = makeScene(grid);
    const renderer = stubRenderer();
    const painting = new BattlefieldTerrainPainting(scene, grid, renderer, { zoomable: true });
    await painting.start().ready;
    for (const fn of grid.listeners) fn(1, 1);
    await Promise.resolve();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    painting.destroy();
  });

  it('ignores a late load after teardown or a rebuilt grid', async () => {
    const grid = makeGrid();
    const scene = makeScene(grid);
    const painting = new BattlefieldTerrainPainting(scene, grid, stubRenderer(), {
      zoomable: true,
    });
    painting.start();
    scene.grid = makeGrid();
    expect(await painting.ready).toBe(false);
    expect(grid.tiles.flat().every((t) => t.texture.key === 'terrain_plain')).toBe(true);
  });

  it('a failing renderer leaves the classic tiles and reports once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const grid = makeGrid();
    const scene = makeScene(grid);
    const renderer = { ...stubRenderer(), prepare: () => Promise.reject(new Error('404')) };
    const painting = new BattlefieldTerrainPainting(scene, grid, renderer, { zoomable: true });
    expect(await painting.start().ready).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(grid.tiles.flat().every((t) => t.texture.key === 'terrain_plain')).toBe(true);
    warn.mockRestore();
  });

  it('ballista containers paint the ground child and hide the engine overlay', async () => {
    const grid = makeGrid();
    const ground = makeTile('terrain_floor');
    const overlay = { visible: true, setVisible: vi.fn((v) => (overlay.visible = v)), scene: {} };
    grid.tiles[0][1] = { list: [ground, overlay] };
    const scene = makeScene(grid);
    const painting = new BattlefieldTerrainPainting(scene, grid, stubRenderer(), {
      zoomable: true,
    });
    await painting.start().ready;
    expect(ground.texture.key).toBe(painting.key);
    expect(overlay.visible).toBe(false);
    painting.destroy();
    expect(ground.texture.key).toBe('terrain_floor');
    expect(overlay.visible).toBe(true);
  });
});

describe('moving water and the settings', () => {
  /** A painted 3x2 board with a few glinting pixels, and settings the pause menu can change. */
  async function river(initial = {}) {
    const listeners = new Set();
    const values = { reduceMotion: false, effects: 'high', atmosphere: 'full', ...initial };
    const settings = {
      getReduceMotion: () => values.reduceMotion,
      getEffectsQuality: () => values.effects,
      getAtmosphere: () => values.atmosphere,
      onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
      set: (key, value) => {
        values[key] = value;
        for (const fn of [...listeners]) fn();
      },
      listeners,
    };
    const grid = { ...makeGrid(), gridToPixel: (c, r) => ({ x: c * 32 + 16, y: r * 32 + 16 }) };
    const scene = makeScene(grid);
    const timers = new Set();
    scene.registry = { get: () => settings };
    scene.time = {
      now: 0,
      addEvent: (event) => {
        const timer = { event, remove: () => timers.delete(timer) };
        timers.add(timer);
        return timer;
      },
    };
    const images = new Set();
    scene.add = {
      image: () => {
        const image = { scene: {} };
        for (const k of ['setOrigin', 'setDisplaySize', 'setDepth']) image[k] = () => image;
        image.destroy = () => images.delete(image);
        images.add(image);
        return image;
      },
    };
    const renderer = stubRenderer();
    const anim = new Uint8Array(24);
    anim[5] = anim[6] = 1;
    const plain = () => new Uint8Array(24);
    renderer.render = () => ({
      canvas: { width: 144, height: 96, getContext: () => ({ clearRect() {}, drawImage() {} }) },
      painted: () => true,
      terrain: { state: { W: 6, H: 4, anim, mat: plain(), owner: plain(), idx: plain() } },
    });
    const painting = new BattlefieldTerrainPainting(scene, grid, renderer, { zoomable: true });
    await painting.start().ready;
    return { painting, settings, timers, images, scene };
  }

  function withCanvas(run) {
    return async () => {
      const saved = { document: globalThis.document, ImageData: globalThis.ImageData };
      globalThis.document = { createElement: () => new PixelCanvas() };
      globalThis.ImageData = class {
        constructor(width, height) {
          Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) });
        }
      };
      try {
        await run();
      } finally {
        for (const [k, v] of Object.entries(saved))
          if (v === undefined) delete globalThis[k];
          else globalThis[k] = v;
      }
    };
  }

  it.each([
    ['Reduce motion', 'reduceMotion', true, false],
    ['Low effects', 'effects', 'low', 'high'],
    ['Atmosphere off', 'atmosphere', 'off', 'full'],
  ])('%s stills it in the middle of a battle, and it moves again after', (_name, key, on, off) =>
    withCanvas(async () => {
      const { painting, settings, timers, images, scene } = await river();
      expect([timers.size, images.size]).toEqual([1, 1]);
      settings.set(key, on);
      expect([timers.size, images.size]).toEqual([0, 0]);
      expect([...scene.textures.map.keys()]).toEqual([painting.key]);
      settings.set(key, off);
      settings.set(key, off); // a second change never starts a second one
      expect([timers.size, images.size]).toEqual([1, 1]);
      painting.destroy();
      expect([timers.size, images.size, settings.listeners.size]).toEqual([0, 0, 0]);
    })(),
  );

  it(
    'starts when a battle that opened still is set moving',
    withCanvas(async () => {
      const { settings, timers } = await river({ reduceMotion: true });
      expect(timers.size).toBe(0);
      settings.set('reduceMotion', false);
      expect(timers.size).toBe(1);
    }),
  );
});

describe('async (off-thread) renderers', () => {
  function asyncRenderer() {
    const base = stubRenderer({ cells: true });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    return {
      ...base,
      id: 'stub-async',
      renderAsync: vi.fn(async (_res, _input, { signal } = {}) => {
        await gate;
        if (signal?.aborted) {
          const e = new Error('aborted');
          e.name = 'AbortError';
          throw e;
        }
        return { canvas: base.render.getMockImplementation()().canvas, painted: () => true };
      }),
      dispose: vi.fn(),
      release: () => release(),
    };
  }

  it('paints from renderAsync, then catches up on terrain changed while it ran', async () => {
    const grid = makeGrid();
    const scene = makeScene(grid);
    const renderer = asyncRenderer();
    const painting = new BattlefieldTerrainPainting(scene, grid, renderer, { zoomable: true });
    painting.start();
    await Promise.resolve();
    expect(painting.painted).toBe(false); // classic tiles stay until the paint lands
    renderer.release();
    expect(await painting.ready).toBe(true);
    expect(renderer.render).not.toHaveBeenCalled();
    expect(renderer.renderAsync).toHaveBeenCalledTimes(1);
    // The layout diff runs once on arrival (empty dirty list: the renderer diffs itself).
    expect(renderer.renderCells).toHaveBeenCalledTimes(1);
    expect(renderer.renderCells.mock.calls[0][3]).toEqual([]);
    painting.destroy();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });

  it('shutdown during the paint aborts it and never touches the tiles', async () => {
    const grid = makeGrid();
    const scene = makeScene(grid);
    const renderer = asyncRenderer();
    const painting = new BattlefieldTerrainPainting(scene, grid, renderer, { zoomable: true });
    painting.start();
    await Promise.resolve();
    painting.destroy();
    renderer.release();
    expect(await painting.ready).toBe(false);
    expect(grid.tiles.flat().every((t) => t.texture.key === 'terrain_plain')).toBe(true);
    expect(scene.textures.map.size).toBe(0);
  });

  it('the procedural renderer plugs into the seam with an off-thread paint path', () => {
    expect(proceduralTerrainRenderer.id).toBe('procedural');
    expect(proceduralTerrainRenderer.cellSize).toBe(48);
    expect(typeof proceduralTerrainRenderer.renderAsync).toBe('function');
    expect(typeof proceduralTerrainRenderer.renderCells).toBe('function');
    // Nothing painted yet: no rects, no throw; dispose tolerates empty results.
    expect(proceduralTerrainRenderer.renderCells(null, {}, null, [], null)).toEqual([]);
    expect(() => proceduralTerrainRenderer.dispose(null)).not.toThrow();
  });
});
