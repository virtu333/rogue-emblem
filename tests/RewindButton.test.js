// The rail's Rewind wears Sera's eye: open while a Vision is left, shut and dim with none.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import { installMenuDom } from './helpers/menuDom.js';
import { MobileBattleHUD } from '../src/ui/MobileBattleHUD.js';

beforeEach(() => {
  const { doc } = installMenuDom(vi);
  doc.createElementNS ||= (_ns, tag) => doc.createElement(tag);
});
afterEach(() => vi.unstubAllGlobals());

const rewind = (left) => {
  const hud = Object.create(MobileBattleHUD.prototype);
  hud.scene = { getVisionChargesRemaining: () => left };
  const button = document.createElement('button');
  button.append('Rewind');
  hud.dressRewind(button);
  return button;
};
const eye = (button) => button.children[0].children[0].attributes.class;

describe('Rewind on the rail', () => {
  it('opens its eye while a Vision is left', () => {
    const button = rewind(2);
    expect(eye(button)).toContain('mg-eye');
    expect(eye(button)).not.toContain('mg-eyeShut');
    expect(button.classList.contains('is-spent')).toBe(false);
  });

  it('counts the Visions left beside the eye, and never as part of its name', () => {
    for (const left of [3, 0]) {
      const mark = rewind(left).children[0];
      expect(mark.children[1].textContent).toBe(`×${left}`);
      expect(mark.attributes['aria-hidden']).toBe('true');
    }
  });

  it('shuts it and says so with none, and can still be pressed', () => {
    const button = rewind(0);
    expect(eye(button)).toContain('mg-eyeShut');
    expect(button.classList.contains('is-spent')).toBe(true);
    expect(button.title).toBe('No Vision left');
    expect(button.disabled).toBeFalsy();
  });
});
