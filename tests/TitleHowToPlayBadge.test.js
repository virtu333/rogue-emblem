// "New" on How to Play points a new player at it. Once the card has been read and closed,
// the title that is still on screen must drop it (not only the next visit's).
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
let closeCard = null;
vi.mock('../src/ui/HowToPlayOverlay.js', () => ({
  HowToPlayOverlay: class {
    constructor(scene, onClose) {
      closeCard = onClose;
    }
    show() {}
  },
}));
// The painted key art behind the title needs a canvas; the buttons do not.
vi.mock('../src/art/keyart/keyArtBackdrop.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, mountKeyArtBackdrop: () => ({ destroy() {}, update() {}, setPaused() {} }) };
});

import { installFakeDom } from './helpers/fakeDom.js';
import { TitleScene } from '../src/scenes/TitleScene.js';
import { TitleScreen } from '../src/ui/TitleScreen.js';
import { buildTitleMenu } from '../src/ui/titleMenuModel.js';

afterEach(() => vi.unstubAllGlobals());

describe('the New badge on How to Play', () => {
  it('goes when the card is closed', () => {
    const dom = installFakeDom(vi);
    dom.doc.documentElement ||= {};
    dom.doc.documentElement.classList = { contains: () => false };
    const title = new TitleScene();
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    title.titleView = new TitleScreen(title, {
      items: buildTitleMenu({ seenHowToPlay: false }),
      variant: 'dawn',
      reducedMotion: () => true,
      cloud: null,
      version: 'x',
    });
    const button = title.titleView.byId.get('howToPlay');
    expect(button.classList.contains('has-badge')).toBe(true);
    title._runAction('howToPlay');
    closeCard();
    expect(button.classList.contains('has-badge')).toBe(false);
    expect(button.querySelector('.re-title-badge')).toBeNull();
  });
});
