// runSummaryView — the run-end summary's body (DOM only: the words are runSummaryModel.js, the
// look is runSummary.css). The card's word leads over the run's place; then who walked it, the
// grade, the run in tiles and what was carried home, the way out, and the full ledger folded
// under the seed. Sideways and on a desktop the people take the left column, the numbers and
// the way out the right.

import { element, button } from './MenuSurface.js';
import { unitPortrait } from './unitPortrait.js';
import { runCreditsSection } from './runCreditsView.js';
import { mountActVista } from '../art/keyart/actVistaBackdrop.js';
import { actVistaId } from '../art/keyart/actVista.js';
import { runRoad } from './runRoadView.js';
import { showCount } from './countUp.js';
import { withCommas } from '../utils/numberText.js';

// The purse counts up once it has risen into place (runSummary.css: `.rs-purse` rises at
// 1080 ms for 520 ms); until then it holds at nothing.
export const PURSE_COUNT_DELAY_MS = 1400;
export const PURSE_COUNT_MS = 900;

// More than this many faces and the strip drops to its small faces, so a full army stays short.
export const RUN_SUMMARY_CROWD = 10;

/** A heading inside the summary: the kit's bronze lozenge, the label, a fading rule. */
function heading(parts) {
  const h = element('h3', null, 're-sec rs-sec');
  for (const part of [].concat(parts).filter(Boolean)) h.append(element('span', part));
  return h;
}

function section(className, label) {
  const node = element('section', null, className);
  node.setAttribute('aria-label', label);
  return node;
}

/** A unit's face, or its initial on the plate: a face is decoration. */
function face(scene, gameData, member, slot) {
  try {
    const img = gameData ? unitPortrait(scene, gameData, member.unit, slot) : null;
    if (img) return img;
  } catch {
    /* the initial stands in */
  }
  const initial = element('span', member.name.slice(0, 1), `${slot} rs-face-initial`);
  initial.setAttribute('aria-hidden', 'true');
  return initial;
}

function faces(scene, gameData, members, slot, className) {
  const list = element('ul', null, className);
  for (const member of members) {
    const item = element('li', null, `rs-member${member.fallen ? ' is-fallen' : ''}`);
    item.append(
      face(scene, gameData, member, slot),
      element('b', member.name, 'rs-name'),
      element('small', member.className, 'rs-class'),
    );
    list.append(item);
  }
  return list;
}

function heroBlock(model, badge, still) {
  const hero = element('header', null, `rs-hero is-${model.tone}`);
  hero.append(element('h2', model.hero.word, 'rs-word'));
  if (model.hero.kicker.length) {
    const kicker = element('p', null, 'rs-kicker');
    for (const part of model.hero.kicker) kicker.append(element('span', part));
    hero.append(kicker);
  }
  hero.append(runRoad(model.road, { still }));
  if (model.hero.sub) hero.append(element('p', model.hero.sub, 'rs-sub'));
  if (badge) hero.append(element('p', badge, 're-run-note rs-badge'));
  return hero;
}

function partyBlock(scene, model) {
  const { party } = model;
  if (!party.members.length && !party.fallen.length) return null;
  const node = section('rs-party', party.members.length ? party.label : party.fallenLabel);
  const crowded = party.members.length + party.fallen.length > RUN_SUMMARY_CROWD;
  if (crowded) node.classList.add('is-crowded');
  const slot = crowded ? 'rs-face-small' : 'rs-face';
  if (party.members.length)
    node.append(
      heading(party.label),
      faces(scene, scene.gameData, party.members, slot, 'rs-faces'),
    );
  if (party.fallen.length)
    node.append(
      heading(party.fallenLabel),
      faces(scene, scene.gameData, party.fallen, slot, 'rs-faces is-fallen'),
    );
  return node;
}

function tilesBlock(model) {
  const node = section('rs-run', 'The run');
  const list = element('dl', null, 're-run-summary rs-tiles');
  for (const tile of model.tiles) {
    const item = element('div', null, 'rs-tile');
    item.dataset.tile = tile.key;
    item.append(element('dt', tile.label), element('dd', tile.value));
    list.append(item);
  }
  node.append(heading('The run'), list);
  return node;
}

function purseBlock(model, notes, still) {
  const node = section('rs-purse', 'Carried home');
  const coins = element('div', null, 'rs-coins');
  for (const coin of model.purse.coins) {
    const card = element('p', null, 'rs-coin');
    card.dataset.currency = coin.key;
    const mark = element('i', null, 'rs-coin-face');
    mark.setAttribute('aria-hidden', 'true');
    const amount = element('b', coin.value);
    card.append(mark, amount, element('span', coin.label));
    if (Number.isFinite(coin.amount))
      showCount(amount, coin.amount, {
        from: 0,
        format: (n) => `+${withCommas(n)}`,
        delayMs: PURSE_COUNT_DELAY_MS,
        durationMs: PURSE_COUNT_MS,
        still,
      });
    coins.append(card);
  }
  node.append(heading(model.purse.heading), coins);
  if (model.purse.total) node.append(element('p', model.purse.total, 'rs-total'));
  for (const note of notes) node.append(element('p', note, 're-run-note'));
  return node;
}

function ledgerBlock(model) {
  if (!model.ledger.rows.length) return null;
  const fold = element('details', null, 'rs-ledger');
  fold.append(element('summary', model.ledger.summary));
  const list = element('dl', null, 're-credits-details');
  for (const row of model.ledger.rows)
    list.append(element('dt', row.label), element('dd', row.value));
  fold.append(list);
  return fold;
}

/**
 * The plate behind the summary (dawn, or the Hollow Sun over the field), composed for the whole
 * screen. Only a plate this build paints: an unknown id would fall back to an act's vista, and
 * the summary keeps its own glow instead. Returns the backdrop to destroy, or null.
 */
export function mountRunSummaryPlate(root, plate, reducedMotion) {
  if (!plate || actVistaId(plate) !== plate) return null;
  const host = element('div', null, 'rs-vista');
  host.setAttribute('aria-hidden', 'true');
  root.prepend(host);
  const backdrop = mountActVista(host, { actId: plate, reducedMotion });
  if (!backdrop) host.remove();
  return backdrop;
}

/**
 * Fills `menu` (a MenuSurface) with the summary for `model`. `badge` is a line under the word
 * (the No Meta badge), `notes` lines under the purse (NG+, a payout still to be saved), `deeds`
 * the Deeds of the March section or null, `remember` the "Who will you remember?" block
 * (runRememberView.js) or null; `actions` the way out, `[label, onPress, primary]`.
 * Returns the primary button.
 */
export function renderRunSummary(
  menu,
  scene,
  model,
  { badge = '', notes = [], deeds = null, remember = null, actions = [], still } = {},
) {
  const grade = model.grade
    ? runCreditsSection({ grade: model.grade, details: [] }, model.rung, { title: 'Run grade' })
    : null;
  grade?.classList.add('rs-grade');
  const people = element('div', null, 'rs-col rs-col-people');
  for (const part of [partyBlock(scene, model), remember, grade, deeds])
    if (part) people.append(part);
  const run = element('div', null, 'rs-col rs-col-run');
  const way = element('div', null, 're-flow-actions rs-actions');
  let primary = null;
  for (const [label, onPress, isPrimary] of actions) {
    const press = button(label, onPress, isPrimary ? 're-btn re-btn--primary' : 're-btn');
    if (isPrimary && !primary) primary = press;
    way.append(press);
  }
  run.append(tilesBlock(model), purseBlock(model, notes, still), way);
  const cols = element('div', null, 'rs-cols');
  if (people.childElementCount) cols.append(people);
  else cols.classList.add('is-single');
  cols.append(run);
  menu.body.append(heroBlock(model, badge, still), cols);
  const ledger = ledgerBlock(model);
  if (ledger) menu.body.append(ledger);
  return primary;
}
