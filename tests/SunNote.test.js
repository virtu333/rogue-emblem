// The first note about the dark can open before the map is seen: it says where the sun is,
// and reads the same for a mouse and a finger.
import { describe, expect, it } from 'vitest';
import { guidanceText } from '../src/engine/Guidance.js';

describe('the first note about the shadow', () => {
  it('points at the sun, top right', () => {
    const text = guidanceText('guide_first_shadow');
    expect(text).toContain('The sun, top right, shows what falls next.');
    expect(text).not.toMatch(/\b(tap|click)\b/i);
  });
});
