// The enemy attack preview (engine/EnemyIntent.js, the lines Threat Sight draws) against the
// enemy phase that follows it, on whole battles.
//
// The preview replays the coming phase on copies of the board, so any step the phase takes and
// the preview does not is a wrong promise to the player. That mistake has shipped again and
// again: a foe that steps on after it acts (#414), a wall broken for the next foe (#415), the
// commander roll read for the wrong turn (#445), a Root or Silence that ends as the phase
// starts, and a foe healed before it strikes (#521). tests/EnemyIntent.test.js holds a small
// board for each. This file looks for the next one: real maps of every act and rung, foes given
// random wounds, conditions, slows, Canto and walls in their way, one unit of the army set down on a
// tile it can reach, and every foe's preview compared with what that foe then did.
//
// Blows and staves are recorded, not resolved: their result is a roll nobody can know, and
// letting it change the board would blame the preview for luck. A heal always lands, so it does.
//
// What the preview leaves out on purpose (EnemyIntent's header) is kept off the board: fog,
// and foes the phase itself brings. A few more gaps are known and not fixed yet; each is held
// off by one line under KNOWN GAPS below. Delete the line when its gap is fixed. The harness
// has no ballistas and no walls the foes build, so this says nothing about those.
import { afterEach, describe, expect, it } from 'vitest';
import { loadGameData } from '../testData.js';
import { createSeededRng } from '../../src/engine/SeededRng.js';
import { installSeed, restoreMathRandom } from '../../sim/lib/SeededRNG.js';
import { HeadlessBattle, HEADLESS_STATES } from './HeadlessBattle.js';
import { battleConfigForNode } from '../sim/RunSimulationDriver.js';
import { RunManager } from '../../src/engine/RunManager.js';
import { deployLimitsForParams } from '../../src/engine/BattleDeployCount.js';
import { predictEnemyIntents } from '../../src/engine/EnemyIntent.js';
import { advanceTurnPressure } from '../../src/engine/TurnPressure.js';
import { slowUnit } from '../../src/engine/MoveSlow.js';
import { isSiegeWeapon } from '../../src/engine/SiegeArtillery.js';
import { NODE_TYPES } from '../../src/utils/constants.js';
import { addReviewArmy } from '../../src/utils/devReviewArmy.js';

const gameData = loadGameData();
const RUNGS = ['normal', 'dusk', 'hard', 'lunatic'];
const ACTS = [1, 2, 3, 4, 5];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const MAGES = ['Mage', 'Sage', 'Warlock'];
const TURNS = 5;
const NO_RECOVERY = 0.9999999; // no condition's recovery roll beats it, as the preview reads

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const tag = (u) => (u ? `${u.name}@${u.col},${u.row}` : 'nobody');

function openBattle(rung, act, seed) {
  installSeed(seed * 7919 + act);
  const run = new RunManager(gameData);
  run.startRun({ difficultyId: rung, runSeed: seed * 101 + act });
  while (run.actIndex < Math.min(act, run.actSequence.length) - 1) run.advanceAct();
  run.completedBattles = act * 5; // the opening map fields Fighters alone
  addReviewArmy(run, { act: run.currentAct, seed });
  const nodes = run.nodeMap.nodes.filter((n) =>
    [NODE_TYPES.BATTLE, NODE_TYPES.BOSS].includes(n.type),
  );
  const node = nodes[(seed * 5 + act) % nodes.length];
  const params = run.getBattleParams(node);
  params.fogEnabled = false;
  if (seed % 2) params.foesTargetCommander = true; // Standard of the Sun's price
  const army = run.roster.slice(0, deployLimitsForParams(params).max);
  const battleConfig = battleConfigForNode(run, node, params, {
    deployCount: army.length,
    gameData,
  });
  battleConfig.fogEnabled = false;
  // Healers, siege tomes and status staves are rare rolls: each battle gets some of each.
  const ordinary = battleConfig.enemySpawns.filter((spawn) => !spawn.isBoss && !spawn.authoredId);
  for (const spawn of ordinary.slice(0, act > 1 ? 2 : 0))
    if (gameData.classes.find((c) => c.name === spawn.className)?.tier !== 'promoted')
      Object.assign(spawn, { className: 'Cleric', aiMode: 'heal' });
  ordinary
    .filter((spawn) => MAGES.includes(spawn.className))
    .forEach((spawn, i) => {
      if ((i + seed) % 3 === 0) spawn.siegeWeapon = 'Breachbolt';
      else spawn.statusStaff = act % 2 ? 'sleep' : 'silence';
    });
  const battle = new HeadlessBattle(gameData, params, structuredClone(army));
  battle.init({ battleConfig });

  const nothing = () => {};
  // Foes the phase itself brings: not on the board the player reads.
  battle._processZombieRevival = nothing;
  battle._processNecromancy = nothing;
  battle._processVigil = nothing;
  battle._entityKitState = null;
  battle._hammerfallState = null;
  battle._checkBattleEnd = () => false;
  // KNOWN GAPS. HP the phase start gives or takes (forts, healing skills, acid and lava):
  battle._processTurnStartEffects = nothing;
  battle._processTerrainDamage = nothing;
  // the merchant's step, which can open or close a road:
  battle._stepCaravan = nothing;
  // a village burned mid-phase, which frees the foes after it:
  battle._handleVillageRaze = nothing;
  // and a garrison's siege or staff caster, whose stance is settled before its pack wakes:
  // see wokenCaster below.
  return { battle, label: `${rung} ${run.currentAct} seed ${seed} (${battleConfig.templateId})` };
}

/** Wounds, conditions, Canto and walls: the board states a real fight reaches by turn six. */
function disturb(battle, rng) {
  const units = [...battle.playerUnits, ...battle.npcUnits, ...battle.enemyUnits];
  for (const u of units)
    u.currentHP = rng() < 0.5 ? Math.max(1, Math.ceil(u.stats.HP * rng() ** 2)) : u.stats.HP;
  for (const e of battle.enemyUnits) {
    e._conditions = [];
    if (rng() < 0.35) {
      const id = pick(rng, ['root', 'silence', 'sleep', 'acid']);
      e._conditions.push({
        id,
        turnsRemaining: 1 + Math.floor(rng() * 3),
        // A sleeper that may wake is read awake: its sleep is a roll, so none is rolled here.
        recoveryChance: id === 'sleep' ? 0 : 0.3,
      });
    }
    if (rng() < 0.2) e.skills = [...new Set([...(e.skills || []), 'canto'])];
    // An ice tome hit it this phase (MoveSlow).
    if (rng() < 0.3)
      slowUnit(e, {
        mov: -1,
        source: battle.playerUnits[0],
        initiated: true,
        turn: battle.turnManager.turnNumber,
      });
  }
  const taken = battle._buildUnitPositionMap();
  for (const wall of [...(battle.grid.temporaryTerrains || [])])
    battle.grid.clearTemporaryTerrainAt(wall.col, wall.row);
  // Walls beside the army, where a road is worth breaking open.
  for (const u of battle.playerUnits) {
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const [c, r] = [u.col + dc, u.row + dr];
      if (rng() > 0.3 || taken.has(`${c},${r}`)) continue;
      if (!['Plain', 'Floor'].includes(battle.grid.getTerrainAt(c, r)?.name)) continue;
      battle.grid.setTemporaryTerrain(c, r, 'Wall', 1 + Math.floor(rng() * 3));
    }
  }
}

/** A unit of the army and a tile it can stand on, as often as not the one nearest a foe. */
function pickMove(battle, rng) {
  const mover = pick(rng, battle.playerUnits);
  const taken = battle._buildUnitPositionMap();
  taken.delete(`${mover.col},${mover.row}`);
  const reach = battle.grid.getMovementRange(
    mover.col,
    mover.row,
    mover.stats.MOV,
    mover.moveType,
    taken,
    'player',
    0,
  );
  const tiles = [...reach]
    .filter(([key, entry]) => entry.stoppable !== false && !taken.has(key))
    .map(([key]) => key.split(',').map(Number));
  if (!tiles.length) return { mover, col: mover.col, row: mover.row };
  const nearest = ([c, r]) =>
    Math.min(...battle.enemyUnits.map((e) => Math.abs(e.col - c) + Math.abs(e.row - r)));
  const [col, row] =
    rng() < 0.6 ? tiles.sort((a, b) => nearest(a) - nearest(b))[0] : pick(rng, tiles);
  return { mover, col, row };
}

/**
 * Plays the enemy phase for real, writing down what each foe did instead of its result. On the
 * Lieutenant's double turn that is its first go: the preview speaks for no second one (who a foe
 * goes for then depends on the first), and Threat Sight names no target that turn.
 */
async function playEnemyPhase(battle) {
  const did = new Map();
  const ai = battle.aiController;
  let goes = 0;
  const note = (enemy, action) => goes === 1 && did.set(enemy, action);
  const phase = Object.getPrototypeOf(ai).processEnemyPhase;
  ai.processEnemyPhase = (enemies, players, npcs, callbacks) => {
    goes += 1;
    return phase.call(ai, enemies, players, npcs, {
      ...callbacks,
      afterUnit: async () => {},
      onAttack: async (enemy, target) => note(enemy, { kind: 'attack', target }),
      onStatusStaff: async (enemy, target) => note(enemy, { kind: 'status', target }),
      onHeal: async (enemy, target) => note(enemy, { kind: 'heal', target }),
      onBreak: async (enemy, tile) => battle.grid.clearTemporaryTerrainAt(tile.col, tile.row),
    });
  };
  const random = Math.random;
  Math.random = () => NO_RECOVERY;
  try {
    await battle.endTurn();
    await battle._processEnemyPhase();
  } finally {
    Math.random = random;
    delete ai.processEnemyPhase;
  }
  return did;
}

function nextPhaseFlags(battle) {
  const step = advanceTurnPressure(battle.antiTurtleState, battle._measureTurnPressure(), {
    turn: battle.turnManager.turnNumber,
    par: battle.turnPar,
    turnBonusConfig: gameData.turnBonus,
  });
  return { aggressiveMode: step.aggressiveMode, bossEnraged: step.turnEnrageActive };
}

/** Plays one battle for a few turns; returns the previews that were wrong and what was seen. */
async function comparePreviews(rung, act, seed) {
  const { battle, label } = openBattle(rung, act, seed);
  const rng = createSeededRng(seed * 1009 + act * 31 + RUNGS.indexOf(rung));
  const wrong = [];
  const seen = { attack: 0, status: 0, heal: 0, none: 0 };
  for (let i = 0; i < TURNS && battle.battleState === HEADLESS_STATES.PLAYER_IDLE; i++) {
    disturb(battle, rng);
    const move = pickMove(battle, rng);
    const turn = battle.turnManager.turnNumber;
    const sleepingCasters = battle.enemyUnits.filter(
      (e) => e.aiMode === 'hold' && (e.inventory.some(isSiegeWeapon) || e.statusStaff),
    );
    // The caller's half of the preview, read with the unit already on its tile: a lord's step
    // toward the throne is progress, and progress calms the foes.
    const from = { col: move.mover.col, row: move.mover.row };
    Object.assign(move.mover, { col: move.col, row: move.row });
    const flags = nextPhaseFlags(battle);
    Object.assign(move.mover, from);
    const previews = predictEnemyIntents({
      ai: battle.aiController,
      ctx: battle._playerThreatContext(),
      playerUnits: battle.playerUnits,
      npcUnits: battle.npcUnits,
      ...move,
      turn,
      ...flags,
    });
    move.mover.col = move.col;
    move.mover.row = move.row;
    const before = new Map([...previews.keys()].map((e) => [e, tag(e)]));
    const did = await playEnemyPhase(battle);
    const wokenCaster = sleepingCasters.some((e) => e.aiMode !== 'hold'); // KNOWN GAP
    if (wokenCaster) continue;
    for (const [enemy, preview] of previews) {
      const action = did.get(enemy) || { kind: 'none', target: null };
      seen[action.kind]++;
      if (preview.kind === action.kind && preview.target === action.target) continue;
      wrong.push(
        `${label} turn ${turn}: ${before.get(enemy)} was shown ${preview.kind} ` +
          `${tag(preview.target)} (${preview.reason}), then did ${action.kind} ${tag(action.target)}`,
      );
    }
  }
  return { wrong, seen };
}

afterEach(() => restoreMathRandom());

describe('every enemy does what its attack preview said', () => {
  const seenInAll = { attack: 0, status: 0, heal: 0, none: 0 };

  for (const rung of RUNGS)
    it(`on ${rung}, in every act`, async () => {
      const wrong = [];
      for (const act of ACTS)
        for (const seed of SEEDS) {
          const result = await comparePreviews(rung, act, seed);
          restoreMathRandom();
          wrong.push(...result.wrong);
          for (const kind of Object.keys(seenInAll)) seenInAll[kind] += result.seen[kind];
        }
      expect(wrong).toEqual([]);
    }, 60_000); // about 2 s on most CI runners, over 5 on a slow one

  it('and the battles held enough of each kind of action to mean it', () => {
    // A change that quietly empties the boards would leave the tests above green.
    expect(seenInAll.attack).toBeGreaterThan(1500);
    expect(seenInAll.heal).toBeGreaterThan(100);
    expect(seenInAll.status).toBeGreaterThan(5);
  });
});
