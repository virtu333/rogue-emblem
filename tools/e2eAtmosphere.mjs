// Browser tests play with Atmosphere off unless a spec asks otherwise (Dave's call,
// 2026-12-25): the colour grade, lights and weather are drawn every frame by CI's
// software renderer, and turning them off made the browser lanes about 13% faster.
//
// The Playwright config starts the dev server with E2E_ATMOSPHERE=off, and this plugin
// then puts a small script at the top of index.html (dev server only, never a build).
// It changes no stored data: when the page reads its saved settings and they name no
// Atmosphere, it reads them as Off. A spec that set Atmosphere itself keeps its choice;
// a page with no saved settings (a first run) keeps the game's default; a spec that
// tests the lighting and weather opts out with helpers.keepAtmosphere(page)
// (window.__e2eKeepAtmosphere, set by an init script before this one runs).

export const SETTINGS_KEY = 'emblem_rogue_settings';

/** The settings text as the page should read it: Off when it names no Atmosphere. */
export function withAtmosphereOff(text) {
  if (text == null) return text;
  try {
    const saved = JSON.parse(text);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return text;
    if (Object.prototype.hasOwnProperty.call(saved, 'atmosphere')) return text;
    return JSON.stringify({ ...saved, atmosphere: 'off' });
  } catch {
    return text;
  }
}

/** The page script: wraps localStorage.getItem for the settings key only. */
export function atmosphereOffScript() {
  return `(function () {
  try {
    if (window.__e2eKeepAtmosphere) return;
    var store = window.localStorage;
    var read = Storage.prototype.getItem;
    var key = ${JSON.stringify(SETTINGS_KEY)};
    var settle = ${withAtmosphereOff.toString()};
    Storage.prototype.getItem = function (k) {
      var value = read.apply(this, arguments);
      return this === store && k === key ? settle(value) : value;
    };
  } catch (e) {}
})();`;
}

/** Vite plugin: injects the script while serving, when E2E_ATMOSPHERE is 'off'. */
export function e2eAtmospherePlugin(env = process.env) {
  return {
    name: 'e2e-atmosphere-off',
    apply: 'serve',
    transformIndexHtml() {
      if (env.E2E_ATMOSPHERE !== 'off') return [];
      return [{ tag: 'script', children: atmosphereOffScript(), injectTo: 'head-prepend' }];
    },
  };
}
