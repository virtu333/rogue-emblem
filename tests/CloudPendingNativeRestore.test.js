import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocked = vi.hoisted(() => ({ mirror: null }));
vi.mock('../src/utils/nativeSaveMirror.js', async () => ({
  ...(await vi.importActual('../src/utils/nativeSaveMirror.js')),
  nativeCapacitor: () => true,
  getNativeSaveMirror: () => mocked.mirror,
}));
vi.mock('../src/cloud/supabaseClient.js', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'account-a' }, access_token: 'account-a-token' } },
        error: null,
      }),
    },
    from: (table) => ({
      select: () => ({
        eq: () => ({
          setHeader() {
            return this;
          },
          maybeSingle: async () => ({
            data: {
              data:
                table === 'run_saves'
                  ? { 1: { runRecordId: 'cloud-healthy', gold: 731, savedAt: 100 } }
                  : table === 'meta_progression'
                    ? { 1: { totalValor: 347, savedAt: 100 } }
                    : null,
            },
            error: null,
          }),
        }),
      }),
    }),
  },
}));
import {
  NativeSaveMirror,
  planRestore,
  recordFileNames,
  encodeRecord,
  decodeRecord,
} from '../src/utils/nativeSaveMirror.js';
import {
  getMetaKey,
  getRunKey,
  getSlotCloudPendingKey,
  inspectSlot,
} from '../src/engine/SlotManager.js';
import { stampPendingCloudPair } from '../src/engine/CloudPendingRecovery.js';
import {
  fetchAllToLocalStorage,
  __resetCloudSyncStatusForTests,
  __resetCloudSyncQueuesForTests,
} from '../src/cloud/CloudSync.js';
import { createFakeStorage, storageEntries } from './helpers/fakeStorage.js';
let storage, files, mirror;
const META = getMetaKey(1),
  RUN = getRunKey(1),
  PENDING = getSlotCloudPendingKey(1);
const reservation = JSON.stringify({ version: 1, userId: 'account-a', savedAt: 200 });
function diskRecords() {
  const records = new Map();
  for (const raw of files.values()) {
    const record = decodeRecord(raw);
    if (record && (!records.has(record.key) || records.get(record.key).seq < record.seq))
      records.set(record.key, record);
  }
  return records;
}
beforeEach(() => {
  files = new Map();
  storage = createFakeStorage([[PENDING, reservation]]);
  vi.stubGlobal('localStorage', storage);
  __resetCloudSyncStatusForTests();
  __resetCloudSyncQueuesForTests();
  mirror = new NativeSaveMirror({
    storage,
    backend: { write: async (name, raw) => files.set(name, raw) },
  });
  mirror.active = true;
  for (const key of [META, RUN]) {
    const [name] = recordFileNames(key);
    files.set(name, encodeRecord({ key, seq: 10, value: null, deletedSavedAt: 1000 }));
    mirror.records.set(key, { seq: 10, value: null, slot: name, pending: 0, deletedSavedAt: 1000 });
    mirror.stamps.set(key, 1000);
  }
  const [name] = recordFileNames(PENDING);
  files.set(name, encodeRecord({ key: PENDING, seq: 1, value: reservation }));
  mirror.records.set(PENDING, { seq: 1, value: reservation, slot: name, pending: 0 });
  mocked.mirror = mirror;
});
afterEach(() => vi.unstubAllGlobals());
describe('native cloud Free recovery across process kill', () => {
  it('recovered stamps outrank both tombstones and a future live native record', () => {
    mirror.stamps.set(RUN, 5000);
    mirror.records.set(RUN, { value: JSON.stringify({ savedAt: 7000 }), deletedSavedAt: 6000 });
    const pair = stampPendingCloudPair(
      1,
      { runRecordId: 'cloud-healthy', savedAt: 100 },
      { totalValor: 347, savedAt: 100 },
      storage,
      mirror,
      50,
    );
    expect(JSON.parse(pair.find(([key]) => key === RUN)[1]).savedAt).toBe(7001);
    expect(JSON.parse(pair.find(([key]) => key === META)[1]).savedAt).toBe(1001);
  });
  it.each(['reservation wait', 'meta wait'])(
    'preserves a second tab save arriving during %s',
    async (kind) => {
      const durable = mirror.ensureDurable.bind(mirror);
      let release;
      const blocked = new Promise((done) => {
        release = done;
      });
      mirror.ensureDurable = vi.fn(async (key, value) => {
        if (key === (kind === 'reservation wait' ? PENDING : META) && value !== null) await blocked;
        return durable(key, value);
      });
      const fetch = fetchAllToLocalStorage('account-a', { timeoutMs: 50 });
      await vi.waitFor(() =>
        expect(
          mirror.ensureDurable.mock.calls.some(
            ([key]) => key === (kind === 'reservation wait' ? PENDING : META),
          ),
        ).toBe(true),
      );
      const run = '{"runRecordId":"new-local","gold":4242,"savedAt":9999999999999}';
      const meta = '{"totalValor":999,"savedAt":9999999999999}';
      storage.setItem(RUN, run);
      storage.setItem(META, meta);
      release();
      await fetch;
      expect(storage.getItem(RUN)).toBe(run);
      expect(storage.getItem(META)).toBe(meta);
      expect(storage.getItem(PENDING)).toBe(reservation);
      clearTimeout(mirror.timer);
      clearTimeout(mirror.maxTimer);
    },
  );

  it('overlapping native fetches cannot resurrect a retired reservation or reapply the pair', async () => {
    const durable = mirror.ensureDurable.bind(mirror);
    let release;
    const blocked = new Promise((done) => {
      release = done;
    });
    mirror.ensureDurable = vi.fn(async (key, value) => {
      if (key === META) await blocked;
      return durable(key, value);
    });
    const first = fetchAllToLocalStorage('account-a', { timeoutMs: 50 });
    await vi.waitFor(() =>
      expect(mirror.ensureDurable.mock.calls.some(([key]) => key === META)).toBe(true),
    );
    const second = fetchAllToLocalStorage('account-a', { timeoutMs: 50 });
    release();
    await Promise.all([first, second]);
    expect(storage.getItem(PENDING)).toBeNull();
    expect(
      mirror.ensureDurable.mock.calls.filter(([key, value]) => key === PENDING && value !== null),
    ).toHaveLength(1);
    expect(mirror.ensureDurable.mock.calls.filter(([key]) => key === RUN)).toHaveLength(1);
    expect(JSON.parse(storage.getItem(RUN)).gold).toBe(731);
    expect(JSON.parse(storage.getItem(META)).totalValor).toBe(347);
    expect(diskRecords().get(PENDING).value).toBeNull();
    clearTimeout(mirror.timer);
    clearTimeout(mirror.maxTimer);
  });

  it('after process restart, nonempty recovery bytes without an owned-write proof are kept for explicit release', async () => {
    const run = '{"runRecordId":"recovered-or-live","gold":4242}';
    const meta = '{"totalValor":999}';
    storage.setItem(RUN, run);
    storage.setItem(META, meta);
    __resetCloudSyncQueuesForTests();
    await fetchAllToLocalStorage('account-a', { timeoutMs: 50 });
    expect(storage.getItem(PENDING)).toBe(reservation);
    expect(storage.getItem(RUN)).toBe(run);
    expect(storage.getItem(META)).toBe(meta);
  });

  it('a device-only release during native acknowledgement is not undone by the stale fetch', async () => {
    let release;
    mirror.ensureDurable = vi.fn(
      () =>
        new Promise((done) => {
          release = done;
        }),
    );
    const fetch = fetchAllToLocalStorage('account-a', { timeoutMs: 50 });
    await vi.waitFor(() => expect(mirror.ensureDurable).toHaveBeenCalled());
    storage.removeItem(PENDING);
    release(false);
    await fetch;
    expect(storage.getItem(PENDING)).toBeNull();
    expect(storage.getItem(RUN)).toBeNull();
    expect(storage.getItem(META)).toBeNull();
  });

  it.each(['reservation', 'meta', 'run', 'retirement', 'success'])(
    'preserves a playable pair or its reservation when disk acknowledgement %s fails',
    async (failure) => {
      const durable = mirror.ensureDurable.bind(mirror);
      mirror.ensureDurable = vi.fn(async (key, value) => {
        if (
          (failure === 'reservation' && key === PENDING && value !== null) ||
          (failure === 'meta' && key === META) ||
          (failure === 'run' && key === RUN) ||
          (failure === 'retirement' && key === PENDING && value === null)
        )
          return false;
        return durable(key, value);
      });
      await fetchAllToLocalStorage('account-a', { timeoutMs: 50 });
      const native = diskRecords();
      const intact = planRestore({
        local: new Map(Object.entries(storageEntries(storage))),
        sentinelPresent: true,
        records: native,
      });
      expect(intact.remove).not.toContain(RUN);
      expect(intact.remove).not.toContain(META);
      const evicted = planRestore({ local: new Map(), sentinelPresent: false, records: native });
      const restored = new Map(evicted.restore);
      if (failure === 'success') {
        expect(storage.getItem(PENDING)).toBeNull();
        expect(restored.has(PENDING)).toBe(false);
        expect(JSON.parse(restored.get(RUN))).toMatchObject({
          runRecordId: 'cloud-healthy',
          gold: 731,
        });
        expect(JSON.parse(restored.get(META)).totalValor).toBe(347);
        expect(JSON.parse(storage.getItem(RUN)).savedAt).toBeGreaterThan(1000);
      } else {
        expect(storage.getItem(PENDING)).toBe(reservation);
        expect(restored.get(PENDING)).toBe(reservation);
        expect(inspectSlot(1).status).toBe('recovery-required');
        mirror.ensureDurable = durable;
        await fetchAllToLocalStorage('account-a', { timeoutMs: 50 });
        expect(storage.getItem(PENDING)).toBeNull();
        expect(JSON.parse(storage.getItem(RUN))).toMatchObject({
          runRecordId: 'cloud-healthy',
          gold: 731,
        });
        expect(JSON.parse(storage.getItem(META)).totalValor).toBe(347);
      }
      clearTimeout(mirror.timer);
      clearTimeout(mirror.maxTimer);
    },
  );
});
