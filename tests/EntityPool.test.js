// The black water drawn round the Entity (src/ui/EntityPool.js). Failure mode: a picture of it is
// taken away while the map still shows it, and the next frame stops the game.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layEntityPool } from '../src/ui/EntityPool.js';

/** A scene with just enough of a texture store to know which pictures exist. */
function makeScene({ reduceMotion = false, body = { isEntity: true } } = {}) {
  const made = new Set();
  const images = [];
  const ticks = [];
  return {
    made,
    images,
    tick: () => ticks.forEach((callback) => callback()),
    _reduceMotion: () => reduceMotion,
    enemyUnits: [{ name: 'The Entity', col: 5, row: 5, currentHP: 100, ...body }],
    grid: {
      gridToPixel: (col, row) => ({ x: col * 32 + 16, y: row * 32 + 16 }),
      pixelToGrid: (x, y) => ({ col: Math.floor(x / 32), row: Math.floor(y / 32) }),
      getTerrainAt: () => ({ name: 'Floor' }),
    },
    textures: {
      exists: (key) => made.has(key),
      remove: (key) => made.delete(key),
      createCanvas: (key) => {
        made.add(key);
        return { getContext: () => ({ putImageData() {} }), refresh() {} };
      },
    },
    add: {
      image: (x, y, key) => {
        const image = {
          x,
          y,
          key,
          active: true,
          setDepth: () => image,
          setDisplaySize: () => image,
          setTexture: (next) => Object.assign(image, { key: next }),
          destroy: () => Object.assign(image, { active: false }),
        };
        images.push(image);
        return image;
      },
    },
    time: {
      addEvent: ({ callback }) => {
        ticks.push(callback);
        return { remove: () => ticks.splice(ticks.indexOf(callback), 1) };
      },
    },
    events: { once() {} },
  };
}

describe('the pool round the Entity', () => {
  vi.stubGlobal('ImageData', class {});
  afterEach(() => vi.restoreAllMocks());

  it('always shows a picture that exists, before and after its eyes go, however often that is said', () => {
    const scene = makeScene();
    const pool = layEntityPool(scene);
    const shown = () => scene.made.has(scene.images[0].key);
    expect(shown()).toBe(true);
    for (const step of [scene.tick, () => pool.goDark(), scene.tick, () => pool.goDark()]) {
      step();
      expect(shown()).toBe(true);
    }
    for (let beat = 0; beat < 4; beat++) {
      scene.tick();
      expect(shown()).toBe(true);
    }
    pool.destroy();
    expect([...scene.made]).toEqual([]);
    expect(scene.images[0].active).toBe(false);
  });

  it('is still under Reduce motion, and draws no battle dice', () => {
    const dice = vi.spyOn(Math, 'random');
    const scene = makeScene({ reduceMotion: true });
    layEntityPool(scene);
    const { key } = scene.images[0];
    scene.tick();
    expect(scene.images[0].key).toBe(key);
    expect(dice).not.toHaveBeenCalled();
  });

  it('is not there in any other battle', () => {
    const scene = makeScene({ body: { isEntity: false } });
    expect(layEntityPool(scene)).toBeNull();
    expect(scene.images).toEqual([]);
  });
});
