// meta.prologue (docs/specs/prologue-chapter.md §9): the state and its ledger round-trip
// the slot's meta save, the Home Base grant is paid exactly once across a refresh
// between the grant and the next save, a paid grant already on disk (another tab's
// write) is adopted, never paid again, the state never steps back from complete, and
// runsStarted / runsCompleted never move. The cloud fetch's merge of the record
// (CloudSync.applyMetaSlots) is covered in CloudSync.test.js.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { normalizePrologueState, mergePrologueState } from '../src/engine/MetaSaveFields.js';
import upgradesData from '../data/metaUpgrades.json';
import prologueData from '../data/prologue.json';

const store = {};
const localStorageMock = {
  getItem: vi.fn((key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null)),
  setItem: vi.fn((key, val) => {
    store[key] = String(val);
  }),
  removeItem: vi.fn((key) => {
    delete store[key];
  }),
};
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true });

const KEY = 'emblem_rogue_slot_1_meta';
const GRANT = { valor: 60, supply: 40 };
const saved = () => JSON.parse(store[KEY]);

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  localStorageMock.setItem.mockClear();
});

describe('the record', () => {
  it('starts at none with nothing paid, and normalizes garbage', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    expect(meta.getPrologueState()).toBe('none');
    expect(meta.getPrologue()).toEqual({
      state: 'none',
      grantPaid: false,
      chaptersCompleted: [],
      practised: [],
    });
    expect(
      normalizePrologueState({ state: 'bogus', grantPaid: 'yes', chaptersCompleted: 'p1' }),
    ).toEqual({ state: 'none', grantPaid: false, chaptersCompleted: [], practised: [] });
  });

  it('round-trips the slot save: state, ledger, chapters and practised lessons', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    meta.setPrologueState('in_progress');
    meta.recordPrologueChapter('p1_banner_at_dawn');
    meta.recordProloguePractised(['forecast', 'forecast', 'veteran_kills']);
    expect(saved().prologue).toEqual({
      state: 'in_progress',
      grantPaid: false,
      chaptersCompleted: ['p1_banner_at_dawn'],
      practised: ['forecast', 'veteran_kills'],
    });
    const again = new MetaProgressionManager(upgradesData, KEY);
    expect(again.getPrologue()).toEqual(meta.getPrologue());
    expect(again.hasCompletedPrologueChapter('p1_banner_at_dawn')).toBe(true);
    expect(again.hasCompletedPrologueChapter('p2_old_hands')).toBe(false);
  });

  it('an old save without the field loads as none', () => {
    store[KEY] = JSON.stringify({ totalValor: 10, totalSupply: 5, runsStarted: 2 });
    const meta = new MetaProgressionManager(upgradesData, KEY);
    expect(meta.getPrologueState()).toBe('none');
    expect(meta.runsStarted).toBe(2);
  });

  it('never steps back from complete, and refuses an unknown state', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    meta.completePrologue({ grant: GRANT });
    expect(meta.setPrologueState('skipped')).toMatchObject({ ok: true });
    expect(meta.getPrologueState()).toBe('complete');
    expect(meta.setPrologueState('later')).toEqual({ ok: false });
  });
});

describe('the shipped grant (prologue spec §12: one cheap upgrade of each)', () => {
  // The cheapest first tier in each currency's categories (utils/constants CATEGORY_CURRENCY).
  const cheapest = (categories) =>
    Math.min(
      ...upgradesData
        .filter((u) => categories.includes(u.category))
        .map((u) => (u.costs || [u.cost])[0]),
    );

  it('buys the cheapest Valor upgrade and the cheapest Supply upgrade, never two of either', () => {
    const valor = cheapest(['lord_bonuses', 'starting_equipment', 'starting_skills']);
    const supply = cheapest(['recruit_stats', 'economy', 'capacity']);
    // 2026-10-11: the growth tracks' first tiers fell to 40 Valor / 25 Supply (balance
    // revision 5); the grant kept its 50 / 35.
    expect([valor, supply]).toEqual([40, 25]);
    expect(prologueData.grant).toEqual({ valor: 50, supply: 35 });
    expect(prologueData.grant.valor).toBeGreaterThanOrEqual(valor);
    expect(prologueData.grant.supply).toBeGreaterThanOrEqual(supply);
    expect(prologueData.grant.valor).toBeLessThan(2 * valor);
    expect(prologueData.grant.supply).toBeLessThan(2 * supply);
  });
});

describe('the grant is paid once', () => {
  it('completePrologue pays the grant, marks the ledger and saves in one write', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    localStorageMock.setItem.mockClear();
    const result = meta.completePrologue({
      grant: GRANT,
      chaptersCompleted: ['p1_banner_at_dawn', 'p2_old_hands'],
      practised: ['forecast'],
    });
    expect(result).toEqual({ ok: true, paid: true });
    expect(meta.totalValor).toBe(60);
    expect(meta.totalSupply).toBe(40);
    // One write of the slot's meta (the device's achievements copy is its own key).
    expect(localStorageMock.setItem.mock.calls.filter(([key]) => key === KEY)).toHaveLength(1);
    expect(saved()).toMatchObject({
      totalValor: 60,
      totalSupply: 40,
      runsStarted: 0,
      runsCompleted: 0,
      prologue: {
        state: 'complete',
        grantPaid: true,
        chaptersCompleted: ['p1_banner_at_dawn', 'p2_old_hands'],
        practised: ['forecast'],
      },
    });
  });

  it('a second call (the ending reached again) pays nothing', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    meta.completePrologue({ grant: GRANT });
    expect(meta.completePrologue({ grant: GRANT })).toEqual({ ok: true, paid: false });
    expect(meta.totalValor).toBe(60);
    expect(meta.totalSupply).toBe(40);
  });

  it('a refresh between the grant and the next save finds it paid', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    meta.completePrologue({ grant: GRANT });
    // The page reloads: a new manager reads the slot from disk.
    const reloaded = new MetaProgressionManager(upgradesData, KEY);
    expect(reloaded.getPrologueState()).toBe('complete');
    expect(reloaded.completePrologue({ grant: GRANT })).toEqual({ ok: true, paid: false });
    expect(reloaded.totalValor).toBe(60);
    expect(saved().totalValor).toBe(60);
  });

  it('a payment that cannot be saved is rolled back so a retry pays, never a second call', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    // A refusal that is not a quota (a quota first sheds optional records and retries).
    localStorageMock.setItem.mockImplementationOnce(() => {
      throw new Error('storage refused the write');
    });
    expect(meta.completePrologue({ grant: GRANT })).toEqual({ ok: false, paid: false });
    expect(meta.totalValor).toBe(0);
    expect(meta.getPrologueState()).toBe('none');
    expect(meta.completePrologue({ grant: GRANT })).toEqual({ ok: true, paid: true });
    expect(meta.totalValor).toBe(60);
  });

  it('a paid grant already on disk (another tab) is adopted before paying', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    meta.addValor(5); // this manager has saved once
    const foreign = {
      ...saved(),
      totalValor: 65,
      totalSupply: 40,
      prologue: { state: 'complete', grantPaid: true, chaptersCompleted: [], practised: [] },
      savedAt: saved().savedAt + 10_000,
    };
    store[KEY] = JSON.stringify(foreign);
    expect(meta.completePrologue({ grant: GRANT })).toEqual({ ok: true, paid: false });
    expect(meta.totalValor).toBe(65);
    expect(meta.totalSupply).toBe(40);
    expect(saved().prologue.grantPaid).toBe(true);
  });

  it('runsStarted and runsCompleted never move', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    meta.setPrologueState('in_progress');
    meta.recordPrologueChapter('p1_banner_at_dawn');
    meta.completePrologue({ grant: GRANT });
    expect(meta.runsStarted).toBe(0);
    expect(meta.runsCompleted).toBe(0);
    expect(meta.getRunsStarted()).toBe(0);
  });
});

describe('merging two records', () => {
  it('takes the further state, keeps a paid grant paid and unions the lists', () => {
    expect(
      mergePrologueState(
        { state: 'skipped', grantPaid: false, chaptersCompleted: ['a'], practised: ['x'] },
        { state: 'in_progress', grantPaid: true, chaptersCompleted: ['b'], practised: ['x', 'y'] },
      ),
    ).toEqual({
      state: 'skipped',
      grantPaid: true,
      chaptersCompleted: ['a', 'b'],
      practised: ['x', 'y'],
    });
    expect(mergePrologueState({ state: 'complete' }, null).state).toBe('complete');
  });

  it('a newer foreign payload keeps the local completion, its grant paid into it once', () => {
    const meta = new MetaProgressionManager(upgradesData, KEY);
    meta.completePrologue({ grant: GRANT });
    const foreign = {
      ...saved(),
      totalValor: 500,
      prologue: { state: 'skipped', grantPaid: false, chaptersCompleted: [], practised: [] },
      savedAt: saved().savedAt + 10_000,
    };
    store[KEY] = JSON.stringify(foreign);
    meta.addValor(1); // any change adopts the newer disk copy (its economy whole) first
    expect(meta.getPrologue()).toMatchObject({ state: 'complete', grantPaid: true });
    // The disk economy never held the grant, so it is paid into it once (as the cloud pick
    // does, at the shipped grant).
    expect(meta.totalValor).toBe(500 + prologueData.grant.valor + 1);
    expect(JSON.parse(store[KEY]).prologue.grantPaid).toBe(true);
  });
});
