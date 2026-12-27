// Leaving the route map when the save is refused (src/ui/MapExitSave.js): only a save that
// landed, or the player's own word, lets the map go.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_SUPERSEDED } from '../src/engine/RunSaveOwnership.js';
import { mayLeaveMap } from '../src/ui/MapExitSave.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { buttonNames, installMenuDom, menuScene, press } from './helpers/menuDom.js';

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

const dialog = () => dom.host.querySelector('.re-live-menu');
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const quota = { ok: false, reason: 'quota', isQuotaError: true };

describe('leaving the route map', () => {
  it.each([
    ['a save that landed', { ok: true }, true],
    ['a route with no slot to save to', { ok: false, reason: 'missing_slot' }, true],
    ['a slot another tab has taken over', { ok: false, reason: SAVE_SUPERSEDED }, false],
  ])('asks nothing for %s', async (_, result, leaves) => {
    expect(await mayLeaveMap(menuScene(), () => result)).toBe(leaves);
    expect(dialog()).toBeFalsy();
  });

  it('asks when the save was refused; Stay keeps the player on the map', async () => {
    const left = mayLeaveMap(menuScene(), () => quota);
    await settle();
    expect(buttonNames(dialog())).toEqual(['Retry', 'Exit anyway', 'Stay']);
    expect(dialog().textContent).toContain('storage is full');
    press(dialog(), 'Stay');
    expect(await left).toBe(false);
    expect(dialog()).toBeFalsy();
    expect(activeInputOwner()).toBe(null);
  });

  it('leaves unsaved only on Exit anyway, and Back is never that', async () => {
    const back = mayLeaveMap(menuScene(), () => quota);
    await settle();
    dispatchInputAction(InputAction.CANCEL);
    expect(await back).toBe(false);

    const exit = mayLeaveMap(menuScene(), () => ({ ok: false, reason: 'write_error' }));
    await settle();
    press(dialog(), 'Exit anyway');
    expect(await exit).toBe(true);
  });

  it('Retry saves again and leaves once the save lands', async () => {
    const results = [quota, quota, { ok: true }];
    const save = vi.fn(() => results.shift());
    const left = mayLeaveMap(menuScene(), save);
    await settle();
    press(dialog(), 'Retry');
    await settle();
    expect(dialog().textContent).toContain('Still not saved. Tries: 1');
    press(dialog(), 'Retry');
    expect(await left).toBe(true);
    expect(save).toHaveBeenCalledTimes(3);
    expect(dialog()).toBeFalsy();
  });

  it('treats a save that throws as refused: Retry saves again before leaving', async () => {
    const save = vi.fn(() => ({ ok: true }));
    save.mockImplementationOnce(() => {
      throw new Error('could not prepare the save');
    });
    const left = mayLeaveMap(menuScene(), save);
    left.catch(() => {});
    await settle();
    expect(dialog()?.textContent).toContain('refused the save');
    press(dialog(), 'Retry');
    expect(await left).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('goes with the scene, and then never leaves by itself', async () => {
    const scene = menuScene();
    const left = mayLeaveMap(scene, () => quota);
    await settle();
    scene.events.emit('shutdown');
    expect(await left).toBe(false);
    expect(dialog()).toBeFalsy();
  });
});
