import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  durable: vi.fn(),
  native: vi.fn(),
  deleteCloud: vi.fn(),
  fetch: vi.fn(),
  dialog: vi.fn(),
  mirrorAvailable: true,
}));
vi.mock('../src/cloud/CloudSync.js', () => ({
  deleteSlotCloud: mocks.deleteCloud,
  fetchAllToLocalStorage: mocks.fetch,
}));
vi.mock('../src/utils/nativeSaveMirror.js', () => ({
  nativeCapacitor: mocks.native,
  getNativeSaveMirror: () => (mocks.mirrorAvailable ? { ensureDurable: mocks.durable } : null),
}));
vi.mock('../src/ui/RunFlowMenus.js', () => ({ slotDialog: mocks.dialog }));
import { archiveAndDiscardSlot, retireSlotArchive } from '../src/engine/SlotRecovery.js';
import { prepareRecoveryLogout } from '../src/engine/SlotManager.js';
import { showSlotRecovery } from '../src/ui/SlotRecoveryDialog.js';
import { createFakeStorage, storageEntries } from './helpers/fakeStorage.js';

let values, scene;
const META = 'emblem_rogue_slot_1_meta';
const RUN = 'emblem_rogue_slot_1_run';
const ARCHIVE = 'emblem_rogue_slot_1_quarantine';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.mirrorAvailable = true;
  mocks.native.mockReturnValue({});
  // The dialog as the menu receives it: what it says and the actions it offers.
  mocks.dialog.mockImplementation((_scene, title, body, actions) => ({ title, body, actions }));
  values = createFakeStorage([
    [META, '{bad'],
    [RUN, '{"gold":137}'],
  ]);
  vi.stubGlobal('localStorage', values);
  scene = {
    sys: { isActive: () => true },
    registry: { get: () => null },
    drawSlots: vi.fn(),
    requestCancel: () => {
      scene.nativeDialog = null;
    },
  };
});
afterEach(() => vi.unstubAllGlobals());
/** The open dialog's action by its button's label. */
function action(label) {
  const entry = scene.nativeDialog.actions.find(([name]) => name === label);
  expect(entry, label).toBeDefined();
  return entry[1];
}
const activate = (label) => action(label)();
function confirmDiscard() {
  showSlotRecovery(scene, 1);
  activate('Archive and discard…');
  activate('Archive and discard');
}

describe('native recovery discard', () => {
  it('offers an explicit signed-in account choice for an unassigned pending slot, without automatically claiming it', async () => {
    values.clear();
    const key = 'emblem_rogue_slot_1_cloud_pending';
    values.setItem(key, JSON.stringify({ version: 1, userId: null }));
    scene.registry.get = () => ({ userId: 'account-b' });
    showSlotRecovery(scene, 1);
    expect(JSON.parse(values.getItem(key)).userId).toBeNull();
    activate('Choose this account’s cloud copy…');
    expect(JSON.parse(values.getItem(key)).userId).toBeNull();
    activate('Check this account’s cloud copy');
    await vi.waitFor(() => expect(mocks.fetch).toHaveBeenCalledWith('account-b'));
    expect(JSON.parse(values.getItem(key)).userId).toBe('account-b');
  });
  it.each(['offline', 'different account', 'missing device backup', 'failed device backup'])(
    'offers a warned reservation exit without erasing local bytes or cloud data (%s)',
    async (kind) => {
      values.clear();
      const key = 'emblem_rogue_slot_1_cloud_pending';
      values.setItem(
        key,
        JSON.stringify({ version: 1, userId: kind === 'offline' ? null : 'account-a' }),
      );
      values.setItem(META, '{"totalValor":999}');
      values.setItem(RUN, '{"runRecordId":"local-live","gold":4242}');
      if (kind === 'different account') scene.registry.get = () => ({ userId: 'account-b' });
      if (kind === 'missing device backup') mocks.mirrorAvailable = false;
      mocks.durable.mockResolvedValue(kind !== 'failed device backup');
      showSlotRecovery(scene, 1);
      if (kind === 'offline')
        expect(scene.nativeDialog.body.includes('You are playing offline')).toBe(true);
      activate('Release reservation…');
      expect(scene.nativeDialog.body.includes('may replace that cloud copy')).toBe(true);
      expect(values.getItem(key)).not.toBeNull();
      activate('Keep reservation');
      expect(values.getItem(key)).not.toBeNull();
      if (kind === 'failed device backup') {
        activate('Release on this device only…');
        activate('Accept risk and release locally');
      } else {
        activate('Release reservation…');
        activate('Release reservation');
      }
      await vi.waitFor(() => expect(values.getItem(key)).toBeNull());
      expect(values.getItem(META)).toBe('{"totalValor":999}');
      expect(values.getItem(RUN)).toBe('{"runRecordId":"local-live","gold":4242}');
      expect(mocks.deleteCloud).not.toHaveBeenCalled();
      expect(mocks.fetch).not.toHaveBeenCalled();
    },
  );

  it.each(['durable', 'device-only', 'failed acknowledgement'])(
    'releases the orphan owner through the native dialog after Free cleanup fails (%s)',
    async (kind) => {
      const ownerKey = 'emblem_rogue_slot_1_recovery_owner';
      const pendingKey = 'emblem_rogue_slot_1_cloud_pending';
      expect(archiveAndDiscardSlot(1).ok).toBe(true);
      expect(prepareRecoveryLogout('account-a').ok).toBe(true);
      const originalOwner = values.getItem(ownerKey);
      const realRemove = localStorage.removeItem;
      localStorage.removeItem = (key) => {
        if (key === ownerKey) throw new Error('owner cleanup failed');
        realRemove(key);
      };
      expect(retireSlotArchive(1).ok).toBe(false);
      expect(values.getItem(ARCHIVE)).toBeNull();
      expect(values.getItem(ownerKey)).toBe(originalOwner);
      const pending = values.getItem(pendingKey);
      localStorage.removeItem = realRemove;
      // Canonical data saved by another writer is never part of the release.
      values.setItem(META, '{"totalValor":999}');
      values.setItem(RUN, '{"gold":4242,"runRecordId":"new-live"}');
      mocks.durable.mockImplementation(
        async (key, raw) =>
          kind !== 'failed acknowledgement' && (values.getItem(key) ?? null) === raw,
      );
      showSlotRecovery(scene, 1);
      activate('Release reservation…');
      activate('Keep reservation');
      expect(values.getItem(ownerKey)).toBe(originalOwner);
      expect(values.getItem(pendingKey)).toBe(pending);
      if (kind === 'device-only') {
        activate('Release on this device only…');
        activate('Accept risk and release locally');
      } else {
        activate('Release reservation…');
        activate('Release reservation');
      }
      if (kind === 'failed acknowledgement') {
        await vi.waitFor(() =>
          expect(scene.nativeDialog.body.includes('Device backup could not verify release')).toBe(
            true,
          ),
        );
        expect(values.getItem(ownerKey)).toBe(originalOwner);
        expect(values.getItem(pendingKey)).toBe(pending);
        activate('Release on this device only…');
        activate('Accept risk and release locally');
      }
      await vi.waitFor(() => expect(values.getItem(pendingKey)).toBeNull());
      expect(values.getItem(ownerKey)).toBeNull();
      expect(values.getItem(META)).toBe('{"totalValor":999}');
      expect(values.getItem(RUN)).toBe('{"gold":4242,"runRecordId":"new-live"}');
      expect(mocks.deleteCloud).not.toHaveBeenCalled();
      if (kind === 'durable') {
        expect(mocks.durable).toHaveBeenCalledWith(ownerKey, null);
        expect(mocks.durable).toHaveBeenCalledWith(pendingKey, null);
      }
    },
  );

  it.each(['new save', 'cancel and new save', 'cancel', 'restart', 'new owner', 'new reservation'])(
    'ignores stale native release rollback after %s',
    async (kind) => {
      values.clear();
      const pendingKey = 'emblem_rogue_slot_1_cloud_pending';
      const ownerKey = 'emblem_rogue_slot_1_recovery_owner';
      values.setItem(pendingKey, '{"version":1,"userId":"account-a"}');
      values.setItem(ownerKey, '{"version":1,"userId":"account-a"}');
      let finish;
      mocks.durable.mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      showSlotRecovery(scene, 1);
      activate('Release reservation…');
      const release = activate('Release reservation');
      expect(values.getItem(pendingKey)).toBeNull();
      expect(values.getItem(ownerKey)).toBeNull();
      if (kind.includes('cancel')) scene.requestCancel();
      if (kind === 'restart') {
        scene.nativeDialog = {};
        scene.sys.isActive = () => false;
      }
      if (kind.includes('new save')) {
        values.setItem(META, '{"totalValor":99}');
        values.setItem(RUN, '{"runRecordId":"new-run","gold":4242}');
      }
      if (kind === 'new owner') values.setItem(ownerKey, 'new ownership evidence');
      if (kind === 'new reservation') values.setItem(pendingKey, 'new reservation evidence');
      const current = storageEntries(values);
      finish(false);
      await release;
      expect(storageEntries(values)).toEqual(current);
      expect(mocks.deleteCloud).not.toHaveBeenCalled();
    },
  );

  it('acknowledges the removed reservation using the real native current-byte contract', async () => {
    values.clear();
    const key = 'emblem_rogue_slot_1_cloud_pending';
    values.setItem(key, '{"version":1,"userId":"account-a"}');
    mocks.durable.mockImplementation(
      async (recordKey, raw) => (values.getItem(recordKey) ?? null) === raw,
    );
    showSlotRecovery(scene, 1);
    activate('Release reservation…');
    activate('Release reservation');
    await vi.waitFor(() => expect(scene.drawSlots).toHaveBeenCalled());
    expect(values.getItem(key)).toBeNull();
  });

  it('failed native release acknowledgement restores the marker and offers the explicit local exit', async () => {
    values.clear();
    const key = 'emblem_rogue_slot_1_cloud_pending';
    const raw = '{"version":1,"userId":"account-a"}';
    values.setItem(key, raw);
    mocks.durable.mockResolvedValue(false);
    showSlotRecovery(scene, 1);
    activate('Release reservation…');
    activate('Release reservation');
    await vi.waitFor(() => expect(values.getItem(key)).toBe(raw));
    activate('Release on this device only…');
    activate('Accept risk and release locally');
    expect(values.getItem(key)).toBeNull();
  });

  it('a large live save does not hide the native device-only reservation exit', () => {
    values.clear();
    values.setItem('emblem_rogue_slot_1_cloud_pending', '{"version":1,"userId":null}');
    values.setItem(RUN, 'original'.repeat(100000));
    const before = storageEntries(values);
    showSlotRecovery(scene, 1);
    expect(
      scene.nativeDialog.actions.some(([label]) => label === 'Release on this device only…'),
    ).toBe(true);
    expect(storageEntries(values)).toEqual(before);
  });

  it('stale reservation release does not remove a replacement reservation', async () => {
    values.clear();
    const key = 'emblem_rogue_slot_1_cloud_pending';
    values.setItem(key, '{"version":1,"userId":"account-a"}');
    let resolve;
    mocks.durable.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    showSlotRecovery(scene, 1);
    activate('Release reservation…');
    activate('Release reservation');
    const replacement = '{"version":1,"userId":"account-b"}';
    values.setItem(key, replacement);
    resolve(true);
    await Promise.resolve();
    expect(values.getItem(key)).toBe(replacement);
  });

  it('an archived copy can only retire through the reserved Free path', async () => {
    mocks.durable.mockResolvedValue(true);
    confirmDiscard();
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    showSlotRecovery(scene, 1);
    expect(scene.nativeDialog.actions.some(([label]) => label === 'Free slot…')).toBe(true);
    expect(scene.nativeDialog.actions.some(([label]) => label === 'Remove copy only…')).toBe(false);
    expect(values.getItem(ARCHIVE)).not.toBeNull();
  });
  it.each([false, true])(
    'native never offers blob export attestation, and oversized originals offer Keep only (%s)',
    (oversized) => {
      if (oversized) values.setItem(RUN, 'original'.repeat(100000));
      const before = storageEntries(values);
      showSlotRecovery(scene, 1);
      const labels = scene.nativeDialog.actions.map(([label]) => label);
      expect(labels).not.toContain('Export recovery copy');
      if (oversized) expect(labels).toEqual(['Keep save']);
      expect(storageEntries(values)).toEqual(before);
    },
  );
  it('hydrates the owned slot immediately after Free and keeps the reservation while the fetch is pending', async () => {
    mocks.durable.mockResolvedValue(true);
    scene.registry.get = () => ({ userId: 'account-a' });
    confirmDiscard();
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    showSlotRecovery(scene, 1);
    activate('Free slot…');
    activate('Delete copy and free slot');
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    expect(mocks.fetch).toHaveBeenCalledWith('account-a');
    expect(JSON.parse(values.getItem('emblem_rogue_slot_1_cloud_pending')).userId).toBe(
      'account-a',
    );
  });

  it.each([false, true])(
    'frees an owned archived copy, including legacy archives (%s)',
    async (legacy) => {
      mocks.durable.mockResolvedValue(true);
      confirmDiscard();
      await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
      const ownerKey = 'emblem_rogue_slot_1_recovery_owner';
      const owner = JSON.stringify({ version: 1, userId: 'account-a' });
      values.setItem(ownerKey, owner);
      if (legacy) {
        const archive = JSON.parse(values.getItem(ARCHIVE));
        delete archive.values[ownerKey];
        values.setItem(ARCHIVE, JSON.stringify(archive));
      }
      mocks.durable.mockClear();
      showSlotRecovery(scene, 1);
      activate('Free slot…');
      activate('Delete copy and free slot');
      await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
      expect(values.getItem(ARCHIVE)).toBeNull();
      expect(values.getItem(ownerKey)).toBeNull();
      expect(mocks.durable.mock.calls.map(([key, value]) => [key, value]).sort()).toEqual(
        [
          ['emblem_rogue_slot_1_meta', null],
          ['emblem_rogue_slot_1_run', null],
          ['emblem_rogue_slot_1_run_clock_floor', null],
          ['emblem_rogue_slot_1_meta_clock_floor', null],
          ['emblem_rogue_slot_1_cloud_conflict', null],
          ['emblem_rogue_slot_1_hints', null],
          [
            'emblem_rogue_slot_1_cloud_pending',
            values.getItem('emblem_rogue_slot_1_cloud_pending'),
          ],
        ].sort(),
      );
    },
  );

  it.each(['cancel', 'acknowledgement failure', 'copy changed', 'owner changed'])(
    'retains recovery ownership through a failed or cancelled Free (%s)',
    async (failure) => {
      mocks.durable.mockResolvedValue(true);
      confirmDiscard();
      await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
      const ownerKey = 'emblem_rogue_slot_1_recovery_owner';
      const owner = JSON.stringify({ version: 1, userId: 'account-a' });
      values.setItem(ownerKey, owner);
      const originalArchive = values.getItem(ARCHIVE);
      let resolve;
      mocks.durable.mockImplementation(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
      showSlotRecovery(scene, 1);
      activate('Free slot…');
      activate('Delete copy and free slot');
      expect(values.getItem(ownerKey)).toBe(owner);
      if (failure === 'cancel') scene.requestCancel();
      if (failure === 'copy changed') {
        const changed = JSON.parse(originalArchive);
        changed.values[RUN] = 'a different preserved run';
        values.setItem(ARCHIVE, JSON.stringify(changed));
      }
      if (failure === 'owner changed')
        values.setItem(ownerKey, JSON.stringify({ version: 1, userId: 'account-b' }));
      const expected = storageEntries(values);
      // Resolve the first bounded acknowledgement, then let remaining proofs complete.
      const finish = resolve;
      mocks.durable.mockResolvedValue(true);
      finish(failure !== 'acknowledgement failure');
      await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
      expect(storageEntries(values)).toEqual(expected);
      expect(values.getItem(ARCHIVE)).not.toBeNull();
      expect(values.getItem(ownerKey)).not.toBeNull();
    },
  );

  it('frees only local recovery data and retains the cloud copy', async () => {
    scene.registry.get = (key) => (key === 'cloud' ? { userId: 'original-account' } : null);
    mocks.durable.mockResolvedValue(true);
    confirmDiscard();
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    activate('Free slot…');
    activate('Delete copy and free slot');
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    expect(values.getItem(ARCHIVE)).toBeNull();
    expect(values.getItem(META)).toBeNull();
    expect(values.getItem(RUN)).toBeNull();
    expect(mocks.deleteCloud).not.toHaveBeenCalled();
  });

  it('ignores a stale discard confirmation after the dialog was cancelled', () => {
    showSlotRecovery(scene, 1);
    activate('Archive and discard…');
    const oldConfirm = action('Archive and discard');
    scene.requestCancel();
    showSlotRecovery(scene, 1);
    const before = storageEntries(values);
    oldConfirm();
    expect(storageEntries(values)).toEqual(before);
    expect(mocks.durable).not.toHaveBeenCalled();
  });

  it('ignores a stale free confirmation after a different recovery dialog opens', async () => {
    mocks.durable.mockResolvedValue(true);
    confirmDiscard();
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    activate('Free slot…');
    const oldConfirm = action('Delete copy and free slot');
    scene.requestCancel();
    showSlotRecovery(scene, 1);
    const before = storageEntries(values);
    oldConfirm();
    expect(storageEntries(values)).toEqual(before);
  });
  it('can retake a changed pending copy after cancelling native acknowledgement', async () => {
    let resolve;
    mocks.durable.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    confirmDiscard();
    scene.requestCancel();
    resolve(false);
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    values.setItem(RUN, '{"gold":999}');
    showSlotRecovery(scene, 1);
    activate('Retake pending copy');
    expect(JSON.parse(values.getItem(ARCHIVE)).values[RUN]).toBe('{"gold":137}');
    activate('Replace pending copy');
    expect(JSON.parse(values.getItem(ARCHIVE)).values[RUN]).toBe('{"gold":999}');
    mocks.durable.mockResolvedValue(true);
    activate('Archive and discard…');
    activate('Archive and discard');
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    expect(values.getItem(RUN)).toBeNull();
    expect(JSON.parse(values.getItem(ARCHIVE)).state).toBe('archived');
  });

  it('freeing the slot leaves the cloud copy available', async () => {
    mocks.durable.mockResolvedValue(true);
    confirmDiscard();
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    const cloud = { userId: 'tester' };
    scene.registry.get = () => cloud;
    activate('Free slot…');
    expect(scene.nativeDialog.body.includes('Cloud saves are kept')).toBe(true);
    activate('Delete copy and free slot');
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    expect(values.getItem(ARCHIVE)).toBeNull();
  });
  it('waits for disk acknowledgement and keeps the original save if that write fails', async () => {
    let resolve;
    mocks.durable.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    confirmDiscard();
    expect(values.getItem(META)).toBe('{bad');
    expect(values.getItem(RUN)).toBe('{"gold":137}');
    expect(JSON.parse(values.getItem(ARCHIVE)).values[META]).toBe('{bad');
    resolve(false);
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    expect(values.getItem(META)).toBe('{bad');
    expect(values.getItem(RUN)).toBe('{"gold":137}');
    expect(scene.nativeDialog.body.includes('could not be verified')).toBe(true);
  });

  it('removes canonical keys only after the acknowledged copy matches exactly', async () => {
    mocks.durable.mockResolvedValue(true);
    confirmDiscard();
    await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
    expect(values.getItem(META)).toBeNull();
    expect(values.getItem(RUN)).toBeNull();
    expect(JSON.parse(values.getItem(ARCHIVE))).toMatchObject({
      state: 'archived',
      values: { [META]: '{bad', [RUN]: '{"gold":137}' },
    });
  });

  it.each(['cancel', 'restart'])(
    'does not delete after %s while the disk write is in flight',
    async (kind) => {
      let resolve;
      mocks.durable.mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      );
      confirmDiscard();
      if (kind === 'cancel') scene.requestCancel();
      else {
        scene._recoveryAttempt = null;
        scene.nativeDialog = {};
      }
      resolve(true);
      await vi.waitFor(() => expect(scene._recoveryAttempt).toBeNull());
      expect(values.getItem(META)).toBe('{bad');
      expect(values.getItem(RUN)).toBe('{"gold":137}');
    },
  );
});
