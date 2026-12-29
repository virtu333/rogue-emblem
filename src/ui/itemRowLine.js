// An item in one plain line for its row in a list ("Might 8 · Hit 85", "+2 Strength for good"):
// the battle rewards' spoils and the shop's stock both say it this way.

import { hasAccessorySkill } from '../engine/AccessorySkillNames.js';
import { accessoryStatEffects } from '../engine/GeminiRing.js';
import { isCombatWeapon } from '../engine/ItemKeywords.js';
import { formatAccessoryDetail } from '../utils/accessoryText.js';
import { formatBundleUses, getConsumableDescription } from '../utils/consumableText.js';
import { STAT_NAMES } from './rosterHeroModel.js';
import { rewardDetailText } from './rewardDetailText.js';
import { weaponArtBonuses, weaponArtEffectRows, weaponArtStrikeRules } from './weaponArtDisplay.js';

const signed = (n) => (n < 0 ? `\u2212${-n}` : `+${n}`);
const statName = (stat) => STAT_NAMES[stat] || stat;
/** The art a scroll teaches, or null. */
export const taughtArt = (item, gameData) =>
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

/** `offer`: `{ type, item, quantity }`, a reward choice or a shop entry. */
export function itemRowLine(offer, gameData) {
  const item = offer?.item;
  if (!item) return '';
  if (offer.type === 'accessory' || item.type === 'Accessory') return accessoryLine(item, gameData);
  const art = taughtArt(item, gameData);
  if (art) return artLine(art);
  if (item.type === 'Scroll')
    return (gameData?.skills || []).find((s) => s.id === item.skillId)?.description || '';
  if (item.type === 'Staff') return item.special || '';
  if (isCombatWeapon(item)) return `Might ${item.might} · Hit ${item.hit}`;
  if (item.effect === 'statBoost') return `+${item.value} ${statName(item.stat)} for good`;
  if (item.type === 'Consumable') {
    const uses = item.uses > 1 ? formatBundleUses(item, offer.quantity) : '';
    return [getConsumableDescription(item), uses].filter(Boolean).join(', ');
  }
  // A stone: its own rule, without its name and its limits.
  const lines = String(rewardDetailText(gameData, offer, item) || '')
    .split('\n')
    .map((line) => line.trim());
  return lines.find((line) => line && line !== item.name) || '';
}
