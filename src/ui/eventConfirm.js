// eventConfirm.js: what a choice brings, drawn for its confirmation (docs/specs/event-nodes.md §10):
// one row per outcome with its chance beside it, and under it each effect as the thing it touches
// (the item's icon, the unit's face with its HP before and after) and what its words mean. The
// facts are EventChoicePreview's; this file only arranges them.
import { element as el } from './MenuSurface.js';
import { itemIcon } from './itemIcons.js';
import { hpEffectPreview } from '../engine/EventEffects.js';
import { statSum } from '../engine/EventSystem.js';
import { eventConfirmRows } from './eventMenuModel.js';

const ICON = 40;

/** A piece's picture, its bold line and the small print under it. */
function piece(picture, line, notes = []) {
  const box = el('div', null, `ev-piece${picture ? '' : ' is-plain'}`);
  if (picture) box.append(picture);
  const words = el('div', null, 'ev-piece-words');
  words.append(typeof line === 'string' ? el('b', line) : line);
  for (const { term, text, named } of notes) {
    const small = el('p', null, 'ev-piece-note');
    if (named) small.append(el('span', `${term}: `, 'ev-piece-term'));
    small.append(el('span', text));
    words.append(small);
  }
  box.append(words);
  return box;
}

function icon(subject) {
  try {
    return itemIcon(subject, { size: ICON });
  } catch {
    return null; // a picture is decoration: the line reads without it
  }
}

/** "HP 20 → 12", the number it ends on in the change's own colour. */
function hpLine(from, to, lead = '') {
  const line = el('b', null, 'ev-hp');
  line.append(el('span', `${lead}HP ${from}`));
  if (from !== to)
    line.append(el('span', ' → '), el('span', String(to), to < from ? 'is-bad' : 'is-good'));
  return line;
}

/** An `hp` effect: the commander's own line, or everyone it would change, face by face. */
function hpPiece(part, { run, face }) {
  const reached = hpEffectPreview(run, part.art.hp);
  if (!reached.length) return piece(null, part.text, []);
  if (part.art.hp.scope !== 'all') {
    const [{ unit, from, to }] = reached;
    return piece(face(unit), hpLine(from, to, `${unit.name}, `));
  }
  const changed = reached.filter(({ from, to }) => from !== to);
  if (!changed.length)
    return piece(null, part.text, [
      { text: part.art.hp.mode === 'heal' ? 'Everyone is at full HP.' : 'No one has HP to lose.' },
    ]);
  const box = piece(null, part.text);
  const list = el('ul', null, 'ev-hp-all');
  for (const { unit, from, to } of changed) {
    const item = el('li', null, 'ev-hp-unit');
    item.setAttribute('aria-label', `${unit.name}, HP ${from} to ${to}`);
    const portrait = face(unit);
    if (portrait) item.append(portrait);
    const figure = el('span', null, 'ev-hp-figure');
    figure.append(el('span', `${from} → `), el('b', String(to), to < from ? 'is-bad' : 'is-good'));
    item.append(figure);
    list.append(item);
  }
  box.append(list);
  return box;
}

/** A check: whose stats are read, and what they come to. */
function checkPiece(part, { run, face }) {
  const { stats, of } = part.art.check;
  if (of !== 'bestInArmy') return piece(null, part.text);
  const best = (run?.roster || []).reduce(
    (top, unit) => (!top || statSum(unit, stats) > statSum(top, stats) ? unit : top),
    null,
  );
  if (!best) return piece(null, part.text);
  return piece(face(best), `${best.name}, ${stats.join(' + ')} ${statSum(best, stats)}`, [
    { text: "Your army's best. Higher is better." },
  ]);
}

function pieceFor(part, context) {
  const { art } = part;
  if (art?.hp) return hpPiece(part, context);
  if (art?.check) return checkPiece(part, context);
  // One note needs no name beside the words it explains; several say which is which.
  const notes = (part.notes || []).map((note) => ({ ...note, named: part.notes.length > 1 }));
  const picture = art?.weaponTier
    ? icon(`${art.weaponTier} Sword`)
    : art?.item
      ? icon(art.item)
      : null;
  return piece(picture, part.text, notes);
}

/**
 * @param {object} choice - an eventView() choice
 * @param {{ run: object, face: (unit: object) => ?HTMLElement }} context
 * @returns {HTMLElement}
 */
export function eventConfirmContent(choice, context) {
  const rows = eventConfirmRows(choice.preview);
  // Nothing to weigh (a toll, a way out): the choice's own line stands in.
  if (!rows.length) return el('p', choice.hint || '', 'ev-confirm-hint');
  const box = el('div', null, `ev-confirm${rows.some((row) => row.lead) ? ' has-leads' : ''}`);
  let pictures = false;
  for (const row of rows) {
    const line = el('div', null, `ev-out${row.tone ? ` is-${row.tone}` : ''}`);
    if (row.lead)
      line.append(el('b', row.lead, `ev-out-lead${row.lead.endsWith('%') ? '' : ' is-word'}`));
    const pieces = el('div', null, 'ev-pieces');
    for (const part of row.pieces) {
      const drawn = pieceFor(part, context);
      pictures ||= !drawn.classList.contains('is-plain');
      pieces.append(drawn);
    }
    if (row.fallback)
      pieces.append(el('p', `${row.fallback.term}: ${row.fallback.text}`, 'ev-piece-note'));
    line.append(pieces);
    box.append(line);
  }
  if (pictures) box.classList.add('has-pictures');
  return box;
}
