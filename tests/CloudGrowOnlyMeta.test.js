// A login keeps one copy's economy whole (the newer save's), but what only grows is a union:
// the milestones (rung unlocks, NG+'s gate, the best Heat on each rung) and the deeds seen.
//
// Ways this can fail: the newer copy drops a milestone or deed only the other one has, in
// either direction; the union brings the other copy's currency along; a login that finds
// nothing new rewrites the save.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
  writable: true,
});
const mocked = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../src/cloud/supabaseClient.js', () => ({ supabase: { from: mocked.from } }));
vi.mock('../src/utils/startupTelemetry.js', () => ({ markStartup: vi.fn() }));

import { fetchAllToLocalStorage } from '../src/cloud/CloudSync.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { bestHeatOn } from '../src/engine/Omens.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const KEY = getMetaKey(1);
const open = () => new MetaProgressionManager(data.metaUpgrades, KEY);
const saved = () => JSON.parse(store.get(KEY));

/** Log in while the cloud holds `cloud` in slot 1. */
async function login(cloud) {
  mocked.from.mockImplementation((table) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: table === 'meta_progression' ? { data: { 1: cloud }, updated_at: 'r' } : null,
          error: null,
        }),
      }),
    }),
  }));
  await fetchAllToLocalStorage('u');
}

/** A slot saved before the win, and the same slot after it. */
function beforeAndAfterTheWin() {
  open().addValor(100);
  const before = saved();
  const meta = open();
  meta.recordMilestone('beatLunatic');
  meta.recordMilestone('heat:lunatic:5');
  meta.recordDeedsEarned(['kingslayer']);
  return { before, after: saved() };
}

beforeEach(() => store.clear());

describe('milestones and deeds at a login', () => {
  it('a newer cloud copy without the win keeps its own currency and never drops the win', async () => {
    const { before } = beforeAndAfterTheWin();
    await login({ ...before, totalValor: 130, savedAt: Date.now() + 5000 });
    const meta = open();
    expect(meta.totalValor).toBe(130);
    expect(meta.hasMilestone('beatLunatic')).toBe(true);
    expect(bestHeatOn(meta.milestones, 'lunatic')).toBe(5);
    expect(meta.deedsEarned).toEqual(['kingslayer']);
  });

  it('a newer local copy takes in the win only the cloud holds, and not its currency', async () => {
    const { before, after } = beforeAndAfterTheWin();
    store.set(KEY, JSON.stringify({ ...before, totalValor: 130, savedAt: Date.now() + 5000 }));
    await login(after);
    const meta = open();
    expect(meta.totalValor).toBe(130);
    expect(bestHeatOn(meta.milestones, 'lunatic')).toBe(5);
    expect(meta.deedsEarned).toEqual(['kingslayer']);
  });

  it('two copies that agree: the save is not rewritten', async () => {
    const { after } = beforeAndAfterTheWin();
    const raw = store.get(KEY);
    await login(after);
    expect(store.get(KEY)).toBe(raw);
  });
});

// How a login settles each key of a slot's meta when the two copies differ. A new saved key
// belongs in this table: anything that only ever grows must be a union, or the older copy's
// share of it is lost without a word.
const LOGIN_RULE = {
  union: [
    'achievements',
    'deedsEarned',
    'lordsMet',
    'milestones',
    'prologue',
    'purchasedUpgrades', // its Compendium keys; the upgrades themselves follow the economy
    'runRecords',
  ],
  newerCopy: [
    'balanceRevision',
    'hintState',
    'lastDifficulty',
    'legacyTierCosts',
    'lordOutfitsWorn', // a choice, checked against the outfits owned on load
    'lordSelection',
    'ngPlus',
    'ngPlusInnateGrowths',
    'retiredUpgradeRefunds',
    'runsCompleted',
    'runsStarted',
    'savedAt',
    'seenDialogueKeys',
    'settledRunIds',
    'skillAssignments',
    'solRefundBasis',
    'storyFlags',
    'totalSupply',
    'totalValor',
  ],
};

it('every saved key has a stated rule for a login', () => {
  open().addValor(1);
  expect(Object.keys(saved()).sort()).toEqual(
    [...LOGIN_RULE.union, ...LOGIN_RULE.newerCopy].sort(),
  );
});
