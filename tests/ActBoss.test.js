// The act's boss, chosen as its route map is drawn (engine/ActBoss.js, docs/specs/act-bosses.md).
//
// Ways this goes wrong:
//   - the road names one boss and the throne seats another (the promise to the player);
//   - the choice moves the rest of the act's road, or a redraw changes who waits;
//   - a boss is always, or hardly ever, on his own ground, or the Emperor leaves the snow and fire;
//   - his soldiers are all one kind, no different from anyone's, or in a small fight none of them
//     is his kind at all;
//   - the lean changes how many foes there are or how strong, or reaches an elite captain's stop;
//   - a run already in an act when this shipped plays a different fight, or an older client
//     refuses the save.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { installFakeStorage } from './helpers/fakeStorage.js';
import { seatActBoss } from '../src/engine/ActBoss.js';
import { classAtBossStop } from '../src/engine/BossSoldiers.js';
import { battleGenerationSeed, generateSeededBattle } from '../src/engine/BattleScout.js';
import { redrawRoute } from '../src/engine/RouteRedraw.js';
import { requiredRunFormat } from '../src/engine/RunFormat.js';
import { RunManager } from '../src/engine/RunManager.js';
import { buildLoomModel, describeLoomNode, loomShortLabel } from '../src/ui/loomModel.js';
import { withBossReview } from '../src/utils/devBossReview.js';
import { validateCrossReferences } from '../tools/validateCrossReferences.js';

installFakeStorage();
const data = loadGameData();
const ACTS = ['act1', 'act2', 'act3', 'act4'];
/** What the owner agreed to (2027-01-02): each boss's ground, and the kind his soldiers lean to. */
const AGREED = {
  'Iron Captain': { maps: ['castle_assault'], kind: ['Soldier'] },
  Warchief: { maps: ['hilltop_fortress'], kind: ['Fighter'] },
  'Knight Commander': { maps: ['three_roads_keep'], kind: ['Cavalier'] },
  Archmage: { maps: ['great_hall'], kind: ['Mage'] },
  'Dark Rider': { maps: ['two_gates'], kind: ['Cavalier', 'Thief'] },
  'Blade Lord': {
    maps: ['great_hall', 'act3_dark_champion_keep'],
    kind: ['Myrmidon', 'Swordmaster'],
  },
  'Iron Wall': { maps: ['long_road'], kind: ['Knight', 'General'] },
  'Berserker King': { maps: ['hilltop_fortress'], kind: ['Fighter', 'Berserker'] },
};
const EMPEROR_GROUND = ['eruption_point', 'act4_boss_intent_bastion', 'glacier_fortress'];

function begin(difficultyId, runSeed, gameData = data) {
  const run = new RunManager(gameData);
  run.startRun({ runSeed, difficultyId, applyBlessingsAtStart: false });
  return run;
}
/** The run set down at the start of an act, its road just drawn. */
function inAct(run, act) {
  run.actIndex = ACTS.indexOf(act);
  run.completedBattles = 5;
  run.nodeMap = run._buildActNodeMap();
  return run;
}
const bossStop = (run) => run.nodeMap.nodes.find((n) => n.id === run.nodeMap.bossNodeId);
/** The boss fight as the game would build it. `without` drops params first (an older save). */
function fight(run, { gameData = data, without = [] } = {}) {
  const node = bossStop(run);
  const params = { ...run.getBattleParams(node), deployCount: 7, isBoss: true };
  for (const key of without) delete params[key];
  const seed = battleGenerationSeed(params, { runSeed: run.runSeed, nodeId: node.id });
  return generateSeededBattle(params, gameData, seed);
}
const soldiers = (config) => config.enemySpawns.filter((s) => !s.isBoss);
const seatOf = (config) => config.enemySpawns.find((s) => s.isBoss);

/** The same data with every boss as he was before: no ground and no soldiers of his own. */
const plainData = (() => {
  const copy = structuredClone(data);
  for (const list of Object.values(copy.enemies.bosses))
    for (const boss of list) {
      delete boss.usualMaps;
      delete boss.usualMapChance;
      delete boss.soldierWeights;
    }
  return copy;
})();

describe('who waits at the end of the act', () => {
  it('the boss the road names is the boss on the throne, in every act and on every rung', () => {
    const met = new Set();
    for (const rung of ['normal', 'dusk', 'hard', 'lunatic'])
      for (const act of ACTS)
        for (let seed = 1; seed <= 8; seed++) {
          const run = begin(rung, seed * 101);
          if (!run.actSequence.includes(act)) continue;
          const named = bossStop(inAct(run, act)).battleParams.actBoss;
          expect(data.enemies.bosses[act].map((b) => b.name)).toContain(named);
          expect(seatOf(fight(run)).name).toBe(named);
          met.add(named);
        }
    expect([...met].sort()).toEqual([...Object.keys(AGREED), 'The Emperor'].sort());
  });

  it('a seed keeps its boss and ground; the rest of the road is what it was without him', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const act = ACTS[seed % 4];
      const run = inAct(begin('lunatic', seed * 7), act);
      const again = inAct(begin('lunatic', seed * 7), act);
      expect(bossStop(again)).toEqual(bossStop(run));
      const before = inAct(begin('lunatic', seed * 7, plainData), act);
      expect(bossStop(before).battleParams.actBoss).toBeUndefined();
      const rest = (r) => r.nodeMap.nodes.filter((n) => n.id !== r.nodeMap.bossNodeId);
      expect(rest(run)).toEqual(rest(before));
    }
  });

  it('a redrawn road leads to the same boss on the same ground', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const run = begin('normal', seed * 13);
      run.advanceAct();
      const before = structuredClone(bossStop(run));
      run.markNodeComplete(run.getAvailableNodes()[0].id);
      expect(redrawRoute(run).ok).toBe(true);
      const { templateId, battleParams } = bossStop(run);
      expect(battleParams.actBoss).toBe(before.battleParams.actBoss);
      expect(templateId).toBe(before.templateId);
    }
  });

  it('leaves the finale, the prologue and a map with no boss stop alone', () => {
    const run = begin('hard', 3);
    const finale = { actId: 'finalBoss', bossNodeId: 'b', nodes: [] };
    finale.nodes.push({ id: 'b', type: 'boss', row: 1, battleParams: { act: 'finalBoss' } });
    expect(seatActBoss(run, finale)).toBeNull();
    expect(finale.nodes[0].battleParams).toEqual({ act: 'finalBoss' });
    expect(seatActBoss(run, { actId: 'act1', bossNodeId: 'x', nodes: [] })).toBeNull();
  });
});

describe('his ground', () => {
  it('three fights in four are on his own map, the fourth on another of the act', () => {
    const seen = {};
    for (const act of ['act1', 'act2', 'act3'])
      for (let seed = 1; seed <= 700; seed++) {
        const nodeMap = {
          actId: act,
          bossNodeId: 'b',
          nodes: [{ id: 'b', type: 'boss', row: 9, battleParams: { act, objective: 'seize' } }],
        };
        const name = seatActBoss(
          { runSeed: seed, difficultyId: 'normal', gameData: data },
          nodeMap,
        );
        const { templateId, battleParams } = nodeMap.nodes[0];
        expect(battleParams.templateId).toBe(templateId);
        (seen[name] ??= []).push(templateId);
      }
    expect(Object.keys(seen).sort()).toEqual(Object.keys(AGREED).sort());
    for (const [name, maps] of Object.entries(seen)) {
      const own = maps.filter((id) => AGREED[name].maps.includes(id)).length / maps.length;
      // 230 to 350 fights each: three standard errors are under 9 points.
      expect(own, name).toBeGreaterThan(0.66);
      expect(own, name).toBeLessThan(0.84);
      for (const id of AGREED[name].maps) expect(maps, name).toContain(id);
      const others = new Set(maps.filter((id) => !AGREED[name].maps.includes(id)));
      // Act I has one other seize map; Acts II and III have at least five.
      expect(others.size, name).toBeGreaterThanOrEqual(
        ['Iron Captain', 'Warchief'].includes(name) ? 1 : 4,
      );
    }
  });

  it('the Emperor is always met in snow or fire country, each of the three maps often', () => {
    const count = Object.fromEntries(EMPEROR_GROUND.map((id) => [id, 0]));
    for (let seed = 1; seed <= 90; seed++)
      count[bossStop(inAct(begin('hard', seed), 'act4')).templateId]++;
    expect(Object.keys(count)).toEqual(EMPEROR_GROUND);
    for (const id of EMPEROR_GROUND) expect(count[id], id).toBeGreaterThanOrEqual(18);
  });
});

describe('his soldiers', () => {
  it('lean to his kind, a quarter to two fifths of them, and stay a mixed force', () => {
    const tally = {};
    for (const act of ['act1', 'act2', 'act3'])
      for (let seed = 1; seed <= 150; seed++) {
        const config = fight(inAct(begin('hard', seed * 31), act));
        const t = (tally[seatOf(config).name] ??= { all: 0, kind: 0, classes: new Set() });
        const classes = soldiers(config).map((s) => s.className);
        const his = classes.filter((c) => AGREED[seatOf(config).name].kind.includes(c)).length;
        // No fight misses his kind: a quarter of it at least, to the nearest soldier.
        expect(his, seatOf(config).name).toBeGreaterThanOrEqual(Math.round(classes.length / 4));
        t.all += classes.length;
        t.kind += his;
        classes.forEach((c) => t.classes.add(c));
      }
    for (const [name, t] of Object.entries(tally)) {
      expect(t.kind / t.all, name).toBeGreaterThan(0.25);
      expect(t.kind / t.all, name).toBeLessThan(0.45);
      // Everything else the act fields still turns up (Act I has five classes, the others twelve
      // or more; the opening rules and the rung hold a few back).
      const act = name === 'Iron Captain' || name === 'Warchief' ? 1 : 2;
      expect(t.classes.size, name).toBeGreaterThanOrEqual(act === 1 ? 5 : 11);
    }
    expect(Object.keys(tally)).toHaveLength(8);
  });

  it('changes what they are, never how many there are or what levels they stand at', () => {
    for (const act of ACTS) {
      const levels = { his: new Set(), plain: new Set() };
      for (let seed = 1; seed <= 40; seed++) {
        const run = inAct(begin('hard', seed * 17), act);
        const his = soldiers(fight(run));
        const plain = soldiers(fight(run, { gameData: plainData }));
        expect(his).toHaveLength(plain.length);
        for (const s of his) levels.his.add(s.level);
        for (const s of plain) levels.plain.add(s.level);
      }
      expect([...levels.his].sort(), act).toEqual([...levels.plain].sort());
    }
  });
});

describe('a slot short of his kind (classAtBossStop)', () => {
  const pool = { base: ['Soldier', 'Cavalier', 'Thief', 'Mage'], promoted: ['Sniper', 'General'] };
  const spawns = (...names) => [
    { className: 'Dark Knight', isBoss: true },
    ...names.map((className) => ({ className })),
  ];
  const take = (drew, weights, garrison) => classAtBossStop(drew, weights, { pool, ...garrison });

  it('swaps only the last slots he is short by, for the rarer of his kinds, tier for tier', () => {
    const riders = { Cavalier: 3, Thief: 3, Soldier: 1.5 };
    // Eight soldiers: two at least are his. Two slots left and none yet: both are swapped.
    const five = ['Soldier', 'Mage', 'Mage', 'Soldier', 'Mage'];
    const open = { total: 8, slotsLeft: 3, spawns: spawns(...five) };
    expect(take('Mage', riders, open)).toBe('Mage');
    const last = { total: 8, slotsLeft: 2, spawns: spawns(...five, 'Mage') };
    expect(take('Mage', riders, last)).toBe('Cavalier');
    const end = { total: 8, slotsLeft: 1, spawns: spawns(...five, 'Mage', 'Cavalier') };
    expect(take('Mage', riders, end)).toBe('Thief');
    const met = { total: 8, slotsLeft: 1, spawns: spawns('Cavalier', 'Thief', ...five) };
    expect(take('Mage', riders, met)).toBe('Mage');
    // A promoted slot takes his promoted class, or keeps its own when he has none.
    const walls = { Cavalier: 3, General: 3 };
    expect(take('Sniper', walls, { total: 4, slotsLeft: 1, spawns: spawns() })).toBe('General');
    expect(take('Sniper', riders, { total: 4, slotsLeft: 1, spawns: spawns() })).toBe('Sniper');
    expect(take('Mage', null, last)).toBe('Mage');
  });
});

describe('saves', () => {
  it('a boss stop saved without a name plays the fight it always did', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const run = inAct(begin('hard', seed * 5), ACTS[seed % 4]);
      const old = fight(run, { without: ['actBoss'] });
      expect(old).toEqual(fight(run, { without: ['actBoss'], gameData: plainData }));
      expect(data.enemies.bosses[run.currentAct].map((b) => b.name)).toContain(seatOf(old).name);
    }
  });

  it('the name rides the save, and every older client still loads the run', () => {
    const run = begin('normal', 11);
    const saved = JSON.parse(JSON.stringify(run.toJSON()));
    expect(requiredRunFormat(saved).capabilities).toEqual([]);
    const loaded = RunManager.fromJSON(saved, data);
    expect(bossStop(loaded)).toEqual(bossStop(run));
    expect(bossStop(loaded).battleParams.actBoss).toMatch(/^(Iron Captain|Warchief)$/);
  });
});

describe('what the player reads', () => {
  it('the boss stop names him from the act’s first stop', () => {
    const run = inAct(begin('normal', 4), 'act3');
    const node = bossStop(run);
    node.battleParams.actBoss = 'Iron Wall';
    const { nodes, startNodeId } = run.nodeMap;
    const state = buildLoomModel({ nodes, startNodeId, availableIds: [startNodeId] }).nodeState(
      node.id,
    );
    expect(state).toBe('future');
    const card = describeLoomNode(node, { state, actId: 'act3', enemies: data.enemies });
    expect(card.kind).toBe('BOSS');
    expect(card.boss).toBe('Iron Wall · General');
    expect(loomShortLabel(node)).toBe('IRON WALL');
    // A road drawn before this says no more than it did.
    delete node.battleParams.actBoss;
    expect(loomShortLabel(node)).toBe('BOSS');
    expect(describeLoomNode(node, { state, actId: 'act3', enemies: data.enemies }).boss).toBeNull();
  });
});

describe('the data and the review route', () => {
  it('the validator refuses a map the act does not draw and a class it does not field', () => {
    const errorsWith = (change) => {
      const enemies = structuredClone(data.enemies);
      change(enemies.bosses.act1[0], enemies.bosses.act1[1]);
      return validateCrossReferences({ enemies, mapTemplates: data.mapTemplates }).errors.filter(
        (e) => e.includes('bosses.act1'),
      );
    };
    expect(errorsWith(() => {})).toEqual([]);
    expect(errorsWith((b) => (b.usualMaps = ['glacier_fortress']))[0]).toContain('not drawn in');
    expect(errorsWith((b) => (b.usualMaps = ['nowhere']))[0]).toContain('no seize map');
    expect(errorsWith((b) => (b.soldierWeights = { Mage: 2 }))[0]).toContain('never fields a Mage');
    expect(errorsWith((b) => delete b.usualMaps)[0]).toContain('some do not');
  });

  it('`&boss=` opens that boss’s own fight; a map the route names still wins', () => {
    const review = (config) => withBossReview(config, data.enemies);
    expect(review({ boss: 'iron-wall', seed: 3 })).toMatchObject({
      actBoss: 'Iron Wall',
      eventAct: 3,
      nodeType: 'boss',
      template: 'long_road',
    });
    expect(review({ boss: 'The Emperor', seed: 2 }).template).toBe('glacier_fortress');
    expect(review({ boss: 'emperor', template: 'great_hall' }).template).toBe('great_hall');
    expect(review({ seed: 1 })).toEqual({ seed: 1 });
  });
});
