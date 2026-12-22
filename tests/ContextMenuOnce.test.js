// The battle turns the canvas's context menu off at every battle start; Phaser adds a
// listener per call and never removes it, so only the first call may reach Phaser.
import { describe, expect, it } from 'vitest';
import { disableContextMenuOnce } from '../src/utils/contextMenu.js';

describe('disableContextMenuOnce', () => {
  it('adds one listener for a whole game, however many battles start', () => {
    let listeners = 0;
    const manager = { mouse: {} };
    const input = () => ({ manager, mouse: { disableContextMenu: () => listeners++ } });
    for (let battle = 0; battle < 5; battle++) disableContextMenuOnce(input());
    expect(listeners).toBe(1);
  });

  it('does nothing without a mouse', () => {
    expect(disableContextMenuOnce({ manager: {} })).toBe(false);
    expect(disableContextMenuOnce(null)).toBe(false);
  });
});
