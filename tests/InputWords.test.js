// A mouse clicks; a finger taps. The words on screen follow the device.
import { describe, expect, it } from 'vitest';
import { mapIntroNote, prologueForkNote } from '../src/ui/routeMapNotes.js';

const scene = (isMobile) => ({ registry: { get: () => ({ isMobile }) } });

describe('tap against click', () => {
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
});
