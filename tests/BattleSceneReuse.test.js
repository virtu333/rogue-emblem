// Phaser keeps one BattleScene object and calls init() again for each battle, so a field that a
// battle sets and init() does not reset is still there in the next one.
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { BattleScene } from '../src/scenes/BattleScene.js';
import { CaravanController } from '../src/ui/CaravanController.js';
import { VisionRewindController } from '../src/ui/VisionRewindController.js';

/** Put one caravan map on the scene, the merchant two tiles from the left edge. */
function startCaravanBattle(scene) {
  scene.init({});
  scene.battleConfig = { caravanSpawn: { col: 2, row: 1 } };
  scene.battleParams = { act: 'act2' };
  scene.playerUnits = [];
  scene.enemyUnits = [];
  scene.npcUnits = [];
  const plain = { name: 'Plain', moveCost: { Infantry: '1' } };
  scene.grid = {
    cols: 10,
    rows: 3,
    mapLayout: Array.from({ length: 3 }, () => Array(10).fill(0)),
    terrainData: [plain],
    gridToPixel: () => ({ x: 0, y: 0 }),
    getTerrainAt: () => plain,
    getMoveCost: () => 1,
  };
  scene.registry = { get: () => null };
  scene.addUnitGraphic = () => {};
  scene.removeUnitGraphic = () => {};
  scene.updateHPBar = () => {};
  scene.updateUnitPosition = () => {};
  scene.showBriefBanner = () => Promise.resolve();
  const caravan = new CaravanController(scene);
  caravan.spawnIfConfigured();
  return caravan;
}

describe('one BattleScene, battle after battle', () => {
  it('a merchant still walks and leaves after another left in the battle before', () => {
    const scene = new BattleScene();
    for (const battle of ['first', 'second', 'third']) {
      const caravan = startCaravanBattle(scene);
      const merchant = scene.npcUnits[0];
      expect(merchant.col, battle).toBe(2);
      caravan.stepTurn();
      expect(merchant.col, battle).toBe(1);
      caravan.stepTurn();
      expect(scene.npcUnits, battle).toEqual([]);
      expect(scene._caravanExited, battle).toBe(true);
    }
  });

  it('the rewind prompt names who fell in this battle, not in the chapter before it', () => {
    const scene = new BattleScene();
    scene.init({});
    const prompt = new VisionRewindController(scene, null);
    scene._prologueFallen = { name: 'Gaspar', className: 'Cavalier' };
    expect(prompt._fallenCommander().name).toBe('Gaspar');

    scene.init({}); // the chapter restarts, and this time Edric himself falls
    scene._fallenCommander = { name: 'Edric', className: 'Lord' };
    expect(prompt._fallenCommander().name).toBe('Edric');
  });
});
