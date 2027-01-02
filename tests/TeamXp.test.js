// Team XP ("+N XP All" on a gold reward) levels the whole roster away from the
// battlefield's level-up cards. It used to do so silently: a unit reaching Lv 10
// learned its class skill (or found all five slots full) and nothing said so.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notices = [];
vi.mock('../src/ui/MobileRewards.js', () => ({
  MobileRewards: class {
    constructor() {
      this.steps = [];
    }
    showNotice(notice) {
      notices.push(notice);
    }
    destroy() {}
    open() {}
    render() {}
    renderSaveFailure() {}
  },
}));

import { awardTeamXp } from '../src/engine/TeamXp.js';
import { createUnit } from '../src/engine/UnitManager.js';
import { RunManager } from '../src/engine/RunManager.js';
import { prepareBattleRewards } from '../src/engine/PendingBattleRewards.js';
import { levelUpRow } from '../src/ui/levelUpList.js';
import { PendingRewardController } from '../src/ui/PendingRewardController.js';
import { loadGameData } from './testData.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
import { installFakeDom } from './helpers/fakeDom.js';

const data = loadGameData();
const cls = (name) => data.classes.find((c) => c.name === name);
// The Myrmidon's class skill comes at Lv 10 (data, not the code under test).
const vantage = cls('Myrmidon').learnableSkills.find((e) => e.level === 10).skillId;
const vantageName = data.skills.find((s) => s.id === vantage).name;

function myrmidon(name, level, xp, skills = []) {
  const unit = createUnit(cls('Myrmidon'), level, data.weapons);
  Object.assign(unit, { name, xp, skills: [...skills], faction: 'player' });
  return unit;
}
const five = data.skills
  .filter((s) => s.id !== vantage)
  .slice(0, 5)
  .map((s) => s.id);

describe('awardTeamXp', () => {
  it('names who levelled, what they gained, and the class skill learned', () => {
    const kira = myrmidon('Kira', 9, 90);
    const hpBefore = kira.stats.HP;
    const report = awardTeamXp([kira], 25, data.classes);
    expect(kira.level).toBe(10);
    expect(kira.skills).toContain(vantage);
    expect(report).toHaveLength(1);
    expect(report[0]).toMatchObject({ fromLevel: 9, toLevel: 10, learned: [vantage], blocked: [] });
    expect(report[0].gains.HP || 0).toBe(kira.stats.HP - hpBefore);
  });

  it('a class skill that finds all five slots full is named, once', () => {
    const rowan = myrmidon('Rowan', 9, 90, five);
    const report = awardTeamXp([rowan], 25, data.classes);
    expect(rowan.skills).toEqual(five);
    expect(rowan.benchedSkills).toEqual([vantage]); // kept, not lost
    expect(report[0].blocked).toEqual([vantage]);
    // The next level-up retries it silently, as the battlefield card does.
    rowan.xp = 90;
    const again = awardTeamXp([rowan], 25, data.classes);
    expect(again[0].toLevel).toBe(11);
    expect(again[0].blocked).toEqual([]);
  });

  it('units that neither level nor learn are left out; no XP, no report', () => {
    const idle = myrmidon('Idle', 3, 0);
    expect(awardTeamXp([idle], 25, data.classes)).toEqual([]);
    expect(idle.xp).toBe(25);
    expect(awardTeamXp([myrmidon('Kira', 9, 90)], 0, data.classes)).toEqual([]);
  });
});

describe('claiming a team XP reward from the route map', () => {
  function setup() {
    const localStore = createFakeStorage();
    vi.stubGlobal('localStorage', localStore);
    const runManager = new RunManager(data);
    runManager.startRun();
    const scene = {
      gameData: data,
      runManager,
      registry: { get: (k) => (k === 'activeSlot' ? 1 : null) },
      events: { once() {}, off() {} },
    };
    prepareBattleRewards(runManager, data, { isElite: false, goldEarned: 0 });
    return scene;
  }

  it('says who levelled before moving on, and moves on only after Continue', () => {
    notices.length = 0;
    const s = setup();
    const kira = myrmidon('Kira', 9, 90);
    s.runManager.roster.push(kira);
    s.runManager.pendingBattleReward.choices = [{ type: 'gold', goldAmount: 10, xpAmount: 25 }];
    const onComplete = vi.fn();
    const c = new PendingRewardController(s, { onLeave: vi.fn(), onComplete });
    c.activateReward(0);
    expect(kira.skills).toContain(vantage);
    expect(notices).toHaveLength(1);
    expect(notices[0].title).toBe('Team XP');
    const row = notices[0].rows.find((r) => r.unit === kira);
    expect(row.entry).toMatchObject({ fromLevel: 9, toLevel: 10, learned: [vantage] });
    expect(onComplete).not.toHaveBeenCalled();
    notices[0].onContinue();
    expect(onComplete).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});

describe('a class mastered in the battle', () => {
  const perk = { name: 'Front Rank', mods: { defBonus: 1 } };
  function open({ xpAmount }) {
    notices.length = 0;
    vi.stubGlobal('localStorage', createFakeStorage());
    const runManager = new RunManager(data);
    runManager.startRun();
    const [edric, other] = runManager.roster;
    edric.xp = 90;
    other.xp = 0;
    const scene = {
      gameData: data,
      runManager,
      registry: { get: (k) => (k === 'activeSlot' ? 1 : null) },
      events: { once() {}, off() {} },
    };
    prepareBattleRewards(runManager, data, { isElite: false, goldEarned: 0 });
    runManager.pendingBattleReward.choices = [{ type: 'gold', goldAmount: 10, xpAmount }];
    const onComplete = vi.fn();
    runManager.classesMastered = [edric, other].map((u) => ({
      name: u.name,
      className: u.className,
      perk,
    }));
    const c = new PendingRewardController(scene, { onLeave: vi.fn(), onComplete });
    return { c, onComplete, edric, other };
  }

  it('shares the page of the levels the reward gave, a row a unit', () => {
    const { c, onComplete, edric, other } = open({ xpAmount: 25 });
    c.activateReward(0);
    expect(notices).toHaveLength(1);
    expect(notices[0].title).toBe('Team XP');
    const told = notices[0].rows.map((r) => [r.unit.name, !!r.entry, r.mastery?.className]);
    expect(told).toEqual([
      [edric.name, true, edric.className],
      [other.name, false, other.className],
    ]);
    // Read once: the page does not come back.
    notices[0].onContinue();
    expect(notices).toHaveLength(1);
    expect(onComplete).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('has the page to itself when the reward gave no level', () => {
    const { c, onComplete } = open({ xpAmount: 0 });
    c.activateReward(0);
    expect(notices.map((n) => [n.title, n.rows.length])).toEqual([['Class mastered', 2]]);
    notices[0].onContinue();
    expect(onComplete).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});

describe('a row of the notice', () => {
  const show = (row) => levelUpRow(row, { scene: null, gameData: data });
  beforeEach(() => installFakeDom(vi));
  afterEach(() => vi.unstubAllGlobals());
  const gainsOf = (item) => item.querySelector('.lu-gains')?.children.map((c) => c.textContent);

  it('says the level, each stat that grew with what it is now, and the skill learned', () => {
    const kira = myrmidon('Kira', 9, 90);
    const [entry] = awardTeamXp([kira], 25, data.classes);
    const item = show({ unit: kira, entry });
    expect(item.querySelector('strong').textContent).toBe('Kira');
    expect(item.querySelector('.lu-level').textContent).toBe('Lv 9 → 10');
    const grown = ['HP', 'MAG', 'STR', 'SKL', 'SPD', 'DEF', 'RES', 'LCK']
      .filter((stat) => entry.gains[stat])
      .map((stat) => `${stat} ${kira.stats[stat]} +${entry.gains[stat]}`);
    expect(grown.length).toBeGreaterThan(0);
    expect(gainsOf(item)).toEqual(grown);
    expect(item.textContent).toContain(`Learned ${vantageName}`);
  });

  it('names a class skill that found every slot full', () => {
    const rowan = myrmidon('Rowan', 9, 90, five);
    const [entry] = awardTeamXp([rowan], 25, data.classes);
    expect(show({ unit: rowan, entry }).querySelector('.lu-news').textContent).toContain(
      vantageName,
    );
  });

  it('a class mastered says its perk and what it gives; without a level, no "Lv"', () => {
    const kira = myrmidon('Kira', 3, 0);
    const perk = { name: 'Front Rank', mods: { defBonus: 1 } };
    const item = show({ unit: kira, mastery: { className: 'Myrmidon', perk } });
    expect(item.querySelector('.lu-level')).toBeNull();
    expect(item.querySelector('.lu-news').textContent).toBe(
      'Mastered Myrmidon: Front Rank, +1 Def',
    );
  });
});
