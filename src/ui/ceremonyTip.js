// ceremonyTip — one small tooltip shown while a ceremony band is up. It points at the thing
// it explains when that is on screen (the rail's weapon uses count), else it sits just under
// the band. Presentation only: it takes no input and leaves with its band.

import { ceremonyHost, el } from './ceremonyDom.js';

const GAP = 9;
const EDGE = 8;
const ARROW_INSET = 14;
const SNAP = 12; // This close to the panel's edge it lines up with the panel's own text.

const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));

/**
 * Where the tooltip goes, in page pixels. `anchor` is what it points at and `bounds` the
 * panel it must stay inside; with no anchor it centres under `band` and has no arrow.
 */
export function ceremonyTipPlacement({ anchor = null, bounds = null, band, width }) {
  if (!anchor) {
    return { left: Math.round((band.left + band.right - width) / 2), top: band.bottom + GAP };
  }
  const centre = (anchor.left + anchor.right) / 2;
  const min = bounds.left + EDGE;
  const free = clamp(centre - width / 2, min, bounds.right - EDGE - width);
  const left = Math.round(free - min < SNAP ? min : free);
  return {
    left,
    top: anchor.bottom + GAP,
    arrow: Math.round(clamp(centre - left, ARROW_INSET, width - ARROW_INSET)),
  };
}

function visibleRect(node) {
  const rect = node?.getBoundingClientRect?.();
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
}

/** A wrapped line leaves its box as wide as it may be; draw it in to the text. */
function hugText(tip) {
  tip.style.width = '';
  const range = document.createRange?.();
  if (!range) return;
  range.selectNodeContents(tip);
  const slack = tip.clientWidth - range.getBoundingClientRect().width;
  const style = getComputedStyle(tip);
  const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const width = tip.getBoundingClientRect().width - (slack - padding);
  tip.style.width = `${Math.ceil(width) + 1}px`;
}

/**
 * Show `text` as a tooltip while `layer` (a CeremonyLayer holding a `.ce-band`) is up.
 * `anchor` is a selector, read again at each placement: the rail redraws its lines.
 * @returns {{ leave: () => void } | null}
 */
export function mountCeremonyTip(layer, text, { anchor = null, within = null } = {}) {
  const host = ceremonyHost();
  if (!text || !host || layer.destroyed) return null;
  const tip = el('div', 're-info-tip ce-tip', text);
  tip.setAttribute('role', 'status');
  tip.style.zIndex = layer.root.style.zIndex;
  host.append(tip);
  const place = () => {
    const target = anchor ? document.querySelector(anchor) : null;
    const anchorRect = visibleRect(target);
    const bounds = anchorRect && visibleRect(within ? target.closest(within) : host);
    const panel = bounds || visibleRect(layer.root);
    const band = layer.root.querySelector('.ce-band')?.getBoundingClientRect?.();
    if (!panel || !band) return;
    tip.style.maxWidth = `${Math.round(panel.width - EDGE * 2)}px`;
    hugText(tip);
    const spot = ceremonyTipPlacement({
      anchor: bounds ? anchorRect : null,
      bounds,
      band,
      width: tip.getBoundingClientRect().width,
    });
    tip.classList.toggle('has-anchor', spot.arrow != null);
    tip.style.left = `${spot.left}px`;
    tip.style.top = `${Math.round(spot.top)}px`;
    tip.style.setProperty('--ce-tip-arrow', `${spot.arrow ?? 0}px`);
  };
  layer.addFitter(place);
  layer.onDestroy(() => tip.remove());
  return { leave: () => tip.classList.add('is-leaving') };
}
