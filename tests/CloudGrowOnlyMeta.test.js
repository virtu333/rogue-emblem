// A login keeps one copy's economy whole (the newer save's), but what only grows is a union:
// the milestones (rung unlocks, NG+'s gate, the best Heat on each rung) and the deeds seen.
//
// Ways this can fail: the newer copy drops a milestone or deed only the other one has, in
// either direction; the union brings the other copy's currency along; a login that finds
// nothing new rewrites the save.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', {
  value: store,
  writable: true,
});
const mocked = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../src/cloud/supabaseClient.js', () => ({ supabase: { from: mocked.from } }));
vi.mock('../src/utils/startupTelemetry.js', () => ({ markStartup: vi.fn() }));

import { fetchAllToLocalStorage } from '../src/cloud/CloudSync.js';
import { cloudConflictKey, resolveCloudSaveConflict } from '../src/engine/CloudSaveConflict.js';
import { ownedOutfitKey } from '../src/engine/LordOutfits.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { bestHeatOn } from '../src/engine/Omens.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { loadGameData } from './testData.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const data = loadGameData();
const KEY = getMetaKey(1);
const open = () => new MetaProgressionManager(data.metaUpgrades, KEY);
const saved = () => JSON.parse(store.getItem(KEY));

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
    store.setItem(KEY, JSON.stringify({ ...before, totalValor: 130, savedAt: Date.now() + 5000 }));
    await login(after);
    const meta = open();
    expect(meta.totalValor).toBe(130);
    expect(bestHeatOn(meta.milestones, 'lunatic')).toBe(5);
    expect(meta.deedsEarned).toEqual(['kingslayer']);
  });

  it('two copies that agree: the save is not rewritten', async () => {
    const { after } = beforeAndAfterTheWin();
    const raw = store.getItem(KEY);
    await login(after);
    expect(store.getItem(KEY)).toBe(raw);
  });
});

// One slot's meta can exist twice in three places: at a login, on the "Choose save version"
// screen and in two tabs. Each keeps one copy's economy whole and must lose nothing the other
// copy learned (engine/MetaSaveFields.js).
//
// Ways this can fail: a place drops a fact only the other copy holds; it mixes the two
// economies; the kept copy's later last run is replaced by an older one.
describe('two copies of a save, wherever they meet', () => {
  /** `kept` has the newer economy and last run; `other` the older ones and facts of its own. */
  function twoCopies() {
    const base = { savedAt: Date.now() - 50_000, runsStarted: 4, runsCompleted: 3 };
    const other = {
      ...base,
      totalValor: 900,
      totalSupply: 900,
      purchasedUpgrades: { deploy_limit: 2, [ownedOutfitKey('ashen_crown')]: 1 },
      lordOutfitsWorn: { Edric: 'ashen_crown' },
      runsStarted: 9,
      runsCompleted: 8,
      milestones: ['beatLunatic'],
      bestRoads: { normal: 4, dusk: 1.2 },
      placesWalked: { wendhall: [3, 'r1', 1], drownlow: [1, 'r1', 0] },
      deedsEarned: ['kingslayer'],
      seenDialogueKeys: ['old_line'],
      hintState: { seen: ['a_hint'], updatedAt: 5 },
      settledRunIds: ['paid_there'],
      storyFlags: {
        bossSlain: { 'The Emperor': 2, Warchief: 1 },
        lordFalls: { Sera: 3 },
        lossStreak: 4,
        lastRun: { result: 'defeat', act: 'act1', endedAt: 100 },
        linesPlayed: ['l1'],
      },
    };
    const kept = {
      ...base,
      totalValor: 130,
      totalSupply: 7,
      purchasedUpgrades: {},
      milestones: ['beatAct1'],
      bestRoads: { normal: 1.5, dusk: 2.4 },
      placesWalked: { wendhall: [1, 'r2', 2] },
      settledRunIds: ['paid_here'],
      storyFlags: {
        bossSlain: { Warchief: 5 },
        lossStreak: 0,
        lastRun: { result: 'victory', act: 'act4', endedAt: 200 },
        linesPlayed: ['l2'],
      },
    };
    return { kept, other };
  }

  function expectSettled(meta) {
    // The kept copy's economy and receipts, whole.
    expect([meta.totalValor, meta.totalSupply]).toEqual([130, 7]);
    expect(meta.purchasedUpgrades).toEqual({});
    expect(meta.lordOutfitsWorn).toEqual({}); // bought with the other copy's Valor
    expect(meta.settledRunIds).toEqual(['paid_here']);
    // Every fact of both.
    expect([meta.runsStarted, meta.runsCompleted]).toEqual([9, 8]);
    expect([...meta.milestones].sort()).toEqual(['beatAct1', 'beatLunatic']);
    expect(meta.deedsEarned).toEqual(['kingslayer']);
    expect(meta.bestRoads).toEqual({ normal: 4, dusk: 2.4 });
    // Of each place the fuller count, and every talk either copy heard.
    expect(meta.placesWalked).toEqual({ wendhall: [3, 'r1', 2], drownlow: [1, 'r1', 0] });
    expect(meta.seenDialogueKeys).toEqual(['old_line']);
    expect(meta.hintState.seen).toEqual(['a_hint']);
    expect(meta.storyFlags.bossSlain).toEqual({ 'The Emperor': 2, Warchief: 5 });
    expect(meta.storyFlags.lordFalls).toEqual({ Sera: 3 });
    expect([...meta.storyFlags.linesPlayed].sort()).toEqual(['l1', 'l2']);
    // The last run is the later one, with its own streak.
    expect(meta.storyFlags.lastRun.result).toBe('victory');
    expect(meta.storyFlags.lossStreak).toBe(0);
  }

  it('a login keeping the cloud copy', async () => {
    const { kept, other } = twoCopies();
    store.setItem(KEY, JSON.stringify(other));
    await login({ ...kept, savedAt: Date.now() });
    expectSettled(open());
  });

  it('a login keeping this device', async () => {
    const { kept, other } = twoCopies();
    store.setItem(KEY, JSON.stringify({ ...kept, savedAt: Date.now() }));
    await login(other);
    expectSettled(open());
  });

  it.each(['local', 'cloud'])('"Choose save version", keeping the %s copy', (choice) => {
    const { kept, other } = twoCopies();
    const run = (name) => ({ roster: [{ name }], savedAt: 1 });
    store.setItem(
      cloudConflictKey(1),
      JSON.stringify({
        localRun: run('Edric'),
        cloudRun: run('Sera'),
        localMeta: choice === 'local' ? kept : other,
        cloudMeta: choice === 'cloud' ? kept : other,
      }),
    );
    expect(resolveCloudSaveConflict(1, choice).ok).toBe(true);
    expectSettled(open());
  });

  it('two tabs: the older one takes in the newer write before it saves', () => {
    const { kept, other } = twoCopies();
    store.setItem(KEY, JSON.stringify(other));
    const stale = open();
    store.setItem(KEY, JSON.stringify({ ...kept, savedAt: Date.now() + 5000 }));
    stale.rememberDifficulty('hard');
    expectSettled(open());
  });
});
