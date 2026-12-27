// The phone apps keep a backup of every save outside the web view (utils/nativeSaveMirror.js).
// When it can't be read at launch, this asks before anything loads: playing on would make
// what the device has now the newest copy, and an older save would win for good.
import { element, button } from './MenuSurface.js';
import { openStopScreen } from './stopScreen.js';
import { hasDOMHost } from '../utils/domUI.js';

export const BACKUP_UNREADABLE_COPY = Object.freeze({
  title: 'Save backup not read',
  first: 'The game could not read the backup of your saves on this device.',
  again: 'Still not readable. Closing the app and opening it again may help.',
  risk: 'Try again first. If you play on, your saves may be missing or older, and playing one replaces its backup.',
  retry: 'Try again',
  proceed: 'Play on without it',
});

/** Resolves 'retry' or 'continue'. */
export function askAboutUnreadableBackup({ attempt }) {
  // Nothing to ask with: the game must still open.
  if (!hasDOMHost()) return Promise.resolve('continue');
  const copy = BACKUP_UNREADABLE_COPY;
  return new Promise((resolve) => {
    // The page keeps the game's wrapper hidden until it boots.
    const wrapper = document.getElementById('game-wrapper');
    const display = wrapper.style.display;
    wrapper.style.display = 'flex';
    const surface = openStopScreen(copy.title);
    const answer = (value) => () => {
      surface.destroy();
      wrapper.style.display = display;
      resolve(value);
    };
    const status = element('p', attempt > 1 ? copy.again : copy.first);
    status.setAttribute('role', 'status');
    surface.body.append(
      status,
      element('p', copy.risk),
      button(copy.retry, answer('retry'), 're-btn re-btn--primary'),
      button(copy.proceed, answer('continue')),
    );
    surface.focusContent();
  });
}
