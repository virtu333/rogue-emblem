// "Act Complete!" holds about two seconds over the finished act's map before the run
// advances (on the road back to a boss's blessing after a reload). That map is done: the
// route menu reads `isTransitioning` to hide itself and refuse input, so it must be set
// while the banner is up and clear again before the next act's map is drawn.
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Math: { Clamp: (v, min, max) => Math.max(min, Math.min(max, v)) },
  },
}));

import { NodeMapScene } from '../src/scenes/NodeMapScene.js';

describe('the act-complete banner', () => {
  it('holds the old map shut while it is up, and opens before the next act draws', () => {
    const banner = { destroy: vi.fn() };
    for (const set of ['setOrigin', 'setAlpha', 'setDepth', 'setResolution'])
      banner[set] = vi.fn(() => banner);
    let tween = null;
    const scene = {
      isTransitioning: false,
      cameras: { main: { centerX: 320, centerY: 240 } },
      add: { text: () => banner },
      tweens: { add: (config) => (tween = config) },
    };
    const seenByNextMap = vi.fn(() => scene.isTransitioning);
    NodeMapScene.prototype.showActCompleteBanner.call(scene, seenByNextMap);
    expect(scene.isTransitioning).toBe(true);
    tween.onComplete();
    expect(seenByNextMap).toHaveReturnedWith(false);
  });
});
