// What an act's battles ask for (engine/BattleGoalMix.js, docs/specs/map-variety.md): more
// Escapes, at an ordinary battle's rewards, and about half the recruit stops as a Rescue. Each
// test catches one way it could go wrong:
//   - runs still meet hardly anything but "defeat everyone";
//   - the pass moves a road, a map or a seed it was not meant to touch, or reads Math.random;
//   - an extra Escape pays as an elite, stands on an act's first rows, beside another, or on a
//     stop that promised a village or a caravan;
//   - a redraw leaves the new road unmixed, or changes the stops behind the party;
//   - the prologue or the Descent is mixed too.
import { afterEach, describe, expect, it } from 'vitest';
import { RunManager } from '../src/engine/RunManager.js';
import { mixBattleGoals } from '../src/engine/BattleGoalMix.js';
import { redrawRoute } from '../src/engine/RouteRedraw.js';
import { convertNodeToRoutBattle } from '../src/engine/NodeMapGenerator.js';
import { previewObjectives } from '../src/engine/ObjectivePreview.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const ACTS = ['act1', 'act2', 'act3'];
const RUNS = 120;

afterEach(() => restoreMathRandom());

function runOn(seed, difficultyId = 'normal') {
  const run = new RunManager(data);
  run.startRun({ runSeed: seed, difficultyId, applyBlessingsAtStart: false });
  return run;
}

/** The act maps of a run, drawn without playing it. */
function mapsOf(seed) {
  const run = runOn(seed);
  const maps = { act1: structuredClone(run.nodeMap) };
  for (const act of ACTS.slice(1)) {
    run.advanceAct();
    maps[act] = structuredClone(run.nodeMap);
  }
  return maps;
}
const ALL = Array.from({ length: RUNS }, (_, i) => mapsOf(1000 + i * 37));
const nodesOf = (act = null) =>
  ALL.flatMap((maps) =>
    Object.entries(maps)
      .filter(([id]) => !act || id === act)
      .flatMap(([, map]) => map.nodes),
  );
const isEscape = (n) => n.battleParams?.objective === 'escape';
const isExtraEscape = (n) => isEscape(n) && !n.battleParams.isElite;
/** What a battle before the boss asks for: 'rout' only when every foe must fall. */
const goalOf = (n) =>
  previewObjectives(n.battleParams, data.setPieces, data.mapTemplates)?.kind ||
  n.battleParams.objective;

describe('a run as it is drawn', () => {
  it('asks for more than "defeat everyone" in about half its battles', () => {
    const battles = nodesOf().filter((n) => n.type === 'battle' || n.type === 'recruit');
    const rout = battles.filter((n) => goalOf(n) === 'rout').length / battles.length;
    expect(rout).toBeGreaterThan(0.4);
    expect(rout).toBeLessThan(0.6);
  });

  it('makes about half the recruit stops a Rescue, in every act', () => {
    for (const act of ACTS) {
      const recruits = nodesOf(act).filter((n) => n.type === 'recruit');
      const rescues = recruits.filter((n) => n.battleParams.rescue === true).length;
      expect(rescues / recruits.length, act).toBeGreaterThan(0.38);
      expect(rescues / recruits.length, act).toBeLessThan(0.62);
    }
  });

  it('marks nothing but recruit stops as a Rescue', () => {
    expect(nodesOf().filter((n) => n.battleParams?.rescue && n.type !== 'recruit')).toEqual([]);
  });

  it('has extra Escapes that are ordinary battles, on a map of their goal, past the first rows', () => {
    const extra = nodesOf().filter(isExtraEscape);
    expect(extra.length).toBeGreaterThan(50);
    const escapeMaps = new Set(data.mapTemplates.escape.map((t) => t.id));
    for (const node of extra) {
      const where = node.id;
      expect(node.type, where).toBe('battle');
      expect(node.battleParams.hasVillage || node.battleParams.hasCaravan, where).toBeFalsy();
      expect(escapeMaps.has(node.battleParams.templateId), where).toBe(true);
      expect(node.templateId, where).toBe(node.battleParams.templateId);
      expect(node.row, where).toBeGreaterThanOrEqual(node.id.startsWith('act1') ? 3 : 2);
    }
    // Act I has some of them.
    expect(extra.some((n) => n.id.startsWith('act1'))).toBe(true);
  });

  it('never makes an Escape of the stop before or after another', () => {
    for (const maps of ALL)
      for (const map of Object.values(maps))
        for (const node of map.nodes.filter(isEscape))
          for (const next of map.nodes.filter((n) => node.edges.includes(n.id) && isEscape(n)))
            // The generator's own two elite Escapes may meet; this pass adds none beside one.
            expect([node, next].some(isExtraEscape), `${node.id} > ${next.id}`).toBe(false);
  });
});

describe('the pass itself', () => {
  /** The act's map as the generator left it: this pass undone on a copy it never ran on. */
  function unmixed(seed) {
    const run = runOn(seed);
    const fresh = structuredClone(run.nodeMap);
    for (const node of fresh.nodes) {
      if (node.battleParams) delete node.battleParams.rescue;
      if (isExtraEscape(node)) {
        installSeed(5);
        convertNodeToRoutBattle(node, 'act1', data.mapTemplates, { objective: 'rout' });
        restoreMathRandom();
      }
    }
    return { run, fresh };
  }

  it('is the same for a seed whatever the dice are at, and never rolls them', () => {
    const { run, fresh } = unmixed(4242);
    const a = structuredClone(fresh);
    const b = structuredClone(fresh);
    installSeed(1);
    const first = mixBattleGoals(run, a);
    const after = Math.random();
    installSeed(1);
    expect(Math.random()).toBe(after);
    installSeed(99);
    expect(mixBattleGoals(run, b)).toEqual(first);
    expect(b).toEqual(a);
  });

  it('changes only the stops it reports, and of a Rescue only its mark', () => {
    let escapes = 0;
    let rescues = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { run, fresh } = unmixed(seed);
      const mixed = structuredClone(fresh);
      const changed = mixBattleGoals(run, mixed);
      for (const node of mixed.nodes) {
        const was = fresh.nodes.find((n) => n.id === node.id);
        if (changed.escapes.includes(node.id)) {
          escapes++;
          // The stop keeps its place on the road, its foes' levels and its battle's seed.
          expect([node.type, node.row, node.col, node.edges]).toEqual([was.type, was.row, was.col, was.edges]); // prettier-ignore
          expect(node.battleParams.battleSeed).toBe(was.battleParams.battleSeed);
          expect(node.battleParams.levelRange).toEqual(was.battleParams.levelRange);
        } else if (changed.rescues.includes(node.id)) {
          rescues++;
          const { rescue, ...rest } = node.battleParams;
          expect(rescue).toBe(true);
          expect({ ...node, battleParams: rest }).toEqual(was);
        } else expect(node).toEqual(was);
      }
    }
    expect(escapes).toBeGreaterThan(0);
    expect(rescues).toBeGreaterThan(0);
  });

  it("leaves the prologue's authored road alone", () => {
    for (let seed = 1; seed <= 5; seed++) {
      const run = new RunManager(data);
      run.startPrologue(data);
      run.runSeed = seed;
      const before = structuredClone(run.nodeMap);
      expect(mixBattleGoals(run, run.nodeMap)).toEqual({ escapes: [], rescues: [] });
      expect(run.nodeMap).toEqual(before);
    }
  });

  it('mixes a road drawn again, and leaves the rows behind the party as they were', () => {
    let rescues = 0;
    let recruits = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const run = runOn(seed);
      for (let i = 0; i < 2; i++) run.markNodeComplete(run.getAvailableNodes()[0].id);
      const row = run.nodeMap.nodes.find((n) => n.id === run.currentNodeId).row;
      const behind = (map) =>
        map.nodes
          .filter((n) => n.row <= row)
          .map((n) => [n.id, n.battleParams?.objective, n.battleParams?.rescue]);
      const was = behind(run.nodeMap);
      expect(redrawRoute(run).ok).toBe(true);
      expect(behind(run.nodeMap)).toEqual(was);
      const ahead = run.nodeMap.nodes.filter((n) => n.row > row && n.type === 'recruit');
      recruits += ahead.length;
      rescues += ahead.filter((n) => n.battleParams.rescue).length;
    }
    expect(rescues / recruits).toBeGreaterThan(0.3);
    expect(rescues / recruits).toBeLessThan(0.7);
  });
});
