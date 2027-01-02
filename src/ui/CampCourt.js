// CampCourt.js - Home Base's lords as people in the camp (docs/ui-principles.md, 3): the plate
// (CampPlateHost), the starting pair at the fire, the other lords this save has met round
// them, and a dark shape for each one still to meet. A lord is a button that opens their card;
// who stands where comes from homeBaseModel.campView.
import { CampPlateHost, campStage } from './CampPlateHost.js';
import { spriteFigure } from './spriteFigure.js';
import { idleFrameAt, IDLE_FRAMES, tracedKeyFor } from './TracedSprites.js';
import { reduceMotionOf } from '../utils/motionRoot.js';

const TICK_MS = 260;

const spriteOf = (lord) =>
  tracedKeyFor({ name: lord.name, className: lord.class, isLord: true, faction: 'player' });

export class CampCourt {
  /** @param {{ getSettings?: () => object, textures?: object }} [opts] */
  constructor({ getSettings = () => null, textures = null } = {}) {
    this.getSettings = getSettings;
    this.textures = textures;
    this.plate = new CampPlateHost(getSettings);
    this.figures = [];
    this.timer = null;
    this.stage = null;
    this.observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(() => this._fit()) : null;
  }

  /**
   * @param {ReturnType<import('./homeBaseModel.js').campView>} view
   * @param {{ open: string, button: (label: string, action: () => void, pressed: boolean) =>
   *   HTMLButtonElement, onOpen: (name: string) => void, loom?: HTMLElement|null,
   *   woven?: Map<string, string[]> }} opts  `woven`: the lords in that cloth, and its colours,
   *   stitched under their names (anyone in camp can be chosen; not everyone is in the cloth)
   *   `loom`: what stands behind them, once there is one (lastThread/CampLoom.js)
   */
  element(view, { open, button, onOpen, loom = null, woven = new Map() }) {
    const court = document.createElement('div');
    court.className = 'mh-court';
    court.setAttribute('role', 'group');
    court.setAttribute('aria-label', 'Lords in camp');
    // The painting, whole: a square that covers the box. Everyone stands at a place in it.
    const stage = document.createElement('div');
    stage.className = 'mh-stage';
    stage.append(this.plate.element());
    if (loom) stage.append(loom);
    court.append(stage);
    this.stage = stage;
    this.observer?.disconnect();
    this.observer?.observe(court);
    this.figures = [];
    for (const { lord, x, y } of view.unmet) {
      const figure = spriteFigure(spriteOf(lord), { textures: this.textures, look: 'unknown' });
      if (!figure) continue;
      figure.el.classList.add('mh-unmet');
      figure.el.style.setProperty('--x', `${x}%`);
      figure.el.style.setProperty('--y', `${y}%`);
      stage.append(figure.el);
    }
    for (const { lord, role, x, y } of [...view.pair, ...view.spares]) {
      const isOpen = lord.name === open;
      const b = button('', () => onOpen(lord.name), isOpen);
      b.className = role ? 'mh-stand' : 'mh-stand is-spare';
      b.dataset.focus = `lord-${lord.name}`;
      if (role) {
        b.dataset.role = role;
        b.setAttribute('aria-label', `${lord.name}, ${role}`);
      }
      b.style.setProperty('--x', `${x}%`);
      b.style.setProperty('--y', `${y}%`);
      const figure = spriteFigure(spriteOf(lord), {
        textures: this.textures,
        look: role || isOpen ? 'lit' : 'dim',
      });
      if (figure) {
        b.append(figure.el);
        this.figures.push(figure);
      }
      const name = document.createElement('span');
      name.className = 'mh-stand-name';
      name.textContent = lord.name;
      if (woven.has(lord.name)) {
        const [dark, light] = woven.get(lord.name);
        name.classList.add('is-woven');
        name.style.setProperty('--lt-dark', dark);
        name.style.setProperty('--lt-light', light);
        b.setAttribute('aria-label', `${b.getAttribute('aria-label') || lord.name}, in the cloth`);
      }
      b.append(name);
      stage.append(b);
    }
    this._breathe();
    return court;
  }

  /** Size the stage to its box, so the painting's pixels and the sprites' stay even. */
  _fit() {
    const box = this.stage?.parentNode?.getBoundingClientRect?.();
    if (!box?.width || !box.height) return;
    const dpr = globalThis.devicePixelRatio || 1;
    const { side, scale } = campStage(box.width, box.height, dpr);
    this.stage.style.setProperty('--stage', `${side}px`);
    const fitted = `${scale} ${side} ${box.height}`;
    if (fitted === this.fitted) return;
    this.fitted = fitted;
    const cut = this.stage.getBoundingClientRect();
    this.plate.fit(scale, Math.max(0, box.top - cut.top) / side);
  }

  /** The map's idle loop, slowly; still under reduced motion. */
  _breathe() {
    if (this.timer != null || typeof globalThis.requestAnimationFrame !== 'function') return;
    this.timer = setInterval(() => {
      if (reduceMotionOf(this.getSettings()) || globalThis.document?.hidden) return;
      const now = Date.now();
      this.figures.forEach((figure, i) =>
        figure.frame(IDLE_FRAMES.indexOf(idleFrameAt(now, i % IDLE_FRAMES.length))),
      );
    }, TICK_MS);
    this.timer?.unref?.();
  }

  destroy() {
    if (this.timer != null) clearInterval(this.timer);
    this.timer = null;
    this.figures = [];
    this.observer?.disconnect();
    this.stage = null;
    this.fitted = null;
    this.plate.destroy();
  }
}
