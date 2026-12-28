// A returning lord whose kept gear and starting gear do not fit one bag (playtest 2026-12-28:
// "Cael has 4 of his ng+ stuff plus the default" weapon, his Oathlance gone from the bag).
// Real RunManager on the shipped data; each test names the failure it catches.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { ngPlusRunEnd, startNgPlusRun } from '../src/engine/NgPlusRun.js';
import {
  applyRunEnd,
  lordRecordId,
  normalizeNgPlusState,
  runStartOf,
} from '../src/engine/NgPlusState.js';
import { packView } from '../src/ui/ngPlusModel.js';

const data = loadGameData();
const item = (list, name, uid) => ({ ...structuredClone(list.find((i) => i.name === name)), uid });
const weapon = (name, uid) => item(data.weapons, name, uid);
const record = (name, keptItems, pack) => ({
  id: lordRecordId(name),
  kind: 'lord',
  name,
  keptSkills: [],
  skillKinds: {},
  keptItems,
  rides: 5,
  ...(pack ? { pack } : {}),
});

function start(records, startingLords = { commander: 'Rowan', partner: 'Cael' }) {
  const rm = new RunManager(data, { startingLords, deadlyArsenal: 1 });
  rm.startRun({
    runSeed: 3,
    applyBlessingsAtStart: false,
    difficultyId: 'lunatic',
    ngPlus: runStartOf(normalizeNgPlusState({ v: 1, barracks: records })),
  });
  return rm;
}
const lord = (rm, name) => rm.roster.find((u) => u.name === name);
const uids = (items) => items.map((i) => i.uid);
const names = (items) => items.map((i) => i.name);
const CAEL_KIT = () => [
  weapon('Silver Axe', 'c1'),
  weapon('Keen Axe', 'c2'),
  weapon('Hand Axe', 'c3'),
  weapon('Hammer', 'c4'),
  weapon('Oathlance', 'c5'),
];
const CAEL_UIDS = ['c1', 'c2', 'c3', 'c4', 'c5'];

describe('a full bag at an NG+ start', () => {
  it('keeps every kept weapon in the bag; the starting weapon goes to the convoy', () => {
    const rm = start([record('Cael', CAEL_KIT())]);
    const cael = lord(rm, 'Cael');
    expect(uids(cael.inventory).sort()).toEqual(CAEL_UIDS);
    expect(names(rm.convoy.weapons)).toEqual(['Iron Axe']);
    // The starting axe was in hand: he holds one he can fight with, and it is his bag's own.
    expect(cael.inventory).toContain(cael.weapon);
    expect(cael.weapon.type).toBe('Axe');
    const loaded = RunManager.fromJSON(JSON.parse(JSON.stringify(rm.toJSON())), data);
    expect(uids(lord(loaded, 'Cael').inventory).sort()).toEqual(CAEL_UIDS);
    expect(names(loaded.convoy.weapons)).toEqual(['Iron Axe']);
  });

  it('does the same for a lord who joins later', () => {
    const rm = start([record('Cael', CAEL_KIT())], { commander: 'Edric', partner: 'Sera' });
    const def = data.lords.find((l) => l.name === 'Cael');
    rm.resolveThirdLord(rm._buildStartingLord(def, { isCommander: false }));
    expect(uids(lord(rm, 'Cael').inventory).sort()).toEqual(CAEL_UIDS);
    expect(names(rm.convoy.weapons)).toContain('Iron Axe');
  });

  it("never takes the last weapon a lord can fight with; what doesn't fit is in the convoy", () => {
    // Failure: a base-class Cael starts with five lances he cannot wield, unarmed.
    const lances = ['Iron Lance', 'Steel Lance', 'Javelin', 'Horsebane', 'Oathlance'];
    const rm = start([
      record(
        'Cael',
        lances.map((n, i) => weapon(n, `l${i}`)),
      ),
    ]);
    const cael = lord(rm, 'Cael');
    expect(cael.weapon?.name).toBe('Iron Axe');
    expect(cael.inventory).toHaveLength(5);
    expect(uids(rm.convoy.weapons)).toEqual(['l4']);
  });

  it('holds the weapon the Pack names, wherever it sits in the kept list', () => {
    // Failure: the last kept weapon overflowed to the convoy, so the Pack's choice was ignored.
    const kit = CAEL_KIT().slice(0, 4);
    kit.push(weapon('Steel Axe', 'held'));
    const rm = start([record('Cael', kit, { wield: 'held' })]);
    expect(lord(rm, 'Cael').weapon?.uid).toBe('held');
    expect(lord(rm, 'Cael').inventory[0].uid).toBe('held');
  });

  it('keeps kept consumables on the belt ahead of the starting Poultice', () => {
    const elixirs = ['e1', 'e2', 'e3'].map((uid) => item(data.consumables, 'Elixir', uid));
    const rm = start([record('Cael', elixirs)]);
    expect(uids(lord(rm, 'Cael').consumables).sort()).toEqual(['e1', 'e2', 'e3']);
    expect(names(rm.convoy.consumables)).toEqual(['Poultice']);
  });

  it('a kept signature weapon sent to the convoy never leaves its lord unarmed', () => {
    // Failure: the fresh Rapier (in hand) makes way for the kept one, which the Pack stores.
    const rm = new RunManager(data);
    const edric = rm._buildStartingLord(
      data.lords.find((l) => l.name === 'Edric'),
      { isCommander: false },
    );
    const fresh = weapon('Rapier', 'fresh');
    edric.inventory.push(fresh);
    edric.weapon = fresh;
    rm.roster = [edric];
    const state = normalizeNgPlusState({
      v: 1,
      barracks: [record('Edric', [weapon('Rapier', 'kept')], { convoy: ['kept'] })],
    });
    startNgPlusRun(rm, runStartOf(state));
    expect(uids(rm.convoy.weapons)).toEqual(['kept']);
    expect(edric.weapon?.name).toBe('Iron Sword');
  });
});

describe("two kept copies of a lord's own weapon (outside review, 2026-12-28)", () => {
  const forged = (uid, level) => ({
    ...weapon('Rapier', uid),
    _baseName: 'Rapier',
    name: `Rapier +${level}`,
    _forgeLevel: level,
  });
  const rapiers = () => [forged('r1', 1), forged('r2', 2), weapon('Steel Sword', 'ss')];
  const armyUids = (rm) =>
    uids([...rm.roster.flatMap((u) => u.inventory || []), ...rm.convoy.weapons]);
  /** Win with everyone standing: the record as the Barracks holds it afterwards. */
  function win(rm, state) {
    applyRunEnd(state, ngPlusRunEnd(rm, { result: 'victory' }));
    return normalizeNgPlusState(JSON.parse(JSON.stringify(state))).barracks[0].keptItems;
  }
  const begin = (pack) => {
    const state = normalizeNgPlusState({ v: 1, barracks: [record('Edric', rapiers(), pack)] });
    const rm = start(state.barracks, { commander: 'Edric', partner: 'Sera' });
    return { state, rm: RunManager.fromJSON(JSON.parse(JSON.stringify(rm.toJSON())), data) };
  };

  it('one rides, the other waits in the Barracks, and a win keeps both with their forges', () => {
    // Failure: the second copy took the first out of the army, and the win deleted it.
    const { state, rm } = begin();
    expect(armyUids(rm)).toContain('r1');
    expect(armyUids(rm)).not.toContain('r2');
    expect(rm.ngPlus.members[0].keptUids).toEqual(['r1', 'ss']);
    const kept = win(rm, state);
    expect(kept.map((i) => [i.uid, i.name])).toEqual([
      ['r1', 'Rapier +1'],
      ['r2', 'Rapier +2'],
      ['ss', 'Steel Sword'],
    ]);
  });

  it('the one the Pack holds is the one that rides, in hand', () => {
    const { state, rm } = begin({ wield: 'r2' });
    expect(lord(rm, 'Edric').weapon?.uid).toBe('r2');
    expect(armyUids(rm)).not.toContain('r1');
    expect(uids(win(rm, state))).toEqual(['r1', 'r2', 'ss']);
  });

  it('a run started by the older build and won on this one keeps the copy it had pushed out', () => {
    const { state, rm } = begin({ wield: 'r2' });
    rm.ngPlus.members[0].keptUids = ['r1', 'r2', 'ss'];
    expect(uids(win(rm, state))).toEqual(['r1', 'r2', 'ss']);
  });

  it('still drops the copy that rode once the player sells it', () => {
    // Failure: the protection above brings back a weapon the player gave up.
    for (const older of [false, true]) {
      const { state, rm } = begin({ wield: 'r2' });
      if (older) rm.ngPlus.members[0].keptUids = ['r1', 'r2', 'ss'];
      const edric = lord(rm, 'Edric');
      edric.inventory = edric.inventory.filter((i) => i.uid !== 'r2');
      edric.weapon = edric.inventory[0];
      expect(uids(win(rm, state))).toEqual(['r1', 'ss']);
    }
  });

  it('the Pack says only one rides', () => {
    expect(packView(record('Edric', rapiers()), data).legendNote).toContain(
      'Only one Rapier rides',
    );
    expect(packView(record('Edric', rapiers(), { home: ['r1'] }), data).legendNote).toBe('');
  });
});
