// The battle rewards on an upright phone: a list of one-line spoils over the chosen one in
// full. This file says a spoil in a line, and lays out the chosen one from the same parts as
// the roster's and the shop's item cards (number boxes, comparisons that fold, the art card).
// MobileRewards owns the screen and every command.

import './rewardChosen.css';
import { isCombatWeapon } from '../engine/ItemKeywords.js';
import { playerBattleUses } from '../engine/WeaponUses.js';
import { rewardForWhom } from './choiceContent.js';
import { attachInfo } from './infoAffordance.js';
import { itemKeywordRow } from './itemKeywordChips.js';
import { itemRowLine, taughtArt } from './itemRowLine.js';
import { element } from './MenuSurface.js';
import { statTiles } from './referenceDetail.js';
import { weaponRuleText, weaponStatRows } from './referenceDetailModel.js';
import { weaponArtCard } from './weaponArtCard.js';
import { weaponComparisons } from './weaponComparisons.js';

/** The one unit every reward on offer is for (a prologue pick, `choice.for`), or ''. */
export function rewardsForUnit(choices) {
  const who = choices?.[0]?.for || '';
  return who && choices.every((choice) => choice.for === who) ? who : '';
}

/** A pick by what its unit gains: the skill or art itself, never the scroll that taught it. */
export function pickName({ item }, gameData) {
  if (item.type !== 'Scroll') return item.name;
  const skill = (gameData?.skills || []).find((s) => s.id === item.skillId);
  return (taughtArt(item, gameData) || skill || item).name;
}

/** What a reward gives, in one line for its row. */
export function rewardRowLine(choice, gameData) {
  if (!choice) return '';
  if (choice.type === 'skip') return 'Instead of an item';
  if (choice.type === 'gold')
    return choice.xpAmount ? 'The whole army shares the XP' : 'Added to your gold';
  return choice.note || itemRowLine(choice, gameData);
}

/** Who gains from it, only where the row and the numbers have not said so already. */
function recipientLine(choice, run) {
  const item = choice.item;
  if (!item) return null;
  const whom = rewardForWhom(choice, run);
  if (!whom) return null;
  const stone = choice.type === 'forge' || item.type === 'Whetstone';
  if (whom.tone !== 'bad' && !stone && item.type !== 'Scroll' && item.type !== 'Staff') return null;
  const line = element('p', null, `rw-whom is-${whom.tone || 'muted'}`);
  line.append(element('b', whom.who));
  if (whom.detail) line.append(` ${whom.detail}`);
  return line;
}

/**
 * The chosen spoil in full, under the list.
 * @param {object} choice a reward choice, or the skip
 * @param {object} options
 * @param {string} options.name what the row calls it
 * @param {object} options.scene for the faces
 * @param {object} options.gameData
 * @param {object} options.run
 * @param {{ folds: Set, page: () => Element }} [options.folds] which comparisons are open
 * @param {() => void} [options.openDetails] the item's whole sheet, behind the ⓘ
 */
export function chosenReward(choice, { name, scene, gameData, run, folds, openDetails }) {
  const item = choice?.item;
  const panel = element('section', null, 'rw-chosen');
  const title = element('h2', name);
  panel.append(title);
  if (!item) return panel;
  if (openDetails) {
    const info = attachInfo(panel, { title: name, heading: title, open: openDetails });
    info.setAttribute('aria-label', `Details: ${name}`);
    info.dataset.focus = 'info';
  }
  const weapon = isCombatWeapon(item);
  const army = run?.roster || [];
  const roster = choice.for ? army.filter((unit) => unit.name === choice.for) : army;
  const comparisons = weapon ? weaponComparisons(item, { scene, gameData, roster, folds }) : [];
  const keys = weapon ? itemKeywordRow(item) : null;
  if (keys) panel.append(keys);
  if (weapon) {
    panel.append(statTiles(weaponStatRows(item, { uses: playerBattleUses(item) }), { columns: 6 }));
    const rule = weaponRuleText(item);
    if (rule) panel.append(element('p', rule, 'rw-rule'));
    panel.append(...comparisons);
  }
  const art = taughtArt(item, gameData);
  if (art) panel.append(weaponArtCard(art, { titled: false }));
  const whom = comparisons.length ? null : recipientLine(choice, run);
  if (whom) panel.append(whom);
  return panel;
}
