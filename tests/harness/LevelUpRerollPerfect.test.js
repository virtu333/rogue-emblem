// Perfect Year ("A level-up raises every stat") and the level-up reroll, over the real battle
// checkpoint (BattleSuspendController.rewriteCheckpoint).
//
// Ways this can fail: a level rerolled into a perfect one counts nothing; it counts in memory
// but not in the rewritten checkpoint (a reload loses it); a refused write keeps the count
// though the reroll was undone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './JourneyTestSetup.js';
import { RunDriver, JourneyStorage } from './RunDriver.js';
import { journeyBattleScene } from './JourneyBattleScene.js';
import { battleLevelUpReroll } from '../../src/ui/LevelUpRerollController.js';
import { emptyBattleFeats } from '../../src/engine/BattleFeats.js';
import { loadRun } from '../../src/engine/RunManager.js';
import { createUnit } from '../../src/engine/UnitManager.js';
import { XP_STAT_NAMES } from '../../src/utils/constants.js';

const table = (value) => Object.fromEntries(XP_STAT_NAMES.map((stat) => [stat, value]));

beforeEach(() => vi.stubGlobal('localStorage', new JourneyStorage()));
afterEach(() => vi.unstubAllGlobals());

/** A battle at a checkpoint, one unit just risen to level 6 (+1 HP), its card on screen. */
function levelledUp() {
  const d = new RunDriver(localStorage);
  d.run.metaEffects = { ...d.run.metaEffects, rewardRerolls: 2 };
  d.run.beginBattleInProgress(d.run.nodeMap.nodes[0].id, { battleParams: {} });
  const scene = journeyBattleScene(d.run, d.data);
  scene._battleFeats = emptyBattleFeats();
  const fighter = d.data.classes.find((c) => c.name === 'Fighter');
  const unit = createUnit(fighter, 6, d.data.weapons, { name: 'Ally' });
  Object.assign(unit, { faction: 'player', col: 1, row: 1, growths: table(100) });
  scene.playerUnits = [unit];
  scene.addUnitGraphic(unit);
  expect(scene._captureSuspendCheckpoint({ session: scene._battleSession })).toBe(true);
  const record = { gains: { ...table(0), HP: 1 }, newLevel: 6 };
  const entry = { unitName: unit.name, unitId: unit.battleEntityId, levelUp: record };
  return { d, scene, record, reroll: battleLevelUpReroll(scene, entry, { cards: [entry] }) };
}

describe('a level rerolled into a perfect one', () => {
  it('counts, in memory and in the checkpoint a reload reads', () => {
    const { d, scene, record, reroll } = levelledUp();
    expect(reroll.run().ok).toBe(true);
    expect(record.gains).toEqual(table(1));
    expect(scene._battleFeats.perfectLevelUps).toBe(1);
    const { checkpoint } = loadRun(d.data, 1).battleInProgress;
    expect(checkpoint.battleFeats.perfectLevelUps).toBe(1);
    expect(d.run.rewardRerollsSpent).toBe(1);
  });

  it('a refused save undoes the reroll and its count', () => {
    const { d, scene, record, reroll } = levelledUp();
    scene._persistBattleRunState = () => ({ ok: false, reason: 'write_error' });
    expect(reroll.run().ok).toBe(false);
    expect(record.gains).toEqual({ ...table(0), HP: 1 });
    expect(scene._battleFeats.perfectLevelUps).toBe(0);
    expect(d.run.rewardRerollsSpent).toBe(0);
  });
});
