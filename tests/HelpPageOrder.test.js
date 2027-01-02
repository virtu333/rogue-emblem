// Help's Input tab: a phone opens on the touch controls, a computer on the gamepad page
// as before.
import { afterEach, describe, expect, it, vi } from 'vitest';

const opened = [];
vi.mock('../src/ui/ReferenceMenu.js', () => ({
  ReferenceMenu: class {
    constructor(scene, title, tabs, entries) {
      opened.push({ tabs, entries });
    }
    destroy() {}
  },
}));

import { HelpOverlay } from '../src/ui/HelpOverlay.js';

afterEach(() => (opened.length = 0));

function inputPages(isMobile) {
  const scene = { registry: { get: () => ({ isMobile }) } };
  const overlay = new HelpOverlay(scene, () => {});
  overlay.show();
  const { tabs, entries } = opened.at(-1);
  return entries(tabs.findIndex((t) => t.label === 'Input')).map((page) => page.name);
}

describe('the Input help tab', () => {
  it('opens on the touch page on a phone, and on the gamepad page on a computer', () => {
    expect(inputPages(true)[0]).toBe('Touch Controls');
    expect(inputPages(false)).toEqual(['Gamepad Controls', 'Keyboard & Mouse']);
  });
});
