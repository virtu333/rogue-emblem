// The stop screen of a browser tab whose run was continued, ended or deleted in another
// tab (engine/RunSaveOwnership.js). The tab's copy can no longer be saved, so play stops
// and the page reloads: the title then offers the newer save.
import { MenuSurface, element, button } from './MenuSurface.js';
import { hasDOMHost } from '../utils/domUI.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { checkRunOnReturn, onRunSuperseded } from '../engine/RunSaveOwnership.js';

export function runSupersededCopy({ runRemains }) {
  return runRemains
    ? {
        title: 'This run was continued in another tab',
        text: 'This tab has an older copy, so it has stopped. The newer save is safe.',
        action: 'Load the newer save',
      }
    : {
        title: 'This run ended in another tab',
        text: 'This tab has an older copy, so it has stopped.',
        action: 'Back to title',
      };
}

function showNotice(game, result, reload) {
  // The canvas scenes stop; the game's own step runs on, so a controller can press the button.
  for (const scene of game.scene?.getScenes?.(true) || []) scene.scene?.pause?.();
  if (!hasDOMHost()) return reload();
  const copy = runSupersededCopy(result);
  // No scene owns this screen: a scene change still in flight must not take it down.
  const host = { events: { once() {}, off() {} }, registry: game.registry };
  const surface = new MenuSurface(host, copy.title, () => {}, { modal: true });
  surface.header.querySelector('button')?.remove();
  surface.root.classList.add('re-stopped');
  surface.shield.style.zIndex = DOM_UI_DEPTHS.STOPPED;
  surface.root.style.setProperty('--re-z', DOM_UI_DEPTHS.STOPPED);
  const text = element('p', copy.text);
  text.setAttribute('role', 'status');
  surface.body.append(text, button(copy.action, reload, 're-btn re-btn--primary'));
  surface.focusContent();
}

/** Tell the player when a save is refused, and check again whenever they return to the tab. */
export function installRunSupersededNotice(game, { reload = () => window.location.reload() } = {}) {
  onRunSuperseded((result) => showNotice(game, result, reload));
  const check = () => {
    if (document.visibilityState === 'hidden') return;
    for (const scene of game.scene?.getScenes?.(true) || [])
      if (scene.runManager && checkRunOnReturn(scene.runManager)) return;
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
}
