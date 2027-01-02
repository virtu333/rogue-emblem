// LieutenantSight — the Lieutenant's sight in his own battle and at his marked stops
// (docs/specs/lieutenant-sight.md; the numbers: LieutenantSightConfig.js and difficulty.json).
// At a marked stop he is not on the map: the captain holds his sight (`sight.by`), and all that
// is said of him below is then said of the captain. Pure: no Phaser,
// no scene, never any random stream. The one implementation behind BattleScene
// (ui/LieutenantSightController.js) and the headless harness.
//
// THE DOUBLE TURN. While he lives, every `every`th enemy phase is doubled: once every foe has
// acted, they all act again (`takeSecondGo`). Nothing of a phase's start happens twice: no
// hazards, poison, raises, waves or recovery. The count is read from the turn number, so it is
// known from the battle's first turn and needs no hook.
//
// THE RED THREADS. `sightPhaseStep` at each enemy phase's start (after the other phase-start
// steps): the threads laid last phase close, rooting whoever of the army stands on them through
// their next turn (ThreadBind.bindWithThreads with no burn: an ordinary root that Unbinding
// cures and a Warding Charm turns aside); every `every` phases new ones are laid. They never
// close on a doubled phase nor on the one before it, so nobody is ever held through the turn
// they have to fall back in.
//
// State, in the suspend checkpoint and the Vision snapshot (BattleSnapshotState, as
// `lieutenantSightState`):
//   { doubled: last turn doubled | 0, threads: [{ col, row }], laidOn, lastProcessedTurn }

import { keepsTruce } from './Truce.js';
import { bindWithThreads } from './ThreadBind.js';
import { combatDistance, getFootprint } from './EntitySystem.js';
import { healthBars } from './RevivalStones.js';
import { LIEUTENANT_NAME, lieutenantSightOf, sightHolderAmong } from './LieutenantSightConfig.js';

/** A tile and its four neighbours. */
const CROSS = [
  [0, 0],
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const count = (v) => Math.max(0, Math.trunc(Number(v) || 0));
const keyOf = (t) => `${t.col},${t.row}`;
const alive = (u) => u?.currentHP > 0 && !u._removing;

export function createLieutenantSightState() {
  return { doubled: 0, threads: [], laidOn: 0, lastProcessedTurn: 0 };
}

/** A saved state, made whole. */
export function sanitizeLieutenantSightState(raw) {
  if (!isRecord(raw)) return createLieutenantSightState();
  return {
    doubled: count(raw.doubled),
    threads: (Array.isArray(raw.threads) ? raw.threads : [])
      .filter((t) => isRecord(t) && Number.isInteger(t.col) && Number.isInteger(t.row))
      .slice(0, CROSS.length)
      .map((t) => ({ col: t.col, row: t.row })),
    laidOn: count(raw.laidOn),
    lastProcessedTurn: count(raw.lastProcessedTurn),
  };
}

/** The state a battle on `config` starts with: null unless his sight is in it. */
export function initialLieutenantSightState(config) {
  return lieutenantSightOf(config) ? createLieutenantSightState() : null;
}

/**
 * Who holds `sight` and still stands: the Lieutenant, or a marked stop's captain; else null. Nobody
 * uses it while he keeps a truce (Truce.js): no red threads, no double turn.
 */
export function livingSightHolder(units, sight) {
  const holder = sightHolderAmong((units || []).filter(alive), sight) || null;
  return keepsTruce(holder) ? null : holder;
}

/**
 * How near the Lieutenant is to his end: { hurt, last }, or null when he is not standing. `last`
 * is his last health bar; where he carries no Revival Stones, the lower half of the only one.
 */
export function lieutenantStand(units) {
  const unit = (units || []).find((u) => u?.name === LIEUTENANT_NAME && u.isBoss && alive(u));
  if (!unit) return null;
  const bars = healthBars(unit);
  const max = Number(unit.stats?.HP) || 0;
  return {
    hurt: unit.currentHP < max || Boolean(bars && bars.left < bars.total),
    last: bars ? bars.left === 1 : unit.currentHP * 2 <= max,
  };
}

/** The next turn, `turn` or later, whose enemy phase is doubled; 0 for none. */
function dueTurn(sight, state, holder, turn) {
  const every = sight?.doubleTurn?.every;
  if (!every || !holder) return 0;
  const from = Math.max(turn, state.doubled + 1);
  return Math.ceil(from / every) * every;
}

/**
 * What the player is shown now.
 * @param {{ sight, state, enemyUnits, turn: number }} world
 * @returns {{ turnsLeft: number|null, goesTwice: boolean, threads: {col,row}[] }} `turnsLeft`:
 *   the player's turns left after this one before the double turn (0: this enemy phase);
 *   `goesTwice`: the coming (or running) enemy phase is the doubled one
 */
export function sightView({ sight, state, enemyUnits, turn }) {
  const s = sanitizeLieutenantSightState(state);
  const holder = livingSightHolder(enemyUnits, sight);
  const now = Math.max(1, count(turn));
  if (!sight || !holder) return { turnsLeft: null, goesTwice: false, threads: [] };
  // A phase already in its second go is still the doubled one.
  const due = s.doubled === now ? now : dueTurn(sight, s, holder, now);
  const turnsLeft = due ? Math.max(0, due - now) : null;
  return { turnsLeft, goesTwice: turnsLeft === 0, threads: s.threads };
}

/**
 * The five tiles that would catch the most of `army`: most units first, then a centre with
 * somebody on it, then the nearest `holder`, then the top left. [] with nobody to catch.
 */
export function threadTiles({ army, holder, cols, rows, standable = () => true }) {
  const bodies = (army || []).filter(alive).flatMap(getFootprint);
  const on = new Set(bodies.map(keyOf));
  const open = (col, row) =>
    col >= 0 && row >= 0 && col < cols && row < rows && standable(col, row);
  let best = null;
  const tried = new Set();
  for (const body of bodies)
    for (const [dc, dr] of CROSS) {
      const centre = { col: body.col + dc, row: body.row + dr };
      if (tried.has(keyOf(centre)) || !open(centre.col, centre.row)) continue;
      tried.add(keyOf(centre));
      const tiles = CROSS.map(([c, r]) => ({ col: centre.col + c, row: centre.row + r })).filter(
        (t) => open(t.col, t.row),
      );
      const rank = [
        -tiles.filter((t) => on.has(keyOf(t))).length,
        on.has(keyOf(centre)) ? 0 : 1,
        combatDistance(centre, holder),
        centre.row,
        centre.col,
      ];
      const i = best ? rank.findIndex((v, n) => v !== best.rank[n]) : 0;
      if (!best || (i >= 0 && rank[i] < best.rank[i])) best = { rank, tiles };
    }
  return best?.tiles || [];
}

/**
 * One enemy phase's start: close the threads, lay the next. Changes only the
 * conditions of whoever is caught; the caller keeps the returned state. A turn already processed
 * does nothing. With him gone the threads fade.
 * @returns {{ state, closed: {col,row}[], caught: object[], laid: {col,row}[], skipped }}
 */
export function sightPhaseStep({
  sight,
  state,
  enemyUnits,
  army = [],
  cols,
  rows,
  standable,
  turn,
}) {
  const before = sanitizeLieutenantSightState(state);
  const phase = Math.max(1, count(turn));
  const nothing = { closed: [], caught: [], laid: [] };
  if (!sight || phase <= before.lastProcessedTurn)
    return { ...nothing, state: before, skipped: true };
  const next = { ...before, threads: [], lastProcessedTurn: phase };
  const holder = livingSightHolder(enemyUnits, sight);
  if (!holder) return { ...nothing, state: next, skipped: false };

  // Closing on phase N holds its catch through turn N + 1: never a doubled phase, nor the turn
  // that ends in one.
  const doubled = (t) => dueTurn(sight, before, holder, t) === t;
  const mayCloseOn = (closing) => !doubled(closing) && !doubled(closing + 1);

  const closed = before.threads.length && mayCloseOn(phase) ? before.threads : [];
  const on = new Set(closed.map(keyOf));
  const caught = army.filter(
    (unit) =>
      alive(unit) &&
      getFootprint(unit).some((t) => on.has(keyOf(t))) &&
      bindWithThreads(unit, { phases: 1, burn: 0 }),
  );
  let laid = [];
  const every = sight.threads?.every;
  if (every && (!before.laidOn || phase - before.laidOn >= every) && mayCloseOn(phase + 1)) {
    laid = threadTiles({ army, holder, cols, rows, standable });
    next.threads = laid;
    if (laid.length) next.laidOn = phase;
  }
  return { state: next, closed, caught, laid, skipped: false };
}

/**
 * Every foe has acted: in a doubled phase they all act again. Marks it done (in the returned
 * state) and readies them; null when this phase is not doubled, or already was.
 * @returns {object|null} the state to keep
 */
export function takeSecondGo({ sight, state, enemyUnits, turn }) {
  const s = sanitizeLieutenantSightState(state);
  if (dueTurn(sight, s, livingSightHolder(enemyUnits, sight), count(turn)) !== count(turn))
    return null;
  for (const unit of enemyUnits) {
    unit.hasMoved = false;
    unit.hasActed = false;
  }
  return { ...s, doubled: count(turn) };
}

/**
 * True in a second go whose holder has fallen: the foes still to act get no more of it. Asked
 * before each foe acts (AIController `goOn`), so a resume halfway through asks it too.
 */
export function secondGoIsOver({ sight, state, enemyUnits, turn }) {
  return (
    Boolean(sight) &&
    sanitizeLieutenantSightState(state).doubled === count(turn) &&
    !livingSightHolder(enemyUnits, sight)
  );
}

/**
 * A unit as the foes will find it next phase: a rooted copy when it stands (at `col`, `row` of
 * the unit given) on a thread tile, else the unit itself. For previews (EnemyIntent): a foe
 * weighs a push or a pull differently on a target that is held.
 */
export function asHeldNextPhase(unit, threadKeys) {
  if (!threadKeys?.size || !getFootprint(unit).some((t) => threadKeys.has(keyOf(t)))) return unit;
  const copy = { ...unit, _conditions: [...(unit._conditions || [])] };
  return bindWithThreads(copy, { phases: 1, burn: 0 }) ? copy : unit;
}

/**
 * What ThreatForecast reads of his sight, for an owner (the scene or the harness): the tiles the
 * threads close on, and whether the coming enemy phase is the doubled one. {} without it.
 */
export function lieutenantSightContext(owner) {
  const sight = lieutenantSightOf(owner?.battleConfig);
  if (!sight) return {};
  const view = sightView({
    sight,
    state: owner._lieutenantSightState,
    enemyUnits: owner.enemyUnits,
    turn: owner.turnManager?.turnNumber ?? 1,
  });
  return { foesGoTwice: view.goesTwice, threadTiles: new Set(view.threads.map(keyOf)) };
}
