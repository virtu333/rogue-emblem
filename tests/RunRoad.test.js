// How far along its road a run got, and the furthest a save has got on each rung: what the
// run-end screen's thread is drawn from (engine/RunRoad.js, ui/runRoadModel.js).
//
// Ways this can fail: a loss counted a whole act ahead or behind; a run's own progress shown as
// the best it beat; a better run elsewhere forgotten; one rung's best shown on another; a save
// from before bests were kept reading as if nobody had ever walked; a cut drawn over a
// knot, or the best hidden under it.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  bestRoadOf,
  mergeBestRoads,
  normalizeBestRoads,
  roadPlaceOf,
  sanitizeDefeatContext,
  savedFallContext,
} from '../src/engine/RunRoad.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { RunManager } from '../src/engine/RunManager.js';
import { bestEnd, roadLayout } from '../src/art/loom/roadThread.js';
import { runRoadModel } from '../src/ui/runRoadModel.js';
import { installFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const FOUR = ['act1', 'act2', 'act3', 'finalBoss'];
/** A ten-row act: nodes n0..n9, one a row. */
const nodes = Array.from({ length: 10 }, (_, row) => ({ id: `n${row}`, row }));
const run = (over = {}) => ({
  actSequence: FOUR,
  actIndex: 1,
  difficultyId: 'normal',
  nodeMap: { nodes },
  currentNodeId: null,
  defeatContext: null,
  ...over,
});
const fellAt = (nodeId, over) => run({ defeatContext: { wasBoss: false, nodeId }, ...over });

describe('where a run ended', () => {
  it('a win is the whole road', () => {
    expect(roadPlaceOf(run({ actIndex: 3 }), 'victory')).toBe(4);
  });

  it('a fall is half a row into the battle it was lost in, inside its own act', () => {
    expect(roadPlaceOf(fellAt('n0'), 'defeat')).toBe(1.05);
    expect(roadPlaceOf(fellAt('n9'), 'defeat')).toBe(1.95);
  });

  it('a run given up stands at the last node it reached, never past its act', () => {
    expect(roadPlaceOf(run({ currentNodeId: 'n3' }), 'defeat')).toBe(1.4);
    expect(roadPlaceOf(run({ currentNodeId: 'n9' }), 'defeat')).toBe(1.99);
    expect(roadPlaceOf(run(), 'defeat')).toBe(1);
  });

  it('a fall saved before the node was kept falls back on the last node reached', () => {
    expect(roadPlaceOf(fellAt(undefined, { currentNodeId: 'n4' }), 'defeat')).toBe(1.5);
    expect(roadPlaceOf({}, 'defeat')).toBe(0);
  });

  // The slot screen's Accept defeat, when the recorded fall can no longer be resumed.
  it('a fall left in a suspended battle still says where, and to whom', () => {
    const checkpoint = { commanderKillerName: 'Fighter', bossName: 'Warchief' };
    const fall = (flag) => sanitizeDefeatContext(savedFallContext({ nodeId: 'n3', ...flag }));
    expect(fall({ checkpoint })).toEqual({ defeatedBy: 'Fighter', wasBoss: false, nodeId: 'n3' });
    expect(fall({ isBoss: true, checkpoint })).toEqual({ defeatedBy: 'Warchief', wasBoss: true, nodeId: 'n3' }); // prettier-ignore
    expect(fall({ checkpoint: null })).toEqual({ defeatedBy: null, wasBoss: false, nodeId: 'n3' });
  });
});

describe("a save's best on each rung", () => {
  it('drops what is not a place or not a rung, and two copies keep the further of each', () => {
    const dirty = { normal: 'x', dusk: -1, hard: 2.4, madeUp: 3, lunatic: Infinity };
    expect(normalizeBestRoads(dirty)).toEqual({ hard: 2.4 });
    expect(normalizeBestRoads(null)).toEqual({});
    expect(mergeBestRoads({ normal: 3, dusk: 1.2 }, { dusk: 2.1, hard: 0.5 })).toEqual({
      normal: 3,
      dusk: 2.1,
      hard: 0.5,
    });
  });

  it('a save from before bests were kept is read from its wins, its acts and its last run', () => {
    const save = (over) => ({ milestones: new Set(), runRecords: [], storyFlags: {}, ...over });
    expect(bestRoadOf(save(), 'normal', 4)).toBe(0);
    expect(bestRoadOf(save({ milestones: new Set(['beatAct1', 'beatAct2']) }), 'normal', 4)).toBe(
      2,
    );
    expect(bestRoadOf(save({ milestones: new Set(['beatGame']) }), 'normal', 4)).toBe(4);
    // Acts cleared somewhere say nothing about a harder rung.
    expect(bestRoadOf(save({ milestones: new Set(['beatAct3', 'beatGame']) }), 'hard', 5)).toBe(0);
    expect(bestRoadOf(save({ milestones: new Set(['beatHard']) }), 'hard', 5)).toBe(5);
    const won = [{ difficulty: 'dusk', actsCleared: 5 }];
    expect(bestRoadOf(save({ runRecords: won }), 'dusk', 5)).toBe(5);
    expect(bestRoadOf(save({ runRecords: won }), 'normal', 4)).toBe(0);
    const lastRun = { act: 'act3', difficultyId: 'hard' };
    expect(bestRoadOf(save({ storyFlags: { lastRun } }), 'hard', 5)).toBe(2);
    expect(bestRoadOf(save({ storyFlags: { lastRun } }), 'dusk', 5)).toBe(0);
  });
});

describe('the payout', () => {
  beforeEach(() => installFakeStorage());
  const openMeta = () => new MetaProgressionManager(data.metaUpgrades, 'road_meta');

  /** A run on `rung` that fell at its act's opening battle (or won), paid into `meta`. */
  function play(meta, { rung = 'normal', act = 0, result = 'defeat' } = {}) {
    const rm = new RunManager(data);
    rm.startRun({ runSeed: 7, difficultyId: rung });
    rm.actIndex = result === 'victory' ? rm.actSequence.length - 1 : act;
    for (let i = 0; i < rm.actIndex; i++) meta.recordMilestone(`beatAct${i + 1}`);
    if (result === 'defeat')
      rm.failRun({ defeatedBy: 'Archer', wasBoss: false, nodeId: rm.nodeMap.startNodeId });
    return { rm, road: rm.settleEndRunRewards(meta, result).road };
  }

  it('says the best before this run, then keeps the further, and it is there after a reload', () => {
    const first = play(openMeta(), { act: 1 });
    // The act it cleared on the way is a milestone already: its own, so no best is claimed.
    expect(first.road.best).toBe(0);
    expect(first.road.at).toBeGreaterThan(1);
    expect(first.road.at).toBeLessThan(1.2);
    const second = play(openMeta(), { act: 0 });
    expect(second.road.best).toBe(first.road.at);
    expect(openMeta().bestRoads).toEqual({ normal: first.road.at });
    const third = play(openMeta(), { act: 2 });
    expect(third.road.best).toBe(first.road.at);
    expect(openMeta().bestRoads).toEqual({ normal: third.road.at });
  });

  it('a second settle of the same run changes neither the record nor the best', () => {
    const meta = openMeta();
    const { rm, road } = play(meta, { act: 1 });
    expect(rm.settleEndRunRewards(meta, 'defeat').road).toEqual(road);
    expect(road.best).toBe(0);
  });

  it('a first win claims no earlier best, and the next loss reads it as the whole road', () => {
    expect(play(openMeta(), { result: 'victory' }).road).toEqual({ at: 4, best: 0 });
    expect(play(openMeta(), { act: 0 }).road.best).toBe(4);
    expect(play(openMeta(), { rung: 'dusk', act: 0 }).road.best).toBe(0);
  });

  it("an older save's best is said when it lies beyond this run", () => {
    const meta = openMeta();
    meta.recordMilestone('beatAct1');
    meta.recordMilestone('beatAct2');
    expect(play(meta, { act: 0 }).road.best).toBe(2);
  });

  it('where it fell survives the save', () => {
    const rm = new RunManager(data);
    rm.startRun({ runSeed: 7 });
    const context = {
      defeatedBy: 'Warchief',
      wasBoss: true,
      nodeId: rm.nodeMap.bossNodeId,
    };
    rm.failRun({ ...context, terminal: null, extra: 'x' });
    expect(rm.defeatContext).toEqual(context);
    const saved = JSON.parse(JSON.stringify(rm.toJSON()));
    expect(RunManager.fromJSON(saved, data).defeatContext).toEqual(context);
    saved.defeatContext.nodeId = 4;
    expect(RunManager.fromJSON(saved, data).defeatContext).toEqual({
      defeatedBy: 'Warchief',
      wasBoss: true,
    });
  });
});

describe('what the screen says', () => {
  const model = (road, over) =>
    runRoadModel(run(over), { result: 'defeat', rewards: { road }, rung: 'First Light' });

  it('a better run before is marked Best, and said', () => {
    const m = model({ at: 1.5, best: 2.4 });
    expect(m).toMatchObject({
      acts: ['I', 'II', 'III', 'IV'],
      at: 1.5,
      best: 2.4,
      held: false,
      bestLabel: 'Best',
      hereLabel: '',
    });
    expect(m.label).toBe('The road: cut in Act II. Your best on First Light reached Act III.');
    expect(model({ at: 1.5, best: 4 }).label).toBe(
      'The road: cut in Act II. You have won on First Light before.',
    );
  });

  it('passing an earlier best is marked; a first run and an equal one are not', () => {
    expect(model({ at: 2.4, best: 1.5 })).toMatchObject({
      bestLabel: '',
      hereLabel: 'Furthest yet',
    });
    for (const best of [0, 2.4])
      expect(model({ at: 2.4, best })).toMatchObject({ bestLabel: '', hereLabel: '' });
  });

  it('a win walks the whole road, unmarked', () => {
    const m = runRoadModel(run(), { result: 'victory', rewards: { road: { at: 4, best: 4 } } });
    expect(m).toMatchObject({ at: 4, held: true, bestLabel: '', hereLabel: '' });
    expect(m.label).toBe('The road: walked to its end.');
  });

  it('with no payout record the run itself says where it fell', () => {
    expect(runRoadModel(fellAt('n9'), { result: 'defeat' })).toMatchObject({ at: 1.95, best: 0 });
  });
});

describe('the thread on the page', () => {
  it('a cut keeps clear of the knots, and the best always shows past it', () => {
    // The narrowest phone's road and a desktop's, on the longest road there is.
    for (const width of [300, 350, 560]) {
      const L = roadLayout(width, 50, 5);
      let last = 0;
      for (let place = 0; place < 5; place += 0.05) {
        const x = L.x(place);
        expect(x).toBeGreaterThanOrEqual(last);
        last = x;
        const act = Math.floor(place);
        expect(x - L.gate(act)).toBeGreaterThanOrEqual(11);
        expect(L.gate(act + 1) - x).toBeGreaterThanOrEqual(11);
        for (const more of [0.05, 0.4, 1])
          if (place + more <= 5) {
            const end = bestEnd(L, { at: place, best: place + more });
            expect(end - x).toBeGreaterThanOrEqual(5);
          }
      }
    }
  });
});
