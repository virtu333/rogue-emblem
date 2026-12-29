// eventResults.js: what came of a choice or a settlement, one row per result (EventMenu,
// ContractSettlementMenu): the item's icon or the new unit's face, the words, a detail. The row's
// edge says whether it was good or bad news.
import { element as el } from './MenuSurface.js';
import { itemIcon } from './itemIcons.js';

function pictureOf(line, faceOf) {
  if (line.unit) return faceOf?.(line.unit) || null;
  if (!line.item) return null;
  try {
    return itemIcon(line.item, { size: 32 });
  } catch {
    return null; // a picture is decoration: the line reads without it
  }
}

/**
 * @param {object[]} lines - eventMenuModel.eventResultLines
 * @param {{ faceOf?: (unit: { uid: string, name: string }) => ?HTMLElement }} [options]
 * @returns {?HTMLElement} null for no lines
 */
export function eventResultList(lines, { faceOf = null } = {}) {
  if (!lines.length) return null;
  const list = el('ul', null, 'ev-results');
  list.setAttribute('aria-label', 'What came of it');
  for (const line of lines) {
    const item = el('li', null, `ev-result is-${line.tone}`);
    item.dataset.kind = line.kind;
    const picture = pictureOf(line, faceOf);
    if (picture) item.append(picture);
    const text = el('span', null, 'ev-result-text');
    text.append(el('strong', line.text, 'ev-result-line'));
    if (line.detail) text.append(el('small', line.detail, 'ev-result-detail'));
    item.append(text);
    list.append(item);
  }
  return list;
}
