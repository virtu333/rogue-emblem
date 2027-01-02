// The colosseum on an upright phone: who fights and who is for hire on one page, and a mercenary
// in full before the hire. ArenaMenu owns the surface and the other screens; the controller
// (ColosseumOverlay) owns every roll, price and save. Sideways and on a computer the arena and
// the board stay behind their own buttons.

import { ARENA_VISIT_SPENT_REASON } from '../engine/ColosseumEngine.js';
import { getDisplayLevel } from '../engine/UnitManager.js';
import { button, element as el } from './MenuSurface.js';
import { recruitLine } from './growthContent.js';
import { recruitDetail, recruitPick } from './recruitBoard.js';
import {
  goldAmount,
  goldText,
  serviceCard,
  serviceFace,
  serviceHealth,
  serviceHeading,
} from './serviceCards.js';
import { withCommas } from '../utils/numberText.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What a fighter's row says beside its health: why it can't fight, or what it has left. */
function fighterNote(c, unit, spent) {
  if (spent) return {};
  const reason = c._entryBlock(unit);
  if (reason) return { warn: reason };
  const used = c._fightsPerUnit[unit.name] || 0;
  return used ? { line: `${plural(c._maxFights - used, 'bout')} left` } : {};
}

function fighters(m, c) {
  const left = c._visitBoutsLeft();
  const spent = left <= 0;
  const heading = serviceHeading('Send a fighter', {
    aside: Number.isFinite(left) ? `${plural(left, 'bout')} left` : '',
  });
  heading.querySelector?.('.svc-aside')?.classList.add('arena-bouts-left');
  m.surface.body.append(heading);
  if (spent) m.surface.body.append(el('p', ARENA_VISIT_SPENT_REASON, 'svc-note'));
  if (!c.runManager.roster.length) m.text('No fighters available.');
  const grid = el('div', null, 'arena-fighters');
  for (const unit of c.runManager.roster) {
    grid.append(
      serviceCard(
        m.fighterLabel(unit),
        () => {
          if (m.surface.destroyed) return;
          c._selectedUnit = unit;
          c._showTierSelect();
        },
        {
          icon: serviceFace(c.scene, c.gameData, unit),
          name: unit.name,
          sub: `${unit.className} · Lv ${getDisplayLevel(unit)}`,
          extra: serviceHealth(unit),
          ...fighterNote(c, unit, spent),
          disabled: Boolean(c._entryBlock(unit)),
          className: 'arena-fighter',
        },
      ),
    );
  }
  m.surface.body.append(grid);
}

function mercenaryPicks(c, content, { selected = -1, onSelect }) {
  const row = el('div', null, 'rb-picks');
  c._mercCandidates.forEach(({ unit, hireCost }, i) => {
    row.append(
      recruitPick({
        scene: c.scene,
        gameData: c.gameData,
        unit,
        content: content[i],
        selected: i === selected,
        extra: `${withCommas(hireCost)} G${unit._hired ? ' · Hired' : ''}`,
        price: unit._hired ? 'Hired' : goldAmount(hireCost),
        onSelect: () => onSelect(i),
      }),
    );
  });
  return row;
}

/** The colosseum's one page: the army's fighters, then the mercenaries' faces. */
export function arenaLanding(m, c, content) {
  if (c._saveWarning) m.text(c._saveWarning);
  fighters(m, c);
  const board = el('section', null, 'arena-mercs');
  board.setAttribute('aria-label', 'Mercenary board');
  board.append(serviceHeading('Hire a mercenary', { aside: c._mercHired ? '' : 'One a visit' }));
  if (c._mercCandidates.length)
    board.append(
      mercenaryPicks(c, content, {
        onSelect: (i) => {
          if (!m.surface.destroyed) c._showMercConfirm(i);
        },
      }),
    );
  else
    board.append(
      el(
        'p',
        c._mercGenerationFailed ? 'Mercenary board unavailable.' : 'No mercenaries available.',
      ),
    );
  m.surface.body.append(board);
}

/** Why the mercenary can't be hired now ('' when they can). */
export function hireBlock(c, { unit, hireCost }) {
  if (unit._hired) return 'Already hired.';
  if (c._mercHired) return 'One hire per visit.';
  return c.runManager.gold < hireCost ? 'Not enough gold.' : '';
}

/** The board with one mercenary in full: tap a face to compare, then the one gold button. */
export function mercenaryBoard(m, c, content, first) {
  let index = first;
  const board = el('div', null, 'arena-hire');
  const footer = el('footer', null, 'rb-footer');
  const draw = () => {
    const { unit, hireCost } = c._mercCandidates[index];
    const detail = recruitDetail({
      gameData: c.gameData,
      unit,
      content: content[index],
      count: c._mercCandidates.length,
      hints: true,
      openDetails: () => {
        if (!m.surface.destroyed)
          c._openSheet({ run: null, units: c._mercCandidates.map((x) => x.unit), unit }, () =>
            c._showMercConfirm(index),
          );
      },
    });
    const quote = recruitLine(unit, c.gameData?.dialogue, c.gameData?.classes);
    if (quote) detail.append(el('p', `“${quote}”`, 'rb-quote'));
    board.replaceChildren(
      mercenaryPicks(c, content, {
        selected: index,
        onSelect: (i) => {
          if (m.surface.destroyed || i === index) return;
          index = i;
          draw();
          board.querySelectorAll?.('.rb-pick')[i]?.focus({ preventScroll: true });
        },
      }),
      detail,
    );
    const reason = hireBlock(c, { unit, hireCost });
    const hire = button(`Hire ${unit.name} for ${goldText(hireCost)}`, () => {
      if (!m.surface.destroyed) c._hireMercenary(index);
    });
    hire.className = 're-btn re-btn--primary';
    hire.disabled = Boolean(reason);
    footer.replaceChildren(el('p', reason, 'ch-feedback'), hire);
  };
  draw();
  m.surface.root.classList.add('arena-board-upright');
  m.surface.body.append(board);
  m.surface.root.append(footer);
  return { redraw: () => c._showMercConfirm(index) };
}
