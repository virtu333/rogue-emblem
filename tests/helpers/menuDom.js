// The page and the scene a DOM menu opens on, for unit tests: the fake DOM plus what the
// menus read from it, a scene with real event emitters, and the ways a player presses.
import { installFakeDom } from './fakeDom.js';

/** installFakeDom plus documentElement and matchMedia (a sideways screen, motion allowed). */
export function installMenuDom(vi) {
  const dom = installFakeDom(vi);
  dom.doc.documentElement = dom.doc.createElement('html');
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  // Frames only fit text and scroll here, and nothing has a size: none ever comes.
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return dom;
}

/** A small EventEmitter with Phaser's on/once/off/emit(context) shape. */
export function makeEmitter() {
  const listeners = [];
  return {
    on(name, fn, context) {
      listeners.push({ name, fn, context });
      return this;
    },
    once(name, fn, context) {
      listeners.push({ name, fn, context, once: true });
      return this;
    },
    off(name, fn) {
      for (let i = listeners.length - 1; i >= 0; i--)
        if (listeners[i].name === name && (!fn || listeners[i].fn === fn)) listeners.splice(i, 1);
      return this;
    },
    emit(name, ...args) {
      for (const entry of listeners.filter((l) => l.name === name)) {
        if (entry.once) listeners.splice(listeners.indexOf(entry), 1);
        entry.fn.apply(entry.context, args);
      }
      return true;
    },
    count: (name) => listeners.filter((l) => l.name === name).length,
  };
}

/** A scene a menu can open on. `registry` is a plain object of values. */
export function menuScene({ registry = {}, ...extra } = {}) {
  return {
    events: makeEmitter(),
    game: { events: makeEmitter() },
    textures: { exists: () => false },
    registry: { get: (key) => registry[key] ?? null },
    ...extra,
  };
}

/** A button's own name: a pause tile's name line, else all its text. */
export const nameOf = (el) => (el.querySelector('.mp-tile-name') || el).textContent;

export const buttonNames = (root) => root.querySelectorAll('button').map(nameOf);

export function buttonNamed(root, name) {
  return (
    root
      .querySelectorAll('button')
      .find((b) => nameOf(b) === name || b.getAttribute('aria-label') === name) || null
  );
}

/** Press a button by its name, as a tap does: a disabled one does nothing; throws when the menu does not offer it. */
export function press(root, name) {
  const target = buttonNamed(root, name);
  if (!target) throw new Error(`No button "${name}" among: ${buttonNames(root).join(' | ')}`);
  if (target.disabled) return target;
  target.focus();
  target.click();
  return target;
}

/** The settings a scene's registry holds, kept in `state` (SettingsManager's getters). */
export function fakeSettings(initial = {}) {
  const state = { music: 0.5, sfx: 0.5, reduced: false, ...initial };
  return {
    state,
    getMusicVolume: () => state.music,
    setMusicVolume: (v) => (state.music = v),
    getSFXVolume: () => state.sfx,
    setSFXVolume: (v) => (state.sfx = v),
    getReduceMotion: () => state.reduced,
    setReduceMotion: (v) => (state.reduced = v),
    getEffectsQuality: () => state.quality || 'high',
    setEffectsQuality: (v) => (state.quality = v),
    getBattleSpeed: () => state.speed || 'normal',
    setBattleSpeed: (v) => (state.speed = v),
    getAtmosphere: () => state.atmosphere || 'full',
    setAtmosphere: (v) => (state.atmosphere = v),
    getSharpBattles: () => state.sharp !== false,
    setSharpBattles: (v) => (state.sharp = v),
  };
}
