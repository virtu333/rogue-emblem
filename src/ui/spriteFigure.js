// spriteFigure.js - a map sprite standing in a menu: one small canvas cut from the sprite
// atlas (TracedSprites), so Home Base shows its lords as the battlefield does, in the outfit
// they wear. Drawn at three times the sprite's own pixels and shrunk by CSS, which keeps the
// pixels' edges at any size. Decoration: a sprite that can't be read leaves an empty box.
import { IDLE_FRAMES, TRACED_MANIFEST } from './TracedSprites.js';

const SCALE = 3;
const pages = new Map(); // page index -> { image, ready, waiting: [] }

/** The atlas page the game already loaded, else the file. */
function pageImage(index, textures, then) {
  const loaded = textures?.exists?.(`traced-page-${index}`)
    ? textures.get(`traced-page-${index}`)?.source?.[0]?.image
    : null;
  if (loaded?.width) return then(loaded);
  if (typeof Image !== 'function') return undefined;
  let page = pages.get(index);
  if (!page) {
    page = { image: new Image(), ready: false, waiting: [] };
    pages.set(index, page);
    page.image.onload = () => {
      page.ready = true;
      for (const draw of page.waiting.splice(0)) draw(page.image);
    };
    page.image.onerror = () => pages.delete(index);
    page.image.src = `${import.meta.env.BASE_URL}assets/sprites/traced/${TRACED_MANIFEST.pages[index]}`;
  }
  if (page.ready) then(page.image);
  else page.waiting.push(then);
  return undefined;
}

/**
 * @param {string} key a TracedSprites manifest key
 * @param {{ textures?: object, look?: 'lit'|'dim'|'unknown' }} [opts] `dim` stands back from the
 *   firelight; `unknown` is a black shape with a thin violet edge
 * @returns {{ el: HTMLCanvasElement, frame: (index: number) => void }|null} CSS sizes the canvas
 *   through `--fig`, the width of the sprite's whole square
 */
export function spriteFigure(key, { textures = null, look = 'lit' } = {}) {
  const e = TRACED_MANIFEST.sprites[key];
  if (!e) return null;
  const el = document.createElement('canvas');
  el.className = 're-figure';
  el.setAttribute('aria-hidden', 'true');
  const pad = look === 'unknown' ? 1 : 0; // the edge line
  el.width = (e.w + pad * 2) * SCALE;
  el.height = (e.h + pad * 2) * SCALE;
  el.style.setProperty('--fig-w', String((e.w + pad * 2) / e.size));
  el.style.setProperty('--fig-h', String((e.h + pad * 2) / e.size));
  // The square's middle is the body's middle; a long blade pulls the cut frame off it.
  el.style.setProperty('--fig-x', String((e.ox + e.w / 2 - e.size / 2) / e.size));
  const ctx = el.getContext?.('2d');
  let image = null;
  let shown = 0;
  const put = (dx, dy) =>
    ctx.drawImage(
      image,
      e.x + shown * e.step,
      e.y,
      e.w,
      e.h,
      (pad + dx) * SCALE,
      (pad + dy) * SCALE,
      e.w * SCALE,
      e.h * SCALE,
    );
  const tint = (color) => {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, el.width, el.height);
    ctx.globalCompositeOperation = 'source-over';
  };
  const draw = () => {
    if (!ctx || !image) return;
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, el.width, el.height);
      if (look === 'unknown') {
        for (const [dx, dy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ])
          put(dx, dy);
        tint('#5b4a78');
        // the shape itself, black over its own edge
        const mask = document.createElement('canvas');
        mask.width = el.width;
        mask.height = el.height;
        const m = mask.getContext('2d');
        m.imageSmoothingEnabled = false;
        m.drawImage(image, e.x, e.y, e.w, e.h, SCALE, SCALE, e.w * SCALE, e.h * SCALE);
        m.globalCompositeOperation = 'source-in';
        m.fillStyle = '#050409';
        m.fillRect(0, 0, el.width, el.height);
        ctx.drawImage(mask, 0, 0);
      } else {
        put(0, 0);
        if (look === 'dim') tint('rgba(14, 12, 20, 0.34)');
      }
    } catch {
      /* decoration */
    }
  };
  pageImage(e.page, textures, (loaded) => {
    image = loaded;
    draw();
  });
  return {
    el,
    frame(index) {
      const next = ((index % IDLE_FRAMES.length) + IDLE_FRAMES.length) % IDLE_FRAMES.length;
      if (look === 'unknown' || next === shown) return;
      shown = next;
      draw();
    },
  };
}
