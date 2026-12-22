import { beforeAll, describe, expect, it, vi } from 'vitest';
import { RunManager } from '../src/engine/RunManager.js';
import { loadGameData } from './testData.js';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Math: { Clamp: (value, min, max) => Math.min(max, Math.max(min, value)) },
  },
}));

let NodeMapScene;
const gameData = loadGameData();

beforeAll(async () => {
  ({ NodeMapScene } = await import('../src/scenes/NodeMapScene.js'));
});

describe('act transition', () => {
  it('shows weapon-art unlock banner after act transition', () => {
    const ctx = {
      runManager: {
        isActComplete: () => true,
        isRunComplete: () => false,
        advanceAct: () => ({ unlockedArtIds: ['sword_precise_cut'], displacedSkills: {} }),
      },
      gameData: {
        weaponArts: { arts: [{ id: 'sword_precise_cut', name: 'Precise Cut' }] },
      },
      drawMap: vi.fn(),
      persistRunSave: vi.fn(),
      showActCompleteBanner: (onComplete) => {
        if (onComplete) onComplete();
      },
      showShopBanner: vi.fn(),
      showWeaponArtsUnlockedBanner: NodeMapScene.prototype.showWeaponArtsUnlockedBanner,
      _showSkillDisplacementWarning: vi.fn(),
    };

    NodeMapScene.prototype.checkActComplete.call(ctx);

    expect(ctx.drawMap).toHaveBeenCalled();
    expect(ctx.showShopBanner).toHaveBeenCalledWith('Weapon Art unlocked: Precise Cut', '#8fb8d6');
  });
});

describe('removeFromConvoyByUid', () => {
  it('removes exactly the matching item from either bucket and returns it', () => {
    const rm = new RunManager(gameData);
    rm.startRun();
    const vuln = structuredClone(gameData.consumables.find((c) => c.name === 'Poultice'));
    vuln.uid = 'itm_test_consumable';
    const sword = structuredClone(gameData.weapons.find((w) => w.name === 'Iron Sword'));
    sword.uid = 'itm_test_weapon';
    expect(rm.addToConvoy(vuln)).toBe(true);
    expect(rm.addToConvoy(sword)).toBe(true);

    const removed = rm.removeFromConvoyByUid('itm_test_consumable');
    expect(removed?.name).toBe('Poultice');
    expect(rm.convoy.consumables.some((i) => i.uid === 'itm_test_consumable')).toBe(false);
    expect(rm.convoy.weapons.some((i) => i.uid === 'itm_test_weapon')).toBe(true);

    const removedWeapon = rm.removeFromConvoyByUid('itm_test_weapon');
    expect(removedWeapon?.name).toBe('Iron Sword');
  });

  it('returns null for an unknown or invalid uid', () => {
    const rm = new RunManager(gameData);
    rm.startRun();
    expect(rm.removeFromConvoyByUid('itm_missing')).toBeNull();
    expect(rm.removeFromConvoyByUid(null)).toBeNull();
    expect(rm.removeFromConvoyByUid('')).toBeNull();
  });
});
