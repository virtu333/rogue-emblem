// AreaPreviewController — draws an area weapon art's preview on the board before the
// player confirms (docs/specs/aoe-weapon-arts.md §5). Rendering only: what to draw comes
// from engine/AreaPreview.js, which reads the board as the player knows it, so nothing
// here can show a unit the fog hides.
//
//   footprint  a soft tint on every tile the area covers (pure geometry and terrain)
//   victims    a ring on each known foe it reaches; with numbers, "-8", "KO" or "BREAKS",
//              and its hit chance under it for an art that rolls for each foe (Threadbind)
//   heals      "+8" on each ally a heal reaches
//   push       a line to where a ram leaves its target, and a crash mark; Override's
//              line to where it drives each foe back
//   dash/leap  a line to where Oathblade's dash or Doomblade's leap lands, that tile ringed
//
// Tiles are placed with grid.gridToPixel, so a portrait board's turn is already applied.
// Phaser construction runs under the presentation RNG: drawing never moves the battle's.

import { TILE_SIZE } from '../utils/constants.js';
import { getFootprint } from '../engine/EntitySystem.js';
import { hitChancePercent } from '../engine/HitRoll.js';
import { UI_DEPTHS } from '../utils/uiDepths.js';
import { UI_HEX, UI_PALETTE } from '../utils/uiStyles.js';
import { withPresentationRandom } from '../utils/presentationRandom.js';
import { presentationText } from '../utils/presentationText.js';

export const AREA_PREVIEW_TINT = 0xff7a3d;
const HEAL_TINT = 0x5ce08a;

export class AreaPreviewController {
  constructor(scene) {
    this.scene = scene;
    this.objects = [];
    /** The last preview shown (tests and the forecast read it). */
    this.preview = null;
  }

  create() {}

  /**
   * Draw `preview` (AreaPreview.previewAreaArt). `numbers: false` marks victims without
   * damage numbers (target selection, before the forecast has the full combat mods).
   */
  show(preview, { numbers = true } = {}) {
    this.clear();
    const scene = this.scene;
    if (!preview || !scene?.add?.graphics || !scene.grid?.gridToPixel) return;
    this.preview = preview;
    const half = TILE_SIZE / 2;
    withPresentationRandom(() => {
      const g = scene.add.graphics().setDepth(UI_DEPTHS.AREA_PREVIEW);
      g.fillStyle(AREA_PREVIEW_TINT, 0.22);
      for (const tile of preview.tiles || []) {
        const { x, y } = scene.grid.gridToPixel(tile.col, tile.row);
        g.fillRect(x - half + 1, y - half + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      }
      // One ring per tile the unit stands on (the Entity's whole footprint).
      const ring = (unit, color) => {
        g.lineStyle(2, color, 0.95);
        for (const tile of getFootprint(unit)) {
          const { x, y } = scene.grid.gridToPixel(tile.col, tile.row);
          g.strokeRect(x - half + 2, y - half + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        }
      };
      for (const v of preview.victims || []) ring(v.unit, AREA_PREVIEW_TINT);
      for (const h of preview.heals || []) if (h.amount > 0) ring(h.unit, HEAL_TINT);
      // Override: an arrow from each foe it drives back to where it lands.
      for (const entry of preview.pushes || []) {
        if (!entry.moved) continue;
        const from = scene.grid.gridToPixel(entry.from.col, entry.from.row);
        const to = scene.grid.gridToPixel(entry.to.col, entry.to.row);
        g.lineStyle(3, UI_HEX.accentText, 0.9);
        g.lineBetween(from.x, from.y, to.x, to.y);
      }
      // Oathblade's dash and Doomblade's leap: a line from the user to where it lands, and
      // the landing ringed.
      const landing = preview.dash?.to ? preview.dash : preview.leap?.to ? preview.leap : null;
      if (landing) {
        const from = scene.grid.gridToPixel(landing.from.col, landing.from.row);
        const to = scene.grid.gridToPixel(landing.to.col, landing.to.row);
        g.lineStyle(3, UI_HEX.accentText, 0.9);
        g.lineBetween(from.x, from.y, to.x, to.y);
        g.strokeRect(to.x - half + 2, to.y - half + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      }
      if (preview.push && !preview.push.braced) {
        const target = preview.target || null;
        const from = target ? scene.grid.gridToPixel(target.col, target.row) : null;
        const to = scene.grid.gridToPixel(preview.push.to.col, preview.push.to.row);
        if (from) {
          g.lineStyle(3, UI_HEX.accentText, 0.9);
          g.lineBetween(from.x, from.y, to.x, to.y);
        }
      }
      this.objects.push(g);
    });
    if (!numbers) return;
    const chip = (unit, text, color, dy = 0) => {
      const { x, y } = scene.grid.gridToPixel(unit.col, unit.row);
      const label = presentationText(scene, x, y - half + 6 + dy, text, {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: 3,
      });
      label.setOrigin?.(0.5)?.setDepth?.(UI_DEPTHS.AREA_PREVIEW_CHIP);
      this.objects.push(label);
    };
    for (const v of preview.victims || []) {
      chip(v.unit, v.kills ? 'KO' : v.breaks ? 'BREAKS' : `-${v.damage}`, UI_PALETTE.warn);
      // Threadbind rolls for each foe: its chance at the foot of the tile.
      if (v.hit !== undefined)
        chip(v.unit, `${hitChancePercent(v.hit)}%`, UI_PALETTE.text, TILE_SIZE - 12);
    }
    for (const h of preview.heals || [])
      if (h.amount > 0) chip(h.unit, `+${h.amount}`, UI_PALETTE.good);
    if (preview.push?.crash && preview.push.obstacle)
      chip(preview.push.obstacle, `-${preview.push.damage}`, UI_PALETTE.warn);
  }

  clear() {
    for (const obj of this.objects) obj?.destroy?.();
    this.objects = [];
    this.preview = null;
  }

  destroy() {
    this.clear();
    this.scene = null;
  }
}
