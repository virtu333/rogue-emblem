import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
  },
}));

import { BattleScene } from '../src/scenes/BattleScene.js';
import { NodeMapScene } from '../src/scenes/NodeMapScene.js';
import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { PromotionChoicePanel } from '../src/ui/PromotionChoicePanel.js';
import { consumeEscEvent } from '../src/utils/escPriority.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { installMenuDom, makeEmitter, press } from './helpers/menuDom.js';

function makeDisplayObject(extra = {}) {
  return {
    handlers: {},
    style: {},
    setDepth() {
      return this;
    },
    setInteractive() {
      this.input = this.input || {};
      this.input.enabled = true;
      return this;
    },
    setStrokeStyle() {
      return this;
    },
    setOrigin() {
      return this;
    },
    setColor(color) {
      this.style.color = color;
      return this;
    },
    setAlpha() {
      return this;
    },
    on(event, handler) {
      this.handlers[event] = handler;
      return this;
    },
    once(event, handler) {
      this.handlers[event] = handler;
      return this;
    },
    destroy: vi.fn(),
    ...extra,
  };
}

function makeOverlayScene() {
  return {
    cameras: { main: { centerX: 320, centerY: 240, width: 640, height: 480 } },
    add: {
      rectangle: (_x, _y, _w, _h, _color, _alpha) => makeDisplayObject(),
      text: (_x, _y, text, style = {}) => makeDisplayObject({ text, style: { ...style } }),
      graphics: () => ({
        ...makeDisplayObject(),
        lineStyle() {
          return this;
        },
        beginPath() {
          return this;
        },
        moveTo() {
          return this;
        },
        lineTo() {
          return this;
        },
        strokePath() {
          return this;
        },
      }),
      circle: () => makeDisplayObject(),
    },
    input: {
      keyboard: {
        addKey: () => ({ on: vi.fn(), off: vi.fn() }),
        on: vi.fn(),
        off: vi.fn(),
      },
      on: vi.fn(),
      off: vi.fn(),
    },
    game: {
      events: {
        emit: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
      },
    },
    tweens: { add: vi.fn() },
  };
}

function makeEscEvent() {
  return {
    key: 'Escape',
    repeat: false,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  };
}

function createNodeMapEscScene(keyboardOverride = null) {
  const overlay = makeOverlayScene();
  const scene = {
    ...overlay,
    input: keyboardOverride ? { ...overlay.input, keyboard: keyboardOverride } : overlay.input,
    _storyDialogueActive: false,
    dialogueOverlay: { visible: false },
    isDevToolsEnabled: () => false,
    debugOverlay: null,
    forgePicker: null,
    unitPicker: null,
    unitPickerState: null,
    settingsOverlay: null,
    rosterOverlay: null,
    pauseOverlay: null,
    shopOverlay: null,
    churchOverlay: null,
    _shopViewingMap: false,
    _churchViewingMap: false,
    showPauseMenu: vi.fn(),
    leaveShopNode: vi.fn(),
    leaveChurchNode: vi.fn(),
    onPointerDown: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
    onWheel: vi.fn(),
    _unbindInputHandlers: NodeMapScene.prototype._unbindInputHandlers,
    canRequestCancel(opts) {
      return NodeMapScene.prototype.canRequestCancel.call(this, opts);
    },
  };

  scene.requestCancel = vi.fn((opts) => NodeMapScene.prototype.requestCancel.call(scene, opts));
  NodeMapScene.prototype._bindInputHandlers.call(scene);
  return scene;
}

function createEmitter() {
  const listeners = new Map();
  return {
    on(eventName, handler) {
      if (!listeners.has(eventName)) listeners.set(eventName, new Set());
      listeners.get(eventName).add(handler);
      return this;
    },
    off(eventName, handler) {
      const handlers = listeners.get(eventName);
      if (!handlers) return this;
      if (handler) handlers.delete(handler);
      else handlers.clear();
      if (handlers.size === 0) listeners.delete(eventName);
      return this;
    },
    emit(eventName, ...args) {
      for (const handler of Array.from(listeners.get(eventName) || [])) {
        handler(...args);
      }
    },
  };
}

function createBattleKeyboardEmitter() {
  const keyboard = createEmitter();
  const keys = new Map();
  keyboard.addKey = vi.fn((keyCode) => {
    if (!keys.has(keyCode)) keys.set(keyCode, createEmitter());
    return keys.get(keyCode);
  });
  return keyboard;
}

function setupBattleShortcutContext(scene, keyboard) {
  scene.registry = { get: vi.fn(() => null) };
  scene.input = { keyboard };
  scene.isStoryInputLocked = () => false;
  scene.inspectionPanel = { visible: false, _unit: null };
  scene.unitDetailOverlay = { visible: false };
  scene.requestCancel = vi.fn(() => true);
  scene.requestVisionRewind = vi.fn();
  scene._onRosterClick = vi.fn();
  scene._onDangerClick = vi.fn();
  scene.forceEndTurn = vi.fn();
  scene.refreshEndTurnControl = vi.fn();
  scene.hideLootRoster = vi.fn();
  scene.showLootRoster = vi.fn();
  scene._hideLootTooltip = vi.fn();
  scene._cycleForecastWeapon = vi.fn();
  scene.grid = { clearHighlights: vi.fn() };
  scene.turnManager = { unitActed: vi.fn() };
  scene.dimUnit = vi.fn();
  scene.selectedUnit = null;
  scene.lootGroup = null;
  scene.runManager = {};
  scene.battleState = 'PLAYER_IDLE';
}

describe('Escape over the pause menu: one press, one layer', () => {
  const MAP = { nodeMap: { nodes: [] }, currentNodeId: null, actId: 'act1', activeNodeId: null };
  let dom;
  beforeEach(() => {
    _resetInputFocus();
    dom = installMenuDom(vi);
  });
  afterEach(() => {
    _resetInputFocus();
    vi.unstubAllGlobals();
  });

  /** The pause menu over a scene whose own Escape handler hears what no menu stopped. */
  function paused(scene, onSceneEsc, extra = {}) {
    scene.events = makeEmitter();
    dom.doc.body.addEventListener('keydown', onSceneEsc);
    const onResume = vi.fn(() => {
      scene.pauseOverlay = null;
    });
    const pause = new PauseOverlay(scene, { onResume, ...extra });
    pause.show();
    scene.pauseOverlay = pause;
    return { pause, onResume, tap: (name) => press(dom.host.querySelector('.mp-backdrop'), name) };
  }

  function pausedNodeMap(extra) {
    const scene = createNodeMapEscScene();
    return { scene, ...paused(scene, (event) => scene._onEsc(event), extra) };
  }

  function pausedBattle() {
    const keyboard = createBattleKeyboardEmitter();
    const scene = new BattleScene();
    scene.init({ gameData: { skills: [] }, battleParams: { act: 'act1' } });
    setupBattleShortcutContext(scene, keyboard);
    scene.game = makeOverlayScene().game;
    scene.isDevToolsEnabled = () => false;
    scene._isPrologueGateActive = () => false;
    scene.requestCancel = vi.fn((opts) => BattleScene.prototype.requestCancel.call(scene, opts));
    scene._bindGameplayKeyboardHandlers();
    return { scene, ...paused(scene, (event) => keyboard.emit('keydown-ESC', event)) };
  }

  it.each([
    ['NodeMap: Help', () => pausedNodeMap(), 'More Info', 'helpOverlay'],
    [
      'NodeMap: Campaign Map',
      () => pausedNodeMap({ campaignMapData: MAP }),
      'View Campaign Map',
      'campaignMapOverlay',
    ],
    ['Battle: Help', () => pausedBattle(), 'More Info', 'helpOverlay'],
  ])('%s closes first, the pause menu on the next press', (_name, open, tile, child) => {
    const { scene, pause, onResume, tap } = open();
    tap(tile);
    expect(pause[child]?.visible).toBe(true);

    dom.key('Escape');
    expect(pause[child]).toBeNull();
    expect(scene.pauseOverlay?.visible).toBe(true);
    expect(onResume).not.toHaveBeenCalled();

    dom.key('Escape');
    expect(scene.pauseOverlay).toBeNull();
    expect(onResume).toHaveBeenCalledTimes(1);
    // The menus took both presses: the scene under them acted on neither.
    expect(scene.requestCancel).not.toHaveBeenCalled();
  });

  it('closing the campaign map with its button leaves the next Escape to the pause menu', () => {
    const { scene, pause, onResume, tap } = pausedNodeMap({ campaignMapData: MAP });
    tap('View Campaign Map');
    press(pause.campaignMapOverlay.domMenu.surface.root, 'Close');
    expect(scene.pauseOverlay?.campaignMapOverlay).toBeNull();

    dom.key('Escape');
    expect(scene.pauseOverlay).toBeNull();
    expect(onResume).toHaveBeenCalledTimes(1);
  });
});

describe('ESC priority model', () => {
  it('Battle ESC handler ignores keydown already consumed by higher-priority overlay', async () => {
    const keyboard = createBattleKeyboardEmitter();
    const scene = new BattleScene();
    scene.init({ gameData: { skills: [] }, battleParams: { act: 'act1' } });
    setupBattleShortcutContext(scene, keyboard);
    scene._bindGameplayKeyboardHandlers();

    const consumedEsc = makeEscEvent();
    consumeEscEvent(scene, consumedEsc);
    keyboard.emit('keydown-ESC', consumedEsc);
    expect(scene.requestCancel).toHaveBeenCalledTimes(0);

    await Promise.resolve();

    const normalEsc = makeEscEvent();
    keyboard.emit('keydown-ESC', normalEsc);
    expect(scene.requestCancel).toHaveBeenCalledTimes(1);
  });

  it('PromotionChoicePanel ESC respects consumed-event contract', async () => {
    const overlayScene = makeOverlayScene();
    const keyboard = createBattleKeyboardEmitter();
    const scene = {
      ...overlayScene,
      input: {
        ...overlayScene.input,
        keyboard,
      },
    };

    const unit = {
      name: 'Test Unit',
      className: 'Myrmidon',
      moveType: 'infantry',
      stats: { HP: 20, STR: 8, MAG: 0, SKL: 8, SPD: 10, LCK: 5, DEF: 6, RES: 3, MOV: 5 },
    };
    const targets = [
      {
        name: 'Swordmaster',
        promotionBonuses: { STR: 1, SKL: 2, SPD: 2 },
        weaponProficiencies: 'Sword',
        moveType: 'infantry',
      },
      {
        name: 'Duelist',
        promotionBonuses: { STR: 2, SPD: 1, RES: 1 },
        weaponProficiencies: 'Sword,Lance',
        moveType: 'infantry',
      },
    ];
    const skills = [
      {
        id: 'crit_plus_15',
        name: 'Crit +15',
        description: 'Gain +15 crit.',
        classInnate: 'Swordmaster',
      },
      {
        id: 'duelist_stance',
        name: 'Duelist Stance',
        description: 'Defending grants avoid and defenses.',
        classInnate: 'Duelist',
      },
    ];

    const panel = new PromotionChoicePanel(scene, unit, targets, skills);
    const resultPromise = panel.show();

    const consumedEsc = makeEscEvent();
    consumeEscEvent(scene, consumedEsc);
    keyboard.emit('keydown-ESC', consumedEsc);
    expect(panel.objects.length).toBeGreaterThan(0);

    await Promise.resolve();

    const ownEsc = makeEscEvent();
    keyboard.emit('keydown-ESC', ownEsc);
    await expect(resultPromise).resolves.toBeNull();
    expect(ownEsc.preventDefault).toHaveBeenCalledTimes(1);
    expect(ownEsc.stopPropagation).toHaveBeenCalledTimes(1);
  });

  it('NodeMap ESC does not bubble cancel while PromotionChoicePanel is open', async () => {
    const keyboard = createBattleKeyboardEmitter();
    const scene = createNodeMapEscScene(keyboard);
    scene.churchOverlay = [makeDisplayObject()];
    scene.requestCancel = vi.fn(() => true);

    const unit = {
      name: 'Test Unit',
      className: 'Knight',
      moveType: 'infantry',
      stats: { HP: 24, STR: 9, MAG: 0, SKL: 6, SPD: 5, LCK: 4, DEF: 10, RES: 2, MOV: 4 },
    };
    const targets = [
      {
        name: 'General',
        promotionBonuses: { HP: 3, DEF: 2, STR: 1 },
        weaponProficiencies: 'Lance,Axe',
        moveType: 'infantry',
      },
      {
        name: 'Great Knight',
        promotionBonuses: { HP: 2, STR: 2, MOV: 1 },
        weaponProficiencies: 'Lance,Axe,Sword',
        moveType: 'cavalry',
      },
    ];
    const skills = [
      {
        id: 'pavise',
        name: 'Shieldwall',
        description: 'Halve physical damage sometimes.',
        classInnate: 'General',
      },
      {
        id: 'armored_blow',
        name: 'Iron Advance',
        description: 'Initiating grants +4 DEF.',
        classInnate: 'Great Knight',
      },
    ];

    const panel = new PromotionChoicePanel(scene, unit, targets, skills);
    const resultPromise = panel.show();

    const esc = makeEscEvent();
    keyboard.emit('keydown-ESC', esc);

    await expect(resultPromise).resolves.toBeNull();
    expect(scene.requestCancel).toHaveBeenCalledTimes(0);
    expect(esc.preventDefault).toHaveBeenCalledTimes(1);
    expect(esc.stopPropagation).toHaveBeenCalledTimes(1);
    expect(scene._promotionChoicePanelOpen).toBe(0);
  });

  it('NodeMap requestCancel is a no-op while PromotionChoicePanel is open', () => {
    const scene = createNodeMapEscScene();
    scene.churchOverlay = [makeDisplayObject()];
    scene._promotionChoicePanelOpen = 1;
    scene.sound = { stopByKey: vi.fn() };
    scene.registry = { get: () => null };
    scene.runManager = { currentAct: 'act1' };
    scene.closeChurchOverlay = vi.fn();
    scene.drawMap = vi.fn();

    const handledWhileOpen = NodeMapScene.prototype.requestCancel.call(scene, {
      allowPause: false,
    });
    expect(handledWhileOpen).toBe(false);
    expect(scene.closeChurchOverlay).not.toHaveBeenCalled();

    scene._promotionChoicePanelOpen = 0;
    const handledAfterClose = NodeMapScene.prototype.requestCancel.call(scene, {
      allowPause: false,
    });
    expect(handledAfterClose).toBe(true);
    expect(scene.closeChurchOverlay).toHaveBeenCalledTimes(1);
    expect(scene.drawMap).toHaveBeenCalledTimes(1);
  });

  it('NodeMap shutdown clears PromotionChoicePanel open counter', () => {
    const scene = {
      _sceneShutdownCleanedUp: false,
      _sceneShuttingDown: false,
      _promotionChoicePanelOpen: 2,
      registry: { get: vi.fn(() => null) },
      sound: null,
      _sceneTimers: new Set(),
      _pendingNodeMapHints: { showIntro: true },
      _storyDialogueActive: true,
      _churchMessageTimer: null,
      _transientMessageTimer: null,
      pauseOverlay: null,
      settingsOverlay: null,
      rosterOverlay: null,
      debugOverlay: null,
      shopOverlay: null,
      churchOverlay: null,
      transientMessage: null,
      churchMessage: null,
      nodeTooltip: null,
      dialogueOverlay: null,
      _pendingNodeSelection: null,
      _unbindInputHandlers: vi.fn(),
      isMobileInput: false,
    };

    NodeMapScene.prototype._onSceneShutdown.call(scene);
    expect(scene._promotionChoicePanelOpen).toBe(0);
  });
});
