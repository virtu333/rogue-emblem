import { ReferenceMenu } from './ReferenceMenu.js';
import { inputHint } from '../utils/inputHint.js';
import { helpTabsFor } from '../data/helpContent.js';

// HelpOverlay — the tabbed reference (the title's and the pause menu's Help).
export class HelpOverlay {
  constructor(scene, onClose, gameData = scene?.gameData) {
    this.scene = scene;
    this.onClose = onClose;
    // The pages this player is shown (a Descent-only page waits for the Descent to be on).
    this.tabs = helpTabsFor(gameData);
    this.visible = false;
    this.domMenu = null;
  }

  show() {
    this.hide();
    this.visible = true;
    this.domMenu = new ReferenceMenu(
      this.scene,
      'Help',
      this.tabs,
      (tab) =>
        this.tabs[tab].pages.map((page) => ({
          name: inputHint(this.scene, page.title, page.mobileTitle ?? page.title),
          lines: page.lines.map((line) =>
            inputHint(this.scene, line.text, line.mobileText ?? line.text),
          ),
          tags: [...(this.tabs[tab].tags || []), ...(page.tags || [])],
        })),
      () => this.hide(),
      { searchAllTabs: true },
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
