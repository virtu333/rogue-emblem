// The phone apps' save backup when its files can't be read at launch. An unread file may
// hold the newest save, so nothing may be applied or written until the player has answered.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetNativeSaveMirrorForTests,
  encodeRecord,
  recordFileNames,
  startNativeSaveMirror,
} from '../src/utils/nativeSaveMirror.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const RUN = 'emblem_rogue_slot_1_run';
const META = 'emblem_rogue_slot_1_meta';
const OTHER_RUN = 'emblem_rogue_slot_2_run';
const SENTINEL = 'emblem_rogue_storage_sentinel';
const FOLDER = 'emblem-rogue-saves/';
const save = (savedAt, name = 'x') => JSON.stringify({ name, savedAt });

/** The device: its backup folder outlives a launch; `fail(name)` / `hang` break reads. */
function device() {
  const files = new Map();
  const dev = {
    files,
    fail: () => false,
    hang: false,
    delay: 0,
    unlistable: false,
    failWrite: () => false,
    writes: 0,
    put(key, buffer, seq, value) {
      files.set(recordFileNames(key)[buffer], encodeRecord({ key, seq, value }));
    },
    /** Open the app over `local`, answering the question from `answers`. */
    async launch(local, answers = [], options = {}) {
      _resetNativeSaveMirrorForTests();
      const asked = [];
      const win = {
        localStorage: local,
        Capacitor: {
          isNativePlatform: () => true,
          PluginHeaders: [{ name: 'Filesystem' }],
          async nativePromise(plugin, method, { path = '', data, encoding } = {}) {
            const name = path.slice(FOLDER.length);
            if (dev.hang) return new Promise(() => {});
            if (dev.delay) await new Promise((resolve) => setTimeout(resolve, dev.delay));
            if (method === 'readdir' && dev.unlistable) throw new Error('could not be listed');
            if (method === 'readdir') return { files: [...files.keys()].map((n) => ({ name: n })) };
            if (method === 'writeFile') {
              if (dev.failWrite(name)) throw new Error('could not be written');
              dev.writes++;
              files.set(name, data);
              return {};
            }
            if (method !== 'readFile') throw new Error(method);
            const reason = dev.fail(name, encoding);
            if (reason) throw new Error('could not be read');
            const text = files.get(name);
            return { data: encoding ? text : Buffer.from(text).toString('base64') };
          },
        },
      };
      const mirror = await startNativeSaveMirror({
        win,
        timeoutMs: 1500,
        askAfterMs: 1500,
        ...options,
        onUnreadable: async ({ attempt }) => {
          asked.push({ attempt, local: local.getItem(RUN), writes: dev.writes });
          const next = answers.shift();
          if (typeof next === 'function') return next();
          return next ?? 'continue';
        },
      });
      return {
        asked,
        async write(key, value) {
          if (value === null) local.removeItem(key);
          else local.setItem(key, value);
          mirror.noteWrite(key, value);
          await mirror.flush();
        },
        idle: () => mirror.flush(),
      };
    },
  };
  return dev;
}

const installed = (entries) => createFakeStorage({ [SENTINEL]: '1', ...entries });

// The waits between reads and the start-up limit, at a twentieth of their length.
beforeEach(() => {
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms, ...rest) =>
    real(fn, (ms || 0) / 20, ...rest),
  );
});
afterEach(() => {
  _resetNativeSaveMirrorForTests();
  vi.restoreAllMocks();
});

/** Both copies on the phone; the newer one (b) can't be read, and WebKit lost its save. */
function newerCopyUnread() {
  const dev = device();
  dev.put(RUN, 0, 1, save(10, 'older'));
  dev.put(RUN, 1, 2, save(20, 'newer'));
  dev.fail = (name) => name === recordFileNames(RUN)[1];
  return dev;
}

describe('a backup file that cannot be read', () => {
  it('is tried again by itself, and a passing failure is never mentioned', async () => {
    const dev = newerCopyUnread();
    let failures = 2; // as text, then as bytes
    dev.fail = (name) => name === recordFileNames(RUN)[1] && failures-- > 0;
    const local = installed({ [RUN]: save(10, 'older') });
    const app = await dev.launch(local);
    expect(app.asked).toEqual([]);
    expect(local.getItem(RUN)).toBe(save(20, 'newer'));
  });

  it('asks before anything is applied or written, and Try again brings the newer save', async () => {
    const dev = newerCopyUnread();
    const local = installed({ [RUN]: save(10, 'older') });
    const app = await dev.launch(local, [
      'retry',
      () => {
        dev.fail = () => false;
        return 'retry';
      },
    ]);
    expect(app.asked).toEqual([
      { attempt: 1, local: save(10, 'older'), writes: 0 },
      { attempt: 2, local: save(10, 'older'), writes: 0 },
    ]);
    expect(local.getItem(RUN)).toBe(save(20, 'newer'));
  });

  it('playing on in the slot replaces the unread copy, and is not asked about again', async () => {
    const dev = newerCopyUnread();
    const app = await dev.launch(installed({ [RUN]: save(10, 'older') }), ['continue']);
    await app.write(RUN, save(15, 'played on'));
    dev.fail = () => false;
    const evicted = createFakeStorage();
    const next = await dev.launch(evicted);
    expect(next.asked).toEqual([]);
    expect(evicted.getItem(RUN)).toBe(save(15, 'played on'));
  });

  it.each([
    ['one file fails', (dev) => (dev.fail = (name) => name === recordFileNames(OTHER_RUN)[1])],
    ['every read hangs', (dev) => (dev.hang = true)],
  ])('%s: a slot not played keeps its unread newer save for the next launch', async (_, broke) => {
    const dev = device();
    dev.put(OTHER_RUN, 0, 1, save(200, 'slot two older'));
    dev.put(OTHER_RUN, 1, 2, save(300, 'slot two newest'));
    const local = installed({ [RUN]: save(10), [OTHER_RUN]: save(200, 'slot two older') });
    broke(dev);
    const app = await dev.launch(local, ['continue']);
    dev.hang = false; // it can write again
    await app.write(RUN, save(400, 'slot one played'));
    dev.fail = () => false;
    const next = await dev.launch(local);
    expect(next.asked).toEqual([]);
    expect(local.getItem(OTHER_RUN)).toBe(save(300, 'slot two newest'));
    expect(local.getItem(RUN)).toBe(save(400, 'slot one played'));
  });

  it('deleting the unread slot deletes it for good', async () => {
    const dev = newerCopyUnread();
    const app = await dev.launch(installed({ [RUN]: save(10, 'older') }), ['continue']);
    await app.write(RUN, null);
    dev.fail = () => false;
    const evicted = createFakeStorage();
    await dev.launch(evicted);
    expect(evicted.getItem(RUN)).toBeNull();
  });

  it('a phone that is only slow is waited for, not asked about', async () => {
    const dev = device();
    dev.put(RUN, 0, 1, save(10));
    dev.delay = 4000; // past the 2.5 s start-up limit
    const evicted = createFakeStorage();
    const app = await dev.launch(evicted, [], { timeoutMs: undefined, askAfterMs: undefined });
    expect(app.asked).toEqual([]);
    expect(evicted.getItem(RUN)).toBe(save(10));
  });

  it('both copies unread: playing on writes both again, above whatever they held', async () => {
    const dev = newerCopyUnread();
    dev.put(RUN, 1, 900, save(20, 'newer'));
    dev.fail = (name) => recordFileNames(RUN).includes(name);
    const app = await dev.launch(installed({ [RUN]: save(10, 'mine') }), ['continue']);
    await app.write(RUN, save(30, 'played on'));
    for (const unread of recordFileNames(RUN)) {
      dev.fail = (name) => name === unread;
      const evicted = createFakeStorage();
      await dev.launch(evicted, ['continue']);
      expect(evicted.getItem(RUN)).toMatch(/mine|played on/);
    }
    dev.fail = () => false;
    const evicted = createFakeStorage();
    await dev.launch(evicted);
    expect(evicted.getItem(RUN)).toBe(save(30, 'played on'));
  });

  it('the new copy counts as the newest even while the unread one cannot be replaced', async () => {
    const dev = newerCopyUnread();
    dev.put(RUN, 1, 900, save(20, 'newer'));
    dev.fail = (name) => recordFileNames(RUN).includes(name);
    dev.failWrite = (name) => name === recordFileNames(RUN)[1];
    const app = await dev.launch(installed({ [RUN]: save(10, 'mine') }), ['continue']);
    await app.write(RUN, save(30, 'played on'));
    dev.fail = () => false;
    const evicted = createFakeStorage();
    await dev.launch(evicted);
    expect(evicted.getItem(RUN)).toMatch(/mine|played on/);
  });

  it('a write cut short inside a character is a torn copy, not an unreadable one', async () => {
    const dev = device();
    dev.put(RUN, 0, 1, save(10, 'whole'));
    dev.put(RUN, 1, 2, save(20, 'cut'));
    const torn = recordFileNames(RUN)[1];
    dev.files.set(torn, dev.files.get(torn).slice(0, -4));
    dev.fail = (name, encoding) => name === torn && encoding === 'utf8';
    const evicted = createFakeStorage();
    const app = await dev.launch(evicted);
    expect(app.asked).toEqual([]);
    expect(evicted.getItem(RUN)).toBe(save(10, 'whole'));
  });

  it('a settings file is not worth stopping for', async () => {
    const dev = device();
    dev.put('emblem_rogue_settings', 0, 1, '{"music":1}');
    dev.put(RUN, 0, 1, save(10));
    dev.fail = (name) => name.includes('settings');
    const evicted = createFakeStorage();
    const app = await dev.launch(evicted);
    expect(app.asked).toEqual([]);
    expect(evicted.getItem(RUN)).toBe(save(10));
  });
});

describe.each([
  ['files cannot be read', 'fail'],
  ['folder cannot be listed', 'unlistable'],
])('a backup too slow to answer on a phone whose saves iOS cleared, then its %s', (_, broken) => {
  async function newGameWithoutBackup() {
    const dev = device();
    dev.put(RUN, 0, 40, save(10, 'old run'));
    dev.put(META, 1, 41, save(11, 'old meta'));
    dev.put(OTHER_RUN, 0, 5, save(12, 'slot two'));
    dev.hang = true;
    const local = createFakeStorage();
    const app = await dev.launch(
      local,
      [
        () => {
          dev.hang = false; // it can write again by the time the player starts a game
          if (broken === 'fail') dev.fail = () => true;
          else dev.unlistable = true;
          return 'continue';
        },
      ],
      { askAfterMs: 1000 },
    );
    expect(app.asked).toEqual([{ attempt: 1, local: null, writes: 0 }]);
    return { dev, local, app };
  }

  it('is asked about, and saves the player has not replaced come back once it can be read', async () => {
    const { dev, local } = await newGameWithoutBackup();
    dev.fail = () => false;
    dev.unlistable = false;
    await dev.launch(local);
    expect(local.getItem(RUN)).toBe(save(10, 'old run'));
    expect(local.getItem(OTHER_RUN)).toBe(save(12, 'slot two'));
  });

  it('a new game in a slot is backed up, and the old run never returns under it', async () => {
    const { dev, local, app } = await newGameWithoutBackup();
    await app.write(META, save(50, 'new meta'));
    dev.fail = () => false;
    dev.unlistable = false;
    for (const store of [createFakeStorage(), local]) {
      await dev.launch(store);
      expect(store.getItem(META)).toBe(save(50, 'new meta'));
      expect(store.getItem(RUN)).toBeNull();
      expect(store.getItem(OTHER_RUN)).toBe(save(12, 'slot two'));
    }
  });
});
