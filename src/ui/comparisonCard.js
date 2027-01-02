// A card that folds over what a weapon changes for one unit: one row per stat, old → new with
// the change (green better, red worse); an unchanged number shows once, marked "same". Closed,
// it still tells every number that changes ("Atk +3 · AS −2 · Hit −10"). The roster compares an item with the one in
// hand; the battle rewards compare the same item for each unit that can wield it.
import './comparisonCard.css';
import { foldCard } from './foldCard.js';
import { element } from './MenuSurface.js';

const signed = (n) => (n > 0 ? `+${n}` : `\u2212${-n}`);
const deltaText = (row) =>
  element('span', signed(row.delta), `mr-compare-delta ${row.better ? 'mr-up' : 'mr-down'}`);

/** The rows alone, for a page that already says whose they are. */
export function comparisonRows(rows) {
  const list = element('dl', null, 'mr-compare-rows');
  for (const row of rows) {
    const value = element('dd');
    if (row.delta === 0) {
      value.append(element('span', String(row.to)), element('span', 'same', 'mr-compare-same'));
    } else {
      value.append(
        element('span', String(row.from), 'mr-compare-from'),
        element('span', '\u2192', 'mr-compare-arrow'),
        element('span', String(row.to), 'mr-compare-to'),
      );
      if (row.delta != null) value.append(deltaText(row));
    }
    list.append(element('dt', row.label), value);
  }
  return list;
}

const SHORT = { atk: 'Atk', as: 'AS' };
const NBSP = '\u00a0';

/** What a closed card tells: each number that changes, short, a loss beside the gain it costs. */
function changesGlance(rows) {
  const changed = rows.filter((row) => row.delta !== 0);
  const glance = element('span', changed.length ? null : 'Same numbers');
  changed.forEach((row, i) => {
    if (i) glance.append(' · ');
    const change = element('span', `${SHORT[row.id] || row.label}${NBSP}`, 'mr-compare-change');
    change.append(row.delta == null ? String(row.to) : deltaText(row));
    glance.append(change);
  });
  return glance;
}

/** `title`: text or nodes. `rows`: weaponComparisonRows. `folds`: foldCard's `folds` and `page`. */
export function comparisonCard(title, rows, folds = {}) {
  return foldCard(title, comparisonRows(rows), {
    glance: changesGlance(rows),
    ...folds,
    className: 'mr-compare',
    key: 'compare',
  });
}
