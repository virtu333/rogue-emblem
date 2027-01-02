// AchievementsTab — the Records screen's second tab (docs/specs/achievements.md §5): a summary
// (earned of all, a bar, a medal count per tier) and one list per section, each row a medal,
// a name, its rule, and its date or progress. A row that counts a set opens on a tap to the
// pieces that count. Content comes from ui/achievementsModel.js;
// this file only lays it out. Styles: achievements.css.

import { button, element } from './MenuSurface.js';
import { menuGlyph } from './menuGlyphs.js';
import { HIDDEN_TEXT, achievementPieceNames, achievementsView } from './achievementsModel.js';
import { achievementsOnDevice } from '../engine/AchievementStore.js';
import { achievementTotals } from '../engine/AchievementFacts.js';

/**
 * A tier's trophy: the Achievements cup in its metal (the Black Sun's dark with a burning rim),
 * or a "?" for a secret. Never a disc, which is money beside it. Decorative.
 */
export function achievementMedal(tier, { earned = true, hidden = false } = {}) {
  const medal = element('span', hidden ? '?' : null, 'ach-medal');
  medal.dataset.tier = tier;
  if (!earned) medal.classList.add('is-locked');
  if (hidden) medal.classList.add('is-hidden');
  medal.setAttribute('aria-hidden', 'true');
  const cup = hidden ? null : menuGlyph('cup');
  if (cup) medal.append(cup);
  return medal;
}

function progressBar(have, goal, className) {
  const bar = element('span', null, className);
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(goal));
  bar.setAttribute('aria-valuenow', String(have));
  const fill = element('span', null, `${className}-fill`);
  fill.style.width = `${goal > 0 ? Math.round((have * 100) / goal) : 0}%`;
  bar.append(fill);
  return bar;
}

/** Its date once earned, else how far along a counted one is (null: nothing to say yet). */
function statusLine(entry) {
  if (entry.earned)
    return element('span', entry.date ? `Earned ${entry.date}` : 'Earned', 'ach-when');
  if (!entry.progress) return null;
  const line = element('span', null, 'ach-progress');
  line.append(
    progressBar(entry.progress.have, entry.progress.goal, 'ach-bar'),
    element('span', `${entry.progress.have} / ${entry.progress.goal}`, 'ach-count'),
  );
  return line;
}

/** The status line as the row's toggle, and the pieces it opens: found by name, then "???". */
function pieceList(entry, status) {
  const { found, missing } = entry.pieces;
  const pieces = element('ul', null, 'ach-pieces');
  pieces.id = `ach-pieces-${entry.id}`;
  pieces.hidden = true;
  for (const name of found) pieces.append(element('li', name, 'ach-piece is-found'));
  for (let i = 0; i < missing; i++) pieces.append(element('li', HIDDEN_TEXT, 'ach-piece'));
  const toggle = button(
    '',
    () => {
      pieces.hidden = !pieces.hidden;
      toggle.setAttribute('aria-expanded', String(!pieces.hidden));
    },
    'ach-toggle',
  );
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', pieces.id);
  toggle.setAttribute('aria-label', `${entry.name}: ${found.length} of ${found.length + missing}`);
  toggle.append(status);
  return [toggle, pieces];
}

function row(entry) {
  const li = element('li', null, `ach-row${entry.earned ? ' is-earned' : ''}`);
  li.dataset.id = entry.id;
  li.dataset.tier = entry.tier;
  if (entry.hidden) li.classList.add('is-hidden');
  li.append(achievementMedal(entry.tier, { earned: entry.earned, hidden: entry.hidden }));
  const text = element('div', null, 'ach-text');
  const head = element('div', null, 'ach-head');
  head.append(element('strong', entry.name, 'ach-name'));
  head.append(element('span', entry.tierLabel, 'ach-tier'));
  text.append(head, element('p', entry.rule, 'ach-rule'));
  const status = statusLine(entry);
  if (status && entry.pieces) text.append(...pieceList(entry, status));
  else if (status) text.append(status);
  li.append(text);
  li.setAttribute(
    'aria-label',
    `${entry.name}, ${entry.tierLabel}. ${entry.rule} ${entry.earned ? 'Earned.' : 'Not yet earned.'}`,
  );
  return li;
}

/**
 * Lay the tab out in `container` (its children replaced). `state` defaults to every copy on
 * this device; `gameData` gives the totals the counted ones need.
 */
export function renderAchievementsTab(container, { gameData = {}, state = null } = {}) {
  const view = achievementsView(state ?? achievementsOnDevice(), {
    totals: achievementTotals(gameData),
    names: achievementPieceNames(gameData),
  });
  const summary = element('section', null, 'ach-summary re-bracket');
  summary.setAttribute('aria-label', 'Achievements earned');
  const top = element('div', null, 'ach-summary-top');
  top.append(
    element('strong', `${view.earned} / ${view.total}`, 'ach-total'),
    element('span', `${view.percent}% earned`, 'ach-percent'),
  );
  summary.append(top, progressBar(view.earned, view.total, 'ach-summary-bar'));
  const tiers = element('ul', null, 'ach-tiers');
  for (const tier of view.byTier) {
    const li = element('li', null, 'ach-tier-count');
    li.dataset.tier = tier.tier;
    li.append(
      achievementMedal(tier.tier, { earned: tier.earned > 0 }),
      element('span', `${tier.label} ${tier.earned}/${tier.total}`),
    );
    tiers.append(li);
  }
  summary.append(tiers);
  summary.append(
    element(
      'p',
      'Shared by every save slot on this device. They change nothing in play.',
      'ach-note',
    ),
  );
  const parts = [summary];
  for (const section of view.sections) {
    const h = element('h3', section.label, 'rr-section-title ach-section-title');
    h.append(' ', element('span', `${section.earned}/${section.total}`, 'rr-count'));
    const list = element('ul', null, 'ach-list');
    for (const entry of section.rows) list.append(row(entry));
    parts.push(h, list);
  }
  container.replaceChildren(...parts);
  return view;
}
