// Event set pieces (docs/specs/event-set-pieces.md): the authored map an event battle names.
//
// Ways this goes wrong:
//   - the same seed builds a different map (a resume or a scout disagrees with the battle);
//   - a variant or the mirror is never drawn, or the mirror flips the map but not the units;
//   - a rung or act gate moves the other slots (Black Sun is not "First Light plus");
//   - a slot reads the wrong class list for its act, or a level off the battle's range;
//   - the captain is not a named boss at the elite captain's level;
//   - a wave never reaches the scheduler's scripted waves, or a gated wave spawn still comes;
//   - a hold pack is sized by the authored slots instead of the ones in play (it never wakes);
//   - the shared steps (affixes, carry, the Hunted wave, par fields) are skipped on a set piece;
//   - the template path changes when a set piece is not asked for;
//   - the validator lets a broken map, tile, class or gate ship.
import { describe, expect, it, vi } from 'vitest';
import {
  buildSetPieceBattle,
  captainLevelFor,
  classesForAct,
  findSetPiece,
  setPieceIdOfConfig,
  setPieceCaptainDefinitions,
  validateSetPiecesConfig,
} from '../src/engine/SetPieces.js';
import { generateSeededBattle } from '../src/engine/BattleScout.js';
import { validateBattleConfig } from '../src/engine/MapGenerator.js';
import { HOLD_AI_MODE } from '../src/engine/HoldDisturbance.js';
import { battleParMapParams, calculatePar } from '../src/engine/TurnBonusCalculator.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const PLAIN = data.terrain.findIndex((t) => t.name === 'Plain');
const WALL = data.terrain.findIndex((t) => t.name === 'Wall');

/** A random that hands out the given values in order and fails loudly past the end. */
function scripted(values) {
  const queue = [...values];
  const random = () => {
    if (queue.length === 0) throw new Error('random drawn more often than the test expects');
    return queue.shift();
  };
  random.left = () => queue.length;
  return random;
}

const FIXTURE = {
  id: 'fixture',
  title: 'Fixture',
  lore: 'A test.',
  objective: 'rout',
  deploy: { max: 3 },
  variants: [
    {
      id: 'a',
      mirror: true,
      map: {
        legend: { '.': 'Plain', '#': 'Wall' },
        rows: [
          '. . . . . .',
          '. # . . . .',
          '. . . . . .',
          '. . . . . .',
          '. . . . . .',
          '. . . . . .',
        ],
      },
      playerSpawns: [
        { col: 0, row: 2 },
        { col: 0, row: 3 },
        { col: 0, row: 4 },
        { col: 0, row: 5 },
      ],
      enemies: [
        { col: 5, row: 0, classes: ['Fighter', 'Archer'], level: 1 },
        {
          col: 5,
          row: 5,
          classes: { act1: ['Fighter'], act3: ['Knight'] },
          captain: { name: 'Boss' },
        },
        { col: 4, row: 4, classes: ['Archer'], minRung: 'hard' },
        { col: 3, row: 3, classes: ['Fighter'], hold: 2 },
        { col: 3, row: 4, classes: ['Fighter'], hold: 2, minRung: 'lunatic' },
      ],
      waves: [
        {
          turn: 2,
          spawns: [
            { col: 5, row: 3, classes: ['Fighter'], level: -5 },
            { col: 5, row: 2, classes: ['Fighter'], minAct: 'act3' },
          ],
        },
      ],
    },
  ],
};

function buildFixture({ act = 'act1', difficultyId = 'normal', random, deployCount = 2 }) {
  return buildSetPieceBattle({
    setPiece: FIXTURE,
    act,
    difficultyId,
    levelRange: [3, 6],
    deployCount,
    classes: data.classes,
    terrain: data.terrain,
    random,
  });
}

describe('buildSetPieceBattle: draws, classes and levels', () => {
  // Draws: mirror, then (class, level) for each of 5 slots, then 2 wave spawns = 15.
  const UNMIRRORED = [0.9, 0.6, 0.0, 0.1, 0.99, 0.3, 0.3, 0.2, 0.5, 0.4, 0.4, 0.0, 0.0, 0.5, 0.5];

  it('takes two draws per slot and wave spawn, gated or not, and resolves each as authored', () => {
    const random = scripted(UNMIRRORED);
    const built = buildFixture({ random });
    expect(random.left()).toBe(0);
    expect(built.mirrored).toBe(false);
    expect(built.variantId).toBe('a');
    // Slot 1: classes[floor(0.6 * 2)] = Archer; level 3 + floor(0 * 4) + 1 = 4.
    // Captain: act1 list, Fighter; a base class at the top of the range: 6 + 0 (Act I).
    // Slot 3 (Nightfall up) and slot 5 (Black Sun) are out on First Light.
    // Slot 4: Fighter, 3 + floor(0.5 * 4) = 5, a pack of one in play.
    expect(built.enemySpawns).toEqual([
      { className: 'Archer', level: 4, col: 5, row: 0, isBoss: false },
      { className: 'Fighter', level: 6, col: 5, row: 5, isBoss: true, name: 'Boss' },
      {
        className: 'Fighter',
        level: 5,
        col: 3,
        row: 3,
        isBoss: false,
        aiMode: HOLD_AI_MODE,
        holdPack: 2,
        holdPackSize: 1,
      },
    ]);
    // Wave: 3 + 0 - 5 floors at 1; its Act III spawn is not in Act I.
    expect(built.reinforcements).toEqual({
      reinforcementContractVersion: 1,
      reinforcements: {
        waves: [],
        scriptedWaves: [{ turn: 2, spawns: [{ className: 'Fighter', level: 1, col: 5, row: 3 }] }],
      },
    });
  });

  it('a harder rung adds its slots and moves nothing the rungs share', () => {
    const normal = buildFixture({ random: scripted(UNMIRRORED) });
    const lunatic = buildFixture({ difficultyId: 'lunatic', random: scripted(UNMIRRORED) });
    const key = (s) => `${s.col},${s.row}`;
    const shared = new Set(normal.enemySpawns.map(key));
    const { holdPackSize: _n, ...normalHolder } = normal.enemySpawns[2];
    const lunaticShared = lunatic.enemySpawns.filter((s) => shared.has(key(s)));
    expect(lunaticShared.map(({ holdPackSize: _l, ...rest }) => rest)).toEqual([
      normal.enemySpawns[0],
      normal.enemySpawns[1],
      normalHolder,
    ]);
    // The two extra slots come in, and the pack is now two strong (it wakes on a fall).
    expect(lunatic.enemySpawns.map(key)).toEqual(['5,0', '5,5', '4,4', '3,3', '3,4']);
    expect(lunatic.enemySpawns.filter((s) => s.holdPack === 2).map((s) => s.holdPackSize)).toEqual([
      2, 2,
    ]);
  });

  it('an act table holds from its act up', () => {
    expect(classesForAct({ act1: ['Fighter'], act3: ['Knight'] }, 'act2')).toEqual(['Fighter']);
    expect(classesForAct({ act1: ['Fighter'], act3: ['Knight'] }, 'act4')).toEqual(['Knight']);
    expect(classesForAct({ act3: ['Knight'] }, 'act1')).toBeNull();
    const act3 = buildFixture({ act: 'act3', random: scripted(UNMIRRORED) });
    // The captain's Act III class, one above the range's top (the elite captain's offset).
    expect(act3.enemySpawns[1]).toMatchObject({ className: 'Knight', level: 7, isBoss: true });
    // The Act III wave spawn now comes: 3 + floor(0.5 * 4) = 5.
    expect(act3.reinforcements.reinforcements.scriptedWaves[0].spawns).toHaveLength(2);
    expect(act3.reinforcements.reinforcements.scriptedWaves[0].spawns[1]).toEqual({
      className: 'Fighter',
      level: 5,
      col: 5,
      row: 2,
    });
  });

  it('a captain stands at the range top plus the act’s offset, a spawn level for every tier', () => {
    // The offsets: Act I none, Act II two, one from Act III on (the finale and postAct included).
    for (const [act, expected] of [
      ['act1', 6],
      ['act2', 8],
      ['act3', 7],
      ['act4', 7],
      ['postAct', 7],
      ['finalBoss', 7],
    ])
      expect(captainLevelFor(act, 6), act).toBe(expected);
    expect(captainLevelFor('act3', 16)).toBe(17);
    // A missing top reads as 1.
    expect(captainLevelFor('act3', 0)).toBe(2);
    expect(captainLevelFor('act2', undefined)).toBe(3);
    // A promoted class is read on the same scale (createPromotedEnemyUnit: the whole level), so
    // its tier takes nothing off (the old rule took 10, which left a captain under its escort).
    const setPiece = structuredClone(FIXTURE);
    setPiece.variants[0].enemies[1].classes = { act1: ['Fighter'], act3: ['General'] };
    const built = buildSetPieceBattle({
      setPiece,
      act: 'act3',
      levelRange: [3, 6],
      deployCount: 2,
      classes: data.classes,
      terrain: data.terrain,
      random: scripted([
        0.9, 0.6, 0.0, 0.1, 0.99, 0.3, 0.3, 0.2, 0.5, 0.4, 0.4, 0.0, 0.0, 0.5, 0.5,
      ]),
    });
    expect(data.classes.find((c) => c.name === 'General').tier).toBe('promoted');
    // Range top 6 + 1 (Act III's offset), nothing off for the promoted tier.
    expect(built.enemySpawns.find((s) => s.isBoss)).toMatchObject({
      className: 'General',
      level: 7,
    });
  });

  it('the mirror flips the map and every unit with it', () => {
    const random = scripted([0.1, ...UNMIRRORED.slice(1)]);
    const built = buildFixture({ random });
    expect(built.mirrored).toBe(true);
    // The wall at (1,1) is now at (4,1); nothing else in that row is a wall.
    expect(built.mapLayout[1]).toEqual([PLAIN, PLAIN, PLAIN, PLAIN, WALL, PLAIN]);
    expect(built.enemySpawns.map((s) => [s.col, s.row])).toEqual([
      [0, 0],
      [0, 5],
      [2, 3],
    ]);
    expect(built.playerSpawns.map((s) => [s.col, s.row])).toEqual([
      [5, 2],
      [5, 3],
    ]);
    expect(built.reinforcements.reinforcements.scriptedWaves[0].spawns[0]).toMatchObject({
      col: 0,
      row: 3,
    });
  });

  it('the spawns past the deploy count are the formation spares, in authored order', () => {
    const built = buildFixture({ random: scripted(UNMIRRORED), deployCount: 3 });
    expect(built.playerSpawns).toEqual([
      { col: 0, row: 2 },
      { col: 0, row: 3 },
      { col: 0, row: 4 },
    ]);
    expect(built.formationSpares).toEqual([{ col: 0, row: 5 }]);
  });
});

describe('the generator on shipped set pieces', () => {
  const params = (setPiece, extra = {}) => ({
    act: 'act1',
    objective: 'rout',
    setPiece,
    difficultyId: 'normal',
    deployCount: 4,
    levelRange: [2, 3],
    ...extra,
  });

  it('the same seed builds the same map; seeds reach every variant and both sides', () => {
    for (const id of ['toll_house', 'toll_crossing']) {
      const seen = new Set();
      for (let seed = 1; seed <= 40; seed++) {
        const a = generateSeededBattle(params(id), data, seed);
        const b = generateSeededBattle(params(id), data, seed);
        expect(b).toEqual(a);
        seen.add(`${a.setPieceVariant}:${a.mirrored}`);
      }
      const variants = findSetPiece(data.setPieces, id).variants.map((v) => v.id);
      const expected = variants.flatMap((v) => [`${v}:false`, `${v}:true`]);
      expect([...seen].sort()).toEqual(expected.sort());
    }
  });

  it('never touches the caller’s Math.random stream', () => {
    const before = Math.random;
    generateSeededBattle(params('toll_house'), data, 7);
    expect(Math.random).toBe(before);
  });

  it('a set piece config names itself and reads as the set piece everywhere', () => {
    const config = generateSeededBattle(params('toll_house'), data, 3);
    expect(config.templateId).toBe('setpiece:toll_house');
    expect(setPieceIdOfConfig(config)).toBe('toll_house');
    expect(config).toMatchObject({ setPieceId: 'toll_house', objective: 'rout', npcSpawn: null });
    expect(config.playerSpawns).toHaveLength(4);
    // The captain, named, with no carried item (a captain never carries one).
    const captain = config.enemySpawns.find((s) => s.isBoss);
    expect(captain).toMatchObject({ name: 'The Toll-Keeper', className: 'Zombie' });
    expect(captain.carries).toBeUndefined();
    // The turn-1 rising from the bog reaches the scheduler.
    expect(config.reinforcements.scriptedWaves[0].turn).toBe(1);
    expect(
      config.reinforcements.scriptedWaves[0].spawns.every((s) => s.className === 'Zombie'),
    ).toBe(true);
  });

  it('every shipped variant builds a valid map at every act and rung its event reaches', () => {
    for (const id of ['toll_house', 'toll_crossing'])
      for (const act of ['act1', 'act2', 'act3'])
        for (const difficultyId of ['normal', 'dusk', 'hard', 'lunatic'])
          for (let seed = 1; seed <= 12; seed++) {
            const levelRange = act === 'act1' ? [2, 3] : undefined;
            const config = generateSeededBattle(
              params(id, { act, difficultyId, levelRange, deployCount: 5 }),
              data,
              seed,
            );
            expect(validateBattleConfig(config, data, { expectedPlayerSpawns: 5 })).toEqual([]);
            expect(config.enemySpawns.length).toBeGreaterThan(0);
          }
  });

  it('runs the shared steps: affixes on a hard rung, carried items, the Hunted wave, par fields', () => {
    let affixed = 0;
    let carried = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const config = generateSeededBattle(
        params('toll_crossing', {
          act: 'act2',
          levelRange: undefined,
          difficultyId: 'lunatic',
          carryConfig: data.difficulty.modes.lunatic.carryConfig,
          huntedWave: { turn: 3, count: [1, 2], xpMultiplier: 0.5 },
          objectiveParOffset: { rout: -1 },
        }),
        data,
        seed,
      );
      affixed += config.enemySpawns.filter((s) => s.affixes?.length).length;
      carried += config.enemySpawns.filter((s) => s.carries).length;
      expect(config.reinforcements.hunted).toMatchObject({ turn: 3, count: [1, 2] });
      // The authored wave stays beside the Hunted one.
      expect(config.reinforcements.scriptedWaves.length).toBe(1);
      expect(config.parOffset).toBe(-1);
      expect(config.enemySpawns.find((s) => s.isBoss)?.carries).toBeUndefined();
    }
    expect(affixed).toBeGreaterThan(0);
    expect(carried).toBeGreaterThan(0);
  });

  it('both Toll Bridge set pieces give two more turns of par on every rung', () => {
    for (const id of ['toll_house', 'toll_crossing'])
      for (const difficultyId of ['normal', 'dusk', 'hard', 'lunatic']) {
        const config = generateSeededBattle(params(id, { difficultyId }), data, 5);
        expect(config.parBonus).toBe(2);
        const mapParams = battleParMapParams(config, {
          enemyCount: config.enemySpawns.length,
          terrainData: data.terrain,
        });
        expect(mapParams.parBonus).toBe(2);
        expect(calculatePar(mapParams, data.turnBonus, difficultyId)).toBe(
          calculatePar({ ...mapParams, parBonus: 0 }, data.turnBonus, difficultyId) + 2,
        );
      }
  });

  it('the event level bonus raises every slot, the captain included', () => {
    const base = generateSeededBattle(params('toll_house'), data, 11);
    const raised = generateSeededBattle(params('toll_house', { enemyLevelBonus: 2 }), data, 11);
    expect(raised.enemySpawns.map((s) => s.level)).toEqual(
      base.enemySpawns.map((s) => s.level + 2),
    );
  });

  it('without a set piece the template path is untouched', () => {
    const plain = { act: 'act2', objective: 'rout', difficultyId: 'dusk', deployCount: 5 };
    const a = generateSeededBattle(plain, data, 99);
    const b = generateSeededBattle({ ...plain, setPiece: undefined }, data, 99);
    expect(b).toEqual(a);
    expect(a.templateId.startsWith('setpiece:')).toBe(false);
    expect(a.setPieceId).toBeUndefined();
  });

  it("an unknown set piece id (a newer build's save) falls back to an ordinary map with a warning", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const config = generateSeededBattle(params('no_such_place'), data, 1);
      expect(config.setPieceId).toBeUndefined();
      expect(config.templateId.startsWith('setpiece:')).toBe(false);
      expect(config.enemySpawns.length).toBeGreaterThan(0);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('no_such_place'));
    } finally {
      warn.mockRestore();
    }
  });
});

describe('validateSetPiecesConfig', () => {
  const deps = {
    terrain: data.terrain,
    classes: data.classes,
    weapons: data.weapons,
    difficulty: data.difficulty,
    events: { events: [] },
  };
  const validate = (mutate, extraDeps = {}) => {
    const piece = structuredClone(FIXTURE);
    mutate?.(piece);
    return validateSetPiecesConfig({ setPieces: [piece] }, { ...deps, ...extraDeps }).errors;
  };

  it('accepts the shipped data and the fixture', () => {
    expect(
      validateSetPiecesConfig(data.setPieces, { ...deps, events: data.events }).errors,
    ).toEqual([]);
    expect(validate()).toEqual([]);
  });

  it('a captain may carry an epithet for its encounter card: one per name, short, a string', () => {
    const captain = (p, i = 0) => p.variants[i].enemies[1].captain;
    expect(validate((p) => (captain(p).epithet = 'Keeper of the Gate'))).toEqual([]);
    expect(validate((p) => (captain(p).epithet = '  ')).join('\n')).toMatch(/captain.epithet/);
    expect(validate((p) => (captain(p).epithet = 7)).join('\n')).toMatch(/captain.epithet/);
    expect(validate((p) => (captain(p).epithet = 'x'.repeat(33))).join('\n')).toMatch(/over 32/);
    expect(validate((p) => (captain(p).title = 'Keeper')).join('\n')).toMatch(
      /unknown key "title"/,
    );
    // The same captain in a second variant must read the same on both cards.
    const twoHalls = (second) => (p) => {
      const copy = structuredClone(p.variants[0]);
      copy.id = 'second';
      p.variants.push(copy);
      captain(p).epithet = 'Keeper of the Gate';
      if (second !== undefined) captain(p, 1).epithet = second;
    };
    expect(validate(twoHalls('Keeper of the Gate'))).toEqual([]);
    expect(validate(twoHalls('Keeper of the Door')).join('\n')).toMatch(/another epithet/);
    expect(validate(twoHalls()).join('\n')).toMatch(/another epithet/);
  });

  it('lists the captains that have a card: the Iron Guardian alone in the shipped data', () => {
    expect(setPieceCaptainDefinitions(data.setPieces)).toEqual([
      { name: 'The Iron Guardian', epithet: 'Keeper of the Buried Hall' },
    ]);
    expect(setPieceCaptainDefinitions(null)).toEqual([]);
  });

  it.each([
    ['an unknown class', (p) => (p.variants[0].enemies[0].classes = ['Fighterr']), /unknown class/],
    [
      'an unknown act key',
      (p) => (p.variants[0].enemies[1].classes = { act9: ['Fighter'] }),
      /unknown act/,
    ],
    [
      'a slot on a wall',
      (p) => Object.assign(p.variants[0].enemies[0], { col: 1, row: 1 }),
      /cannot stand/,
    ],
    [
      'a slot walled off from the army',
      (p) => {
        p.variants[0].map.rows = [
          '. . . . # .',
          '. . . . # .',
          '. . . . # .',
          '. . . . # .',
          '. . . . # .',
          '. . . . # .',
        ];
      },
      /cannot be reached/,
    ],
    ['too few player spawns', (p) => (p.deploy.max = 5), /player spawns; deploy.max needs 5/],
    [
      'two units on one tile',
      (p) => Object.assign(p.variants[0].enemies[0], { col: 0, row: 2 }),
      /is also/,
    ],
    [
      'two captains',
      (p) => (p.variants[0].enemies[0].captain = { name: 'Other' }),
      /more than one captain/,
    ],
    ['a gated captain', (p) => (p.variants[0].enemies[1].minRung = 'hard'), /always in play/],
    ['an unknown rung', (p) => (p.variants[0].enemies[2].minRung = 'nightmare'), /not a rung/],
    ['an unknown key', (p) => (p.variants[0].enemies[0].lvl = 2), /unknown key "lvl"/],
    ['an unknown weapon', (p) => (p.variants[0].enemies[0].weapon = 'Spoon'), /unknown weapon/],
    ['a wave turn of 0', (p) => (p.variants[0].waves[0].turn = 0), /turn must be/],
    ['an unknown objective', (p) => (p.objective = 'defend'), /objective must be/],
    ['lore with a double quote', (p) => (p.lore = 'He said "toll".'), /double quotes/],
    ['a map too small', (p) => (p.variants[0].map.rows = ['. .', '. .']), /must be 6x6/],
  ])('refuses %s', (_label, mutate, pattern) => {
    expect(validate(mutate).join('\n')).toMatch(pattern);
  });

  it('refuses an event naming an unknown set piece', () => {
    const events = {
      events: [
        {
          id: 'e',
          acts: ['act1'],
          choices: [{ outcomes: [{ effects: [{ type: 'battle', setPiece: 'nowhere' }] }] }],
        },
      ],
    };
    expect(validate(null, { events }).join('\n')).toMatch(/unknown set piece "nowhere"/);
  });

  it('refuses a class a rung holds back in an act the event reaches', () => {
    // Dusk meets Necromancers from Act IV only: a set piece in Act III would break the promise.
    const events = {
      events: [
        {
          id: 'e',
          acts: ['act3'],
          choices: [{ outcomes: [{ effects: [{ type: 'battle', setPiece: 'fixture' }] }] }],
        },
      ],
    };
    const errors = validate((p) => (p.variants[0].enemies[0].classes = ['Necromancer']), {
      events,
    });
    expect(errors.join('\n')).toMatch(/Necromancer in act3 breaks dusk's gate \(act4\)/);
    // Gated to Black Sun, the slot is fine (Black Sun meets them from Act III).
    const gated = validate(
      (p) => {
        p.variants[0].enemies[0].classes = ['Necromancer'];
        p.variants[0].enemies[0].minRung = 'lunatic';
      },
      { events },
    );
    expect(gated).toEqual([]);
  });

  it('refuses a variant that fields no foe at a rung and act the event reaches', () => {
    const events = {
      events: [
        {
          id: 'e',
          acts: ['act1'],
          choices: [{ outcomes: [{ effects: [{ type: 'battle', setPiece: 'fixture' }] }] }],
        },
      ],
    };
    const errors = validate(
      (p) => {
        p.variants[0].enemies = [p.variants[0].enemies[2]];
      },
      { events },
    );
    expect(errors.join('\n')).toMatch(/fixture\/a fields no foe in act1 on normal/);
  });
});

describe('a hold pack with a wake turn', () => {
  const UNMIRRORED = [0.9, 0.6, 0.0, 0.1, 0.99, 0.3, 0.3, 0.2, 0.5, 0.4, 0.4, 0.0, 0.0, 0.5, 0.5];
  const withWake = (turn, { second = turn } = {}) => {
    const piece = structuredClone(FIXTURE);
    const holders = piece.variants[0].enemies.filter((e) => e.hold === 2);
    holders[0].wake = turn;
    if (second !== null) holders[1].wake = second;
    return piece;
  };
  const deps = {
    terrain: data.terrain,
    classes: data.classes,
    weapons: data.weapons,
    difficulty: data.difficulty,
    events: { events: [] },
  };
  const errorsOf = (piece) => validateSetPiecesConfig({ setPieces: [piece] }, deps).errors;

  it("writes the slot's wake turn on the pack's spawns, and only on holders", () => {
    const built = buildSetPieceBattle({
      setPiece: withWake(4),
      act: 'act1',
      difficultyId: 'lunatic',
      levelRange: [3, 6],
      deployCount: 2,
      classes: data.classes,
      terrain: data.terrain,
      random: scripted(UNMIRRORED),
    });
    const holders = built.enemySpawns.filter((s) => s.aiMode === HOLD_AI_MODE);
    expect(holders.map((s) => s.holdWakeTurn)).toEqual([4, 4]);
    expect(built.enemySpawns.filter((s) => s.aiMode !== HOLD_AI_MODE)).toSatisfy((list) =>
      list.every((s) => s.holdWakeTurn === undefined),
    );
  });

  it('is validated: a turn from 2 on, a hold pack, and one turn for the whole pack', () => {
    expect(errorsOf(withWake(4))).toEqual([]);
    expect(errorsOf(withWake(1)).join('\n')).toMatch(/wake must be a turn from 2 to/);
    expect(errorsOf(withWake(99)).join('\n')).toMatch(/wake must be a turn from 2 to/);
    expect(errorsOf(withWake(2.5)).join('\n')).toMatch(/wake must be a turn from 2 to/);
    expect(errorsOf(withWake(4, { second: 5 })).join('\n')).toMatch(/must share one wake turn/);
    expect(errorsOf(withWake(4, { second: null })).join('\n')).toMatch(/must share one wake turn/);
    const loose = structuredClone(FIXTURE);
    loose.variants[0].enemies[0].wake = 3;
    expect(errorsOf(loose).join('\n')).toMatch(/wake needs a hold pack/);
  });

  it('the Toll Crossing guards wake by turn 4 on every variant', () => {
    const crossing = findSetPiece(data.setPieces, 'toll_crossing');
    for (const variant of crossing.variants) {
      const holders = variant.enemies.filter((e) => e.hold !== undefined);
      expect(holders.length).toBeGreaterThan(0);
      for (const slot of holders) expect(slot.wake, variant.id).toBe(4);
    }
  });
});

describe('the Toll-House bog wave', () => {
  it('is due on turn 1: a clear field cancels later waves, so the rising must come before any army can clear it', () => {
    const house = findSetPiece(data.setPieces, 'toll_house');
    for (const variant of house.variants) {
      expect(
        variant.waves.map((w) => w.turn),
        variant.id,
      ).toEqual([1]);
    }
  });
});
