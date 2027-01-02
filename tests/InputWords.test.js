// A mouse clicks; a finger taps. The words on screen follow the device.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fakeDom.js';
import { skipHint } from '../src/ui/ceremonyDom.js';
import { mapIntroNote, prologueForkNote } from '../src/ui/routeMapNotes.js';

const scene = (isMobile) => ({ registry: { get: () => ({ isMobile }) } });

describe('tap against click', () => {
  let dom = null;
  afterEach(() => dom?.restore?.());

  it('the route map notes say Click with a mouse and Tap on a phone', () => {
    expect(prologueForkNote(scene(false))).toBe(
      'Click a node to see what it holds. Travel is one-way.',
    );
    expect(prologueForkNote(scene(true))).toBe(
      'Tap a node to see what it holds. Travel is one-way.',
    );
    expect(mapIntroNote(scene(false), true)).toContain('Click a node to preview; Travel commits.');
    expect(mapIntroNote(scene(true), false).startsWith('Tap any node to preview it.')).toBe(true);
  });

  it('a ceremony says how to move it on', () => {
    dom = installFakeDom(vi);
    expect(skipHint(scene(false)).textContent).toBe('Click to continue');
    expect(skipHint(scene(true)).textContent).toBe('Tap to continue');
  });
});
