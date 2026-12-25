// The pause menu's own rules (PauseOverlay) through the menu that draws it (MobilePauseMenu):
// what each exit calls and in which order, the confirm step, and the screens it opens.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import {
  buttonNamed,
  buttonNames,
  fakeSettings,
  installMenuDom,
  menuScene,
  press,
} from './helpers/menuDom.js';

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
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

function open(callbacks = {}) {
  const overlay = new PauseOverlay(menuScene({ registry: { settings: fakeSettings() } }), {
    onResume: vi.fn(),
    ...callbacks,
  });
  overlay.show();
  return overlay;
}

describe('PauseOverlay', () => {
  it('hide() calls onResume', () => {
    const overlay = open();
    overlay.hide();
    expect(overlay.onResume).toHaveBeenCalledTimes(1);
  });

  it('hideForTransition() does NOT call onResume', () => {
    const overlay = open();
    overlay.hideForTransition();
    expect(overlay.onResume).not.toHaveBeenCalled();
  });

  it('hideForTransition() takes the menu off the page and sets visible to false', () => {
    const overlay = open();
    expect(overlay.visible).toBe(true);
    expect(menuRoot()).toBeTruthy();
    overlay.hideForTransition();
    expect(overlay.visible).toBe(false);
    expect(menuRoot()).toBe(null);
    expect(overlay.menuActions).toEqual([]);
  });

  it('offers only what it was given, in order', () => {
    open();
    expect(buttonNames(menuRoot())).toEqual(['Resume', 'Settings', 'More Info']);
    menuRoot().remove();
    open({
      onSaveAndExit: vi.fn(),
      onAbandon: vi.fn(),
      onBackToMap: vi.fn(),
      campaignMapData: { nodeMap: { nodes: [] } },
      gameData: {},
    });
    expect(buttonNames(menuRoot())).toEqual([
      'Resume',
      'Settings',
      'More Info',
      'Compendium',
      'View Campaign Map',
      'Back to Map',
      'Save & Return to Title',
      'Abandon Run',
    ]);
  });

  it('closeActiveSubOverlay() closes Help first and keeps Pause open', () => {
    const overlay = open();
    press(menuRoot(), 'More Info');
    expect(overlay.helpOverlay.visible).toBe(true);
    expect(overlay.hasActiveSubOverlay()).toBe(true);
    // The menu waits under the screen it opened.
    expect(menuRoot().hidden).toBe(true);

    expect(overlay.closeActiveSubOverlay()).toBe(true);
    expect(overlay.helpOverlay).toBeNull();
    expect(overlay.visible).toBe(true);
    expect(overlay.onResume).not.toHaveBeenCalled();

    overlay.hide();
    expect(overlay.onResume).toHaveBeenCalledTimes(1);
  });

  it('a disabled Redraw road does nothing; an open one closes the menu, then asks', () => {
    const calls = [];
    const routeRedraw = { label: 'Redraw road', detail: '', onSelect: () => calls.push('redraw') };
    const onResume = () => calls.push('resume');
    const greyed = open({ onResume, routeRedraw: { ...routeRedraw, disabled: true } });
    press(menuRoot(), 'Redraw road');
    expect(calls).toEqual([]);
    expect(greyed.visible).toBe(true);
    greyed.hideForTransition();
    open({ onResume, routeRedraw });
    press(menuRoot(), 'Redraw road');
    expect(calls).toEqual(['resume', 'redraw']);
  });
});

describe('the confirm step', () => {
  it('Abandon asks first; Cancel leads, takes the focus and goes back to the menu', () => {
    const overlay = open({ onAbandon: vi.fn(), onAbandonWarning: 'Abandon this run?\nFor 3.' });
    press(menuRoot(), 'Abandon Run');
    expect(overlay.onAbandon).not.toHaveBeenCalled();
    expect(menuRoot().querySelector('.mp-message').textContent).toBe('Abandon this run?\nFor 3.');
    expect(buttonNames(menuRoot())).toEqual(['Cancel', 'Abandon run']);
    expect(dom.doc.activeElement).toBe(buttonNamed(menuRoot(), 'Cancel'));

    press(menuRoot(), 'Cancel');
    expect(buttonNamed(menuRoot(), 'Resume')).toBeTruthy();
    expect(overlay.visible).toBe(true);
    expect(overlay.onAbandon).not.toHaveBeenCalled();
  });

  it('confirming leaves without resuming, and runs the exit once', async () => {
    const overlay = open({ onAbandon: vi.fn() });
    press(menuRoot(), 'Abandon Run');
    press(menuRoot(), 'Abandon run');
    expect(overlay.visible).toBe(false);
    await settle();
    expect(overlay.onAbandon).toHaveBeenCalledTimes(1);
    expect(overlay.onResume).not.toHaveBeenCalled();
  });

  it('Save & Return asks only when it has a warning to give', async () => {
    const direct = open({ onSaveAndExit: vi.fn() });
    press(menuRoot(), 'Save & Return to Title');
    await settle();
    expect(direct.onSaveAndExit).toHaveBeenCalledTimes(1);

    const warned = open({ onSaveAndExit: vi.fn(), onSaveAndExitWarning: 'Battle suspended.' });
    press(menuRoot(), 'Save & Return to Title');
    await settle();
    expect(warned.onSaveAndExit).not.toHaveBeenCalled();
    expect(menuRoot().querySelector('.mp-message').textContent).toContain('Battle suspended.');
    press(menuRoot(), 'Save & return');
    await settle();
    expect(warned.onSaveAndExit).toHaveBeenCalledTimes(1);
    expect(warned.onResume).not.toHaveBeenCalled();
  });

  it('an exit that fails is logged, never thrown', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    open({ onSaveAndExit: () => Promise.reject(new Error('full')) });
    press(menuRoot(), 'Save & Return to Title');
    await settle();
    await settle();
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it('every screen the menu opens dismisses an open confirm first', () => {
    for (const [name, field] of [
      ['Settings', 'settingsOverlay'],
      ['More Info', 'helpOverlay'],
      ['Compendium', 'compendiumOverlay'],
      ['View Campaign Map', 'campaignMapOverlay'],
    ]) {
      const overlay = open({
        onAbandon: vi.fn(),
        gameData: {},
        campaignMapData: { nodeMap: { nodes: [] }, actId: 'act1' },
      });
      press(menuRoot(), 'Abandon Run');
      expect(overlay.confirmActions).toHaveLength(2);
      // The tile is not on the page during a confirm; its action may still arrive late.
      overlay.menuActions.find((a) => a.text === name).activate();
      expect(overlay[field].visible, name).toBe(true);
      expect(overlay.confirmActions, name).toEqual([]);
      expect(overlay.confirmMessage, name).toBe('');
      overlay.hideForTransition();
      expect(dom.host.querySelectorAll('.re-live-menu'), name).toHaveLength(0);
    }
  });
});
