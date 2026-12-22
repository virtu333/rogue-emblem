// The act's country under the route map (src/art/loom/loomCountry.js): code-drawn charts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COUNTRY_IDS,
  COUNTRY_LUMA_MAX,
  countryId,
  paintCountry,
} from '../src/art/loom/loomCountry.js';
import { drawLoomWeave } from '../src/art/loom/loomThreads.js';
import { PALETTE, pack } from '../src/art/keyart/plateKit.js';
import { buildLoomModel, layoutLoom } from '../src/ui/loomModel.js';
import { ACT_SEQUENCE } from '../src/utils/constants.js';

const PACKED = new Set(Object.values(PALETTE).flatMap((ramp) => ramp.map(pack)));
const BOXES = [
  { width: 195, height: 330, axis: 'vertical' },
  { width: 300, height: 170, axis: 'horizontal' },
];
const bytes = (raster) => Buffer.from(raster.px.buffer);
const luma = (p) => 0.299 * (p & 255) + 0.587 * ((p >> 8) & 255) + 0.114 * ((p >> 16) & 255);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('loom country', () => {
  it('every act has a chart of its own; anything else walks the Border Marches', () => {
    for (const act of [...ACT_SEQUENCE, 'secretAct']) expect(countryId(act), act).toBe(act);
    for (const act of ['prologue', 'nope', null, undefined]) expect(countryId(act)).toBe('act1');
    const charts = COUNTRY_IDS.map((actId) =>
      bytes(paintCountry({ actId, ...BOXES[0], seed: 3 })).toString('base64'),
    );
    expect(new Set(charts).size).toBe(COUNTRY_IDS.length);
  });

  it('is the same picture for the same act, box and seed, and never draws Math.random', () => {
    const random = vi.spyOn(Math, 'random');
    for (const actId of COUNTRY_IDS)
      for (const box of BOXES) {
        const a = bytes(paintCountry({ actId, ...box, seed: 7 }));
        expect(a.equals(bytes(paintCountry({ actId, ...box, seed: 7 }))), actId).toBe(true);
        expect(a.equals(bytes(paintCountry({ actId, ...box, seed: 8 }))), actId).toBe(false);
      }
    expect(random).not.toHaveBeenCalled();
  });

  it('fills its box from the shared ramps and stays dim enough to read threads over', () => {
    for (const actId of COUNTRY_IDS)
      for (const box of BOXES) {
        const { w, h, px } = paintCountry({ actId, ...box, seed: 3 });
        expect([w, h]).toEqual([box.width, box.height]);
        let bright = 0;
        let sum = 0;
        for (const p of px) {
          if (!PACKED.has(p)) throw new Error(`${actId}: colour ${p.toString(16)} off the ramps`);
          sum += luma(p);
          if (luma(p) > COUNTRY_LUMA_MAX) bright++;
        }
        // Only window lights and embers: a pixel here and there.
        expect(bright / px.length, actId).toBeLessThan(0.002);
        expect(sum / px.length, actId).toBeLessThan(40);
      }
  });
});

describe('the country under the weave', () => {
  const nodes = [
    { id: 'a', row: 0, col: 2, type: 'battle', edges: ['b'], completed: true },
    { id: 'b', row: 1, col: 2, type: 'battle', edges: ['c'] },
    { id: 'c', row: 2, col: 2, type: 'boss', edges: [] },
  ].map((n) => ({ ...n, battleParams: { objective: 'rout' } }));

  // Every canvas (the weave's and any it bakes) is a recording stub.
  function weave(actId, createCanvas) {
    const images = [];
    let threads = 0;
    const ctx = new Proxy(
      {},
      {
        get(target, key) {
          if (key in target) return target[key];
          if (key === 'drawImage') return (img, ...rest) => images.push([img, ...rest]);
          if (key === 'stroke') return () => threads++;
          if (String(key).startsWith('create')) return () => ({ addColorStop() {} });
          return () => {};
        },
      },
    );
    vi.stubGlobal('document', { createElement: () => createCanvas() });
    const model = buildLoomModel({
      nodes,
      startNodeId: 'a',
      availableIds: ['b'],
      currentId: 'a',
    });
    const layout = layoutLoom({
      rows: model.rows,
      width: 390,
      height: 600,
      medal: 36,
      axis: 'vertical',
    });
    const positions = new Map(nodes.map((n) => [n.id, layout.pos(n.row, n.col)]));
    layout.positions = positions;
    drawLoomWeave(ctx, { model, layout, positions, seed: 1, fontReady: false, actId });
    return { images, threads, layout };
  }
  const canvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
      fillRect() {},
    }),
  });

  it('is laid over the whole map when the act is named, and not otherwise', () => {
    const named = weave('act2', canvas);
    const plain = weave(null, canvas);
    expect(named.images.length).toBe(plain.images.length + 1);
    const [, x, y, w, h] = named.images[0];
    expect([x, y]).toEqual([0, 0]);
    expect(w).toBeGreaterThanOrEqual(named.layout.innerW);
    expect(h).toBeGreaterThanOrEqual(named.layout.innerH ?? named.layout.height);
  });

  it('a chart that cannot be baked leaves the threads drawn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const whole = weave(null, canvas);
    let baked = 0;
    // The chart is the first canvas made; the weave's own dithers come after it.
    const broken = weave('act4', () =>
      baked++ === 0
        ? {
            getContext() {
              throw new Error('no canvas');
            },
          }
        : canvas(),
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(broken.threads).toBe(whole.threads);
    expect(broken.threads).toBeGreaterThan(0);
  });
});
