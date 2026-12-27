// The small tooltip beside a ceremony band (P1's "Weapon uses refill after every battle."):
// it points at what it explains when that shows, never leaves its panel, and goes with its band.
import { describe, it, expect } from 'vitest';
import { ceremonyTipPlacement } from '../src/ui/ceremonyTip.js';

const rect = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

describe('where the tooltip goes', () => {
  const band = rect(20, 170, 350, 120);
  const rail = rect(0, 565, 390, 280);

  it('points at the count from just below it', () => {
    const count = rect(200, 628, 40, 15);
    expect(ceremonyTipPlacement({ anchor: count, bounds: rail, band, width: 230 })).toEqual({
      left: 105,
      top: 652,
      arrow: 115,
    });
  });

  it.each([
    ['left', rect(8, 628, 40, 15), 8],
    ['near the left', rect(109, 628, 40, 15), 8],
    ['right', rect(345, 628, 40, 15), 152],
  ])('stays in the panel with its arrow still on a count at the %s', (_side, count, left) => {
    const spot = ceremonyTipPlacement({ anchor: count, bounds: rail, band, width: 230 });
    expect(spot.left).toBe(left);
    const tipX = spot.left + spot.arrow;
    expect(tipX).toBeGreaterThanOrEqual(count.left);
    expect(tipX).toBeLessThanOrEqual(count.right);
  });

  it('centres under the band, with no arrow, when no count shows', () => {
    expect(ceremonyTipPlacement({ band, width: 230 })).toEqual({ left: 80, top: 299 });
  });
});
