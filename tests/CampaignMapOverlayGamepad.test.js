// The pad on the campaign map, a read-only viewer: the d-pad and A only inspect the knots,
// B and Start close it. Drives the real menu through the shared input bus.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  pushInputScope,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { CampaignMapOverlay } from '../src/ui/CampaignMapOverlay.js';
import { installMenuDom, menuScene } from './helpers/menuDom.js';

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

function makeNodeMap() {
  return {
    nodes: [
      { id: 'a', row: 0, col: 2, type: 'battle', edges: ['b'], completed: true },
      { id: 'b', row: 1, col: 2, type: 'boss', edges: [], completed: false },
    ],
  };
}

function open() {
  const scene = menuScene();
  const onClose = vi.fn();
  const nodeMap = makeNodeMap();
  const overlay = new CampaignMapOverlay(scene, {
    nodeMap,
    currentNodeId: 'a',
    actId: 'act1',
    activeNodeId: 'a',
    onClose,
  });
  overlay.show();
  const selected = () => overlay.domMenu.surface.root.querySelector('.is-selected').dataset.node;
  return { overlay, scene, onClose, nodeMap, selected };
}

describe('CampaignMapOverlay gamepad', () => {
  it('show() claims the input stack; hide() releases it', () => {
    const { overlay } = open();
    expect(activeInputOwner()).toBe(overlay.domMenu.surface);
    overlay.hide();
    expect(activeInputOwner()).toBe(null);
  });

  it('CANCEL and PAUSE both close the viewer, firing onClose once', () => {
    for (const action of [InputAction.CANCEL, InputAction.PAUSE]) {
      const { overlay, onClose } = open();
      dispatchInputAction(action);
      expect(overlay.visible).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(activeInputOwner()).toBe(null);
    }
  });

  it('the d-pad and A only inspect: the map stays open and the road is untouched', () => {
    const { overlay, onClose, nodeMap, selected } = open();
    expect(selected()).toBe('a');
    for (let i = 0; i < 20 && dom.doc.activeElement.dataset.node !== 'b'; i++)
      dispatchInputAction(InputAction.NAVIGATE, { dy: 1 });
    dispatchInputAction(InputAction.CONFIRM);
    expect(selected()).toBe('b');
    expect(overlay.visible).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(nodeMap).toEqual(makeNodeMap());
  });

  it('only the topmost (campaign map) scope receives dispatched actions', () => {
    const sceneSpy = vi.fn();
    pushInputScope({ id: 'pause' }, sceneSpy); // the pause menu underneath
    const { overlay } = open();
    dispatchInputAction(InputAction.CANCEL);
    expect(sceneSpy).not.toHaveBeenCalled();
    expect(overlay.visible).toBe(false);
  });

  it('re-show() leaves one map and one scope', () => {
    const { overlay } = open();
    overlay.show();
    expect(dom.host.querySelectorAll('.re-live-menu')).toHaveLength(1);
    overlay.hide();
    expect(activeInputOwner()).toBe(null);
    expect(() => overlay.hide()).not.toThrow();
  });

  it('scene shutdown while open releases the input scope (no leak to the next scene)', () => {
    const { overlay, scene } = open();
    scene.events.emit('shutdown'); // hard shutdown, host never called hide()
    expect(activeInputOwner()).toBe(null);
    expect(dom.host.querySelector('.re-live-menu')).toBe(null);
    expect(() => overlay.hide()).not.toThrow(); // later host-driven hide stays safe
  });
});
