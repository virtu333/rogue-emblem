// keepsakeCard.js — what a captain was carrying, shown in the middle of the screen: its picture,
// its name and what can be seen on it (docs/specs/last-thread.md, "Keepsakes").

import { keepsakesOf, lastThreadConfig } from '../../engine/LastThread.js';
import { el } from '../ceremonyDom.js';
import { ceremoniesOf } from './FilmStage.js';
import { lastThreadPlateUrl } from './plates.js';
import './lastThread.css';

const HOLD_MS = 6000;
const OUT_MS = 260;

/** One keepsake's picture, 96 pixels square. */
export function keepsakeImage({ id, name }) {
  const img = el('img', 'lt-keepsake-art');
  img.src = lastThreadPlateUrl(`keepsake-${id}`);
  img.alt = name;
  img.decoding = 'async';
  return img;
}

/** The four in a row, an empty place for each one not held. */
export function keepsakeRow(run, gameData) {
  const row = el('div', 'lt-keepsake-row');
  const held = new Set(keepsakesOf(run, gameData).map(({ id }) => id));
  for (const keepsake of Object.values(lastThreadConfig(gameData).keepsakes)) {
    const has = held.has(keepsake.id);
    const cell = el('figure', `lt-keepsake-cell${has ? '' : ' is-empty'}`);
    if (has) cell.append(keepsakeImage(keepsake), el('figcaption', '', keepsake.name));
    row.append(cell);
  }
  return row;
}

/** Show it until the player goes on. Resolves at once where nothing can be shown. */
export async function showKeepsake(scene, keepsake) {
  const layer = ceremoniesOf(scene).showPicture('keepsake', keepsake.name);
  if (!layer) return;
  const card = el('div', 'lt-keepsake');
  card.append(
    keepsakeImage(keepsake),
    el('h2', 'lt-keepsake-name', keepsake.name),
    el('p', 'lt-keepsake-text', keepsake.text),
  );
  layer.stage.append(card);
  layer.stage.classList.add('re-keyart-ready');
  layer.stage.removeAttribute('aria-hidden');
  try {
    await layer.hold(HOLD_MS);
  } finally {
    await layer.close(OUT_MS);
  }
}
