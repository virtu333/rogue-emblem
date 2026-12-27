// Leaving the route map for the title when the save that should keep it was refused: the
// battle's rule (SaveRetryController's exit), so nothing is lost without the player's word.
import { SAVE_SUPERSEDED } from '../engine/RunSaveOwnership.js';
import { reportAsyncError } from '../utils/errorReporter.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { SAVE_RETRY_COPY } from './SaveRetryController.js';

export const MAP_EXIT_COPY = Object.freeze({
  risk: ['Your latest progress is not saved.', 'Exit now and it is lost.'],
});

/**
 * Whether the route map may be left. `save()` writes the run and returns its result
 * ({ ok, reason }); a refusal asks, with Retry (leaves once the save lands), Exit anyway and
 * Stay. A route with no slot has nothing to keep. A slot that belongs to another tab now
 * (SAVE_SUPERSEDED) is never left from here: that refusal brings its own screen.
 * @returns {Promise<boolean>}
 */
export async function mayLeaveMap(scene, save) {
  for (let tries = 0; ; tries++) {
    const result = attempt(save);
    if (result?.ok || result?.reason === 'missing_slot') return true;
    if (result?.reason === SAVE_SUPERSEDED) return false;
    const choice = await askToLeave(scene, result?.reason, tries);
    if (choice !== 'retry') return choice === 'exit';
  }
}

/** A save that throws before it reaches storage is as unsaved as a refused one. */
function attempt(save) {
  try {
    return save();
  } catch (err) {
    reportAsyncError('NodeMap-exit-save', err);
    return { ok: false, reason: 'write_error' };
  }
}

function askToLeave(scene, reason, tries) {
  return new Promise((resolve) => {
    const surface = new MenuSurface(scene, SAVE_RETRY_COPY.exitTitle, () => choose('stay'), {
      modal: true,
    });
    const shutdown = () => choose('stay');
    const choose = (choice) => {
      scene.events?.off?.('shutdown', shutdown);
      surface.destroy();
      resolve(choice);
    };
    scene.events?.once?.('shutdown', shutdown);
    surface.root.dataset.mapExit = 'unsaved';
    surface.root.style.maxWidth = 'min(92vw, 420px)';
    surface.header.querySelector('button')?.remove();
    const lines = [
      SAVE_RETRY_COPY[reason] || SAVE_RETRY_COPY.write_error,
      ...MAP_EXIT_COPY.risk,
      ...(reason === 'quota' ? [SAVE_RETRY_COPY.free] : []),
      ...(tries ? [`Still not saved. Tries: ${tries}`] : []),
    ];
    for (const line of lines) surface.body.append(element('p', line));
    surface.body.append(
      button('Retry', () => choose('retry'), 're-btn re-btn--primary'),
      button('Exit anyway', () => choose('exit')),
      button('Stay', () => choose('stay')),
    );
    surface.focusContent();
  });
}
