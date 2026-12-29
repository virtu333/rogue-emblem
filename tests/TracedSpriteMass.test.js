import { describe, it, expect } from 'vitest';
import rigs from '../src/art/spriteRig/rigs.json';
import { traceId } from '../tools/art/sprite-trace/lib/pipeline.mjs';
import { ROSTER } from '../tools/art/sprite-trace/roster.mjs';
import { DENSITY, KINDS, fitScale } from '../tools/art/sprite-trace/lib/place.mjs';
import { EXACT, EXACT_MASS } from '../tools/art/sprite-trace/lib/trace.mjs';
import { BODY_EXCLUDE } from '../tools/art/sprite-trace/lib/slots.mjs';

// The map sprites' size budget (tools/art/sprite-trace/lib/place.mjs KINDS `mass`), traced
// from the real reference art: the broad designs that drew far more of the board than
// others of their kind at the same height (owner review, 2026-10-27: the Great Knight)
// now cover no more than their kind's budget, while dragons keep their looming size.

const D = DENSITY;

/** Traced px of body (weapons excluded), the measure the budget caps. */
function bodyArea(sprite) {
  let n = 0;
  for (let i = 0; i < sprite.w * sprite.h; i++)
    if (sprite.slot[i] && !BODY_EXCLUDE.has(sprite.slot[i])) n++;
  return n;
}

/** The scale the height rule alone gives (no budget), from the trace's own measures. */
function heightRuleScale(t) {
  const { prep, seg, sprite } = t;
  const { w, h } = seg;
  const asp = sprite.meta.aspect;
  let bx0 = Infinity,
    by0 = Infinity,
    bx1 = -1,
    by1 = -1,
    fx0 = Infinity,
    fy0 = Infinity,
    fx1 = -1,
    fy1 = -1;
  for (let p = 0; p < w * h; p++) {
    if (!prep.fill[p]) continue;
    const x = p % w,
      y = (p / w) | 0;
    fx0 = Math.min(fx0, x);
    fx1 = Math.max(fx1, x);
    fy0 = Math.min(fy0, y);
    fy1 = Math.max(fy1, y);
    if (BODY_EXCLUDE.has(prep.fill[p])) continue;
    bx0 = Math.min(bx0, x);
    bx1 = Math.max(bx1, x);
    by0 = Math.min(by0, y);
    by1 = Math.max(by1, y);
  }
  return fitScale((by1 - by0 + 1) * asp, fx1 - fx0 + 1, (fy1 - fy0 + 1) * asp, sprite.meta.kind, D);
}

// the reduction rounds the fill and keeps some of the drawing's own outline, so a capped
// figure lands near, not on, it; a drawing kept pixel for pixel may stand a little over
const SLACK = 1.2;
const budget = (kind, exact = false) => KINDS[kind].mass * D * D * (exact ? EXACT_MASS : SLACK);

/** Standing at the height rule: scaled to it, or kept 1:1 because it was close enough. */
function expectHeightRule(t) {
  const rule = heightRuleScale(t);
  const { scale } = t.sprite.meta;
  if (scale === 1) {
    expect(rule).toBeGreaterThanOrEqual(EXACT[0] - 0.03);
    expect(rule).toBeLessThanOrEqual(EXACT[1] + 0.03);
  } else expect(Math.abs(scale / rule - 1)).toBeLessThan(0.03); // (a row of outline)
}

describe('map sprites keep to their kind’s size budget', () => {
  // every armoured rider, foot knight and flyer design the battlefield shows
  const ids = Object.keys(ROSTER.sources).filter(
    (id) =>
      ['mounted', 'heavy', 'flyer'].includes(ROSTER.sources[id].kind) &&
      ROSTER.sources[id].mass !== false &&
      /_(a|b|e)$/.test(id),
  );

  it('covers the broad designs that stood out', () => {
    for (const id of ['great_knight_a', 'great_knight_b', 'great_knight_e', 'dark_knight_a'])
      expect(ids).toContain(id);
    expect(ids).toContain('knight_e');
  });

  it.each(ids)('%s covers no more than its kind allows', async (id) => {
    const t = await traceId(id, { density: D });
    const { kind, scale } = t.sprite.meta;
    expect(bodyArea(t.sprite)).toBeLessThanOrEqual(budget(kind, scale === 1));
  });

  it('leaves a slight design at the height rule (the Paladin)', async () => {
    for (const id of ['paladin_a', 'paladin_e', 'knight_a']) {
      expectHeightRule(await traceId(id, { density: D }));
    }
  });

  it('shrinks the Great Knight below the height rule', async () => {
    const t = await traceId('great_knight_b', { density: D });
    expect(t.sprite.meta.scale).toBeLessThan(heightRuleScale(t) * 0.9);
  });

  it('lets the dragons loom (no budget)', async () => {
    for (const id of ['dragon_e', 'dragon_lord_e']) {
      expect(ROSTER.sources[id].mass).toBe(false);
      const t = await traceId(id, { density: D });
      expectHeightRule(t);
      expect(bodyArea(t.sprite)).toBeGreaterThan(budget('mounted'));
    }
  });
});

// Owner review, 2026-12-29: the Archmage stood a head over the infantry round him, a promoted
// outfit over its fellow riders, and the Myrmidons a head under.
describe('map sprites stand as tall as others of their kind', () => {
  // px of the 128 px cell from the crown to the soles, a raised weapon left out
  const TALL = { infantry: 67, mage: 59, heavy: 70, mounted: 73, flyer: 65, crouch: 55, boss: 71 };

  it('within an eighth, every shipped figure', () => {
    const off = rigs.bodies
      .map(({ source, body: [top, , soles] }) => {
        const usual = TALL[ROSTER.sources[source].kind];
        return [source, soles - top, usual];
      })
      .filter(([, tall, usual]) => usual && (tall / usual < 0.87 || tall / usual > 1.12));
    expect(off).toEqual([]);
  });
});
