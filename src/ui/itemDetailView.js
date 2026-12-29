// itemDetailView — an item's full detail as the shop shows it: the picture, what it
// is, its rules, its numbers, its story, its weapon arts, who in the army could use
// it, and its forge, wear and imbue. The shop's detail pane and the battle rewards'
// detail sheet (long press, Details) both build it here, so they cannot disagree.

import { shopRequirementLabel } from './itemDecisionText.js';
import { staffUsesFor } from './equipmentComparison.js';
import { appendItemArtDetails } from './ItemArtDetails.js';
import { itemKeywordRow } from './itemKeywordChips.js';
import { forgeCard } from './forgeCard.js';
import { itemHero } from './itemIcons.js';
import { element as el } from './MenuSurface.js';
import { weaponRuleText, weaponStatRows } from './referenceDetailModel.js';
import { namedRule, statTiles } from './referenceDetail.js';
import { weaponArtCard } from './weaponArtCard.js';
import { weaponComparisons } from './weaponComparisons.js';
import { skillScrollText, weaponArtScrollIntro } from './weaponArtDisplay.js';
import { isCombatWeapon, itemBaseLine } from '../engine/ItemKeywords.js';
import { playerBattleUses } from '../engine/WeaponUses.js';
import { canEquip } from '../engine/UnitManager.js';
import { classChangeItemTag } from '../engine/TwistedBoons.js';
import { whetstoneTag } from '../engine/SmithsExile.js';
import { isWorn, wearDisplay } from '../engine/WeaponWear.js';
import {
  getImbueDisplayInfo,
  getImbueStoneDetailText,
  isImbueStone,
} from '../engine/ImbueSystem.js';
import { formatAccessoryDetail } from '../utils/accessoryText.js';
import { formatUses, getConsumableDescription } from '../utils/consumableText.js';
import { itemDisplayName } from '../utils/itemNames.js';

/** "Worn 2/3 · Dulled −1 Might · Bent −5 Hit": the wear, by name. */
export function wearDisplayText(weapon) {
  const { count, max, steps } = wearDisplay(weapon);
  const named = steps.map((step) => `${step.label} ${step.effect}`);
  return [`Worn ${count}/${max}`, ...named].join(' · ');
}

/**
 * What an item does, as plain lines: an accessory's effect, a consumable's use and
 * uses, a scroll's lesson, a stone's forge, a staff's rule and reach, or a weapon's rule
 * ('' where its numbers and tags say it all; appendItemDetail draws those and its arts).
 * `entry` is a shop entry or `{ item }`.
 */
export function itemDetailText(entry, gameData = {}) {
  const item = entry?.item || {};
  const entryType = entry?.type || item.type;

  if (entryType === 'accessory' || item.type === 'Accessory') {
    return (
      formatAccessoryDetail(item, { fallback: 'Accessory', skills: gameData?.skills }) ||
      'Accessory'
    );
  }

  if (entryType === 'consumable' || item.type === 'Consumable') {
    const description = getConsumableDescription(item);
    if (description) {
      const usesText = formatUses(item);
      return usesText ? `${description} (${usesText})` : description;
    }
    return item.special || 'Consumable';
  }

  if (item.teachesWeaponArtId) return weaponArtScrollIntro(item, gameData?.weaponArts?.arts || []);

  if (entryType === 'scroll' || item.type === 'Scroll')
    return skillScrollText(item, gameData?.skills || []);

  if (item.type === 'Whetstone') {
    if (isImbueStone(item)) {
      return getImbueStoneDetailText(item, gameData?.imbues) || 'Imbue a weapon';
    }
    if (item.forgeStat === 'choice') return 'Forge: choose a stat boost';
    if (item.forgeStat === 'might') return 'Forge: +1 Mt';
    if (item.forgeStat === 'crit') return 'Forge: +5 Crit';
    if (item.forgeStat === 'hit') return 'Forge: +5 Hit';
    if (item.forgeStat === 'weight') return 'Forge: -1 Wt';
    return 'Forge item';
  }

  // A staff strikes nothing: its reach is the only number that matters.
  if (item.type === 'Staff')
    return [item.special, `Range ${item.range ?? 1}`].filter(Boolean).join('\n');
  return weaponRuleText(item);
}

/**
 * Append an item's detail to `copy` (a `.shop-copy` container).
 * @param {HTMLElement} copy
 * @param {object} item  the whole item (forge, wear, imbue and bound skill are its own)
 * @param {object} options
 * @param {object} options.gameData
 * @param {object[]} [options.roster]  units to compare it with (who can equip it)
 * @param {object} [options.run]  the run (a staff's uses count its blessings)
 * @param {string} [options.detailText]  what it does; defaults to itemDetailText
 * @param {string} [options.name]  the heading; defaults to the item's display name
 * @param {boolean} [options.showName]  false when the container's own title names it
 * @param {string} [options.usage]  how much this very item has been used
 * @param {(title: string, blocks: any[]) => void} [options.openHelp]
 * @param {boolean} [options.expanded]  open the weapon arts and the comparison (a sheet
 *   opened to read the item; the shop keeps them folded beside its stock)
 * @param {object} [options.scene]  for the faces on the comparisons
 * @param {boolean} [options.compare]  false where nobody is choosing who holds it (a forge)
 * @param {{ folds: Set, page: () => Element }} [options.folds]  which comparisons are open
 */
export function appendItemDetail(
  copy,
  item,
  {
    gameData = {},
    roster = [],
    run = null,
    detailText,
    name,
    showName = true,
    usage = '',
    openHelp,
    expanded = false,
    scene = null,
    folds,
    compare = true,
  } = {},
) {
  if (!item) return;
  // The item, large: its painting (or pixel icon at 2x) beside the name and its kind.
  const head = el('div', null, 'shop-hero');
  const title = el('div', null, 'shop-hero-title');
  // What it is ("Silver Lance", "Legend Sword"), then its rules as tags.
  const shown = name || itemDisplayName(item, gameData?.skills);
  const kicker = itemBaseLine(item) || [item.tier, item.type].filter(Boolean).join(' · ');
  if (kicker && !(showName && kicker === shown)) title.append(el('p', kicker, 'shop-kicker'));
  if (showName) title.append(el('h3', shown));
  const keys = itemKeywordRow(item, { baseLine: false, make: (tag) => el(tag) });
  if (keys) title.append(keys);
  // The comparisons below name who can wield it; the rule itself is news only when nobody can.
  const wielders = roster.filter((unit) => canEquip(unit, item));
  const requirement = wielders.length ? '' : shopRequirementLabel(item);
  if (requirement) title.append(el('p', requirement, 'shop-meta'));
  // A Sovereign Seal under Kingmaker's Oath: sold and dropped, but it can't be used.
  const banned = run ? classChangeItemTag(run, item) : '';
  if (banned) title.append(el('p', banned, 'shop-meta'));
  // A whetstone under Smith's Exile: offered, but it forges nothing.
  const exiled = run ? whetstoneTag(run, item) : '';
  if (exiled) title.append(el('p', exiled, 'shop-meta'));
  head.append(itemHero(item, { size: 96 }), title);
  copy.append(head);
  // What it does reads beside the picture, so a phone shows it without scrolling.
  const does = el('div', null, 'shop-mechanics');
  if (isCombatWeapon(item))
    does.append(statTiles(weaponStatRows(item, { uses: playerBattleUses(item) }), { columns: 3 }));
  const text = detailText ?? itemDetailText({ item }, gameData);
  if (text) does.append(el('p', text));
  title.append(does);
  if (usage) title.append(el('p', usage, 'shop-usage'));
  // A scroll is about the art it teaches; a weapon's own arts fold away below its story.
  const taught = (gameData?.weaponArts?.arts || []).find((a) => a.id === item.teachesWeaponArtId);
  if (taught) copy.append(weaponArtCard(taught));
  if (item.lore) copy.append(el('p', item.lore, 'shop-lore'));
  if (compare) appendWielders(copy, item, wielders, { scene, gameData, run, folds, expanded });
  appendItemArtDetails(copy, item, gameData?.weaponArts?.arts || [], { openHelp });
  if (expanded) for (const art of copy.querySelectorAll('.item-art-details')) art.open = true;
  const forges = forgeCard(item);
  if (forges) {
    forges.open = expanded;
    copy.append(forges);
  }
  if (isWorn(item)) copy.append(el('p', wearDisplayText(item), 'shop-wear'));
  const imbue = getImbueDisplayInfo(item, gameData?.imbues);
  if (imbue) copy.append(namedRule(imbue.name, imbue.description));
}

/** Who could use it: what a weapon changes for each, or a staff's uses in each one's hands. */
function appendWielders(copy, item, able, { scene, gameData, run, folds, expanded }) {
  const weapon = isCombatWeapon(item);
  if (!weapon && item.type !== 'Staff') return;
  if (!able.length) {
    copy.append(el('p', 'No one in your army can wield it yet.', 'shop-meta'));
    return;
  }
  if (weapon) {
    const cards = weaponComparisons(item, { scene, gameData, roster: able, folds });
    if (expanded) for (const card of cards) card.open = true;
    copy.append(...cards);
    return;
  }
  const uses = able.map((unit) => `${unit.name} ${staffUsesFor(unit, item, run)}`);
  copy.append(el('p', `Uses each battle: ${uses.join(', ')}`, 'shop-meta'));
}
