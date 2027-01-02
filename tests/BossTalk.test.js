// Talking to a boss whose page is full (docs/specs/profiles.md; ui/BossTalkController.js and
// PostCombatController.recordBossFall).
//
// Ways this can fail: Talk is offered when it shouldn't be; it wins the battle but pays less
// than killing him, or twice; the page is called whole before the win is saved; leaving in the
// middle still takes him off the map; he speaks a defeat line after walking away; on the next
// run he is still the Iron Wall, or has no words of his own.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { bossTalkCommand, greetBoss } from '../src/ui/BossTalkController.js';
import { PostCombatController } from '../src/ui/PostCombatController.js';
import { BattleBeatsController } from '../src/ui/BattleBeatsController.js';
import { bossCardContent, victoryContent } from '../src/ui/ceremonyContent.js';
import { unitDisplayName } from '../src/engine/DeedTitles.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { RunManager } from '../src/engine/RunManager.js';
import { loadGameData } from './testData.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const store = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', { value: store, writable: true });
const data = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync('data/dialogue.json', 'utf8')),
};
const WALL = 'Iron Wall';

/** A save that knows everything about him but his name. */
function readySave() {
  const meta = new MetaProgressionManager(data.metaUpgrades, 'slot');
  meta.meetProfile(WALL);
  meta.recordBossSlain('Dark Rider');
  meta.placesWalked = { the_breach: [1, '', 0] };
  meta.answerProfile(WALL, 'stand', { skill: 'defiant' });
  return meta;
}

/** His battle, Edric one step from him, with what the scene does kept in `log`. */
function bossBattle(meta) {
  const run = new RunManager(data);
  run.startRun({ runSeed: 7, applyBlessingsAtStart: false });
  const edric = run.roster.find(({ name }) => name === 'Edric');
  Object.assign(edric, { col: 3, row: 3 });
  const wall = { name: WALL, isBoss: true, col: 4, row: 3, currentHP: 40, stats: { HP: 40 } };
  const log = [];
  const scene = {
    _battleSession: 1,
    isBoss: true,
    battleParams: { act: 'act3' },
    gameData: data,
    runManager: run,
    playerUnits: [edric],
    enemyUnits: [wall, { name: 'Fighter', col: 9, row: 9, currentHP: 20 }],
    registry: { get: (key) => (key === 'meta' ? meta : null) },
    _bossName: WALL,
    _resolveBossDialogueName: (name) => name,
    hideActionMenu: () => {},
    commitVisionSnapshotIfPending: () => {},
    _showStorySequence: async (lines) => void log.push(['said', lines.length]),
    awardXP: async (unit, foe, killed) => void log.push(['xp', unit.name, foe.name, killed]),
    _applyKillRewards: (foe, unit) => log.push(['gold', foe.name, unit.name]),
    removeUnitGraphic: (unit) => log.push(['gone', unit.name]),
    onVictory: () => log.push(['won']),
  };
  return { scene, edric, wall, log };
}
const trophies = ({ runManager }) =>
  runManager.convoy.weapons.filter(({ trophyOf }) => trophyOf === WALL);

beforeEach(() => store.clear());

describe('the Talk command', () => {
  it('is there only for a full page, and never in the prologue', () => {
    const { scene, edric } = bossBattle(readySave());
    expect(bossTalkCommand(scene, edric)[0]).toBe('Talk');
    expect(bossTalkCommand({ ...scene, isBoss: false }, edric)).toBeNull();
    scene.runManager.mode = 'prologue';
    expect(bossTalkCommand(scene, edric)).toBeNull();
    const fresh = new MetaProgressionManager(data.metaUpgrades, 'other');
    expect(bossTalkCommand(bossBattle(fresh).scene, edric)).toBeNull();
  });

  it('pays what killing him would, once, leaves his trophy, and wins', async () => {
    const meta = readySave();
    const { scene, edric, log } = bossBattle(meta);
    await bossTalkCommand(scene, edric)[1]();
    expect(log).toEqual([
      ['said', 7],
      ['xp', 'Edric', WALL, true],
      ['gold', WALL, 'Edric'],
      ['gone', WALL],
      ['won'],
    ]);
    expect(scene.enemyUnits.map(({ name }) => name)).toEqual(['Fighter']);
    expect(trophies(scene)).toHaveLength(1);
    // Nothing of it is on the save until the win is.
    expect(meta.profiles.iron_wall.named).toBe(false);
  });

  it('leaving during his words changes nothing', async () => {
    const { scene, edric, log } = bossBattle(readySave());
    scene._showStorySequence = async () => void (scene._battleSession = 2);
    await bossTalkCommand(scene, edric)[1]();
    expect(log).toEqual([]);
    expect(scene.enemyUnits).toHaveLength(2);
    expect(trophies(scene)).toHaveLength(0);
  });

  it('once the win is saved his page is whole, and he has no defeat line', async () => {
    const meta = readySave();
    const { scene, edric } = bossBattle(meta);
    await bossTalkCommand(scene, edric)[1]();
    const fall = new PostCombatController(scene).recordBossFall();
    expect(fall.entries).toEqual([]);
    expect(meta.profiles.iron_wall.named).toBe(true);
    expect(meta.getBossSlainCount(WALL)).toBe(1);
    expect(victoryContent({ objective: 'relieved' }).word).toBe('RELIEVED');
  });

  it('killing him instead leaves the page waiting', () => {
    const meta = readySave();
    const { scene } = bossBattle(meta);
    const fall = new PostCombatController(scene).recordBossFall();
    expect(fall.entries.length).toBeGreaterThan(0);
    expect(meta.profiles.iron_wall.named).toBe(false);
  });
});

describe('the runs after', () => {
  it('he is Bertil Stane wherever he is named, and his kills still count as the Iron Wall', () => {
    const meta = readySave();
    meta.nameProfile(WALL);
    const { scene, edric, wall } = bossBattle(meta);
    greetBoss(scene);
    expect(wall.name).toBe(WALL);
    expect(unitDisplayName(wall)).toBe('Bertil Stane');
    expect(bossTalkCommand(scene, edric)).toBeNull();
    const card = bossCardContent({ unit: wall, enemiesData: data.enemies, actId: 'act3' });
    expect(card).toMatchObject({ name: 'Bertil Stane', epithet: 'The Iron Wall' });
  });

  it('he says he was dreaming of it, under his own name', () => {
    const meta = readySave();
    const { scene } = bossBattle(meta);
    meta.recordBossSlain(WALL);
    const openings = () =>
      new Set(
        Array.from({ length: 40 }, (_, i) => {
          meta.getRunsStarted = () => i;
          const [first] = new BattleBeatsController(scene).getBossPreBattleEntries(WALL);
          meta.recordLinesPlayed([first.lineKey]); // as the scene does once it is shown
          return first;
        }).map(({ speaker, line }) => `${speaker}: ${line}`),
      );
    const before = [...openings()];
    meta.nameProfile(WALL);
    const after = [...openings()];
    expect(before.some((line) => /relieved me/.test(line))).toBe(false);
    expect(before.every((line) => line.startsWith('Iron Wall: '))).toBe(true);
    expect(after.some((line) => /relieved me/.test(line))).toBe(true);
    expect(after.every((line) => line.startsWith('Bertil Stane: '))).toBe(true);
    // He did get the order now.
    expect(after.some((line) => /No order to fall back/.test(line))).toBe(false);
  });
});

it('a first battle with him opens his page, and a battle with another boss opens none', () => {
  const meta = new MetaProgressionManager(data.metaUpgrades, 'slot');
  const { scene, wall } = bossBattle(meta);
  wall.name = 'Blade Lord';
  greetBoss(scene);
  expect(meta.profiles).toEqual({});
  wall.name = WALL;
  greetBoss(scene);
  expect(meta.profiles.iron_wall.met).toBe(true);
  expect(unitDisplayName(wall)).toBe(WALL);
});
