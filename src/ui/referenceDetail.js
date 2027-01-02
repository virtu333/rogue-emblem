// Draws a Compendium entry's parts (referenceDetailModel.js): numbers in tiles, what the
// thing does in plain text, each weapon art as a card of its own, and its story in italics.
import './referenceDetail.css';
import { element } from './MenuSurface.js';
import { clueCard, profileCount, profilePortrait } from './profilePage.js';
import { weaponArtCard } from './weaponArtCard.js';

/** Numbers under their labels, six to a row (a unit's eight or nine take two) or `columns`. */
export function statTiles(rows, { title = '', columns = 0 } = {}) {
  const tiles = element('dl', null, 'rd-tiles');
  tiles.style?.setProperty?.(
    '--rd-columns',
    columns || (rows.length > 6 ? Math.ceil(rows.length / 2) : 6),
  );
  for (const { label, value } of rows) {
    // "20/20" is wider than a small phone's tile at full size.
    const tile = element('div', null, `rd-tile${String(value).length > 4 ? ' is-long' : ''}`);
    tile.append(element('dt', label), element('dd', value));
    tiles.append(tile);
  }
  if (!title) return tiles;
  const block = element('div', null, 'rd-titled');
  block.append(element('p', title, 'rd-label'), tiles);
  return block;
}

/** A rule under its name ("**Venomous** Foe loses 7 HP ..."): what an imbue adds to a weapon. */
export function namedRule(name, text, className = '') {
  const line = element('p', null, className);
  line.append(element('strong', name), ` ${text}`);
  return line;
}

const DRAW = {
  stats: (part) => statTiles(part.rows, { title: part.title }),
  text: (part) => element('p', part.text, 'rd-text'),
  clue: clueCard, // a boss's page (profilePage.js)
  note: (part) => element('p', part.text, 'rd-note'),
  lore: (part) => element('p', part.text, 'rd-lore'),
  art: (part) => weaponArtCard(part.art, { weapon: part.weapon, titled: part.titled !== false }),
  fact: (part) => {
    // A label too long for the column stands over its text.
    const row = element('p', null, part.label.length > 14 ? 'rd-fact is-wide' : 'rd-fact');
    row.append(element('span', part.label, 'rd-label'), element('span', part.text));
    return row;
  },
};

/** Append the entry's heading (name, what it is, `keys`: an item's tags) and its parts. */
export function appendReferenceDetail(article, { name, detail, hero = null, keys = null }) {
  article.classList.add('has-parts');
  const head = element('div', null, 'rd-head');
  const title = element('div', null, 'rd-title');
  title.append(element('h3', name));
  if (detail.kicker) title.append(element('p', detail.kicker, 'rd-kicker'));
  if (keys) title.append(keys);
  if (detail.meta?.length) {
    const meta = element('p', null, 'rd-meta');
    meta.append(...detail.meta.map((fact) => element('span', fact)));
    title.append(meta);
  }
  if (detail.progress) title.append(profileCount(detail.progress));
  const picture = hero || (detail.portrait ? profilePortrait(detail.portrait) : null);
  if (picture) head.append(picture);
  head.append(title);
  article.append(head, ...detail.parts.map((part) => DRAW[part.kind](part)));
}
