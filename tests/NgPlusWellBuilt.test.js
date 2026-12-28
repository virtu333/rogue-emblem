// NG+ on a well-built save: lords back with every bag, belt and skill slot full, and full
// Barracks veterans beside them. Most tests start from fresh lords, who have room for
// everything, so what only goes wrong on a full unit was missed (outside review, 2026-12-28).
// Real RunManager on the shipped data; each test names the failure it catches.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { ngPlusRunEnd } from '../src/engine/NgPlusRun.js';
import {
  applyRunEnd,
  lordRecordId,
  normalizeNgPlusState,
  runStartOf,
} from '../src/engine/NgPlusState.js';
import { MAX_SKILLS } from '../src/utils/constants.js';

const data = loadGameData();
const from = (list, name, uid) => {
  const item = list.find((i) => i.name === name);
  if (!item) throw new Error(`no ${name} in the data`);
  return { ...structuredClone(item), uid };
};
const weapon = (name, uid) => from(data.weapons, name, uid);
const kit = (tag, weapons, accessory) => [
  ...weapons.map((name, i) => weapon(name, `${tag}-w${i}`)),
  ...[0, 1, 2].map((i) => from(data.consumables, 'Elixir', `${tag}-c${i}`)),
  from(data.accessories, accessory, `${tag}-a`),
];
const SKILLS = ['sol', 'luna', 'astra', 'vantage', 'wrath', 'adept', 'miracle', 'guard'];
const kept = (id, kind, name, keptItems) => ({
  id,
  kind,
  name,
  keptSkills: SKILLS,
  skillKinds: Object.fromEntries(SKILLS.map((s) => [s, 'skill'])),
  keptItems,
  rides: 9,
});
const edricKit = () =>
  kit('edric', ['Silver Sword', 'Steel Sword', 'Mailbane', 'Iron Sword', 'Rapier'], 'Power Ring');
const seraKit = () =>
  kit('sera', ['Glimmer', 'Brilliance', 'Heal', 'Solace', 'Sunflare'], 'Magic Ring');
const veteran = (n) => ({
  ...kept(
    `vet-${n}`,
    'recruit',
    n,
    kit(n, ['Silver Lance', 'Javelin', 'Steel Lance'], 'Speed Ring'),
  ),
  className: 'Soldier',
  growths: { HP: 60, STR: 50, MAG: 10, SKL: 45, SPD: 45, DEF: 40, RES: 20, LCK: 30 },
  growthsBasis: 'innate',
  traits: [],
});

function barracks() {
  return normalizeNgPlusState({
    v: 1,
    barracks: [
      kept(lordRecordId('Edric'), 'lord', 'Edric', edricKit()),
      kept(lordRecordId('Sera'), 'lord', 'Sera', seraKit()),
      veteran('Bram'),
      veteran('Odile'),
    ],
    bring: ['vet-Bram', 'vet-Odile'],
  });
}
function begin(state = barracks()) {
  const run = new RunManager(data, { deadlyArsenal: 1 });
  run.startRun({
    runSeed: 21,
    difficultyId: 'lunatic',
    autoSelectBlessing: false,
    applyBlessingsAtStart: false,
    ngPlus: runStartOf(state),
  });
  return run;
}
/** Take `id` at the shrine: its boons, then its price. */
function bless(run, id) {
  const blessing = structuredClone(data.blessings.blessings.find((b) => b.id === id));
  run.blessingSelectionTelemetry = { offeredBlessings: [blessing] };
  run._blessingChosen = false;
  expect(run.chooseBlessing(id)).toBe(true);
}
const reload = (run) => RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), data);
const lord = (run, name) => run.roster.find((u) => u.name === name);
const known = (unit) => [...unit.skills, ...(unit.benchedSkills || [])];
/** Every item the army holds, wherever it is. */
const armyItems = (run) => [
  ...run.roster.flatMap((u) => [
    ...(u.inventory || []),
    ...(u.consumables || []),
    ...(u.accessory ? [u.accessory] : []),
  ]),
  ...run.convoy.weapons,
  ...run.convoy.consumables,
  ...run.accessories,
];
const armyUids = (run) => armyItems(run).map((i) => i.uid);
const keptUids = (state) => state.barracks.map((r) => r.keptItems.map((i) => i.uid));

describe('the run a full Barracks starts', () => {
  it('fills every slot, or these tests prove nothing', () => {
    const run = begin();
    expect(run.roster.map((u) => u.name)).toEqual(expect.arrayContaining(['Bram', 'Odile']));
    for (const name of ['Edric', 'Sera']) {
      const unit = lord(run, name);
      expect(unit.inventory).toHaveLength(5);
      expect(unit.consumables).toHaveLength(3);
      expect(unit.skills).toHaveLength(MAX_SKILLS);
      expect(unit.benchedSkills.length).toBeGreaterThan(0);
    }
  });

  it('holds each kept item once from start to win, and the Barracks has each one back', () => {
    // Failure: an item with no room is dropped, or one is in two places and a win keeps it twice.
    const state = barracks();
    const before = keptUids(state);
    expect(before.map((l) => l.length)).toEqual([9, 9, 7, 7]);
    let run = begin(state);
    for (const step of ['start', 'reload', 'blessed', 'reload again', 'next act']) {
      if (step.startsWith('reload')) run = reload(run);
      if (step === 'blessed') bless(run, 'field_medic');
      if (step === 'next act') run.advanceAct();
      const uids = armyUids(run);
      expect(new Set(uids).size, step).toBe(uids.length);
      expect(uids, step).toEqual(expect.arrayContaining(before.flat()));
    }
    applyRunEnd(state, ngPlusRunEnd(run, { result: 'victory' }));
    const after = normalizeNgPlusState(JSON.parse(JSON.stringify(state)));
    expect(keptUids(after).map((l) => l.sort())).toEqual(before.map((l) => l.sort()));
    // And the same again on the next ride.
    expect(armyUids(begin(after))).toEqual(expect.arrayContaining(before.flat()));
  });
});

describe('blessings on full units', () => {
  it('War Tutelage teaches each lord a skill they lacked, in the slot its price frees', () => {
    // Failure: five full slots meant no skill at all, and the price was still paid.
    const run = begin();
    const before = Object.fromEntries(run.roster.map((u) => [u.name, known(u)]));
    bless(run, 'war_tutelage');
    for (const name of ['Edric', 'Sera']) {
      const unit = lord(run, name);
      const learned = known(unit).filter((id) => !before[name].includes(id));
      expect(learned, name).toHaveLength(1);
      expect(unit.skills, name).toContain(learned[0]);
      expect(unit.skills).toHaveLength(MAX_SKILLS);
      expect(new Set(known(unit)).size).toBe(known(unit).length);
    }
    const again = reload(run);
    for (const name of ['Edric', 'Sera'])
      expect(lord(again, name).skills).toEqual(lord(run, name).skills);
  });

  it("the lord's own skill comes back in Act III and the taught one stays known", () => {
    const run = begin();
    const own = lord(run, 'Sera').skills[0];
    bless(run, 'war_tutelage');
    expect(known(lord(run, 'Sera'))).not.toContain(own);
    const taught = lord(run, 'Sera').skills.at(-1);
    run.advanceAct();
    run.advanceAct();
    expect(lord(run, 'Sera').skills).toContain(own);
    expect(known(lord(run, 'Sera'))).toContain(taught);
  });

  it("Field Medic's Poultice goes to the convoy for a unit whose belt is full", () => {
    // Failure: a lord with three kept items got nothing.
    const run = begin();
    const poultices = () => armyItems(run).filter((i) => i.name === 'Poultice').length;
    const before = poultices();
    const inConvoy = run.convoy.consumables.length;
    bless(run, 'field_medic');
    expect(poultices()).toBe(before + run.roster.length);
    expect(run.convoy.consumables.length).toBeGreaterThan(inConvoy);
  });
});

describe('a lord revived after the personal skills came back', () => {
  it('has their own skill at once, not from the next act or reload', () => {
    const run = begin();
    const sera = lord(run, 'Sera');
    const own = sera.skills[0];
    bless(run, 'war_tutelage');
    run.roster = run.roster.filter((u) => u !== sera);
    run.fallenUnits.push(sera);
    run.advanceAct();
    run.advanceAct();
    expect(sera.skills).not.toContain(own);
    run.gold = 5000;
    expect(run.reviveFallenUnit(sera, 100)).toBe(true);
    expect(sera.skills).toContain(own);
    expect(reload(run).roster.find((u) => u.name === 'Sera').skills).toEqual(sera.skills);
  });
});

describe('a kept item from before its rules changed', () => {
  it('plays by the current rules from the start, as it would after a reload', () => {
    // Failure: a kept Breachbolt had one shot until the first reload, then three.
    const old = {
      ...weapon('Breachbolt', 'bolt'),
      uses: 1,
      usesByFaction: undefined,
    };
    const staff = {
      ...weapon('Fold Staff', 'fold'),
      useBonuses: undefined,
      maxUses: undefined,
    };
    const coin = {
      ...from(data.accessories, "Gambler's Coin", 'coin'),
      combatEffects: { gamblerCoin: true },
    };
    const run = begin(
      normalizeNgPlusState({
        v: 1,
        barracks: [kept(lordRecordId('Edric'), 'lord', 'Edric', [old, staff, coin])],
      }),
    );
    const rules = (r) =>
      ['bolt', 'fold', 'coin'].map((uid) => {
        const item = armyItems(r).find((i) => i.uid === uid);
        return [item.uses, item.usesByFaction, item.useBonuses, item.maxUses, item.combatEffects];
      });
    const fresh = [
      weapon('Breachbolt'),
      weapon('Fold Staff'),
      from(data.accessories, "Gambler's Coin"),
    ].map((i) => [i.uses, i.usesByFaction, i.useBonuses, i.maxUses, i.combatEffects]);
    expect(rules(run)).toEqual(fresh);
    expect(rules(reload(run))).toEqual(fresh);
  });
});

describe('spending gold', () => {
  it.each([NaN, undefined, -50, Infinity])('refuses an amount of %s', (amount) => {
    const run = begin();
    run.gold = 300;
    expect(run.spendGold(amount)).toBe(false);
    expect(run.gold).toBe(300);
  });
});
