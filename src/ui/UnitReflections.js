// UnitReflections — each unit doubled in the water it stands in (rendering only).
//
// Takes the place of UnitShadows on a map whose floor is a mirror. Same cost and the same
// rules: one small texture per sprite frame and facing, one image a unit, read from the
// unit's own graphic after it moved. Each reflection follows a moment late (LAG_MS), as the
// hall's mirrors do: at rest it is still, and on a walk it trails half a step behind.
//
// Presentation only: no game state, no RNG. A failure removes every reflection.
import { planUnitReflection } from '../art/unitReflectionModel.js';

// Over the painted water and the sky wash (2.7), under the light layer (3.5) and the ranges.
export const UNIT_REFLECTION_DEPTH = 2.8;
export const LAG_MS = 130;
const LINEAR = 0; // Phaser.Textures.FilterMode.LINEAR

export class UnitReflections {
  constructor(scene) {
    this.scene = scene;
    this.units = new Map(); // unit -> { image, trail: [{ t, x, y, frame, flip, ... }], sig }
    this.plans = new Map(); // texture key -> { foot, pad }
    this.textureKeys = new Set(); // the textures this battle made
    this.failed = false;
    this._update = (time) => this.update(time);
    scene.events.on('postupdate', this._update);
    scene.events.once('shutdown', () => this.destroy());
  }

  _textureFor(frame, flip) {
    const image = frame?.source?.image;
    if (!image || typeof document === 'undefined') return null;
    const key = `unit-reflection:${frame.texture.key}:${frame.name}:${flip ? 1 : 0}`;
    if (this.scene.textures.exists(key) && this.plans.has(key)) return key;
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
    const plan = planUnitReflection(ctx.getImageData(0, 0, w, h).data, w, h, { flipX: flip });
    if (!plan) return null;
    if (!this.scene.textures.exists(key)) {
      const tex = this.scene.textures.createCanvas(key, plan.width, plan.height);
      const out = tex.getContext();
      const img = out.createImageData(plan.width, plan.height);
      img.data.set(plan.data);
      out.putImageData(img, 0, 0);
      tex.refresh();
      tex.setFilter?.(LINEAR);
      this.textureKeys.add(key);
    }
    this.plans.set(key, {
      foot: plan.foot,
      pad: plan.pad * plan.shrink,
      height: plan.height,
      shrink: plan.shrink,
    });
    return key;
  }

  /** How far below its foot a reflection may fall: to the end of open water. */
  _roomBelow(x, footY) {
    const grid = this.scene.grid;
    const T = 32;
    const col = Math.floor((x - grid.offsetX) / T);
    const row = Math.floor((footY - 2 - grid.offsetY) / T);
    const water = (c, r) => {
      const g = grid.board?.fromDisplay ? grid.board.fromDisplay(c, r) : { col: c, row: r };
      return grid.getTerrainAt?.(g.col, g.row)?.name === 'Floor';
    };
    const cellEnd = grid.offsetY + (row + 1) * T;
    return water(col, row + 1) ? Infinity : Math.max(0, cellEnd - footY);
  }

  update(time) {
    if (this.failed || !this.scene) return;
    try {
      const { scene } = this;
      const seen = new Set();
      const lag = scene.registry?.get?.('settings')?.getReduceMotion?.() ? 0 : LAG_MS;
      for (const list of [scene.playerUnits, scene.enemyUnits, scene.npcUnits])
        for (const unit of list || []) {
          const g = unit?.graphic;
          if (!g?.scene || !g.frame || g.type !== 'Image') continue;
          seen.add(unit);
          let u = this.units.get(unit);
          if (!u) this.units.set(unit, (u = { image: null, trail: [], sig: '' }));
          const shown = g.visible && g.alpha > 0.02 && unit.factionIndicator?.visible !== false;
          if (!shown) {
            u.image?.setVisible(false);
            u.trail.length = 0;
            continue;
          }
          // The trail: what the unit was, until it is old enough to be shown.
          const last = u.trail[u.trail.length - 1];
          const lift = g._fxLift || 0;
          if (
            !last ||
            last.frame !== g.frame ||
            last.flip !== g.flipX ||
            last.x !== g.x ||
            last.y !== g.y ||
            last.alpha !== g.alpha ||
            last.lift !== lift
          )
            u.trail.push({
              t: time,
              frame: g.frame,
              flip: Boolean(g.flipX),
              x: g.x,
              y: g.y,
              alpha: g.alpha,
              lift,
            });
          while (u.trail.length > 1 && u.trail[1].t <= time - lag) u.trail.shift();
          const p = u.trail[0];
          if (u.shown === p && u.image?.visible) continue;
          u.shown = p;
          this._place(u, g, p);
        }
      for (const [unit, u] of this.units)
        if (!seen.has(unit)) {
          u.image?.destroy();
          this.units.delete(unit);
        }
    } catch (error) {
      this.failed = true;
      this._clear();
      console.warn('[UnitReflections]', error?.message || error);
    }
  }

  _place(u, g, p) {
    const f = p.frame;
    const key = this._textureFor(f, p.flip);
    if (!key) {
      u.image?.setVisible(false); // nothing of it is drawn: a critical hit of its own plays
      return;
    }
    const plan = this.plans.get(key);
    if (!u.image?.scene)
      u.image = this.scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(UNIT_REFLECTION_DEPTH);
    else if (u.image.texture.key !== key) u.image.setTexture(key);
    const fullW = f.realWidth || f.cutWidth;
    const fullH = f.realHeight || f.cutHeight;
    const sx = g.displayWidth / fullW;
    const sy = g.displayHeight / fullH;
    const trimX = f.trimmed ? f.data.spriteSourceSize.x : 0;
    const trimY = f.trimmed ? f.data.spriteSourceSize.y : 0;
    const offX = p.flip ? fullW - trimX - f.cutWidth : trimX;
    const footY = p.y + p.lift * 2 - g.displayHeight * g.originY + (trimY + plan.foot + 1) * sy;
    const room = this._roomBelow(p.x, footY) / (sy * plan.shrink);
    u.image
      .setScale(sx * plan.shrink, sy * plan.shrink)
      .setPosition(p.x - g.displayWidth * g.originX + (offX - plan.pad) * sx, footY)
      .setAlpha(p.alpha)
      .setVisible(true);
    if (room < plan.height) u.image.setCrop(0, 0, u.image.width, Math.max(0, Math.floor(room)));
    else if (u.image.isCropped) u.image.setCrop();
  }

  _clear() {
    for (const u of this.units.values()) if (u.image?.scene) u.image.destroy();
    this.units.clear();
  }

  destroy() {
    this.scene?.events?.off?.('postupdate', this._update);
    this._clear();
    // As UnitShadows: the game's texture manager outlives the battle.
    const textures = this.scene?.textures;
    for (const key of this.textureKeys) if (textures?.exists?.(key)) textures.remove(key);
    this.textureKeys.clear();
    this.plans.clear();
    this.scene = null;
  }
}

/** Give a mirror floor's units their reflections (once a scene run). */
export function attachUnitReflections(scene) {
  if (typeof scene?.events?.on !== 'function' || !scene.add?.image) return null;
  if (scene._unitReflections?.scene) return scene._unitReflections;
  scene._unitReflections = new UnitReflections(scene);
  return scene._unitReflections;
}
