// What the DOM menu tests share on top of fakeDom.js: a scene's event emitter and the
// button a player would press, found by its words.
import { expect } from 'vitest';
import { installFakeDom } from './fakeDom.js';

/** The fake document, plus the frame callbacks menus schedule (never run: nothing is laid out). */
export function installMenuDom(vi) {
  const dom = installFakeDom(vi);
  dom.doc.documentElement ??= dom.doc.createElement('html');
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return dom;
}

export function sceneEvents() {
  const handlers = new Map();
  const listeners = (name) => handlers.get(name) || handlers.set(name, new Set()).get(name);
  return {
    once: (name, fn) => listeners(name).add(fn),
    on: (name, fn) => listeners(name).add(fn),
    off: (name, fn) => listeners(name).delete(fn),
    emit: (name) => [...listeners(name)].forEach((fn) => fn()),
    count: (name) => listeners(name).size,
  };
}

export function buttonNamed(root, label) {
  const found = root.querySelectorAll('button').find((b) => b.textContent === label);
  expect(found, `button "${label}"`).toBeTruthy();
  return found;
}

/** Press a button as a player can: a disabled one does nothing. */
export function press(root, label) {
  const target = buttonNamed(root, label);
  if (!target.disabled) target.click();
}
