// Saving a run and loading it back changes nothing the game plays by.
//
// Closing the game is not a move: every item's numbers, every unit's stats, every count and every
// reward still owed must read the same after a load. Bugs of this kind came from one place holding
// an item in a form the load then "fixed" (a kept NG+ weapon that weighed 1 less after a reload),
// so the whole run is compared, not a list of the fields someone thought of. What a load is meant
// to settle is named in `readable`, each with why it makes no difference; anything else is a bug.
//
// The runs: real ones, saved at every stop, and NG+ ones dealt from a seed with every mix of
// forges, wear, old item rules and full bags (ngPlusRuns.js).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadGameData } from '../testData.js';
import { installStatefulSeed, restoreStatefulRandom } from '../../sim/lib/StatefulRNG.js';
import { createSeededRng } from '../../src/engine/SeededRng.js';
import { getWeaponArtBindings } from '../../src/engine/WeaponArtSystem.js';
import { RunManager } from '../../src/engine/RunManager.js';
import { playedSaves } from './playedSaves.js';
import { dealNgPlusRun, STEPS } from './ngPlusRuns.js';

const data = loadGameData();
const copy = (value) => JSON.parse(JSON.stringify(value));
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
});
afterEach(() => {
  restoreStatefulRandom();
  vi.restoreAllMocks();
});

const loaded = (saved) => RunManager.fromJSON(copy(saved), data);

const ART_FIELDS = ['weaponArtIds', 'weaponArtSources', 'weaponArtId', 'weaponArtSource'];

/** A save as the game reads it. */
function readable(saved) {
  const visit = (value) => {
    if (Array.isArray(value)) return value.map(visit);
    if (!isRecord(value)) return value;
    const next = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)]));
    // A weapon's arts are read through getWeaponArtBindings, which takes the lists first: a load
    // adds the older single fields beside them.
    if (ART_FIELDS.some((field) => field in next)) {
      const arts = getWeaponArtBindings(next);
      for (const field of ART_FIELDS) delete next[field];
      next.arts = arts;
    }
    // The held weapon comes first in a loaded bag. Every read of a bag is by item.
    for (const bag of ['inventory', 'consumables'])
      if (Array.isArray(next[bag]) && next[bag].every((item) => item?.uid))
        next[bag] = Object.fromEntries(next[bag].map((item) => [item.uid, item]));
    return next;
  };
  const run = visit(copy(saved));
  // What the shrine offered, for the analytics; what was taken is in the run itself.
  delete run.blessingSelectionTelemetry;
  // Names no new recruit may take: a load adds the army's own, which are refused anyway.
  delete run.usedRecruitNames;
  return run;
}

/** Where two runs differ, one line a field. */
function differences(a, b, path = '', out = []) {
  if (Object.is(a, b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
      differences(a[key], b[key], `${path}.${a[key]?.name || key}`, out);
    return out;
  }
  const show = (v) => JSON.stringify(v)?.slice(0, 80);
  out.push(`${path}: ${show(a)} became ${show(b)}`);
  return out;
}

const reloadChanges = (saved) => differences(readable(saved), readable(loaded(saved).toJSON()));

describe('a played run reads the same after a load', () => {
  it.each([
    [1, 'hard'],
    [2, 'normal'],
    [5, 'lunatic'],
    [6, 'dusk'],
  ])(
    'seed %i on %s, at every stop',
    async (seed, difficultyId) => {
      const saves = await playedSaves(data, { seed, difficultyId });
      expect(saves.length).toBeGreaterThan(20);
      expect(saves.some((s) => s.pendingBattleReward)).toBe(true);
      const changed = saves.flatMap((saved, i) => reloadChanges(saved).map((d) => `#${i} ${d}`));
      expect(changed).toEqual([]);
    },
    60_000,
  );
});

describe('an NG+ run reads and plays the same after a load', () => {
  it('whatever its kept items hold, and however full it is', () => {
    const changed = [];
    const did = {};
    let full = 0;
    for (let seed = 1; seed <= 60; seed++) {
      installStatefulSeed(seed);
      const { run, steps } = dealNgPlusRun(data, seed);
      if (!run.canAddToConvoy({ type: 'Sword' })) full++;
      let twin = loaded(run.toJSON());
      changed.push(...reloadChanges(run.toJSON()).map((d) => `seed ${seed} at the start${d}`));
      for (const [name, dice] of steps) {
        // The same step on the run that stayed open and on the one just loaded.
        const before = JSON.stringify(run.toJSON());
        for (const army of [run, twin]) {
          installStatefulSeed(dice);
          STEPS[name](army, createSeededRng(dice));
        }
        const now = run.toJSON();
        if (JSON.stringify(now) !== before) did[name] = (did[name] || 0) + 1;
        const apart = differences(readable(now), readable(twin.toJSON()));
        changed.push(...apart.map((d) => `seed ${seed}, ${name} after a load${d}`));
        twin = loaded(now);
        const reread = differences(readable(now), readable(twin.toJSON()));
        changed.push(...reread.map((d) => `seed ${seed}, a load after ${name}${d}`));
      }
    }
    expect(changed.slice(0, 20)).toEqual([]);
    // Every kind of step was really taken, and some armies had no room.
    expect(Object.keys(did).sort()).toEqual(Object.keys(STEPS).sort());
    expect(full).toBeGreaterThan(5);
  }, 60_000);
});

describe('an old save is converted once', () => {
  // The first load brings it up to date; from then on a load changes nothing.
  it.each(['pre344-five-abilities-midbattle.json', 'pre473-prologue-start.json'])('%s', (name) => {
    const old = JSON.parse(
      readFileSync(new URL(`../fixtures/saves/${name}`, import.meta.url), 'utf8'),
    );
    expect(reloadChanges(loaded(old).toJSON())).toEqual([]);
  });
});
