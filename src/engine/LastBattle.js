// LastBattle.js — the rules of the battle a tied Black Sun run ends in (docs/specs/last-thread.md,
// numbers in data/lastThread.json `rules`, copied into `battleParams.lastBattle`). Pure: no
// Phaser, no scene, never `Math.random`. The scene drives it through ui/lastThread/LastThreadBattle.js.
//
// What happens, in order:
//   nameless  every unit of the army loses its name (the card shows its class), its epithet, one
//             skill and 1 in each stat (`takeName`). The Entity stands on a short first bar and
//             cannot be brought to 0.
//   taken     that bar is empty: it takes the fight back (`takeFightBack`). Its bar comes back
//             longer, every unit loses half of the HP it has left and stands where it began; and
//             foes come in (`reinforce`): the people a rewind brought back in this run, wearing
//             their names, and a few others. That was the player's turn: no enemy acts, and a new
//             one begins (TurnManager.startNextPlayerTurn). Still nameless, still cannot fall.
//   named     the bell: names, stats, skills and full HP come back, one ally joins, and the Entity
//             can fall (`ringBell`). The copies stay and are only their class now.
//   loose     the seer fell: nobody can hold the cloth, so the Entity can fall and the ordinary
//             ending plays (`comeLoose`). On its first bar still, that bar becomes the ordinary one.
//
// A taken name is swapped on the unit itself, so every card, log line and forecast shows it, and
// what it was is kept on the unit (`_taken`): a checkpoint carries it, a rewind restores it, and
// UnitSerialization gives it back to any unit that leaves the battle with it still gone.
// `_look` is what the painters read in place of the unit's own fields (`lookOf`): a nameless lord
// keeps his face, and a copy on the enemy's side keeps the person's.

import { refreshUnitAction } from './ActionRefresh.js';
import { applyBattleDebuff } from './BattleStatDeltas.js';
import { clearAllConditions } from './StatusConditionSystem.js';
import { buildGraspingLimb, LIMB_CLASS } from './EntityKit.js';
import { healUnitFully, setUnitHP } from './UnitHealth.js';
import { isEntity } from './EntitySystem.js';
import { unitUidOf } from './UnitIdentity.js';
import { giveNameBack, trueNameOf } from './TakenNames.js';
import { createEnemyUnit, createPromotedEnemyUnit } from './UnitManager.js';
import { withEclipseSeed } from './EclipseSystem.js';
import { restoreEquippedReference, serializeBattleUnit } from './BattleUnitState.js';

export const LAST_BATTLE_SUMMONER = 'entity:echo';
export const LAST_BATTLE_SPAWNER = 'entity:turn';
export const SEER_NAME = 'Sera';
export const ALLY_NAME = 'Emrys';
/** The seer's whole name, which comes back with everyone's. */
export const SEER_WHOLE_NAME = 'Serafen';
const SPAWN_LEVEL = 18;
/** Past any limb the Entity's own kit raises, so no two limbs of a battle share a stream. */
const LIMB_ORDINAL = 100;
/** Its two bars, in the HP this run gives it. */
const barHP = (state, rules, bar) =>
  Math.max(1, Math.round((state.fullHP * rules[bar]) / rules.plainHP));
const ALLY_CLASS = 'Glasswalker';
// The strength he had at his own door on Black Sun: a boss's level there, and 2 to each stat for the
// rung and 2 more for the seat he held.
const ALLY_LEVEL = 25;
const ALLY_RUNG = Object.freeze({ enemyStatBonus: 4 });
const ALLY_WEAPON = 'Foregone';
const TAKEN_STATS = Object.freeze(['STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK']);
const PHASES = Object.freeze(['nameless', 'taken', 'named', 'loose']);

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const living = (units) => (units || []).filter((u) => Number(u?.currentHP) > 0 && !u._removing);

/** The battle's own rules, or null for any other battle. */
export function lastBattleOf(battleParams) {
  return isRecord(battleParams?.lastBattle) ? battleParams.lastBattle : null;
}

export const isEcho = (unit) => unit?._summonedBy === LAST_BATTLE_SUMMONER;
export const isLastAlly = (unit) => unit?._lastAlly === true;

/** A stable number from a string, for a choice that must never draw the battle's dice. */
function hashOf(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// ── State ───────────────────────────────────────────────────────────────────

export function sanitizeLastBattleState(raw) {
  if (!isRecord(raw)) return null;
  return {
    phase: PHASES.includes(raw.phase) ? raw.phase : 'nameless',
    fullHP: Math.max(1, Math.trunc(Number(raw.fullHP) || 1)),
    // People who have come in already, by uid: a resume or a replayed turn never calls them twice.
    came: (Array.isArray(raw.came) ? raw.came : []).filter((uid) => typeof uid === 'string'),
    ally: ['none', 'here', 'kneeling'].includes(raw.ally) ? raw.ally : 'none',
    // Where each unit stood as the battle began, by uid: [col, row].
    starts: Object.fromEntries(
      Object.entries(isRecord(raw.starts) ? raw.starts : {}).filter(
        ([, at]) => Array.isArray(at) && at.length === 2 && at.every(Number.isInteger),
      ),
    ),
  };
}

// ── Names ───────────────────────────────────────────────────────────────────

/**
 * Take a unit's name for the battle: the card shows its class, one skill is locked and each stat
 * is 1 lower. Nothing for a unit that has none to take.
 */
export function takeName(unit, { stats = TAKEN_STATS } = {}) {
  if (!unit || unit._taken || isLastAlly(unit)) return false;
  const skills = Array.isArray(unit.skills) ? unit.skills : [];
  const at = skills.length ? hashOf(`${unitUidOf(unit)}:${unit.name}`) % skills.length : -1;
  const taken = {
    name: unit.name,
    skill: at >= 0 ? skills[at] : null,
    skillAt: at,
    stats: [],
  };
  for (const stat of stats) {
    if (!(Number(unit.stats?.[stat]) > 0)) continue;
    applyBattleDebuff(unit, stat, -1);
    taken.stats.push(stat);
  }
  if (at >= 0) unit.skills = skills.filter((_, i) => i !== at);
  unit._taken = taken;
  unit._look = { name: unit.name };
  unit.name = unit.className || 'Soldier';
  return true;
}

/** Give a unit its name, its skill and its stats back in the battle. */
export function returnName(unit) {
  const taken = unit?._taken;
  if (!taken) return false;
  for (const stat of taken.stats || []) applyBattleDebuff(unit, stat, 1);
  giveNameBack(unit);
  if (unit.isLord && unit.name === SEER_NAME) {
    // Her plate says the whole of it from here on; what the run keeps is the name it knows.
    unit._taken = { name: SEER_NAME, skill: null, skillAt: -1, stats: [], whole: true };
    unit._look = { name: SEER_NAME };
    unit.name = SEER_WHOLE_NAME;
  }
  return true;
}

// ── The opening ─────────────────────────────────────────────────────────────

/**
 * Turn 0 of a fresh battle: the Entity on its first bar and unable to fall, every name taken.
 * @returns {object} the battle's state
 */
export function openLastBattle({ params, playerUnits, enemyUnits }) {
  const entity = entityAmong(enemyUnits);
  const state = {
    phase: 'nameless',
    fullHP: Math.max(1, Number(entity?.stats?.HP) || 1),
    came: [],
    ally: 'none',
    starts: {},
  };
  // Without her there is nobody to ring, so it is the ordinary battle.
  if (!seerAmong(playerUnits)) return { ...state, phase: 'loose' };
  if (entity) {
    entity._holdsAtOne = true;
    entity.stats.HP = barHP(state, params.rules, 'firstBar');
    setUnitHP(entity, entity.stats.HP, { disturbs: false });
  }
  for (const unit of playerUnits || []) {
    takeName(unit);
    if (Number.isInteger(unit.col) && Number.isInteger(unit.row))
      state.starts[unitUidOf(unit)] = [unit.col, unit.row];
  }
  return state;
}

export const entityAmong = (units) => living(units).find(isEntity) || null;
export const seerAmong = (units) =>
  living(units).find((unit) => unit.isLord && trueNameOf(unit) === SEER_NAME) || null;

// ── The people who were brought back ────────────────────────────────────────

/**
 * Build one of them: the person as they are now, on the other side. Their look, class, level and
 * stats; less HP (`copies.hp`) and no skills.
 */
export function buildEcho(person, source, rules) {
  const copy = serializeBattleUnit(source);
  restoreEquippedReference(copy);
  const name = trueNameOf(source);
  giveNameBack(copy);
  delete copy.battleEntityId;
  delete copy.unitUid;
  delete copy._conditions;
  delete copy._rewindsPaid;
  delete copy._bannerHeld;
  copy.stats = {
    ...copy.stats,
    HP: Math.max(1, Math.round((copy.stats?.HP || 1) * rules.copies.hp)),
  };
  Object.assign(copy, {
    faction: 'enemy',
    name,
    isLord: false,
    isCommander: false,
    isBoss: false,
    skills: [],
    accessory: null,
    accessories: [],
    consumables: [],
    currentHP: copy.stats.HP,
    hasMoved: false,
    hasActed: false,
    aiMode: 'chase',
    _summonedBy: LAST_BATTLE_SUMMONER,
    _echoOf: person.uid,
    _look: { name, isLord: source.isLord === true, faction: 'player' },
  });
  return copy;
}

/**
 * The people who come in: those the run brought back before this battle (`params.people`), then
 * anyone brought back in it (`here`), `copies.max` at most and nobody twice.
 */
export function echoesDue({ params, state, here = [] }) {
  if (state?.phase !== 'taken') return [];
  const due = new Map();
  for (const person of [...(params.people || []), ...here])
    if (!due.has(person.uid)) due.set(person.uid, person);
  const room = Math.max(0, params.rules.copies.max - state.came.length);
  return [...due.values()].filter(({ uid }) => !state.came.includes(uid)).slice(0, room);
}

/** The open tile nearest `from` a walker can stand on, ring by ring, or null. */
export function openTileNear(from, { cols, rows, isOccupied, moveCostAt }, moveType = 'Infantry') {
  for (let d = 0; d < Math.max(cols, rows); d++)
    for (let dr = -d; dr <= d; dr++)
      for (let dc = -d; dc <= d; dc++) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== d) continue;
        const col = from.col + dc;
        const row = from.row + dr;
        if (col < 0 || row < 0 || col >= cols || row >= rows || isOccupied(col, row)) continue;
        const cost = moveCostAt(col, row, moveType);
        if (cost == null || cost === '--' || !(Number(cost) < 50)) continue;
        return { col, row };
      }
  return null;
}

/**
 * The way someone walks in to `to`: from the map's edge, over ground `moveType` can cross, at least
 * `least` steps of it where the map has that much. Tiles held by a unit `mayPass` refuses are
 * closed. Ends on `to`; only `to` when nothing leads there.
 */
export function wayIn(
  to,
  { cols, rows, unitAt, moveCostAt },
  { moveType = 'Infantry', least = 4, mayPass = () => true } = {},
) {
  const key = (col, row) => row * cols + col;
  const open = (col, row) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;
    const cost = moveCostAt(col, row, moveType);
    if (cost == null || cost === '--' || !(Number(cost) < 50)) return false;
    const unit = unitAt(col, row);
    return !unit || mayPass(unit);
  };
  const onEdge = ({ col, row }) => !col || !row || col === cols - 1 || row === rows - 1;
  const from = new Map([[key(to.col, to.row), null]]);
  const queue = [{ col: to.col, row: to.row, steps: 0 }];
  let best = null;
  for (const at of queue) {
    if (onEdge(at) && (!best || at.steps > best.steps)) best = at;
    if (best?.steps >= least) break;
    for (const [dc, dr] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const next = { col: at.col + dc, row: at.row + dr, steps: at.steps + 1 };
      if (from.has(key(next.col, next.row)) || !open(next.col, next.row)) continue;
      from.set(key(next.col, next.row), at);
      queue.push(next);
    }
  }
  const way = [];
  for (let at = best; at; at = from.get(key(at.col, at.row)))
    way.push({ col: at.col, row: at.row });
  return way.length ? way : [{ col: to.col, row: to.row }];
}

const middleOf = (units) => {
  const all = living(units);
  const sum = all.reduce((at, { col, row }) => [at[0] + col, at[1] + row], [0, 0]);
  return all.length ? { col: sum[0] / all.length, row: sum[1] / all.length } : null;
};

/** One of the others who come with them (`rules.spawns`), on a stream of its own. */
function buildSpawn(className, ordinal, world) {
  const { seed, classes, weapons, skills, difficultyConfig = 1 } = world;
  if (className === LIMB_CLASS)
    return buildGraspingLimb({ col: 0, row: 0 }, { ...world, ordinal: LIMB_ORDINAL + ordinal });
  const classData = (classes || []).find((c) => c?.name === className);
  if (!classData) return null;
  const unit = withEclipseSeed(`last-battle:spawn:${Number(seed) >>> 0}:${ordinal}`, () =>
    createEnemyUnit(classData, SPAWN_LEVEL, weapons, difficultyConfig, skills, 'finalBoss'),
  );
  return Object.assign(unit, {
    faction: 'enemy',
    aiMode: 'chase',
    hasMoved: false,
    hasActed: false,
    _summonedBy: LAST_BATTLE_SPAWNER,
  });
}

/**
 * Everyone who comes in as it takes the fight back: the copies and the others in a line across
 * the board halfway between the army and it, and its limbs beside it. Mutates `state.came`; the
 * caller puts the units on its roster.
 * @param {(uid: string) => object|null} o.findPerson  the person as they are now
 * @param {object} o.world  { seed, turn, classes, weapons, skills, difficultyConfig }
 * @returns {object[]} the units, placed
 */
export function reinforce({
  params,
  state,
  here = [],
  findPerson,
  board,
  playerUnits,
  enemyUnits,
  world,
}) {
  if (state?.phase !== 'taken') return [];
  const army = middleOf(playerUnits);
  const entity = entityAmong(enemyUnits);
  if (!army || !entity) return [];
  const coming = [];
  for (const person of echoesDue({ params, state, here })) {
    const source = findPerson(person.uid);
    if (!source) continue;
    state.came.push(person.uid);
    coming.push(buildEcho(person, source, params.rules));
  }
  // The others stand between the copies, so neither comes in one clump.
  const others = [];
  const limbs = [];
  for (const [className, count] of Object.entries(params.rules.spawns || {}))
    for (let i = 0; i < count; i++) {
      const unit = buildSpawn(className, others.length + limbs.length, world);
      if (unit) (className === LIMB_CLASS ? limbs : others).push(unit);
    }
  const line = [];
  while (coming.length || others.length) {
    if (coming.length) line.push(coming.shift());
    if (others.length) line.push(others.shift());
  }
  const col = Math.round((army.col + entity.col) / 2);
  const taken = new Set();
  const isOccupied = (c, r) => taken.has(`${c},${r}`) || Boolean(board.isOccupied(c, r));
  const stands = (unit, from) => {
    const tile = openTileNear(from, { ...board, isOccupied }, unit.moveType);
    if (!tile) return false;
    taken.add(`${tile.col},${tile.row}`);
    Object.assign(unit, tile);
    return true;
  };
  const across = (i) =>
    Math.min(board.rows - 1, Math.floor(((i + 0.5) * board.rows) / line.length));
  // Its own side of its 3x3 tiles that faces the army, one limb at each end.
  const face = army.col < entity.col ? entity.col - 1 : entity.col + 3;
  return [
    ...line.filter((unit, i) => stands(unit, { col, row: across(i) })),
    ...limbs.filter((unit, i) => stands(unit, { col: face, row: entity.row + (i % 2 ? 2 : 0) })),
  ];
}

// ── The bar empties ─────────────────────────────────────────────────────────

/** Its first bar is empty (it holds on the last point of it). */
export function firstBarSpent({ state, enemyUnits }) {
  if (state?.phase !== 'nameless') return false;
  const entity = entityAmong(enemyUnits);
  return Boolean(entity) && entity.currentHP <= 1;
}

/**
 * It takes the fight back: a longer bar, full; and every unit of the army loses half of the HP it
 * has left (never its last), stands where it began and is ready for the turn that begins now.
 * `actor`: the unit whose own action emptied the bar, which is ready too as that action ends.
 * @returns {{ unit: object, lost: number, from: number[], to: number[] }[]}
 */
export function takeFightBack({
  params,
  state,
  playerUnits,
  enemyUnits,
  board = null,
  actor = null,
}) {
  const entity = entityAmong(enemyUnits);
  state.phase = 'taken';
  if (entity) {
    entity.stats.HP = barHP(state, params.rules, 'secondBar');
    setUnitHP(entity, entity.stats.HP, { disturbs: false });
  }
  const army = living(playerUnits);
  const isArmy = new Set(army);
  const held = new Set();
  const key = (col, row) => `${col},${row}`;
  const someoneElse = (col, row) => {
    const unit = board?.unitAt?.(col, row);
    return Boolean(unit) && !isArmy.has(unit);
  };
  return army.map((unit) => {
    const before = unit.currentHP;
    setUnitHP(unit, Math.max(1, Math.ceil(before / 2)), { disturbs: false });
    const from = [unit.col, unit.row];
    const start = state.starts?.[unitUidOf(unit)];
    if (start && board) {
      const isOccupied = (c, r) => held.has(key(c, r)) || someoneElse(c, r);
      const tile = openTileNear(
        { col: start[0], row: start[1] },
        { ...board, isOccupied },
        unit.moveType,
      );
      if (tile) Object.assign(unit, tile);
    }
    held.add(key(unit.col, unit.row));
    clearAllConditions(unit); // the day it took back takes its sleep and its poison with it
    refreshUnitAction(unit);
    if (unit === actor) unit._galeforceReady = true;
    return { unit, lost: before - unit.currentHP, from, to: [unit.col, unit.row] };
  });
}

// ── The bell ────────────────────────────────────────────────────────────────

/** Can `unit` ring now: the seer, on her own turn, after its bar came back. */
export function canRing({ state, unit }) {
  return (
    state?.phase === 'taken' &&
    unit?.faction === 'player' &&
    unit.isLord === true &&
    trueNameOf(unit) === SEER_NAME &&
    unit.currentHP > 0 &&
    !unit.hasActed
  );
}

/** The ally who answers, built on a stream of his own so a resume raises the same man. */
export function buildAlly({ seed = 0, classes, weapons, skills }) {
  const classData = (classes || []).find((c) => c?.name === ALLY_CLASS);
  if (!classData) return null;
  const unit = withEclipseSeed(`last-battle:ally:${Number(seed) >>> 0}`, () =>
    createPromotedEnemyUnit(
      classData,
      ALLY_LEVEL,
      weapons,
      ALLY_RUNG,
      skills,
      'finalBoss',
      classes,
    ),
  );
  const blade = (weapons || []).find((w) => w?.name === ALLY_WEAPON);
  if (blade) {
    const weapon = { ...structuredClone(blade), uid: 'itm_last_ally_blade' };
    unit.weapon = weapon;
    unit.inventory = [weapon];
  }
  Object.assign(unit, {
    name: ALLY_NAME,
    faction: 'player',
    isBoss: false,
    isElite: false,
    isLord: false,
    isCommander: false,
    consumables: [],
    affixes: [],
    currentHP: unit.stats.HP,
    hasMoved: false,
    hasActed: false,
    _lastAlly: true,
    // He cannot die here: at 1 HP he goes down on a knee and holds the far side from there.
    _holdsAtOne: true,
    _look: { name: 'The Lieutenant', isBoss: true, faction: 'enemy' },
  });
  delete unit.battleEntityId;
  return unit;
}

/** The order the names come back in: the living heroes, lords first, the seer last. */
export function namesInOrder(playerUnits) {
  const rank = (unit) => {
    const name = trueNameOf(unit);
    if (unit.isLord && name === SEER_NAME) return 3;
    if (unit.isCommander) return 0;
    return unit.isLord ? 1 : 2;
  };
  return living(playerUnits)
    .filter((unit) => unit._taken && !unit._taken.whole)
    .sort((a, b) => rank(a) - rank(b));
}

/**
 * The names come back. Every living unit: name, stats, skill, full HP. The Entity can fall from
 * here on. The copies still standing have no name to wear any more: each is only its class.
 */
export function ringBell({ state, playerUnits, enemyUnits }) {
  const restored = namesInOrder(playerUnits);
  for (const unit of restored) returnName(unit);
  for (const unit of living(playerUnits)) healUnitFully(unit);
  const entity = entityAmong(enemyUnits);
  if (entity) delete entity._holdsAtOne;
  const echoes = living(enemyUnits).filter(isEcho);
  for (const echo of echoes) echo.name = echo.className || echo.name;
  state.phase = 'named';
  return { restored, echoes };
}

/**
 * The seer fell: the far side has nobody to hold it. The Entity can fall; and if its first bar
 * still stood, it is the ordinary one now, with the damage done so far.
 */
export function comeLoose({ state, enemyUnits }) {
  if (!state || state.phase === 'loose') return false;
  const entity = entityAmong(enemyUnits);
  if (entity && state.phase === 'nameless') {
    const lost = entity.stats.HP - entity.currentHP;
    entity.stats.HP = Math.max(entity.stats.HP, state.fullHP);
    setUnitHP(entity, entity.stats.HP - lost, { disturbs: false });
  }
  state.phase = 'loose';
  if (entity) delete entity._holdsAtOne;
  return true;
}

/** Did this battle end the way only a tied run can: the names back, and the seer standing. */
export function isLastVictory({ state, playerUnits }) {
  return state?.phase === 'named' && Boolean(seerAmong(playerUnits));
}
