import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
  },
}));

import { BattleScene } from '../src/scenes/BattleScene.js';

function makeDisplayObject(seed = {}) {
  return {
    ...seed,
    handlers: {},
    visible: true,
    input: null,
    setOrigin() {
      return this;
    },
    setDepth() {
      return this;
    },
    setInteractive() {
      if (!this.input) this.input = {};
      this.input.enabled = true;
      return this;
    },
    disableInteractive() {
      if (this.input) this.input.enabled = false;
      return this;
    },
    setStrokeStyle() {
      return this;
    },
    setColor() {
      return this;
    },
    setAlpha() {
      return this;
    },
    on(event, cb) {
      this.handlers[event] = cb;
      return this;
    },
    destroy() {
      this.destroyed = true;
    },
    setVisible(visible) {
      this.visible = visible;
      return this;
    },
  };
}

function makeScene() {
  const scene = new BattleScene();
  scene.isElite = false;
  scene.isBoss = false;
  scene.goldEarned = 0;
  scene.registry = {
    get: (key) => {
      if (key === 'audio') return null;
      if (key === 'hints') return { shouldShow: () => false };
      return null;
    },
  };
  scene.cameras = {
    main: { centerX: 320, centerY: 240, width: 640, height: 480 },
  };
  scene.add = {
    rectangle: () => makeDisplayObject(),
    text: () => makeDisplayObject(),
  };
  scene.input = {
    on: vi.fn(),
    off: vi.fn(),
    keyboard: {
      on: vi.fn(),
      off: vi.fn(),
    },
  };
  scene.time = {
    delayedCall: vi.fn(() => ({ remove: vi.fn() })),
  };
  scene.runManager = {
    currentAct: 'act1',
    roster: [],
    gold: 0,
    addGold: vi.fn(),
    getWeaponArtSpawnConfig: () => null,
    getConsumableCatalog: () => [],
  };
  scene.gameData = {
    lootTables: {},
    weapons: [],
    consumables: [],
    accessories: [],
    whetstones: [],
    classes: [],
  };
  return scene;
}

describe('BattleScene equip menu', () => {
  it('uses compact name-only labels with fixed row height', () => {
    const scene = makeScene();
    scene.grid = {
      cols: 10,
      gridToPixel: () => ({ x: 64, y: 64 }),
    };
    scene._showWeaponDetailTooltip = vi.fn();
    scene._hideWeaponDetailTooltip = vi.fn();
    scene.add.rectangle = (...args) => makeDisplayObject({ args });
    scene.add.text = (...args) => makeDisplayObject({ args });

    const rowCalls = [];
    scene._makeMenuTextButton = vi.fn(
      (x, y, label, _textStyle, _defaultColor, _onClick, options = {}) => {
        rowCalls.push({ x, y, label, options });
        return makeDisplayObject({ x, y, input: { enabled: true } });
      },
    );

    const unit = {
      col: 1,
      row: 1,
      proficiencies: [{ type: 'Sword', rank: 'Prof' }],
      inventory: [
        {
          name: 'Iron Sword',
          type: 'Sword',
          rankRequired: 'Prof',
          might: 5,
          hit: 95,
          crit: 0,
          weight: 3,
          range: '1',
        },
        {
          name: 'Steel Sword',
          type: 'Sword',
          rankRequired: 'Prof',
          might: 8,
          hit: 80,
          crit: 0,
          weight: 7,
          range: '1',
          special: 'Long special text',
        },
        {
          name: 'Slim Sword',
          type: 'Sword',
          rankRequired: 'Prof',
          might: 4,
          hit: 100,
          crit: 5,
          weight: 2,
          range: '1',
        },
        {
          name: 'Keen Sword',
          type: 'Sword',
          rankRequired: 'Prof',
          might: 9,
          hit: 75,
          crit: 30,
          weight: 9,
          range: '1',
        },
      ],
    };
    unit.weapon = unit.inventory[0];

    BattleScene.prototype.showEquipMenu.call(scene, unit);

    expect(rowCalls).toHaveLength(5);
    expect(rowCalls.at(-1).label).toBe('Back');
    // All rows use fixed height (20px) with pointerdown (clickOnPointerUp disabled)
    for (const row of rowCalls.filter((row) => row.label !== 'Back')) {
      expect(row.options.hitHeight).toBe(20);
      expect(row.options.clickOnPointerUp).toBeFalsy();
      // Labels are name-only (no stat lines)
      expect(row.label.split('\n')).toHaveLength(1);
    }
    // Equipped marker (E) present on first weapon
    expect(rowCalls[0].label.startsWith('E ')).toBe(true);
    expect(rowCalls[1].label).toContain('Steel Sword');
    // Auto-show tooltip fires
    expect(scene._showWeaponDetailTooltip).toHaveBeenCalled();
  });
});
