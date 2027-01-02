// What the desktop's side panel says, as data (DesktopBattlePanel draws it). No Phaser, no DOM.
import { getStaticCombatStats, isStaff } from '../engine/Combat.js';
import { getDisplayLevel } from '../engine/UnitManager.js';
import { relocatePrompt } from '../engine/StaffRelocation.js';
import { CANTO_CONFIRM_STATE, isUnitMenuState } from './battleMenuModel.js';
import { compactBattleObjective } from './battleSidebarDisplay.js';

/** "Turn: 3 / Par: 7 (S) | Pressure: ..." (BattleScene.renderTurnCounter) in parts. */
export function turnLine(text = '') {
  const source = String(text || '');
  const par = source.match(/Par:\s*(\d+)\s*\(([^)]+)\)/);
  const pressure = source.match(/Pressure: ([^|]+)/);
  return {
    par: par ? { turns: Number(par[1]), grade: par[2] } : null,
    pressure: pressure ? pressure[1].trim() : '',
  };
}

/** The objective in a few words: "Rout · 6 foes left" for the strip's longer count. */
export function objectiveLine(text) {
  const line = compactBattleObjective(text);
  const left = line.match(/^(.* · )?(\d+) enem(?:y|ies) remains?$/);
  if (!left) return line;
  return `${left[1] || ''}${left[2]} ${left[2] === '1' ? 'foe' : 'foes'} left`;
}

/** The objective's lines that `side` (secondaryObjectiveStatus) already says in short ("Smith village: …"). */
const SAID_BY = { village: /^(\w+ )?village:/i, reinforcements: /^Reinforcements / };

/** Every line of the objective after its first, but for those a side part of it says in short. */
export function objectiveExtra(text, side = []) {
  const said = side.map((part) => SAID_BY[part.id]).filter(Boolean);
  return String(text || '')
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line && !said.some((match) => match.test(line)));
}

/** The eight numbers a player compares units by. Avoid is off terrain: the tile has its own. */
export function unitTiles(unit) {
  const stats = unit?.stats || {};
  const armed = unit?.weapon && !isStaff(unit.weapon);
  const combat = armed ? getStaticCombatStats(unit, unit.weapon) : null;
  const n = (value) => (Number.isFinite(Number(value)) ? String(Math.trunc(Number(value))) : '–');
  return [
    ['Attack', combat ? n(combat.atk) : '–'],
    ['Hit', combat ? n(combat.hit) : '–'],
    ['Crit', combat ? n(combat.crit) : '–'],
    ['Atk speed', n(combat?.as ?? stats.SPD)],
    ['Def', n(stats.DEF)],
    ['Res', n(stats.RES)],
    ['Avoid', n((Number(stats.SPD) || 0) * 2 + (Number(stats.LCK) || 0))],
    ['Move', n(unit?.mov ?? stats.MOV)],
  ];
}

/** "Lord · Lv 8", or "Level 5" for a foe named after its class. */
export function unitSubtitle(unit) {
  const level = getDisplayLevel(unit);
  return unit.className && unit.className !== unit.name
    ? `${unit.className} · Lv ${level}`
    : `Level ${level}`;
}

const CHOOSE_ALLY = 'Choose an ally, here or on the map.';
const HINTS = {
  PLAYER_IDLE: 'Click one of your units.',
  SELECTING_TARGET: 'Choose a target, here or on the map.',
  SELECTING_HEAL_TARGET: CHOOSE_ALLY,
  SELECTING_CURE_TARGET: CHOOSE_ALLY,
  SELECTING_TRADE_TARGET: CHOOSE_ALLY,
  SELECTING_SWAP_TARGET: CHOOSE_ALLY,
  SELECTING_SHOVE_TARGET: CHOOSE_ALLY,
  SELECTING_PULL_TARGET: CHOOSE_ALLY,
  SELECTING_DANCE_TARGET: CHOOSE_ALLY,
  SELECTING_REMAINS_TARGET: 'Choose remains, here or on the map.',
  SELECTING_AREA_CENTER: 'Click a lit tile to aim there.',
  CANTO_MOVING: 'Click a blue tile to ride on, or stay here.',
  CANTO_CONFIRM: 'Wait here, or go back to choose another tile.',
  TURN_START_RESOLVING: 'Applying turn-start effects…',
};

/** What a click on the map does now, or ''. `scene` is BattleScene. */
export function actionHint(scene) {
  const state = scene?.battleState || '';
  const unit = scene?.selectedUnit;
  if (state === 'UNIT_SELECTED' && unit)
    return `Click a blue tile to move, a foe to attack, or ${unit.name} to act here.`;
  if (state === 'SELECTING_STAFF_ALLY' || state === 'SELECTING_STAFF_TILE') {
    const ally = state === 'SELECTING_STAFF_TILE' ? scene.staffRelocateAlly : null;
    // The phone's sentence, in the mouse's words; the panel has its own Back button.
    const prompt = relocatePrompt(unit?.weapon, unit, ally) || 'Click a lit tile.';
    return prompt.replace(/\bTap\b/g, 'Click').replace(/ Back [^.]*\.$/, '');
  }
  if (state === 'SELECTING_ABILITY_TILE') {
    const step = scene._pendingAbility?.step;
    if (step === 'destination') return 'Click a lit tile to warp to. You strike a foe from there.';
    if (step === 'target') return 'Click a foe to strike from the outlined tile.';
    return 'Click a lit tile.';
  }
  if (HINTS[state]) return HINTS[state];
  return state.startsWith('SELECTING_') ? 'Click a lit target.' : '';
}

/** The panel's layout for a battle state: what stands under the unit card. */
export function panelMode(scene, { menu = false, forecast = false } = {}) {
  const state = scene?.battleState || '';
  if (forecast && ['SHOWING_FORECAST', 'CONFIRMING_ATTACK'].includes(state)) return 'forecast';
  if (state === 'DEPLOY_POSITIONING') return 'formation';
  if ((isUnitMenuState(state) || state === 'SELECTING_AREA_CENTER') && menu) return 'menu';
  if (state.startsWith('SELECTING_') || state === 'CANTO_MOVING' || state === CANTO_CONFIRM_STATE)
    return 'choose';
  return 'turn';
}

/** How far a hand may slip within a double click (CSS px). */
const STILL_PX = 4;

/**
 * The last mouse press in the panel, kept until the mouse leaves that spot: a button that takes
 * the place of the one pressed is under a mouse that never went to it. `command` is the pressed
 * button's, null for a move or a press elsewhere. Pure.
 */
export function stillPress(was, { x, y, command = null }) {
  if (was && Math.hypot(x - was.x, y - was.y) <= STILL_PX) return was;
  return command === null ? null : { x, y, command };
}

/** The menu's row that leaves it: shown last, in steel blue, with the Esc key. */
export function isBackRow(item) {
  return item?.id === 'back' || /^(Back|Cancel)$/.test(String(item?.label || '').trim());
}

/**
 * Where an arrow key goes from cell `from` in a grid of `columns`: the next enabled cell that
 * way, round to the other end when there is none. `enabled` holds one boolean per cell. Pure.
 */
export function stepMenuCell(enabled, from, dx, dy, columns = 2) {
  const n = enabled.length;
  if (!enabled.some(Boolean)) return -1;
  if (!(from >= 0)) return enabled.findIndex(Boolean);
  const step = dy ? Math.sign(dy) * columns : Math.sign(dx);
  if (!step) return from;
  for (let i = from + step; i >= 0 && i < n; i += step) if (enabled[i]) return i;
  // Down from a cell with nothing below it (an odd last row) still reaches the end.
  const order = step > 0 ? [...enabled.keys()] : [...enabled.keys()].reverse();
  const at = order.indexOf(from);
  const beyond = Math.abs(step) > 1 ? order.slice(at + 1).filter((i) => enabled[i]) : [];
  if (beyond.length) return beyond[beyond.length - 1];
  return order.find((i) => enabled[i]);
}
