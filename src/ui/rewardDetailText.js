import { skillScrollText, weaponArtScrollText } from './weaponArtDisplay.js';
import { rankRequirementText } from './rosterDisplay.js';
import { isImbueStone, getImbueStoneDetailText } from '../engine/ImbueSystem.js';
import { FORGE_MAX_LEVEL, FORGE_STAT_CAP } from '../utils/constants.js';
import { formatAccessoryDetail } from '../utils/accessoryText.js';
import { formatBundleUses, getConsumableDescription } from '../utils/consumableText.js';

/** What a battle reward does, a line each, for the reward screen's detail; null for gold. */
export function rewardDetailText(gameData, choice, item) {
  if (!item) return null;
  const type = choice?.type;
  const asNum = (v, fb = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };

  // Staves heal: no Might, Hit or Crit to weigh.
  if (item.type === 'Staff') {
    const range = item.range == null ? '1' : String(item.range);
    const lines = [
      item.type,
      `Wt ${asNum(item.weight)}  Range ${range}  ${rankRequirementText(item.type, item.rankRequired)}`,
    ];
    if (item.special) lines.push('', item.special);
    return lines.join('\n');
  }

  // Weapons (non-scroll)
  if (
    (item.might !== undefined && item.type !== 'Scroll') ||
    type === 'weapon' ||
    type === 'legendaryWeapon'
  ) {
    const lines = [];
    if (item.type) lines.push(item.type);
    const range = item.range == null ? '1' : String(item.range);
    lines.push(`Mt ${asNum(item.might)}  Hit ${asNum(item.hit)}  Crit ${asNum(item.crit)}`);
    lines.push(
      `Wt ${asNum(item.weight)}  Range ${range}  ${rankRequirementText(item.type, item.rankRequired)}`,
    );
    if (item.special) lines.push('', item.special);
    return lines.join('\n');
  }

  // Weapon art scrolls
  if (item.teachesWeaponArtId || type === 'weaponArtScroll') {
    return weaponArtScrollText(item, gameData?.weaponArts?.arts || [], { use: false });
  }

  // Skill scrolls
  if (item.type === 'Scroll' || type === 'skillScroll')
    return skillScrollText(item, gameData?.skills || [], { use: false });

  // Accessories
  if (item.type === 'Accessory' || type === 'accessory') {
    return formatAccessoryDetail(item, {
      separator: '\n',
      statSeparator: ', ',
      fallback: 'Equip for passive bonus',
      skills: gameData?.skills,
    });
  }

  // Consumables
  if (item.type === 'Consumable') {
    const lines = [item.name || 'Consumable'];
    const description = getConsumableDescription(item);
    if (description) lines.push(description);
    const usesText = formatBundleUses(item, choice?.quantity);
    if (usesText) lines.push(usesText);
    return lines.join('\n');
  }

  // Imbuing stones (whetstone-like, apply a weapon imbue)
  if (isImbueStone(item)) {
    const lines = [item.name || 'Imbuing Stone'];
    lines.push(getImbueStoneDetailText(item, gameData?.imbues));
    if (item.imbueId === 'choice') {
      lines.push('Pick a weapon, then one of six imbues');
    }
    lines.push('One imbue per weapon');
    return lines.join('\n');
  }

  // Whetstones
  if (item.type === 'Whetstone' || type === 'forge') {
    const lines = [item.name || 'Whetstone'];
    if (item.forgeStat === 'choice') lines.push('Choose which stat to forge');
    else if (item.forgeStat === 'might') lines.push('+1 Might to a weapon');
    else if (item.forgeStat === 'crit') lines.push('+5 Crit to a weapon');
    else if (item.forgeStat === 'hit') lines.push('+5 Hit to a weapon');
    else if (item.forgeStat === 'weight') lines.push('-1 Weight on a weapon');
    lines.push(`Max ${FORGE_MAX_LEVEL} forges, ${FORGE_STAT_CAP}/stat`);
    return lines.join('\n');
  }

  return null;
}
