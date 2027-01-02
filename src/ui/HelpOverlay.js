import { ReferenceMenu } from './ReferenceMenu.js';
import { inputHint } from '../utils/inputHint.js';
import { helpTabsFor } from '../data/helpContent.js';
import { helpBlockFor, helpBlockText } from './helpBlocks.js';

// HelpOverlay — the tabbed reference (the title's and the pause menu's Help).
/** On a touch screen the page written for it (it has a `mobileTitle`) comes first. */
function pagesForInput(pages, touch) {
  return touch
    ? [...pages].sort((a, b) => Number(!!b.mobileTitle) - Number(!!a.mobileTitle))
    : pages;
}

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
        pagesForInput(this.tabs[tab].pages, inputHint(this.scene, false, true)).map((page) => {
          const mobile = inputHint(this.scene, false, true);
          const blocks = page.lines.map((line) => helpBlockFor(line, mobile));
          return {
            name: inputHint(this.scene, page.title, page.mobileTitle ?? page.title),
            blocks,
            lines: blocks.map(helpBlockText),
            tags: [...(this.tabs[tab].tags || []), ...(page.tags || [])],
          };
        }),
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
