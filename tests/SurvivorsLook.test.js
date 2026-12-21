// Darkest Before Dawn: how the night is lit and marked (ui/survivors/survivorsLook.js).
import { describe, it, expect } from 'vitest';
import {
  chargeLane,
  edgePointer,
  lowHpWarning,
  nightColor,
  numberOffset,
  unitTint,
} from '../src/ui/survivors/survivorsLook.js';

const rgb = (c) => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];

describe('the night’s light', () => {
  it('darkens toward the hour before dawn, then breaks warm', () => {
    expect(rgb(nightColor(0))).toEqual([96, 108, 150]);
    expect(rgb(nightColor(0.88))).toEqual([42, 50, 86]);
    expect(rgb(nightColor(1))).toEqual([255, 236, 214]);
    expect(rgb(nightColor(2))).toEqual([255, 236, 214]);
    const mid = rgb(nightColor(0.44));
    expect(mid).toEqual([69, 79, 118]);
  });

  it('lifts the units out of the dark: lighter than the ground, the same night', () => {
    for (const share of [0, 0.3, 0.88, 0.95, 1]) {
      const ground = rgb(nightColor(share));
      const unit = rgb(unitTint(share));
      unit.forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(ground[i]);
        // 60% of the way from the ground's colour to white
        expect(v).toBe(Math.round(ground[i] + (255 - ground[i]) * 0.6));
      });
    }
    expect(unitTint(0.5, 0)).toBe(nightColor(0.5));
    expect(unitTint(0.5, 1)).toBe(0xffffff);
  });
});

describe('a boss’s charge lane', () => {
  const boss = (over) => ({
    x: 100,
    y: 200,
    r: 14,
    speed: 30,
    dashX: 0.6,
    dashY: 0.8,
    timer: 0.7,
    state: 'windup',
    boss: { charge: { everySec: 5, windupSec: 0.7, dashSec: 0.6, dashSpeedScale: 3.2 } },
    ...over,
  });

  it('runs as far as the dash will carry, along the locked direction', () => {
    const lane = chargeLane(boss());
    const reach = 30 * 3.2 * 0.6;
    expect(lane.x0).toBe(100);
    expect(lane.y0).toBe(200);
    expect(lane.x1).toBeCloseTo(100 + 0.6 * reach);
    expect(lane.y1).toBeCloseTo(200 + 0.8 * reach);
    expect(lane.width).toBeCloseTo(14 * 2.4);
  });

  it('fills through the windup and is full while it dashes', () => {
    expect(chargeLane(boss({ timer: 0.7 })).strength).toBeCloseTo(0);
    expect(chargeLane(boss({ timer: 0.35 })).strength).toBeCloseTo(0.5);
    expect(chargeLane(boss({ state: 'dash', timer: 0.3 })).strength).toBe(1);
  });

  it('shows nothing while it walks, or for a foe with no charge', () => {
    expect(chargeLane(boss({ state: 'chase' }))).toBeNull();
    expect(chargeLane({ ...boss(), boss: {} })).toBeNull();
    expect(chargeLane(boss({ dashX: 0, dashY: 0 }))).toBeNull();
    expect(chargeLane(null)).toBeNull();
  });
});

describe('damage numbers in a crowd', () => {
  it('step aside by a hash of foe and hit: the same every time, never far', () => {
    const offsets = [];
    for (let n = 1; n <= 40; n++) {
      const o = numberOffset(7, n);
      expect(numberOffset(7, n)).toEqual(o);
      expect(Math.abs(o.dx)).toBeLessThanOrEqual(10);
      expect(o.dy).toBeLessThanOrEqual(0);
      expect(o.dy).toBeGreaterThanOrEqual(-8);
      offsets.push(`${o.dx},${o.dy}`);
    }
    // forty hits on one foe land in many places, not one
    expect(new Set(offsets).size).toBeGreaterThan(20);
  });
});

describe('the low-HP warning', () => {
  it('is off from 30% up, and grows toward 1 HP', () => {
    expect(lowHpWarning(30, 100)).toBe(0);
    expect(lowHpWarning(80, 100)).toBe(0);
    expect(lowHpWarning(29, 100)).toBeGreaterThan(0.25);
    expect(lowHpWarning(15, 100)).toBeCloseTo(0.75);
    expect(lowHpWarning(1, 100)).toBe(1);
    expect(lowHpWarning(0, 100)).toBe(0);
    expect(lowHpWarning(5, 0)).toBe(0);
  });
});

describe('the pointer to a boss off the screen', () => {
  const view = { x: 0, y: 100, width: 400, height: 600 }; // centre (200, 400)

  it('is hidden while the boss is on screen', () => {
    expect(edgePointer(view, { x: 390, y: 690 })).toBeNull();
    expect(edgePointer(view, { x: 200, y: 400 })).toBeNull();
  });

  it('sits on the edge, on the line from the centre, and points at the boss', () => {
    const right = edgePointer(view, { x: 1000, y: 400 });
    expect(right).toMatchObject({ x: 400, y: 400 });
    expect(right.angle).toBeCloseTo(0);
    const above = edgePointer(view, { x: 200, y: -500 });
    expect(above).toMatchObject({ x: 200, y: 100 });
    expect(above.angle).toBeCloseTo(-Math.PI / 2);
    // up and to the left, steeply: it meets the top edge, a third of the way across
    const corner = edgePointer(view, { x: -100, y: -500 });
    expect(corner.y).toBeCloseTo(100);
    expect(corner.x).toBeCloseTo(200 - 300 * (300 / 900));
    expect(corner.angle).toBeCloseTo(Math.atan2(-900, -300));
  });
});
