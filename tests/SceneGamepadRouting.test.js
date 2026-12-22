import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';

// Scenes import Phaser at module load; we only need a base class to extend.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// BlessingSelectScene.create() builds a RunManager; stub it so create() is cheap.
vi.mock('../src/engine/RunManager.js', async () => {
  const actual = await vi.importActual('../src/engine/RunManager.js');
  return {
    ...actual,
    RunManager: class {
      startRun() {}
      getBlessingOptions() {
        return [
          { id: 'a', name: 'A', tier: 1, description: 'One.' },
          { id: 'b', name: 'B', tier: 1, description: 'Two.' },
        ];
      }
    },
  };
});

import { DifficultySelectScene } from '../src/scenes/DifficultySelectScene.js';
import { BlessingSelectScene } from '../src/scenes/BlessingSelectScene.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  dispatchInputAction,
  activeInputOwner,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { installMenuDom, menuScene } from './helpers/menuDom.js';

const keyboard = { on: vi.fn(), off: vi.fn() };
let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

/** Step the d-pad until the control with this focus key has the focus. */
function stepTo(key) {
  for (let i = 0; i < 40; i++) {
    if (dom.doc.activeElement.dataset.focus === key) return;
    dispatchInputAction(InputAction.NAVIGATE, { dx: 1 });
  }
  throw new Error(`The d-pad never reached ${key}`);
}

function open(Scene, extra) {
  const scene = Object.assign(new Scene(), menuScene(extra), { input: { keyboard } });
  scene.init({ gameData: loadGameData() });
  scene._back = vi.fn();
  scene.create();
  return scene;
}

describe('DifficultySelectScene gamepad routing', () => {
  const meta = { hasMilestone: () => true, getMilestones: () => [] };
  const enter = () => {
    const scene = open(DifficultySelectScene, { registry: { meta } });
    scene._confirm = vi.fn();
    return scene;
  };

  it('the d-pad and A choose a rung, A on Confirm begins, B goes back', () => {
    const scene = enter();
    expect(scene.selectedIndex).toBe(0);
    stepTo('choice-2');
    expect(scene.selectedIndex).toBe(0); // only a press chooses
    dispatchInputAction(InputAction.CONFIRM);
    expect(scene.selectedIndex).toBe(2);
    stepTo('confirm');
    dispatchInputAction(InputAction.CONFIRM);
    expect(scene._confirm).toHaveBeenCalledTimes(1);
    dispatchInputAction(InputAction.CANCEL);
    expect(scene._back).toHaveBeenCalledTimes(1);
  });

  it('X turns the army upgrades off and on', () => {
    const scene = enter();
    dispatchInputAction(InputAction.DANGER);
    expect(scene._noMetaUpgrades).toBe(true);
    dispatchInputAction(InputAction.DANGER);
    expect(scene._noMetaUpgrades).toBe(false);
  });

  it('holds the pad while it is open and lets go at shutdown', () => {
    const scene = enter();
    expect(activeInputOwner()).toBe(scene.domSetup.surface);
    scene.events.emit('shutdown');
    expect(activeInputOwner()).toBeNull();
    dispatchInputAction(InputAction.CONFIRM);
    expect(scene._confirm).not.toHaveBeenCalled(); // dead scene no longer routed
  });
});

describe('BlessingSelectScene gamepad routing', () => {
  it('the d-pad and A choose a card, A on Confirm takes it, B goes back', () => {
    const scene = open(BlessingSelectScene);
    scene._confirm = vi.fn();
    stepTo('choice-1');
    dispatchInputAction(InputAction.CONFIRM);
    expect(scene.selectedIndex).toBe(1);
    stepTo('confirm');
    dispatchInputAction(InputAction.CONFIRM);
    expect(scene._confirm).toHaveBeenCalledTimes(1);
    dispatchInputAction(InputAction.CANCEL);
    expect(scene._back).toHaveBeenCalledTimes(1);
    scene.events.emit('shutdown');
    expect(activeInputOwner()).toBeNull();
  });
});
