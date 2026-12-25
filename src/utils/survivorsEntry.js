// survivorsEntry.js — whether Home Base offers Darkest Before Dawn, the survivors mode
// (docs/specs/survivors-mode.md). Web only: the live site, the dev server and deploy previews
// show it; the iOS and Android apps never do (Dave has not decided how it should come to
// mobile, 2026-12-25). The apps build from the same main as the website, so the test is made
// at run time: the Capacitor bridge, and the origin the app shell serves the game from
// (`capacitor://localhost` on iOS, `https://localhost` on Android) in case the bridge is late.
import { nativeCapacitor } from './nativeSaveMirror.js';

/** True when this page is the app shell's, by its origin alone. */
export function appShellOrigin(loc = globalThis.location) {
  if (!loc) return false;
  if (loc.protocol === 'capacitor:') return true;
  return loc.protocol === 'https:' && loc.hostname === 'localhost' && !loc.port;
}

export function survivorsEntryShown({
  native = nativeCapacitor(),
  location = globalThis.location,
} = {}) {
  return !native && !appShellOrigin(location);
}
