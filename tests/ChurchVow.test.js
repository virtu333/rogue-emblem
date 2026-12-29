// One vow per church (playtest 2026-09-28, Wave 4): Promotion or a minor blessing.
import { describe, expect, it } from 'vitest';
import { RunManager } from '../src/engine/RunManager.js';
import { blessingHandout, handoutWarning } from '../src/engine/ConsumableHandout.js';
import { createUnit, resolvePromotionTargets } from '../src/engine/UnitManager.js';
import {
  promoteAtChurch,
  churchPromotionBlock,
  churchKindleBlock,
  churchReviveBlock,
  kindleAtChurch,
  reviveAtChurch,
} from '../src/engine/ChurchCommands.js';
import {
  churchBlessingBlock,
  churchBlessingOffers,
  churchVow,
  churchVowCommitNote,
  churchVowStatusLine,
  takeChurchBlessing,
} from '../src/engine/ChurchVow.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const tier1 = data.blessings.blessings.filter((b) => b.tier === 1).map((b) => b.id);

function run({ blessings = [] } = {}) {
  const rm = new RunManager(data);
  rm.startRun({ runSeed: 77 });
  rm.activeBlessings = blessings.map((id) => ({ id }));
  rm.gold = 99999;
  const unit = createUnit(
    data.classes.find((c) => c.name === 'Fighter'),
    10,
    data.weapons,
    {
      name: 'Bram',
    },
  );
  unit.faction = 'player';
  rm.roster.push(unit);
  const target = resolvePromotionTargets(unit, data.classes, data.lords)[0];
  return { rm, unit, target };
}

describe('Field Medic with full bags', () => {
  /** Every bag full; `free` places left in the convoy. */
  function packed(free) {
    const { rm } = run();
    const poultice = () => structuredClone(rm.getConsumableTemplate('Poultice'));
    for (const u of rm.roster) u.consumables = [poultice(), poultice(), poultice()];
    const room = rm.getConvoyCapacities().consumables - free;
    rm.convoy.consumables = Array.from({ length: room }, poultice);
    const node = Array.from({ length: 40 }, (_, i) => `c${i}`).find((id) =>
      churchBlessingOffers(rm, id, data).some((b) => b.id === 'field_medic'),
    );
    return { rm, node, all: rm.roster.length };
  }
  const medic = data.blessings.blessings.find((b) => b.id === 'field_medic');

  it.each([
    ['all fit', 9, 0],
    ['one fits', 1, null],
    ['none fits', 0, null],
  ])('%s: warned before, reported after, and the vow holds over a reload', (_, free, none) => {
    const { rm, node, all } = packed(free);
    const lost = none ?? all - free;
    const warning = handoutWarning(blessingHandout(rm, medic));
    if (lost) expect(warning).toContain(`${lost} of ${all} Poultices would be lost`);
    else expect(warning).toBe('');
    const before = rm.convoy.consumables.length;
    const result = takeChurchBlessing(rm, node, 'field_medic', data);
    expect(result.ok).toBe(true);
    const after = RunManager.fromJSON(JSON.parse(JSON.stringify(rm.toJSON())), data);
    expect(after.convoy.consumables.length - before).toBe(all - lost);
    expect(after.roster.every((u) => u.consumables.length === 3)).toBe(true);
    if (lost) expect(result.message).toContain(`No room: ${lost} of ${all} Poultices lost.`);
    else expect(result.message).not.toContain('lost');
    expect(churchVow(after, node)).toBe('blessing');
    expect(after.blessingHistory.at(-1).details.overflow ?? 0).toBe(lost);
    // A later recruit still gets one, once.
    const recruit = { ...structuredClone(after.roster[0]), consumables: [] };
    after.grantRecruitBlessingConsumables(recruit);
    after.grantRecruitBlessingConsumables(recruit);
    expect(recruit.consumables.map((c) => c.name)).toEqual(['Poultice']);
  });

  it('room made in one bag takes one more off the warning', () => {
    const { rm, all } = packed(0);
    rm.roster[1].consumables.pop();
    expect(blessingHandout(rm, medic)).toMatchObject({ toBelts: 1, toConvoy: 0, lost: all - 1 });
  });
});

describe('the church vow', () => {
  it('the altar offers up to three tier-1 blessings the run does not hold, the same each visit', () => {
    const { rm } = run({ blessings: [tier1[0]] });
    const offers = churchBlessingOffers(rm, 'c1', data).map((b) => b.id);
    expect(offers.length).toBe(Math.min(3, tier1.length - 1));
    expect(offers.every((id) => tier1.includes(id) && id !== tier1[0])).toBe(true);
    expect(churchBlessingOffers(rm, 'c1', data).map((b) => b.id)).toEqual(offers);
    const all = run({ blessings: tier1 }).rm;
    expect(churchBlessingOffers(all, 'c1', data)).toEqual([]);
  });

  it('taking a blessing applies it now and closes promotion at this church only', () => {
    const { rm, unit, target } = run();
    const gold = rm.gold;
    expect(churchBlessingOffers(rm, 'c1', data).map((b) => b.id)).toContain('coin_of_fate');
    const result = takeChurchBlessing(rm, 'c1', 'coin_of_fate', data);
    expect(result.ok).toBe(true);
    expect(rm.gold).toBe(gold + 500); // Advance Pay's gold now (its +250 waits for the next act)
    expect(rm.getActiveBlessingIds()).toContain('coin_of_fate');
    expect(churchVow(rm, 'c1')).toBe('blessing');
    expect(churchPromotionBlock(rm, unit, 'c1', data)).toMatch(
      /Blessing: this altar promotes no one/,
    );
    expect(promoteAtChurch(rm, unit, 'c1', target, data).ok).toBe(false);
    // Once: the same altar gives no second blessing.
    const other = churchBlessingOffers(rm, 'c1', data)[0];
    expect(takeChurchBlessing(rm, 'c1', other.id, data).ok).toBe(false);
    // Another church is its own vow.
    expect(churchPromotionBlock(rm, unit, 'c2', data)).toBe('');
  });

  it('a promotion makes the vow; the blessings close, further promotions stay open', () => {
    const { rm, unit, target } = run();
    expect(promoteAtChurch(rm, unit, 'c1', target, data).ok).toBe(true);
    expect(churchVow(rm, 'c1')).toBe('promote');
    const offer = churchBlessingOffers(rm, 'c1', data)[0];
    expect(churchBlessingBlock(rm, 'c1', offer.id, data)).toMatch(/Promotion/);
    expect(takeChurchBlessing(rm, 'c1', offer.id, data).ok).toBe(false);
    expect(rm.getActiveBlessingIds()).not.toContain(offer.id);
  });

  it('a blessing not offered here is refused', () => {
    const { rm } = run();
    expect(takeChurchBlessing(rm, 'c1', 'forbidden_tome', data).ok).toBe(false);
    expect(churchVow(rm, 'c1')).toBeNull();
  });

  it('the vow survives a save and load, and each act starts with fresh churches', () => {
    const { rm } = run();
    takeChurchBlessing(rm, 'c1', churchBlessingOffers(rm, 'c1', data)[0].id, data);
    const restored = RunManager.fromJSON(JSON.parse(JSON.stringify(rm.toJSON())), data);
    expect(churchVow(restored, 'c1')).toBe('blessing');
    restored.advanceAct();
    expect(churchVow(restored, 'c1')).toBeNull();
  });
});

describe("Harrow's Chapel (the prologue run)", () => {
  function prologueRun() {
    const rm = new RunManager(data, null);
    rm.startPrologue(data, data.prologue);
    rm.completeBattle(rm.roster, 'prologue_0', 0);
    rm.completeBattle(rm.roster, 'prologue_1', 0);
    rm.currentNodeId = 'prologue_2b';
    return rm;
  }

  const ids = (rm) => churchBlessingOffers(rm, 'prologue_2b', data).map((b) => b.id);

  it('gives one of its three blessings, kept over a reload; the others close', () => {
    const rm = prologueRun();
    expect(ids(rm)).toEqual(['field_medic', 'blessed_vigor', 'steady_hands']);
    for (const id of ids(rm)) expect(churchBlessingBlock(rm, 'prologue_2b', id, data)).toBe('');
    expect(takeChurchBlessing(rm, 'prologue_2b', 'coin_of_fate', data).ok).toBe(false);
    const edric = rm.roster.find((u) => u.name === 'Edric');
    const hp = edric.stats.HP;
    expect(takeChurchBlessing(rm, 'prologue_2b', 'blessed_vigor', data).ok).toBe(true);
    expect(edric.stats.HP).toBe(hp + 4);
    const again = RunManager.fromJSON(JSON.parse(JSON.stringify(rm.toJSON())), data);
    expect(again.getActiveBlessingIds()).toEqual(['blessed_vigor']);
    expect(again.roster.find((u) => u.name === 'Edric').stats.HP).toBe(hp + 4);
    expect(takeChurchBlessing(again, 'prologue_2b', 'field_medic', data).ok).toBe(false);
  });

  it('Field Medic hands a Poultice to everyone there', () => {
    const rm = prologueRun();
    rm.arriveAtPrologueNode('prologue_2b');
    const count = (u) => (u.consumables || []).filter((c) => c.name === 'Poultice').length;
    const before = rm.roster.map(count);
    takeChurchBlessing(rm, 'prologue_2b', 'field_medic', data);
    expect(rm.roster.map((u) => u.name)).toEqual(['Edric', 'Gaspar', 'Tamsin']);
    expect(rm.roster.map(count)).toEqual(before.map((n) => n + 1));
  });

  it('says how long it lasts and never speaks of promotion', () => {
    const rm = prologueRun();
    const lines = [churchVowStatusLine(rm, 'prologue_2b')];
    lines.push(churchVowCommitNote(rm, 'prologue_2b', 'blessing'));
    takeChurchBlessing(rm, 'prologue_2b', 'steady_hands', data);
    lines.push(churchVowStatusLine(rm, 'prologue_2b'));
    for (const line of lines) {
      expect(line).toContain('until the prologue ends');
      expect(line).not.toMatch(/promot/i);
    }
    expect(lines[2]).not.toBe(lines[0]);
  });

  it('no Kindle (the Eclipse sleeps), and revival still works for gold', () => {
    const rm = prologueRun();
    expect(rm.isEclipseActive()).toBe(false);
    expect(churchKindleBlock(rm, 'prologue_2b')).not.toBe('');
    expect(kindleAtChurch(rm, 'prologue_2b').ok).toBe(false);
    const gaspar = rm.roster.find((u) => u.name === 'Gaspar');
    rm.roster = rm.roster.filter((u) => u !== gaspar);
    rm.fallenUnits.push(gaspar);
    rm.gold = 99999;
    expect(churchReviveBlock(rm, gaspar)).toBe('');
    expect(reviveAtChurch(rm, gaspar).ok).toBe(true);
    expect(rm.roster).toContain(gaspar);
  });
});
