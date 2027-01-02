// The Lieutenant hunts the people who answer the banner (engine/MarchStory.js, and what the
// player is told of it, ui/MarchScenes.js).
//
// Ways this can fail, a test each:
//   1. the wrong stop is his: the run's opening fight, a later recruit stop, another act, the
//      prologue, or a second stop once the first is won;
//   2. nobody there wears his hood, or so many do that the fight is harder than it was;
//   3. the map's own dice move, so every seed's recruit stop is another battle than before;
//   4. a save says it twice, or says it in a run that never met him, or forgets to save it;
//   5. someone speaks who is not there.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  MARCH_MILESTONES,
  huntedRecruitLine,
  isHuntedStop,
  sightingLines,
} from '../src/engine/MarchStory.js';
import { classAtHuntedStop } from '../src/engine/LieutenantSoldiers.js';
import { HOODED_CLASSES } from '../src/engine/PortraitVariants.js';
import { wearsHoodInBattle } from '../src/art/hoodedSoldiers.js';
import { RunManager } from '../src/engine/RunManager.js';
import { requiredRunFormat } from '../src/engine/RunFormat.js';
import { generateBattle } from '../src/engine/MapGenerator.js';
import { huntedTalkLine, presentSighting, sightingDue } from '../src/ui/MarchScenes.js';
import { loadGameData } from './testData.js';
import { createSeededRng } from '../src/engine/SeededRng.js';

const data = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};

/** A First Light run on this seed, its opening fight won. */
function begin(seed) {
  const run = new RunManager(data, null);
  run.startRun({ difficultyId: 'normal', runSeed: seed });
  const [first] = run.getAvailableNodes();
  run.completeBattle(run.roster, first.id, 0);
  return run;
}
const recruitsOf = (run) => run.nodeMap.nodes.filter((n) => n.type === 'recruit');

/** The battle of a stop, drawn from a fixed stream, and how many draws it took. */
function battleAt(run, params, seed) {
  const roll = createSeededRng(seed);
  let draws = 0;
  const dice = vi.spyOn(Math, 'random').mockImplementation(() => (draws++, roll()));
  try {
    const config = generateBattle(structuredClone(params), data);
    return { config, draws };
  } finally {
    dice.mockRestore();
  }
}

describe('whose stop it is', () => {
  const node = { id: 'r', type: 'recruit' };
  const run = (over = {}) => ({
    mode: 'standard',
    currentAct: 'act1',
    completedBattles: 2,
    nodeMap: { nodes: [node, { id: 'x', type: 'battle', completed: true }] },
    ...over,
  });

  it('the first recruit stop fought in Act I', () => {
    expect(isHuntedStop(run(), node)).toBe(true);
  });

  it('never the opening fight, another act, another kind of stop, the prologue, or a won one', () => {
    expect(isHuntedStop(run({ completedBattles: 0 }), node)).toBe(false);
    expect(isHuntedStop(run({ currentAct: 'act2' }), node)).toBe(false);
    expect(isHuntedStop(run(), { ...node, type: 'battle' })).toBe(false);
    expect(isHuntedStop(run({ mode: 'prologue' }), node)).toBe(false);
    expect(isHuntedStop(run(), { ...node, completed: true })).toBe(false);
    expect(isHuntedStop(null, node)).toBe(false);
  });

  it('no later recruit stop once one is won', () => {
    const won = { id: 'r1', type: 'recruit', completed: true };
    expect(isHuntedStop(run({ nodeMap: { nodes: [won, node] } }), node)).toBe(false);
  });
});

describe('its garrison', () => {
  it('has a soldier of his in every run, and differs from before by one class at most', () => {
    let stops = 0;
    let changed = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const run = begin(seed);
      const [stop] = recruitsOf(run);
      if (!stop) continue;
      stops++;
      const params = run.getBattleParams(stop);
      expect(params.roadHunters).toBe(true);
      const { roadHunters: _, ...before } = params;
      const his = battleAt(run, params, seed);
      const plain = battleAt(run, before, seed);
      // The same dice, and the same map.
      expect(his.draws).toBe(plain.draws);
      expect(his.config.mapLayout).toEqual(plain.config.mapLayout);
      const names = ({ config }) => config.enemySpawns.map((e) => e.className);
      expect(names(his).some((c) => HOODED_CLASSES.includes(c))).toBe(true);
      const other = names(his).filter((c, i) => c !== names(plain)[i]);
      expect(other.length).toBeLessThanOrEqual(1);
      // Everyone else stands where they stood, at the level they had.
      const others = ({ config }) =>
        config.enemySpawns.filter((_, i) => names(his)[i] === names(plain)[i]);
      expect(others(his)).toEqual(others(plain));
      if (other.length) {
        changed++;
        expect(other).toEqual(['Soldier']);
        expect(names(plain).some((c) => HOODED_CLASSES.includes(c))).toBe(false);
      }
    }
    expect(stops).toBeGreaterThan(15);
    expect(changed).toBeGreaterThan(0);
  });

  it('the last slot alone is his, and only when nobody else there is', () => {
    const foot = [{ className: 'Fighter' }, { className: 'Archer' }];
    expect(classAtHuntedStop('Myrmidon', foot, false)).toBe('Myrmidon');
    expect(classAtHuntedStop('Myrmidon', foot, true)).toBe('Soldier');
    expect(classAtHuntedStop('Myrmidon', [{ className: 'Soldier' }], true)).toBe('Myrmidon');
  });

  it('his soldiers wear the hood there, and no others in Act I do', () => {
    const soldier = { name: 'Soldier', className: 'Soldier', faction: 'enemy' };
    const scene = (battleParams) => ({
      battleParams: { act: 'act1', ...battleParams },
      battleConfig: {},
      nodeId: 'n',
      runManager: { runSeed: 7 },
    });
    expect(wearsHoodInBattle(scene({ roadHunters: true }), soldier)).toBe(true);
    expect(wearsHoodInBattle(scene({}), soldier)).toBe(false);
    expect(wearsHoodInBattle(scene({ roadHunters: true }), { ...soldier, className: 'Archer' })).toBe(false); // prettier-ignore
  });

  it('a save that holds such a battle still loads on an older client', () => {
    const run = begin(3);
    const [stop] = recruitsOf(run);
    stop.battleParams = run.getBattleParams(stop);
    expect(requiredRunFormat(JSON.parse(JSON.stringify(run.toJSON()))).capabilities).toEqual([]);
  });
});

describe('what is said of it', () => {
  const army = (...names) => names.map((name) => ({ name }));

  it('every line is short enough for a phone, and there is one for a prisoner too', () => {
    const { huntedStop, firstRecruit, sighting } = data.dialogue.march;
    const lines = [...huntedStop, ...Object.values(firstRecruit), ...sighting.map((e) => e.line)];
    for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(90);
    expect(huntedRecruitLine(data.dialogue)).toBe(firstRecruit.recruit);
    expect(huntedRecruitLine(data.dialogue, { captive: true })).toBe(firstRecruit.captive);
    expect(huntedRecruitLine({})).toBeNull();
  });

  it('Gaspar sees him when he rides along; without him Edric does; without Sera nobody names him', () => {
    const who = (roster, pair) => sightingLines(data.dialogue, { roster, pair }).map((e) => e.speaker); // prettier-ignore
    expect(who(army('Edric', 'Sera', 'Gaspar'))).toEqual(['Gaspar', 'Sera', 'Edric']);
    expect(who(army('Edric', 'Sera'))).toEqual(['Edric', 'Sera', 'Edric']);
    expect(who(army('Edric', 'Gaspar'))).toEqual([]);
    expect(who(army('Kira', 'Voss'), ['Kira', 'Voss'])).toHaveLength(3);
  });
});

describe('each is told once a save', () => {
  let milestones;
  const sceneOf = (over = {}) => ({
    gameData: data,
    battleParams: { act: 'act1', roadHunters: true, isRecruitBattle: true },
    _battleSession: 1,
    sys: { isActive: () => true },
    scene: { isActive: () => true },
    runManager: {
      roster: [{ name: 'Edric' }, { name: 'Sera' }, { name: 'Gaspar' }],
      getStartingLordNames: () => ['Edric', 'Sera'],
    },
    registry: {
      get: (key) =>
        key === 'meta'
          ? {
              hasMilestone: (id) => milestones.has(id),
              recordMilestone: (id) => void milestones.add(id),
            }
          : null,
    },
    _showStoryDialogueOnce: vi.fn(async () => {}),
    ...over,
  });
  const archer = { name: 'Ada', className: 'Archer' };
  beforeEach(() => (milestones = new Set()));

  it('the recruit says who took the others, then later recruits their own line', () => {
    expect(huntedTalkLine(sceneOf(), archer)).toBe(data.dialogue.march.firstRecruit.recruit);
    expect([...milestones]).toEqual([MARCH_MILESTONES.recruit]);
    expect(huntedTalkLine(sceneOf(), archer)).toBeNull();
  });

  it('a lord who joins keeps their own line, and it waits for the next recruit', () => {
    expect(huntedTalkLine(sceneOf(), { name: 'Kira', isLord: true })).toBeNull();
    expect(milestones.size).toBe(0);
  });

  it('he is seen after the win, once', async () => {
    const scene = sceneOf();
    expect(sightingDue(scene)).toBe(true);
    expect(await presentSighting(scene)).toBe(true);
    expect(scene._showStoryDialogueOnce).toHaveBeenCalledWith(
      'march:sighting',
      data.dialogue.march.sighting,
    );
    expect([...milestones]).toEqual([MARCH_MILESTONES.sighting]);
    const next = sceneOf();
    expect(sightingDue(next)).toBe(false);
    expect(await presentSighting(next)).toBe(false);
    expect(next._showStoryDialogueOnce).not.toHaveBeenCalled();
  });

  it('a run without Sera leaves it for the next run', async () => {
    const scene = sceneOf();
    scene.runManager.roster = [{ name: 'Edric' }, { name: 'Gaspar' }];
    expect(await presentSighting(scene)).toBe(false);
    expect(milestones.size).toBe(0);
  });

  it('a battle left while he is on screen is not remembered as told', async () => {
    const scene = sceneOf();
    scene._showStoryDialogueOnce = vi.fn(async () => void (scene._battleSession = 2));
    await presentSighting(scene);
    expect(milestones.size).toBe(0);
  });

  it('nowhere else, and never without a save to remember it', () => {
    const elsewhere = sceneOf({ battleParams: { act: 'act1' } });
    expect(huntedTalkLine(elsewhere, archer)).toBeNull();
    expect(sightingDue(elsewhere)).toBe(false);
    const unsaved = sceneOf({ registry: { get: () => null } });
    expect(huntedTalkLine(unsaved, archer)).toBeNull();
    expect(sightingDue(unsaved)).toBe(false);
  });
});
