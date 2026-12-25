// fakeStorage.js — the one in-memory Web Storage for unit tests.
//
// It keeps the browser's rules: keys and values become strings, a missing key reads null, and
// `length`, `key(i)` and `clear()` work. Each method is a `vi.fn` wrapped round the real one,
// so a test can still assert on calls (`storage.setItem.mock.calls`) without a fake of its own.
// A test that needs a store that refuses writes, fills up or counts writes keeps its own fake:
// this one only ever works.
//
//   const storage = createFakeStorage({ emblem_rogue_slot_1_meta: '{}' });
//   const storage = installFakeStorage(); // also stubs globalThis.localStorage
//
// `installFakeStorage` uses vi.stubGlobal, which the shared setup undoes after each file
// (tests/setup/sharedModuleIsolation.js); call it in beforeEach for a fresh store per test.

import { vi } from 'vitest';

// The Storage interface over a Map, as the game's own fallback store has it
// (src/utils/storageGuard.js MemoryStorage). That module is not imported here: it installs a
// global store as soon as it loads, which a test asking only for a fake must not get.
class MemoryStorage {
  #items = new Map();

  get length() {
    return this.#items.size;
  }

  key(index) {
    const keys = [...this.#items.keys()];
    return index >= 0 && index < keys.length ? keys[index] : null;
  }

  getItem(key) {
    const k = String(key);
    return this.#items.has(k) ? this.#items.get(k) : null;
  }

  setItem(key, value) {
    this.#items.set(String(key), String(value));
  }

  removeItem(key) {
    this.#items.delete(String(key));
  }

  clear() {
    this.#items.clear();
  }
}

const METHODS = ['getItem', 'setItem', 'removeItem', 'clear', 'key'];

/**
 * A working in-memory Storage, seeded from `entries` (an object or [key, value] pairs).
 * Every Storage method is a spy over the real behaviour.
 */
export function createFakeStorage(entries = {}) {
  const storage = new MemoryStorage();
  const pairs = Array.isArray(entries) ? entries : Object.entries(entries);
  for (const [key, value] of pairs) storage.setItem(key, value);
  for (const name of METHODS) {
    const real = storage[name].bind(storage);
    storage[name] = vi.fn(real);
  }
  return storage;
}

/** createFakeStorage, installed as globalThis.localStorage (or `name`, e.g. 'sessionStorage'). */
export function installFakeStorage(entries = {}, { name = 'localStorage' } = {}) {
  const storage = createFakeStorage(entries);
  vi.stubGlobal(name, storage);
  return storage;
}

/** Everything in a Storage as a plain object, for whole-store assertions. */
export function storageEntries(storage) {
  const out = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    out[key] = storage.getItem(key);
  }
  return out;
}
