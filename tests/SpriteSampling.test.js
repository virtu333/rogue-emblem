import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterFor, followSpriteSampling, sampleSprite } from '../src/ui/spriteSampling.js';

const AVERAGE = 0;
const PIXEL = 1;

const source = () => {
  const s = { filter: AVERAGE, sets: 0 };
  s.setFilter = (filter) => {
    s.filter = filter;
    s.sets++;
  };
  return s;
};

/** A battle whose sprites share one atlas page, one of them with attack poses of its own. */
function battle(zoom) {
  const page = source();
  const poses = source();
  const terrain = source();
  const held = {
    'traced-page-0': { source: [page] },
    'traced-lord_edric': { source: [page, poses] },
    'traced-enemy_soldier': { source: [page] },
    terrain: { source: [terrain] },
  };
  const listeners = new Set();
  const scene = {
    game: {},
    cameras: { main: { zoom } },
    textures: { getTextureKeys: () => Object.keys(held), get: (key) => held[key] },
    events: {
      on: (_, listener) => listeners.add(listener),
      off: (_, listener) => listeners.delete(listener),
    },
  };
  return { scene, page, poses, terrain, frame: () => listeners.forEach((f) => f()), listeners };
}

let stop = () => {};
afterEach(() => {
  stop();
  stop = () => {};
  vi.restoreAllMocks();
});

describe('how a map sprite is read', () => {
  it('pixel by pixel while the canvas has one for each of its own, averaged below that', () => {
    expect(filterFor(1)).toBe(PIXEL);
    expect(filterFor(1.6)).toBe(PIXEL);
    expect(filterFor(0.99)).toBe(AVERAGE);
  });

  it('follows the zoom, poses included, and leaves everything else alone', () => {
    const b = battle(1.75);
    stop = followSpriteSampling(b.scene, 2);
    b.frame();
    expect([b.page.filter, b.poses.filter]).toEqual([AVERAGE, AVERAGE]);

    b.scene.cameras.main.zoom = 2;
    b.frame();
    expect([b.page.filter, b.poses.filter]).toEqual([PIXEL, PIXEL]);
    expect(b.terrain.sets).toBe(0);
    // a pose cut now joins in, and nothing is set again until the choice changes
    const late = source();
    sampleSprite(late);
    expect(late.filter).toBe(PIXEL);
    b.frame();
    b.frame();
    expect(b.page.sets).toBe(1);
  });

  it('averages again for the screens after the battle', () => {
    const b = battle(2);
    const end = followSpriteSampling(b.scene, 2);
    expect(b.page.filter).toBe(PIXEL);
    end();
    expect(b.page.filter).toBe(AVERAGE);
    expect(b.listeners.size).toBe(0);
    const later = source();
    sampleSprite(later);
    expect(later.filter).toBe(AVERAGE);
  });
});
