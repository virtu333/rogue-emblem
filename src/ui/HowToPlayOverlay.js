import { ReferenceMenu } from './ReferenceMenu.js';
import { inputHint } from '../utils/inputHint.js';
import { HOW_TO_PLAY_PAGES } from '../data/helpContent.js';

// HowToPlayOverlay — the guide from the Title Screen: four pages of short paragraphs, read
// as a reference menu (no search: four pages need none).

/** The guide's pages as reference entries: whole paragraphs, worded for the input in use. */
export function howToPlayEntries(scene) {
  return HOW_TO_PLAY_PAGES.map((page) => ({
    name: inputHint(scene, page.title, page.mobileTitle ?? page.title),
    summary: page.summary,
    lines: page.paragraphs.map((p) => inputHint(scene, p.text, p.mobileText ?? p.text)),
    leads: page.paragraphs.map((p) => p.lead ?? null),
    prose: true,
  }));
}

export class HowToPlayOverlay {
  constructor(scene, onClose) {
    this.scene = scene;
    this.onClose = onClose;
    this.visible = false;
    this.domMenu = null;
  }

  show() {
    this.hide();
    this.visible = true;
    this.domMenu = new ReferenceMenu(
      this.scene,
      'How to play',
      [{ label: 'Guide' }],
      () => howToPlayEntries(this.scene),
      () => this.hide(),
      { search: false },
    );
  }

  hide() {
    this.domMenu?.destroy();
    this.domMenu = null;
    const wasVisible = this.visible;
    this.visible = false;
    if (wasVisible && this.onClose) this.onClose();
  }
}
