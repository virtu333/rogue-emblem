// battleDetails.js — the phone rail's "Battle details": what the battle panel itself has no
// room for. The model (pure) picks what to say; appendBattleDetails draws it with the item
// details' parts (referenceDetail.css), so the two read alike: numbers in tiles, labels dim,
// the place's story in italics, and an explanation only behind its ⓘ.
//
// Nothing here repeats a line the panel already shows (terrain, threat, HP, weapon). The
// turn, par and Vision are listed only while the panel's own header gives way to a unit.

import { carriedItemInfo, wardInfo } from '../engine/BattleInformation.js';
import { getDisplayLevel } from '../engine/UnitManager.js';
import { compactBattleObjective } from './battleSidebarDisplay.js';
import { canUseDanger } from './battleMenuModel.js';
import { DANGER_HELP } from './helpTopics.js';
import { attachInfo } from './infoAffordance.js';
import { battlePlace } from './placeDisplay.js';
import { statTiles } from './referenceDetail.js';
import { showsXp, xpBarFacts } from './xpBar.js';
import './battleDetails.css';

const MAX_PINS = 5;
const fact = (id, label, text) => ({ id, label, text });

/** The turn line's parts: "Turn: 9 / Par: 7 (B) | Pressure: XP x0.90 …" (BattleScene.renderTurnCounter). */
export function turnFacts(turnText = '') {
  const text = String(turnText || '');
  const [, turn = '', par = '', rating = ''] =
    text.match(/Turn:\s*(\d+)(?:\s*\/\s*Par:\s*(\d+)\s*\(([^)]+)\))?/) || [];
  const pressure = text.match(/Pressure:\s*([^|]+)/)?.[1].trim() || '';
  return { turn, par, rating, pressure };
}

/**
 * @param {object} scene the battle
 * @param {object|null} unit the unit the panel shows
 * @param {{ headerHidden?: boolean }} [options] the panel's turn and objective header is away
 */
export function battleDetailsModel(scene, unit, { headerHidden = false } = {}) {
  const place = battlePlace(scene.gameData, scene.battleConfig, scene.battleParams?.act);
  const { turn, par, rating, pressure } = turnFacts(scene.turnCounterText?.text);
  const vision =
    scene.getVisionChargesRemaining?.() ?? scene.runManager?.visionChargesRemaining ?? 0;
  const battle = [];
  const facts = [];
  if (headerHidden) {
    if (turn) battle.push({ label: 'Turn', value: turn });
    if (par) battle.push({ label: 'Par', value: par }, { label: 'Rating', value: rating });
    battle.push({ label: 'Vision', value: String(Math.max(0, Math.trunc(vision))) });
    if (scene.objectiveText?.text)
      facts.push(fact('goal', 'Goal', compactBattleObjective(scene.objectiveText.text)));
    const shadow = scene._eclipseHud?.label?.();
    if (shadow) facts.push(fact('eclipse', 'Eclipse', shadow));
  }
  if (pressure) facts.push(fact('pressure', 'Past par', pressure));
  const boss = scene._bossPresence?.summaryLine?.();
  if (boss) facts.push(fact('boss', 'Boss', boss));
  const contract = scene._contractHud?.model?.();
  if (contract) facts.push(fact('contract', '', contract.title));

  return {
    place,
    battle,
    facts,
    unit: unitModel(scene, unit),
    danger: canUseDanger(scene)
      ? {
          pinned: Boolean(scene.keepDangerVisible),
          note:
            scene.pinnedThreatEnemies?.size >= MAX_PINS
              ? `${MAX_PINS} enemy ranges pinned. The next one replaces the oldest.`
              : '',
        }
      : null,
  };
}

function unitModel(scene, unit) {
  if (!unit) return null;
  const tiles = [{ label: 'Level', value: String(getDisplayLevel(unit)) }];
  if (showsXp(unit)) {
    const extended = scene.runManager?.getDifficultyModifier?.('extendedLevelingEnabled', false);
    tiles.push({
      label: 'EXP',
      value: xpBarFacts(unit, { extendedLevelingEnabled: extended === true }).value,
    });
  }
  const move = unit.mov ?? unit.stats?.MOV;
  if (Number.isFinite(move)) tiles.push({ label: 'Move', value: String(move) });
  const notes = [carriedItemInfo(unit)?.text, wardInfo(unit)?.text].filter(Boolean);
  return { name: unit.name, tiles, notes };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const FACT_CLASS = { boss: 'mb-boss-line', contract: 'mb-contract-detail' };

/**
 * Fill the open panel.
 * @param {HTMLElement} panel
 * @param {object} model battleDetailsModel's
 * @param {{ button: (label: string, action: () => void) => HTMLElement, togglePin: () => void,
 *   openHelp: (title: string, blocks: Array) => void }} actions
 */
export function appendBattleDetails(panel, model, { button, togglePin, openHelp }) {
  panel.classList.add('has-parts', 'bd-panel');
  const { place, battle, facts, unit, danger } = model;
  if (place.title) {
    const head = el('div', 'bd-section');
    head.append(el('h3', 'bd-title', place.title));
    if (place.lore) head.append(el('p', 'rd-lore', place.lore));
    panel.append(head);
  }
  if (battle.length) panel.append(statTiles(battle, { columns: battle.length }));
  for (const { id, label, text } of facts) {
    const row = el('p', `${label ? 'rd-fact' : 'rd-text'} ${FACT_CLASS[id] || ''}`.trim());
    if (label) row.append(el('span', 'rd-label', label));
    row.append(el('span', '', text));
    panel.append(row);
  }
  if (unit) {
    const block = el('div', 'bd-section bd-unit');
    block.append(statTiles(unit.tiles, { title: unit.name, columns: unit.tiles.length }));
    for (const note of unit.notes) block.append(el('p', 'rd-text', note));
    panel.append(block);
  }
  if (danger) {
    const block = el('div', 'bd-section bd-danger');
    const heading = el('h4', 'bd-heading', 'Danger');
    block.append(heading);
    attachInfo(block, {
      title: 'Danger',
      heading,
      preview: DANGER_HELP[0].lead,
      open: () => openHelp('Danger', DANGER_HELP),
    });
    if (danger.note) block.append(el('p', 'rd-text', danger.note));
    block.append(button(danger.pinned ? 'Unpin Danger' : 'Pin Danger', togglePin));
    panel.append(block);
  }
}
