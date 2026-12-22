import { CampaignMapMenu } from './CampaignMapMenu.js';

// CampaignMapOverlay — the read-only route map opened from the battle pause menu and from a
// service's View Map.
export class CampaignMapOverlay {
  /**
   * @param {Phaser.Scene} scene
   * @param {{ nodeMap: object, currentNodeId: string|null, actId: string, activeNodeId: string|null, onClose: Function, service?: boolean }} opts
   *   service: opened from a village/shop/church/ruins rather than a battle (non-combat copy)
   */
  constructor(scene, { nodeMap, currentNodeId, actId, activeNodeId, onClose, service = false }) {
    this.scene = scene;
    this.nodeMap = nodeMap;
    this.currentNodeId = currentNodeId;
    this.actId = actId;
    this.activeNodeId = activeNodeId;
    this.onClose = onClose;
    this.service = !!service;
    this.visible = false;
    this.domMenu = null;
  }

  show() {
    this.hide();
    this.visible = true;
    this.domMenu = new CampaignMapMenu(this);
  }

  hide() {
    this.domMenu?.destroy();
    this.domMenu = null;
    const wasVisible = this.visible;
    this.visible = false;
    if (wasVisible && this.onClose) this.onClose();
  }
}
