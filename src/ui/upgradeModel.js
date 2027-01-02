// What the Upgrades screen says (docs/ui-principles.md), as plain data: MobileUpgradeMenu.js
// draws it. A row is a name, one line of what the next tier gives and a price; the detail
// adds the rule and, where tiers climb, the step from this one to the next. The pips show
// the tier, so no text repeats it. Pure: no DOM, no state.

import { DEFAULT_MARK_CHANCE } from '../engine/MarkSystem.js';
import { legendaryLordChanceFor } from '../engine/RunManager.js';
import { isRepeatableUpgrade } from '../engine/RepeatableUpgrades.js';
import { STAT_NAMES } from './rosterHeroModel.js';

const plain = (text) => (text || '').replace(/^(\+[\d,]+) G$/, '$1');

/** The stat an upgrade raises and for whom, or null: `{ stat, growth, who }`. */
export function upgradeStat(upgrade) {
  const e = upgrade?.effects?.[0] || {};
  const stat = e.recruitGrowth || e.lordGrowth || e.stat || e.lordStat;
  if (!stat) return null;
  return {
    stat,
    growth: Boolean(e.recruitGrowth || e.lordGrowth),
    who: e.recruitGrowth || e.stat ? 'every recruit' : 'every lord',
  };
}

/** What a run has before the first tier, where that is not simply nothing. */
function baseValue(upgrade) {
  const e = upgrade?.effects?.[0] || {};
  if (e.markChance !== undefined) return `1 in ${Math.round(1 / DEFAULT_MARK_CHANCE)}`;
  if (e.legendaryLordChanceBonus !== undefined)
    return `${Math.round(legendaryLordChanceFor(0) * 100)}% chance`;
  return null;
}

/**
 * The row's line: what the next tier gives, or what the last one gave once all are owned.
 * `values` is the scene's `{ current, next }` for the level (HomeBaseScene._getValueTexts).
 */
export function upgradeBrief(upgrade, level, values) {
  const value = plain(values.next || values.current);
  const raised = upgradeStat(upgrade);
  if (raised) return `${value} ${raised.stat}${raised.growth ? ' growth' : ''}`;
  const { brief } = upgrade;
  const tier = Array.isArray(brief) ? brief[Math.min(level, brief.length - 1)] : brief;
  return (tier || upgrade.description).replace('{value}', value);
}

/**
 * The detail: `about` is the rule; `now` and `next` the step this purchase makes, each null
 * when it has nothing to add (one tier only: the rule says it all).
 */
export function upgradeDetail(upgrade, level, values) {
  const raised = upgradeStat(upgrade);
  const about = raised
    ? `${STAT_NAMES[raised.stat] || raised.stat}${raised.growth ? ' growth' : ''}, ${raised.who}`
    : upgrade.description;
  const steps = upgrade.maxLevel > 1 || isRepeatableUpgrade(upgrade);
  // A loot table's weights mean nothing to a player: the rule already says "more often".
  if (!steps || upgrade.effects?.[0]?.lootCategoryWeightBonuses)
    return { about, now: null, next: null };
  return {
    about,
    now: plain(values.current || baseValue(upgrade)) || null,
    next: plain(values.next) || null,
  };
}

/** The first upgrade this one still waits for, as words: "Needs Quick Feet, tier 3". */
export function upgradeNeeds(upgrade, meta) {
  const need = (upgrade.requires?.upgrades || []).find((r) => meta.getUpgradeLevel(r.id) < r.level);
  if (!need) return null;
  const name = meta.upgradesData.find((u) => u.id === need.id)?.name || need.id;
  return `Needs ${name}${need.level > 1 ? `, tier ${need.level}` : ''}`;
}

const MILESTONE_WORDS = {
  beatAct1: 'beat Act I',
  beatAct2: 'beat Act II',
  beatAct3: 'beat Act III',
  beatGame: 'win a run',
  beatDusk: 'win a run on Dusk',
  beatHard: 'win a run on Nightfall',
  beatLunatic: 'win a run on Black Sun',
};

/** An upgrade a milestone still seals, and that owns no tier, is not shown yet. */
export const isSealed = (upgrade, meta) =>
  meta.getUpgradeLevel(upgrade.id) === 0 && meta.isMilestoneLocked(upgrade);

/** The sealed upgrades of a list as one line a milestone: "5 more after you beat Act I". */
export function sealedLines(upgrades, meta) {
  const counts = new Map();
  for (const upgrade of upgrades) {
    if (!isSealed(upgrade, meta)) continue;
    const gate = upgrade.requires.milestones.filter((m) => !meta.milestones.has(m)).at(-1);
    counts.set(gate, (counts.get(gate) || 0) + 1);
  }
  return [...counts].map(([gate, n]) => `${n} more after you ${MILESTONE_WORDS[gate] || gate}`);
}
