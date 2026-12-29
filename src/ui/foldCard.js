// A card that folds: one line that says what is inside and its headline, and a tap to open
// it. A weapon's comparison, its forges and its arts all fold this way (roster, shop, rewards).
// A native disclosure, so touch, keyboard and pad open it as they press any button.
import './foldCard.css';
import { element } from './MenuSurface.js';

/**
 * `title` is text or nodes; `glance` (text or a node) stands at the line's right edge and is
 * what a closed card still tells. `folds` is a Set the owner keeps: a kind of card the player
 * opened (`key`) stays open as the page is drawn again.
 */
export function foldCard(title, body, { glance = null, className = '', folds, key } = {}) {
  const card = element('details', null, `fold-card ${className}`.trim());
  const line = element('summary');
  const name = element('span', null, 'fold-title');
  name.append(...[title].flat());
  line.append(name);
  if (glance) {
    const said = element('span', null, 'fold-glance');
    said.append(glance);
    line.append(said);
  }
  card.append(line, ...[body].flat());
  if (folds && key) {
    card.open = folds.has(key);
    card.addEventListener?.('toggle', () => {
      if (card.open) folds.add(key);
      else folds.delete(key);
    });
  }
  return card;
}
