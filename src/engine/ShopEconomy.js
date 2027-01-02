import economy from '../../data/economy.json' with { type: 'json' };

// Stored shop offers keep their quoted price through reload/re-entry. Item base
// prices remain untouched so resale never earns back an act markup.
export function actShopPrice(basePrice, act) {
  if (!Number.isFinite(basePrice) || basePrice <= 0) return basePrice;
  return Math.ceil(basePrice * (economy.shopPriceByAct[act] || 1));
}

/** The run's own price on everything a shop sells: its difficulty, less its blessings' discount. */
export function runPriceFactor(run) {
  const rung = run?.getDifficultyModifier?.('shopPriceMultiplier', 1) || 1;
  return Math.max(0.1, rung * (1 - (run?.getShopPriceDiscount?.() || 0)));
}
