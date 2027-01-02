import { describe, it, expect, vi } from 'vitest';
import { loadGameData } from './testData.js';
import {
  getAvailableTiers,
  generateChallenger,
  calculateArenaReward,
  canFight,
  arenaEntryBlock,
  getArenaWeapon,
  getMaxFights,
  getArenaDistance,
  generateMercenaryCandidates,
  getMercenaryPrice,
  getMercenaryPriceRange,
  calculateArenaXP,
} from '../src/engine/ColosseumEngine.js';
import { generateNodeMap } from '../src/engine/NodeMapGenerator.js';
import { NODE_TYPES, ACT_SEQUENCE, ACT_CONFIG } from '../src/utils/constants.js';
import { getClassInnateSkills } from '../src/engine/UnitManager.js';

const gameData = loadGameData();
const colosseumData = gameData.colosseum;

// Seeded RNG for deterministic tests (Mulberry32)
function makeRng(seed = 42) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let v = Math.imul(t ^ (t >>> 15), 1 | t);
    v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

describe('ColosseumEngine', () => {
  describe('getAvailableTiers', () => {
    it('returns Bronze and Silver for Act 1', () => {
      const tiers = getAvailableTiers('act1', colosseumData);
      const names = tiers.map(([name]) => name);
      expect(names).toContain('bronze');
      expect(names).toContain('silver');
      expect(names).not.toContain('gold');
      expect(names).not.toContain('platinum');
    });

    it('returns Bronze/Silver/Gold for Act 2', () => {
      const tiers = getAvailableTiers('act2', colosseumData);
      const names = tiers.map(([name]) => name);
      expect(names).toContain('bronze');
      expect(names).toContain('silver');
      expect(names).toContain('gold');
      expect(names).not.toContain('platinum');
    });

    it('returns all 4 tiers for Act 3+', () => {
      const tiers = getAvailableTiers('act3', colosseumData);
      expect(tiers).toHaveLength(4);
      const names = tiers.map(([name]) => name);
      expect(names).toEqual(['bronze', 'silver', 'gold', 'platinum']);
    });

    it('returns all 4 tiers for Act 4', () => {
      const tiers = getAvailableTiers('act4', colosseumData);
      expect(tiers).toHaveLength(4);
    });

    it('returns empty for invalid act', () => {
      expect(getAvailableTiers('invalid', colosseumData)).toEqual([]);
    });

    it('returns empty for missing data', () => {
      expect(getAvailableTiers('act1', null)).toEqual([]);
    });
  });

  describe('generateChallenger', () => {
    it('always sends a foe who can strike back, in every act and rung', () => {
      const unarmed = new Set();
      for (const act of ['act1', 'act2', 'act3', 'act4'])
        for (const rung of ['normal', 'lunatic'])
          for (let seed = 1; seed <= 60; seed++) {
            const { unit, weapon } = generateChallenger(12, colosseumData.arena.tiers.gold, act, gameData.enemies, gameData.classes, gameData.weapons, rung, colosseumData, makeRng(seed), gameData.difficulty); // prettier-ignore
            if (getArenaWeapon(unit) === null || getArenaWeapon(unit) !== weapon)
              unarmed.add(unit.className);
          }
      expect([...unarmed]).toEqual([]);
    });

    const bronzeTier = colosseumData.arena.tiers.bronze;
    const silverTier = colosseumData.arena.tiers.silver;
    const goldTier = colosseumData.arena.tiers.gold;

    it('generates a challenger with correct class from act pool', () => {
      const rng = makeRng(123);
      const result = generateChallenger(
        5,
        bronzeTier,
        'act1',
        gameData.enemies,
        gameData.classes,
        gameData.weapons,
        null,
        colosseumData,
        rng,
      );
      expect(result.unit).toBeDefined();
      expect(result.unit.faction).toBe('enemy');
      expect(result.weapon).toBeDefined();
      // Act 1 base pool classes
      const act1Base = gameData.enemies.pools.act1.base;
      expect(act1Base).toContain(result.unit.className);
    });

    it('challenger level is within tier bounds', () => {
      for (let i = 0; i < 20; i++) {
        const result = generateChallenger(
          10,
          silverTier,
          'act2',
          gameData.enemies,
          gameData.classes,
          gameData.weapons,
          null,
          colosseumData,
          makeRng(i),
        );
        // Silver: levelOffset [0, 2], so level should be 10 to 12
        expect(result.unit.level).toBeGreaterThanOrEqual(10);
        expect(result.unit.level).toBeLessThanOrEqual(12);
      }
    });

    it('applies difficulty level bonus on hard', () => {
      const rng = makeRng(42);
      const normal = generateChallenger(
        5,
        bronzeTier,
        'act1',
        gameData.enemies,
        gameData.classes,
        gameData.weapons,
        null,
        colosseumData,
        rng,
      );
      const hard = generateChallenger(
        5,
        bronzeTier,
        'act1',
        gameData.enemies,
        gameData.classes,
        gameData.weapons,
        'hard',
        colosseumData,
        makeRng(42),
      );
      // Hard adds +1 level bonus
      expect(hard.unit.level).toBeGreaterThanOrEqual(normal.unit.level);
    });

    it('act 3+ can generate promoted class challengers', () => {
      // Run many trials to hit a promoted class
      let foundPromoted = false;
      for (let i = 0; i < 100; i++) {
        const result = generateChallenger(
          15,
          goldTier,
          'act3',
          gameData.enemies,
          gameData.classes,
          gameData.weapons,
          null,
          colosseumData,
          makeRng(i),
        );
        if (result.unit.tier === 'promoted') {
          foundPromoted = true;
          break;
        }
      }
      expect(foundPromoted).toBe(true);
    });

    it('lunatic challengers have minimum skills', () => {
      const rng = makeRng(1);
      const result = generateChallenger(
        10,
        silverTier,
        'act2',
        gameData.enemies,
        gameData.classes,
        gameData.weapons,
        'lunatic',
        colosseumData,
        rng,
      );
      expect(result.unit.skills.length).toBeGreaterThanOrEqual(1);
    });

    it('applies promoted post-levels when computed challenger level is above base cap', () => {
      const promotedClass = gameData.classes.find(
        (c) => c.tier === 'promoted' && typeof c.promotesFrom === 'string',
      );
      expect(promotedClass).toBeTruthy();
      const forcedPromotedPools = {
        pools: {
          act3: {
            base: [],
            promoted: [promotedClass.name],
          },
        },
      };
      const fixedTier = { levelOffset: [0, 0], xpMultiplier: 1.0 };

      const result = generateChallenger(
        25,
        fixedTier,
        'act3',
        forcedPromotedPools,
        gameData.classes,
        gameData.weapons,
        null,
        colosseumData,
        makeRng(0),
      );

      expect(result.unit.tier).toBe('promoted');
      expect(result.unit.level).toBeGreaterThan(1);
    });

    it('keeps fresh promote level when effective level is at or below the promotion threshold', () => {
      const promotedClass = gameData.classes.find(
        (c) => c.tier === 'promoted' && typeof c.promotesFrom === 'string',
      );
      expect(promotedClass).toBeTruthy();
      const forcedPromotedPools = {
        pools: {
          act3: {
            base: [],
            promoted: [promotedClass.name],
          },
        },
      };
      const fixedTier = { levelOffset: [0, 0], xpMultiplier: 1.0 };

      const result = generateChallenger(
        10, // RECRUIT_PROMOTION_BASE_LEVEL — promotion threshold
        fixedTier,
        'act3',
        forcedPromotedPools,
        gameData.classes,
        gameData.weapons,
        null,
        colosseumData,
        makeRng(0),
      );

      expect(result.unit.tier).toBe('promoted');
      expect(result.unit.level).toBe(1);
    });

    it('matches promoted entrant strength: effective level 20 yields promoted level ~10 (regression)', () => {
      // Old code split at BASE_CLASS_LEVEL_CAP (20), so any realistic entrant
      // produced promoted-level-1 challengers — trivially weak for a promoted
      // entrant. The split must use the game-wide promotion threshold (10).
      const promotedClass = gameData.classes.find(
        (c) => c.tier === 'promoted' && typeof c.promotesFrom === 'string',
      );
      const forcedPromotedPools = {
        pools: { act3: { base: [], promoted: [promotedClass.name] } },
      };
      const fixedTier = { levelOffset: [0, 0], xpMultiplier: 1.0 };

      const result = generateChallenger(
        20, // promoted entrant at promoted level 10 (effective 10 + 10)
        fixedTier,
        'act3',
        forcedPromotedPools,
        gameData.classes,
        gameData.weapons,
        null,
        colosseumData,
        makeRng(0),
      );

      expect(result.unit.tier).toBe('promoted');
      expect(result.unit.level).toBe(10);
    });
  });

  describe('calculateArenaReward', () => {
    const silverTier = colosseumData.arena.tiers.silver;
    const goldTier = colosseumData.arena.tiers.gold;

    it('awards gold and XP on win', () => {
      const reward = calculateArenaReward(silverTier, 'win', 50, 0, colosseumData);
      expect(reward.goldDelta).toBe(silverTier.goldReward);
      expect(reward.xpGained).toBe(Math.round(50 * silverTier.xpMultiplier));
    });

    it('loses entry fee on defeat', () => {
      const reward = calculateArenaReward(silverTier, 'lose', 50, 0, colosseumData);
      expect(reward.goldDelta).toBe(-silverTier.entryFee);
      expect(reward.xpGained).toBe(0);
    });

    it('charges no gold and awards modest training XP on draw', () => {
      const reward = calculateArenaReward(silverTier, 'draw', 50, 0, colosseumData);
      expect(reward.goldDelta).toBe(0);
      expect(reward.xpGained).toBe(13);
      expect(calculateArenaReward(silverTier, 'draw', 50, 2, colosseumData).xpGained).toBe(7);
    });

    it('applies XP multiplier for gold tier', () => {
      const reward = calculateArenaReward(goldTier, 'win', 50, 0, colosseumData);
      expect(reward.xpGained).toBe(65); // 50 * 1.3 = 65
    });

    it('applies diminishing returns after 2 levels gained', () => {
      const normal = calculateArenaReward(silverTier, 'win', 100, 1, colosseumData);
      const diminished = calculateArenaReward(silverTier, 'win', 100, 2, colosseumData);
      expect(diminished.xpGained).toBe(Math.round(normal.xpGained * 0.5));
    });

    it('diminishing returns apply at exact threshold', () => {
      const atThreshold = calculateArenaReward(silverTier, 'win', 100, 2, colosseumData);
      const belowThreshold = calculateArenaReward(silverTier, 'win', 100, 1, colosseumData);
      expect(atThreshold.xpGained).toBeLessThan(belowThreshold.xpGained);
    });

    it('XP is at least 1 even with diminishing returns', () => {
      const reward = calculateArenaReward(silverTier, 'win', 1, 5, colosseumData);
      expect(reward.xpGained).toBeGreaterThanOrEqual(1);
    });
  });

  describe('canFight', () => {
    const sword = { name: 'Iron Sword', type: 'Sword', rankRequired: 'Prof', range: '1' };
    const heal = { name: 'Heal', type: 'Staff', rankRequired: 'Prof', range: '1' };
    const fighter = (currentHP, extra = {}) => ({
      name: 'Kai',
      currentHP,
      proficiencies: [{ type: 'Sword', rank: 'Prof' }],
      inventory: [sword],
      weapon: sword,
      ...extra,
    });

    it('allows fight when HP > 1, under max and armed', () => {
      expect(canFight(fighter(10), 0, 3)).toBe(true);
      expect(canFight(fighter(2), 2, 3)).toBe(true);
    });

    it('rejects at 1 HP', () => {
      expect(canFight(fighter(1), 0, 3)).toBe(false);
      expect(arenaEntryBlock(fighter(1), 0, 3)).toBe('Kai needs more than 1 HP to fight.');
    });

    it('rejects at 0 HP', () => {
      expect(canFight(fighter(0), 0, 3)).toBe(false);
    });

    it('rejects when max fights reached', () => {
      expect(canFight(fighter(10), 3, 3)).toBe(false);
      expect(arenaEntryBlock(fighter(10), 3, 3)).toBe('Kai has no arena fights left this visit.');
    });

    it('rejects when over max fights', () => {
      expect(canFight(fighter(10), 5, 3)).toBe(false);
    });

    it('rejects a fighter with nothing it can attack with', () => {
      // Empty bag; only a staff; only a weapon it can't wield.
      for (const extra of [
        { inventory: [], weapon: null },
        {
          proficiencies: [
            { type: 'Sword', rank: 'Prof' },
            { type: 'Staff', rank: 'Prof' },
          ],
          inventory: [heal],
          weapon: heal,
        },
        { proficiencies: [{ type: 'Lance', rank: 'Prof' }], inventory: [sword], weapon: null },
      ]) {
        expect(canFight(fighter(10, extra), 0, 3)).toBe(false);
        expect(arenaEntryBlock(fighter(10, extra), 0, 3)).toBe('Kai has no weapon to fight with.');
      }
    });
  });

  describe('getArenaWeapon', () => {
    const glimmer = { name: 'Glimmer', type: 'Light', rankRequired: 'Prof', range: '1-2' };
    const heal = { name: 'Heal', type: 'Staff', rankRequired: 'Prof', range: '1' };
    const sera = (weapon, inventory) => ({
      proficiencies: [
        { type: 'Light', rank: 'Prof' },
        { type: 'Staff', rank: 'Prof' },
      ],
      inventory,
      weapon,
    });

    it('keeps an equipped combat weapon', () => {
      expect(getArenaWeapon(sera(glimmer, [glimmer, heal]))).toBe(glimmer);
    });

    it('draws the first combat weapon when a staff is equipped', () => {
      expect(getArenaWeapon(sera(heal, [heal, glimmer]))).toBe(glimmer);
    });

    it('is null for an unarmed or staff-only unit', () => {
      expect(getArenaWeapon(sera(null, []))).toBeNull();
      expect(getArenaWeapon(sera(heal, [heal]))).toBeNull();
      expect(getArenaWeapon(null)).toBeNull();
    });
  });

  describe('getMaxFights', () => {
    it('returns default for normal difficulty', () => {
      expect(getMaxFights('normal', colosseumData)).toBe(3);
    });

    it('returns default for null difficulty', () => {
      expect(getMaxFights(null, colosseumData)).toBe(3);
    });

    it('returns lunatic override', () => {
      expect(getMaxFights('lunatic', colosseumData)).toBe(2);
    });

    it('returns 3 for hard (no override)', () => {
      expect(getMaxFights('hard', colosseumData)).toBe(3);
    });
  });

  describe('getArenaDistance', () => {
    it('returns 1 for two melee weapons', () => {
      const sword = { range: '1' };
      const lance = { range: '1' };
      expect(getArenaDistance(sword, lance)).toBe(1);
    });

    it('returns 2 for bow vs melee', () => {
      const bow = { range: '2' };
      const sword = { range: '1' };
      expect(getArenaDistance(bow, sword)).toBe(2);
    });

    it('returns 2 for melee vs bow', () => {
      const sword = { range: '1' };
      const bow = { range: '2' };
      expect(getArenaDistance(sword, bow)).toBe(2);
    });

    it('returns 1 for 1-2 range weapons', () => {
      const javelin = { range: '1-2' };
      const sword = { range: '1' };
      expect(getArenaDistance(javelin, sword)).toBe(1);
    });

    it('returns 2 for two bows', () => {
      const bow1 = { range: '2' };
      const bow2 = { range: '2' };
      expect(getArenaDistance(bow1, bow2)).toBe(2);
    });

    it('handles siege weapons', () => {
      const siege = { range: '3-10' };
      const melee = { range: '1' };
      expect(getArenaDistance(siege, melee)).toBe(3);
    });
  });

  describe('generateMercenaryCandidates', () => {
    it.each(['Dancer', 'Hunter', 'Paladin'])(
      '%s has current and inherited class abilities before hire',
      (className) => {
        const pools = { ...gameData.recruits };
        for (const act of ACT_SEQUENCE) pools[act] = { classPool: [className] };
        const candidates = generateMercenaryCandidates(
          'act3',
          20,
          pools,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          'normal',
          colosseumData,
          makeRng(73),
          gameData.traits,
        );
        expect(candidates.length).toBeGreaterThan(0);
        const cls = gameData.classes.find((c) => c.name === className);
        const expected = [className, cls.promotesFrom]
          .filter(Boolean)
          .flatMap((name) => getClassInnateSkills(name, gameData.skills));
        expect(expected.length).toBeGreaterThan(0);
        for (const { unit } of candidates) {
          expect(unit.skills).toEqual(expect.arrayContaining(expected));
          expect(new Set(unit.skills).size).toBe(unit.skills.length);
        }
      },
    );
    it('generates 2-3 candidates', () => {
      const rng = makeRng(42);
      const candidates = generateMercenaryCandidates(
        'act1',
        5,
        gameData.recruits,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        null,
        colosseumData,
        rng,
      );
      expect(candidates.length).toBeGreaterThanOrEqual(2);
      expect(candidates.length).toBeLessThanOrEqual(3);
    });

    it('candidates have stat bonuses applied', () => {
      // We can't easily verify bonuses were applied since we don't know the base,
      // but we can verify the units are valid
      const rng = makeRng(42);
      const candidates = generateMercenaryCandidates(
        'act1',
        5,
        gameData.recruits,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        null,
        colosseumData,
        rng,
      );
      for (const { unit } of candidates) {
        expect(unit.stats).toBeDefined();
        expect(unit.faction).toBe('player');
        expect(unit.level).toBeGreaterThanOrEqual(1);
      }
    });

    it('candidates have hire costs within pricing range', () => {
      const rng = makeRng(42);
      const candidates = generateMercenaryCandidates(
        'act1',
        5,
        gameData.recruits,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        null,
        colosseumData,
        rng,
      );
      const [min, max] = colosseumData.mercenaries.pricing.act1;
      for (const { hireCost } of candidates) {
        // Base range for non-promoted Act 1 mercs (no difficulty multiplier)
        expect(hireCost).toBeGreaterThanOrEqual(min);
        // Promoted units cost more so allow promotedMultiplier
        expect(hireCost).toBeLessThanOrEqual(Math.round(max * 1.5));
      }
    });

    it('applies difficulty price multiplier', () => {
      const rng1 = makeRng(42);
      const rng2 = makeRng(42);
      const normal = generateMercenaryCandidates(
        'act1',
        5,
        gameData.recruits,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        null,
        colosseumData,
        rng1,
      );
      const hard = generateMercenaryCandidates(
        'act1',
        5,
        gameData.recruits,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        'hard',
        colosseumData,
        rng2,
      );
      // Hard mode prices should be >= normal mode prices
      for (let i = 0; i < Math.min(normal.length, hard.length); i++) {
        expect(hard[i].hireCost).toBeGreaterThanOrEqual(normal[i].hireCost);
      }
    });

    it('cross-act pool generates candidates from next act', () => {
      // Run many trials to find a class from act2 pool in act1 colosseum
      const act1Classes = new Set(gameData.recruits.act1?.classPool || []);
      const act2Classes = new Set(gameData.recruits.act2?.classPool || []);
      const onlyInAct2 = [...act2Classes].filter((c) => !act1Classes.has(c));

      if (onlyInAct2.length === 0) return; // Skip if pools are identical

      let foundCrossAct = false;
      for (let i = 0; i < 200; i++) {
        const rng = makeRng(i);
        const candidates = generateMercenaryCandidates(
          'act1',
          5,
          gameData.recruits,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          null,
          colosseumData,
          rng,
        );
        if (candidates.some(({ unit }) => onlyInAct2.includes(unit.className))) {
          foundCrossAct = true;
          break;
        }
      }
      expect(foundCrossAct).toBe(true);
    });

    it('throws for missing pools', () => {
      const rng = makeRng(42);
      expect(() =>
        generateMercenaryCandidates(
          'finalBoss',
          15,
          gameData.recruits,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          null,
          colosseumData,
          rng,
        ),
      ).toThrow(/empty mercenary class pool/i);
    });

    it('throws for missing mercenary config', () => {
      const rng = makeRng(42);
      expect(() =>
        generateMercenaryCandidates(
          'act1',
          5,
          gameData.recruits,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          null,
          null,
          rng,
        ),
      ).toThrow(/missing mercenary config/i);
    });

    it('act3 promoted class mercs are generated successfully (not empty)', () => {
      // act3 pool is 100% promoted: Hero, Falcon Knight, Wyvern Lord, Sage, Assassin, Sniper, Bishop
      const rng = makeRng(42);
      const candidates = generateMercenaryCandidates(
        'act3',
        12,
        gameData.recruits,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        null,
        colosseumData,
        rng,
      );
      expect(candidates.length).toBeGreaterThan(0);
      for (const { unit } of candidates) {
        expect(unit.stats).toBeDefined();
        expect(unit.tier).toBe('promoted');
        expect(unit.faction).toBe('player');
      }
    });

    it('act4 promoted class mercs are generated successfully', () => {
      // act4 pool: Hero, Sage, Sniper, Paladin, Wyvern Lord, Warrior, Bishop
      const rng = makeRng(99);
      const candidates = generateMercenaryCandidates(
        'act4',
        15,
        gameData.recruits,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        null,
        colosseumData,
        rng,
      );
      expect(candidates.length).toBeGreaterThan(0);
      for (const { unit } of candidates) {
        expect(unit.tier).toBe('promoted');
      }
    });

    it('act2 cross-act access does not crash on act3 promoted classes', () => {
      // act2 base pool + act3 promoted pool via crossActPoolAccess
      let totalCandidates = 0;
      for (let i = 0; i < 50; i++) {
        const rng = makeRng(i);
        const candidates = generateMercenaryCandidates(
          'act2',
          8,
          gameData.recruits,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          null,
          colosseumData,
          rng,
        );
        totalCandidates += candidates.length;
      }
      // Should produce candidates across 50 trials (mix of base + promoted)
      expect(totalCandidates).toBeGreaterThan(0);
    });

    it('promoted merc levels are consistent with RECRUIT_PROMOTION_BASE_LEVEL scaling', () => {
      // Force all-promoted pool
      const promotedPools = {
        act3: { classPool: ['Hero', 'Sage', 'Sniper'] },
        namePool: gameData.recruits.namePool,
      };
      const rng = makeRng(42);
      const lordLevel = 15; // well above RECRUIT_PROMOTION_BASE_LEVEL (10)
      const candidates = generateMercenaryCandidates(
        'act3',
        lordLevel,
        promotedPools,
        gameData.classes,
        gameData.weapons,
        gameData.skills,
        null,
        colosseumData,
        rng,
      );
      expect(candidates.length).toBeGreaterThan(0);
      for (const { unit } of candidates) {
        expect(unit.tier).toBe('promoted');
        // With lordLevel=15, merc level is 14-16.
        // promotedLevels = max(0, mercLevel - 10 - 1) = 3-5
        // unit.level after promotion = 1 + promotedLevels = 4-6
        expect(unit.level).toBeGreaterThanOrEqual(4);
        expect(unit.level).toBeLessThanOrEqual(6);
      }
    });

    it('per-candidate error isolation skips bad candidates without collapsing board', () => {
      // Mix a valid class with a broken promoted class (missing promotesFrom)
      const brokenClasses = [
        ...gameData.classes,
        { name: 'BrokenPromoted', tier: 'promoted', promotesFrom: 'NonExistentBase' },
      ];
      const mixedPools = {
        act3: { classPool: ['BrokenPromoted', 'Hero'] },
        namePool: gameData.recruits.namePool,
      };
      const deterministicColosseum = structuredClone(colosseumData);
      deterministicColosseum.mercenaries = {
        ...deterministicColosseum.mercenaries,
        candidateCount: [2, 2],
      };
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        let successRuns = 0;
        let failureRuns = 0;
        for (let seed = 0; seed < 100; seed++) {
          try {
            const candidates = generateMercenaryCandidates(
              'act3',
              12,
              mixedPools,
              brokenClasses,
              gameData.weapons,
              gameData.skills,
              null,
              deterministicColosseum,
              makeRng(seed),
            );
            successRuns++;
            expect(candidates.length).toBeGreaterThan(0);
            for (const { unit } of candidates) {
              expect(unit.stats).toBeDefined();
              expect(unit.className).not.toBe('BrokenPromoted');
            }
          } catch (err) {
            failureRuns++;
            expect(String(err?.message || err)).toMatch(/candidate generation failed/i);
          }
        }

        // With a 50/50 broken/valid pool and two picks per run, success probability
        // should stay comfortably above half while still exercising failure paths.
        expect(successRuns).toBeGreaterThanOrEqual(50);
        expect(failureRuns).toBeGreaterThan(0);

        const skipWarns = warnSpy.mock.calls.filter(
          (args) => typeof args[0] === 'string' && args[0].includes('BrokenPromoted'),
        );
        expect(skipWarns.length).toBeGreaterThan(0);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('throws when every candidate fails to generate', () => {
      const brokenClasses = [
        ...gameData.classes,
        { name: 'BrokenPromoted', tier: 'promoted', promotesFrom: 'NonExistentBase' },
      ];
      const brokenPools = {
        act3: { classPool: ['BrokenPromoted'] },
        namePool: gameData.recruits.namePool,
      };
      const deterministicColosseum = structuredClone(colosseumData);
      deterministicColosseum.mercenaries = {
        ...deterministicColosseum.mercenaries,
        candidateCount: [2, 2],
      };
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        expect(() =>
          generateMercenaryCandidates(
            'act3',
            12,
            brokenPools,
            brokenClasses,
            gameData.weapons,
            gameData.skills,
            null,
            deterministicColosseum,
            () => 0,
          ),
        ).toThrow(/candidate generation failed/i);
        const skipWarns = warnSpy.mock.calls.filter(
          (args) => typeof args[0] === 'string' && args[0].includes('BrokenPromoted'),
        );
        expect(skipWarns.length).toBeGreaterThan(0);
      } finally {
        warnSpy.mockRestore();
      }
    });

    // Use base-class-only pools to test tier cap without promoted class crashes
    const baseOnlyPools = {
      act1: { classPool: ['Fighter', 'Archer', 'Mage', 'Cavalier'], levelRange: [1, 5] },
      act2: { classPool: ['Fighter', 'Archer', 'Mage', 'Cavalier'], levelRange: [5, 10] },
      act3: { classPool: ['Fighter', 'Archer', 'Mage', 'Cavalier'], levelRange: [10, 15] },
      act4: { classPool: ['Fighter', 'Archer', 'Mage', 'Cavalier'], levelRange: [15, 20] },
      namePool: gameData.recruits.namePool,
    };

    it('Act 1 mercs have Iron weapons max (tier cap)', () => {
      for (let i = 0; i < 50; i++) {
        const rng = makeRng(i);
        const candidates = generateMercenaryCandidates(
          'act1',
          10, // High lord level that would normally produce Steel/Silver
          baseOnlyPools,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          null,
          colosseumData,
          rng,
        );
        for (const { unit } of candidates) {
          if (unit.weapon) {
            expect(unit.weapon.tier).toBe('Iron');
          }
        }
      }
    });

    it('Act 2 mercs have Steel weapons max (tier cap)', () => {
      for (let i = 0; i < 50; i++) {
        const rng = makeRng(i);
        const candidates = generateMercenaryCandidates(
          'act2',
          15,
          baseOnlyPools,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          null,
          colosseumData,
          rng,
        );
        for (const { unit } of candidates) {
          if (unit.weapon) {
            expect(['Iron', 'Steel']).toContain(unit.weapon.tier);
          }
        }
      }
    });

    it('Act 3+ mercs can have Silver weapons', () => {
      let foundSilver = false;
      for (let i = 0; i < 100; i++) {
        const rng = makeRng(i);
        const candidates = generateMercenaryCandidates(
          'act3',
          15,
          baseOnlyPools,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          null,
          colosseumData,
          rng,
        );
        for (const { unit } of candidates) {
          if (unit.weapon?.tier === 'Silver') {
            foundSilver = true;
            break;
          }
        }
        if (foundSilver) break;
      }
      expect(foundSilver).toBe(true);
    });
  });

  describe('getMercenaryPrice', () => {
    it('returns price within act range', () => {
      const [lo, hi] = colosseumData.mercenaries.pricing.act1;
      for (let i = 0; i < 50; i++) {
        const rng = makeRng(i);
        const price = getMercenaryPrice('act1', false, null, colosseumData, rng);
        expect(price).toBeGreaterThanOrEqual(lo);
        expect(price).toBeLessThanOrEqual(hi);
      }
    });

    it('promoted units cost more', () => {
      const base = getMercenaryPrice('act2', false, null, colosseumData, makeRng(42));
      const promoted = getMercenaryPrice('act2', true, null, colosseumData, makeRng(42));
      expect(promoted).toBeGreaterThan(base);
    });

    it('difficulty multiplier increases price', () => {
      const normal = getMercenaryPrice('act1', false, null, colosseumData, makeRng(42));
      const hard = getMercenaryPrice('act1', false, 'hard', colosseumData, makeRng(42));
      const lunatic = getMercenaryPrice('act1', false, 'lunatic', colosseumData, makeRng(42));
      expect(hard).toBeGreaterThan(normal);
      expect(lunatic).toBeGreaterThan(hard);
    });

    it('act4 pricing works', () => {
      const [lo, hi] = colosseumData.mercenaries.pricing.act4;
      const rng = makeRng(42);
      const price = getMercenaryPrice('act4', false, null, colosseumData, rng);
      expect(price).toBeGreaterThanOrEqual(lo);
      expect(price).toBeLessThanOrEqual(hi);
    });
  });

  describe('calculateArenaXP', () => {
    it('delegates to calculateCombatXP', () => {
      const attacker = { level: 5, tier: 'base', stats: { HP: 20 }, currentHP: 20 };
      const defender = { level: 5, tier: 'base', stats: { HP: 20 }, currentHP: 0 };
      const xp = calculateArenaXP(attacker, defender, true);
      expect(xp).toBeGreaterThan(0);
    });
  });

  describe('Node placement (via NodeMapGenerator)', () => {
    it('places at most 1 colosseum per act', () => {
      let colosseumCounts = [];
      for (let i = 0; i < 50; i++) {
        const map = generateNodeMap('act2', { name: 'Test', rows: 8 }, gameData.mapTemplates, {
          colosseumConfig: colosseumData.nodeGeneration,
        });
        const count = map.nodes.filter((n) => n.type === NODE_TYPES.COLOSSEUM).length;
        colosseumCounts.push(count);
        expect(count).toBeLessThanOrEqual(1);
      }
    });

    it('colosseum nodes are in preferred rows', () => {
      const preferred = new Set(colosseumData.nodeGeneration.preferredRows);
      for (let i = 0; i < 100; i++) {
        const map = generateNodeMap('act2', { name: 'Test', rows: 8 }, gameData.mapTemplates, {
          colosseumConfig: colosseumData.nodeGeneration,
        });
        const colosseums = map.nodes.filter((n) => n.type === NODE_TYPES.COLOSSEUM);
        for (const c of colosseums) {
          expect(preferred.has(c.row)).toBe(true);
        }
      }
    });

    it('colosseum does not replace boss, shop, or church nodes', () => {
      for (let i = 0; i < 50; i++) {
        const map = generateNodeMap('act2', { name: 'Test', rows: 8 }, gameData.mapTemplates, {
          colosseumConfig: colosseumData.nodeGeneration,
        });
        // Verify we still have a boss node
        expect(map.nodes.some((n) => n.type === NODE_TYPES.BOSS)).toBe(true);
      }
    });

    it('colosseum has null battleParams', () => {
      for (let i = 0; i < 100; i++) {
        const map = generateNodeMap('act2', { name: 'Test', rows: 8 }, gameData.mapTemplates, {
          colosseumConfig: colosseumData.nodeGeneration,
        });
        const colosseums = map.nodes.filter((n) => n.type === NODE_TYPES.COLOSSEUM);
        for (const c of colosseums) {
          expect(c.battleParams).toBeNull();
        }
      }
    });

    it('spawns late-act colosseum with about 61% frequency (70% attempted)', () => {
      let spawned = 0;
      const trials = 5000;
      // Pin the sample and reduce sampling noise. Route repair can remove an
      // attempted arena, so keep the existing final-placement tolerance.
      const random = vi.spyOn(Math, 'random').mockImplementation(makeRng(42));
      try {
        for (let i = 0; i < trials; i++) {
          const map = generateNodeMap('act2', ACT_CONFIG.act2, gameData.mapTemplates, {
            colosseumConfig: colosseumData.nodeGeneration,
          });
          if (map.nodes.some((n) => n.type === NODE_TYPES.COLOSSEUM)) spawned++;
        }
      } finally {
        random.mockRestore();
      }
      const rate = spawned / trials;
      // Act 2+ override is 0.70 of attempts; events and recruits take battles from rows 2-4
      // (the arena only replaces a battle), so the final rate is about 0.61 on a 10-row act.
      // The act 1 default 0.55 lands near 0.49 here: keep the two apart.
      expect(rate).toBeGreaterThan(0.55);
      expect(rate).toBeLessThan(0.7);
    });
  });
});

it('prices Dance utility above ordinary mercenaries without extra random rolls', () => {
  const normal = getMercenaryPrice('act1', false, 'normal', colosseumData, () => 0, 'Mage');
  const dancer = getMercenaryPrice('act1', false, 'normal', colosseumData, () => 0, 'Dancer');
  expect(normal).toBe(700);
  expect(dancer).toBe(1400);
});

// 2026-10-12 retune: Act I mercenaries cost under one battle's gold (400G on First Light, 480G
// on Nightfall) while a rung's battle income climbs the ladder. Prices with the board's lowest
// roll (rng 0) and highest roll (rng just under 1), derived by hand from colosseum.json.
describe('mercenary prices by act and rung', () => {
  const lowest = () => 0;
  const highest = () => 0.999999;
  const price = (act, rung, rng, promoted = false) =>
    getMercenaryPrice(act, promoted, rung, colosseumData, rng, 'Fighter');

  it('an Act I mercenary costs 700-1000G on First Light and 1050-1500G on Nightfall', () => {
    expect([price('act1', 'normal', lowest), price('act1', 'normal', highest)]).toEqual([
      700, 1000,
    ]);
    expect([price('act1', 'dusk', lowest), price('act1', 'dusk', highest)]).toEqual([875, 1250]);
    expect([price('act1', 'hard', lowest), price('act1', 'hard', highest)]).toEqual([1050, 1500]);
    expect([price('act1', 'lunatic', lowest), price('act1', 'lunatic', highest)]).toEqual([
      1190, 1700,
    ]);
  });

  it('every rung prices its mercenaries above the rung below, Dusk included', () => {
    const rungs = ['normal', 'dusk', 'hard', 'lunatic'];
    for (const act of ['act1', 'act2', 'act3', 'act4']) {
      const cheapest = rungs.map((rung) => price(act, rung, lowest));
      for (let i = 1; i < cheapest.length; i++) {
        expect(cheapest[i]).toBeGreaterThan(cheapest[i - 1]);
      }
    }
  });

  it('each act raises both the cheapest and the dearest mercenary', () => {
    const acts = ['act1', 'act2', 'act3', 'act4'];
    for (let i = 1; i < acts.length; i++) {
      expect(price(acts[i], 'normal', lowest)).toBeGreaterThan(
        price(acts[i - 1], 'normal', lowest),
      );
      expect(price(acts[i], 'normal', highest)).toBeGreaterThan(
        price(acts[i - 1], 'normal', highest),
      );
    }
  });

  it('a promoted Act III mercenary on Nightfall costs 4050-5625G', () => {
    expect(price('act3', 'hard', lowest, true)).toBe(4050);
    expect(price('act3', 'hard', highest, true)).toBe(5625);
  });
});

// The route preview's range (2026-10-12): the cheapest and dearest hire the board can offer.
// By hand from colosseum.json and recruits.json: an Act I board draws the Act I and Act II
// pools, all base classes, the dearest an Act II Dancer (x2); an Act III board is all promoted.
describe('getMercenaryPriceRange', () => {
  const range = (act, rung) =>
    getMercenaryPriceRange(act, rung, colosseumData, gameData.recruits, gameData.classes);

  it('spans the cheapest base hire to a Dancer on an Act I board', () => {
    expect(range('act1', 'normal')).toEqual({ min: 700, max: 2000 });
    expect(range('act1', 'hard')).toEqual({ min: 1050, max: 3000 });
  });

  it('an Act III board, all promoted, starts at the promoted price', () => {
    expect(range('act3', 'normal')).toEqual({ min: 2700, max: 3750 });
  });

  it('covers every price a real board rolls', () => {
    for (const act of ['act1', 'act2', 'act3', 'act4']) {
      const { min, max } = range(act, 'lunatic');
      for (let seed = 0; seed < 40; seed++) {
        const board = generateMercenaryCandidates(
          act,
          act === 'act1' ? 3 : act === 'act2' ? 8 : 14,
          gameData.recruits,
          gameData.classes,
          gameData.weapons,
          gameData.skills,
          'lunatic',
          colosseumData,
          makeRng(seed),
        );
        for (const { hireCost } of board) {
          expect(hireCost).toBeGreaterThanOrEqual(min);
          expect(hireCost).toBeLessThanOrEqual(max);
        }
      }
    }
  });

  it('is null without pricing', () => {
    expect(getMercenaryPriceRange('act1', 'normal', {}, gameData.recruits, gameData.classes)).toBe(
      null,
    );
  });
});
