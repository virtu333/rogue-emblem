// The draft screens' content (src/ui/choiceContent.js): comparisons, cues,
// "for whom", tarot and banner copy. Pure: no DOM, no RNG, no mutation.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { createRecruitUnit } from '../src/engine/UnitManager.js';
import {
  createBossLordUnit,
  generateBossRecruitCandidates,
} from '../src/engine/BossRecruitSystem.js';
import { RunManager } from '../src/engine/RunManager.js';
import {
  CHOICE_STATS,
  ROSTER_ROLES,
  blessingCardContent,
  candidateCards,
  candidateCue,
  candidateStatBoard,
  difficultyBannerContent,
  growthHints,
  rewardForWhom,
  rosterGaps,
  unitLines,
  unitRoles,
  weaponMarks,
} from '../src/ui/choiceContent.js';
import { itemIconId } from '../src/ui/itemIcons.js';
import { DIFFICULTY_IDS } from '../src/engine/DifficultyEngine.js';
import { rungModifierRules } from '../src/engine/RevivalStoneRoad.js';

let data;
beforeAll(() => {
  data = loadGameData();
});
afterEach(() => vi.restoreAllMocks());

const stats = (o) => ({ HP: 20, STR: 5, MAG: 1, SKL: 5, SPD: 5, DEF: 5, RES: 1, LCK: 3, ...o });
function recruit(className, name = className, level = 5) {
  const cls = data.classes.find((c) => c.name === className);
  const unit = createRecruitUnit({ name, className, level }, cls, data.weapons, null, null, null, data.classes); // prettier-ignore
  unit.faction = 'player';
  return unit;
}

describe('candidateStatBoard', () => {
  it('marks the strict leader of each stat and scales bars to the draft', () => {
    const board = candidateStatBoard([
      { stats: stats({ STR: 9, SPD: 7 }) },
      { stats: stats({ STR: 4, SPD: 7 }) },
      { stats: stats({ STR: 6, SPD: 3 }) },
    ]);
    const str = board.map((b) => b.stats.find((r) => r.stat === 'STR'));
    expect(str.map((r) => r.best)).toEqual([true, false, false]);
    // Bars run against the draft's best (at least 10, so small numbers stay small).
    expect(str[0].ratio).toBeCloseTo(0.9);
    expect(str[1].ratio).toBeCloseTo(0.4);
    // A top value two candidates share is still "best"; one all share is not.
    const spd = board.map((b) => b.stats.find((r) => r.stat === 'SPD'));
    expect(spd.map((r) => r.best)).toEqual([true, true, false]);
    const def = board.map((b) => b.stats.find((r) => r.stat === 'DEF'));
    expect(def.every((r) => !r.best)).toBe(true);
    expect(board[0].stats.map((r) => r.stat)).toEqual(CHOICE_STATS);
  });
  it('has nothing to be best against with one candidate, and tolerates thin units', () => {
    const [only] = candidateStatBoard([{ stats: { HP: 20 } }]);
    expect(only.stats.every((r) => !r.best && r.value === 0 && r.ratio === 0)).toBe(true);
    expect(only.hp).toMatchObject({ current: 20, max: 20, fill: 1 });
    expect(candidateStatBoard(null)).toEqual([]);
  });
  it('shows current HP against max', () => {
    const [unit] = candidateStatBoard([{ stats: stats({ HP: 20 }), currentHP: 5 }]);
    expect(unit.hp.fill).toBeCloseTo(0.25);
  });
});

describe('growthHints', () => {
  it('names the two fastest growths of at least 40%', () => {
    expect(growthHints({ growths: { HP: 60, STR: 45, SPD: 70, LCK: 20 } })).toEqual(['SPD', 'HP']);
    expect(growthHints({ growths: { HP: 30, STR: 35 } })).toEqual([]);
    expect(growthHints({})).toEqual([]);
  });
  it('feeds the board', () => {
    const [b] = candidateStatBoard([{ stats: stats(), growths: { SPD: 70, SKL: 60 } }]);
    expect(b.stats.filter((r) => r.grows).map((r) => r.stat)).toEqual(['SKL', 'SPD']);
  });
});

describe('roster cue', () => {
  it('names the highest-priority gap a candidate fills, never pushy', () => {
    const roster = [recruit('Myrmidon', 'A'), recruit('Cleric', 'B')];
    const gaps = rosterGaps(roster);
    expect(gaps).not.toContain('healer');
    expect(gaps).toContain('flier');
    expect(candidateCue(recruit('Pegasus Knight'), roster)).toEqual({
      role: 'flier',
      text: 'Your army lacks a flier',
    });
    expect(candidateCue(recruit('Cleric', 'C'), roster)).toBeNull();
    expect(candidateCue(recruit('Myrmidon', 'D'), roster)).toBeNull();
  });
  it('orders roles healer first', () => {
    expect(ROSTER_ROLES[0].id).toBe('healer');
    // An empty army lacks everything; a mounted healer reads as the healer.
    const staffFlier = {
      moveType: 'Flying',
      proficiencies: [{ type: 'Staff', rank: 'Prof' }],
      inventory: [{ name: 'Heal', type: 'Staff' }],
    };
    expect(candidateCue(staffFlier, [])?.role).toBe('healer');
  });

  // A weapon role (healer, mage, archer) takes the rank and a weapon of that type to
  // use it. Loadouts are by design (a boss lord gets one tier weapon); the cue must
  // not promise an archer who has no bow.
  describe('weapon roles need the weapon', () => {
    // Everything but an archer: healer, flier, mage, cavalry, armor, dancer (the test
    // helper builds without the skills catalog, so the Dancer's innate dance is added).
    const noArcher = () => {
      const army = ['Cleric', 'Pegasus Knight', 'Mage', 'Cavalier', 'Knight', 'Dancer'].map((c) =>
        recruit(c),
      );
      army.at(-1).skills.push('dance');
      return army;
    };
    const voss = () => {
      const lord = data.lords.find((l) => l.name === 'Voss');
      const cls = data.classes.find((c) => c.name === lord.class);
      return createBossLordUnit(lord, cls, data.weapons, 8, null, {
        act: 'act2',
        classes: data.classes,
      });
    };

    it('the fixture army lacks only an archer', () => {
      expect(rosterGaps(noArcher())).toEqual(['archer']);
    });

    it('boss lord Voss (Ranger, sword only) is not offered as the archer', () => {
      const unit = voss();
      expect(unit.proficiencies.map((p) => p.type)).toContain('Bow');
      expect(unit.inventory.map((w) => w.type)).toEqual(['Sword']);
      expect(unitRoles(unit)).not.toContain('archer');
      expect(candidateCue(unit, noArcher())).toBeNull();
      // Hand him a bow and he is one.
      unit.inventory.push({ ...data.weapons.find((w) => w.name === 'Iron Bow') });
      expect(candidateCue(unit, noArcher())).toEqual({
        role: 'archer',
        text: 'Your army lacks an archer',
      });
    });

    it('a generated Archer still fills the gap', () => {
      expect(candidateCue(recruit('Archer'), noArcher())).toEqual({
        role: 'archer',
        text: 'Your army lacks an archer',
      });
    });

    it('a Sage with only a tome reads as a mage, not a healer', () => {
      const sage = recruit('Sage');
      expect(sage.inventory.map((w) => w.type)).not.toContain('Staff');
      expect(candidateCue(sage, [recruit('Myrmidon')])).toEqual({
        role: 'magic',
        text: 'Your army lacks a mage',
      });
    });

    it('Holy Knight (lance only) and Assassin/Warrior (no bow) cover no weapon role', () => {
      for (const name of ['Holy Knight', 'Assassin', 'Warrior']) {
        const roles = unitRoles(recruit(name));
        expect(roles, name).not.toContain('healer');
        expect(roles, name).not.toContain('magic');
        expect(roles, name).not.toContain('archer');
      }
    });

    it('an army member without the weapon leaves the gap open', () => {
      // A Ranger holding only a sword does not cover the army's archer.
      const roster = [...noArcher().filter((u) => u.className !== 'Cleric'), voss()];
      expect(rosterGaps(roster)).toEqual(['healer', 'archer']);
    });
  });
});

describe('weapon marks and lines', () => {
  it('turns proficiencies into rank marks', () => {
    expect(
      weaponMarks({
        proficiencies: [
          { type: 'Sword', rank: 'Mast' },
          { type: 'Staff', rank: 'Prof' },
        ],
      }),
    ).toEqual([
      { type: 'Sword', rank: 'M', label: 'Sword Master' },
      { type: 'Staff', rank: 'P', label: 'Staff Proficient' },
    ]);
  });
  it('reads trait text through TraitSystem and skills from the catalog', () => {
    const trait = data.traits[0];
    const skill = data.skills.find((s) => s.description);
    const lines = unitLines({ traits: [trait.id, 'missing'], skills: [skill.id, skill.id] }, data);
    expect(lines).toEqual([
      { kind: 'trait', id: trait.id, name: trait.name, text: trait.description },
      { kind: 'skill', id: skill.id, name: skill.name, text: skill.description },
    ]);
  });
});

describe('candidateCards', () => {
  it('builds every card from real boss recruit candidates without touching them', () => {
    const run = new RunManager(data, null);
    run.startRun({ difficultyId: 'normal' });
    const candidates = generateBossRecruitCandidates('act2', run.roster, data, {}, []);
    const units = candidates.map((c) => c.unit);
    const before = JSON.stringify(units);
    const random = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('presentation must not roll');
    });
    const cards = candidateCards(units, {
      roster: run.roster,
      gameData: data,
      temperamentOf: (u) => `T-${u.name}`,
    });
    random.mockRestore();
    expect(JSON.stringify(units)).toBe(before);
    expect(cards).toHaveLength(units.length);
    for (const [i, card] of cards.entries()) {
      expect(card.name).toBe(units[i].name);
      expect(card.className).toBe(units[i].className);
      expect(card.temperament).toBe(`T-${units[i].name}`);
      expect(card.board.stats).toHaveLength(CHOICE_STATS.length);
      expect(card.weapons.length).toBe(units[i].proficiencies.length);
    }
  });
  it('survives a failing temperament lookup and malformed units', () => {
    const [card] = candidateCards([{ name: 'Good', stats: { HP: 20 }, className: 'Fighter' }], {
      gameData: data,
      temperamentOf: () => {
        throw new Error('no voice data');
      },
    });
    expect(card).toMatchObject({ name: 'Good', temperament: null, lines: [], weapons: [] });
  });
});

describe('rewardForWhom', () => {
  function run(roster) {
    return { roster };
  }
  it('names the wielder who gains the most attack', () => {
    const a = recruit('Myrmidon', 'Ayla');
    const b = recruit('Mercenary', 'Brom');
    b.stats.STR += 6;
    const steel = structuredClone(data.weapons.find((w) => w.name === 'Steel Sword'));
    const result = rewardForWhom({ type: 'weapon', item: steel }, run([a, b]));
    expect(result.who).toBe('For Brom');
    expect(result.detail).toMatch(/^Atk \d+ → \d+ · .*2 can wield$/);
    expect(result.tone).toBe('good');
  });
  it('beside attack, names what else changes against the weapon held', () => {
    // The playtest's ask: a weapon card said only "Atk 13 → 16". Brom swaps an Iron
    // Sword (Mt 5, Hit 90, Crit 0, Wt 5) for a Killing Edge-like blade, worked by hand.
    const brom = recruit('Mercenary', 'Brom');
    brom.stats = { ...brom.stats, STR: 10, SKL: 10, SPD: 10, LCK: 0 };
    const iron = {
      name: 'Iron Sword',
      type: 'Sword',
      tier: 'Iron',
      might: 5,
      hit: 90,
      crit: 0,
      weight: 5,
      range: '1',
      rankRequired: 'Prof',
    };
    brom.inventory = [iron];
    brom.weapon = iron;
    const blade = {
      name: 'Test Blade',
      type: 'Sword',
      tier: 'Steel',
      might: 8,
      hit: 80,
      crit: 30,
      weight: 9,
      range: '1-2',
      rankRequired: 'Prof',
    };
    const result = rewardForWhom({ type: 'weapon', item: blade }, run([brom]));
    // Atk 10+5=15 → 10+8=18; AS: weight over floor(STR/5)=2 costs 3 → 7 vs 9 → 3: −4;
    // Hit −10; Crit +30; range 1 → 1-2.
    expect(result.detail).toBe(
      'Atk 15 → 18 · AS\u00a0\u22124 · Hit\u00a0\u221210 · Crit\u00a0+30 · Range\u00a01\u00a0→\u00a01-2 · 1 can wield',
    );
    // Each piece says whether it is a gain (true), a loss (false) or neither (null), so the
    // card can colour it: Atk up, AS down, Hit down, Crit up, range and count neutral.
    expect(result.parts.map((p) => p.better)).toEqual([true, false, false, true, null, null]);
    // A heavier weapon that hits less hard is worse in Atk even when speed and hit improve.
    const weak = { ...blade, name: 'Weak Blade', might: 2, weight: 1, hit: 100, crit: 0 };
    const weakParts = rewardForWhom({ type: 'weapon', item: weak }, run([brom])).parts;
    expect(weakParts[0]).toEqual({ text: 'Atk 15 → 12', better: false });
    expect(weakParts.find((p) => p.text.startsWith('AS')).better).toBe(true);
    expect(weakParts.find((p) => p.text.startsWith('Hit')).better).toBe(true);
    // Nothing else changes: attack alone.
    const same = { ...iron, name: 'Iron Sword Copy', might: 6 };
    expect(rewardForWhom({ type: 'weapon', item: same }, run([brom])).detail).toBe(
      'Atk 15 → 16 · 1 can wield',
    );
  });
  it('says plainly when no one can wield it', () => {
    const lance = structuredClone(
      data.weapons.find((w) => w.type === 'Lance' && w.tier === 'Silver'),
    );
    const result = rewardForWhom({ type: 'weapon', item: lance }, run([recruit('Myrmidon')]));
    expect(result).toMatchObject({
      who: 'No one can wield it',
      detail: 'Needs Lance proficiency',
      tone: 'bad',
    });
  });
  it('a stat booster says the stat and amount, never who should take it', () => {
    // The playtest's steer: "SPD +2 · Anouk grows it best". A fast grower is no
    // reason to take a flat bonus now; the recipient step shows before → after.
    const anouk = recruit('Myrmidon', 'Anouk');
    const brom = recruit('Fighter', 'Brom');
    anouk.growths.SPD = 95;
    brom.growths.SPD = 5;
    const boosters = data.consumables.filter((c) => c.effect === 'statBoost');
    expect(boosters.length).toBeGreaterThan(5);
    for (const item of boosters) {
      const result = rewardForWhom({ type: 'consumable', item }, run([brom, anouk]));
      expect(result, item.name).toEqual({
        who: 'Any unit · permanent',
        detail: `${item.stat} +${item.value}`,
        tone: 'good',
      });
    }
    const speedwing = boosters.find((c) => c.name === 'Fleet Plume');
    expect(rewardForWhom({ type: 'consumable', item: speedwing }, run([brom, anouk])).detail).toBe('SPD +2'); // prettier-ignore
  });
  it('covers staves, forge stones, supplies, boosters, gold and skipping', () => {
    const cleric = recruit('Cleric', 'Mira');
    const heal = structuredClone(data.weapons.find((w) => w.type === 'Staff' && w.name === 'Heal'));
    expect(rewardForWhom({ type: 'weapon', item: heal }, run([cleric])).who).toBe('For Mira');
    const myr = recruit('Myrmidon', 'Ayla');
    const stone = { type: 'Whetstone', name: 'Might Whetstone', forgeStat: 'might' };
    expect(rewardForWhom({ type: 'forge', item: stone }, run([myr])).who).toMatch(/can take it$/);
    const booster = data.consumables.find((c) => c.effect === 'statBoost');
    expect(rewardForWhom({ type: 'consumable', item: booster }, run([myr])).who).toBe(
      'Any unit · permanent',
    );
    expect(rewardForWhom({ type: 'gold', goldAmount: 100, xpAmount: 25 }, run([])).detail).toBe(
      '+25 XP to every unit',
    );
    expect(rewardForWhom({ type: 'skip' }, run([])).who).toBe('Your vault');
    expect(rewardForWhom({ type: 'accessory', item: data.accessories[0] }, run([])).who).toBe(
      'Any unit',
    );
  });
});

describe('blessings and difficulty', () => {
  it('reads a blessing as a tarot card', () => {
    const b = data.blessings.blessings.find((x) => x.tier === 3);
    const card = blessingCardContent({ ...b, rolledCost: { label: ' -20% battle gold ' } });
    expect(card).toMatchObject({
      name: b.name,
      tier: 3,
      numeral: 'III',
      boon: b.description,
      cost: '-20% battle gold',
      lore: b.lore,
    });
    expect(blessingCardContent({ name: 'X', tier: 1 }).cost).toBe('');
    expect(blessingCardContent(null)).toBeNull();
  });
  it("names a pact blessing's fixed price as a pact on the card", () => {
    const tome = data.blessings.blessings.find((x) => x.pact);
    expect(tome).toBeTruthy();
    const label = 'Churches cannot revive the fallen this run';
    const card = blessingCardContent({ ...tome, rolledCost: { label, kind: 'pact' } });
    expect(card).toMatchObject({ pact: true, costLabel: 'Pact', cost: label });
    const plain = data.blessings.blessings.find((x) => !x.pact && x.tier >= 2);
    expect(blessingCardContent({ ...plain, rolledCost: { label: 'x' } }).costLabel).toBe('Cost');
  });
  /** A rung as the difficulty screen builds it (DifficultySelectScene._buildModes). */
  const rung = (id, extra = {}) => {
    const mode = data.difficulty.modes[id];
    return {
      id,
      label: mode.label,
      acts: mode.actsIncluded,
      roadEnd: mode.roadEnd,
      rules: rungModifierRules(data, id),
      locked: false,
      ...extra,
    };
  };
  const cells = (list) => list.map((c) => `${c.value} ${c.label}`);

  it('sets out what the rungs are compared by, each number under the same heading', () => {
    // Written by hand from difficulty.json.
    const dusk = difficultyBannerContent(rung('dusk'), 1);
    expect(cells(dusk.foes)).toEqual(['+1 per map', '+1 level', '+2 boss level']);
    expect(cells(dusk.you)).toEqual(['−5% gold', '−10% XP', '+8% prices']);
    expect(dusk.foesNote).toBe('');
    const night = difficultyBannerContent(rung('hard'), 2);
    expect(cells(night.foes)).toEqual(['+1 per map', '+1 level', '+3 boss level', '+1 stats']);
    expect(cells(night.you)).toEqual(['−10% gold', '−20% XP', '+15% prices']);
    // Act I has no stat bonus there: the numbers never stand without saying so.
    expect(night.foesNote).toBe('Act I eases in');
  });

  it('says what a rung pays once: on its banner, or with the terms when the banner cannot', () => {
    expect(difficultyBannerContent(rung('dusk'), 1).reward).toBe('+15% Valor and Supply');
    expect(difficultyBannerContent(rung('hard'), 2).reward).toBe('+50% Valor and Supply');
    // Locked: the banner says how to open it.
    const locked = difficultyBannerContent(rung('lunatic', { locked: true, lockReason: 'Win' }), 3);
    expect(locked).toMatchObject({ reward: '', locked: true, lockReason: 'Win', rank: 4 });
    expect(cells(locked.you).at(-1)).toBe('+100% Valor, Supply');
    // First Light pays less: a term of the run, never a boast on its banner.
    const first = difficultyBannerContent(rung('normal'), 0);
    expect(first.reward).toBe('');
    expect(cells(first.you)).toEqual(['−20% Valor, Supply']);
  });

  it('draws the road from the acts the rung walks to who waits at the end', () => {
    const road = (id) => difficultyBannerContent(rung(id), 0).road;
    expect(road('normal')).toEqual({
      acts: ['I', 'II', 'III'],
      end: 'the Lieutenant',
      label: 'The road: Acts I to III, then the Lieutenant.',
    });
    expect(road('dusk')).toMatchObject({ acts: ['I', 'II', 'III', 'IV'], end: 'the Lieutenant' });
    expect(road('hard').label).toBe('The road: Acts I to IV, then the Entity.');
    expect(road('lunatic').end).toBe('the Entity');
  });

  it('loses no rule: each is a number, a line on the terms, or a line behind "more rules"', () => {
    for (const id of DIFFICULTY_IDS) {
      const mode = rung(id);
      const content = difficultyBannerContent(mode, 0);
      const told = mode.rules.filter((r) => r.cell).map((r) => r.text);
      const shown = [...content.lines, ...content.more.flatMap((g) => g.lines)];
      expect([...told, ...shown].sort(), id).toEqual(mode.rules.map((r) => r.text).sort());
      const numbers = content.foes.length + content.you.length + (content.reward ? 1 : 0);
      expect(numbers, id).toBe(told.length);
      expect(content.moreCount, id).toBe(content.more.flatMap((g) => g.lines).length);
    }
    // First Light's two are read where they are; the rest open under four headings.
    expect(difficultyBannerContent(rung('normal'), 0)).toMatchObject({ moreCount: 0, more: [] });
    expect(difficultyBannerContent(rung('normal'), 0).lines).toHaveLength(2);
    expect(difficultyBannerContent(rung('lunatic'), 3).more.map((g) => g.title)).toEqual([
      'Foes',
      'Bosses',
      'Maps',
      'Your army',
    ]);
  });
});

describe('reward item art', () => {
  it('every reward card resolves to its own item icon (the atlas, not legacy art)', () => {
    expect(itemIconId({ type: 'weapon', item: { name: 'Steel Sword', type: 'Sword' } })).toBe(
      'steel-sword',
    );
    expect(itemIconId({ type: 'consumable', item: { name: 'Fleet Plume', type: 'Consumable' } })).toBe('fleet-plume'); // prettier-ignore
    expect(itemIconId({ type: 'accessory', item: { name: "Veteran's Crest", type: 'Accessory' } })).toBe('veterans-crest'); // prettier-ignore
    expect(itemIconId({ type: 'consumable', item: { name: 'Herb', type: 'Consumable', effect: 'cure' } })).toBe('herb'); // prettier-ignore
    expect(itemIconId({ type: 'forge', item: { name: 'Prismatic Stone', type: 'Whetstone' } })).toBe('prismatic-stone'); // prettier-ignore
    expect(itemIconId({ type: 'gold' })).toBe('gold');
    expect(itemIconId({ type: 'skip' })).toBe('gold');
    expect(itemIconId({ type: 'weapon', item: { name: 'Odd', type: 'Breath' } })).toBe(
      'generic-breath',
    );
  });
});
