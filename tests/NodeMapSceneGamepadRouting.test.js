// The route map under a gamepad, on the real route menu: the pad walks its buttons, a node is
// only looked at until Travel commits it, and the scene's own scope answers while it is hidden.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Math: { Clamp: (v, min, max) => Math.min(max, Math.max(min, v)) },
  },
}));

import { NodeMapScene } from '../src/scenes/NodeMapScene.js';
import { InputAction } from '../src/utils/InputActions.js';
import { dispatchInputAction, pushInputScope, _resetInputFocus } from '../src/utils/inputFocus.js';
import { installMenuDom, menuScene, press } from './helpers/menuDom.js';
import { addUnit, newRun } from './eventKit.js';

let dom;
beforeEach(() => {
  vi.useFakeTimers();
  dom = installMenuDom(vi);
  _resetInputFocus();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  _resetInputFocus();
});

/** The route map as create() leaves it: the scene's scope, then the drawn menu's above it. */
function openMap(overrides = {}) {
  const run = newRun();
  const scene = Object.assign(new NodeMapScene(), menuScene(), {
    cameras: { main: {} },
    children: { removeAll: vi.fn() },
    runManager: run,
    gameData: run.gameData,
    isSceneReady: true,
    isTransitioning: false,
    battleLaunchInFlight: false,
    requestCancel: vi.fn(),
    _openRoster: vi.fn(),
    onNodeClick: vi.fn(),
    ...overrides,
  });
  pushInputScope(scene, (action) => scene._onInputAction(action));
  scene.drawMap();
  const root = dom.host.querySelector('.re-node-map');
  const nodeButton = (id) =>
    root.querySelectorAll('[data-node]').find((b) => b.dataset.node === id);
  const travel = root.querySelector('.re-loom-travel');
  return { run, scene, root, nodeButton, travel };
}

const pad = (action, payload) => dispatchInputAction(action, payload);

describe('NodeMapScene gamepad routing', () => {
  it('the pad walks the buttons, A picks a node, and only Travel goes there; Y opens the roster', () => {
    const { run, scene, root, nodeButton, travel } = openMap();
    const open = run.getAvailableNodes()[0];
    const buttons = root.querySelectorAll('button').filter((b) => !b.disabled);
    buttons[0].focus();
    pad(InputAction.NAVIGATE, { dx: 1, dy: 0 });
    expect(document.activeElement).toBe(buttons[1]);
    pad(InputAction.NAVIGATE, { dx: -1, dy: 0 });
    expect(document.activeElement).toBe(buttons[0]);

    nodeButton(open.id).focus();
    pad(InputAction.CONFIRM);
    expect(scene.nodeView.selected).toBe(open.id);
    expect(scene.onNodeClick).not.toHaveBeenCalled();
    travel.focus();
    pad(InputAction.CONFIRM);
    expect(scene.onNodeClick).toHaveBeenCalledTimes(1);
    expect(scene.onNodeClick.mock.calls[0][0]).toBe(open);

    pad(InputAction.ROSTER);
    expect(scene._openRoster).toHaveBeenCalledTimes(1);
  });

  it('a node the road does not reach yet can be read but not travelled to', () => {
    const { run, scene, nodeButton, travel } = openMap();
    const open = run.getAvailableNodes()[0];
    const locked = run.nodeMap.nodes.find((n) => n.row === 3);
    nodeButton(locked.id).click();
    expect(scene.nodeView.selected).toBe(locked.id);
    expect(travel.disabled).toBe(true);
    travel.click();
    expect(scene.onNodeClick).not.toHaveBeenCalled();
    // Looking elsewhere and back never travels by itself, however often it is tapped.
    nodeButton(open.id).click();
    nodeButton(open.id).click();
    expect(travel.disabled).toBe(false);
    expect(scene.onNodeClick).not.toHaveBeenCalled();
    travel.click();
    expect(scene.onNodeClick.mock.calls).toEqual([[open]]);
  });

  it('CANCEL and PAUSE both cascade through requestCancel, menu shown or hidden', () => {
    const { scene } = openMap();
    pad(InputAction.CANCEL);
    pad(InputAction.PAUSE);
    expect(scene.requestCancel).toHaveBeenCalledTimes(2);
    scene.isSceneReady = false;
    scene.nodeView.sync();
    pad(InputAction.CANCEL);
    pad(InputAction.PAUSE);
    expect(scene.requestCancel).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['the scene is not ready', { isSceneReady: false }],
    ['a shop is open', { shopOverlay: {} }],
    ['the map is in transition', { isTransitioning: true }],
    ['a battle is launching', { battleLaunchInFlight: true }],
  ])('while %s the pad moves nothing and opens nothing, but CANCEL still answers', (_, state) => {
    const { scene, root, travel } = openMap();
    travel.focus();
    Object.assign(scene, state);
    scene.nodeView.sync();
    expect(root.hidden).toBe(true);
    pad(InputAction.NAVIGATE, { dx: 1 });
    pad(InputAction.CONFIRM);
    pad(InputAction.ROSTER);
    expect(document.activeElement).toBe(travel);
    expect(scene.onNodeClick).not.toHaveBeenCalled();
    expect(scene._openRoster).not.toHaveBeenCalled();
    pad(InputAction.CANCEL);
    expect(scene.requestCancel).toHaveBeenCalledTimes(1);
  });

  it('the party row names the worst hurt, then a lord, and each opens the roster on themself', () => {
    const run = newRun();
    addUnit(run, 'Fighter', { name: 'Axehand' });
    const axehand = run.roster.find((u) => u.name === 'Axehand');
    axehand.currentHP = 3;
    const { scene, root } = openMap({ runManager: run });
    const chips = root.querySelectorAll('.re-node-unit');
    const shown = [axehand, run.roster.find((u) => u.isLord)];
    expect(chips.map((c) => c.querySelector('strong').textContent)).toEqual(
      shown.map((u) => `${u.name}${u.className}`),
    );
    chips[1].click();
    expect(scene._openRoster).toHaveBeenCalledWith(shown[1]);
  });

  it('the Menu and Roster buttons open what they name', () => {
    const { scene, root } = openMap();
    press(root, 'Menu');
    expect(scene.requestCancel).toHaveBeenCalledTimes(1);
    press(root, 'Roster');
    expect(scene._openRoster).toHaveBeenCalledTimes(1);
  });
});
