import { SettingsMenu } from './SettingsMenu.js';

// SettingsOverlay — the settings panel's owner: whoever opens it (the title, the pause menu,
// the route map) reads `visible` and is told once, through onClose, when it goes away.
export class SettingsOverlay {
  constructor(scene, onClose) {
    this.scene = scene;
    this.onClose = onClose;
    this.visible = false;
    this.domMenu = null;
  }

  show() {
    this.hide();
    this.visible = true;
    this.domMenu = new SettingsMenu(this.scene, () => this.hide());
  }

  hide() {
    this.domMenu?.destroy();
    this.domMenu = null;
    const wasVisible = this.visible;
    this.visible = false;
    if (wasVisible && this.onClose) this.onClose();
  }
}
