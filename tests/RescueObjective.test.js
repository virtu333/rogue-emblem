// A Rescue: a recruit stop where the recruit is a prisoner (engine/RescueObjective.js,
// docs/specs/map-variety.md). Each test catches one way it could go wrong:
//   - the battle ends at the captor's fall with the prisoner still held, or never ends when the
//     prisoner is freed first;
//   - a foe strikes the prisoner, chases them, wakes for them, or bursts on them;
//   - a freed recruit keeps the foes' mercy;
//   - the prisoner is seated away from the captor, or where who came cannot stand;
//   - the mark is lost on a save, or an ordinary recruit stop draws a captains map, whose
//     captain's fall would end it with the recruit unspoken to;
//   - the words on the route, the strip and the beacon say something else than the rules.
import { readFileSync } from 'fs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  heldPrisoner,
  objectivesWon,
  pickPrisonerTile,
  recruitsOwed,
} from '../src/engine/RescueObjective.js';
import { enemyTargets, isPrisoner } from '../src/engine/RecruitNpc.js';
import { AIController } from '../src/engine/AIController.js';
import { deathburstVictims } from '../src/engine/AffixSystem.js';
import { objectivesOf, statusView } from '../src/engine/BattleObjectives.js';
import { previewObjectives } from '../src/engine/ObjectivePreview.js';
import { generateBattle } from '../src/engine/MapGenerator.js';
import { validateMapTemplatesConfig } from '../src/engine/MapTemplateEngine.js';
import { templateCaptainGroups } from '../src/engine/TemplateLayout.js';
import { guidanceText } from '../src/engine/Guidance.js';
import { RunManager } from '../src/engine/RunManager.js';
import { describeLoomNode } from '../src/ui/loomModel.js';
import { recruitObjectiveLine } from '../src/ui/RecruitBeaconController.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import { HeadlessBattle } from './harness/HeadlessBattle.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const dialogue = JSON.parse(readFileSync('data/dialogue.json', 'utf8'));
const RESCUE_MAPS = data.mapTemplates.rout.filter((t) => t.rescue).map((t) => t.id);
const manhattan = (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);

afterEach(() => restoreMathRandom());

const params = (extra = {}) => ({
  act: 'act2',
  objective: 'rout',
  isRecruitBattle: true,
  rescue: true,
  deployCount: 5,
  difficultyId: 'normal',
  row: 3,
  levelRange: [5, 8],
  ...extra,
});

function generate(seed, extra = {}) {
  installSeed(seed);
  try {
    return generateBattle(params(extra), data);
  } finally {
    restoreMathRandom();
  }
}

function open(seed, extra = {}) {
  installSeed(seed);
  const battle = new HeadlessBattle(data, { ...params(extra), battleSeed: 900 + seed });
  battle.init();
  restoreMathRandom();
  return battle;
}
const captorOf = (battle) => battle.enemyUnits.find((u) => u.authoredId === 'captain_guards');
const fell = (battle, unit) => battle._removeUnit(unit, { killer: battle.playerUnits[0] });
/** A lord beside the recruit says the word. */
function talk(battle) {
  const lord = battle.playerUnits.find((u) => u.isLord);
  const npc = battle.npcUnits[0];
  battle.selectedUnit = lord;
  battle._executeTalk(lord, npc);
  return npc;
}

describe('winning a Rescue', () => {
  it('takes the captor and the prisoner, the captor first', () => {
    const battle = open(3);
    fell(battle, captorOf(battle));
    expect(battle.enemyUnits.length).toBeGreaterThan(0);
    expect(battle._checkBattleEnd()).toBe(false);
    const npc = talk(battle);
    expect(battle.playerUnits).toContain(npc);
    expect(battle.result).toBe('victory');
  });

  it('or the prisoner first, with other foes still standing', () => {
    const battle = open(4);
    talk(battle);
    expect(battle._checkBattleEnd()).toBe(false);
    expect(battle.result).not.toBe('victory');
    fell(battle, captorOf(battle));
    expect(battle.enemyUnits.length).toBeGreaterThan(0);
    expect(battle._checkBattleEnd()).toBe(true);
    expect(battle.result).toBe('victory');
  });

  it('lets a player clear the field and free the prisoner last', () => {
    const battle = open(5);
    for (const foe of [...battle.enemyUnits]) fell(battle, foe);
    expect(battle._checkBattleEnd()).toBe(false);
    talk(battle);
    expect(battle.result).toBe('victory');
  });

  it('waits for nobody once the recruit is gone from the field', () => {
    const config = { rescue: true, objectives: generate(3).objectives };
    const npc = { name: 'Nyx', faction: 'npc', prisoner: true, currentHP: 20 };
    const captor = { authoredId: 'captain_guards', faction: 'enemy', currentHP: 20 };
    expect(objectivesWon(config, { enemyUnits: [captor], npcUnits: [npc] })).toBe(false);
    expect(objectivesWon(config, { enemyUnits: [], npcUnits: [npc] })).toBe(false);
    expect(objectivesWon(config, { enemyUnits: [], npcUnits: [] })).toBe(true);
    expect(recruitsOwed(config, {}, [npc])).toEqual(['Nyx']);
    expect(heldPrisoner({ ...config, rescue: undefined }, [npc])).toBeNull();
  });
});

describe('the foes and their prisoner', () => {
  const prisoner = () => ({
    name: 'Nyx',
    faction: 'npc',
    prisoner: true,
    col: 5,
    row: 4,
    currentHP: 20,
    stats: { HP: 20 },
  });

  it('never pick them, whoever else stands there', () => {
    const soldier = { name: 'Edric', faction: 'player', col: 1, row: 1, currentHP: 20 };
    const merchant = { name: 'Caravan', faction: 'npc', isCaravan: true, currentHP: 20 };
    expect(enemyTargets([soldier], [prisoner(), merchant])).toEqual([soldier, merchant]);
    expect(deathburstVictims({ col: 5, row: 5 }, [prisoner()])).toEqual([]);
    const freed = { ...prisoner(), faction: 'player' };
    expect(isPrisoner(freed)).toBe(false);
    expect(deathburstVictims({ col: 5, row: 5 }, [freed])).toEqual([freed]);
  });

  it('a guard beside the prisoner and out of the army’s reach strikes nobody', () => {
    const grid = {
      cols: 12,
      rows: 8,
      mapLayout: Array.from({ length: 8 }, () => Array(12).fill(0)),
      getMovementRange: () => new Map(),
      findPath: () => null,
      getMoveCost: () => 1,
    };
    const guard = {
      name: 'Fighter',
      className: 'Fighter',
      faction: 'enemy',
      aiMode: 'guard',
      col: 5,
      row: 5,
      mov: 3,
      moveType: 'Infantry',
      currentHP: 20,
      stats: { HP: 20, STR: 5, SKL: 5, SPD: 5, DEF: 3, RES: 1, LCK: 1 },
      weapon: data.weapons.find((w) => w.name === 'Iron Axe'),
    };
    const far = { ...guard, name: 'Edric', faction: 'player', aiMode: undefined, col: 0, row: 0 };
    const decide = (npc) =>
      new AIController(grid, {}, { objective: 'rout' })._decideAction(guard, [guard], [far], [npc]);
    expect(decide(prisoner()).target).toBeNull();
    // The same guard does strike an ordinary recruit who stands there.
    expect(decide({ ...prisoner(), prisoner: undefined }).target?.name).toBe('Nyx');
  });

  it('a whole battle of waiting never costs them a hit point', async () => {
    const battle = open(6);
    const npc = battle.npcUnits[0];
    const hp = npc.currentHP;
    // The army is out of it: whatever the foes do, they do it with the prisoner in reach.
    for (const unit of battle.playerUnits) Object.assign(unit, { currentHP: 999 });
    for (const unit of battle.playerUnits) Object.assign(unit.stats, { HP: 999, DEF: 99, RES: 99 });
    for (let turn = 1; turn <= 7; turn++) {
      battle.turnManager.turnNumber = turn;
      battle.turnManager.currentPhase = 'enemy';
      for (const foe of battle.enemyUnits) foe.hasActed = false;
      await battle._processEnemyPhase();
    }
    expect(battle.npcUnits).toContain(npc);
    expect(npc.currentHP).toBe(hp);
  });

  it('see a soldier once they have joined', () => {
    const battle = open(7);
    const npc = battle.npcUnits[0];
    expect(isPrisoner(npc)).toBe(true);
    talk(battle);
    expect(npc.prisoner).toBeUndefined();
    expect(enemyTargets(battle.playerUnits, battle.npcUnits)).toContain(npc);
  });
});

describe('the map of a Rescue', () => {
  it('holds one captor, the prisoner beside them, and guards who wait', () => {
    const met = new Set();
    for (const act of ['act1', 'act2', 'act3', 'act4'])
      for (let seed = 1; seed <= 25; seed++) {
        const config = generate(seed * 17, { act });
        const where = `${act} seed ${seed} ${config.templateId}`;
        met.add(config.templateId);
        expect(RESCUE_MAPS, where).toContain(config.templateId);
        expect(config.rescue, where).toBe(true);
        const captor = config.enemySpawns.filter((s) => s.authoredId);
        expect(captor.map((s) => s.name), where).toEqual(['Captor']); // prettier-ignore
        expect(manhattan(captor[0], config.npcSpawn), where).toBeLessThanOrEqual(4);
        // The captor stands nearer the army than the prisoner, or as near.
        const fromArmy = (t) => Math.min(...config.playerSpawns.map((s) => manhattan(s, t)));
        expect(fromArmy(config.npcSpawn), where).toBeGreaterThan(3);
        const guards = config.enemySpawns.filter((s) => s.templateGroup === 'guards');
        // A healer among them mends as healers do; the rest hold.
        for (const s of guards) expect(['hold', 'heal'], where).toContain(s.aiMode);
        expect(captor[0].aiMode, where).toBe('hold');
        expect(config.enemySpawns.some((s) => s.templateGroup === 'squad'), where).toBe(true); // prettier-ignore
      }
    expect([...met].sort()).toEqual([...RESCUE_MAPS].sort());
  });

  it('seats the prisoner on the free tile nearest the captor, on the far side from the army', () => {
    const field = {
      captor: { col: 5, row: 2 },
      cols: 9,
      rows: 5,
      playerSpawns: [{ col: 0, row: 2 }],
      occupied: new Set(['5,2']),
      standable: () => true,
    };
    // Three tiles beside the captor are 6 from the army (4,2 is only 4): the first is taken.
    expect(pickPrisonerTile(field)).toEqual({ col: 5, row: 1 });
    field.occupied.add('5,1').add('5,3');
    expect(pickPrisonerTile(field)).toEqual({ col: 6, row: 2 });
    // With only the army's side free beside the captor, near the captor still comes first.
    field.occupied.add('6,2');
    expect(pickPrisonerTile(field)).toEqual({ col: 4, row: 2 });
    expect(pickPrisonerTile({ ...field, standable: () => false })).toBeNull();
  });

  it('is never drawn for another stop, and an ordinary recruit stop draws no captains map', () => {
    for (const act of ['act1', 'act2', 'act3'])
      for (let seed = 1; seed <= 60; seed++) {
        const battle = generate(seed, { act, rescue: undefined, isRecruitBattle: false });
        expect(RESCUE_MAPS).not.toContain(battle.templateId);
        const recruit = generate(seed, { act, rescue: undefined });
        expect(recruit.rescue).toBeUndefined();
        expect(objectivesOf(recruit), `${act} ${seed} ${recruit.templateId}`).toBeNull();
      }
  });

  it('is refused by the validator without exactly one captor, or outside the rout pool', () => {
    const errorsWith = (change, pool = 'rout') => {
      const templates = structuredClone(data.mapTemplates);
      const map = templates.rout.find((t) => t.id === 'rescue_camp');
      change(map);
      if (pool !== 'rout') {
        templates.rout = templates.rout.filter((t) => t !== map);
        templates[pool].push(map);
      }
      return validateMapTemplatesConfig(templates, data.terrain).errors.filter((e) =>
        e.includes('rescue'),
      );
    };
    expect(errorsWith(() => {})).toEqual([]);
    expect(errorsWith((t) => delete t.zones.find((z) => z.group?.captain).group.captain)).not.toEqual([]); // prettier-ignore
    expect(errorsWith((t) => (t.rescue = 'yes'))).not.toEqual([]);
    expect(errorsWith(() => {}, 'escape')).not.toEqual([]);
  });

  it('names every captor the same, so the route can say it before the map is drawn', () => {
    const names = data.mapTemplates.rout
      .filter((t) => t.rescue)
      .flatMap((t) => templateCaptainGroups(t).map((g) => g.captain.name));
    expect(new Set(names)).toEqual(new Set(['Captor']));
  });
});

describe('a Rescue in a run', () => {
  function runAtRescue(seed) {
    const run = new RunManager(data);
    run.startRun({ runSeed: seed, difficultyId: 'normal', applyBlessingsAtStart: false });
    const node = run.nodeMap.nodes.find((n) => n.battleParams?.rescue);
    return node ? { run, node } : null;
  }

  it('keeps its mark on the route and in a locked battle through a save', () => {
    let proved = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const at = runAtRescue(seed);
      if (!at) continue;
      const { run, node } = at;
      installSeed(seed);
      const config = generateBattle(structuredClone(run.getBattleParams(node)), data);
      restoreMathRandom();
      expect(config.rescue).toBe(true);
      // Who waits there is who the route showed.
      expect(config.npcSpawn.name).toBe(node.recruitPreview.name);
      run.lockBattleConfig(node.id, config);
      const saved = RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), data);
      expect(saved.nodeMap.nodes.find((n) => n.id === node.id).battleParams.rescue).toBe(true);
      const locked = saved.getLockedBattleConfig(node.id);
      expect(locked.rescue).toBe(true);
      expect(locked.npcSpawn).toMatchObject({ col: config.npcSpawn.col, row: config.npcSpawn.row });
      proved++;
    }
    expect(proved).toBeGreaterThan(3);
  });
});

describe('the words', () => {
  it('say both halves of the goal on the route, in the battle and on the beacon', () => {
    const route = previewObjectives(params(), data.setPieces, data.mapTemplates);
    expect(route.kind).toBe('defeat');
    expect(route.view.primary[0].text).toBe(
      'Defeat the Captor and free the prisoner (Talk with a lord). The rest need not fall.',
    );
    const battle = open(8);
    const npc = battle.npcUnits[0];
    const text = (prisoner) =>
      statusView(objectivesOf(battle.battleConfig), {
        enemyUnits: battle.enemyUnits,
        spawns: battle.battleConfig.enemySpawns,
        prisoner,
      }).primary[0].text;
    expect(text(npc)).toContain(`Defeat the Captor and free ${npc.name}`);
    expect(text(null)).toBe('Defeat the Captor. The rest need not fall.');
    // The captor down: what is left to do, and no finished goal on the strip.
    fell(battle, captorOf(battle));
    const left = statusView(objectivesOf(battle.battleConfig), {
      enemyUnits: battle.enemyUnits,
      spawns: battle.battleConfig.enemySpawns,
      prisoner: npc,
    }).primary[0];
    expect(left).toMatchObject({ compact: '', tone: 'open' });
    expect(left.text).toBe(`Free ${npc.name}: bring a lord beside them and Talk.`);
    expect(recruitObjectiveLine(npc)).toBe(`Prisoner: reach ${npc.name} with a lord · Talk`);
    expect(guidanceText('guide_recruit_on_map', { npc })).toContain('prisoner');
  });

  it('on the route card tell a Rescue from hunters closing in, before and after the name shows', () => {
    const node = (rescue) => ({
      id: 'r',
      type: 'recruit',
      battleParams: { objective: 'rout', isRecruitBattle: true, ...(rescue ? { rescue } : {}) },
    });
    const recruit = { name: 'Nyx', isLord: false };
    const card = (rescue, state) =>
      describeLoomNode(node(rescue), {
        state,
        recruit,
        recruitMods: { enemyCountBonus: 1, affixCount: 0 },
        dialogue,
        actId: 'act1',
      });
    expect(card(false, 'live').text).toContain('Hunters are closing');
    const live = card(true, 'live');
    expect(live.text).toBe(
      'Nyx is a prisoner here. Beat the Captor, reach them with a lord and Talk.',
    );
    expect(live.tags.map((t) => t.text)).toContain('Guards +1');
    expect(live.tags.map((t) => t.text)).not.toContain('Hunters +1');
    expect(dialogue.nodeFlavor.captive.act1).toContain(live.flavor);
    const far = card(true, 'ahead');
    expect(far.place).toBe('A prisoner');
    expect(far.text).toContain('Someone is held here');
  });
});
