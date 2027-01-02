// FirstUpgrades — the few Home Base upgrades worth pointing a new save at, until it has bought
// one, and the top-up that makes sure a lost run can buy that one. Each pick is felt or useful
// from the next run on and within a first run's reach. No storage of its own.

/** In the order they are offered: what an early purse of each currency buys best. */
export const FIRST_UPGRADE_IDS = Object.freeze([
  'lord_str_growth',
  'starting_gold',
  'recruit_hp_growth',
]);

/** True once this save owns any upgrade at all. */
export function ownsAnyUpgrade(meta) {
  return (meta?.upgradesData || []).some((u) => meta.getUpgradeLevel(u.id) > 0);
}

/** The upgrades to mark as good first buys: [] once this save owns any upgrade at all. */
export function firstUpgradePicks(meta) {
  const upgrades = meta?.upgradesData || [];
  if (!upgrades.length || ownsAnyUpgrade(meta)) return [];
  return FIRST_UPGRADE_IDS.filter((id) => {
    const upgrade = upgrades.find((u) => u.id === id);
    return upgrade && !meta.isMilestoneLocked(upgrade);
  });
}

/**
 * What a lost run adds so a save that owns nothing can buy its first upgrade: the smallest
 * shortfall to any upgrade it could buy now, `{ currency, amount }`; null when it owns one or can
 * already afford one. So it pays at most once without a flag: until it is spent the save can
 * afford an upgrade, and once spent it owns one.
 */
export function firstLossTopUp(meta) {
  const upgrades = meta?.upgradesData || [];
  if (!upgrades.length || upgrades.some((u) => meta.getUpgradeLevel(u.id) > 0)) return null;
  let best = null;
  for (const upgrade of upgrades) {
    const cost = meta.getNextCost(upgrade.id);
    if (!(cost > 0) || meta.isMilestoneLocked(upgrade) || !meta.meetsPrerequisites(upgrade.id))
      continue;
    const currency = meta.getCurrencyForUpgrade(upgrade.id);
    const held = currency === 'valor' ? meta.getTotalValor() : meta.getTotalSupply();
    if (held >= cost) return null;
    if (!best || cost - held < best.amount) best = { currency, amount: cost - held };
  }
  return best;
}

/**
 * Pay it inside a lost run's payout, after the run's currency and milestones (what is on sale
 * now); the summary keeps what was added. An abandoned run never gets here: it is paid what its
 * preview said, and the save keeps its top-up for the first real loss.
 */
export function payFirstLossTopUp(meta, summary) {
  summary.firstLossTopUp = firstLossTopUp(meta);
  const { currency, amount } = summary.firstLossTopUp || {};
  if (currency === 'valor') meta.addValor(amount);
  else if (currency) meta.addSupply(amount);
}

/** The run-end screen's line about it, or ''. */
export function firstLossTopUpNote(summary) {
  const { currency, amount } = summary?.firstLossTopUp || {};
  if (!currency) return '';
  const name = currency === 'valor' ? 'Valor' : 'Supply';
  return `First fall: +${amount} ${name} more, enough for one upgrade at Home Base.`;
}
