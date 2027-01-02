// Truce.js — a battle whose enemies stand where they are and strike nobody until somebody hurts
// one of them (docs/specs/last-thread.md: his door, once Sera carries all four keepsakes). Pure,
// no imports: HoldDisturbance, the AI, the danger view and the waves all read it.
//
// The truce is on the units themselves (`_truce`: how many keep it), so a save, a resume and a
// rewind carry it. One of them hurt, hexed, moved or killed ends it for all of them, for good:
// the mark is written when it happens (HoldDisturbance.js) and settled after the blow and again
// before any enemy acts (`settleTruce`), whichever comes first.

/** How far off the one they guard can be spoken to while it holds. */
export const TRUCE_REACH = 4;

const standing = (units) => (units || []).filter((unit) => Number(unit?.currentHP) > 0);

/** Does this unit stand still and strike nobody? */
export function keepsTruce(unit) {
  return Number(unit?._truce) > 0 && !unit._truceBroken;
}

/** Is there a truce on this field? No wave comes while there is. */
export function truceHolds(enemyUnits) {
  return standing(enemyUnits).some(keepsTruce);
}

/** Everyone standing keeps it from now on. */
export function callTruce(enemyUnits) {
  const all = standing(enemyUnits);
  for (const unit of all) {
    unit._truce = all.length;
    delete unit._truceBroken;
  }
  return all;
}

/**
 * End it if one of them was touched or is gone. Mutates.
 * @returns {boolean} it ended now
 */
export function settleTruce(enemyUnits) {
  const all = standing(enemyUnits).filter((unit) => unit._truce);
  if (!all.length) return false;
  if (all.every((unit) => !unit._truceBroken && all.length >= unit._truce)) return false;
  for (const unit of all) {
    delete unit._truce;
    delete unit._truceBroken;
  }
  return true;
}

/**
 * Those who stand between the army and `boss`, in his own row, step out of it: each to the
 * nearest free tile beside it. Mutates their places.
 * @param {{ enemyUnits: object[], boss: object, board: { cols: number, rows: number,
 *   isOccupied: Function, moveCostAt: Function } }} field
 * @returns {{ unit: object, from: number[], to: number[] }[]}
 */
export function partTheWay({ enemyUnits, boss, board }) {
  const moves = [];
  const open = (unit, col, row) => {
    if (row < 0 || row >= board.rows || board.isOccupied(col, row)) return false;
    const cost = board.moveCostAt(col, row, unit.moveType);
    return cost != null && cost !== '--' && Number(cost) < 50;
  };
  for (const unit of standing(enemyUnits)) {
    if (unit === boss || unit.row !== boss.row) continue;
    const up = (Number(unit.col) + moves.length) % 2 === 0 ? 1 : -1;
    const to = [up, -up, 2 * up, -2 * up]
      .map((by) => [unit.col, boss.row + by])
      .find(([col, row]) => open(unit, col, row));
    if (!to) continue;
    moves.push({ unit, from: [unit.col, unit.row], to });
    [unit.col, unit.row] = to;
  }
  return moves;
}
