// Symmetric continuous 2RN: use the same combat RNG stream for both draws.
// The forecast shows the real chance (hitChancePercent); stat
// panels keep the rating. Crit and skill activations remain 1RN.
export function rollHit(hit, rng = Math.random) {
  return ((rng() + rng()) / 2) * 100 < hit;
}

/** A Hit rating's real chance to land, 0 to 1. */
export function hitProbability(hit) {
  const p = Math.max(0, Math.min(1, (Number(hit) || 0) / 100));
  return p <= 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
}

/**
 * A strike's real chance to land, as a whole percent. Hit is rolled as the
 * average of two numbers (rollHit), so a rating of 72 lands about 84% of
 * the time: the forecast shows that chance, not the raw rating. Only a sure
 * hit reads 100% and only an impossible one 0%.
 */
export function hitChancePercent(hit) {
  const p = hitProbability(hit);
  if (p >= 1) return 100;
  if (p <= 0) return 0;
  return Math.min(99, Math.max(1, Math.round(p * 100)));
}
