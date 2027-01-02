// UnitInspectionPanel.js — Minimal tooltip shown on right-click
// Shows unit name + "View Unit [V]" near the unit. Click or V opens full detail overlay.

import { unitDisplayName } from '../engine/DeedTitles.js';
import {
  canInspectUnit,
  statusDescriptions,
  statusStaffInfo,
  carriedItemInfo,
  wardInfo,
} from '../engine/BattleInformation.js';
import { entityReachInfo } from '../engine/EntityReach.js';
import { guardianCardLines } from '../engine/IronGuardian.js';
import { equippedWeaponUsesLine } from '../engine/ItemKeywords.js';
import { UI_COLORS, UI_HEX } from '../utils/uiStyles.js';
import { TILE_SIZE } from '../utils/constants.js';
import { presentationText } from '../utils/presentationText.js';
import { battleRail } from './battleRail.js';

export class UnitInspectionPanel {
  constructor(scene) {
    this.scene = scene;
    this.objects = [];
    this.visible = false;
    this._unit = null;
    this._terrain = null;
    this._gameData = null;
  }

  show(unit, terrain, gameData) {
    this.hide();
    if (!canInspectUnit(this.scene?.grid, unit)) return;
    this.visible = true;
    this._unit = unit;
    this._terrain = terrain;
    this._gameData = gameData;

    // The panel beside the map owns inspection. Keep the shared
    // inspection state for range/Back/detail handling without a second popup.
    const rail = battleRail(this.scene);
    if (rail?.root) {
      rail.lastSnapshot = null;
      return;
    }

    // Position tooltip near the unit's tile in screen space, clamped to viewport.
    const worldPos = this.scene?.grid?.gridToPixel
      ? this.scene.grid.gridToPixel(unit.col, unit.row)
      : { x: unit.col * TILE_SIZE + TILE_SIZE / 2, y: unit.row * TILE_SIZE + TILE_SIZE / 2 };
    const screenPos = this.scene?._worldToScreen
      ? this.scene._worldToScreen(worldPos.x, worldPos.y)
      : worldPos;
    const cam = this.scene?.cameras?.main;
    const viewW = cam?.width || 640;
    const viewH = cam?.height || 480;
    const pixelX = screenPos?.x ?? worldPos.x;
    const pixelY = screenPos?.y ?? worldPos.y;
    const details = [
      entityReachInfo(unit)?.text,
      ...guardianCardLines(unit, this.scene?._hammerfallState),
      wardInfo(unit)?.text,
      equippedWeaponUsesLine(unit),
      ...statusDescriptions(unit),
      statusStaffInfo(unit)?.text,
      carriedItemInfo(unit)?.text,
    ].filter(Boolean);
    const canPin =
      unit.faction === 'enemy' &&
      unit.currentHP > 0 &&
      typeof this.scene.togglePinnedThreat === 'function';
    const pinned = Boolean(this.scene.isThreatPinned?.(unit));
    const replacesOldest = canPin && !pinned && this.scene.pinnedThreatEnemies?.size >= 5;
    const tooltipW = details.length || canPin ? Math.min(260, viewW - 8) : 120;
    const infoH = 34 + details.length * 40;
    const tooltipH = infoH + (canPin ? 48 : 0) + (replacesOldest ? 26 : 0);

    let tx = pixelX + TILE_SIZE / 2 + 4; // right of unit
    let ty = pixelY - TILE_SIZE / 2 - 4;

    // Clamp to screen edges (640x480)
    if (tx + tooltipW > viewW - 4) tx = pixelX - tooltipW - 4;
    if (ty + tooltipH > viewH - 4) ty = viewH - tooltipH - 4;
    if (ty < 4) ty = 4;
    if (tx < 4) tx = 4;

    // Dark background box
    const bg = this.scene.add
      .rectangle(tx, ty, tooltipW, tooltipH, UI_HEX.panel, 0.92)
      .setOrigin(0, 0)
      .setDepth(150)
      .setStrokeStyle(1, UI_HEX.line)
      .setInteractive({ useHandCursor: true });
    bg.on('pointerdown', () => {
      if (this.scene.openUnitDetailOverlay) this.scene.openUnitDetailOverlay();
    });
    this.objects.push(bg);

    // Unit name
    const nameText = presentationText(this.scene, tx + 6, ty + 3, unitDisplayName(unit), {
      fontFamily: 'monospace',
      fontSize: '10px',
      color: UI_COLORS.gold,
    }).setDepth(151);
    this.objects.push(nameText);

    const hintLabel = this.scene?.isMobileInput ? 'Tap to View Unit' : 'View Unit [V]';
    const hintText = presentationText(this.scene, tx + 6, ty + 17, hintLabel, {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: UI_COLORS.gray,
    }).setDepth(151);
    this.objects.push(hintText);

    if (details.length)
      this.objects.push(
        presentationText(this.scene, tx + 6, ty + 32, details.join('\n'), {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: UI_COLORS.gray,
          wordWrap: { width: tooltipW - 12 },
        }).setDepth(151),
      );
    if (canPin) {
      const buttonY = ty + infoH;
      const pinButton = this.scene.add
        .rectangle(tx + 4, buttonY, tooltipW - 8, 44, 0x293f48, 1)
        .setOrigin(0, 0)
        .setDepth(152)
        .setStrokeStyle(1, pinned ? 0xd98b5a : UI_HEX.line)
        .setInteractive({ useHandCursor: true });
      pinButton.on('pointerdown', (_pointer, _x, _y, event) => {
        event?.stopPropagation?.();
        if (!this.visible || this._unit !== unit || !canInspectUnit(this.scene.grid, unit)) return;
        this.scene.togglePinnedThreat(unit);
        this.show(unit, terrain, gameData);
      });
      this.objects.push(
        pinButton,
        presentationText(
          this.scene,
          tx + 10,
          buttonY + 14,
          `${pinned ? 'Unpin range' : 'Pin range'}${this.scene.isMobileInput ? '' : ' [T]'}`,
          {
            fontFamily: 'monospace',
            fontSize: '12px',
            color: UI_COLORS.gold,
          },
        ).setDepth(153),
      );
      if (replacesOldest)
        this.objects.push(
          presentationText(this.scene, tx + 6, buttonY + 48, '5 pinned: replaces oldest.', {
            fontFamily: 'monospace',
            fontSize: '10px',
            color: UI_COLORS.gray,
          }).setDepth(153),
        );
    }
    this.scene?._pinToScreen?.(this.objects);
  }

  hide() {
    for (const obj of this.objects) obj.destroy();
    this.objects = [];
    this.visible = false;
    this._unit = null;
    this._terrain = null;
    this._gameData = null;
  }
}
