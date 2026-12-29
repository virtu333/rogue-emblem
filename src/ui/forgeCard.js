// A weapon's forges as a card that folds: "Forges 2/15", then what each stat gained over its
// slots, filled for a forge on the weapon and hollow gold for an NG+ weapon's sleeping one.
import { forgeStatSlots, forgeStatusLine, getForgeDisplayInfo } from '../engine/ForgeSystem.js';
import { dormantForgeLine } from '../engine/KeptForges.js';
import { foldCard } from './foldCard.js';
import { element } from './MenuSurface.js';
import './referenceDetail.css';

const STATS = [
  ['might', 'Might'],
  ['hit', 'Hit'],
  ['crit', 'Crit'],
  ['weight', 'Weight'],
];

function statTile(item, stat, label, bonus) {
  const { awake, asleep, max } = forgeStatSlots(item, stat);
  const tile = element('div', null, `rd-tile forge-stat${awake ? '' : ' is-bare'}`);
  const value = bonus ? `${bonus > 0 ? '+' : '\u2212'}${Math.abs(bonus)}` : '\u2013';
  const pips = element('dd', null, 'forge-pips');
  pips.setAttribute('role', 'img');
  pips.setAttribute('aria-label', `${awake} of ${max} forged${asleep ? `, ${asleep} asleep` : ''}`);
  for (let i = 0; i < max; i++)
    pips.append(element('i', null, i < awake ? 'is-awake' : i < awake + asleep ? 'is-asleep' : ''));
  tile.append(element('dt', label), element('dd', value), pips);
  return tile;
}

/** The card, or null for a weapon with no forge on it. `fold`: foldCard's options. */
export function forgeCard(item, fold = {}) {
  const status = forgeStatusLine(item);
  if (!status) return null;
  const { bonuses } = getForgeDisplayInfo(item);
  const stats = element('dl', null, 'rd-tiles forge-stats');
  for (const [stat, label] of STATS) stats.append(statTile(item, stat, label, bonuses[stat] || 0));
  const [, title, count] = status.match(/^(\D+?) (\d.*)$/);
  const asleep = dormantForgeLine(item);
  return foldCard(title, [stats, ...(asleep ? [element('p', asleep, 'forge-note')] : [])], {
    ...fold,
    glance: count,
    className: 'forge-card',
  });
}
