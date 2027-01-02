// unitDragModel — the rules of dragging a unit to a tile with one finger (pure).
//
// UnitDragController owns the gesture and the drawing; every number and choice that can be
// decided without a scene is here: which cell the finger means, how high the unit is
// carried so the finger does not hide it, how far apart the landing mark's corners must
// stand to show round a fingertip, how fast the view follows at its edge, and which tile a
// drag onto a foe attacks from.
//
// Distances named `css` are CSS pixels (a finger's size and wobble are physical); the
// caller passes `worldPerCss`, how many world pixels one of them covers at this zoom.

/** The carried unit rides this far above the finger, in CSS pixels: just clear of it. */
export const CARRY_LIFT_CSS_PX = 34;
/** The landing mark is never smaller than this, so its corners show round a fingertip. */
export const DROP_MARK_MIN_CSS_PX = 46;
/** A finger must leave a cell by this much before the next cell takes over. */
export const CELL_STICK_CSS_PX = 4;
/** Within this of the open view's edge, a carried unit pulls the view along. */
export const EDGE_PAN_CSS_PX = 34;
/** The fastest the view follows, in CSS pixels a second (at the very edge). */
export const EDGE_PAN_SPEED_CSS_PX = 420;
/** How long the carried unit takes to settle on the tile it was dropped on. */
export const DROP_SETTLE_MS = 110;

/**
 * The display cell the finger means. The cell it was on keeps it until the finger is
 * `margin` world pixels past the border, so a finger resting on a border, or rolling as
 * it lifts, does not change the tile. Null off the board.
 *
 * @param {object} a
 * @param {number} a.px, a.py                 the finger in world pixels
 * @param {number} a.offsetX, a.offsetY, a.tileSize, a.displayCols, a.displayRows
 * @param {{ dc:number, dr:number }|null} a.current  the cell it was on
 * @param {number} a.margin
 * @returns {{ dc:number, dr:number }|null}
 */
export function dragCell({
  px,
  py,
  offsetX,
  offsetY,
  tileSize,
  displayCols,
  displayRows,
  current = null,
  margin = 0,
}) {
  if (!Number.isFinite(px) || !Number.isFinite(py) || !(tileSize > 0)) return null;
  const lx = px - offsetX;
  const ly = py - offsetY;
  if (current) {
    const left = current.dc * tileSize - margin;
    const top = current.dr * tileSize - margin;
    const span = tileSize + margin * 2;
    if (lx >= left && lx < left + span && ly >= top && ly < top + span)
      return { dc: current.dc, dr: current.dr };
  }
  const dc = Math.floor(lx / tileSize);
  const dr = Math.floor(ly / tileSize);
  if (dc < 0 || dc >= displayCols || dr < 0 || dr >= displayRows) return null;
  return { dc, dr };
}

/**
 * Whether the finger has really left the unit's tile. A press near the tile's edge would
 * cross into the next one with the smallest movement, so the unit stays home until the
 * finger has travelled half a tile: a sloppy tap is then still a tap.
 */
export function hasLeftHome({ travel, tileWorld }) {
  return Number(travel) >= tileWorld / 2;
}

/**
 * The landing mark's side in world pixels: just inside the tile, or a fingertip across when
 * tiles are smaller than one.
 */
export function dropMarkSize({ tileWorld, worldPerCss }) {
  return Math.max(tileWorld - 3, DROP_MARK_MIN_CSS_PX * worldPerCss);
}

/**
 * Where the carried unit is drawn for a finger at (x, y) in world pixels: above it, and
 * never past the top of the open view (`top`), where it would be cut off.
 */
export function carryPoint({ x, y, worldPerCss, top = -Infinity, tileWorld }) {
  return { x, y: Math.max(top + tileWorld / 2, y - CARRY_LIFT_CSS_PX * worldPerCss) };
}

/**
 * How far the view moves this frame while a carried unit is held at its edge, in world
 * pixels: nothing in the middle, faster the closer to the edge.
 *
 * @param {object} a
 * @param {number} a.x, a.y         the finger in world pixels
 * @param {{ left, top, right, bottom }} a.view  the open view in world pixels
 * @param {number} a.worldPerCss, a.dt (ms)
 */
export function edgePan({ x, y, view, worldPerCss, dt }) {
  const reach = EDGE_PAN_CSS_PX * worldPerCss;
  const step = (EDGE_PAN_SPEED_CSS_PX * worldPerCss * Math.min(50, Math.max(0, dt))) / 1000;
  const axis = (v, low, high) => {
    if (!(high - low > reach * 2)) return 0;
    const near = Math.min(1, Math.max(0, (low + reach - v) / reach));
    const far = Math.min(1, Math.max(0, (v - (high - reach)) / reach));
    return (far - near) * step;
  };
  return { dx: axis(x, view.left, view.right), dy: axis(y, view.top, view.bottom) };
}

/**
 * The tile a drag onto a foe attacks from: the last tile the finger crossed that is `safe`
 * (the unit's weapon in hand reaches the foe and the foe can't strike back), else the last
 * that reaches it at all, so the player's own path decides which side to strike from. Null
 * when none does (the caller then chooses, as a click on a foe does).
 */
export function approachFromTrail(trail, reaches, safe = () => false) {
  for (const fits of [safe, reaches])
    for (let i = (trail?.length || 0) - 1; i >= 0; i--) if (fits(trail[i])) return trail[i];
  return null;
}

/** The trail with `tile` added as the last one crossed (a revisited tile moves to the end). */
export function addToTrail(trail, tile) {
  const rest = trail.filter((t) => t.col !== tile.col || t.row !== tile.row);
  return [...rest, { col: tile.col, row: tile.row }];
}

/** One frame of the carried unit easing after the finger (1 = there at once). */
export function followShare(dt) {
  return 1 - Math.exp(-Math.max(0, dt) / 28);
}
