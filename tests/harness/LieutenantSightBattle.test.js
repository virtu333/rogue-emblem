// The Lieutenant's sight in his real battles (docs/specs/lieutenant-sight.md), on the maps the
// game locks for them. Ways this breaks that the unit tests would not catch:
//   - the rung's numbers never reach the battle, or reach one he is not in;
//   - the doubled phase runs the foes once, or runs the phase's start (waves, recovery) twice;
//   - the threads never close on anybody in a real fight;
//   - a marked stop plays without it, or goes on once its captain has fallen;
//   - the count, the threads or the hold are lost by a suspend, or the second go is taken again
//     (closing the game in the middle of one: tests/EnemyPhaseLifecycle.test.js).
import { afterEach, describe, expect, it } from 'vitest';
import { RunManager } from '../../src/engine/RunManager.js';
import { installSeed, restoreMathRandom } from '../../sim/lib/SeededRNG.js';
import {
  captureBattleWorldState,
  restoreBattleWorldState,
} from '../../src/engine/BattleSnapshotState.js';
import { isLieutenantMark } from '../../src/engine/LieutenantMark.js';
import { sightView } from '../../src/engine/LieutenantSight.js';
import {
  baseData,
  descentRun,
  endTurn,
  nodeOf,
  passNode,
  playNode,
  strongArmy,
  winNode,
} from './DescentAcceptanceKit.js';

afterEach(() => restoreMathRandom());

/** His battle on a rung, with an army too strong to lose a unit while it stands and waits. */
function hisBattle(difficultyId, seed = 9) {
  installSeed(seed);
  const rm = descentRun(difficultyId, { runSeed: seed });
  winNode(rm, 'stair');
  winNode(rm, 'column');
  winNode(rm, 'vigil', { riteWords: 3 });
  const key = nodeOf(rm, 'gate') ? 'gate' : 'lieutenant';
  if (key === 'gate') passNode(rm, 'landing');
  const army = strongArmy(rm, 3);
  for (const unit of army) {
    unit.stats.HP = 400;
    unit.currentHP = 400;
  }
  return playNode(rm, nodeOf(rm, key), army);
}

describe('the Lieutenant in his own battle', () => {
  it('fights with the rung’s sight, and First Light’s has none', () => {
    const on = (rung) => hisBattle(rung).b.battleConfig.lieutenantSight;
    expect(on('normal')).toBeUndefined();
    expect(on('dusk')).toEqual({ doubleTurn: null, threads: { every: 3 } });
    expect(on('hard')).toEqual({ doubleTurn: { every: 4 }, threads: { every: 2 } });
    expect(on('lunatic')).toEqual({ doubleTurn: { every: 3 }, threads: { every: 2 } });
  });

  it('on the doubled turn every foe acts twice, and the phase starts once', async () => {
    const { driver, b } = hisBattle('lunatic');
    const turns = []; // per enemy phase: how often each foe acted
    const phase = b.aiController.processEnemyPhase.bind(b.aiController);
    b.aiController.processEnemyPhase = (enemies, army, npcs, callbacks) => {
      const turn = b.turnManager.turnNumber;
      turns[turn] ||= { runs: 0, acted: new Map() };
      turns[turn].runs += 1;
      return phase(enemies, army, npcs, {
        ...callbacks,
        onUnitDone: (enemy, decision) => {
          const count = turns[turn].acted;
          count.set(enemy, (count.get(enemy) || 0) + 1);
          return callbacks.onUnitDone(enemy, decision);
        },
      });
    };
    for (let i = 0; i < 4; i++) await endTurn(driver);
    expect(b.result).toBe(null);
    expect(turns.slice(1).map((t) => t.runs)).toEqual([1, 1, 2, 1]);
    const living = b.enemyUnits.filter((u) => turns[2].acted.has(u) && u.currentHP > 0);
    expect(living.length).toBeGreaterThan(3);
    for (const foe of living) expect(turns[3].acted.get(foe), foe.name).toBe(2);
    expect(Math.max(...turns[4].acted.values())).toBe(1);
    expect(b.turnManager.turnNumber).toBe(5);
  });

  it('his threads catch an army that stands still, and never on the turn before a double', async () => {
    const { driver, b } = hisBattle('hard');
    const held = [];
    for (let i = 0; i < 8; i++) {
      await endTurn(driver);
      const turn = b.turnManager.turnNumber;
      if (b.playerUnits.some((u) => u._conditions?.some((c) => c.id === 'root' && c.burn)))
        held.push(turn);
    }
    expect(held.length).toBeGreaterThan(0);
    for (const turn of held) expect(turn % 4, `held on turn ${turn}`).not.toBe(0);
  });

  it('a suspend keeps the threads laid, and the count with them', async () => {
    const { driver, b } = hisBattle('hard');
    await endTurn(driver); // phase 1 lays threads
    const before = structuredClone(b._lieutenantSightState);
    expect(before.threads.length).toBeGreaterThan(0);
    const saved = JSON.parse(JSON.stringify(captureBattleWorldState(b).lieutenantSightState));
    b._lieutenantSightState = null;
    restoreBattleWorldState(b, { ...captureBattleWorldState(b), lieutenantSightState: saved });
    expect(b._lieutenantSightState).toEqual(before);
    const view = sightView({
      sight: b.battleConfig.lieutenantSight,
      state: b._lieutenantSightState,
      enemyUnits: b.enemyUnits,
      turn: 2,
    });
    expect(view).toMatchObject({ turnsLeft: 2, threads: before.threads });
  });
});

describe('a rewind', () => {
  const rewindTo = (b, snapshot, turn) => {
    restoreBattleWorldState(b, { ...captureBattleWorldState(b), lieutenantSightState: snapshot });
    b.turnManager.turnNumber = turn;
  };
  const stateOf = (b) => structuredClone(captureBattleWorldState(b).lieutenantSightState);

  it('to before a double turn brings it round again; to before the threads close, those too', async () => {
    const { driver, b } = hisBattle('lunatic');
    await endTurn(driver);
    const turn2 = stateOf(b);
    await endTurn(driver);
    await endTurn(driver); // the third enemy phase is the doubled one, and lays threads
    const turn4 = stateOf(b);
    expect([turn2.doubled, turn4.doubled]).toEqual([0, 3]);
    expect(turn4.threads.length).toBeGreaterThan(0);
    await endTurn(driver);
    expect(stateOf(b).threads).not.toEqual(turn4.threads);

    rewindTo(b, turn4, 4);
    expect(stateOf(b)).toEqual(turn4);
    await endTurn(driver);
    expect(stateOf(b).lastProcessedTurn).toBe(4);

    rewindTo(b, turn2, 2);
    await endTurn(driver);
    expect(stateOf(b).doubled).toBe(0);
    await endTurn(driver);
    expect(stateOf(b).doubled).toBe(3);
  });
});

describe('a marked stop', () => {
  /** The mark of `act` on a rung, or an ordinary elite's battle there, with an unkillable army. */
  function markedBattle(difficultyId, acts, pick = isLieutenantMark) {
    for (let seed = 1; seed < 20; seed++) {
      installSeed(seed);
      const rm = new RunManager(baseData);
      rm.startRun({ runSeed: seed, difficultyId, applyBlessingsAtStart: false });
      for (let i = 1; i < acts; i++) rm.advanceAct();
      const node = rm.nodeMap.nodes.find(pick);
      if (!node) continue;
      const army = strongArmy(rm, 3);
      for (const unit of army) unit.stats.HP = unit.currentHP = 900;
      return playNode(rm, node, army);
    }
    throw new Error('no such stop');
  }
  /** Turns whose enemy phase was doubled, and whether anyone was held, over `turns` turns. */
  async function wait({ driver, b }, turns) {
    const doubled = new Set();
    let held = false;
    for (let i = 0; i < turns && !b.result; i++) {
      await endTurn(driver);
      if (b._lieutenantSightState?.doubled) doubled.add(b._lieutenantSightState.doubled);
      held ||= b.playerUnits.some((u) => u._conditions?.some((c) => c.id === 'root'));
    }
    return { doubled: [...doubled], held };
  }

  it('Black Sun: threads and a double turn every 3rd, from Act I; Nightfall: threads alone', async () => {
    const black = await wait(markedBattle('lunatic', 1), 7);
    expect(black).toEqual({ doubled: [3, 6], held: true });
    const night = await wait(markedBattle('hard', 2), 7);
    expect(night).toEqual({ doubled: [], held: true });
  });

  it('ends with its captain, whoever else still stands', async () => {
    const battle = markedBattle('lunatic', 2);
    expect((await wait(battle, 3)).doubled).toEqual([3]);
    expect(battle.b._lieutenantSightState.threads.length).toBeGreaterThan(0);
    const captain = battle.b.enemyUnits.find((u) => u.isBoss);
    battle.b.enemyUnits = battle.b.enemyUnits.filter((u) => u !== captain);
    expect(battle.b.enemyUnits.length).toBeGreaterThan(2);
    const after = await wait(battle, 4);
    expect(battle.b.turnManager.turnNumber).toBeGreaterThan(6);
    expect(after).toEqual({ doubled: [3], held: false });
    expect(battle.b._lieutenantSightState.threads).toEqual([]);
  });

  it('an ordinary elite beside it is fought as ever', () => {
    const elite = (n) => n.battleParams?.isElite && !isLieutenantMark(n);
    expect(markedBattle('lunatic', 2, elite).b.battleConfig.lieutenantSight).toBeUndefined();
  });
});
