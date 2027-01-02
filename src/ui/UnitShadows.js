// UnitShadows.js — each map unit's ground shadow (rendering only).
//
// Reads every unit's graphic once a frame (position, frame, facing, alpha, visibility), so a
// unit that walks, fades, warps, hides in fog or dies is followed without any of those paths
// knowing, as HpBarDressing does for the bars. A unit drawn above its place (a leaping weapon
// art) says how high in `graphic._fxLift`: its shadow stays on the ground, thinner. Shadow
// textures are planned by the pure unitShadowModel.js, cached per texture frame and facing, and
// freed when the battle ends.
//
// Presentation only: no game state, no RNG. A failure removes every shadow and leaves the
// board as it was.

import { planUnitShadow } from '../art/unitShadowModel.js';

// Above the faction ring (8), below every unit sprite (10+) and HP bar (12).
export const UNIT_SHADOW_DEPTH = 8.5;
// A shadow thins as its unit rises: by this share at most, once it is this many pixels up.
const LIFT_THINS = 0.45;
const LIFT_FULL = 40;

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
    this.signatures = new Map(); // unit -> what its shadow last showed
    this.textureKeys = new Set(); // the textures this battle made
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
    this.textureKeys.add(key);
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
          // Most frames nothing moved: skip the texture lookup and every setter.
          const f = g.frame;
          const lift = g._fxLift || 0;
          const sig = `${f.texture.key}|${f.name}|${g.flipX ? 1 : 0}|${g.x}|${g.y}|${g.displayWidth}|${g.displayHeight}|${g.alpha}|${lift}`;
          if (shadow?.scene && shadow.visible && this.signatures.get(unit) === sig) continue;
          const key = this._textureFor(g);
          if (!key) {
            // Nothing of it is drawn (a critical hit of its own plays): no shadow stands either.
            shadow?.setVisible(false);
            continue;
          }
          if (!shadow?.scene) {
            shadow = scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(UNIT_SHADOW_DEPTH);
            this.shadows.set(unit, shadow);
          } else if (shadow.texture.key !== key) shadow.setTexture(key);
          // The sprite's frame drawn at its display size: same pixel grid, same top-left
          // (an atlas frame is trimmed: its cut sits inside the full frame).
          const fullW = f.realWidth || f.cutWidth;
          const fullH = f.realHeight || f.cutHeight;
          const sx = g.displayWidth / fullW;
          const sy = g.displayHeight / fullH;
          const trimX = f.trimmed ? f.data.spriteSourceSize.x : 0;
          const trimY = f.trimmed ? f.data.spriteSourceSize.y : 0;
          const offX = g.flipX ? fullW - trimX - f.cutWidth : trimX;
          shadow
            .setScale(sx, sy)
            .setPosition(
              g.x - g.displayWidth * g.originX + offX * sx,
              g.y + lift - g.displayHeight * g.originY + trimY * sy,
            )
            .setAlpha(g.alpha * (1 - LIFT_THINS * Math.min(1, lift / LIFT_FULL)))
            .setVisible(true);
          this.signatures.set(unit, sig);
        }
      }
      for (const [unit, shadow] of this.shadows)
        if (!seen.has(unit)) {
          shadow.destroy();
          this.shadows.delete(unit);
          this.signatures.delete(unit);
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
    this.signatures.clear();
  }

  destroy() {
    this.scene?.events?.off?.('postupdate', this._update);
    this._clear();
    // The texture manager is the game's, not the scene's: what stays there is never freed.
    const textures = this.scene?.textures;
    for (const key of this.textureKeys) if (textures?.exists?.(key)) textures.remove(key);
    this.textureKeys.clear();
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
