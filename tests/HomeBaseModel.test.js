// Home Base's words and places (src/ui/homeBaseModel.js), read against the real lords.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { campView, lordCard, reachOf } from '../src/ui/homeBaseModel.js';

const { lords, metaUpgrades } = loadGameData();
const ALL = lords.map((l) => l.name);
const PAIR = { commander: 'Edric', partner: 'Sera' };
const metOnly =
  (...names) =>
  (name) =>
    ['Edric', 'Sera', ...names].includes(name);
const lordNamed = (name) => lords.find((l) => l.name === name);
const cardFor = (name, over = {}) =>
  lordCard({
    lord: lordNamed(name),
    lords,
    selection: PAIR,
    tier: 0,
    meta: { upgradesData: metaUpgrades },
    isMet: () => true,
    ...over,
  });

describe('campView', () => {
  it('stands every lord once, whoever is met and whoever is chosen', () => {
    for (let n = 0; n <= ALL.length; n += 1) {
      const view = campView(lords, PAIR, metOnly(...ALL.slice(0, n)));
      const everyone = [...view.pair, ...view.spares, ...view.unmet];
      expect(everyone.map((p) => p.lord.name).sort()).toEqual([...ALL].sort());
    }
  });

  it('never puts two people on one spot, or anyone outside the plate', () => {
    for (let n = 0; n <= ALL.length; n += 1) {
      const view = campView(lords, PAIR, metOnly(...ALL.slice(0, n)));
      const spots = [...view.pair, ...view.spares, ...view.unmet];
      for (const { x, y } of spots) {
        expect(x).toBeGreaterThan(4);
        expect(x).toBeLessThan(96);
        expect(y).toBeGreaterThan(50); // on the ground, never in the sky
        expect(y).toBeLessThan(96);
      }
      // The people are wide enough apart, across or in depth, for a finger to tell them apart.
      const people = [...view.pair, ...view.spares];
      people.forEach((a, i) => {
        for (const b of people.slice(i + 1))
          expect(Math.abs(a.x - b.x) >= 14 || Math.abs(a.y - b.y) >= 20).toBe(true);
      });
    }
  });

  it('puts the commander left of the partner, whoever they are', () => {
    const view = campView(lords, { commander: 'Voss', partner: 'Edric' }, () => true);
    expect(view.pair.map((p) => [p.lord.name, p.role])).toEqual([
      ['Voss', 'commander'],
      ['Edric', 'partner'],
    ]);
    expect(view.pair[0].x).toBeLessThan(view.pair[1].x);
  });
});

describe('reachOf', () => {
  it('reads tiles out of a rule only when the rule is about tiles', () => {
    expect(reachOf('Allies within 2 tiles +10 Hit, +5 Avoid')).toBe(2);
    expect(reachOf('Adjacent allies take 1 less damage')).toBe(1);
    expect(reachOf('+4 STR/DEF when below 50% HP')).toBe(null);
  });

  it('draws the reach of every lord whose skill names one', () => {
    for (const lord of lords) {
      const { skill } = cardFor(lord.name);
      expect(skill.name).not.toBe('');
      expect(skill.rule).not.toBe('');
      expect(skill.reach != null).toBe(/tiles?\b|^adjacent/i.test(skill.rule));
    }
  });
});

describe('lordCard', () => {
  it('says each lord in a line that fits a phone', () => {
    for (const { name } of lords) {
      const card = cardFor(name);
      expect(card.line.length).toBeLessThanOrEqual(30);
      expect(card.gear).toMatch(/^[A-Z][a-z]+(, [A-Z][a-z]+)* · Move \d+$/);
    }
  });

  it('compares numbers only once this save chooses who leads', () => {
    expect(cardFor('Voss').stats).toBe(null);
    const voss = cardFor('Voss', { tier: 1 });
    expect(voss.against).toBe('Edric');
    const [mine, theirs] = [lordNamed('Voss').baseStats, lordNamed('Edric').baseStats];
    for (const { key, value, delta } of voss.stats) {
      expect(value).toBe(mine[key]);
      expect(theirs[key] + delta).toBe(mine[key]);
    }
    const edric = cardFor('Edric', { tier: 1 });
    expect(edric.against).toBe(null);
    expect(edric.stats.every((s) => s.delta === null)).toBe(true);
  });

  it('offers a place only to a lord who may take it, and names the upgrade that would', () => {
    const places = (name, tier) => {
      const { lead, join, locked } = cardFor(name, { tier });
      return { lead, join, locked: locked?.split(',')[0] ?? null };
    };
    expect(places('Edric', 0)).toEqual({ lead: false, join: false, locked: null });
    expect(places('Sera', 0)).toEqual({ lead: false, join: false, locked: null });
    expect(places('Voss', 0)).toEqual({ lead: false, join: false, locked: 'Banner of Command' });
    expect(places('Sera', 1)).toEqual({ lead: true, join: false, locked: null });
    expect(places('Voss', 1)).toEqual({ lead: true, join: false, locked: 'Chosen Companions' });
    expect(places('Voss', 2)).toEqual({ lead: true, join: true, locked: null });
    expect(places('Edric', 2)).toEqual({ lead: false, join: false, locked: null });
  });
});
