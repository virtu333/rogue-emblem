// CampCourt.js - Home Base's lords as people in the camp (docs/ui-principles.md, 3): the plate
// (CampPlateHost), the starting pair at the fire, the other lords this save has met round
// them, and a dark shape for each one still to meet. A lord is a button that opens their card;
// who stands where comes from homeBaseModel.campView.
import { CampPlateHost } from './CampPlateHost.js';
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
    const plate = this.plate.element();
    if (plate) court.append(plate);
    if (loom) court.append(loom);
    this.figures = [];
    for (const { lord, x, y } of view.unmet) {
      const figure = spriteFigure(spriteOf(lord), { textures: this.textures, look: 'unknown' });
      if (!figure) continue;
      figure.el.classList.add('mh-unmet');
      figure.el.style.setProperty('--x', `${x}%`);
      figure.el.style.setProperty('--y', `${y}%`);
      court.append(figure.el);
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
      court.append(b);
    }
    this._breathe();
    return court;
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
    this.plate.destroy();
  }
}
