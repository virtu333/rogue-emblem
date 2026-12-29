// The battle rewards on an upright phone: a list of one-line spoils over the chosen one in
// full. This file says a spoil in a line, and lays out the chosen one from the same parts as
// the roster's and the shop's item cards (number boxes, comparisons that fold, the art card).
// MobileRewards owns the screen and every command.

import './rewardChosen.css';
import { canEquip } from '../engine/UnitManager.js';
import { isCombatWeapon } from '../engine/ItemKeywords.js';
import { playerBattleUses } from '../engine/WeaponUses.js';
import { hasAccessorySkill } from '../engine/AccessorySkillNames.js';
import { accessoryStatEffects } from '../engine/GeminiRing.js';
import { formatAccessoryDetail } from '../utils/accessoryText.js';
import { formatBundleUses, getConsumableDescription } from '../utils/consumableText.js';
import { rewardForWhom } from './choiceContent.js';
import { comparisonCard } from './comparisonCard.js';
import { weaponComparisonRows } from './equipmentComparison.js';
import { STAT_NAMES } from './growthsCard.js';
import { attachInfo } from './infoAffordance.js';
import { itemKeywordRow } from './itemKeywordChips.js';
import { element } from './MenuSurface.js';
import { statTiles } from './referenceDetail.js';
import { weaponRuleText, weaponStatRows } from './referenceDetailModel.js';
import { rewardDetailText } from './rewardDetailText.js';
import { unitPortrait } from './unitPortrait.js';
import { weaponArtCard } from './weaponArtCard.js';
import { weaponArtBonuses, weaponArtEffectRows, weaponArtStrikeRules } from './weaponArtDisplay.js';

const signed = (n) => (n < 0 ? `\u2212${-n}` : `+${n}`);
const statName = (stat) => STAT_NAMES[stat] || stat;
const taughtArt = (item, gameData) =>
  item?.teachesWeaponArtId
    ? (gameData?.weaponArts?.arts || []).find((art) => art.id === item.teachesWeaponArtId) || null
    : null;

function accessoryLine(item, gameData) {
  const stats = Object.entries(accessoryStatEffects(item) || {}).filter(([, n]) => Number(n));
  // Stats alone are said in full; a ring with a rule keeps the catalog's own words.
  if (stats.length && !item.combatEffects && !hasAccessorySkill(item))
    return `${stats.map(([stat, n]) => `${signed(Number(n))} ${statName(stat)}`).join(', ')} while worn`;
  return String(
    formatAccessoryDetail(item, {
      separator: '; ',
      statSeparator: ', ',
      fallback: 'Equip for passive bonus',
      skills: gameData?.skills,
    }) || '',
  );
}

function artLine(art) {
  const bonuses = weaponArtBonuses(art).map(({ label, value }) => `${value} ${label}`);
  const said = [
    ...bonuses,
    ...weaponArtStrikeRules(art),
    ...weaponArtEffectRows(art).map(({ text }) => text),
  ];
  return `${art.weaponType || 'Weapon'} art: ${said.slice(0, 2).join(', ') || art.name}`;
}

/** What a reward gives, in one line for its row. */
export function rewardRowLine(choice, gameData) {
  if (!choice) return '';
  if (choice.type === 'skip') return 'Instead of an item';
  if (choice.type === 'gold')
    return choice.xpAmount ? 'The whole army shares the XP' : 'Added to your gold';
  const item = choice.item;
  if (!item) return '';
  if (choice.type === 'accessory' || item.type === 'Accessory')
    return accessoryLine(item, gameData);
  const art = taughtArt(item, gameData);
  if (art) return artLine(art);
  if (item.type === 'Scroll')
    return (gameData?.skills || []).find((s) => s.id === item.skillId)?.description || '';
  if (item.type === 'Staff') return item.special || '';
  if (isCombatWeapon(item)) return `Might ${item.might} · Hit ${item.hit}`;
  if (item.effect === 'statBoost') return `+${item.value} ${statName(item.stat)} for good`;
  if (item.type === 'Consumable') {
    const uses = item.uses > 1 ? formatBundleUses(item, choice.quantity) : '';
    return [getConsumableDescription(item), uses].filter(Boolean).join(', ');
  }
  // A stone: its own rule, without its name and its limits.
  const lines = String(rewardDetailText(gameData, choice, item) || '')
    .split('\n')
    .map((line) => line.trim());
  return lines.find((line) => line && line !== item.name) || '';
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

/** A weapon beside what each unit that can wield it holds now, biggest change of Attack first. */
function weaponComparisons(item, { scene, gameData, roster, folds }) {
  return roster
    .filter((unit) => Array.isArray(unit?.proficiencies) && canEquip(unit, item))
    .map((unit) => ({ unit, rows: weaponComparisonRows(unit, item) }))
    .sort((a, b) => (b.rows[0]?.delta || 0) - (a.rows[0]?.delta || 0))
    .map(({ unit, rows }) => {
      const face = unitPortrait(scene, gameData, unit, 'mr-unit-face');
      const title = [...(face ? [face] : []), element('strong', unit.name)];
      const card = comparisonCard(title, rows, folds);
      card.classList.add('rw-compare');
      return card;
    });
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
  const comparisons = weapon
    ? weaponComparisons(item, { scene, gameData, roster: run?.roster || [], folds })
    : [];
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
