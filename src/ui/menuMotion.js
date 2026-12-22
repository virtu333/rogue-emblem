// A menu's opening moment (menuMotion.css). While `.is-entering` is on its root, the rows it
// drew arrive one after another; a list drawn again afterwards (a tap that re-renders) appears
// at once. A menu that replaces another in the same moment (the arena's next step, a sheet
// that rebuilds) is `.is-swapping`: it skips the fade, so the scene behind never flashes
// through between them. The classes only time the motion: under Reduce motion the stylesheet
// draws none whether or not they are there.

export const MENU_ENTRY_MS = 600;
// A menu that opens this soon after another closed is taken to replace it.
export const MENU_SWAP_MS = 150;

const clock = () => globalThis.performance?.now?.() ?? Date.now();
let lastClosedAt = -Infinity;

/** For tests: forget the last close. */
export function resetMenuMotion() {
  lastClosedAt = -Infinity;
}

/**
 * Mark `root` (and `also`, e.g. its modal shield) as opening for `ms`. Returns `release`,
 * which a menu calls as it closes: it ends the opening early and notes the close, so a menu
 * opened straight after it is a swap.
 */
export function markMenuEntering(root, { ms = MENU_ENTRY_MS, also = [] } = {}) {
  if (!root?.classList) return () => {};
  const swapping = clock() - lastClosedAt < MENU_SWAP_MS;
  root.classList.add('is-entering');
  if (swapping) for (const n of [root, ...also]) n?.classList?.add('is-swapping');
  let timer = null;
  const end = () => {
    if (timer != null) globalThis.clearTimeout?.(timer);
    timer = null;
    root.classList.remove('is-entering');
  };
  timer = globalThis.setTimeout?.(end, ms) ?? null;
  let released = false;
  return () => {
    end();
    if (released) return;
    released = true;
    lastClosedAt = clock();
  };
}
