import { describe, it, expect } from 'vitest';
import { BattleCameraController } from '../src/utils/BattleCameraController.js';

function createCamera() {
  return {
    x: 0,
    y: 0,
    width: 640,
    height: 480,
    zoom: 1,
    scrollX: 0,
    scrollY: 0,
    setZoom(value) {
      this.zoom = value;
      return this;
    },
    setScroll(x, y) {
      this.scrollX = x;
      this.scrollY = y;
      return this;
    },
  };
}

function createTouchPointer(id, x, y, manager, isDown = true) {
  return {
    id,
    x,
    y,
    isDown,
    wasTouch: true,
    pointerType: 'touch',
    manager,
  };
}

describe('BattleCameraController touch cleanup', () => {
  it('accepts touch pointers flagged via wasTouch when pointerType is missing', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera);
    const manager = { pointers: [] };
    const p1 = { id: 1, x: 100, y: 100, isDown: true, wasTouch: true, manager };
    const p2 = { id: 2, x: 140, y: 100, isDown: true, wasTouch: true, manager };

    manager.pointers = [p1, p2];
    const first = controller.handlePointerDown(p1, true);
    const second = controller.handlePointerDown(p2, true);

    expect(first.consumed).toBe(false);
    expect(second.consumed).toBe(true);
    expect(second.beganGesture).toBe(true);
  });

  it('prunes stale touch ids before handling a new touch', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera);
    const manager = { pointers: [] };

    const stale = createTouchPointer(1, 100, 100, manager, true);
    manager.pointers = [stale];
    const first = controller.handlePointerDown(stale, true);
    expect(first.consumed).toBe(false);
    expect(controller.hasActiveTouches()).toBe(true);

    const next = createTouchPointer(2, 140, 100, manager, true);
    manager.pointers = [next];
    const second = controller.handlePointerDown(next, true);
    expect(second.consumed).toBe(false);

    const up = controller.handlePointerUp(next);
    expect(up.consumed).toBe(false);
    expect(controller.hasActiveTouches()).toBe(false);
  });

  it('clearTouches resets active gesture state', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera);
    const manager = { pointers: [] };
    const p1 = createTouchPointer(1, 100, 100, manager, true);
    const p2 = createTouchPointer(2, 140, 100, manager, true);

    manager.pointers = [p1, p2];
    controller.handlePointerDown(p1, true);
    const started = controller.handlePointerDown(p2, true);
    expect(started.consumed).toBe(true);
    expect(started.beganGesture).toBe(true);

    controller.clearTouches();
    expect(controller.hasActiveTouches()).toBe(false);

    const afterClear = controller.handlePointerUp(p1);
    expect(afterClear.consumed).toBe(false);
    expect(afterClear.endedGesture).toBe(false);
  });
});

describe('BattleCameraController clamp and pinch behavior', () => {
  it('centers small maps and clamps large-map scroll bounds', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, {
      getBounds: () => ({ left: 0, top: 0, width: 320, height: 240 }),
    });

    controller.resetView();
    expect(camera.zoom).toBe(1);
    expect(camera.scrollX).toBe(-160);
    expect(camera.scrollY).toBe(-120);

    camera.zoom = 3;
    camera.scrollX = -50;
    camera.scrollY = 500;
    controller.clampToBounds();

    // Phaser zooms around the camera center: at zoom 3 the visible left/top edge is
    // scroll + (size/2)(1 - 1/3). Clamping must operate on the visible edges.
    // X: visible left = -50 + 213.33 = 163.33 > max 106.67 → scrollX = 106.67 - 213.33
    // Y: visible top = 500 + 160 = 660 > max 80 → scrollY = 80 - 160
    expect(camera.scrollX).toBeCloseTo(106.666 - 213.333, 1);
    expect(camera.scrollY).toBeCloseTo(-80, 5);
  });

  it('maps screen to world around the camera center (Phaser camera model)', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera);
    camera.zoom = 2;
    camera.scrollX = 100;
    camera.scrollY = 50;

    // Phaser: worldX = scrollX + width/2 + (screenX - width/2) / zoom
    const center = controller.screenToWorld(320, 240);
    expect(center.x).toBeCloseTo(420);
    expect(center.y).toBeCloseTo(290);

    const topLeft = controller.screenToWorld(0, 0);
    expect(topLeft.x).toBeCloseTo(420 - 160);
    expect(topLeft.y).toBeCloseTo(290 - 120);

    const roundTrip = controller.worldToScreen(topLeft.x, topLeft.y);
    expect(roundTrip.x).toBeCloseTo(0);
    expect(roundTrip.y).toBeCloseTo(0);
  });

  it('pinch keeps the world point under the finger midpoint (no drift toward bottom-right)', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, {
      // Oversized bounds so clamping cannot mask anchor drift
      getBounds: () => ({ left: -2000, top: -2000, width: 5000, height: 5000 }),
    });
    const manager = { pointers: [] };
    const p1 = createTouchPointer(1, 280, 200, manager, true);
    const p2 = createTouchPointer(2, 360, 280, manager, true);

    manager.pointers = [p1, p2];
    controller.handlePointerDown(p1, true);
    controller.handlePointerDown(p2, true);

    // Midpoint (320, 240) at zoom 1, scroll (0, 0) → world anchor (320, 240)
    // Spread fingers to double the distance → zoom 2, same midpoint
    p1.x = 240;
    p1.y = 160;
    p2.x = 400;
    p2.y = 320;
    const movedFirst = controller.handlePointerMove(p1, true);
    expect(movedFirst.consumed).toBe(true);
    const movedSecond = controller.handlePointerMove(p2, true);
    expect(movedSecond.consumed).toBe(true);
    expect(camera.zoom).toBeCloseTo(2);

    const anchorOnScreen = controller.worldToScreen(320, 240);
    expect(anchorOnScreen.x).toBeCloseTo(320);
    expect(anchorOnScreen.y).toBeCloseTo(240);
  });

  it('clamping at zoom keeps the visible window inside map bounds on every edge', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, {
      getBounds: () => ({ left: 0, top: 0, width: 960, height: 720 }),
    });
    camera.zoom = 2;

    camera.setScroll(10000, 10000);
    controller.clampToBounds();
    const bottomRight = controller.screenToWorld(640, 480);
    expect(bottomRight.x).toBeCloseTo(960);
    expect(bottomRight.y).toBeCloseTo(720);

    camera.setScroll(-10000, -10000);
    controller.clampToBounds();
    const topLeft = controller.screenToWorld(0, 0);
    expect(topLeft.x).toBeCloseTo(0);
    expect(topLeft.y).toBeCloseTo(0);
  });

  it('supports pinch-out reset back to default zoom/scroll', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, {
      getBounds: () => ({ left: 0, top: 0, width: 1280, height: 960 }),
      resetPinchScaleThreshold: 0.95,
    });
    const manager = { pointers: [] };
    const p1 = createTouchPointer(1, 100, 100, manager, true);
    const p2 = createTouchPointer(2, 200, 100, manager, true);

    manager.pointers = [p1, p2];
    controller.handlePointerDown(p1, true);
    const started = controller.handlePointerDown(p2, true);
    expect(started.beganGesture).toBe(true);

    p1.x = 120;
    p2.x = 180;
    const moved = controller.handlePointerMove(p1, true);
    expect(moved.consumed).toBe(true);

    const ended = controller.handlePointerUp(p1);
    expect(ended.endedGesture).toBe(true);
    expect(camera.zoom).toBe(1);
    expect(camera.scrollX).toBe(0);
    expect(camera.scrollY).toBe(0);
  });
});

describe('BattleCameraController.ensureWorldVisible (gamepad cursor follow)', () => {
  it('does not scroll when the point is already comfortably on-screen', () => {
    const camera = createCamera(); // 640x480, zoom 1, scroll 0
    const controller = new BattleCameraController(camera);
    const moved = controller.ensureWorldVisible(320, 240, 32);
    expect(moved).toBe(false);
    expect(camera.scrollX).toBe(0);
    expect(camera.scrollY).toBe(0);
  });

  it('pans the minimum amount to bring an off-screen point inside the margin (zoom 1)', () => {
    const camera = createCamera(); // visible world rect [0,640] x [0,480]
    const controller = new BattleCameraController(camera);
    const moved = controller.ensureWorldVisible(1000, 800, 32);
    expect(moved).toBe(true);
    // right edge: scrollX + 640 must reach 1000 + 32 => scrollX = 392
    expect(camera.scrollX).toBe(392);
    // bottom edge: scrollY + 480 must reach 800 + 32 => scrollY = 352
    expect(camera.scrollY).toBe(352);
  });

  it('accounts for the zoom offset (visible edge is scroll + off, not scroll)', () => {
    const camera = createCamera();
    camera.zoom = 2; // view 320x240; off = (160, 120)
    const controller = new BattleCameraController(camera);
    // scroll 0 => visible rect [160,480] x [120,360]
    // point (500, 100): right of (480 - 16), above (120 + 16)
    const moved = controller.ensureWorldVisible(500, 100, 16);
    expect(moved).toBe(true);
    expect(camera.scrollX).toBe(36); // 500 - (480 - 16)
    expect(camera.scrollY).toBe(-36); // 100 - (120 + 16)
  });

  it('returns false for non-finite input and leaves scroll untouched', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera);
    expect(controller.ensureWorldVisible(NaN, 10, 8)).toBe(false);
    expect(camera.scrollX).toBe(0);
  });
});

describe('one-finger pan versus tap', () => {
  function fixture() {
    const camera = createCamera();
    camera.zoom = 2;
    const controller = new BattleCameraController(camera, {
      getBounds: () => ({ left: 0, top: 0, width: 640, height: 480 }),
    });
    const manager = { pointers: [] };
    const p = createTouchPointer(1, 200, 180, manager);
    manager.pointers = [p];
    controller.handlePointerDown(p);
    return { camera, controller, p };
  }
  it('preserves a tap below the threshold', () => {
    const { camera, controller, p } = fixture();
    p.x += 8;
    expect(controller.handlePointerMove(p).consumed).toBe(false);
    expect(camera.scrollX).toBe(0);
    expect(controller.handlePointerUp(p).consumed).toBe(false);
  });
  it('pans beyond the threshold and consumes release without moving a unit', () => {
    const { camera, controller, p } = fixture();
    p.x += 40;
    expect(controller.handlePointerMove(p).consumed).toBe(true);
    expect(camera.scrollX).toBe(-20);
    expect(controller.handlePointerUp(p)).toEqual({ consumed: true, endedGesture: true });
    expect(controller.hasActiveTouches()).toBe(false);
  });
  it('does not pan under a blocked state and clears a canceled drag', () => {
    const { camera, controller, p } = fixture();
    p.x += 40;
    expect(controller.handlePointerMove(p, false).consumed).toBe(false);
    expect(camera.scrollX).toBe(0);
    controller.clearTouches();
    expect(controller.handlePointerUp(p).consumed).toBe(false);
  });
});

// A DOM panel docked over the map (the prologue coach on an upright phone) hides the
// strip of the view under it. The camera treats that strip as covered: the map can be
// panned out from under it, and a point brought into view lands outside it, so every
// tile stays reachable by tap (found by tests/e2e/portrait-prologue.spec.js: P1's
// whole east column, turned to the top, sat under the coach and could not be tapped).
describe('BattleCameraController covered insets', () => {
  const bounds = { left: 0, top: 0, width: 640, height: 450 }; // fits a 480-tall view
  const coachTop = { top: 90, bottom: 0 };

  it('without insets, a map that fits the view is centred and cannot be panned', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, { getBounds: () => bounds });
    controller.resetView();
    expect(camera.scrollY).toBe(-15); // (450 - 480) / 2
    camera.setScroll(0, -200);
    controller.clampToBounds();
    expect(camera.scrollY).toBe(-15);
  });

  it('a top inset lets the map be panned down until its top row clears the panel', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, {
      getBounds: () => bounds,
      getInsets: () => coachTop,
    });
    controller.resetView();
    // The open view is 390 tall (480 - 90): the 450 map no longer fits it, so the
    // camera may hold the map's top edge right at the panel's bottom edge...
    camera.setScroll(0, -500);
    controller.clampToBounds();
    expect(camera.scrollY).toBe(-90);
    // ...and its bottom edge at the view's bottom.
    camera.setScroll(0, 500);
    controller.clampToBounds();
    expect(camera.scrollY).toBe(-30); // 450 - 480
  });

  // The view is 480 tall and the map 300, so in the middle it runs from screen 90 to 390.
  const small = { left: 0, top: 0, width: 640, height: 300 };
  const withInsets = (getInsets) => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, { getBounds: () => small, getInsets });
    controller.resetView();
    return { camera, controller };
  };

  it('a map that fits beside the panel stays in the middle of the view while it is clear', () => {
    expect(withInsets(() => null).camera.scrollY).toBe(-90);
    expect(withInsets(() => ({ top: 90 })).camera.scrollY).toBe(-90); // it only touches
    expect(withInsets(() => ({ bottom: 40 })).camera.scrollY).toBe(-90);
  });

  it('a map that fits moves only as far as the panel covers it', () => {
    // A 120 panel covers 30 of it from above: its top edge goes to screen 120.
    expect(withInsets(() => ({ top: 120 })).camera.scrollY).toBe(-120);
    // And 30 from below: its bottom edge goes to screen 360.
    expect(withInsets(() => ({ bottom: 120 })).camera.scrollY).toBe(-60);
  });

  it('settle moves the board when the panel comes and goes, but never under a finger', () => {
    let insets = null;
    const { camera, controller } = withInsets(() => insets);
    insets = { top: 120 };
    const finger = { id: 1, x: 300, y: 300, isDown: true, pointerType: 'touch' };
    controller.handlePointerDown(finger);
    expect(controller.settle()).toBe(false);
    expect(camera.scrollY).toBe(-90);
    controller.handlePointerUp({ ...finger, isDown: false });
    expect(controller.settle()).toBe(true);
    expect(camera.scrollY).toBe(-120);
    insets = null;
    controller.settle();
    expect(camera.scrollY).toBe(-90);
  });

  it('ensureWorldVisible brings a point under the panel out from under it', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, {
      getBounds: () => bounds,
      getInsets: () => coachTop,
    });
    controller.resetView();
    camera.setScroll(0, -15);
    // World y 40 shows at screen 55: under the 90 px panel.
    expect(controller.ensureWorldVisible(320, 40, 24)).toBe(true);
    const screenY = controller.worldToScreen(320, 40).y;
    expect(screenY).toBeGreaterThanOrEqual(90 + 24);
  });

  it('a bottom inset works the same from below', () => {
    const camera = createCamera();
    const controller = new BattleCameraController(camera, {
      getBounds: () => bounds,
      getInsets: () => ({ top: 0, bottom: 90 }),
    });
    controller.resetView();
    camera.setScroll(0, 500);
    controller.clampToBounds();
    expect(camera.scrollY).toBe(60); // map bottom (450) at screen 390
    expect(controller.ensureWorldVisible(320, 440, 10)).toBe(false); // already open
    camera.setScroll(0, -15);
    expect(controller.ensureWorldVisible(320, 440, 10)).toBe(true);
    expect(controller.worldToScreen(320, 440).y).toBeLessThanOrEqual(390 - 10);
  });
});
