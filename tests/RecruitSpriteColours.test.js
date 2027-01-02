// The baked map sprite of a recruit has the hair and skin its portrait shows, read from the
// atlas pixels themselves. The manifest only records what the bake was asked for: from
// 2026-12-26 to 2026-12-29 it said "black hair, brown skin" over sprites that kept the
// drawing's own red hair and pale face, because the recolour took its sample from a hand or a
// breastplate (tools/art/sprite-trace/person-marks.mjs has the faces since).
import { describe, it, expect, beforeAll } from 'vitest';
import sharp from 'sharp';
import { TRACED_MANIFEST } from '../src/ui/TracedSprites.js';
import { PERSON_MARKS } from '../tools/art/sprite-trace/person-marks.mjs';
import { marksAt } from '../tools/art/sprite-trace/lib/figureSize.mjs';
import { traceId } from '../tools/art/sprite-trace/lib/pipeline.mjs';
import { BIBLE_RAMPS } from '../tools/art/sprite-trace/lib/ramps.mjs';
import { rgbToLab, lch } from '../tools/art/sprite-trace/lib/color.mjs';

const RECRUITS = Object.entries(TRACED_MANIFEST.sprites)
  .filter(([, s]) => s.person)
  .map(([key, s]) => ({
    key,
    s,
    source: `${key.split('-')[0]}_${s.person.design}`,
  }));
// hair that may itself be a dark red
const REDDISH = /Copper|Auburn|Chestnut|Plum/;

let pages;
beforeAll(async () => {
  // the faces are marked on the drawings: where they are on the figure at its size on the map
  for (const recruit of RECRUITS) {
    const { point } = await traceId(recruit.source);
    recruit.marks = marksAt(PERSON_MARKS[recruit.source], point, 1);
  }
  pages = await Promise.all(
    TRACED_MANIFEST.pages.map((_, i) =>
      sharp(`assets/sprites/traced/traced-atlas-${i}.webp`)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true }),
    ),
  );
}, 60000);

/** Lab colours of the first idle frame inside a box of the 128 px cell. */
function pixels(s, [x0, y0, x1, y1]) {
  const { data, info } = pages[s.page];
  const out = [];
  for (let y = Math.max(y0, s.oy); y < Math.min(y1, s.oy + s.h); y++)
    for (let x = Math.max(x0, s.ox); x < Math.min(x1, s.ox + s.w); x++) {
      const o = ((s.y + y - s.oy) * info.width + s.x + x - s.ox) * 4;
      if (data[o + 3]) out.push(rgbToLab([data[o], data[o + 1], data[o + 2]]));
    }
  return out;
}

/** Is a colour on a ramp, or between two of its steps? */
function onRamp(lab, name) {
  const steps = BIBLE_RAMPS[name].map(rgbToLab);
  for (let i = 0; i + 1 < steps.length; i++)
    for (let t = 0; t <= 1; t += 0.1) {
      const d = steps[i].map((v, k) => v * (1 - t) + steps[i + 1][k] * t - lab[k]);
      if (Math.hypot(...d) < 6) return true;
    }
  return false;
}
const share = (labs, test) => labs.filter(test).length / labs.length;

describe('a recruit on the map has the hair and skin of their portrait', () => {
  it('every recruit drawing has its face marked, the closed helms excepted', () => {
    const faceless = RECRUITS.filter((r) => !r.marks?.face).map((r) => r.key.split('-')[0]);
    expect([...new Set(faceless)]).toEqual(['general']);
  });

  it('the face is painted in the person’s own skin', () => {
    const wrong = RECRUITS.filter((r) => r.marks.face)
      .map(({ key, s, marks }) => {
        const own = share(pixels(s, marks.face), (l) => l[0] > 18 && onRamp(l, s.person.skin));
        return [key, +own.toFixed(2)];
      })
      .filter(([, own]) => own < 0.14);
    expect(wrong).toEqual([]);
  });

  it('the hair is painted in the person’s own hair colour', () => {
    const wrong = RECRUITS.filter((r) => r.marks.face && !r.marks.hatted && !r.s.person.bald)
      .map(({ key, s, marks: { face } }) => {
        const head = [face[0] - 8, face[1] - 16, face[2] + 8, face[1] + 2];
        const own = share(pixels(s, head), (l) => l[0] > 8 && onRamp(l, s.person.hair));
        return [key, +own.toFixed(2)];
      })
      // under a hood or a wide helmet only a lock or two shows
      .filter(([, own]) => own < 0.04);
    expect(wrong).toEqual([]);
  });

  it('no red strands of the drawing are left in hair that is not red', () => {
    const wrong = RECRUITS.filter(
      (r) => r.marks.face && !r.marks.hatted && !REDDISH.test(r.s.person.hair),
    )
      .map(({ key, s, marks: { face } }) => {
        const around = [face[0] - 26, face[1] - 16, face[2] + 8, face[3] + 10];
        const red = pixels(s, around).filter((l) => {
          const [L, c, h] = lch(l);
          return L > 8 && c > 16 && (h > 330 || h < 32);
        });
        return [key, red.length];
      })
      // a few outline pixels of a lip or a sash
      .filter(([, red]) => red > 15);
    expect(wrong).toEqual([]);
  });
});
