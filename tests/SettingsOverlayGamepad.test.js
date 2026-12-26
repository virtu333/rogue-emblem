// The pad on Settings: the d-pad moves the focus through its controls, A presses the focused
// one, B and Start close. Drives the real menu through the shared input bus.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { SettingsOverlay } from '../src/ui/SettingsOverlay.js';
import { buttonNamed, fakeSettings, installMenuDom, menuScene } from './helpers/menuDom.js';

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

function open() {
  const settings = fakeSettings();
  const audio = { setMusicVolume: vi.fn(), setSFXVolume: vi.fn(), playSFX: vi.fn() };
  const scene = menuScene({ registry: { settings, audio } });
  const overlay = new SettingsOverlay(scene, vi.fn());
  overlay.show();
  const root = overlay.domMenu.surface.root;
  return { overlay, settings, audio, scene, root };
}

/** Step the d-pad down until the control `find` picks has the focus. */
function stepTo(root, find) {
  for (let i = 0; i < 60; i++) {
    if (find(dom.doc.activeElement)) return dom.doc.activeElement;
    dispatchInputAction(InputAction.NAVIGATE, { dy: 1 });
  }
  throw new Error('The d-pad never reached the control');
}
const labelled = (label) => (el) => el.getAttribute('aria-label') === label;
const saying = (text) => (el) => el.textContent.startsWith(text);

describe('SettingsOverlay gamepad', () => {
  it('show() claims the input stack with every setting on it; hide() releases it', () => {
    const { overlay, root } = open();
    expect(activeInputOwner()).toBe(overlay.domMenu.surface);
    expect(root.querySelectorAll('.re-setting-name').map((n) => n.textContent)).toEqual(
      expect.arrayContaining([
        'Music',
        'Sound effects',
        'Guidance',
        'Battle speed',
        'Reduce motion',
        'Effects quality',
        'Atmosphere',
      ]),
    );
    overlay.hide();
    expect(activeInputOwner()).toBe(null);
    expect(dom.host.querySelector('.re-live-menu')).toBe(null);
  });

  it('the focus starts on the first control and steps both ways', () => {
    const { root } = open();
    expect(labelled('Decrease music')(dom.doc.activeElement)).toBe(true);
    dispatchInputAction(InputAction.NAVIGATE, { dy: 1 });
    expect(labelled('Increase music')(dom.doc.activeElement)).toBe(true);
    dispatchInputAction(InputAction.NAVIGATE, { dy: -1 });
    dispatchInputAction(InputAction.NAVIGATE, { dy: -1 });
    expect(dom.doc.activeElement).toBe(buttonNamed(root, 'Close'));
  });

  it('A on + and − moves the music by a tenth, heard at once, the focus staying put', () => {
    const { settings, audio, root } = open();
    const up = stepTo(root, labelled('Increase music'));
    dispatchInputAction(InputAction.CONFIRM);
    expect(settings.state.music).toBeCloseTo(0.6, 5);
    expect(audio.setMusicVolume).toHaveBeenLastCalledWith(0.6);
    expect(dom.doc.activeElement).toBe(up);
    dispatchInputAction(InputAction.NAVIGATE, { dy: -1 });
    dispatchInputAction(InputAction.CONFIRM);
    expect(settings.state.music).toBeCloseTo(0.5, 5);
    for (let i = 0; i < 12; i++) dispatchInputAction(InputAction.CONFIRM);
    expect(settings.state.music).toBe(0);
  });

  it('the sound effects row adjusts them and previews via sfx_confirm', () => {
    const { settings, audio, root } = open();
    stepTo(root, labelled('Increase sound effects'));
    dispatchInputAction(InputAction.CONFIRM);
    expect(settings.state.sfx).toBeCloseTo(0.6, 5);
    expect(audio.setSFXVolume).toHaveBeenLastCalledWith(0.6);
    expect(audio.playSFX).toHaveBeenCalledWith('sfx_confirm');
  });

  it('A flips a switch and its words follow', () => {
    const { settings, root } = open();
    const motion = stepTo(root, saying('Reduce motion'));
    expect(motion.textContent).toBe('Reduce motion · Off');
    dispatchInputAction(InputAction.CONFIRM);
    expect(settings.state.reduced).toBe(true);
    expect(motion.textContent).toBe('Reduce motion · On');
    dispatchInputAction(InputAction.CONFIRM);
    expect(settings.state.reduced).toBe(false);
  });

  it.each([
    ['a phone', { width: 844, height: 390 }, 'Off', 'On'],
    ['a computer', { width: 1440, height: 900 }, 'On', 'Off'],
  ])('Sharp battles shows what %s starts with, and flips it', (_, screen, first, flipped) => {
    vi.stubGlobal('screen', screen);
    const { settings, root } = open();
    const sharp = stepTo(root, saying('Sharp battles'));
    expect(sharp.textContent).toBe(`Sharp battles · ${first}`);
    dispatchInputAction(InputAction.CONFIRM);
    expect(settings.state.sharp).toBe(flipped === 'On');
    expect(sharp.textContent).toBe(`Sharp battles · ${flipped}`);
  });

  it('Atmosphere takes Full, Reduced or Off, and the chosen one is lit', () => {
    const { settings, root } = open();
    const group = root.querySelector('.re-seg[data-setting="atmosphere"]');
    for (const value of ['reduced', 'off', 'full']) {
      stepTo(root, (el) => group.contains(el) && el.dataset.value === value);
      dispatchInputAction(InputAction.CONFIRM);
      expect(settings.state.atmosphere).toBe(value);
      const lit = group.querySelectorAll('[aria-pressed="true"]').map((el) => el.dataset.value);
      expect(lit).toEqual([value]);
    }
  });

  it('A on Close closes it', () => {
    const { overlay, root } = open();
    stepTo(root, (el) => el === buttonNamed(root, 'Close'));
    dispatchInputAction(InputAction.CONFIRM);
    expect(overlay.visible).toBe(false);
    expect(overlay.onClose).toHaveBeenCalledTimes(1);
    expect(activeInputOwner()).toBe(null);
  });

  it('CANCEL / PAUSE close it from any control and fire onClose once', () => {
    for (const action of [InputAction.CANCEL, InputAction.PAUSE]) {
      const { overlay } = open();
      dispatchInputAction(InputAction.NAVIGATE, { dy: 1 });
      dispatchInputAction(action);
      expect(overlay.visible).toBe(false);
      expect(overlay.onClose).toHaveBeenCalledTimes(1);
      expect(activeInputOwner()).toBe(null);
    }
  });

  it('showing it again leaves one menu and one scope', () => {
    const { overlay } = open();
    overlay.show(); // show() calls hide() first -> single clean scope
    expect(dom.host.querySelectorAll('.re-live-menu')).toHaveLength(1);
    expect(activeInputOwner()).toBe(overlay.domMenu.surface);
    overlay.hide();
    expect(activeInputOwner()).toBe(null);
  });
});
