// The Lieutenant's marked stop (engine/LieutenantMark.js, docs/specs/lieutenant-marks.md). What
// could go wrong:
//   - a road cannot go round it, or it sits on the opening fights, the Ruins or the boss;
//   - it appears on a rung or in an act that has none, or in a run begun before marks existed;
//   - setting it moves the run's dice or any other stop of the map;
//   - it is not the elite fight the card promises, or nobody there wears his hood;
//   - the dark or an event takes it, or a redrawn road is rid of it;
//   - it is lost on save, or makes an older client refuse the run;
//   - the card does not say whose stop it is.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { installFakeStorage } from './helpers/fakeStorage.js';
import { RunManager } from '../src/engine/RunManager.js';
import { battleGenerationSeed, generateSeededBattle } from '../src/engine/BattleScout.js';
import { modifierRules, validateDifficultyConfig } from '../src/engine/DifficultyEngine.js';
import { nodeFallExemption } from '../src/engine/EclipseSystem.js';
import {
  isLieutenantMark,
  lieutenantMarkCandidates,
  markLieutenantStop,
} from '../src/engine/LieutenantMark.js';
import { classAtMarkedStop } from '../src/engine/LieutenantSoldiers.js';
import { HOODED_CLASSES } from '../src/engine/PortraitVariants.js';
import { isRedrawable } from '../src/engine/RouteEdit.js';
import { redrawRoute } from '../src/engine/RouteRedraw.js';
import { requiredRunFormat } from '../src/engine/RunFormat.js';
import { isHoodedBattle } from '../src/art/hoodedSoldiers.js';
import { describeLoomNode } from '../src/ui/loomModel.js';
import { nodeLabel } from '../src/ui/RouteGraph.js';

installFakeStorage();
const data = loadGameData();
const dialogue = JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url)));
const ACTS = ['act1', 'act2', 'act3', 'act4'];

function begin(difficultyId, runSeed, gameData = data) {
  const run = new RunManager(gameData);
  run.startRun({ runSeed, difficultyId, applyBlessingsAtStart: false });
  return run;
}
const marksOf = (run) => run.nodeMap.nodes.filter(isLieutenantMark);

/** The run in each of Acts I to IV in turn. */
function* actsOf(run) {
  for (const act of ACTS) {
    expect(run.currentAct).toBe(act);
    yield act;
    run.advanceAct();
  }
}

/** True when some road leads from the start to the boss without `avoid` (a walk, not a rule). */
function roadRound(nodeMap, avoid) {
  const byId = new Map(nodeMap.nodes.map((n) => [n.id, n]));
  const walk = (id) =>
    id === nodeMap.bossNodeId ||
    byId.get(id).edges.some((next) => next !== avoid && byId.has(next) && walk(next));
  return walk(nodeMap.startNodeId);
}

describe('where the mark stands', () => {
  it('Black Sun: one in each of Acts I to IV; Nightfall: none in Act I; the lower rungs: none', () => {
    const count = { normal: 0, dusk: 0, hard: 0, lunatic: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      for (const act of actsOf(begin('lunatic', seed))) expect(act).toBeTruthy();
      const black = begin('lunatic', seed);
      const night = begin('hard', seed);
      for (const act of ACTS) {
        count.lunatic += marksOf(black).length;
        expect(marksOf(black).length).toBeLessThanOrEqual(1);
        expect(marksOf(night).length).toBeLessThanOrEqual(act === 'act1' ? 0 : 1);
        count.hard += marksOf(night).length;
        black.advanceAct();
        night.advanceAct();
      }
      for (const rung of ['normal', 'dusk']) {
        const run = begin(rung, seed);
        for (let i = 0; i < 3; i++) {
          count[rung] += marksOf(run).length;
          run.advanceAct();
        }
      }
    }
    expect(count.normal + count.dusk).toBe(0);
    // A rare map leaves him no battle to take (about one in a hundred).
    expect(count.lunatic).toBeGreaterThanOrEqual(46);
    expect(count.hard).toBeGreaterThanOrEqual(34);
  });

  it('a road always goes round it, and it keeps off the first two rows, the Ruins and the boss', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = begin('lunatic', seed * 31);
      for (const act of actsOf(run)) {
        const [node] = marksOf(run);
        if (!node) continue;
        const where = `${act} seed ${seed * 31} ${node.id}`;
        const lastRow = Math.max(...run.nodeMap.nodes.map((n) => n.row));
        expect(roadRound(run.nodeMap, node.id), where).toBe(true);
        expect(node.row, where).toBeGreaterThanOrEqual(2);
        expect(node.row, where).toBeLessThanOrEqual(lastRow - 2);
      }
    }
  });

  it('a battle with no other stop beside it is never his', () => {
    const node = (id, row, edges, more = {}) => ({
      id,
      row,
      col: 2,
      type: 'battle',
      edges,
      battleParams: { objective: 'rout' },
      ...more,
    });
    const nodes = [
      node('a', 0, ['b']),
      node('b', 1, ['c']),
      node('c', 2, ['d1', 'd2']),
      node('d1', 3, ['e']),
      node('d2', 3, ['e'], { type: 'shop', battleParams: null }),
      node('e', 4, ['f']),
      node('f', 5, ['g']),
      node('g', 6, ['h']),
      node('h', 7, [], { type: 'boss' }),
    ];
    const ids = () =>
      lieutenantMarkCandidates({ nodes, startNodeId: 'a', bossNodeId: 'h' }).map((n) => n.id);
    expect(ids()).toEqual(['d1']);
    nodes[3].battleParams.isElite = true; // already an elite: nothing for him to change
    expect(ids()).toEqual([]);
  });
});

describe('what setting it leaves alone', () => {
  it('every other stop of the map, and the dice', () => {
    const plain = structuredClone(data);
    delete plain.difficulty.modes.lunatic.lieutenantMarkActs;
    for (let seed = 1; seed <= 8; seed++) {
      const draws = [];
      const maps = [data, plain].map((gameData) => {
        const run = begin('lunatic', seed, gameData);
        const real = Math.random;
        let n = 0;
        Math.random = () => {
          n++;
          return real();
        };
        const map = run._buildActNodeMap();
        Math.random = real;
        draws.push(n);
        return map;
      });
      expect(draws).toEqual([0, 0]);
      const mark = maps[0].nodes.find(isLieutenantMark)?.id;
      const others = (map) => map.nodes.filter((n) => n.id !== mark);
      expect(others(maps[0])).toEqual(others(maps[1]));
      const shape = ({ id, row, col, type, edges }) => ({ id, row, col, type, edges });
      expect(maps[0].nodes.map(shape)).toEqual(maps[1].nodes.map(shape));
    }
  });

  it('the same run sets the same mark', () => {
    expect(begin('lunatic', 77).nodeMap).toEqual(begin('lunatic', 77).nodeMap);
  });

  it('a run begun before marks existed meets none, in its later acts too', () => {
    const run = begin('lunatic', 5);
    const saved = JSON.parse(JSON.stringify(run.toJSON()));
    delete saved.difficultyModifiers.lieutenantMarkActs;
    const old = RunManager.fromJSON(saved, data);
    old.advanceAct();
    expect(old.currentAct).toBe('act2');
    expect(marksOf(old)).toEqual([]);
  });
});

describe('the fight', () => {
  it('is an elite seize battle under a captain, a third of it at least in his hood', () => {
    let his = 0;
    let foes = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const run = begin('lunatic', seed * 7);
      run.completedBattles = 3; // past the first battle's Fighters-only rule
      for (const act of actsOf(run)) {
        const [node] = marksOf(run);
        if (!node) continue;
        expect(node.type).toBe('battle');
        expect(node.battleParams).toMatchObject({ act, objective: 'seize', isElite: true });
        expect(nodeLabel(node)).toBe('Elite battle');
        const template = data.mapTemplates.seize.find((t) => t.id === node.battleParams.templateId);
        expect(template?.bossOnly ?? false).toBe(false);
        expect(template.acts).toContain(act);
        const params = { ...run.getBattleParams(node), deployCount: 6 };
        const config = generateSeededBattle(
          params,
          data,
          battleGenerationSeed(params, { runSeed: run.runSeed, nodeId: node.id }),
        );
        const captain = config.enemySpawns.find((e) => e.isBoss);
        expect(data.enemies.elites[act].map((e) => e.name)).toContain(captain.name);
        const garrison = config.enemySpawns.filter((e) => !e.isBoss);
        foes += garrison.length;
        his += garrison.filter((e) => HOODED_CLASSES.includes(e.className)).length;
        expect(isHoodedBattle({ act, marked: isLieutenantMark(params) })).toBe(true);
      }
    }
    expect(his / foes).toBeGreaterThan(1 / 3);
  });

  it('his share stops growing once it is met, and nobody mounted or flying is changed', () => {
    const soldiers = (n) => Array.from({ length: n }, () => ({ className: 'Soldier' }));
    expect(classAtMarkedStop('Fighter', soldiers(3), 10)).toBe('Soldier');
    expect(classAtMarkedStop('Fighter', soldiers(4), 10)).toBe('Fighter');
    // The captain is not one of them.
    const captain = [{ className: 'Soldier', isBoss: true }];
    expect(classAtMarkedStop('Fighter', [...soldiers(3), ...captain], 10)).toBe('Soldier');
    for (const name of ['Cavalier', 'Pegasus Knight', 'Mage', 'Cleric', 'Necromancer'])
      expect(classAtMarkedStop(name, [], 10)).toBe(name);
    // A stand-in is a class the hood is drawn for, of the tier it replaces.
    const tier = (name) => data.classes.find((c) => c.name === name).tier;
    for (const { name } of data.classes) {
      const instead = classAtMarkedStop(name, [], 10);
      if (instead === name) continue;
      expect(HOODED_CLASSES).toContain(instead);
      expect(tier(instead), name).toBe(tier(name));
    }
  });
});

describe('what can happen to it', () => {
  it('the dark never takes it, and an event never redraws it', () => {
    const run = begin('lunatic', 11);
    const [node] = marksOf(run);
    expect(nodeFallExemption(node, { nodeMap: run.nodeMap })).toBe('marked');
    expect(isRedrawable(run, node)).toBe(false);
    run.eclipse = { ...run.eclipse, shadow: 100, actShadow: 100 };
    const fell = run.applyEclipseNow();
    expect(fell.length).toBeGreaterThan(3);
    expect(fell).not.toContain(node);
    expect(marksOf(run)).toEqual([node]);
  });

  it('a redrawn road has one too while his is still ahead, and none once it is behind', () => {
    let moved = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const run = begin('lunatic', seed);
      const [before] = marksOf(run);
      run.markNodeComplete(run.getAvailableNodes()[0].id);
      const old = JSON.stringify(before);
      expect(redrawRoute(run).ok).toBe(true);
      const after = marksOf(run);
      expect(after.length).toBeLessThanOrEqual(1);
      if (!after.length) continue;
      moved += JSON.stringify(after[0]) === old ? 0 : 1;
      expect(roadRound(run.nodeMap, after[0].id)).toBe(true);
      // Nobody has walked it: take the party past its row, then draw again.
      let guard = 20;
      const rowOf = () => run.nodeMap.nodes.find((n) => n.id === run.currentNodeId).row;
      while (rowOf() < after[0].row && guard--) {
        const next = run.getAvailableNodes();
        run.markNodeComplete((next.find((n) => n.id !== after[0].id) || next[0]).id);
      }
      if (!redrawRoute(run).ok) continue;
      expect(marksOf(run).filter((n) => n.row > rowOf())).toEqual([]);
    }
    expect(moved).toBeGreaterThanOrEqual(8);
  });

  it('a map that holds his mark gets no second', () => {
    const run = begin('lunatic', 3);
    expect(marksOf(run)).toHaveLength(1);
    expect(markLieutenantStop(run, run.nodeMap, { draw: 1 })).toBe(null);
    expect(marksOf(run)).toHaveLength(1);
  });

  it('a save keeps it, and every older client still loads the run', () => {
    const run = begin('lunatic', 9);
    const saved = JSON.parse(JSON.stringify(run.toJSON()));
    expect(requiredRunFormat(saved).capabilities).toEqual([]);
    const loaded = RunManager.fromJSON(saved, data);
    expect(marksOf(loaded)).toEqual(marksOf(run));
    expect(marksOf(loaded)).toHaveLength(1);
  });
});

describe('what the player reads', () => {
  const cardOf = (run, state) =>
    describeLoomNode(marksOf(run)[0], {
      state,
      actId: run.currentAct,
      mapTemplates: data.mapTemplates,
      dialogue,
      eliteLoot: { choices: 4, picks: 2 },
      markSight: run.difficultyModifiers.lieutenantMarkSight,
    });

  it('the card leads with the kind of fight, then whose it is, and the line is his', () => {
    const run = begin('lunatic', 9);
    for (const act of actsOf(run)) {
      const card = cardOf(run, 'future');
      expect(card.kind).toBe('ELITE');
      expect(card.marked).toBe(true);
      expect(card.text).toMatch(/Lieutenant/);
      expect(card.tags.map((t) => t.text)).toContain('Loot: pick 2 of 4');
      expect(card.flavorBy).toBe('The Lieutenant');
      expect(dialogue.nodeFlavor.marked[act]).toContain(card.flavor);
      expect(card.flavor.length).toBeLessThanOrEqual(90);
    }
  });

  it('the card says what his sight does there, by rung, and nothing once it is won', () => {
    const tags = (run, state) => cardOf(run, state).tags.map((t) => t.text);
    const black = begin('lunatic', 9);
    expect(tags(black, 'future')).toEqual(expect.arrayContaining(['Red threads', 'Double turns']));
    expect(tags(black, 'done')).not.toContain('Red threads');
    const night = begin('hard', 9);
    night.advanceAct();
    expect(tags(night, 'future')).toContain('Red threads');
    expect(tags(night, 'future')).not.toContain('Double turns');
  });

  it('once it is won the card no longer says he holds it', () => {
    expect(cardOf(begin('lunatic', 9), 'done').text).not.toMatch(/Lieutenant/);
  });

  it('the difficulty screen says which acts, on the rungs that have them', () => {
    const line = (rung) =>
      modifierRules(data.difficulty.modes[rung])
        .map((r) => r.text)
        .filter((t) => /Lieutenant marks/.test(t));
    expect(line('normal')).toEqual([]);
    expect(line('dusk')).toEqual([]);
    expect(line('hard')).toEqual(['The Lieutenant marks one stop an act (Acts II to IV)']);
    expect(line('lunatic')).toEqual(['The Lieutenant marks one stop an act (Acts I to IV)']);
    const sight = (rung) =>
      modifierRules(data.difficulty.modes[rung]).filter((r) => /his marked stops/.test(r.text));
    expect(['normal', 'dusk', 'hard', 'lunatic'].map((r) => sight(r).length)).toEqual([0, 0, 1, 2]);
  });

  it('a wrong act in the table is refused', () => {
    const broken = structuredClone(data.difficulty);
    broken.modes.hard.lieutenantMarkActs = ['act9'];
    expect(validateDifficultyConfig(broken).errors.join()).toMatch(/lieutenantMarkActs/);
    expect(validateDifficultyConfig(data.difficulty).errors).toEqual([]);
  });
});
