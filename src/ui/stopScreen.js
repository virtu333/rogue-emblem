import { MenuSurface } from './MenuSurface.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';

/**
 * A short message over everything with no way past it but its own buttons. No scene owns
 * it: it may open before the game exists, and a scene change must not take it down.
 */
export function openStopScreen(title, { registry = null } = {}) {
  const host = { events: { once() {}, off() {} }, registry };
  const surface = new MenuSurface(host, title, () => {}, { modal: true });
  surface.header.querySelector('button')?.remove();
  surface.root.classList.add('re-stopped');
  surface.shield.style.zIndex = DOM_UI_DEPTHS.STOPPED;
  surface.root.style.setProperty('--re-z', DOM_UI_DEPTHS.STOPPED);
  return surface;
}
