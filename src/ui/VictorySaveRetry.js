// VictorySaveRetry — a win the device refused to save. The rewards hold the player behind their
// own Retry, but the victory band, level cards, last words and a place's talk come first: closed
// there, the game went back into the battle without having warned of it. So the save is tried
// again at once, and if that fails too the player is told in the same frame as the band opens.
import { RETRYABLE_SAVE_REASONS } from '../engine/SavePersistenceStatus.js';
import { hasDOMHost } from '../utils/domUI.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { SAVE_RETRY_COPY } from './SaveRetryController.js';

export const VICTORY_SAVE_COPY = Object.freeze({
  title: 'Victory not saved',
  later: 'Keep playing saves again at the next step.',
});

const refused = (result) => RETRYABLE_SAVE_REASONS.includes(result?.reason);

/** The device refused this victory save, and there is a page to tell the player on. */
export const mustSettleVictorySave = (result) => refused(result) && hasDOMHost();

/**
 * Settle a refused victory save: one quiet try, then Retry or Keep playing until it lands or
 * the player goes on. Any other result (saved, no slot, another tab's run) is left as it is.
 * @param {Phaser.Scene} scene
 * @param {{ ok: boolean, reason?: string }} result  the victory's own save
 * @param {() => object} save  writes the same won run again
 * @returns {Promise<{ ok: boolean, reason?: string }>} the last result
 */
export async function settleVictorySave(scene, result, save) {
  if (!mustSettleVictorySave(result)) return result;
  let last = save();
  for (let tries = 1; refused(last); tries++) {
    if (!(await askRetry(scene, last.reason, tries))) return last;
    last = save();
  }
  return last;
}

/** True for Retry; false for Keep playing, or when the battle closes under it. */
function askRetry(scene, reason, tries) {
  return new Promise((resolve) => {
    const done = (retry) => {
      scene.events?.off?.('shutdown', closed);
      menu.destroy();
      resolve(retry);
    };
    const closed = () => done(false);
    // Back never answers it: the player picks one.
    const menu = new MenuSurface(scene, VICTORY_SAVE_COPY.title, () => menu.focusContent(), {
      modal: true,
    });
    menu.root.dataset.victorySave = 'refused';
    menu.root.style.maxWidth = 'min(92vw, 420px)';
    menu.header.querySelector('button')?.remove();
    const lines = [
      SAVE_RETRY_COPY[reason] || SAVE_RETRY_COPY.write_error,
      ...SAVE_RETRY_COPY.risk,
      ...(reason === 'quota' ? [SAVE_RETRY_COPY.free] : []),
      VICTORY_SAVE_COPY.later,
      ...(tries > 1 ? [`Still not saved. Tries: ${tries - 1}`] : []),
    ];
    for (const line of lines) menu.body.append(element('p', line));
    menu.body.append(
      button('Retry', () => done(true), 're-btn re-btn--primary'),
      button('Keep playing', () => done(false)),
    );
    scene.events?.once?.('shutdown', closed);
    menu.focusContent();
  });
}
