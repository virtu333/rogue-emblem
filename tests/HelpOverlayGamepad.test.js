// The pad on Help: L1/R1 turn categories, the d-pad moves the focus, A presses it, B and
// Start close. Drives the real menu through the shared input bus, as GamepadReader does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  pushInputScope,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { hasOpenOverlay } from '../src/utils/overlayStack.js';
import { HelpOverlay } from '../src/ui/HelpOverlay.js';
import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { HELP_TABS } from '../src/data/helpContent.js';
import { installMenuDom, menuScene, press } from './helpers/menuDom.js';

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

// The whole catalog (a build with the Descent on shows every page).
const gameData = { descent: { enabled: true } };

function open() {
  const scene = menuScene();
  const onClose = vi.fn();
  const overlay = new HelpOverlay(scene, onClose, gameData);
  overlay.show();
  const root = () => overlay.domMenu.surface.root;
  const category = () =>
    root().querySelector('nav').querySelector('[aria-pressed="true"]').textContent;
  const entry = () => overlay.domMenu.detail.querySelector('h3').textContent;
  return { overlay, scene, onClose, root, category, entry };
}

const LABELS = HELP_TABS.map((t) => t.label);
const MULTI = HELP_TABS.findIndex((t) => t.pages.length > 1);

describe('HelpOverlay gamepad', () => {
  it('show() claims the input stack and opens on the first category; hide() releases it', () => {
    const { overlay, category, entry } = open();
    expect(activeInputOwner()).toBe(overlay.domMenu.surface);
    expect(category()).toBe(LABELS[0]);
    expect(entry()).toBe(HELP_TABS[0].pages[0].title);
    overlay.hide();
    expect(activeInputOwner()).toBe(null);
    expect(dom.host.querySelector('.re-live-menu')).toBe(null);
  });

  it('R1/L1 turn categories with wraparound, the focus following', () => {
    const { category } = open();
    dispatchInputAction(InputAction.NEXT_UNIT);
    expect(category()).toBe(LABELS[1]);
    expect(dom.doc.activeElement.textContent).toBe(LABELS[1]);
    dispatchInputAction(InputAction.PREV_UNIT);
    dispatchInputAction(InputAction.PREV_UNIT); // past the first: the last
    expect(category()).toBe(LABELS.at(-1));
    dispatchInputAction(InputAction.NEXT_UNIT);
    expect(category()).toBe(LABELS[0]);
  });

  it('the d-pad reaches a page and A opens it; another category starts at its first page', () => {
    const { overlay, entry } = open();
    for (let i = 0; i < MULTI; i++) dispatchInputAction(InputAction.NEXT_UNIT);
    const titles = HELP_TABS[MULTI].pages.map((p) => p.title);
    expect(entry()).toBe(titles[0]);
    for (let i = 0; i < 40; i++) {
      if (dom.doc.activeElement.dataset.focus === 'entry-1') break;
      dispatchInputAction(InputAction.NAVIGATE, { dy: 1 });
    }
    dispatchInputAction(InputAction.CONFIRM);
    expect(entry()).toBe(titles[1]);
    expect(overlay.visible).toBe(true);
    dispatchInputAction(InputAction.NEXT_UNIT);
    expect(entry()).toBe(HELP_TABS[MULTI + 1].pages[0].title);
  });

  it('CANCEL and PAUSE close it and fire onClose once', () => {
    for (const action of [InputAction.CANCEL, InputAction.PAUSE]) {
      const { overlay, onClose, scene } = open();
      dispatchInputAction(action);
      expect(overlay.visible).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(activeInputOwner()).toBe(null);
      expect(hasOpenOverlay(scene)).toBe(false);
    }
  });

  it('only the topmost (help) scope receives dispatched actions', () => {
    const sceneSpy = vi.fn();
    pushInputScope({ id: 'pause' }, sceneSpy);
    const { category } = open();
    dispatchInputAction(InputAction.NEXT_UNIT);
    expect(sceneSpy).not.toHaveBeenCalled();
    expect(category()).toBe(LABELS[1]);
  });

  it('scene shutdown while open releases the input scope (no leak to the next scene)', () => {
    const { overlay, scene } = open();
    scene.events.emit('shutdown'); // hard shutdown, host never called hide()
    expect(activeInputOwner()).toBe(null);
    expect(dom.host.querySelector('.re-live-menu')).toBe(null);
    expect(() => overlay.hide()).not.toThrow(); // later host-driven hide stays safe
  });
});

describe('composed pause -> help teardown (real overlays, real scopes)', () => {
  it('PauseOverlay.hideForTransition drains both scopes while Help covers the pause menu', () => {
    const pause = new PauseOverlay(menuScene(), { onResume: vi.fn() });
    pause.show();
    press(dom.host.querySelector('.mp-backdrop'), 'More Info');
    const help = pause.helpOverlay;
    expect(activeInputOwner()).toBe(help.domMenu.surface);

    // The battle-scene shutdown path: hideForTransition must unwind BOTH scopes.
    pause.hideForTransition();
    expect(help.visible).toBe(false);
    expect(activeInputOwner()).toBe(null);
    expect(dom.host.querySelectorAll('.re-live-menu, .mp-backdrop')).toHaveLength(0);
  });
});
