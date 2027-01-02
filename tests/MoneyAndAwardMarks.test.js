// What stands for money, an award or the Eclipse's sun is told apart at a glance (Dave,
// 2027-01-02: "Why do achievements have similar icons to the valor and supply?"): each is its
// own picture, and the same thing has the same picture on every screen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fakeDom.js';
import { achievementMedal } from '../src/ui/AchievementsTab.js';
import { goldPurse } from '../src/ui/goldPurse.js';
import { purse } from '../src/ui/purse.js';
import { purseBlock } from '../src/ui/runSummaryView.js';

beforeEach(() => installFakeDom(vi));
afterEach(() => vi.unstubAllGlobals());

const pictures = (el) =>
  el
    .querySelectorAll('svg')
    .map((svg) => svg.getAttribute('class').match(/mg-(?!glyph)[a-z]+/i)[0]);

describe('the marks of money and awards', () => {
  it('an achievement is a cup in every metal, and a secret is a question', () => {
    for (const tier of ['bronze', 'silver', 'gold', 'blacksun'])
      expect(pictures(achievementMedal(tier)), tier).toEqual(['mg-cup']);
    const secret = achievementMedal('gold', { hidden: true });
    expect(pictures(secret)).toEqual([]);
    expect(secret.textContent).toBe('?');
  });

  it("the run's end pays in the pictures Home Base keeps its purse in", () => {
    const coins = [
      { key: 'valor', label: 'Valor', value: '+700' },
      { key: 'supply', label: 'Supply', value: '+700' },
    ];
    const end = purseBlock({ purse: { heading: 'Carried home', coins } }, [], true);
    const meta = { totalValor: 700, totalSupply: 700 };
    const home = [purse(meta, 'valor'), purse(meta, 'supply')];
    expect(pictures(end)).toEqual(['mg-valor', 'mg-supply']);
    expect(home.flatMap(pictures)).toEqual(pictures(end));
  });

  it("the run's gold is stacked coins and a number, read out as gold", () => {
    const gold = goldPurse();
    gold.show({ gold: 12200, runSeed: 'marks' });
    expect(pictures(gold.el)).toEqual(['mg-coins']);
    expect(gold.el.textContent).toBe('12,200 gold');
  });
});
