import { describe, it, expect } from 'vitest';
import rigs from '../src/art/spriteRig/rigs.json';
import { traceId } from '../tools/art/sprite-trace/lib/pipeline.mjs';
import { ROSTER } from '../tools/art/sprite-trace/roster.mjs';
import { DENSITY, KINDS, fitScale } from '../tools/art/sprite-trace/lib/place.mjs';
import { EXACT, EXACT_MASS } from '../tools/art/sprite-trace/lib/trace.mjs';
import { HEADS } from '../tools/art/sprite-trace/heads.mjs';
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

  it('leaves a slight design of each kind at the height rule', async () => {
    for (const id of ['bow_knight_b', 'pegasus_knight_a', 'knight_a']) {
      expectHeightRule(await traceId(id, { density: D }));
    }
  });

  it('shrinks the Great Knight below the height rule', async () => {
    const t = await traceId('great_knight_b', { density: D });
    expect(t.sprite.meta.scale).toBeLessThan(heightRuleScale(t) * 0.9);
  });

  it('lets the dragons loom (no budget)', async () => {
    const [dragon, lord] = await Promise.all(
      ['dragon_e', 'dragon_lord_e'].map((id) => traceId(id, { density: D })),
    );
    expectHeightRule(dragon);
    // the height rule left the greater of the two the smaller one
    expect(lord.sprite.meta.scale).toBeGreaterThan(heightRuleScale(lord));
    for (const [id, t] of Object.entries({ dragon_e: dragon, dragon_lord_e: lord })) {
      expect(ROSTER.sources[id].mass).toBe(false);
      expect(bodyArea(t.sprite)).toBeGreaterThan(budget('mounted'));
    }
  });
});

// Owner review, 2026-12-29: the Archmage stood a head over the infantry round him, a promoted
// outfit over its fellow riders, and the Myrmidons a head under. 2027-01-02: "some of our foot
// soldiers, esp voss, seem too big relative to mounted units", then "the mount units could
// probably still be a tad smaller".
describe('map sprites stand as tall as others of their kind', () => {
  // px of the 128 px cell from the crown of the head to the soles: a plume, a banner, a raised
  // wing or weapon is not height
  const TALL = { infantry: 60, mage: 55, heavy: 61, crouch: 49, boss: 66, mounted: 67, flyer: 62 };
  const GROUND = 88;

  /** Every shipped figure whose head is marked: { source: { kind, tall, crown, middle } }. */
  const figures = async () => {
    const all = {};
    for (const { source } of rigs.bodies) {
      const drawing = ROSTER.sources[source].recolourOf ?? source;
      if (!HEADS[drawing]) continue;
      const { sprite, point = (p) => p } = await traceId(drawing, { density: D });
      const [middle, crown] = point(HEADS[drawing]);
      const { kind } = ROSTER.sources[source];
      all[source] = { kind, tall: GROUND - crown, crown, middle, sprite };
    }
    return all;
  };

  it('has the head of every figure marked but the beasts’ and the Iron Guardian’s', () => {
    const without = rigs.bodies
      .map(({ source }) => source)
      .filter((id) => !HEADS[ROSTER.sources[id].recolourOf ?? id]);
    expect(without.sort()).toEqual(['dragon_e', 'dragon_lord_e', 'entity', 'iron_guardian_e']);
  });

  it('within a tenth, every shipped figure', async () => {
    const off = Object.entries(await figures())
      .filter(([, { kind, tall }]) => Math.abs(tall / TALL[kind] - 1) > 0.1)
      .map(([source, { tall }]) => [source, tall]);
    expect(off).toEqual([]);
  }, 60000);

  it('by marks that are on a head: the figure begins about there', async () => {
    const off = Object.entries(await figures()).filter(([, { crown, middle, sprite }]) => {
      const row = (y) => Array.from({ length: 12 }, (_, i) => sprite.at(middle - 6 + i, y));
      return ![-3, -2, -1, 0, 1, 2].some((d) => row(crown + d).filter(Boolean).length >= 3);
    });
    expect(off.map(([source]) => source)).toEqual([]);
  }, 60000);

  it('puts a rider over whoever stands beside them', async () => {
    const all = await figures();
    const mean = (kind) => {
      const of = Object.values(all).filter((f) => f.kind === kind);
      return of.reduce((sum, f) => sum + f.tall, 0) / of.length;
    };
    expect(mean('mounted') / mean('infantry')).toBeGreaterThan(1.1);
    // the tallest of the company on foot, by the riders he stands with
    for (const rider of ['rowan_s', 'rowan_promoted_s'])
      expect(all[rider].tall / all.voss_g.tall).toBeGreaterThan(1.07);
    // no lord on a horse or a pegasus is the largest of the riders
    const tallest = Math.max(...Object.values(all).map((f) => (f.kind === 'flyer' ? f.tall : 0)));
    expect(all.astrid_g.tall).toBeLessThan(tallest);
  }, 60000);
});
