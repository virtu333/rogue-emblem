// HpBarDressing.js — draws the case, the light and the lost chunk of every map HP bar.
//
// It reads the bars' own rectangles (position, size, alpha, visibility) once a frame, so a
// bar that walks, fades, warps, hides in fog or belongs to a boss card's anchor is followed
// without any of those paths knowing. Three Graphics serve the whole army and are redrawn
// only when something they show changed. Shapes and timing: hpBarModel.js.
//
// Presentation only: no game state, no RNG. Under Reduce motion a lost chunk is not drawn.

import { HP_BAR_STYLE, followTrail, freshTrail, planHpBar } from './hpBarModel.js';

// BattleScene draws the back at 12 and the fill at 13.
const CASE_DEPTH = 11.9;
const LOST_DEPTH = 12.5;
const GLEAM_DEPTH = 13.1;

export class HpBarDressing {
  constructor(scene) {
    this.scene = scene;
    this.trails = new WeakMap(); // hpBar -> trail
    this.signature = null;
    this.layers = null;
    this.failed = false;
    this._update = () => this.update(scene.time?.now ?? 0);
    scene.events.on('postupdate', this._update);
    scene.events.once('shutdown', () => this.destroy());
  }

  _reduced() {
    try {
      return Boolean(this.scene.registry?.get?.('settings')?.getReduceMotion?.());
    } catch {
      return false;
    }
  }

  update(now) {
    if (this.failed || !this.scene) return;
    try {
      const bars = this._collect(now);
      const signature = bars.map((b) => b.key).join('|');
      if (signature === this.signature) return;
      this.signature = signature;
      this._draw(bars);
    } catch (error) {
      this.failed = true; // the plain rectangles stay, as they were before
      this._clearLayers();
      console.warn('[HpBarDressing]', error?.message || error);
    }
  }

  _collect(now) {
    const { scene } = this;
    const reduced = this._reduced();
    const out = [];
    for (const list of [scene.playerUnits, scene.enemyUnits, scene.npcUnits]) {
      for (const unit of list || []) {
        const bar = unit?.hpBar;
        const { bg, fill } = bar || {};
        if (!bg?.scene || !fill?.scene || !(bg.width > 0)) continue;
        const ratio = fill.width / bg.width;
        const followed = followTrail(this.trails.get(bar) || freshTrail(ratio), ratio, now);
        this.trails.set(bar, followed.trail);
        // A boss card's anchor bar is there but fully clear.
        if (!bg.visible || !fill.visible || bg.alpha <= 0.02 || fill.alpha <= 0.02) continue;
        const width = bg.width * bg.scaleX;
        const height = bg.height * bg.scaleY;
        const plan = planHpBar(
          { x: bg.x - width / 2, y: bg.y - height / 2, width, height },
          ratio,
          reduced ? ratio : followed.lostTo,
        );
        const alpha = Math.round(bg.alpha * 20) / 20;
        const key = `${plan.ink[0]},${plan.gleam[0]?.[2] ?? 0},${plan.lost[0]?.[2] ?? 0},${followed.hot ? 1 : 0},${alpha}`;
        out.push({ plan, hot: followed.hot, alpha, key });
      }
    }
    return out;
  }

  _draw(bars) {
    const { add } = this.scene;
    this.layers ||= {
      ink: add.graphics().setDepth(CASE_DEPTH),
      lost: add.graphics().setDepth(LOST_DEPTH),
      gleam: add.graphics().setDepth(GLEAM_DEPTH),
    };
    const { ink, lost, gleam } = this.layers;
    ink.clear();
    lost.clear();
    gleam.clear();
    const paint = (g, rects, color, alpha) => {
      if (!rects.length) return;
      g.fillStyle(color, alpha);
      for (const [x, y, w, h] of rects) g.fillRect(x, y, w, h);
    };
    const s = HP_BAR_STYLE;
    for (const { plan, hot, alpha } of bars) {
      paint(ink, plan.ink, s.ink, s.inkAlpha * alpha);
      paint(lost, plan.lost, hot ? s.lost : s.drain, alpha);
      paint(gleam, plan.gleam, s.gleam, s.gleamAlpha * alpha);
    }
  }

  _clearLayers() {
    for (const g of Object.values(this.layers || {})) if (g?.scene) g.destroy();
    this.layers = null;
  }

  destroy() {
    this.scene?.events?.off?.('postupdate', this._update);
    this._clearLayers();
    this.scene = null;
  }
}

/** Dress a battle's HP bars (once a scene run; a restored board keeps the same dressing). */
export function attachHpBarDressing(scene) {
  if (typeof scene?.events?.on !== 'function' || !scene.add?.graphics) return null;
  if (scene._hpBarDressing?.scene) return scene._hpBarDressing;
  scene._hpBarDressing = new HpBarDressing(scene);
  return scene._hpBarDressing;
}
