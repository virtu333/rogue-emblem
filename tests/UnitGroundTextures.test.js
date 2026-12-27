// The pictures drawn under the units (shadows, reflections) live in the game's texture
// manager, which outlives a battle: what a battle makes there, it takes away again.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UnitReflections } from '../src/ui/UnitReflections.js';
import { UnitShadows } from '../src/ui/UnitShadows.js';
import { PixelCanvas } from './helpers/pixelCanvas.js';

let previousDocument;
beforeEach(() => {
  previousDocument = globalThis.document;
  globalThis.document = { createElement: () => new PixelCanvas() };
});
afterEach(() => {
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
});

/** The game's texture manager, shared by every battle; `traced` is an art texture in it. */
function textureManager() {
  const map = new Map([['traced', {}]]);
  return {
    map,
    exists: (key) => map.has(key),
    remove: (key) => map.delete(key),
    createCanvas(key, width, height) {
      const canvas = new PixelCanvas(width, height);
      const texture = { getContext: () => canvas.getContext(), refresh() {}, setFilter() {} };
      map.set(key, texture);
      return texture;
    },
  };
}

/** One battle on that manager: a unit standing still, then turning round. */
function battle(Controller, textures) {
  const picture = new PixelCanvas(16, 16);
  for (let y = 4; y < 14; y++) for (let x = 5; x < 11; x++) picture.pixels()[y * 16 + x] = ~0;
  const graphic = {
    scene: {},
    type: 'Image',
    visible: true,
    alpha: 1,
    x: 48,
    y: 48,
    originX: 0.5,
    originY: 0.5,
    displayWidth: 32,
    displayHeight: 32,
    flipX: false,
    frame: {
      name: 'idle1',
      texture: { key: 'traced' },
      source: { image: picture },
      cutX: 0,
      cutY: 0,
      cutWidth: 16,
      cutHeight: 16,
      realWidth: 16,
      realHeight: 16,
    },
  };
  const image = (key) => {
    const img = { scene: {}, visible: true, texture: { key }, width: 16 };
    for (const name of ['setOrigin', 'setDepth', 'setScale', 'setPosition', 'setAlpha', 'setCrop'])
      img[name] = () => img;
    img.setVisible = () => img;
    img.setTexture = (k) => ((img.texture.key = k), img);
    img.destroy = () => (img.scene = null);
    return img;
  };
  let shutdown;
  const scene = {
    textures,
    playerUnits: [{ graphic }],
    events: { on() {}, off() {}, once: (_name, fn) => (shutdown = fn) },
    grid: { offsetX: 0, offsetY: 0, getTerrainAt: () => ({ name: 'Floor' }) },
    add: { image: (_x, _y, key) => image(key) },
  };
  const controller = new Controller(scene);
  controller.update(0);
  graphic.flipX = true;
  controller.update(1000);
  controller.update(2000);
  return { controller, shutdown: () => shutdown() };
}

describe.each([
  ['UnitShadows', UnitShadows],
  ['UnitReflections', UnitReflections],
])('%s textures', (_name, Controller) => {
  it('are freed when the battle ends, and only its own', () => {
    const textures = textureManager();
    for (let i = 0; i < 3; i++) {
      const { controller, shutdown } = battle(Controller, textures);
      expect(controller.failed).toBe(false);
      expect(textures.map.size).toBe(3); // the art, and this unit facing each way
      shutdown();
      expect([...textures.map.keys()]).toEqual(['traced']);
    }
  });
});
