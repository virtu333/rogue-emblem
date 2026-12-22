// The pad on the pause menu: PauseOverlay owns one input scope while it is open, and hands
// its actions to the menu that draws it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  pushInputScope,
  popInputScope,
  dispatchInputAction,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { buttonNamed, installMenuDom, menuScene, nameOf } from './helpers/menuDom.js';

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

const menuRoot = () => dom.host.querySelector('.mp-backdrop');
const focused = () => nameOf(dom.doc.activeElement);

function open(callbacks = {}) {
  const overlay = new PauseOverlay(menuScene(), { onResume: vi.fn(), ...callbacks });
  overlay.show();
  return overlay;
}

describe('PauseOverlay gamepad routing', () => {
  it('main menu: NAVIGATE moves the focus, CONFIRM presses it, CANCEL resumes', () => {
    const o = open();
    expect(focused()).toBe('Resume');
    dispatchInputAction(InputAction.NAVIGATE, { dy: 1, dx: 0 });
    expect(focused()).toBe('Settings');
    dispatchInputAction(InputAction.NAVIGATE, { dy: 1, dx: 0 });
    dispatchInputAction(InputAction.CONFIRM);
    expect(o.helpOverlay.visible).toBe(true);
    o.helpOverlay.hide();
    dispatchInputAction(InputAction.CANCEL);
    expect(o.visible).toBe(false);
    expect(o.onResume).toHaveBeenCalledTimes(1);
  });

  it('PAUSE (Start) resumes too', () => {
    const o = open();
    dispatchInputAction(InputAction.PAUSE);
    expect(o.onResume).toHaveBeenCalledTimes(1);
  });

  it('confirm step: sideways moves between its buttons, CANCEL dismisses it (not the menu)', () => {
    const o = open({ onAbandon: vi.fn() });
    buttonNamed(menuRoot(), 'Abandon Run').click();
    expect(focused()).toBe('Cancel');
    dispatchInputAction(InputAction.NAVIGATE, { dy: 0, dx: 1 });
    expect(focused()).toBe('Abandon run');
    dispatchInputAction(InputAction.CANCEL);
    expect(o.confirmActions).toEqual([]);
    expect(o.visible).toBe(true);
    expect(o.onAbandon).not.toHaveBeenCalled();
    expect(o.onResume).not.toHaveBeenCalled();
  });

  // Defensive fallback: each sub-overlay pushes its own input-focus scope, so
  // the LIFO bus routes actions straight to it and this handler isn't reached while
  // one is open. This guards the mid-transition case where it somehow is.
  it('a sub-overlay confines the pad to backing out', () => {
    const o = open({ onAbandon: vi.fn() });
    const hide = vi.fn();
    o.helpOverlay = { visible: true, hide };
    const before = dom.doc.activeElement;
    o._onInputAction(InputAction.NAVIGATE, { dy: 1 });
    o._onInputAction(InputAction.CONFIRM);
    expect(dom.doc.activeElement).toBe(before);
    expect(hide).not.toHaveBeenCalled();
    expect(o.visible).toBe(true);
    o._onInputAction(InputAction.CANCEL);
    expect(hide).toHaveBeenCalledTimes(1);
    expect(o.onResume).not.toHaveBeenCalled();
  });

  it('ignores input when not visible', () => {
    const o = open();
    o.visible = false;
    o._onInputAction(InputAction.CANCEL);
    expect(o.onResume).not.toHaveBeenCalled();
  });
});

describe('PauseOverlay input-focus scope lifecycle', () => {
  it('show() claims the stack; both ways out release it', () => {
    for (const leave of ['hide', 'hideForTransition']) {
      const o = open();
      expect(activeInputOwner()).toBe(o);
      o[leave]();
      expect(activeInputOwner()).toBe(null);
    }
  });

  it('a scene shutdown while open releases the stack and leaves the page clean', () => {
    const o = open();
    o.scene.events.emit('shutdown');
    expect(activeInputOwner()).toBe(null);
    expect(menuRoot()).toBe(null);
    expect(o.scene.game.events.count('poststep')).toBe(0);
  });

  it('hides while another scope covers it and comes back, focused, when that one goes', () => {
    const o = open();
    const sub = { id: 'help' };
    pushInputScope(sub, vi.fn());
    o.scene.game.events.emit('poststep');
    expect(menuRoot().hidden).toBe(true);
    dom.doc.activeElement = dom.doc.body;
    popInputScope(sub);
    o.scene.game.events.emit('poststep');
    expect(menuRoot().hidden).toBe(false);
    expect(focused()).toBe('Resume');
  });

  it('dispatched actions only reach the topmost (pause) scope', () => {
    const sceneSpy = vi.fn();
    // A scene already holds the stack (the battle behind the pause menu).
    pushInputScope({ id: 'scene' }, sceneSpy);
    open();
    dispatchInputAction(InputAction.NAVIGATE, { dy: 1 });
    dispatchInputAction(InputAction.CANCEL);
    expect(sceneSpy).not.toHaveBeenCalled();
    dispatchInputAction(InputAction.CONFIRM);
    expect(sceneSpy).toHaveBeenCalledTimes(1);
  });
});
