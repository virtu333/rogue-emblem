// HpBarDressing.js — draws the case, the light, the lost chunk and the healed part of every
// map HP bar. While a heal's target is being chosen, each one's bar shows what it would get.
//
// It reads the bars' own rectangles (position, size, alpha, visibility) once a frame, so a
// bar that walks, fades, warps, hides in fog or belongs to a boss card's anchor is followed
// without any of those paths knowing. Three Graphics serve the whole army and are redrawn
// only when something they show changed. Shapes and timing: hpBarModel.js.
//
// Presentation only: no game state, no RNG. Under Reduce motion a lost chunk or a healed part
// is not drawn; a planned heal, which stands still, is.

import {
  HP_BAR_STYLE,
  followGain,
  followTrail,
  freshGain,
  freshTrail,
  planHpBar,
} from './hpBarModel.js';
import { sceneHealPreview } from './healTargetPreview.js';

// BattleScene draws the back at 12 and the fill at 13.
const CASE_DEPTH = 11.9;
const LOST_DEPTH = 12.5;
const GAIN_DEPTH = 13.05;
const GLEAM_DEPTH = 13.1;

export class HpBarDressing {
  constructor(scene) {
    this.scene = scene;
    this.trails = new WeakMap(); // hpBar -> trail
    this.gains = new WeakMap(); // hpBar -> gain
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

  /** The ratio a planned heal would bring this unit to, or null when none is planned. */
  _plannedHeal(unit) {
    const { scene } = this;
    if (scene.battleState !== 'SELECTING_HEAL_TARGET' || !scene.healTargets?.includes(unit))
      return null;
    const preview = sceneHealPreview(scene, unit);
    return preview?.amount > 0 ? preview.to / preview.max : null;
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
        const healed = followGain(this.gains.get(bar) || freshGain(ratio), ratio, now);
        this.gains.set(bar, healed.gain);
        // A boss card's anchor bar is there but fully clear.
        if (!bg.visible || !fill.visible || bg.alpha <= 0.02 || fill.alpha <= 0.02) continue;
        const width = bg.width * bg.scaleX;
        const height = bg.height * bg.scaleY;
        const plan = planHpBar(
          { x: bg.x - width / 2, y: bg.y - height / 2, width, height },
          ratio,
          reduced ? ratio : followed.lostTo,
          {
            gainFrom: reduced ? ratio : healed.gainFrom,
            healTo: this._plannedHeal(unit) ?? ratio,
          },
        );
        const alpha = Math.round(bg.alpha * 20) / 20;
        const key = `${plan.ink[0]},${plan.gleam[0]?.[2] ?? 0},${plan.lost[0]?.[2] ?? 0},${plan.gain.flat()},${followed.hot ? 1 : 0},${alpha}`;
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
      gain: add.graphics().setDepth(GAIN_DEPTH),
    };
    const { ink, lost, gleam, gain } = this.layers;
    ink.clear();
    lost.clear();
    gleam.clear();
    gain.clear();
    const paint = (g, rects, color, alpha) => {
      if (!rects.length) return;
      g.fillStyle(color, alpha);
      for (const [x, y, w, h] of rects) g.fillRect(x, y, w, h);
    };
    const s = HP_BAR_STYLE;
    for (const { plan, hot, alpha } of bars) {
      paint(ink, plan.ink, s.ink, s.inkAlpha * alpha);
      paint(lost, plan.lost, hot ? s.lost : s.drain, alpha);
      paint(gain, plan.gain, s.gain, alpha);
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
