// The stop screen of a browser tab whose run was continued, ended or deleted in another
// tab (engine/RunSaveOwnership.js). The tab's copy can no longer be saved, so play stops
// and the page reloads: the title then offers the newer save.
import { element, button } from './MenuSurface.js';
import { openStopScreen } from './stopScreen.js';
import { hasDOMHost } from '../utils/domUI.js';
import { checkRunOnReturn, onRunSuperseded } from '../engine/RunSaveOwnership.js';

export function runSupersededCopy({ runRemains, beginning = false }) {
  if (beginning)
    return {
      title: 'This save was changed in another tab',
      text: 'This tab is out of date, so no new run was started here. The newer save is safe.',
      action: runRemains ? 'Load the newer save' : 'Back to title',
    };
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
  const surface = openStopScreen(copy.title, { registry: game.registry });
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
