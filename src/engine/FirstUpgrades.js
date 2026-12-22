// FirstUpgrades — the few Home Base upgrades worth pointing a new save at, until it has bought
// one. Each is felt or useful from the next run on and within a first run's reach. Pure.

/** In the order they are offered: what an early purse of each currency buys best. */
export const FIRST_UPGRADE_IDS = Object.freeze([
  'lord_str_growth',
  'starting_gold',
  'recruit_hp_growth',
]);

/** The upgrades to mark as good first buys: [] once this save owns any upgrade at all. */
export function firstUpgradePicks(meta) {
  const upgrades = meta?.upgradesData || [];
  if (!upgrades.length || upgrades.some((u) => meta.getUpgradeLevel(u.id) > 0)) return [];
  return FIRST_UPGRADE_IDS.filter((id) => {
    const upgrade = upgrades.find((u) => u.id === id);
    return upgrade && !meta.isMilestoneLocked(upgrade);
  });
}
