// The placement controls: what to do, who is still waiting, Auto-place / Clear and
// Start. The phone's rail and the desktop's side panel both render them.
import { unitPortrait } from './unitPortrait.js';
import { formationUnitLine } from './FormationPicker.js';
import { isUnarmed } from '../engine/UnitManager.js';
import { inputHint } from '../utils/inputHint.js';

export const DANGER_STATUS_LEGEND =
  'Purple outline: a foe’s status staff (Sleep, Silence) can reach.';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

/**
 * Fill `container` with the placement controls. `makeButton(label, action, cls)`
 * lets the host supply its own press handling (the rail's cancelable press).
 */
export function renderFormationPanel(container, formation, makeButton, { withStart = true } = {}) {
  const s = formation.scene;
  const n = formation.units.length;
  const placed = formation.placed();
  const held = formation.heldUnit;
  // A placed unit in hand moves, swaps or goes back to wait; a waiting one is placed.
  const moving = held && formation.heldTile() !== null;
  const bench = formation.benched();
  const press = inputHint(s, 'Click', 'Tap');
  container.append(
    el(
      'p',
      'fm-lead',
      moving
        ? `Move ${held.name}: ${press.toLowerCase()} a tile, or a unit to swap.`
        : held
          ? `${press} a blue tile for ${held.name}.`
          : placed < n
            ? `${press} a tile to fill it, or a unit to move it.`
            : `Everyone is in place. ${press} a unit to move it.`,
    ),
  );
  const count = el('p', 'fm-count', `${placed} / ${n} placed`);
  count.setAttribute('role', 'status');
  container.append(count);
  // Danger's purple outline (status-staff reach) is otherwise unexplained on this screen.
  // Danger's overlay, or a single foe's look (its focus edge), may carry it.
  const statusEdge = (zone) => zone?.visible && zone.tiles?.some((tile) => tile.statusThreat);
  if (statusEdge(s.dangerZone) || statusEdge(s._inputController?._idleThreat))
    container.append(el('p', 'fm-legend', DANGER_STATUS_LEGEND));
  // A placed fighter with nothing it can wield (the bench marks one still waiting).
  const unarmed = formation.units.filter((u) => !bench.includes(u) && isUnarmed(u));
  if (unarmed.length)
    container.append(
      el('p', 'fm-notice', `Unarmed: ${unarmed.map((unit) => unit.name).join(', ')}.`),
    );
  if (formation.lesson) container.append(el('p', 'fm-notice', formation.lesson));
  if (formation.notice) container.append(el('p', 'fm-notice', formation.notice));

  const tools = el('div', 'fm-tools');
  if (moving) {
    const u = formation.heldIndex();
    tools.append(
      makeButton('Options', () => formation.openUnitMenu(u), 'fm-options'),
      makeButton('Remove', () => formation.unplace(u), 'fm-remove'),
      makeButton('Cancel', () => formation.release(), 'fm-release'),
    );
  } else {
    if (bench.length)
      tools.append(makeButton('Auto-place', () => formation.autoPlace(), 'fm-auto'));
    if (placed > 0) tools.append(makeButton('Clear', () => formation.clearAll(), 'fm-clearall'));
    // Gear, items, accessories and skills without leaving for the route map.
    if (formation.canOpenRoster?.()) {
      const roster = makeButton('Roster', () => formation.openRoster(), 'fm-roster');
      roster.setAttribute('aria-label', 'Roster: equip, trade and set skills');
      roster.title = 'Equip, trade and set skills, then come back here';
      tools.append(roster);
    }
  }
  if (tools.childElementCount) container.append(tools);
  if (bench.length) {
    const list = el('div', 'fm-bench');
    list.setAttribute('aria-label', 'Waiting to be placed');
    for (const unit of bench) {
      const chip = makeButton('', () => formation.holdUnit(unit), 'fm-chip');
      chip.setAttribute('aria-pressed', String(held === unit));
      chip.setAttribute('aria-label', `${unit.name}, ${formationUnitLine(unit)}`);
      const face = unitPortrait(s, s.gameData, unit, 'mr-unit-face');
      if (face) chip.append(face);
      const text = el('span', 'fm-chip-text');
      // A fighter with nothing it can wield is marked on the bench, before it is placed.
      const role = `${unit.className || ''}${isUnarmed(unit) ? ' · Unarmed' : ''}`;
      text.append(el('strong', '', unit.name), el('small', '', role));
      chip.append(text);
      list.append(chip);
    }
    container.append(list);
  }

  if (withStart) container.append(startButton(formation, makeButton));
}

export function startButton(formation, makeButton) {
  const block = formation.startBlock();
  const ready = block === null;
  const start = makeButton(
    'Start battle',
    () => formation.start(),
    'mb-primary re-btn--primary fm-start',
  );
  start.disabled = !ready;
  if (!ready) {
    const n = formation.units.length;
    const why =
      block.kind === 'count'
        ? block.need >= n
          ? `place everyone first: ${formation.placed()} of ${n}`
          : `place at least ${block.need}: ${formation.placed()} of ${n}`
        : block.kind === 'commander'
          ? `place ${block.name} first`
          : 'a unit is on a tile it cannot stand on';
    start.setAttribute('aria-label', `Start battle (${why})`);
  }
  return start;
}
