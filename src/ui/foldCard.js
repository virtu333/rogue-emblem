// A card that folds: one line that says what is inside and its headline, and a tap to open
// it. A weapon's comparison, its forges and its arts all fold this way (roster, shop, rewards).
// A native disclosure, so touch, keyboard and pad open it as they press any button.
import './foldCard.css';
import { element } from './MenuSurface.js';

/**
 * `title` is text or nodes; `glance` (text or a node) stands at the line's right edge and is
 * what a closed card still tells. Cards of one kind can move together (`key`): a tap on one
 * opens or closes every card of its kind on the page, so weapons compare without a tap each.
 * `folds` is a Set the owner keeps of the kinds that are open, so the next page opens the same;
 * `page()` is the scrolling element that holds them.
 */
export function foldCard(title, body, { glance = null, className = '', folds, key, page } = {}) {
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
    card.setAttribute('data-fold', key);
    line.addEventListener('click', (event) => {
      event.preventDefault();
      foldTogether(card, line, page?.(), { folds, key });
    });
  }
  return card;
}

/** Cards above the tapped one change height too: the page scrolls so its line stays put. */
function foldTogether(card, line, page, { folds, key }) {
  const open = !card.open;
  if (open) folds.add(key);
  else folds.delete(key);
  const before = line.getBoundingClientRect().top;
  const kin = page ? page.querySelectorAll('.fold-card') : [];
  for (const each of [card, ...kin]) if (each.getAttribute('data-fold') === key) each.open = open;
  if (page) page.scrollTop += line.getBoundingClientRect().top - before;
}
