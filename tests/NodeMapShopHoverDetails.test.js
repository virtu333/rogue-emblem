import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Math: { Clamp: (value, min, max) => Math.min(max, Math.max(min, value)) },
    BlendModes: { ADD: 1 },
  },
}));

import { NodeMapScene } from '../src/scenes/NodeMapScene.js';

describe('Shop item detail formatting', () => {
  it('formats detail text for accessory and weapon shop entries', () => {
    const accessoryText = NodeMapScene.prototype._getShopItemDetailText.call(
      {},
      {
        type: 'accessory',
        item: { name: 'Power Ring', type: 'Accessory', effects: { STR: 2 } },
      },
    );
    expect(accessoryText).toContain('+2 STR');

    const conditionalAccessoryText = NodeMapScene.prototype._getShopItemDetailText.call(
      {},
      {
        type: 'accessory',
        item: {
          name: 'Vanguard Crest',
          type: 'Accessory',
          combatEffects: { atkBonus: 4, condition: 'no_ally_within_2' },
        },
      },
    );
    expect(conditionalAccessoryText).toBe('+4 Atk when no ally is within 2 tiles');

    const weaponText = NodeMapScene.prototype._getShopItemDetailText.call(
      {},
      {
        type: 'weapon',
        item: {
          name: 'Adder Blade',
          might: 8,
          hit: 90,
          crit: 0,
          weight: 3,
          range: '1',
          special: 'Poison',
        },
      },
    );
    expect(weaponText).toContain('Mt: 8');
    expect(weaponText).toContain('Wt: 3');
    expect(weaponText).toContain('Special: Poison');
  });
  it('includes weapon art lines in weapon detail text', () => {
    const text = NodeMapScene.prototype._getShopItemDetailText.call(
      {
        gameData: {
          weaponArts: {
            arts: [
              {
                id: 'bow_curved_shot',
                name: 'Arcing Shot',
                combatMods: { rangeBonus: 1, hitBonus: 15 },
              },
            ],
          },
        },
      },
      {
        type: 'weapon',
        item: {
          name: 'Iron Bow',
          type: 'Bow',
          might: 6,
          hit: 85,
          crit: 0,
          weight: 5,
          range: '2',
          weaponArtId: 'bow_curved_shot',
        },
      },
    );
    expect(text).toContain('Art: Arcing Shot - Hit +15, Range +1');
  });
  it('formats detail text for scroll entries with skill descriptions', () => {
    const skills = [
      {
        id: 'adept',
        name: 'Flurry',
        description: 'SPD% chance for an extra follow-up strike at full damage',
      },
    ];
    const text = NodeMapScene.prototype._getShopItemDetailText.call(
      { gameData: { skills } },
      {
        type: 'scroll',
        item: {
          name: 'Flurry Scroll',
          type: 'Scroll',
          skillId: 'adept',
          special: 'Teaches Flurry',
        },
      },
    );
    expect(text.split('\n')).toEqual([
      'Skill scroll: teaches Flurry to one unit.',
      'Use: Roster → Skills → Teach. Kept until taught.',
      '',
      skills[0].description,
    ]);
  });
  it('formats detail text for cure consumable (Herb)', () => {
    const text = NodeMapScene.prototype._getShopItemDetailText.call(
      {},
      {
        type: 'consumable',
        item: { name: 'Herb', type: 'Consumable', effect: 'cure', uses: 2 },
      },
    );
    expect(text).toBe('Cure all status conditions (2 uses)');
  });
  it('formats detail text for cureHeal consumable (Remedy)', () => {
    const text = NodeMapScene.prototype._getShopItemDetailText.call(
      {},
      {
        type: 'consumable',
        item: { name: 'Remedy', type: 'Consumable', effect: 'cureHeal', value: 15, uses: 1 },
      },
    );
    expect(text).toBe('Cure conditions & restore 15 HP (1 use)');
  });
  it('includes weapon type in detail text', () => {
    const text = NodeMapScene.prototype._getShopItemDetailText.call(
      {},
      {
        type: 'weapon',
        item: {
          name: 'Iron Sword',
          type: 'Sword',
          might: 5,
          hit: 90,
          crit: 0,
          weight: 5,
          range: '1',
        },
      },
    );
    const lines = text.split('\n');
    expect(lines[0]).toBe('Sword');
    expect(lines[1]).toContain('Mt: 5');
  });
});

describe('onPointerUp drag-disarm', () => {
  it('a touch drag past the threshold is not a tap: it cancels nothing', () => {
    const scene = {
      _storyDialogueActive: false,
      dialogueOverlay: null,
      _touchTapDown: { x: 100, y: 100 },
      _tapMoveThreshold: 12,
      _churchMapViewSuppressCancel: false,
      _isPointerOverInteractive: vi.fn(() => false),
      requestCancel: vi.fn(),
    };

    // Pointer moved 20px — exceeds threshold
    const pointer = { wasTouch: true, button: 0, x: 100, y: 120 };
    NodeMapScene.prototype.onPointerUp.call(scene, pointer);

    expect(scene._touchTapDown).toBeNull();
    // Should have returned early — requestCancel not called
    expect(scene.requestCancel).not.toHaveBeenCalled();
  });
});

describe('pointerupoutside lifecycle', () => {
  it('resets touch state without calling requestCancel', () => {
    const scene = {
      _touchTapDown: { x: 50, y: 50 },
      _churchMapViewSuppressCancel: true,
      requestCancel: vi.fn(),
    };

    NodeMapScene.prototype.onPointerUpOutside.call(scene, { button: 0, x: -10, y: -10 });

    expect(scene._touchTapDown).toBeNull();
    expect(scene._churchMapViewSuppressCancel).toBe(false);
    expect(scene.requestCancel).not.toHaveBeenCalled();
  });

  it('a tap on the blank map calls requestCancel, without opening Pause', () => {
    const scene = {
      _storyDialogueActive: false,
      dialogueOverlay: null,
      _touchTapDown: null,
      _tapMoveThreshold: 12,
      _churchMapViewSuppressCancel: false,
      _isPointerOverInteractive: vi.fn(() => false),
      requestCancel: vi.fn(),
    };

    NodeMapScene.prototype.onPointerUp.call(scene, { button: 0, x: 200, y: 200 });

    expect(scene.requestCancel).toHaveBeenCalledWith({ allowPause: false });
  });

  it('a tap while a story dialogue is up cancels nothing', () => {
    const scene = {
      _storyDialogueActive: true,
      dialogueOverlay: null,
      requestCancel: vi.fn(),
    };

    NodeMapScene.prototype.onPointerUp.call(scene, { button: 0, x: 100, y: 100 });

    expect(scene.requestCancel).not.toHaveBeenCalled();
  });
});

describe('node gesture ownership', () => {
  const touch = () => ({ wasTouch: true, button: 0, x: 100, y: 100 });
  function boundScene() {
    const scene = Object.create(NodeMapScene.prototype);
    scene.input = { on: vi.fn(), off: vi.fn(), hitTestPointer: () => [] };
    scene._tapMoveThreshold = 12;
    scene.requestCancel = vi.fn();
    scene._bindInputHandlers();
    return scene;
  }

  it('consumes release owned by a control that destroyed itself on press', () => {
    const scene = boundScene();
    const pointer = touch();
    // Phaser preserves the original hit list even after the object callback destroys it.
    scene._onPointerDown(pointer, [{ active: false, visible: false }]);
    scene._onPointerUp(pointer);
    expect(scene.requestCancel).not.toHaveBeenCalled();
    expect(scene._pointerGesture).toBeNull();
    const outside = touch();
    scene._onPointerDown(outside, []);
    scene._onPointerUp(outside);
    expect(scene.requestCancel).toHaveBeenCalledWith({ allowPause: false });
  });
});
