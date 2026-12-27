// The restore the shared-worker setup runs as each test file ends
// (tests/setup/sharedModuleIsolation.js): what a file changed on a global object must be
// exactly as before, or the next file in the worker would see it.
import { describe, expect, it } from 'vitest';
import {
  placeConfigurableGlobals,
  restoreSnapshot,
  snapshotOf,
  watchedGlobals,
} from './setup/globalSnapshot.js';

const descriptors = (o) =>
  Object.fromEntries(
    Reflect.ownKeys(o).map((k) => [String(k), Object.getOwnPropertyDescriptor(o, k)]),
  );

describe('restoreSnapshot', () => {
  it('removes added properties, puts back changed and deleted ones', () => {
    const sym = Symbol('s');
    const target = { a: 1, b: 2, [sym]: 3 };
    Object.defineProperty(target, 'hidden', { value: 4, enumerable: false, configurable: true });
    const expected = descriptors(target);
    const before = snapshotOf(target);

    target.a = 10;
    delete target.b;
    target.added = 5;
    target[sym] = 30;
    Object.defineProperty(target, 'hidden', { get: () => 40, configurable: true });

    expect(restoreSnapshot(target, before)).toEqual([]);
    expect(descriptors(target)).toEqual(expected);
  });

  it('a Math.random replaced by a test is the original again', () => {
    const original = Math.random;
    const before = snapshotOf(Math);
    Math.random = () => 0.5;
    try {
      restoreSnapshot(Math, before);
      expect(Math.random).toBe(original);
    } finally {
      Math.random = original;
    }
  });

  it('a property made non-configurable since is reported, and its value written back if it can be', () => {
    const target = {};
    const before = snapshotOf(target);
    Object.defineProperty(target, 'locked', { value: 1 });
    expect(restoreSnapshot(target, before)).toEqual(['locked']);

    const t2 = { w: 1 };
    const before2 = snapshotOf(t2);
    Object.defineProperty(t2, 'w', { value: 2, writable: true, configurable: false });
    expect(restoreSnapshot(t2, before2)).toEqual([]);
    expect(t2.w).toBe(1);
  });
});

describe('placeConfigurableGlobals', () => {
  it("keeps a test's defineProperty without `configurable` removable", () => {
    const target = {};
    const before = snapshotOf(target);
    expect(placeConfigurableGlobals(target, ['localStorage'])).toEqual(['localStorage']);
    expect(typeof target.localStorage).toBe('undefined');

    // What 70-odd tests do: no `configurable`, which would default to false.
    Object.defineProperty(target, 'localStorage', { value: { getItem: () => null } });
    expect(Object.getOwnPropertyDescriptor(target, 'localStorage').configurable).toBe(true);

    expect(restoreSnapshot(target, before)).toEqual([]);
    expect('localStorage' in target).toBe(false);
  });

  it('leaves a global that already exists alone', () => {
    const target = { document: 'real' };
    expect(placeConfigurableGlobals(target, ['document'])).toEqual([]);
    expect(target.document).toBe('real');
  });
});

describe('the watched globals', () => {
  it('include the global object, Math and the environment', () => {
    const list = watchedGlobals();
    for (const g of [globalThis, Math, Date, process.env]) expect(list).toContain(g);
  });
});

describe('Math.random in tests', () => {
  // Failure: a test that rolls dice passes on most runs and fails on some.
  const fixed = !process.env.RANDOM_TESTS;
  const draws = [];

  it('draws the same numbers on every run', () => {
    draws.push(Math.random());
    if (fixed) expect(draws[0]).toBe(0.554514859803021);
  });

  it('starts over for each test, each on numbers of its own', () => {
    const first = Math.random();
    expect(first).not.toBe(draws[0]);
    if (fixed) expect(first).toBe(0.644293136196211);
  });
});
