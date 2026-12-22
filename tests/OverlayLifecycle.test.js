import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
  },
}));

import { SettingsOverlay } from '../src/ui/SettingsOverlay.js';
import { HowToPlayOverlay } from '../src/ui/HowToPlayOverlay.js';
import { TitleScene } from '../src/scenes/TitleScene.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { fakeSettings, installMenuDom, menuScene } from './helpers/menuDom.js';

beforeEach(() => {
  _resetInputFocus();
  installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

const makeOverlayScene = () => menuScene({ registry: { settings: fakeSettings() } });

describe('overlay lifecycle guards', () => {
  it('SettingsOverlay show() does not fire onClose during initial hide()', () => {
    const onClose = vi.fn();
    const overlay = new SettingsOverlay(makeOverlayScene(), onClose);

    overlay.show();
    expect(overlay.visible).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    overlay.hide();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('HowToPlayOverlay show() does not fire onClose during initial hide()', () => {
    const onClose = vi.fn();
    const overlay = new HowToPlayOverlay(makeOverlayScene(), onClose);

    overlay.show();
    expect(overlay.visible).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    overlay.hide();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('TitleScene shutdown overlay cleanup', () => {
  it('hides visible overlays and clears refs', () => {
    const scene = new TitleScene();
    const settings = { visible: true, hide: vi.fn() };
    const howToPlay = { visible: true, hide: vi.fn() };
    const help = { visible: false, hide: vi.fn() };
    const compendium = { visible: true, hide: vi.fn() };

    scene.settingsOverlay = settings;
    scene.howToPlayOverlay = howToPlay;
    scene.helpOverlay = help;
    scene.compendiumOverlay = compendium;

    scene._cleanupTitleOverlaysForShutdown();

    expect(settings.hide).toHaveBeenCalledTimes(1);
    expect(howToPlay.hide).toHaveBeenCalledTimes(1);
    expect(help.hide).not.toHaveBeenCalled();
    expect(compendium.hide).toHaveBeenCalledTimes(1);
    expect(scene.settingsOverlay).toBeNull();
    expect(scene.howToPlayOverlay).toBeNull();
    expect(scene.helpOverlay).toBeNull();
    expect(scene.compendiumOverlay).toBeNull();
  });
});
