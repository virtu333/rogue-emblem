// Dragging a unit to a tile with one finger (ui/UnitDragController.js, unitDragModel.js),
// driven through the real InputController and camera with raw touches.
//
// What could go wrong, and is pinned here:
//   - another gesture changes: a tap, a pan that starts off a unit, a pinch, a mouse drag;
//   - a drag takes a unit it must not (acted, asleep, a foe), or in a state it must not;
//   - a drop does something a tap on that tile would not, or a bad drop spends something;
//   - a foe is struck from a side the player did not choose, or one hidden in fog answers;
//   - an interrupted drag leaves the unit see-through, or the next walk skipped;
//   - drawing the drag moves the battle's random stream.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/utils/haptics.js', () => ({ haptic: vi.fn() }));

import { InputController } from '../src/ui/InputController.js';
import { BattleCameraController } from '../src/utils/BattleCameraController.js';
import { Grid } from '../src/engine/Grid.js';
import { createBoardTransform } from '../src/utils/boardOrientation.js';
import { MOVE_STEP_MS, playerMoveStepDuration } from '../src/utils/combatTiming.js';
import {
  addToTrail,
  approachFromTrail,
  carryPoint,
  dragCell,
  dropMarkSize,
  edgePan,
} from '../src/ui/unitDragModel.js';

const COLS = 10;
const ROWS = 8;
const T = 32;
// A phone where one canvas pixel is one CSS pixel, so the slop is 10 px.
const canvas = {
  width: 640,
  height: 480,
  contains: () => false,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }),
};
const manager = { game: { canvas }, pointers: [] };
const at = (col, row) => ({ x: col * T + T / 2, y: row * T + T / 2 });

function touch(id, { x, y }, type, extra = {}) {
  return {
    id,
    x,
    y,
    pointerType: 'touch',
    isDown: type !== 'touchend' && type !== 'touchcancel',
    event: { type },
    manager,
    ...extra,
  };
}

function display(extra = {}) {
  const o = {
    scene: {},
    active: true,
    alpha: 1,
    x: 0,
    y: 0,
    displayWidth: 32,
    displayHeight: 32,
    scaleX: 1,
    scaleY: 1,
    frame: { name: 'idle0' },
    texture: { key: 'traced-lord' },
    ...extra,
  };
  for (const name of [
    'setDepth',
    'setFlipX',
    'setDisplaySize',
    'setFrame',
    'setTint',
    'clearTint',
    'clear',
    'fillStyle',
    'fillRect',
    'lineStyle',
    'beginPath',
    'moveTo',
    'lineTo',
    'strokePath',
  ])
    o[name] = vi.fn(() => o);
  o.setAlpha = vi.fn((a) => ((o.alpha = a), o));
  o.setVisible = vi.fn((v) => ((o.visible = v), o));
  o.setScale = vi.fn((x, y) => ((o.scaleX = x), (o.scaleY = y), o));
  o.setPosition = vi.fn((x, y) => ((o.x = x), (o.y = y), o));
  o.destroy = vi.fn(() => {
    o.scene = null;
  });
  return o;
}

const sword = { name: 'Iron Sword', type: 'Sword', range: '1', rankRequired: 'Prof', uid: 'w1' };
const makeUnit = (name, col, row, extra = {}) => ({
  name,
  faction: 'player',
  col,
  row,
  mov: 4,
  moveType: 'Infantry',
  currentHP: 20,
  stats: { HP: 20 },
  proficiencies: [{ type: 'Sword', rank: 'Prof' }],
  weapon: sword,
  inventory: [sword],
  skills: [],
  graphic: display(at(col, row)),
  ...extra,
});

/** A battle on open ground whose move handlers do what BattleScene's do, at once. */
function battle({ units, fogged = () => false, mobile = true } = {}) {
  const grid = {
    cols: COLS,
    rows: ROWS,
    offsetX: 0,
    offsetY: 0,
    board: createBoardTransform(COLS, ROWS),
    fogEnabled: true,
    isVisible: (col, row) => !fogged(col, row),
    clearHighlights: vi.fn(),
    clearAttackHighlights: vi.fn(),
    clearPath: vi.fn(),
    snapshotFogState: vi.fn(() => null),
    getTerrainAt: () => ({ name: 'Plain', moveCost: { Infantry: 1 } }),
  };
  grid.pixelToGrid = Grid.prototype.pixelToGrid.bind(grid);
  grid.gridToPixel = Grid.prototype.gridToPixel.bind(grid);
  const camera = {
    x: 0,
    y: 0,
    zoom: 1,
    scrollX: 0,
    scrollY: 0,
    width: 640,
    height: 480,
    setZoom(z) {
      this.zoom = z;
    },
    setScroll(x, y) {
      this.scrollX = x;
      this.scrollY = y;
    },
  };
  const listeners = new Set();
  const made = [];
  const scene = {
    game: { canvas },
    scale: { width: 640, height: 480 },
    grid,
    camera,
    made,
    battleState: 'PLAYER_IDLE',
    isMobileInput: mobile,
    playerUnits: units.filter((u) => u.faction === 'player'),
    enemyUnits: units.filter((u) => u.faction === 'enemy'),
    selectedUnit: null,
    movementRange: null,
    actionMenu: null,
    ballistas: [],
    inspectionPanel: { visible: false, hide: vi.fn(), show: vi.fn() },
    cameras: { main: camera },
    registry: { get: () => null },
    time: { delayedCall: vi.fn(() => ({ remove() {} })) },
    events: {
      on: (_e, fn) => listeners.add(fn),
      off: (_e, fn) => listeners.delete(fn),
      once: vi.fn(),
    },
    add: {
      image: (x, y) => made[made.push(display({ x, y, roll: Math.random() })) - 1],
      graphics: () => made[made.push(display({ roll: Math.random() })) - 1],
    },
    _mobileBattleHud: { available: () => true, cancelEndTurn: vi.fn() },
    _isTouchPointer: (p) => p?.pointerType === 'touch',
    _isPrologueGateActive: () => false,
    _syncMobileResetViewButton: vi.fn(),
    _clearSelectedWeaponArt: vi.fn(),
    isStoryInputLocked: () => false,
    isCameraGestureAllowed: () => true,
    refreshEndTurnControl: vi.fn(),
    requestCancel: vi.fn(),
    getUnitAt: (col, row) => units.find((u) => u.col === col && u.row === row) || null,
    selectUnit(unit) {
      this.selectedUnit = unit;
      this.battleState = 'UNIT_SELECTED';
      this.movementRange = new Map();
      for (let col = 0; col < COLS; col++)
        for (let row = 0; row < ROWS; row++) {
          const cost = Math.abs(col - unit.col) + Math.abs(row - unit.row);
          const there = this.getUnitAt(col, row);
          const seenFoe = there?.faction === 'enemy' && grid.isVisible(col, row);
          if (cost <= unit.mov && !seenFoe)
            this.movementRange.set(`${col},${row}`, { cost, stoppable: !there || there === unit });
        }
    },
    deselectUnit() {
      this.selectedUnit = null;
      this.movementRange = null;
      this.battleState = 'PLAYER_IDLE';
    },
    showActionMenu: vi.fn(function showActionMenu() {
      this.battleState = 'UNIT_ACTION_MENU';
      this.actionMenu = [{}];
    }),
    hideActionMenu() {
      this.actionMenu = null;
    },
    moveUnit: vi.fn(function moveUnit(unit, col, row) {
      this.stepMs = playerMoveStepDuration(this);
      this.preMoveLoc = { col: unit.col, row: unit.row };
      Object.assign(unit, { col, row, hasMoved: true });
      unit.graphic.setPosition(at(col, row).x, at(col, row).y);
      this.showActionMenu(unit);
      input.resumeMoveAttack(unit);
    }),
    undoMove: vi.fn(function undoMove(unit) {
      Object.assign(unit, { ...this.preMoveLoc, hasMoved: false });
      this.selectUnit(unit);
    }),
  };
  scene._battleCamera = new BattleCameraController(camera, { minZoom: 0.5, maxZoom: 3 });
  const input = new InputController(scene);
  // The walk preview and tile card are drawn by code with specs of its own.
  input.refreshTileInfo = vi.fn();
  input._showPreviewPath = vi.fn();
  // Opening the forecast itself is attack-flow.spec's.
  input.tryDirectAttack = vi.fn();
  const frames = (ms = 400) => {
    for (let t = 0; t < ms; t += 16) for (const fn of [...listeners]) fn(0, 16);
  };
  /** Finger down on the first point, over the rest, and up on the last. */
  const drag = (points, { lift = true, id = 1 } = {}) => {
    input.onPointerDown(touch(id, points[0], 'touchstart'));
    for (const p of points.slice(1)) {
      input.onPointerMove(touch(id, p, 'touchmove'));
      frames(16);
    }
    if (lift) {
      input.onPointerUp(touch(id, points.at(-1), 'touchend'));
      frames();
    }
  };
  return { scene, input, camera, drag, frames, listeners };
}

const panned = ({ camera }) => camera.scrollX !== 0 || camera.scrollY !== 0;

beforeEach(() => {
  vi.stubGlobal('document', { elementFromPoint: () => canvas });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a drag that starts on a ready unit carries it', () => {
  it('drops it on a blue tile: one ordinary move there, and the view never pans', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.drag([at(2, 2), at(3, 2), at(4, 3)]);
    expect(b.scene.moveUnit.mock.calls).toEqual([[edric, 4, 3]]);
    expect(b.scene.battleState).toBe('UNIT_ACTION_MENU');
    expect(panned(b)).toBe(false);
  });

  it('a quick flick whose only sample is the lift moves it too', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.input.onPointerDown(touch(1, at(2, 2), 'touchstart'));
    b.input.onPointerUp(touch(1, at(4, 2), 'touchend'));
    expect([edric.col, edric.row]).toEqual([4, 2]);
  });

  it('dropped out of reach it goes back, still selected, with nothing spent', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.drag([at(2, 2), at(5, 5), at(9, 7)]);
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    expect(b.scene.selectedUnit).toBe(edric);
    expect([edric.col, edric.row, edric.hasMoved]).toEqual([2, 2, undefined]);
    expect(b.scene.movementRange.size).toBeGreaterThan(1);
  });

  it('dropped over a button that lies on the map it goes back', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    document.elementFromPoint = (x) => (x > at(3, 0).x ? { contains: () => false } : canvas);
    b.drag([at(2, 2), at(4, 2)]);
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
  });

  it('looks for that button under the finger on a canvas sharper than the game', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    const sharp = { ...canvas, width: 1920, height: 1440 };
    b.scene.game = { canvas: sharp };
    const button = { contains: () => false };
    document.elementFromPoint = (x, y) =>
      x > at(3, 0).x && y > at(0, 1).y && y < at(0, 3).y ? button : sharp;
    b.drag([at(2, 2), at(4, 2)]);
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    b.drag([at(2, 2), at(2, 4)]);
    expect(b.scene.moveUnit.mock.calls).toEqual([[edric, 2, 4]]);
  });

  it('another unit takes over from the one selected', () => {
    const edric = makeUnit('Edric', 2, 2);
    const sera = makeUnit('Sera', 2, 4);
    const b = battle({ units: [edric, sera] });
    b.scene.selectUnit(edric);
    b.drag([at(2, 4), at(4, 4)]);
    expect(b.scene.moveUnit.mock.calls).toEqual([[sera, 4, 4]]);
  });

  it('moved but not acted, it can be carried again; a bad drop keeps the first move', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.drag([at(2, 2), at(4, 2)]);
    b.drag([at(4, 2), at(9, 7)]);
    expect([edric.col, edric.row]).toEqual([4, 2]);
    b.drag([at(4, 2), at(2, 4)]);
    expect([edric.col, edric.row]).toEqual([2, 4]);
    // Always measured from where the turn began, so two drags never add up to eight tiles.
    expect(b.scene.preMoveLoc).toEqual({ col: 2, row: 2 });
  });
});

describe('every other gesture is what it was', () => {
  it('a wobble inside the slop is still a tap', () => {
    const b = battle({ units: [makeUnit('Edric', 2, 2)] });
    b.input.onClick = vi.fn();
    const p = at(2, 2);
    b.drag([p, { x: p.x + 9, y: p.y }]);
    expect(b.input.onClick).toHaveBeenCalledTimes(1);
    expect(b.scene.selectedUnit).toBeNull();
  });

  it('a sloppy tap that slides under half a tile opens the unit, as a tap does', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    // From near its right edge, so the finger ends on the next tile.
    b.drag([
      { x: 3 * T - 4, y: at(2, 2).y },
      { x: 3 * T + 8, y: at(2, 2).y },
    ]);
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    expect(b.input.isSelectionMenu()).toBe(true);
    expect(b.scene.selectedUnit).toBe(edric);
  });

  it.each([
    ['open ground', () => [makeUnit('Edric', 0, 0)]],
    ['a foe', () => [makeUnit('Brigand', 5, 5, { faction: 'enemy' })]],
    ['a unit that has acted', () => [makeUnit('Edric', 5, 5, { hasActed: true })]],
  ])('a drag from %s pans the map', (_name, units) => {
    const b = battle({ units: units() });
    b.drag([at(5, 5), at(3, 4)]);
    expect(panned(b)).toBe(true);
    expect(b.scene.selectedUnit).toBeNull();
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
  });

  it.each(['ENEMY_PHASE', 'COMBAT_RESOLVING', 'SELECTING_TARGET', 'SHOWING_FORECAST'])(
    'in %s a drag from a unit is not a unit drag',
    (state) => {
      const b = battle({ units: [makeUnit('Edric', 5, 5)] });
      b.scene.battleState = state;
      b.drag([at(5, 5), at(3, 4)]);
      expect(panned(b)).toBe(true);
      expect(b.scene.moveUnit).not.toHaveBeenCalled();
    },
  );

  it('a mouse drag never carries a unit', () => {
    const b = battle({ units: [makeUnit('Edric', 2, 2)], mobile: false });
    b.input.onClick = vi.fn();
    const mouse = (p, type) => ({ ...touch(1, p, type), pointerType: 'mouse' });
    b.scene.cursorHighlight = display();
    b.input.updatePathPreview = vi.fn();
    b.input.onPointerDown(mouse(at(2, 2), 'mousedown'));
    b.input.onPointerMove(mouse(at(4, 2), 'mousemove'));
    b.input.onPointerUp(mouse(at(4, 2), 'mouseup'));
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    expect(b.input.unitDrag.active).toBe(false);
  });

  it('a second finger sends the unit back and pinches; lifting drops nothing', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.drag([at(2, 2), at(4, 2)], { lift: false });
    expect(b.input.unitDrag.active).toBe(true);
    b.input.onPointerDown(touch(2, at(8, 2), 'touchstart'));
    b.input.onPointerMove(touch(2, at(9, 2), 'touchmove'));
    expect(b.scene.camera.zoom).toBeGreaterThan(1);
    b.input.onPointerUp(touch(2, at(9, 2), 'touchend'));
    b.input.onPointerUp(touch(1, at(4, 2), 'touchend'));
    b.frames();
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    expect([edric.col, edric.row, edric.graphic.alpha]).toEqual([2, 2, 1]);
  });

  it('a long press still opens the details, as the finger lifts; moving on carries it', () => {
    const rest = (units, state = 'PLAYER_IDLE') => {
      const b = battle({ units });
      b.scene.battleState = state;
      b.input.openHeldUnitDetails = vi.fn();
      b.input._showInspectionAtPixel = vi.fn(() => true);
      b.input.onPointerDown(touch(1, at(2, 2), 'touchstart'));
      b.scene.time.delayedCall.mock.calls.at(-1)[1](); // the hold's timer
      return b;
    };
    const lifted = rest([makeUnit('Edric', 2, 2)]);
    expect(lifted.input.openHeldUnitDetails).not.toHaveBeenCalled();
    lifted.input.onPointerUp(touch(1, at(2, 2), 'touchend'));
    expect(lifted.input.openHeldUnitDetails).toHaveBeenCalledTimes(1);
    expect(lifted.scene.selectedUnit).toBeNull();

    const edric = makeUnit('Edric', 2, 2);
    const moved = rest([edric]);
    moved.input.onPointerMove(touch(1, at(4, 2), 'touchmove'));
    moved.input.onPointerUp(touch(1, at(4, 2), 'touchend'));
    expect(moved.scene.moveUnit.mock.calls).toEqual([[edric, 4, 2]]);
    expect(moved.input.openHeldUnitDetails).not.toHaveBeenCalled();
    // The next press starts clean.
    expect(moved.scene._touchHoldTriggered).toBe(false);
    expect(moved.input.heldDetails).toBeNull();

    // Nothing to drag: at once, as ever.
    for (const extra of [{ faction: 'enemy' }, { hasActed: true }]) {
      const still = rest([makeUnit('Other', 2, 2, extra)]);
      expect(still.input.openHeldUnitDetails).toHaveBeenCalledTimes(1);
    }
  });

  it('a long press that a second finger interrupts opens nothing', () => {
    const b = battle({ units: [makeUnit('Edric', 2, 2)] });
    b.input.openHeldUnitDetails = vi.fn();
    b.input._showInspectionAtPixel = vi.fn(() => true);
    b.input.onPointerDown(touch(1, at(2, 2), 'touchstart'));
    b.scene.time.delayedCall.mock.calls.at(-1)[1]();
    b.input.onPointerDown(touch(2, at(8, 2), 'touchstart'));
    b.input.onPointerUp(touch(2, at(8, 2), 'touchend'));
    b.input.onPointerUp(touch(1, at(2, 2), 'touchend'));
    expect(b.input.openHeldUnitDetails).not.toHaveBeenCalled();
  });

  it('a touch the system cancels drops nothing', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.drag([at(2, 2), at(4, 2)], { lift: false });
    b.input.onPointerUp(touch(1, at(4, 2), 'touchcancel'));
    b.frames();
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    expect(edric.graphic.alpha).toBe(1);
  });
});

describe('dropping on a foe', () => {
  const foe = (col, row) => makeUnit('Brigand', col, row, { faction: 'enemy' });

  it('fights from the side the finger came over', () => {
    for (const side of [
      { col: 4, row: 2 },
      { col: 5, row: 1 },
      { col: 5, row: 3 },
    ]) {
      const edric = makeUnit('Edric', 2, 2, { mov: 5 });
      const b = battle({ units: [edric, foe(5, 2)] });
      b.drag([at(2, 2), at(side.col, side.row), at(5, 2)]);
      expect(b.scene.moveUnit.mock.calls).toEqual([[edric, side.col, side.row]]);
      // Then that foe's forecast, which still waits for Confirm.
      expect(b.input.tryDirectAttack.mock.calls).toEqual([[{ col: 5, row: 2 }]]);
    }
  });

  describe('with a weapon that reaches one tile or two', () => {
    const light = {
      name: 'Lightning',
      type: 'Light',
      range: '1-2',
      might: 4,
      hit: 90,
      rankRequired: 'Prof',
    };
    const sera = (extra = {}) =>
      makeUnit('Sera', 1, 2, {
        mov: 5,
        weapon: light,
        inventory: [light],
        proficiencies: [{ type: 'Light', rank: 'Prof' }],
        ...extra,
      });
    const axe = {
      name: 'Iron Axe',
      type: 'Axe',
      range: '1',
      might: 8,
      hit: 75,
      rankRequired: 'Prof',
    };
    const straight = (b) => b.drag([1, 2, 3, 4, 5, 6].map((col) => at(col, 2)));
    const against = (weapon, unit = sera()) => {
      const b = battle({ units: [unit, { ...foe(6, 2), weapon }] });
      straight(b);
      return b.scene.moveUnit.mock.calls.map(([, col, row]) => [col, row]);
    };

    it('a straight drag stops where the foe cannot answer', () => {
      expect(against(axe)).toEqual([[4, 2]]);
    });

    it('a foe that answers from both is fought from the last tile crossed', () => {
      expect(against({ ...light })).toEqual([[5, 2]]);
    });

    it('never swaps the weapon in hand for one that reaches farther', () => {
      const lance = {
        name: 'Iron Lance',
        type: 'Lance',
        range: '1',
        might: 7,
        hit: 80,
        rankRequired: 'Prof',
      };
      const javelin = {
        name: 'Javelin',
        type: 'Lance',
        range: '1-2',
        might: 6,
        hit: 65,
        rankRequired: 'Prof',
      };
      const gaspar = sera({
        weapon: lance,
        inventory: [lance, javelin],
        proficiencies: [{ type: 'Lance', rank: 'Prof' }],
      });
      expect(against(axe, gaspar)).toEqual([[5, 2]]);
    });
  });

  it('a foe already in reach is fought from where the unit stands', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric, foe(3, 2)] });
    b.drag([at(2, 2), at(3, 2)]);
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    expect(b.input.tryDirectAttack.mock.calls).toEqual([[{ col: 3, row: 2 }]]);
    expect(b.input.isSelectionMenu()).toBe(false); // the foe's tap is no longer an inspect
  });

  it('a foe out of reach, or one the fog hides, is not a target', () => {
    const far = battle({ units: [makeUnit('Edric', 0, 0), foe(8, 6)] });
    far.drag([at(0, 0), at(8, 6)]);
    expect(far.scene.moveUnit).not.toHaveBeenCalled();

    const hidden = battle({
      units: [makeUnit('Edric', 2, 2, { mov: 1 }), foe(4, 2)],
      fogged: (col) => col === 4,
    });
    hidden.drag([at(2, 2), at(3, 2), at(4, 2)]);
    expect(hidden.scene.moveUnit).not.toHaveBeenCalled();
  });

  it('a tap on a foe still only inspects on a phone', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric, foe(3, 2)] });
    b.scene.selectUnit(edric);
    expect(b.input.attackApproach({ col: 3, row: 2 })).toBeNull();
    expect(b.input.attackApproach({ col: 3, row: 2 }, { trail: [] })?.tile).toMatchObject({
      col: 2,
      row: 2,
    });
  });
});

describe('the prologue names the tile', () => {
  it('any other tile is a nudge and the unit goes back; the named one takes it', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.scene._isPrologueGateActive = () => true;
    b.scene._prologue = {
      allowsMoveTo: (col, row) => col === 4 && row === 2,
      rejectMove: vi.fn(),
    };
    b.drag([at(2, 2), at(3, 2)]);
    expect(b.scene.moveUnit).not.toHaveBeenCalled();
    expect(b.scene._prologue.rejectMove).toHaveBeenCalledTimes(1);
    b.drag([at(2, 2), at(4, 2)]);
    expect(b.scene.moveUnit.mock.calls).toEqual([[edric, 4, 2]]);
  });
});

describe('what the drag leaves behind', () => {
  it('the carried unit is not walked again, and the next ordinary move is', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    b.drag([at(2, 2), at(4, 2)]);
    expect(b.scene.stepMs).toBe(1);
    expect(playerMoveStepDuration(b.scene)).toBe(MOVE_STEP_MS);
    expect(b.listeners.size).toBe(0);
  });

  it('the unit is solid again and the double is gone, however the drag ends', () => {
    const ends = {
      drop: (b) => b.drag([at(2, 2), at(4, 2)]),
      'bad drop': (b) => b.drag([at(2, 2), at(9, 7)]),
      'a dialogue takes over': (b) => {
        b.drag([at(2, 2), at(4, 2)], { lift: false });
        b.scene.isStoryInputLocked = () => true;
        b.frames();
      },
      'the screen turns': (b) => {
        b.drag([at(2, 2), at(4, 2)], { lift: false });
        b.input.invalidatePointerGestures();
        b.frames();
      },
      'the scene closes': (b) => {
        b.drag([at(2, 2), at(4, 2)], { lift: false });
        b.input.destroy();
      },
    };
    for (const [name, end] of Object.entries(ends)) {
      const edric = makeUnit('Edric', 2, 2);
      const b = battle({ units: [edric] });
      end(b);
      expect(b.scene.made.length, name).toBeGreaterThan(0);
      expect(edric.graphic.alpha, name).toBe(1);
      expect(
        b.scene.made.every((o) => o.destroy.mock.calls.length === 1),
        name,
      ).toBe(true);
    }
  });

  it('the map shows the unit in hand, its ring and one lit tile, and nothing else', () => {
    const parts = () => display();
    const edric = makeUnit('Edric', 2, 2, {
      hpBar: { bg: parts(), fill: parts() },
      affixPips: [parts()],
      _conditionIcons: { poison: parts() },
      factionIndicator: parts(),
    });
    const b = battle({ units: [edric] });
    const worn = [
      edric.graphic,
      edric.hpBar.bg,
      edric.hpBar.fill,
      edric.affixPips[0],
      edric._conditionIcons.poison,
    ];
    b.scene.grid.showPath = vi.fn();
    b.drag([at(2, 2), at(4, 2)], { lift: false });
    b.frames();
    expect(worn.map((o) => o.alpha)).toEqual([0, 0, 0, 0, 0]);
    expect(edric.factionIndicator.alpha).toBe(1);
    // At its own size, just above the finger.
    const [copy, mark] = b.scene.made;
    expect([copy.scaleX, copy.scaleY]).toEqual([1, 1]);
    expect(copy.x).toBeCloseTo(at(4, 2).x, 0);
    expect(copy.y).toBeLessThan(at(4, 2).y - 20);
    expect(copy.y).toBeGreaterThan(at(4, 2).y - 40);
    // The tile it would stand on is lit; no walk is drawn to it.
    expect(mark.fillRect.mock.calls.at(-1)).toEqual([4 * T, 2 * T, T, T]);
    expect(mark.visible).toBe(true);
    expect(b.input._showPreviewPath).not.toHaveBeenCalled();
    expect(b.scene.grid.showPath).not.toHaveBeenCalled();
    b.input.onPointerMove(touch(1, at(9, 7), 'touchmove'));
    expect(mark.visible).toBe(false);
    b.input.onPointerUp(touch(1, at(9, 7), 'touchend'));
    b.frames();
    expect(worn.map((o) => o.alpha)).toEqual([1, 1, 1, 1, 1]);
  });

  it('over a foe the corners frame the foe, and the light and the words are for its side', () => {
    const edric = makeUnit('Edric', 2, 2, { mov: 5 });
    const brigand = makeUnit('Brigand', 5, 2, { faction: 'enemy' });
    const b = battle({ units: [edric, brigand] });
    b.scene._threatSight = { sync: vi.fn() };
    b.drag([at(2, 2), at(5, 1), at(5, 2)], { lift: false });
    const mark = b.scene.made[1];
    expect(mark.fillRect.mock.calls.at(-1)).toEqual([5 * T, 1 * T, T, T]);
    const corners = mark.moveTo.mock.calls.slice(-4);
    const middle = (i) =>
      (Math.min(...corners.map((c) => c[i])) + Math.max(...corners.map((c) => c[i]))) / 2;
    expect([middle(0), middle(1)]).toEqual([at(5, 2).x, at(5, 2).y]);
    const ink = () => mark.lineStyle.mock.calls.at(-1)[1];
    const red = ink();
    expect(b.input.refreshTileInfo.mock.calls.at(-1)).toEqual([5, 1]);
    expect(b.scene._threatFocusTile).toEqual({ col: 5, row: 1 });
    // Red over a foe, so a strike never looks like a step.
    b.input.onPointerMove(touch(1, at(4, 2), 'touchmove'));
    expect(ink()).not.toBe(red);
  });

  it('draws without touching the battle stream', () => {
    const b = battle({ units: [makeUnit('Edric', 2, 2)] });
    const stream = vi.spyOn(Math, 'random');
    b.drag([at(2, 2), at(3, 2), at(9, 7)]);
    expect(b.scene.made.length).toBeGreaterThan(0);
    expect(stream).not.toHaveBeenCalled();
  });

  it('a drawing that fails never stops the move', () => {
    const edric = makeUnit('Edric', 2, 2);
    const b = battle({ units: [edric] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    b.scene.add.image = () => {
      throw new Error('no texture');
    };
    b.drag([at(2, 2), at(4, 2)]);
    expect([edric.col, edric.row, edric.graphic.alpha]).toEqual([4, 2, 1]);
    expect(b.scene._carriedMove).toBe(false);
  });
});

describe('unitDragModel', () => {
  const board = { offsetX: 0, offsetY: 0, tileSize: 32, displayCols: 4, displayRows: 3 };

  it('a finger on a border keeps the tile it was on until it is clearly past', () => {
    const on = (px, current) => dragCell({ ...board, px, py: 16, current, margin: 4 });
    expect(on(31, null)).toEqual({ dc: 0, dr: 0 });
    expect(on(35, { dc: 0, dr: 0 })).toEqual({ dc: 0, dr: 0 });
    expect(on(37, { dc: 0, dr: 0 })).toEqual({ dc: 1, dr: 0 });
    expect(on(29, { dc: 1, dr: 0 })).toEqual({ dc: 1, dr: 0 });
    expect(on(140, { dc: 3, dr: 0 })).toBeNull();
    expect(on(-1, null)).toBeNull();
  });

  it('the landing mark shows round a fingertip on small tiles, and inside the tile on big', () => {
    expect(dropMarkSize({ tileWorld: 32, worldPerCss: 1.25 })).toBe(57.5);
    expect(dropMarkSize({ tileWorld: 32, worldPerCss: 0.5 })).toBe(29);
  });

  it('the carried unit rides just above the finger but never off the top of the view', () => {
    // Its feet (half a tile down) stay above the middle of a fingertip.
    expect(carryPoint({ x: 50, y: 200, worldPerCss: 1, top: 0, tileWorld: 32 })).toEqual({
      x: 50,
      y: 166,
    });
    expect(carryPoint({ x: 50, y: 20, worldPerCss: 1, top: 0, tileWorld: 32 })).toEqual({
      x: 50,
      y: 16,
    });
  });

  it('the view follows only near its edge, toward that edge, and never in a tiny view', () => {
    const view = { left: 0, top: 0, right: 300, bottom: 200 };
    const pan = (x, y) => edgePan({ x, y, view, worldPerCss: 1, dt: 16 });
    expect(pan(150, 100)).toEqual({ dx: 0, dy: 0 });
    expect(pan(295, 100).dx).toBeGreaterThan(0);
    expect(pan(5, 100).dx).toBeLessThan(0);
    expect(pan(150, 5).dy).toBeLessThan(0);
    expect(pan(150, 195).dy).toBeGreaterThan(0);
    expect(Math.abs(pan(299, 100).dx)).toBeGreaterThan(Math.abs(pan(275, 100).dx));
    const small = { left: 0, top: 0, right: 60, bottom: 60 };
    expect(edgePan({ x: 59, y: 30, view: small, worldPerCss: 1, dt: 16 })).toEqual({
      dx: 0,
      dy: 0,
    });
  });

  it('the trail remembers each tile once, in the order last crossed', () => {
    let trail = [];
    for (const [col, row] of [
      [0, 0],
      [1, 0],
      [0, 0],
      [0, 1],
    ])
      trail = addToTrail(trail, { col, row });
    expect(trail).toEqual([
      { col: 1, row: 0 },
      { col: 0, row: 0 },
      { col: 0, row: 1 },
    ]);
    expect(approachFromTrail(trail, (t) => t.row === 0)).toEqual({ col: 0, row: 0 });
    expect(approachFromTrail(trail, () => false)).toBeNull();
  });
});
