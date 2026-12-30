// The backdrop says whether a painting really reached its canvas (art/keyart/keyArtBackdrop.js,
// `onPaint`): what stands in for a picture that failed depends on it.
//   1. a painter that can't be made, or that throws at its first frame or a later one, is
//      reported and breaks nothing else (the throw once left the page as an uncaught error,
//      with the layer marked ready);
//   2. a painter that works is reported once its frame is drawn, and again after a turn.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountKeyArtBackdrop } from '../src/art/keyart/keyArtBackdrop.js';
import { installFakeDom } from './helpers/fakeDom.js';

let host;
beforeEach(() => {
  vi.useFakeTimers();
  const { doc } = installFakeDom(vi);
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag) =>
    Object.assign(create(tag), { getContext: () => ({ setTransform() {} }) });
  vi.stubGlobal('requestAnimationFrame', (run) => setTimeout(() => run(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  host = doc.createElement('div');
  host.rect = { left: 0, top: 0, width: 390, height: 844 };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(scene, { still = false } = {}) {
  const said = [];
  const backdrop = mountKeyArtBackdrop(host, {
    fit: 'compose',
    reducedMotion: still,
    createScene: () => ({ setReducedMotion() {}, destroy() {}, ...scene() }),
    onPaint: (ok) => said.push(ok),
  });
  return { said, backdrop };
}

it('a painter that fails is reported, at any frame', () => {
  const fails = () => {
    throw new Error('paint');
  };
  for (const scene of [fails, () => ({ render: fails })])
    for (const still of [false, true]) {
      const { said, backdrop } = mount(scene, { still });
      vi.advanceTimersByTime(200);
      expect(said).toEqual([false]);
      expect(host.classList.contains('re-keyart-ready')).toBe(false);
      expect(() => backdrop.refreshMotion()).not.toThrow();
      backdrop.destroy();
    }
  let frames = 0;
  const { said } = mount(() => ({ render: () => ++frames > 3 && fails() }));
  vi.advanceTimersByTime(1000);
  expect(said).toEqual([true, false]);
  expect(frames).toBe(4);
});

it('a painter that works is reported once drawn, and again when the screen is turned', () => {
  const render = vi.fn();
  const { said, backdrop } = mount(() => ({ render }));
  expect(said).toEqual([]);
  vi.advanceTimersByTime(200);
  expect(said).toEqual([true]);
  expect(render).toHaveBeenCalled();
  host.rect = { left: 0, top: 0, width: 844, height: 390 };
  backdrop.resize();
  expect(said).toEqual([true, true]);
});
