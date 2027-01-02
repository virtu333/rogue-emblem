// CampPlateHost.js — the painted camp's DOM host (art: art/keyart/campScene.js). One inert
// canvas that Home Base re-appends on every render: the plates are fetched and painted once and
// kept. Decoration: any failure leaves the box empty and the lords still stand in it.

import { CAMP_PLATES } from '../art/keyart/campPlates.js';
import { CAMP_FROZEN_TIME, CAMP_SIDE, createCampScene } from '../art/keyart/campScene.js';
import { reduceMotionOf } from '../utils/motionRoot.js';

const FRAME_MS = 1000 / 15;
/** A box taller than it is wide may crop this much of the sides; past it, more sky shows. */
const TALL = 1.07;
/** The most the sides are ever cropped: the outer lords stand about 6% in from them. */
const WIDEST = 1.09;

const plateUrl = (name) =>
  `${import.meta.env.BASE_URL}assets/ui/moments/camp/${name}.png?v=${CAMP_PLATES.version}`;

/**
 * The square stage for a box, and how many canvas pixels each painted pixel gets. Where there is
 * room the stage grows until a painted pixel is a whole number of the screen's; else the canvas
 * is drawn larger and shrunk, which keeps the pixels even.
 * @returns {{ side: number, scale: number }} `side` in CSS px
 */
export function campStage(width, height, dpr = 1) {
  const whole = Math.max(1, Math.ceil((width * dpr) / CAMP_SIDE - 1e-6));
  const snapped = (whole * CAMP_SIDE) / dpr;
  if (snapped <= width * WIDEST) return { side: snapped, scale: whole };
  const side = Math.max(width, Math.min(height, width * TALL));
  return { side, scale: Math.max(1, Math.ceil((side * dpr) / CAMP_SIDE - 1e-6)) };
}

export class CampPlateHost {
  /** @param {() => ({ getReduceMotion?: () => boolean } | null | undefined)} getSettings */
  constructor(getSettings = () => null) {
    this.getSettings = getSettings;
    this.el = null;
    this.scene = null;
    this.scale = 1;
    this.raf = 0;
    this.last = -Infinity;
  }

  /** The canvas to append; fetches the plates the first time. */
  element() {
    if (!this.el) {
      this.el = document.createElement('canvas');
      this.el.className = 'mh-camp';
      this.el.setAttribute('aria-hidden', 'true');
      if (typeof globalThis.requestAnimationFrame === 'function') void this._load(this.el);
    }
    return this.el;
  }

  async _load(el) {
    try {
      const plates = {};
      await Promise.all(
        ['ground', 'flames', 'sun'].map(async (name) => {
          const image = new Image();
          image.src = plateUrl(name);
          await image.decode();
          plates[name] = image;
        }),
      );
      if (this.el !== el) return;
      this.scene = createCampScene(plates);
      this.scene.setTop(this.top || 0);
      el.width = el.height = CAMP_SIDE * this.scale;
      this._paint();
      el.classList.add('is-painted');
      this._loop();
    } catch {
      this.scene = null;
    }
  }

  /** The stage's pixel scale, and how much of the painting's top its box cuts off (0 to 1). */
  fit(scale, cutTop) {
    this.top = cutTop * CAMP_SIDE;
    this.scale = scale;
    if (!this.scene) return;
    this.el.width = this.el.height = CAMP_SIDE * scale; // clears it
    this.scene.setTop(this.top);
    this._paint();
  }

  _still() {
    return reduceMotionOf(this.getSettings());
  }

  _paint() {
    const ctx = this.el?.getContext?.('2d');
    if (!ctx || !this.scene) return;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    this.scene.render(ctx, this._still() ? CAMP_FROZEN_TIME : performance.now());
  }

  _loop() {
    this.raf = requestAnimationFrame((now) => {
      if (!this.scene) return;
      this._loop();
      if (now - this.last < FRAME_MS - 1 || !this.el.isConnected || this._still()) return;
      this.last = now;
      this._paint();
    });
  }

  destroy() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.scene = null;
    if (this.el) this.el.width = this.el.height = 0;
    this.el?.remove();
    this.el = null;
  }
}
