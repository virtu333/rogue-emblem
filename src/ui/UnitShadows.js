// UnitShadows.js — each map unit's ground shadow (rendering only).
//
// Reads every unit's graphic once a frame (position, frame, facing, alpha, visibility), so a
// unit that walks, fades, warps, hides in fog or dies is followed without any of those paths
// knowing, as HpBarDressing does for the bars. Shadow textures are planned by the pure
// unitShadowModel.js and cached per texture frame and facing.
//
// Presentation only: no game state, no RNG. A failure removes every shadow and leaves the
// board as it was.

import { planUnitShadow } from '../art/unitShadowModel.js';

// Above the faction ring (8), below every unit sprite (10+) and HP bar (12).
export const UNIT_SHADOW_DEPTH = 8.5;

export function unitShadowsEnabled() {
  try {
    return new URLSearchParams(globalThis.location?.search || '').get('unitShadows') !== 'off';
  } catch {
    return true;
  }
}

export class UnitShadows {
  constructor(scene) {
    this.scene = scene;
    this.shadows = new Map(); // unit -> Image
    this.failed = false;
    this._update = () => this.update();
    scene.events.on('postupdate', this._update);
    scene.events.once('shutdown', () => this.destroy());
  }

  _textureFor(graphic) {
    const frame = graphic.frame;
    const image = frame?.source?.image;
    if (!frame || !image || typeof document === 'undefined') return null;
    const flip = Boolean(graphic.flipX);
    const key = `unit-shadow:${frame.texture.key}:${frame.name}:${flip ? 1 : 0}`;
    const textures = this.scene.textures;
    if (textures.exists(key)) return key;
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    const plan = planUnitShadow(alpha, w, h, { flipX: flip });
    if (!plan) return null;
    const tex = textures.createCanvas(key, plan.width, plan.height);
    const out = tex.getContext();
    const img = out.createImageData(plan.width, plan.height);
    img.data.set(plan.data);
    out.putImageData(img, 0, 0);
    tex.refresh();
    return key;
  }

  update() {
    if (this.failed || !this.scene) return;
    try {
      const seen = new Set();
      const { scene } = this;
      for (const list of [scene.playerUnits, scene.enemyUnits, scene.npcUnits]) {
        for (const unit of list || []) {
          const g = unit?.graphic;
          if (!g?.scene || !g.frame || g.type !== 'Image') continue;
          seen.add(unit);
          let shadow = this.shadows.get(unit);
          const shown = g.visible && g.alpha > 0.02 && unit.factionIndicator?.visible !== false;
          if (!shown) {
            if (shadow) shadow.setVisible(false);
            continue;
          }
          const key = this._textureFor(g);
          if (!key) continue;
          if (!shadow?.scene) {
            shadow = scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(UNIT_SHADOW_DEPTH);
            this.shadows.set(unit, shadow);
          } else if (shadow.texture.key !== key) shadow.setTexture(key);
          // The sprite's frame drawn at its display size: same pixel grid, same top-left
          // (an atlas frame is trimmed: its cut sits inside the full frame).
          const f = g.frame;
          const sx = g.displayWidth / (f.realWidth || f.cutWidth);
          const sy = g.displayHeight / (f.realHeight || f.cutHeight);
          const trimX = f.trimmed ? f.data.spriteSourceSize.x : 0;
          const trimY = f.trimmed ? f.data.spriteSourceSize.y : 0;
          const offX = g.flipX ? (f.realWidth || f.cutWidth) - trimX - f.cutWidth : trimX;
          const left = g.x - g.displayWidth * g.originX + offX * sx;
          const top = g.y - g.displayHeight * g.originY + trimY * sy;
          shadow.setScale(sx, sy).setPosition(left, top).setAlpha(g.alpha).setVisible(true);
        }
      }
      for (const [unit, shadow] of this.shadows)
        if (!seen.has(unit)) {
          shadow.destroy();
          this.shadows.delete(unit);
        }
    } catch (error) {
      this.failed = true;
      this._clear();
      console.warn('[UnitShadows]', error?.message || error);
    }
  }

  _clear() {
    for (const s of this.shadows.values()) if (s?.scene) s.destroy();
    this.shadows.clear();
  }

  destroy() {
    this.scene?.events?.off?.('postupdate', this._update);
    this._clear();
    this.scene = null;
  }
}

/** Give a battle's units their shadows (once a scene run). */
export function attachUnitShadows(scene) {
  if (!unitShadowsEnabled()) return null;
  if (typeof scene?.events?.on !== 'function' || !scene.add?.image) return null;
  if (scene._unitShadows?.scene) return scene._unitShadows;
  scene._unitShadows = new UnitShadows(scene);
  return scene._unitShadows;
}
