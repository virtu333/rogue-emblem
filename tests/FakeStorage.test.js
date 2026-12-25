import { describe, expect, it, vi } from 'vitest';
import { createFakeStorage, installFakeStorage, storageEntries } from './helpers/fakeStorage.js';

// Read before any test installs a store of its own.
const atImport = { storage: globalThis.localStorage, flag: globalThis.__emblemRogueSessionOnly };

describe('fake storage helper', () => {
  it('leaves no global storage behind when only imported', () => {
    expect(atImport).toEqual({ storage: undefined, flag: undefined });
  });

  it('follows the Web Storage rules', () => {
    const storage = createFakeStorage();
    expect(storage.getItem('missing')).toBeNull();
    storage.setItem('n', 5);
    storage.setItem(7, { a: 1 });
    expect(storage.getItem('n')).toBe('5');
    expect(storage.getItem('7')).toBe('[object Object]');
    storage.setItem('empty', '');
    expect(storage.getItem('empty')).toBe('');
    expect(storage.length).toBe(3);
    storage.removeItem('n');
    expect(storage.getItem('n')).toBeNull();
    expect(storage.key(0)).toBe('7');
    expect(storage.key(9)).toBeNull();
    storage.clear();
    expect(storage.length).toBe(0);
  });

  it('is seeded from an object or pairs, and lists its entries', () => {
    expect(storageEntries(createFakeStorage({ a: '1', b: 2 }))).toEqual({ a: '1', b: '2' });
    expect(storageEntries(createFakeStorage([['x', 'y']]))).toEqual({ x: 'y' });
  });

  it('records calls while keeping the real behaviour', () => {
    const storage = createFakeStorage();
    storage.setItem('k', 'v');
    expect(storage.setItem).toHaveBeenCalledWith('k', 'v');
    expect(storage.getItem('k')).toBe('v');
    storage.setItem.mockClear();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.getItem('k')).toBe('v');
  });

  it('keeps working after a mock reset', () => {
    const storage = createFakeStorage();
    vi.resetAllMocks();
    storage.setItem('k', 'v');
    expect(storage.getItem('k')).toBe('v');
  });

  it('gives each call its own store', () => {
    const a = createFakeStorage();
    const b = createFakeStorage();
    a.setItem('k', 'v');
    expect(b.getItem('k')).toBeNull();
  });

  it('installs itself as the global localStorage', () => {
    const storage = installFakeStorage({ k: 'v' });
    expect(globalThis.localStorage).toBe(storage);
    expect(localStorage.getItem('k')).toBe('v');
    const session = installFakeStorage({}, { name: 'sessionStorage' });
    expect(globalThis.sessionStorage).toBe(session);
  });
});
