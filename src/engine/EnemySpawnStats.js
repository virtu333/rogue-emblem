// EnemySpawnStats.js: the stats a generated enemy gains after its levels (pure, no Phaser).
//
// BattleScene and the headless harness both call it on a freshly built enemy, before its gear:
// * `enemies.json` `classStatBonuses`: a class that falls behind the player's army as the acts go
//   on gets a flat bonus there (axe fighters' Skill from Act II). The player's recruits of that
//   class and the arena's challengers never do;
// * a boss: BOSS_STAT_BONUS on every stat, then its definition's own `statBonus`, which
//   MapGenerator writes on the spawn (`bossSpawnBonus`), so a locked map keeps it.
// Nothing here draws from Math.random. An authored spawn's fixed stats (applySpawnLoadout) are
// set later and win.

import { BOSS_STAT_BONUS } from '../utils/constants.js';

function addStats(enemy, bonus) {
  for (const [stat, value] of Object.entries(bonus || {})) {
    const add = Math.trunc(Number(value));
    if (add && Number.isFinite(enemy.stats[stat])) enemy.stats[stat] += add;
  }
}

/** The stats `classStatBonuses` gives an enemy of `className` in `act` ({} for none). */
export function classStatBonus(className, act, enemies) {
  const total = {};
  for (const rule of enemies?.classStatBonuses || []) {
    if (!rule?.classes?.includes(className) || !rule.acts?.includes(act)) continue;
    for (const [stat, value] of Object.entries(rule.stats || {}))
      total[stat] = (total[stat] || 0) + value;
  }
  return total;
}

/** The spawn field a seated boss's own stats travel in ({} for a boss with none). */
export function bossSpawnBonus(bossDef) {
  return bossDef?.statBonus ? { statBonus: { ...bossDef.statBonus } } : {};
}

/**
 * Give a new enemy (mutated) its class's and its boss's extra stats, and a boss its name.
 * @param {object} enemy
 * @param {object} spawn
 * @param {{ act?: string, enemies?: object }} deps
 */
export function applyEnemySpawnStats(enemy, spawn, { act = 'act1', enemies = null } = {}) {
  if (!enemy?.stats || !spawn) return enemy;
  addStats(enemy, classStatBonus(enemy.className, act, enemies));
  if (spawn.isBoss) {
    enemy.isBoss = true;
    enemy.name = spawn.name || enemy.name;
    for (const stat of Object.keys(enemy.stats)) enemy.stats[stat] += BOSS_STAT_BONUS;
    addStats(enemy, spawn.statBonus);
  }
  enemy.currentHP = enemy.stats.HP;
  return enemy;
}
