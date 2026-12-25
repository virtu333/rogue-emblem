import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { getRunKey, getMetaKey } from '../src/engine/SlotManager.js';
const mocks = vi.hoisted(() => ({ from: vi.fn(), report: vi.fn() }));
vi.mock('../src/cloud/supabaseClient.js', () => ({ supabase: { from: mocks.from } }));
vi.mock('../src/utils/errorReporter.js', () => ({ reportAsyncError: mocks.report }));
vi.mock('../src/utils/startupTelemetry.js', () => ({ markStartup: vi.fn() }));
import {
  backupAllLocalSlots,
  getCloudSyncStatus,
  __resetCloudSyncStatusForTests,
} from '../src/cloud/CloudSync.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
let store, writes;
beforeEach(() => {
  store = createFakeStorage();
  writes = [];
  vi.stubGlobal('localStorage', store);
  mocks.from.mockReset();
  mocks.report.mockReset();
  __resetCloudSyncStatusForTests();
  store.setItem(getRunKey(1), JSON.stringify({ gold: 91, savedAt: 20 }));
  store.setItem(getMetaKey(1), JSON.stringify({ totalValor: 7, savedAt: 20 }));
});
afterEach(() => vi.unstubAllGlobals());
function api(table, { fail = false, remote = null, wait = null } = {}) {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          if (wait) await wait;
          return { data: remote ? { data: { 1: remote }, updated_at: 'now' } : null, error: null };
        },
      }),
    }),
    insert: async (payload) => {
      writes.push({ table, payload });
      return { error: fail ? new Error('network failed') : null };
    },
  };
}
describe('the achievements of a deleted slot', () => {
  // The device's own copy is all that holds them once their slot is gone, and logout clears it.
  const earned = { v: 1, earned: { first_blood: { at: 5 } } };
  it('are backed up in a remaining slot before logout clears the device copy', async () => {
    store.setItem('emblem_rogue_achievements', JSON.stringify(earned));
    mocks.from.mockImplementation((t) => api(t));
    expect((await backupAllLocalSlots('u')).ok).toBe(true);
    const pushed = writes.find((w) => w.table === 'meta_progression').payload.data['1'];
    expect(pushed.achievements.earned).toEqual({ first_blood: { at: 5 } });
    expect(pushed.totalValor).toBe(7);
    expect(pushed.savedAt).toBeGreaterThan(20); // a new write: the freshness guard lets it by
  });
  it('already in the slot: the slot is backed up exactly as it is', async () => {
    const meta = { totalValor: 7, savedAt: 20, achievements: earned };
    store.setItem(getMetaKey(1), JSON.stringify(meta));
    store.setItem('emblem_rogue_achievements', JSON.stringify(earned));
    mocks.from.mockImplementation((t) => api(t));
    expect((await backupAllLocalSlots('u')).ok).toBe(true);
    expect(JSON.parse(store.getItem(getMetaKey(1)))).toEqual(meta);
  });
});
describe('durable local-save backup batch', () => {
  it('requires success for every captured run and metadata payload', async () => {
    mocks.from.mockImplementation((t) => api(t));
    expect((await backupAllLocalSlots('u')).ok).toBe(true);
    expect(writes).toHaveLength(2);
    expect(writes.find((w) => w.table === 'run_saves').payload.data['1'].gold).toBe(91);
    expect(store.getItem(getRunKey(1))).not.toBeNull();
  });
  it('does not mistake an ordinary write failure for success when auth status stays ok', async () => {
    mocks.from.mockImplementation((t) => api(t, { fail: t === 'run_saves' }));
    expect((await backupAllLocalSlots('u')).ok).toBe(false);
    expect(getCloudSyncStatus().mode).toBe('ok');
    expect(JSON.parse(store.getItem(getRunKey(1))).gold).toBe(91);
  });
  it('rejects remote-newer conflicts instead of claiming a backup exists', async () => {
    mocks.from.mockImplementation((t) =>
      api(t, { remote: t === 'run_saves' ? { gold: 3, savedAt: 99 } : null }),
    );
    expect((await backupAllLocalSlots('u')).ok).toBe(false);
    expect(writes.some((w) => w.table === 'run_saves')).toBe(false);
  });
  it('times out without deleting local data and a subsequent successful retry can confirm', async () => {
    let release;
    const wait = new Promise((r) => (release = r));
    mocks.from.mockImplementation((t) => api(t, { wait }));
    expect((await backupAllLocalSlots('u', { timeoutMs: 5 })).ok).toBe(false);
    expect(store.getItem(getRunKey(1))).not.toBeNull();
    release();
    mocks.from.mockImplementation((t) => api(t));
    expect((await backupAllLocalSlots('u')).ok).toBe(true);
  });
  it('refuses to clear a local version changed while its older snapshot was uploading', async () => {
    let release;
    const wait = new Promise((resolve) => {
      release = resolve;
    });
    mocks.from.mockImplementation((table) => api(table, { wait }));
    const backup = backupAllLocalSlots('u');
    store.setItem(getRunKey(1), JSON.stringify({ gold: 111, savedAt: 21 }));
    release();
    expect((await backup).ok).toBe(false);
    expect(JSON.parse(store.getItem(getRunKey(1))).gold).toBe(111);
  });
  it('does not schedule a partial batch when any local JSON is unreadable', async () => {
    store.setItem(getRunKey(2), '{broken');
    expect((await backupAllLocalSlots('u')).ok).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
