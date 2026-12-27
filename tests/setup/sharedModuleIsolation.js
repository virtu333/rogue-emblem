// Vitest setup (vite.config.js `test.isolate: false`). A worker runs its files one after
// another in one module system, which makes node_modules load once per worker instead of
// once per file. Each file still starts from the same world in any order:
// - vi.resetModules() gives the file its own copy of every game module, so no module
//   state carries over;
// - whatever the file changes on the global objects (a fake document, a stubbed
//   localStorage, a replaced Math.random, fake timers, a spy, an env var) is put back
//   when it ends;
// - Math.random is seeded from the file and the test (seededRandom.js).
// tests/SharedWorkerIsolation.test.js covers the restore.
import path from 'node:path';
import { afterAll, beforeEach, expect, vi } from 'vitest';
import {
  placeConfigurableGlobals,
  restoreSnapshot,
  snapshotOf,
  watchedGlobals,
} from './globalSnapshot.js';
import { createReseedableRandom } from './seededRandom.js';

vi.resetModules();

// Before the snapshots, so a file that replaces Math.random gets this one back.
if (!process.env.RANDOM_TESTS) {
  const file = path.relative(process.cwd(), expect.getState().testPath || '');
  const { random, reseed } = createReseedableRandom(file);
  Math.random = random;
  beforeEach(() => reseed(`${file} > ${expect.getState().currentTestName}`));
}

// Browser globals tests define with Object.defineProperty.
const BROWSER_GLOBALS = [
  'localStorage',
  'sessionStorage',
  'window',
  'document',
  'location',
  'matchMedia',
];

// Taken as the file starts, before its own top-level code runs; the placeholders go
// down after it, so the restore removes them again.
const snapshots = watchedGlobals().map((target) => [target, snapshotOf(target)]);
placeConfigurableGlobals(globalThis, BROWSER_GLOBALS);

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const [target, before] of snapshots) restoreSnapshot(target, before);
});
