// An old save is converted everywhere, not in most places.
//
// A saved run keeps the same item or unit in many places: the roster, the convoy, a reward not
// yet taken, a shop's stock, and in a battle the checkpoint, its Vision anchors and every rewind
// point. Conversions kept missing one of them (#302, #356, #362, #477), and each time the player
// met the old thing again by one road and the new thing by another.
//
// Items: real runs are saved at every stop, every item name in the save that was ever renamed is
// put back to its old name wherever it is found, and the load must give the same run as the save
// that never had an old name. So a new place that stores names is covered the day a run writes
// it. The other item conversions are held to the same rule on a suspended battle.
//
// Units: a table says how far each conversion reaches. It is measured, so it cannot drift.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadGameData } from '../testData.js';
import { ClaimingRunDriver } from '../sim/ClaimingRunDriver.js';
import { installStatefulSeed, restoreStatefulRandom } from '../../sim/lib/StatefulRNG.js';
import { RunManager } from '../../src/engine/RunManager.js';
import { ITEM_NAMES_REVISION, ITEM_RENAMES } from '../../src/engine/ItemNameMigration.js';
import { expandTimelinePatches } from '../../src/engine/BattleTimeline.js';
import { diffBattleState } from '../../src/engine/BattleStateDelta.js';

const data = loadGameData();
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/saves/${name}`, import.meta.url), 'utf8'));
const copy = (value) => JSON.parse(JSON.stringify(value));
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  // Saves carry the time (a run's records, a conversion's note), and two loads of one save are
  // compared: the clock stands still.
  vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
});
afterEach(() => {
  restoreStatefulRandom();
  vi.restoreAllMocks();
});

const load = (saved) => copy(RunManager.fromJSON(copy(saved), data).toJSON());

/** Call `visit(value, path)` on everything in a save; a returned value replaces what was there. */
function mapSave(value, visit, path = '') {
  const next = visit(value, path);
  if (next !== undefined) return next;
  if (Array.isArray(value)) return value.map((v) => mapSave(v, visit, `${path}[]`));
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, mapSave(v, visit, `${path}.${k}`)]),
  );
}

/** The timeline's rewind points as whole states (they are stored as patches). */
function wholeStates(saved) {
  const next = copy(saved);
  const expanded = expandTimelinePatches(next.battleInProgress?.timeline);
  if (expanded) next.battleInProgress.timeline = copy(expanded.payload);
  return next;
}

/** The save an old build would have written: `edit` applied to whole states, patches after. */
function asOldBuildSaved(saved, edit) {
  const old = edit(wholeStates(saved));
  const stored = saved.battleInProgress?.timeline?.snapshots || {};
  const snapshots = old.battleInProgress?.timeline?.snapshots;
  for (const [id, { base }] of Object.entries(stored))
    if (base) snapshots[id] = { base, patch: diffBattleState(snapshots[base], snapshots[id]) };
  return old;
}

// --- Items: renamed -----------------------------------------------------------------------

const ITEM_NAMES = new Set(
  [...data.weapons, ...data.consumables, ...data.accessories].map((item) => item.name),
);
const OLD_NAME = new Map(
  Object.entries(ITEM_RENAMES)
    .filter(([, now]) => ITEM_NAMES.has(now))
    .map(([old, now]) => [now, old]),
);

/**
 * Places the rename leaves alone, each with why that is right today. The reason is checked
 * against the rename revision: a new rename reads this list again.
 */
const NOT_RENAMED = {
  '.legendaryGrants[]':
    'the ledger is newer than the last rename of a legendary, so no save holds an old name in ' +
    'it. The next rename of a legendary has to convert it, or that legendary drops twice',
};
const NOT_RENAMED_CHECKED_AT = 4;
/** A rewind point's history says what was seen then, "Heal (3)" and all: words, not items. */
const HISTORY_WORDS = /^\.battleInProgress\..*\.items\[\]$/;

function putOldNamesBack(saved, touched) {
  const old = asOldBuildSaved(saved, (whole) =>
    mapSave(whole, (value, path) => {
      if (typeof value !== 'string' || path in NOT_RENAMED || HISTORY_WORDS.test(path))
        return undefined;
      const [, base, suffix = ''] = /^(.*?)( [+-]\d+)?$/.exec(value) || [];
      if (!OLD_NAME.has(base)) return undefined;
      touched.add(path.replace(/\.[^.[]*\d[^.[]*/g, '.*'));
      return OLD_NAME.get(base) + suffix;
    }),
  );
  delete old.itemNamesRevision;
  return old;
}

/** Real runs, saved whenever the driver gives the run something to hold and after each node. */
async function playedSaves({ seed, difficultyId }) {
  const saves = [];
  installStatefulSeed(seed);
  // The run's own seed too: left out, startRun takes the clock's and every test run differs.
  const driver = new ClaimingRunDriver(data, {
    invincibility: true,
    runOptions: { difficultyId, runSeed: seed },
  });
  driver.init();
  const run = driver.runManager;
  const take = () => saves.push(copy(run.toJSON()));
  // Rewards and recruits come and go inside one node, so they are caught as they are set.
  for (const key of ['pendingBattleReward', 'pendingBossRecruit', 'contractOwed']) {
    let held = run[key];
    Object.defineProperty(run, key, {
      enumerable: true,
      configurable: true,
      get: () => held,
      set(value) {
        held = value;
        if (value) take();
      },
    });
  }
  const afterNode = driver._afterNode.bind(driver);
  driver._afterNode = (...args) => {
    const result = afterNode(...args);
    take();
    return result;
  };
  await driver.run();
  restoreStatefulRandom();
  return saves;
}

/** Every renamed item back under its old name loads as the run it was. */
function expectSameRun(saved, touched) {
  const old = putOldNamesBack(saved, touched);
  const converted = wholeStates(load(old));
  expect(converted).toEqual(wholeStates(load(saved)));
}

describe('a renamed item', () => {
  it('is renamed in every place a played run stores it', async () => {
    const touched = new Set();
    let saves = 0;
    for (const [seed, difficultyId] of [
      [1, 'hard'],
      [2, 'normal'],
      // Takes a start gift that hands out a scroll since renamed (Gale Cut).
      [64, 'hard'],
    ])
      for (const saved of await playedSaves({ seed, difficultyId })) {
        // Nobody falls in these runs, so one of the army stands in for the fallen.
        saved.fallenUnits = [{ ...copy(saved.roster[0]), name: 'Fallen' }];
        expectSameRun(saved, touched);
        saves++;
      }
    // The runs really stored renamed items in more than the bags.
    expect(saves).toBeGreaterThan(60);
    const places = [...touched].join('\n');
    for (const place of [
      '.roster[].inventory',
      '.convoy.',
      '.pendingBattleReward.',
      '.fallenUnits',
      '.blessingHistory[].details.granted[]',
    ])
      expect(places, place).toContain(place);
  }, 120_000);

  it.each(['pre344-five-abilities-midbattle.json', 'pre473-prologue-start.json'])(
    'is renamed all through %s: the battle with its rewind points, the prologue’s shops',
    (name) => {
      const touched = new Set();
      const current = load(fixture(name));
      expectSameRun(current, touched);
      const places = [...touched].join('\n');
      expect(places).toContain(
        name.includes('midbattle') ? '.battleInProgress.timeline.' : '.prologueStock[]',
      );
    },
  );

  it('the places left alone were looked at again for the latest rename', () => {
    expect(
      ITEM_NAMES_REVISION,
      'a new rename: check each place in NOT_RENAMED against it, then raise NOT_RENAMED_CHECKED_AT',
    ).toBe(NOT_RENAMED_CHECKED_AT);
  });
});

// --- Items: changed -----------------------------------------------------------------------

const catalog = (name) =>
  copy([...data.weapons, ...data.accessories].find((item) => item.name === name));

/**
 * The conversions of a whole save, by the function RunManager.fromJSON calls
 * (itself, or through SavedItemRules.migrateSavedItemRules). `old` is the item
 * as an older build saved it; `isOld` recognises one; `now` is what it becomes.
 */
const ITEM_CONVERSIONS = {
  migrateSavedGamblerCoins: {
    old: { ...catalog("Gambler's Coin"), combatEffects: { gamblerCoin: true } },
    isOld: (item) => item.combatEffects?.gamblerCoin === true,
  },
  migrateSavedPerBattleWeapons: {
    old: { ...catalog('Breachbolt'), uses: 1, usesByFaction: undefined },
    isOld: (item) => item.name === 'Breachbolt' && item.uses === 1,
  },
  migrateSavedStaffUseRules: {
    old: { ...catalog('Fold Staff'), useBonuses: undefined, maxUses: undefined },
    isOld: (item) => item.name === 'Fold Staff' && !item.maxUses && !item.useBonuses,
  },
  migrateSavedLegendaryRelics: {
    old: { ...catalog('Oathblade'), special: 'Attacks twice consecutively' },
    isOld: (item) => item.special === 'Attacks twice consecutively',
  },
  settleGeminiRingsIn: {
    old: { ...catalog('Gemini Ring'), effects: {} },
    isOld: (item) => item.name === 'Gemini Ring' && !item.geminiApplied,
  },
};
/** Conversions of the whole save covered elsewhere in this file. */
const OTHER_CONVERSIONS = ['migrateSavedItemNames'];

describe('a changed item', () => {
  it('every conversion of a whole save has its case here', () => {
    const callsIn = (file) => {
      const source = readFileSync(new URL(`../../src/engine/${file}`, import.meta.url), 'utf8');
      return [...source.matchAll(/^ {2,4}(\w+)\(saved(?:, gameData)?\);/gm)].map((m) => m[1]);
    };
    const whole = callsIn('RunManager.js');
    expect(whole).toContain('migrateSavedItemRules');
    const called = [
      ...whole.filter((name) => name !== 'migrateSavedItemRules'),
      ...callsIn('SavedItemRules.js'),
    ];
    expect(called.length).toBeGreaterThan(3);
    expect([...called].sort()).toEqual(
      [...Object.keys(ITEM_CONVERSIONS), ...OTHER_CONVERSIONS].sort(),
    );
  });

  it.each(Object.entries(ITEM_CONVERSIONS))(
    '%s reaches every item in a suspended battle, every rewind point included',
    (_name, { old, isOld }) => {
      const isItem = (v) => isRecord(v) && typeof v.uid === 'string' && typeof v.type === 'string';
      const places = new Set();
      // Every item in the save becomes the old one, each keeping its own uid.
      const saved = asOldBuildSaved(
        load(fixture('pre344-five-abilities-midbattle.json')),
        (whole) =>
          mapSave(whole, (value, path) => {
            if (!isItem(value)) return undefined;
            places.add(path);
            return copy({ ...old, uid: value.uid });
          }),
      );
      expect(isOld(old)).toBe(true);
      expect([...places].filter((p) => p.includes('.timeline.snapshots.')).length).toBeGreaterThan(
        2,
      );
      const left = [];
      mapSave(wholeStates(load(saved)), (value, path) => {
        if (isRecord(value) && isOld(value)) left.push(path);
      });
      expect([...new Set(left)]).toEqual([]);
    },
  );
});

// --- Units --------------------------------------------------------------------------------

// Where a saved run keeps its own units.
const UNIT_PLACES = {
  roster: /^\.roster\[\]$/,
  fallen: /^\.fallenUnits\[\]$/,
  laidToRest: /^\.laidToRest\[\]$/,
  checkpoint: /^\.battleInProgress\.checkpoint\.(player|escaped|nonDeployed)Units\[\]$/,
  visionAnchor: /^\.battleInProgress\.checkpoint\.\w*[vV]isionSnapshot\.(player|escaped|nonDeployed)Units\[\]$/, // prettier-ignore
  rewindPoint: /^\.battleInProgress\.timeline\.snapshots\.\w+\.(player|escaped|nonDeployed)Units\[\]$/, // prettier-ignore
};
const ARMY = ['roster', 'fallen'];
const EVERY_COPY = [...ARMY, 'checkpoint', 'visionAnchor', 'rewindPoint'];

const strippedArt = { weaponArtId: 'gone', weaponArtIds: ['gone'], weaponArtSources: ['innate'] };

/**
 * Each conversion of a unit: an old unit, how to tell one, and the places a load converts.
 * A conversion that stops at the army is one a battle can finish without: the units come back to
 * the roster when it ends and the next load converts them. One that changes what a unit can do
 * in the battle has to reach every copy, or Resume, a rewind and Continue from Map disagree.
 */
const UNIT_CONVERSIONS = {
  settleLoadout: {
    reaches: EVERY_COPY,
    age: (u) =>
      Object.assign(u, { skills: ['shove', 'pull', 'blink', 'smite'], benchedSkills: [] }),
    isOld: (u) => ['shove', 'pull', 'blink', 'smite'].every((id) => u.skills.includes(id)),
  },
  migrateUnitTraits: {
    // A battle's copies are converted as they are put on the map (BattleSnapshotState).
    reaches: ARMY,
    age: (u) => {
      u.traits = ['hardy'];
      delete u.traitRulesVersion;
    },
    isOld: (u) => u.traits?.length > 0 && !u.traitRulesVersion,
  },
  migrateSkillIds: {
    reaches: ARMY,
    age: (u) => Object.assign(u, { skills: ['Renewal Aura'], benchedSkills: [] }),
    isOld: (u) => u.skills.includes('Renewal Aura'),
  },
  migrateClassInnateSkills: {
    reaches: ARMY,
    only: 'Thief',
    age: (u) => Object.assign(u, { skills: [], benchedSkills: [] }),
    isOld: (u) => !u.skills.includes('steal'),
  },
  migrateClassLearnableSkills: {
    reaches: ARMY,
    only: 'Thief',
    age: (u) => Object.assign(u, { level: 12, skills: ['steal'], benchedSkills: [] }),
    isOld: (u) => u.skills.length + (u.benchedSkills?.length || 0) < 2,
  },
  migrateUnitClassState: {
    reaches: ARMY,
    age: (u) => Object.assign(u, { tier: 'old' }),
    isOld: (u) => u.tier === 'old',
  },
  migrateWeaponArtItemState: {
    reaches: ARMY,
    age: (u) => u.inventory.forEach((item) => Object.assign(item, strippedArt)),
    isOld: (u) => u.inventory.some((item) => item.weaponArtId === 'gone'),
  },
};
/** Not a battle's concern: the split predates suspended battles altogether. */
const OLDER_THAN_SUSPEND = ['migrateInventorySplit'];

describe('a changed unit', () => {
  it('every conversion RunManager applies to units is in the table', () => {
    const own = Object.getOwnPropertyNames(RunManager).filter((name) => name.startsWith('migrate'));
    const listed = [...Object.keys(UNIT_CONVERSIONS), ...OLDER_THAN_SUSPEND];
    expect(
      own.filter((name) => !listed.includes(name)),
      'new: say which copies of a unit it converts',
    ).toEqual([]);
  });

  it.each(Object.entries(UNIT_CONVERSIONS))(
    '%s converts exactly the copies the table says',
    (_name, { reaches, only, age, isOld }) => {
      const base = fixture('pre344-five-abilities-midbattle.json');
      const thief = base.roster.find((u) => u.className === 'Thief');
      base.fallenUnits = [{ ...copy(thief), name: 'Fallen' }];
      base.laidToRest = [{ ...copy(thief), name: 'Resting' }];
      const placeOf = (path) =>
        Object.keys(UNIT_PLACES).find((place) => UNIT_PLACES[place].test(path));

      const aged = new Set();
      const saved = asOldBuildSaved(load(base), (whole) =>
        mapSave(whole, (value, path) => {
          const place = isRecord(value) && placeOf(path);
          if (!place || (only && value.className !== only)) return undefined;
          const unit = copy(value);
          age(unit);
          expect(isOld(unit)).toBe(true);
          aged.add(place);
          return unit;
        }),
      );
      expect([...aged].sort()).toEqual(Object.keys(UNIT_PLACES).sort());

      const stillOld = new Set();
      mapSave(wholeStates(load(saved)), (value, path) => {
        const place = isRecord(value) && placeOf(path);
        if (place && (!only || value.className === only) && isOld(value)) stillOld.add(place);
      });
      const converted = Object.keys(UNIT_PLACES).filter((place) => !stillOld.has(place));
      expect(converted).toEqual(reaches);
    },
  );
});
