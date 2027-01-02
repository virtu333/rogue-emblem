// battleMenuModel — a battle menu as data (no Phaser, no DOM).
//
// A menu is a list of rows with stable ids. The desktop canvas menu and the phone
// rail each render the same rows; neither needs the other's objects. What a row
// offers, why it is greyed and what choosing it does live here once.
//
// A row:
//   id           stable within the menu ('ability:blink', 'back')
//   label        the command's name
//   status       an optional second line (uses left, why it is unavailable)
//   description  an optional explanation (the rail shows it under the row)
//   note         an optional aside that informs without renaming the command
//   item         the weapon/item/staff the row stands for, if any
//   disabled     shown but not choosable
//   color        the canvas text colour
//   invoke()     what choosing the row does

import { battleRail } from './battleRail.js';

/**
 * The commands that win the battle (Seize on the throne, Escape on an exit). Both menus
 * mark them apart from the ordinary commands, in the green the exits are drawn in: the
 * canvas row's text, the rail button's fill (`mb-win-command`; `mb-objective` is a
 * different element, the rail's objective details row).
 */
export const OBJECTIVE_COMMAND_IDS = Object.freeze(['seize', 'escape']);

/** Is this row a command that wins the battle (and is it choosable)? */
export function isObjectiveCommand(row) {
  return Boolean(row) && !row.disabled && OBJECTIVE_COMMAND_IDS.includes(row.id);
}

/**
 * The commands worth noticing before any other: striking a foe, and the chances that exist
 * only where the unit stands now (a recruit to Talk to, a circle to Unweave, an enemy
 * ballista to Capture). Both menus draw them in gold: the canvas row's text, the rail
 * button's fill (`mb-primary`).
 */
export const KEY_COMMAND_IDS = Object.freeze(['attack', 'talk', 'unweave', 'capture', 'ring']);

/**
 * The one command the story is waiting for (the bell in the last battle). It is gold like the key
 * commands and lit besides, so that it can't be read as one more row among them.
 */
export const STORY_COMMAND_IDS = Object.freeze(['ring']);
export function isStoryCommand(row) {
  return Boolean(row) && !row.disabled && STORY_COMMAND_IDS.includes(row.id);
}

/** Is this row one of them (and is it choosable)? */
export function isKeyCommand(row) {
  return Boolean(row) && !row.disabled && KEY_COMMAND_IDS.includes(row.id);
}

/** Staff, while it can be used: the pale green of a heal, quieter than the gold. */
export function isStaffCommand(row) {
  return Boolean(row) && !row.disabled && row.id === 'staff';
}

/** A command row's text colour on the canvas menu. */
export function commandColor(row, palette) {
  if (row.disabled) return palette.muted;
  if (isObjectiveCommand(row)) return palette.good;
  if (isStaffCommand(row)) return palette.hpGain;
  return isKeyCommand(row) ? palette.accentText : palette.text;
}

/**
 * A unit's commands in the order they matter: what wins the battle or can be done only
 * here, then what the unit does to a foe or for an ally, then its gear and small moves,
 * Wait last. An id not named here keeps its place among the middle ones.
 */
const FIRST_COMMANDS = ['ring', 'seize', 'escape', 'talk', 'unweave', 'stealChest', 'hiddenShop'];
const DEED_COMMANDS = [
  'attack',
  'weaponArt',
  'staff',
  'dance',
  'ability',
  'smash',
  'breakChest',
  'capture',
];
const LAST_COMMANDS = ['item', 'equip', 'trade', 'swap', 'shove', 'pull', 'break', 'promote', 'reclass', 'wait']; // prettier-ignore

/** `commands` ([{ id }]) in that order; a greyed deed follows the ones that can be done. */
export function inCommandOrder(commands, isBlocked = () => false) {
  const rank = ({ id }) => {
    if (FIRST_COMMANDS.includes(id)) return FIRST_COMMANDS.indexOf(id);
    if (DEED_COMMANDS.includes(id)) return (isBlocked(id) ? 200 : 100) + DEED_COMMANDS.indexOf(id);
    if (LAST_COMMANDS.includes(id)) return 400 + LAST_COMMANDS.indexOf(id);
    return 300;
  };
  return [...commands].sort((a, b) => rank(a) - rank(b));
}

/** Normalise one row (every field present, so renderers never guess). */
export function menuRow({
  id,
  label,
  status = null,
  description = null,
  note = null,
  item = null,
  disabled = false,
  color = null,
  invoke,
}) {
  if (!id) throw new Error('menuRow: a row needs a stable id');
  if (typeof invoke !== 'function') throw new Error(`menuRow ${id}: invoke must be a function`);
  return { id, label, status, description, note, item, disabled: Boolean(disabled), color, invoke };
}

/** A row's text as one block: its name, then its status on a second, indented line. */
export function rowText(row) {
  return row.status ? `${row.label}\n   ${row.status}` : row.label;
}

/**
 * The phone rail renders battle menus (it exists only with the touch UI, and hides
 * any canvas rows). A menu built from rows skips its canvas rows then.
 */
export function railOwnsMenus(scene) {
  return Boolean(battleRail(scene));
}

/**
 * A command of the scene's open menu by its row id, or null (no menu open, the menu
 * was replaced, or it does not offer the command). BattleScene._registerActionMenu
 * publishes each menu's items with the menu they belong to.
 */
export function openMenuCommand(scene, id) {
  const published = scene?._actionMenuPublished;
  if (!published || !scene.actionMenu || published.objects !== scene.actionMenu) return null;
  return published.items.find((item) => item?.id === id) || null;
}

/**
 * States whose open menu is a unit's command rows: its action menu, or the confirm
 * after a Canto move (Wait ends the turn there; Back returns to the Canto choice).
 */
export const CANTO_CONFIRM_STATE = 'CANTO_CONFIRM';
export function isUnitMenuState(state) {
  return state === 'UNIT_ACTION_MENU' || state === CANTO_CONFIRM_STATE;
}

export const DANGER_STATES = new Set([
  'PLAYER_IDLE',
  'UNIT_SELECTED',
  'UNIT_ACTION_MENU',
  'CANTO_MOVING',
  CANTO_CONFIRM_STATE,
  'DEPLOY_POSITIONING',
]);

export function canUseDanger(scene) {
  return (
    DANGER_STATES.has(scene?.battleState) &&
    scene.turnManager?.currentPhase !== 'enemy' &&
    !scene.isStoryInputLocked?.() &&
    !scene._isPrologueGateActive?.()
  );
}
