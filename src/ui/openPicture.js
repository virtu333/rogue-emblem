// openPicture — getting a living picture (ui/LivingPicture.js) on the screen in time, or not at
// all (docs/specs/living-pictures.md, "Never a condition"). Small and always loaded, so that
// the wait for a picture's own code is under the deadline too.

import { ForegroundClock } from '../utils/foregroundClock.js';

/** How long a scene waits for its picture before it goes on without one. */
export const PICTURE_WAIT_MS = 2500;

/**
 * A picture whose first frame is on the screen, or null. One deadline covers everything it
 * takes: its code, its plates and that frame. What comes later is thrown away unseen. (Time
 * the player spends in another app is not counted: nobody is waiting then.)
 * @param {() => Promise<object>} load  its module
 * @param {(module: object) => import('./LivingPicture.js').LivingPicture | null} make  null:
 *   its scene has moved on
 */
export async function openPictureInTime(load, make) {
  const clock = new ForegroundClock();
  let late = false;
  let picture = null;
  const opening = (async () => {
    const module = await load();
    if (late) return null;
    picture = make(module);
    return (await picture?.open()) ? picture : null;
  })().catch(() => null);
  let opened = null;
  try {
    opened = await Promise.race([opening, clock.wait(PICTURE_WAIT_MS).then(() => null)]);
    return opened;
  } finally {
    late = true;
    clock.destroy();
    if (!opened) picture?.destroy();
  }
}
