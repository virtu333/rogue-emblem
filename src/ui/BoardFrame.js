// BoardFrame.js — seats the battlefield in its surroundings (presentation only).
//
// The map used to end in a hard cut against the scene's flat background. The frame
// gives it an edge: outside, the ground thins out into the dark in a dithered skirt and
// a thin ink-and-ember border runs round the board with a diamond at each corner (the
// menus' own ornament); inside, a narrow shade along the border sets the map down into
// its frame. Shapes come from boardFrameModel.js.
//
// Painted once per grid into two canvas textures, shown as two Images. The frame was
// once two Graphics of about 17,000 rectangles, which Phaser re-tessellates every frame
// (a third of an idle battle's frame on a slow phone); an Image costs one quad. If a
// texture can't be made (a host without canvases), the Graphics stand in.

import { TILE_SIZE } from '../utils/constants.js';
import { planBoardFrame, planBounds, paintFramePlan, FRAME_COLORS } from './boardFrameModel.js';

// The skirt and border sit under the tiles; the inner shade sits over the tiles and the
// liquid shimmer (0.5) but under the fog (3), the ranges (5) and the units.
const OUTER_DEPTH = -1;
const INNER_DEPTH = 0.7;

/** The board's rectangle in world pixels, as drawn (a portrait board is turned). */
export function boardRect(grid) {
  const corners = [
    grid.gridToPixel(0, 0),
    grid.gridToPixel(grid.cols - 1, 0),
    grid.gridToPixel(0, grid.rows - 1),
    grid.gridToPixel(grid.cols - 1, grid.rows - 1),
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const half = TILE_SIZE / 2;
  const x = Math.min(...xs) - half;
  const y = Math.min(...ys) - half;
  return { x, y, width: Math.max(...xs) + half - x, height: Math.max(...ys) + half - y };
}

let frameSerial = 0;

export class BoardFrame {
  constructor(scene, grid) {
    this.scene = scene;
    this.grid = grid;
    this.objects = [];
    this.keys = [];
  }

  create() {
    const { grid } = this;
    try {
      const plan = planBoardFrame(boardRect(grid));
      // Textures outlive the scene's display list: a re-opened battle (an orientation
      // switch, a restart) makes a new frame, so this one's textures go with its scene.
      this._onShutdown = () => this.destroy();
      this.scene.events?.once?.('shutdown', this._onShutdown);
      this._layer([plan.skirt, plan.border], OUTER_DEPTH, 'outer');
      this._layer([plan.shade, plan.corners], INNER_DEPTH, 'inner');
    } catch (error) {
      this.destroy();
      console.warn('[BoardFrame]', error?.message || error);
    }
    return this;
  }

  _layer(lists, depth, name) {
    const { scene } = this;
    const bounds = planBounds(...lists);
    if (!bounds) return;
    const key = `board-frame-${name}-${++frameSerial}`;
    const texture = scene.textures?.createCanvas?.(key, bounds.width, bounds.height);
    const ctx = texture?.getContext?.() ?? texture?.context;
    if (ctx) {
      for (const list of lists) paintFramePlan(ctx, list, bounds.x, bounds.y);
      texture.refresh?.();
      this.keys.push(key);
      this.objects.push(scene.add.image(bounds.x, bounds.y, key).setOrigin(0, 0).setDepth(depth));
      return;
    }
    if (texture && scene.textures.exists?.(key)) scene.textures.remove(key);
    const g = scene.add.graphics().setDepth(depth);
    this.objects.push(g);
    for (const list of lists) {
      for (const [x, y, w, h, color, alpha] of list) {
        g.fillStyle(FRAME_COLORS[color], alpha);
        g.fillRect(x, y, w, h);
      }
    }
  }

  destroy() {
    if (this._onShutdown) this.scene?.events?.off?.('shutdown', this._onShutdown);
    this._onShutdown = null;
    for (const o of this.objects) if (o?.scene) o.destroy();
    this.objects = [];
    const textures = this.scene?.textures;
    for (const key of this.keys) if (textures?.exists?.(key)) textures.remove(key);
    this.keys = [];
  }
}

/** Frame a battle's board (the grid keeps it; a new grid gets a new one). */
export function attachBoardFrame(scene, grid) {
  if (!scene?.add?.graphics || typeof grid?.gridToPixel !== 'function') return null;
  grid.boardFrame?.destroy?.();
  grid.boardFrame = new BoardFrame(scene, grid).create();
  return grid.boardFrame;
}
