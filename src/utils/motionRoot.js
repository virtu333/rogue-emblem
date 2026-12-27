// One switch for menu motion. The game's Reduce motion setting (which starts at the
// device's own preference, utils/SettingsManager) is mirrored onto the page root as
// `html.re-still`, so a stylesheet asks one question: `:where(html.re-still) .x` for a
// still form, `:where(html:not(.re-still)) .x` for a motion. A media query alone sees
// only the device, never the game's switch (tests/StillRootCss.test.js keeps it out).

export const STILL_CLASS = 're-still';

/** The device's own preference: what the setting starts at, and nothing more. */
export function deviceReduceMotion() {
  try {
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

/**
 * Reduce motion, for code: the game's setting whenever there is one, so a player who
 * turned it off is not held still by the device; the device only when there is none.
 */
export function reduceMotionOf(settings) {
  try {
    if (typeof settings?.getReduceMotion === 'function') return Boolean(settings.getReduceMotion());
  } catch {
    /* settings unavailable: the device's preference stands in */
  }
  return deviceReduceMotion();
}

/** `reduceMotionOf` for a scene (or anything with its registry). */
export function sceneReduceMotion(scene) {
  let settings = null;
  try {
    settings = scene?.registry?.get?.('settings');
  } catch {
    /* no registry to read */
  }
  return reduceMotionOf(settings);
}

function rootOf(doc) {
  return doc?.documentElement?.classList ? doc.documentElement : null;
}

/** Mirror one reading of Reduce motion onto the page root. */
export function setStillRoot(still, doc = globalThis.document) {
  rootOf(doc)?.classList.toggle(STILL_CLASS, Boolean(still));
}

/** True while the page root says menus stay still. */
export function isStillRoot(doc = globalThis.document) {
  return Boolean(rootOf(doc)?.classList.contains(STILL_CLASS));
}

let unbindSettings = null;

/**
 * Keep the root in step with the settings: now, on every change (a Settings toggle, a
 * cloud or another tab's save adopted). Binding again replaces the earlier binding.
 */
export function bindStillRoot(settings, doc = globalThis.document) {
  unbindSettings?.();
  unbindSettings = null;
  if (!settings || typeof settings.getReduceMotion !== 'function') return () => {};
  const read = () => setStillRoot(settings.getReduceMotion(), doc);
  read();
  const off = settings.onChange?.(read);
  const unbind = () => {
    if (typeof off === 'function') off();
    if (unbindSettings === unbind) unbindSettings = null;
  };
  unbindSettings = unbind;
  return unbind;
}
