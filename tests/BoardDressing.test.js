// The board's dressing (graphics pass, Nov 2026): range overlays drawn as regions, the
// walk ribbon, the board frame and the moving river. All presentation: each test names
// a way the drawing could go wrong or leak into the game.
import { describe, expect, it, vi } from 'vitest';
import { Grid } from '../src/engine/Grid.js';
import { TILE_SIZE } from '../src/utils/constants.js';
import {
  planRange,
  planPath,
  PATH_STYLE,
  dashSegments,
  lighten,
  RANGE_STYLE,
} from '../src/ui/rangeDressingModel.js';
import { RangeDressing, attachRangeDressing } from '../src/ui/RangeDressing.js';
import {
  planBoardFrame,
  planBounds,
  paintFramePlan,
  FRAME_STYLE,
  FRAME_COLORS,
} from '../src/ui/boardFrameModel.js';
import { boardRect, BoardFrame } from '../src/ui/BoardFrame.js';
import { animatedBounds, collectWater, waterFrame, hash3 } from '../src/art/terrain/waterMotion.js';
import { renderBattlefieldTerrain } from '../src/art/terrain/index.js';
import { G } from '../src/art/terrain/biomes.js';
import { rampPosition } from '../src/art/terrain/palette.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
const PLAIN = gameData.terrain.findIndex((t) => t.name === 'Plain');
const S = TILE_SIZE;
const centre = (col, row) => ({ x: col * S + S / 2, y: row * S + S / 2 });
const area = (list) => list.reduce((sum, [, , w, h]) => sum + w * h, 0);
const inside = ([x, y, w, h], box) =>
  x >= box.x && y >= box.y && x + w <= box.x + box.width && y + h <= box.y + box.height;

describe('planRange', () => {
  it('rims only the outside of a region: a 2x2 block has no rim on its shared edges', () => {
    const plan = planRange([centre(0, 0), centre(1, 0), centre(0, 1), centre(1, 1)], S);
    expect(plan.fills).toHaveLength(4);
    // Perimeter 8 tile edges, each one rim strip of S x rim.
    expect(plan.rims).toHaveLength(8);
    expect(area(plan.rims)).toBe(8 * S * RANGE_STYLE.rim);
    const box = { x: 0, y: 0, width: 2 * S, height: 2 * S };
    for (const rim of plan.rims) expect(inside(rim, box)).toBe(true);
    // Under-strokes sit just outside the region, never over its tiles.
    for (const under of plan.unders) expect(inside(under, box)).toBe(false);
    // One seam between each pair of neighbours (4 pairs).
    expect(plan.seams).toHaveLength(4);
  });

  it('joins the rim where the border turns into the region (an L has one corner block)', () => {
    const plan = planRange([centre(0, 0), centre(0, 1), centre(1, 1)], S);
    const blocks = plan.rims.filter(([, , w, h]) => w === RANGE_STYLE.rim && h === RANGE_STYLE.rim);
    expect(blocks).toHaveLength(1);
    // The inner corner is the top-right of tile (0,1).
    expect(blocks[0].slice(0, 2)).toEqual([S - RANGE_STYLE.rim, S]);
  });

  it('draws no rim round a quiet tile inside the region and washes it apart', () => {
    const ring = [];
    for (let c = 0; c < 3; c++)
      for (let r = 0; r < 3; r++) if (c !== 1 || r !== 1) ring.push(centre(c, r));
    const holed = planRange(ring, S);
    const whole = planRange(ring, S, RANGE_STYLE, { quiet: [centre(1, 1)] });
    expect(holed.rims.length).toBeGreaterThan(whole.rims.length);
    expect(whole.rims).toHaveLength(12); // the 3x3 square's perimeter only
    expect(whole.quiets).toEqual([[S, S, S, S]]);
    expect(whole.fills).toHaveLength(8);
  });

  it('leaves the border beside another layer to that layer', () => {
    const alone = planRange([centre(1, 0)], S);
    const beside = planRange([centre(1, 0)], S, RANGE_STYLE, { beside: [centre(0, 0)] });
    expect(alone.rims).toHaveLength(4);
    expect(beside.rims).toHaveLength(3);
    expect(beside.fills).toHaveLength(1); // the other layer's tile is not filled here
    expect(beside.seams).toHaveLength(0); // nor seamed
  });

  it('ignores a duplicate tile', () => {
    expect(planRange([centre(2, 2), centre(2, 2)], S).fills).toHaveLength(1);
  });
});

describe('planPath', () => {
  it('has no ribbon for a path that goes nowhere', () => {
    expect(planPath([centre(0, 0)])).toBeNull();
    expect(planPath([])).toBeNull();
  });

  it('points the arrowhead along the last step, whichever way the path turns', () => {
    const cases = [
      [[centre(0, 0), centre(1, 0)], 1, 0],
      [[centre(1, 0), centre(0, 0)], -1, 0],
      [[centre(0, 0), centre(1, 0), centre(1, 1)], 0, 1],
      [[centre(0, 1), centre(0, 0)], 0, -1],
    ];
    for (const [points, dx, dy] of cases) {
      const plan = planPath(points);
      const end = points[points.length - 1];
      const [tip, a, b] = plan.head;
      const base = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      expect(Math.sign(Math.round(tip.x - base.x))).toBe(dx);
      expect(Math.sign(Math.round(tip.y - base.y))).toBe(dy);
      // The tip stays inside the destination tile.
      expect(Math.abs(tip.x - end.x)).toBeLessThan(S / 2);
      expect(Math.abs(tip.y - end.y)).toBeLessThan(S / 2);
      // The ribbon starts on the unit's own tile.
      expect(plan.points[0]).toEqual(points[0]);
    }
  });
});

describe('the walk thread', () => {
  const path = [centre(3, 3), centre(2, 3), centre(2, 2), centre(2, 1), centre(3, 1)];
  const plan = planPath(path);
  const corners = ([x, y, w, h]) => [
    [x, y],
    [x + w - 1, y],
    [x, y + h - 1],
    [x + w - 1, y + h - 1],
  ];
  /** Every corner pixel of `r` lies in some rectangle of `layer`. */
  const covered = (r, layer) =>
    corners(r).every(([px, py]) =>
      layer.some(([X, Y, W, H]) => px >= X && px < X + W && py >= Y && py < Y + H),
    );

  it('is whole pixels, and stays on the tiles it passes', () => {
    const tiles = path.map((p) => [p.x - S / 2, p.y - S / 2, S, S]);
    for (const layer of [plan.ink, plan.body, plan.shade, plan.core]) {
      expect(layer.length).toBeGreaterThan(0);
      for (const r of layer) {
        for (const v of r) expect(Number.isInteger(v)).toBe(true);
        expect(r[2] > 0 && r[3] > 0).toBe(true);
        // every corner of the rectangle lies on some tile of the path
        const [x, y, w, h] = r;
        for (const [px, py] of [
          [x, y],
          [x + w - 1, y],
          [x, y + h - 1],
          [x + w - 1, y + h - 1],
        ])
          expect(tiles.some(([X, Y]) => px >= X && px < X + S && py >= Y && py < Y + S)).toBe(true);
      }
    }
  });

  it('inks every part of the thread: body, stitches and core each lie inside the ink', () => {
    for (const r of plan.body) expect(covered(r, plan.ink)).toBe(true);
    for (const r of [...plan.shade, ...plan.core]) expect(covered(r, plan.body)).toBe(true);
    // and the ink shows all round: no body pixel on the ink's own outer edge
    for (const r of plan.body) {
      const [x, y, w, h] = r;
      expect(covered([x - 1, y - 1, w + 2, h + 2], plan.ink)).toBe(true);
    }
  });

  it('ends in a head wider than the thread that narrows to its tip', () => {
    const end = path[path.length - 1]; // the last step runs right
    const head = plan.body.filter(([x, , w]) => w === 2 && x >= end.x - PATH_STYLE.head);
    const heights = head.sort((a, b) => a[0] - b[0]).map((r) => r[3]);
    expect(Math.max(...heights)).toBeGreaterThan(PATH_STYLE.width * 2);
    expect(heights[heights.length - 1]).toBeLessThan(PATH_STYLE.width);
    for (let i = 2; i < heights.length; i++) expect(heights[i]).toBeLessThan(heights[i - 1]);
  });

  it('stitches the whole length at an even spacing, round the corners too', () => {
    const steps = path.length - 1;
    const expected = (steps * S) / PATH_STYLE.stitchEvery;
    expect(Math.abs(plan.shade.length - expected)).toBeLessThanOrEqual(2);
  });
});

describe('dashSegments', () => {
  it('covers dash/(dash+gap) of a line and carries the pattern round a corner', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 45, y: 0 },
      { x: 45, y: 45 },
    ];
    const dashes = dashSegments(line, 5, 4);
    const drawn = dashes.reduce((sum, [x1, y1, x2, y2]) => sum + Math.hypot(x2 - x1, y2 - y1), 0);
    expect(drawn).toBeCloseTo(50, 5); // 90 px of line: ten whole 5 px dashes
    for (const [x1, y1, x2, y2] of dashes)
      expect(Math.hypot(x2 - x1, y2 - y1)).toBeLessThanOrEqual(5);
  });
});

describe('lighten', () => {
  it('moves each channel toward white and keeps black and white fixed points', () => {
    expect(lighten(0x000000, 0)).toBe(0x000000);
    expect(lighten(0x000000, 1)).toBe(0xffffff);
    expect(lighten(0x3366cc, 0.5)).toBe(0x99b3e6);
  });
});

// --- The drawing, against a fake scene -------------------------------------------------

function fakeScene({ reduceMotion = false, failGraphics = false } = {}) {
  const graphics = [];
  const tweens = [];
  const rect = (x, y, w, h, fill, alpha) => ({
    x,
    y,
    w,
    h,
    fill,
    alpha,
    destroyed: false,
    setAlpha(a) {
      this.alpha = a;
      return this;
    },
    setStrokeStyle() {
      return this;
    },
    setDepth(d) {
      this.depth = d;
      return this;
    },
    destroy() {
      this.destroyed = true;
    },
  });
  const makeGraphics = () => {
    if (failGraphics) throw new Error('no graphics');
    const g = {
      rects: [],
      alpha: 1,
      destroyed: false,
      scene: true,
      setDepth(d) {
        this.depth = d;
        return this;
      },
      setAlpha(a) {
        this.alpha = a;
        return this;
      },
      clear() {
        this.rects = [];
      },
      fillStyle(color, alpha) {
        this.style = { color, alpha };
      },
      fillRect(x, y, w, h) {
        this.rects.push([x, y, w, h, this.style.color, this.style.alpha]);
      },
      lineStyle() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      strokePath() {},
      lineBetween() {},
      fillTriangle() {},
      fillCircle() {},
      destroy() {
        this.destroyed = true;
        this.scene = null;
      },
    };
    graphics.push(g);
    return g;
  };
  const stub = () => new Proxy({}, { get: () => () => stub() });
  return {
    graphics,
    cameras: { main: { width: 640, height: 480 } },
    registry: { get: () => ({ getReduceMotion: () => reduceMotion }) },
    add: { rectangle: rect, graphics: makeGraphics, image: stub, text: stub, container: stub },
    textures: { exists: () => false },
    tweens: {
      add: (cfg) => {
        const tween = { ...cfg, removed: false, remove: () => (tween.removed = true) };
        tweens.push(tween);
        return tween;
      },
      killTweensOf: () => {},
    },
    tweenLog: tweens,
  };
}

function makeGrid(scene, cols = 6, rows = 5) {
  const map = Array.from({ length: rows }, () => Array(cols).fill(PLAIN));
  return new Grid(scene, cols, rows, gameData.terrain, map, false);
}

/** A reach as Grid.computeMovementRange returns it: Map of "col,row" -> entry. */
function reach(entries) {
  return new Map(entries.map(([col, row, more = {}]) => [`${col},${row}`, { cost: 1, ...more }]));
}

describe('RangeDressing on a grid', () => {
  const RANGE = reach([
    [2, 2],
    [3, 2],
    [2, 3],
    [3, 3, { stoppable: false }],
    [1, 2],
  ]);

  it("keeps the grid's highlight list (count and positions) and hides those rectangles", () => {
    const plain = makeGrid(fakeScene());
    plain.showMovementRange(RANGE, 2, 2);
    const scene = fakeScene();
    const grid = makeGrid(scene);
    attachRangeDressing(scene, grid);
    grid.showMovementRange(RANGE, 2, 2);
    expect(grid.highlightTiles.map((h) => [h.x, h.y])).toEqual(
      plain.highlightTiles.map((h) => [h.x, h.y]),
    );
    expect(grid.highlightTiles).toHaveLength(3); // not the unit's tile, not the pass-through one
    for (const h of grid.highlightTiles) expect(h.alpha).toBe(0);
    for (const h of plain.highlightTiles) expect(h.alpha).toBe(0.4);
    // Once spread, the region covers the stoppable tiles in full and the two quiet ones thinly.
    scene.tweenLog[0].onComplete();
    const fill = scene.graphics[0];
    const washes = fill.rects.filter(([, , w, h]) => w === S && h === S);
    expect(washes.filter(([, , , , , a]) => a === RANGE_STYLE.fillAlpha)).toHaveLength(3);
    expect(washes.filter(([, , , , , a]) => a === RANGE_STYLE.quietAlpha)).toHaveLength(2);
  });

  it("spreads from the unit's tile: a near tile is lit before a far one, and none is left out", () => {
    const scene = fakeScene();
    const grid = makeGrid(scene);
    attachRangeDressing(scene, grid);
    const line = reach([0, 1, 2, 3, 4].map((col) => [col, 2]));
    grid.showMovementRange(line, 0, 2);
    const spread = scene.tweenLog[0];
    const alphaAt = (col) => {
      const { x, y } = grid.gridToPixel(col, 2);
      const tile = scene.graphics[0].rects.find(
        ([rx, ry, w, h]) => w === S && h === S && rx === x - S / 2 && ry === y - S / 2,
      );
      return tile?.[5] ?? 0;
    };
    spread.targets.front = 2.5;
    spread.onUpdate();
    expect(alphaAt(1)).toBeGreaterThan(alphaAt(2));
    expect(alphaAt(2)).toBeGreaterThan(0);
    expect(alphaAt(4)).toBe(0);
    spread.onComplete();
    for (const col of [1, 2, 3, 4]) expect(alphaAt(col)).toBe(RANGE_STYLE.fillAlpha);
    // A range replaced mid-spread draws nothing more.
    grid.clearHighlights();
    const after = scene.graphics[0].rects.length;
    spread.onUpdate();
    expect(scene.graphics[0].rects).toHaveLength(after);
  });

  it('removes every drawing when the highlights are cleared, and on a second selection', () => {
    const scene = fakeScene();
    const grid = makeGrid(scene);
    attachRangeDressing(scene, grid);
    grid.showMovementRange(RANGE, 2, 2);
    grid.showAttackRange([{ col: 4, row: 2 }]);
    grid.showMovementRange(RANGE, 2, 2); // reselect: the old move region must go
    expect(scene.graphics.filter((g) => !g.destroyed)).toHaveLength(4); // move + attack, 2 each
    grid.clearHighlights();
    grid.clearAttackHighlights();
    expect(scene.graphics.filter((g) => !g.destroyed)).toHaveLength(0);
    expect(grid.rangeDressing.layers.size).toBe(0);
    for (const t of scene.tweenLog) expect(t.removed).toBe(true);
  });

  it('does not animate under Reduce motion', () => {
    const scene = fakeScene({ reduceMotion: true });
    const grid = makeGrid(scene);
    attachRangeDressing(scene, grid);
    grid.showMovementRange(RANGE, 2, 2);
    expect(scene.tweenLog).toHaveLength(0);
    for (const g of scene.graphics) expect(g.alpha).toBe(1);
  });

  it('falls back to the plain rectangles when drawing fails', () => {
    const scene = fakeScene({ failGraphics: true });
    const grid = makeGrid(scene);
    grid.rangeDressing = new RangeDressing(scene);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    grid.showMovementRange(RANGE, 2, 2);
    grid.showPath([
      { col: 2, row: 2 },
      { col: 1, row: 2 },
    ]);
    warn.mockRestore();
    for (const h of grid.highlightTiles) expect(h.alpha).not.toBe(0);
    expect(grid.pathTiles).toHaveLength(1); // the old dot for the one step
  });

  it('draws the walk as one object the grid clears with its path', () => {
    const scene = fakeScene();
    const grid = makeGrid(scene);
    attachRangeDressing(scene, grid);
    grid.showPath([
      { col: 2, row: 2 },
      { col: 1, row: 2 },
      { col: 1, row: 1 },
    ]);
    grid.showSlidePath([
      { col: 1, row: 1 },
      { col: 1, row: 0 },
    ]);
    expect(grid.pathTiles).toHaveLength(2);
    const drawn = [...grid.pathTiles];
    grid.clearPath();
    expect(grid.pathTiles).toHaveLength(0);
    for (const g of drawn) expect(g.destroyed).toBe(true);
  });

  it('leaves the Warp guide (its own outlined squares) alone', () => {
    const scene = fakeScene();
    const grid = makeGrid(scene);
    attachRangeDressing(scene, grid);
    grid.showRelocateGuide({ col: 0, row: 0 }, [{ col: 1, row: 1 }], { reduceMotion: true });
    expect(scene.graphics).toHaveLength(0);
    expect(grid.attackHighlightTiles[0].alpha).toBe(0.35);
  });
});

describe('the board frame', () => {
  const rect = { x: 64, y: 32, width: 20 * S, height: 13 * S };
  const plan = planBoardFrame(rect);

  it('keeps the border and skirt off the map and the shade on it', () => {
    const overlaps = ([x, y, w, h]) =>
      x < rect.x + rect.width && x + w > rect.x && y < rect.y + rect.height && y + h > rect.y;
    for (const r of [...plan.border, ...plan.skirt]) expect(overlaps(r)).toBe(false);
    for (const r of plan.shade) expect(inside(r, rect)).toBe(true);
    expect(plan.skirt.length).toBeGreaterThan(0);
  });

  it('never reaches further than its skirt (the margin round a phone board is small)', () => {
    const reachOut = FRAME_STYLE.skirt + FRAME_STYLE.gap + 2 + FRAME_STYLE.cell;
    for (const [x, y, w, h] of [...plan.border, ...plan.skirt, ...plan.corners]) {
      expect(x).toBeGreaterThanOrEqual(rect.x - reachOut);
      expect(y).toBeGreaterThanOrEqual(rect.y - reachOut);
      expect(x + w).toBeLessThanOrEqual(rect.x + rect.width + reachOut);
      expect(y + h).toBeLessThanOrEqual(rect.y + rect.height + reachOut);
    }
  });

  it('shades the map lightly: the darkest step stays well short of hiding a tile edge', () => {
    for (const [, , , , , alpha] of plan.shade) expect(alpha).toBeLessThanOrEqual(0.35);
    // Each strip's distance in from the edge it lies along.
    const depth = Math.max(
      ...plan.shade.map(([x, y, w, h]) =>
        Math.min(x - rect.x, y - rect.y, rect.x + rect.width - x - w, rect.y + rect.height - y - h),
      ),
    );
    expect(depth).toBeLessThan(S / 4);
  });

  it('measures the board from the grid as drawn', () => {
    const grid = makeGrid(fakeScene(), 6, 5);
    const r = boardRect(grid);
    const first = grid.gridToPixel(0, 0);
    expect(r.x).toBe(first.x - S / 2);
    expect(r.y).toBe(first.y - S / 2);
    expect(r.width).toBe(6 * S);
    expect(r.height).toBe(5 * S);
  });

  // A tiny RGBA raster standing in for a 2D canvas: source-over blending, as both the
  // canvas and the frame's old Graphics blend.
  const raster = (width, height) => {
    const px = new Float64Array(width * height * 4);
    return {
      px,
      width,
      fillStyle: '',
      fillRect(x, y, w, h) {
        const [r, g, b, a] = this.fillStyle.match(/[\d.]+/g).map(Number);
        for (let yy = Math.max(0, y); yy < Math.min(height, y + h); yy++) {
          for (let xx = Math.max(0, x); xx < Math.min(width, x + w); xx++) {
            const i = (yy * width + xx) * 4;
            const da = px[i + 3];
            const oa = a + da * (1 - a);
            for (const [k, c] of [
              [0, r],
              [1, g],
              [2, b],
            ])
              px[i + k] = oa ? (c * a + px[i + k] * da * (1 - a)) / oa : 0;
            px[i + 3] = oa;
          }
        }
      },
    };
  };

  it('bakes every rectangle into its texture, blended in the order it was drawn', () => {
    const small = planBoardFrame({ x: 40, y: 40, width: 4 * S, height: 3 * S });
    const lists = [small.shade, small.corners];
    const b = planBounds(...lists);
    const ctx = raster(b.width, b.height);
    paintFramePlan(ctx, small.shade, b.x, b.y);
    paintFramePlan(ctx, small.corners, b.x, b.y);
    // Expected pixels, worked out from the entries alone: alpha-over each entry that
    // covers the pixel, in list order.
    const expectAt = (wx, wy) => {
      let a = 0;
      let rgb = [0, 0, 0];
      for (const [x, y, w, h, color, alpha] of [...small.shade, ...small.corners]) {
        if (wx < x || wx >= x + w || wy < y || wy >= y + h) continue;
        const c = FRAME_COLORS[color];
        const src = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
        const oa = alpha + a * (1 - alpha);
        rgb = rgb.map((v, k) => (src[k] * alpha + v * a * (1 - alpha)) / oa);
        a = oa;
      }
      return [rgb, a];
    };
    let checked = 0;
    for (let wy = b.y; wy < b.y + b.height; wy += 3) {
      for (let wx = b.x; wx < b.x + b.width; wx += 3) {
        const [rgb, a] = expectAt(wx, wy);
        const i = ((wy - b.y) * b.width + (wx - b.x)) * 4;
        expect(ctx.px[i + 3]).toBeCloseTo(a, 6);
        if (a > 0) {
          for (let k = 0; k < 3; k++) expect(ctx.px[i + k]).toBeCloseTo(rgb[k], 4);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('holds every rectangle inside its bounds', () => {
    const b = planBounds(plan.skirt, plan.border);
    for (const r of [...plan.skirt, ...plan.border]) expect(inside(r, b)).toBe(true);
    expect(planBounds([])).toBeNull();
  });

  it('shows the frame as two still images, never as Graphics redrawn every frame', () => {
    const textures = new Map();
    const images = [];
    let graphicsMade = 0;
    const scene = {
      textures: {
        createCanvas(key, w, h) {
          const tex = { key, w, h, ctx: raster(w, h), refreshed: 0 };
          tex.getContext = () => tex.ctx;
          tex.refresh = () => tex.refreshed++;
          textures.set(key, tex);
          return tex;
        },
        exists: (key) => textures.has(key),
        remove: (key) => textures.delete(key),
      },
      add: {
        image(x, y, key) {
          const img = { x, y, key, scene, destroyed: false };
          img.setOrigin = () => img;
          img.setDepth = (d) => ((img.depth = d), img);
          img.destroy = () => ((img.destroyed = true), (img.scene = null));
          images.push(img);
          return img;
        },
        graphics() {
          graphicsMade++;
          throw new Error('the frame must not be drawn as Graphics');
        },
      },
    };
    const grid = makeGrid(fakeScene(), 6, 5);
    const frame = new BoardFrame(scene, grid).create();
    expect(graphicsMade).toBe(0);
    expect(images.map((i) => i.depth)).toEqual([-1, 0.7]);
    for (const img of images) {
      const tex = textures.get(img.key);
      expect(tex.refreshed).toBe(1);
      expect(tex.ctx.px.some((v, i) => i % 4 === 3 && v > 0)).toBe(true);
    }
    frame.destroy();
    expect(images.every((i) => i.destroyed)).toBe(true);
    expect(textures.size).toBe(0);
  });

  it('releases its textures when the scene shuts down (a re-opened battle makes a new frame)', () => {
    const textures = new Map();
    const handlers = {};
    const scene = {
      events: {
        once: (name, fn) => (handlers[name] = fn),
        off: (name, fn) => handlers[name] === fn && delete handlers[name],
      },
      textures: {
        createCanvas(key, w, h) {
          const tex = { ctx: raster(w, h), getContext: () => tex.ctx, refresh() {} };
          textures.set(key, tex);
          return tex;
        },
        exists: (key) => textures.has(key),
        remove: (key) => textures.delete(key),
      },
      add: {
        image() {
          const img = { scene, setOrigin: () => img, setDepth: () => img, destroy() {} };
          return img;
        },
      },
    };
    const grid = makeGrid(fakeScene(), 6, 5);
    for (let reopen = 0; reopen < 3; reopen++) {
      new BoardFrame(scene, grid).create();
      expect(textures.size).toBe(2);
      handlers.shutdown(); // the scene shuts down before it is opened again
    }
    expect(textures.size).toBe(0);
  });
});

describe('moving water', () => {
  const names = [
    ['Plain', 'Water', 'Water', 'Water', 'Plain'],
    ['Plain', 'Water', 'Bridge', 'Water', 'Plain'],
    ['Plain', 'Water', 'Water', 'Water', 'Plain'],
    ['Plain', 'Plain', 'Plain', 'Plain', 'Plain'],
  ];
  const state = renderBattlefieldTerrain({ names, biome: 'grassland', seed: 7 }).state;
  const water = collectWater(state);

  it('redraws a box that holds every moving pixel, and only the rows with water', () => {
    const box = animatedBounds(state.W, water);
    const out = new Uint32Array(state.W * state.H);
    for (let t = 0; t < 4000; t += 125) waterFrame(water, out, t);
    for (let i = 0; i < out.length; i++) {
      if (!out[i]) continue;
      const x = i % state.W;
      const y = Math.floor(i / state.W);
      expect(x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height).toBe(
        true,
      );
    }
    // The bottom row is all plain: the box stops well short of it.
    expect(box.y + box.height).toBeLessThan(state.H - state.H / 8);
    expect(animatedBounds(state.W, { count: 0, index: [] })).toBeNull();
  });

  it('finds open water only: never land, never a bridge deck', () => {
    expect(water.count).toBeGreaterThan(500);
    for (let k = 0; k < water.count; k++) {
      const i = water.index[k];
      expect(state.mat[i]).toBe(G.WATER);
      expect(rampPosition(state.idx[i])[0]).toBe('tide');
    }
    // The bridge cell (col 2, row 1) keeps most of its pixels out of the list.
    const cell = 24;
    let onBridge = 0;
    for (let k = 0; k < water.count; k++)
      if (Math.floor(water.x[k] / cell) === 2 && Math.floor(water.y[k] / cell) === 1) onBridge++;
    expect(onBridge).toBeLessThan((cell * cell) / 2);
  });

  it('writes only water pixels, moves with time, and repeats exactly for the same time', () => {
    const frame = (t) => {
      const out = new Uint32Array(state.W * state.H);
      const lit = waterFrame(water, out, t);
      return { out, lit };
    };
    const a = frame(1000);
    const again = frame(1000);
    const later = frame(3000);
    expect(a.lit).toBeGreaterThan(0);
    expect(Array.from(a.out)).toEqual(Array.from(again.out));
    expect(Array.from(a.out)).not.toEqual(Array.from(later.out));
    const isWater = new Uint8Array(state.W * state.H);
    for (let k = 0; k < water.count; k++) isWater[water.index[k]] = 1;
    for (let i = 0; i < a.out.length; i++) if (a.out[i]) expect(isWater[i]).toBe(1);
    // Mostly still water: the streaks and foam are an accent, not a repaint.
    expect(a.lit / water.count).toBeLessThan(0.25);
  });

  it('clears a pixel it lit once the streak has passed', () => {
    const out = new Uint32Array(state.W * state.H);
    waterFrame(water, out, 0);
    const before = out.slice();
    waterFrame(water, out, 5000);
    const fresh = new Uint32Array(state.W * state.H);
    waterFrame(water, fresh, 5000);
    expect(Array.from(out)).toEqual(Array.from(fresh));
    expect(Array.from(out)).not.toEqual(Array.from(before));
  });

  it('never draws from Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    waterFrame(collectWater(state), new Uint32Array(state.W * state.H), 1234);
    hash3(1, 2, 3);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
