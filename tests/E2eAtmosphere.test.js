import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SETTINGS_KEY,
  atmosphereOffScript,
  e2eAtmospherePlugin,
  withAtmosphereOff,
} from '../tools/e2eAtmosphere.mjs';

const ROOT = join(import.meta.dirname, '..');

// A tiny Storage like the browser's: getItem on the prototype, one instance as
// localStorage, another standing in for sessionStorage.
function browserWindow({ keep = false } = {}) {
  class Storage {
    constructor() {
      this.data = new Map();
    }
    setItem(k, v) {
      this.data.set(k, String(v));
    }
  }
  Storage.prototype.getItem = function (k) {
    return this.data.has(k) ? this.data.get(k) : null;
  };
  const window = { localStorage: new Storage(), sessionStorage: new Storage() };
  if (keep) window.__e2eKeepAtmosphere = true;
  new Function('window', 'Storage', atmosphereOffScript())(window, Storage);
  return window;
}

describe('browser tests read Atmosphere as off (tools/e2eAtmosphere.mjs)', () => {
  it('adds Off only to saved settings that name no Atmosphere', () => {
    expect(JSON.parse(withAtmosphereOff('{"musicVolume":0}'))).toEqual({
      musicVolume: 0,
      atmosphere: 'off',
    });
    expect(withAtmosphereOff('{"atmosphere":"full"}')).toBe('{"atmosphere":"full"}');
    expect(withAtmosphereOff('{"atmosphere":"auto"}')).toBe('{"atmosphere":"auto"}');
    // A first run (nothing saved) and text that is not a settings object stay as read.
    expect(withAtmosphereOff(null)).toBe(null);
    expect(withAtmosphereOff('not json')).toBe('not json');
    expect(withAtmosphereOff('[1]')).toBe('[1]');
    expect(withAtmosphereOff('null')).toBe('null');
  });

  it("changes only the page's settings read and never what is stored", () => {
    const w = browserWindow();
    w.localStorage.setItem(SETTINGS_KEY, '{"hints":false}');
    w.localStorage.setItem('other', '{"hints":false}');
    w.sessionStorage.setItem(SETTINGS_KEY, '{"hints":false}');
    expect(JSON.parse(w.localStorage.getItem(SETTINGS_KEY))).toEqual({
      hints: false,
      atmosphere: 'off',
    });
    expect(w.localStorage.data.get(SETTINGS_KEY)).toBe('{"hints":false}');
    expect(w.localStorage.getItem('other')).toBe('{"hints":false}');
    expect(w.sessionStorage.getItem(SETTINGS_KEY)).toBe('{"hints":false}');
    expect(w.localStorage.getItem('missing')).toBe(null);
  });

  it('leaves a page that opted out alone', () => {
    const w = browserWindow({ keep: true });
    w.localStorage.setItem(SETTINGS_KEY, '{"hints":false}');
    expect(w.localStorage.getItem(SETTINGS_KEY)).toBe('{"hints":false}');
  });

  it('never throws where storage is refused', () => {
    const window = {};
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('SecurityError');
      },
    });
    class Storage {}
    expect(() =>
      new Function('window', 'Storage', atmosphereOffScript())(window, Storage),
    ).not.toThrow();
  });

  it('is served only to the browser tests, never built', () => {
    expect(e2eAtmospherePlugin({}).transformIndexHtml()).toEqual([]);
    const plugin = e2eAtmospherePlugin({ E2E_ATMOSPHERE: 'off' });
    expect(plugin.apply).toBe('serve');
    const [tag] = plugin.transformIndexHtml();
    expect(tag).toMatchObject({ tag: 'script', injectTo: 'head-prepend' });
    expect(tag.children).toBe(atmosphereOffScript());

    const config = readFileSync(join(ROOT, 'playwright.config.js'), 'utf8');
    expect(config).toContain("env: { E2E_ATMOSPHERE: 'off' }");
    expect(readFileSync(join(ROOT, 'vite.config.js'), 'utf8')).toContain('e2eAtmospherePlugin()');
  });

  it('keeps the lighting and weather specs on the game setting', () => {
    for (const spec of ['battlefield-lab', 'battlefield-presentation', 'combat-fx']) {
      const text = readFileSync(join(ROOT, 'tests/e2e', `${spec}.spec.js`), 'utf8');
      expect(text, spec).toContain('test.beforeEach(({ page }) => keepAtmosphere(page));');
    }
  });
});
