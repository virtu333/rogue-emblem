// A win the device refuses to save (ui/VictorySaveRetry.js). Ways it can fail, a test each:
//   1. a refusal that has passed bothers the player, or the win stays unwritten;
//   2. a lasting one is not told, or Retry or Keep playing do not do what they say;
//   3. a save that is not the device's to refuse (no slot, another tab's run) is written again;
//   4. the battle closing under the question leaves the victory flow waiting for ever.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fakeDom.js';
import { settleVictorySave } from '../src/ui/VictorySaveRetry.js';

const QUOTA = { ok: false, reason: 'quota' };
const SAVED = { ok: true };
let dom;
let shutdown;
let scene;
beforeEach(() => {
  dom = installFakeDom(vi);
  shutdown = new Set();
  scene = {
    events: { once: (_e, fn) => shutdown.add(fn), off: (_e, fn) => shutdown.delete(fn) },
    registry: { get: () => null },
  };
});
afterEach(() => vi.unstubAllGlobals());

const button = (name) => dom.doc.querySelectorAll('button').find((b) => b.textContent === name);
const asked = () => dom.doc.querySelectorAll('[data-victory-save]').length > 0;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('a victory the device refused to save', () => {
  it('is written quietly when the refusal has passed', async () => {
    const save = vi.fn(() => SAVED);
    expect(await settleVictorySave(scene, QUOTA, save)).toBe(SAVED);
    expect(save).toHaveBeenCalledTimes(1);
    expect(asked()).toBe(false);
  });

  it('is told, and Retry asks again until it lands', async () => {
    let refuse = true;
    const settled = settleVictorySave(scene, QUOTA, () => (refuse ? QUOTA : SAVED));
    expect(asked()).toBe(true);
    button('Retry').click();
    await tick();
    expect(asked()).toBe(true);
    refuse = false;
    button('Retry').click();
    expect(await settled).toBe(SAVED);
    expect(asked()).toBe(false);
  });

  it('Keep playing goes on, still unsaved', async () => {
    const settled = settleVictorySave(scene, QUOTA, () => QUOTA);
    button('Keep playing').click();
    expect((await settled).ok).toBe(false);
    expect(asked()).toBe(false);
  });

  it('writes nothing again after a save, without a slot, or in a slot another tab moved on', async () => {
    const save = vi.fn(() => SAVED);
    for (const result of [SAVED, { ok: false, reason: 'missing_slot' }, { ok: false, reason: 'superseded' }]) // prettier-ignore
      expect(await settleVictorySave(scene, result, save)).toBe(result);
    expect(save).not.toHaveBeenCalled();
  });

  it('lets go when the battle closes under it', async () => {
    const settled = settleVictorySave(scene, QUOTA, () => QUOTA);
    for (const fn of [...shutdown]) fn();
    expect((await settled).ok).toBe(false);
    expect(asked()).toBe(false);
  });
});
