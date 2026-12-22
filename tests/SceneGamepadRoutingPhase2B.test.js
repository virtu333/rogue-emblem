import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

// Scenes import Phaser at module load; a bare base class is enough.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { TitleScene } from '../src/scenes/TitleScene.js';
import { SlotPickerScene } from '../src/scenes/SlotPickerScene.js';
import { RunManager } from '../src/engine/RunManager.js';
import { runResultMenu } from '../src/ui/RunFlowMenus.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { installMenuDom, menuScene, nameOf } from './helpers/menuDom.js';

function menuFocusMock() {
  return { move: vi.fn(), activate: vi.fn(), isActive: true, items: [], index: 0 };
}

describe('TitleScene gamepad routing', () => {
  it('routes NAVIGATE.dy / CONFIRM to the menu focus when no overlay is open', () => {
    const s = {
      isTransitioning: false,
      _menuFocus: menuFocusMock(),
      _titleOverlayOpen: TitleScene.prototype._titleOverlayOpen,
    };
    TitleScene.prototype._onInputAction.call(s, InputAction.NAVIGATE, { dy: 1 });
    expect(s._menuFocus.move).toHaveBeenCalledWith(1);
    TitleScene.prototype._onInputAction.call(s, InputAction.CONFIRM);
    expect(s._menuFocus.activate).toHaveBeenCalledTimes(1);
  });

  it('ignores input while a title overlay is open (not yet gamepad-wired)', () => {
    const s = {
      isTransitioning: false,
      settingsOverlay: { visible: true },
      _menuFocus: menuFocusMock(),
      _titleOverlayOpen: TitleScene.prototype._titleOverlayOpen,
    };
    TitleScene.prototype._onInputAction.call(s, InputAction.NAVIGATE, { dy: 1 });
    TitleScene.prototype._onInputAction.call(s, InputAction.CONFIRM);
    expect(s._menuFocus.move).not.toHaveBeenCalled();
    expect(s._menuFocus.activate).not.toHaveBeenCalled();
  });

  it('ignores input while transitioning', () => {
    const s = {
      isTransitioning: true,
      _menuFocus: menuFocusMock(),
      _titleOverlayOpen: TitleScene.prototype._titleOverlayOpen,
    };
    TitleScene.prototype._onInputAction.call(s, InputAction.CONFIRM);
    expect(s._menuFocus.activate).not.toHaveBeenCalled();
  });
});

describe('Run end gamepad routing', () => {
  let dom, scene;
  beforeEach(() => {
    _resetInputFocus();
    dom = installMenuDom(vi);
    const gameData = loadGameData();
    const runManager = new RunManager(gameData);
    runManager.startRun({ runSeed: 7, difficultyId: 'normal' });
    scene = Object.assign(menuScene(), {
      gameData,
      runManager,
      result: 'defeat',
      _attemptSceneTransition: vi.fn(),
    });
    runResultMenu(scene, { valor: 10, supply: 5 }, null);
  });
  afterEach(() => {
    scene.events.emit('shutdown');
    _resetInputFocus();
    vi.unstubAllGlobals();
  });
  const wentTo = () => scene._attemptSceneTransition.mock.calls.map(([key]) => key);

  it('A goes to Home Base, the choice the summary opens on; so does B', () => {
    expect(nameOf(dom.doc.activeElement)).toBe('Home Base');
    dispatchInputAction(InputAction.CONFIRM);
    dispatchInputAction(InputAction.CANCEL);
    expect(wentTo()).toEqual(['HomeBase', 'HomeBase']);
  });

  it('the d-pad reaches Title and A goes there', () => {
    for (let i = 0; i < 20 && nameOf(dom.doc.activeElement) !== 'Title'; i++)
      dispatchInputAction(InputAction.NAVIGATE, { dx: 1 });
    dispatchInputAction(InputAction.CONFIRM);
    expect(wentTo()).toEqual(['Title']);
  });
});

describe('SlotPickerScene gamepad routing', () => {
  let dom, scene;
  const step = (name) => {
    for (let i = 0; i < 20; i++) {
      if (nameOf(dom.doc.activeElement) === name) return;
      dispatchInputAction(InputAction.NAVIGATE, { dx: 1 });
    }
    throw new Error(`The d-pad never reached ${name}`);
  };
  const dialog = () => scene.nativeDialog?.root ?? null;

  beforeEach(() => {
    _resetInputFocus();
    dom = installMenuDom(vi);
    const store = { emblem_rogue_slot_2_meta: JSON.stringify({ runsStarted: 3 }) };
    vi.stubGlobal('localStorage', {
      getItem: (key) => store[key] ?? null,
      setItem: (key, value) => (store[key] = String(value)),
      removeItem: (key) => delete store[key],
      store,
    });
    scene = Object.assign(new SlotPickerScene(), menuScene(), { gameData: {} });
    scene.create();
  });
  afterEach(() => {
    scene.events.emit('shutdown');
    _resetInputFocus();
    vi.unstubAllGlobals();
  });

  it('the d-pad reaches a slot and A opens it', () => {
    scene.selectSlot = vi.fn(async () => {});
    const primary = scene.slotMenu.root
      .querySelectorAll('.sp-cards')[0]
      .querySelectorAll('button')
      .find((b) => b.closest('.sp-card')?.dataset.slot === '2');
    step(nameOf(primary));
    dispatchInputAction(InputAction.CONFIRM);
    expect(scene.selectSlot).toHaveBeenCalledTimes(1);
  });

  it('a dialog owns the pad while it is open: Delete asks, B closes only the question', () => {
    scene.requestCancel = vi.fn(scene.requestCancel);
    scene.confirmDelete(2);
    expect(activeInputOwner()).toBe(scene.nativeDialog);
    expect(nameOf(dom.doc.activeElement)).toBe('Cancel'); // the safe choice first
    dispatchInputAction(InputAction.CANCEL);
    expect(dialog()).toBeNull();
    expect(scene.requestCancel).toHaveBeenLastCalledWith({ allowExit: false });
    expect(localStorage.store.emblem_rogue_slot_2_meta).toBeTruthy();
    expect(activeInputOwner()).toBe(scene.slotMenu);

    scene.confirmDelete(2);
    step('Delete save');
    dispatchInputAction(InputAction.CONFIRM);
    expect(dialog()).toBeNull();
    expect(localStorage.store.emblem_rogue_slot_2_meta).toBeUndefined();
  });

  it('B with no dialog goes back to the title', () => {
    scene.runTransition = vi.fn(async () => true);
    dispatchInputAction(InputAction.CANCEL);
    expect(scene.runTransition).toHaveBeenCalledTimes(1);
  });
});
