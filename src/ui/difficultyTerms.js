// The terms under the difficulty banners (choiceContent.difficultyBannerContent): the road drawn
// act by act, then the few numbers the rungs are compared by, each always in its own column.
// The rung's other rules open in a window of their own.
import { element, button } from './MenuSurface.js';
import './difficultyTerms.css';

/** "I — II — III — the Lieutenant": read aloud as one sentence. */
function roadLine(road) {
  const line = element('p', null, 'dt-road');
  line.setAttribute('role', 'img');
  line.setAttribute('aria-label', road.label);
  for (const act of road.acts) line.append(element('span', act, 'dt-act'));
  if (road.end) line.append(element('strong', road.end, 'dt-end'));
  return line;
}

function numberRow(name, cells, note = '') {
  const row = element('div', null, 'dt-row');
  row.dataset.row = name.toLowerCase();
  const list = element('dl', null, 'dt-cells');
  for (const cell of cells) {
    const item = element('div', null, 'dt-cell');
    if (cell.row === 'pay') item.classList.add('is-pay');
    item.append(element('dt', cell.label), element('dd', cell.value));
    list.append(item);
  }
  row.append(element('h3', name), list);
  if (note) row.append(element('p', note, 'dt-note'));
  return row;
}

/** Fill `card` with a rung's terms; `openRules` opens the window with the rest. */
export function fillDifficultyTerms(card, content, openRules) {
  card.classList.add('dt-terms');
  if (content.road) card.append(roadLine(content.road));
  if (content.foes.length) card.append(numberRow('Foes', content.foes, content.foesNote));
  if (content.you.length) card.append(numberRow('You', content.you));
  if (content.lines.length) {
    if (!content.foes.length) card.classList.add('is-brief');
    const list = element('ul', null, 'dt-lines');
    for (const line of content.lines) list.append(element('li', line));
    card.append(list);
  }
  if (content.moreCount) {
    const more = button(`${content.moreCount} more rules`, openRules, 'dt-more');
    more.dataset.focus = 'rules';
    more.setAttribute('aria-haspopup', 'dialog');
    const chevron = element('span', null, 'dt-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    more.append(chevron);
    card.append(more);
  }
  return card;
}

/** The rules window's blocks (ContextHelp): the rest of a rung's rules under their headings. */
export function difficultyRuleBlocks(content) {
  return content.more.map((group) => ({ title: group.title, points: group.lines }));
}
