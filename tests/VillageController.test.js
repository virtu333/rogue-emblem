// VillageController: BattleScene-facing wiring for the village & bandit
// secondary objective. Pure roll/placement/state logic is covered by
// VillageSystem.test.js; this file covers the Phaser-facing glue (setup,
// resume skip, visit reward grant, raze banner, bandit sanitization).

import { describe, it, expect, vi } from 'vitest';
import { VillageController } from '../src/ui/VillageController.js';
import { TERRAIN, VILLAGE_GOLD_BY_ACT } from '../src/utils/constants.js';
import { loadGameData } from './testData.js';
import { HELP_TABS } from '../src/data/helpContent.js';

const gameData = loadGameData();

function makeText() {
  const obj = {
    setOrigin: () => obj,
    setDepth: () => obj,
    setAlpha: () => obj,
    destroy: vi.fn(),
  };
  return obj;
}

function makeRect() {
  const obj = { setDepth: () => obj, destroy: vi.fn() };
  return obj;
}

function makeScene(overrides = {}) {
  return {
    _battleSession: 1,
    battleConfig: {},
    battleParams: { act: 'act1' },
    gameData,
    playerUnits: [],
    enemyUnits: [],
    npcUnits: [],
    goldEarned: 0,
    runManager: { addToConvoy: vi.fn(() => true) },
    grid: {
      gridToPixel: (col, row) => ({ x: col * 32, y: row * 32 }),
      setTerrainAt: vi.fn(() => true),
    },
    registry: { get: vi.fn(() => null) },
    cameras: { main: { centerX: 320, height: 480 } },
    add: { text: () => makeText(), rectangle: () => makeRect() },
    tweens: { add: vi.fn(), killTweensOf: vi.fn() },
    time: { delayedCall: vi.fn() },
    showBriefBanner: vi.fn(() => Promise.resolve()),
    updateObjectiveText: vi.fn(),
    _reduceMotion: () => true,
    ...overrides,
  };
}

function makeUnit(overrides = {}) {
  return { faction: 'player', col: 4, row: 6, currentHP: 20, name: 'Edric', ...overrides };
}

const TILE = { col: 4, row: 6 };

describe('VillageController', () => {
  describe('create', () => {
    it('does nothing when battleConfig has no villageTile', () => {
      const scene = makeScene();
      const ctrl = new VillageController(scene);
      ctrl.create();
      expect(scene._villageState).toBeUndefined();
      expect(ctrl.markers).toHaveLength(0);
    });

    it('creates intact state and markers from battleConfig.villageTile', () => {
      const scene = makeScene({ battleConfig: { villageTile: { ...TILE } } });
      const ctrl = new VillageController(scene);
      ctrl.create();
      expect(scene._villageState).toEqual({ col: 4, row: 6, status: 'intact' });
      expect(ctrl.markers.length).toBeGreaterThan(0);
    });

    it('shows the first-encounter hint exactly once', () => {
      const shouldShow = vi.fn(() => true);
      const scene = makeScene({
        battleConfig: { villageTile: { ...TILE } },
        registry: { get: vi.fn(() => ({ shouldShow })) },
      });
      new VillageController(scene).create();
      expect(shouldShow).toHaveBeenCalledWith('battle_village');
    });

    it('on resume keeps the checkpoint-restored state instead of resetting it', () => {
      const scene = makeScene({
        battleConfig: { villageTile: { ...TILE } },
        _resumeCheckpoint: { some: 'checkpoint' },
        _villageState: { col: 4, row: 6, status: 'intact' },
      });
      const ctrl = new VillageController(scene);
      ctrl.create();
      expect(scene._villageState.status).toBe('intact');
      expect(ctrl.markers.length).toBeGreaterThan(0);
      expect(scene.grid.setTerrainAt).not.toHaveBeenCalled();
    });

    it('on resume re-applies Plain terrain (no marker) for a resolved village', () => {
      const scene = makeScene({
        battleConfig: { villageTile: { ...TILE } },
        _resumeCheckpoint: { some: 'checkpoint' },
        _villageState: { col: 4, row: 6, status: 'visited' },
      });
      const ctrl = new VillageController(scene);
      ctrl.create();
      expect(scene.grid.setTerrainAt).toHaveBeenCalledWith(4, 6, TERRAIN.Plain);
      expect(ctrl.markers).toHaveLength(0);
    });
  });

  describe('handleUnitActionEnd (visit)', () => {
    function setupIntact(sceneOverrides = {}) {
      const scene = makeScene({
        battleConfig: { villageTile: { ...TILE } },
        ...sceneOverrides,
      });
      const ctrl = new VillageController(scene);
      ctrl.create();
      return { scene, ctrl };
    }

    it('grants act-scaled gold into scene.goldEarned and an item to the convoy', () => {
      const { scene, ctrl } = setupIntact({ battleParams: { act: 'act2' } });
      const unit = makeUnit();
      expect(ctrl.handleUnitActionEnd(unit)).toBe(true);
      expect(scene.goldEarned).toBe(VILLAGE_GOLD_BY_ACT.act2);
      expect(scene.runManager.addToConvoy).toHaveBeenCalledTimes(1);
      const item = scene.runManager.addToConvoy.mock.calls[0][0];
      expect(typeof item.name).toBe('string');
      expect(scene._villageState.status).toBe('visited');
      expect(scene.grid.setTerrainAt).toHaveBeenCalledWith(4, 6, TERRAIN.Plain);
      expect(scene.showBriefBanner).toHaveBeenCalled();
      expect(scene.updateObjectiveText).toHaveBeenCalled();
    });

    it('reverts surviving seek_tile bandits to chase on visit', () => {
      const bandit = { aiMode: 'seek_tile', aiTargetTile: { ...TILE }, currentHP: 10 };
      const { ctrl } = setupIntact({ enemyUnits: [bandit] });
      ctrl.handleUnitActionEnd(makeUnit());
      expect(bandit.aiMode).toBe('chase');
      expect(bandit.aiTargetTile).toBeUndefined();
    });

    it('does not re-trigger on a second visit (tile resolved)', () => {
      const { scene, ctrl } = setupIntact();
      expect(ctrl.handleUnitActionEnd(makeUnit())).toBe(true);
      expect(ctrl.handleUnitActionEnd(makeUnit())).toBe(false);
      expect(scene.goldEarned).toBe(VILLAGE_GOLD_BY_ACT.act1);
    });

    it('ignores units not on the tile, non-player units, and downed units', () => {
      const { scene, ctrl } = setupIntact();
      expect(ctrl.handleUnitActionEnd(makeUnit({ col: 3 }))).toBe(false);
      expect(ctrl.handleUnitActionEnd(makeUnit({ faction: 'npc' }))).toBe(false);
      expect(ctrl.handleUnitActionEnd(makeUnit({ currentHP: 0 }))).toBe(false);
      expect(scene.goldEarned).toBe(0);
      expect(scene._villageState.status).toBe('intact');
    });

    it('still pays gold when the convoy is full, and says which item was lost', () => {
      const { scene, ctrl } = setupIntact({
        runManager: { addToConvoy: vi.fn(() => false) },
      });
      expect(ctrl.handleUnitActionEnd(makeUnit())).toBe(true);
      expect(scene.goldEarned).toBe(VILLAGE_GOLD_BY_ACT.act1);
      expect(scene.showBriefBanner).toHaveBeenCalledWith(
        expect.stringMatching(/^Village saved! \+\d+g\. \S.* lost: convoy full$/),
        expect.any(String),
      );
    });
  });

  // Playtest 2026-09-26: Edric stood on the village with Attack/Equip/Wait offered and no
  // Visit; only Waiting revealed the rule. The action menu's Wait now says it visits.
  describe('Wait note (how a visit happens)', () => {
    function setupIntact() {
      const scene = makeScene({ battleConfig: { villageTile: { ...TILE } } });
      const ctrl = new VillageController(scene);
      ctrl.create();
      return { scene, ctrl };
    }

    // [unit, visits when its action ends there] — the rule is written out here, not
    // read back from the controller.
    const cases = [
      ['a player unit on the tile', makeUnit(), true],
      ['a non-lord recruit on the tile', makeUnit({ name: 'Ottoline', isLord: false }), true],
      ['a player unit one tile away', makeUnit({ col: 3 }), false],
      ['a green NPC on the tile', makeUnit({ faction: 'npc' }), false],
      ['an enemy on the tile', makeUnit({ faction: 'enemy' }), false],
      ['a fallen unit on the tile', makeUnit({ currentHP: 0 }), false],
    ];
    for (const [who, unit, visits] of cases) {
      it(`${who}: note ${visits ? 'shown' : 'absent'}, and ending the action ${visits ? 'visits' : 'does not'}`, () => {
        const { scene, ctrl } = setupIntact();
        expect(ctrl.getWaitNote(unit)).toBe(visits ? 'Visits village' : null);
        // The note is a promise about the real hook: ending the action does exactly that.
        expect(ctrl.handleUnitActionEnd(unit)).toBe(visits);
        expect(scene._villageState.status).toBe(visits ? 'visited' : 'intact');
      });
    }

    it('no note once the village is visited or razed', () => {
      for (const status of ['visited', 'razed']) {
        const { scene, ctrl } = setupIntact();
        scene._villageState.status = status;
        expect(ctrl.getWaitNote(makeUnit())).toBeNull();
      }
    });

    it('no note on a map without a village', () => {
      const scene = makeScene();
      const ctrl = new VillageController(scene);
      ctrl.create();
      expect(ctrl.getWaitNote(makeUnit())).toBeNull();
    });
  });

  describe('village copy', () => {
    const village = gameData.terrain.find((t) => t.name === 'Village');

    it("the terrain details say a visit is ending a unit's action there", () => {
      // Shown by the rail's Terrain details and the desktop hover panel.
      expect(village.special).toBe("End a unit's action here to visit: gold and supplies.");
    });

    it('the Terrain help lists the village with its data numbers and the visit rule', () => {
      const page = HELP_TABS.find((t) => t.label === 'Terrain').pages[0];
      const texts = page.lines.map((l) => l.text);
      const row = texts.find((t) => t.startsWith('Village'));
      const [, avo, def] = row.match(/^Village\s+\+(\d+)\s+\+(\d+)/);
      expect(Number(avo)).toBe(Number(village.avoidBonus));
      expect(Number(def)).toBe(Number(village.defBonus));
      const note = texts.slice(texts.indexOf(row) + 1).join(' ');
      expect(note).toContain("end any unit's action on it");
      expect(note).toContain('Wait works');
      // The help overlay's page budget (see HelpContentInput.test.js).
      for (const text of texts) expect(text.length).toBeLessThanOrEqual(42);
    });
  });

  describe('handleEnemyUnitDone (raze)', () => {
    function setupIntact(sceneOverrides = {}) {
      const scene = makeScene({ battleConfig: { villageTile: { ...TILE } }, ...sceneOverrides });
      const ctrl = new VillageController(scene);
      ctrl.create();
      return { scene, ctrl };
    }

    it('a seek_tile bandit ending on the tile razes it', () => {
      const bandit = makeUnit({ faction: 'enemy', aiMode: 'seek_tile', aiTargetTile: { ...TILE } });
      const other = { aiMode: 'seek_tile', aiTargetTile: { ...TILE }, currentHP: 8 };
      const { scene, ctrl } = setupIntact({ enemyUnits: [bandit, other] });
      expect(ctrl.handleEnemyUnitDone(bandit)).toBe(true);
      expect(scene._villageState.status).toBe('razed');
      expect(scene.grid.setTerrainAt).toHaveBeenCalledWith(4, 6, TERRAIN.Plain);
      expect(scene.showBriefBanner).toHaveBeenCalledWith('Village razed!', expect.any(String));
      // Survivors join the battle.
      expect(bandit.aiMode).toBe('chase');
      expect(other.aiMode).toBe('chase');
    });

    it('a regular chase enemy parking on the tile does NOT raze it', () => {
      const chaser = makeUnit({ faction: 'enemy', aiMode: 'chase' });
      const { scene, ctrl } = setupIntact();
      expect(ctrl.handleEnemyUnitDone(chaser)).toBe(false);
      expect(scene._villageState.status).toBe('intact');
    });

    it('ignores bandits not on the tile and razes only once', () => {
      const bandit = makeUnit({ faction: 'enemy', aiMode: 'seek_tile', aiTargetTile: { ...TILE } });
      const { scene, ctrl } = setupIntact();
      expect(ctrl.handleEnemyUnitDone({ ...bandit, col: 0 })).toBe(false);
      expect(ctrl.handleEnemyUnitDone(bandit)).toBe(true);
      expect(ctrl.handleEnemyUnitDone({ ...bandit, aiMode: 'seek_tile' })).toBe(false);
      expect(scene._villageState.status).toBe('razed');
    });
  });

  describe('restoreFromVisionSnapshot (Vision rewind)', () => {
    function setupIntact(sceneOverrides = {}) {
      const scene = makeScene({
        battleConfig: { villageTile: { ...TILE } },
        runManager: { addToConvoy: vi.fn(() => true), removeFromConvoyByUid: vi.fn(() => ({})) },
        ...sceneOverrides,
      });
      const ctrl = new VillageController(scene);
      ctrl.create();
      return { scene, ctrl };
    }

    it('a visit records the granted item uid on the village state', () => {
      const { scene, ctrl } = setupIntact();
      expect(ctrl.handleUnitActionEnd(makeUnit())).toBe(true);
      const granted = scene.runManager.addToConvoy.mock.calls[0][0];
      expect(typeof granted.uid).toBe('string');
      expect(scene._villageState.rewardItemUid).toBe(granted.uid);
    });

    it('rewinding a visit reclaims the item, restores terrain + marker, and re-arms the tile', () => {
      const { scene, ctrl } = setupIntact();
      const intactSnapshot = { ...scene._villageState }; // captured at turn start
      ctrl.handleUnitActionEnd(makeUnit());
      const grantedUid = scene._villageState.rewardItemUid;
      expect(scene._villageState.status).toBe('visited');
      expect(ctrl.markers).toHaveLength(0);

      ctrl.restoreFromVisionSnapshot(intactSnapshot);

      expect(scene.runManager.removeFromConvoyByUid).toHaveBeenCalledWith(grantedUid);
      expect(scene.grid.setTerrainAt).toHaveBeenCalledWith(4, 6, TERRAIN.Village);
      expect(scene._villageState).toEqual({ col: 4, row: 6, status: 'intact' });
      expect(ctrl.markers.length).toBeGreaterThan(0);
      // The tile re-arms: a fresh visit works again.
      expect(ctrl.handleUnitActionEnd(makeUnit())).toBe(true);
    });

    it('rewinding a raze restores the village without touching the convoy', () => {
      const bandit = makeUnit({ faction: 'enemy', aiMode: 'seek_tile', aiTargetTile: { ...TILE } });
      const { scene, ctrl } = setupIntact({ enemyUnits: [bandit] });
      const intactSnapshot = { ...scene._villageState };
      expect(ctrl.handleEnemyUnitDone(bandit)).toBe(true);
      expect(scene._villageState.status).toBe('razed');

      ctrl.restoreFromVisionSnapshot(intactSnapshot);

      expect(scene.runManager.removeFromConvoyByUid).not.toHaveBeenCalled();
      expect(scene.grid.setTerrainAt).toHaveBeenCalledWith(4, 6, TERRAIN.Village);
      expect(scene._villageState.status).toBe('intact');
      expect(ctrl.markers.length).toBeGreaterThan(0);
    });

    it('a convoy-full visit (no recorded uid) rewinds without a removal attempt', () => {
      const { scene, ctrl } = setupIntact({
        runManager: { addToConvoy: vi.fn(() => false), removeFromConvoyByUid: vi.fn() },
      });
      const intactSnapshot = { ...scene._villageState };
      ctrl.handleUnitActionEnd(makeUnit());
      expect(scene._villageState.rewardItemUid).toBeUndefined();

      ctrl.restoreFromVisionSnapshot(intactSnapshot);
      expect(scene.runManager.removeFromConvoyByUid).not.toHaveBeenCalled();
      expect(scene._villageState.status).toBe('intact');
    });

    it('a rewind not spanning the visit leaves the resolved village resolved', () => {
      const { scene, ctrl } = setupIntact();
      ctrl.handleUnitActionEnd(makeUnit());
      const visitedSnapshot = { ...scene._villageState }; // snapshot taken after the visit
      scene.grid.setTerrainAt.mockClear();

      ctrl.restoreFromVisionSnapshot(visitedSnapshot);

      expect(scene.runManager.removeFromConvoyByUid).not.toHaveBeenCalled();
      expect(scene.grid.setTerrainAt).not.toHaveBeenCalled();
      expect(scene._villageState.status).toBe('visited');
      expect(ctrl.markers).toHaveLength(0);
    });

    it('no-ops without a village tile or without a snapshot state', () => {
      const bare = new VillageController(makeScene());
      expect(() => bare.restoreFromVisionSnapshot({ ...TILE, status: 'intact' })).not.toThrow();

      const { scene, ctrl } = setupIntact();
      ctrl.handleUnitActionEnd(makeUnit());
      ctrl.restoreFromVisionSnapshot(null);
      expect(scene._villageState.status).toBe('visited');
    });
  });

  describe('sanitizeSpawnedEnemy', () => {
    it('reverts a seek_tile spawn to chase when the village already resolved', () => {
      const scene = makeScene({
        battleConfig: { villageTile: { ...TILE } },
        _villageState: { ...TILE, status: 'visited' },
      });
      const ctrl = new VillageController(scene);
      const bandit = { aiMode: 'seek_tile', aiTargetTile: { ...TILE } };
      ctrl.sanitizeSpawnedEnemy(bandit);
      expect(bandit.aiMode).toBe('chase');
      expect(bandit.aiTargetTile).toBeUndefined();
    });

    it('leaves a seek_tile spawn alone while the village is intact', () => {
      const scene = makeScene({
        battleConfig: { villageTile: { ...TILE } },
        _villageState: { ...TILE, status: 'intact' },
      });
      const ctrl = new VillageController(scene);
      const bandit = { aiMode: 'seek_tile', aiTargetTile: { ...TILE } };
      ctrl.sanitizeSpawnedEnemy(bandit);
      expect(bandit.aiMode).toBe('seek_tile');
      expect(bandit.aiTargetTile).toEqual(TILE);
    });
  });

  describe('objective suffix and banners', () => {
    it('exposes the race subtext only while intact', () => {
      const scene = makeScene({ battleConfig: { villageTile: { ...TILE } } });
      const ctrl = new VillageController(scene);
      ctrl.create();
      // Playtest 2026-09-26: there is no Visit command, so the line says how to visit.
      expect(ctrl.getObjectiveSuffix()).toBe("Village: end a unit's action on it before bandits");
      scene._villageState.status = 'razed';
      expect(ctrl.getObjectiveSuffix()).toBeNull();
    });

    it('shows the bandit arrival banner only while intact', () => {
      const scene = makeScene({ battleConfig: { villageTile: { ...TILE } } });
      const ctrl = new VillageController(scene);
      ctrl.create();
      ctrl.showBanditArrivalBanner();
      expect(scene.showBriefBanner).toHaveBeenCalledTimes(1);
      scene._villageState.status = 'visited';
      ctrl.showBanditArrivalBanner();
      expect(scene.showBriefBanner).toHaveBeenCalledTimes(1);
    });
  });

  describe('destroy', () => {
    it('destroys markers and detaches the scene', () => {
      const scene = makeScene({ battleConfig: { villageTile: { ...TILE } } });
      const ctrl = new VillageController(scene);
      ctrl.create();
      const markers = [...ctrl.markers];
      expect(markers.length).toBeGreaterThan(0);
      ctrl.destroy();
      for (const m of markers) expect(m.destroy).toHaveBeenCalled();
      expect(ctrl.markers).toHaveLength(0);
      expect(ctrl.scene).toBeNull();
    });
  });
});
