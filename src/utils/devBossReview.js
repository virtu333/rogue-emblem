// The boss review (`?devScene=battle&boss=iron-wall`): an act boss's fight as a run fields it
// (docs/specs/act-bosses.md), with his act, one of his usual maps and the act's full army.
// `&template=` puts him on another of the act's maps, `&army=N` sets the army's size, `&seed=N`
// and `&difficulty=` the fight. Review routes only.

const plain = (name) =>
  String(name)
    .toLowerCase()
    .replace(/^the[\s_-]+/, '')
    .replace(/[^a-z]/g, '');

/** The route config with the named boss's act, map and seat filled in (unchanged for no match). */
export function withBossReview(config, enemies) {
  const wanted = plain(config?.boss || '');
  if (!wanted) return config;
  for (const [actId, bosses] of Object.entries(enemies?.bosses || {})) {
    const boss = bosses.find((b) => Array.isArray(b.usualMaps) && plain(b.name) === wanted);
    if (!boss) continue;
    const seed = Math.abs(Math.trunc(Number(config.seed) || 0));
    return {
      ...config,
      actBoss: boss.name,
      nodeType: 'boss',
      eventAct: Number(actId.replace('act', '')),
      template: config.template || boss.usualMaps[seed % boss.usualMaps.length],
    };
  }
  console.warn(`[dev] no act boss called "${config.boss}"`);
  return config;
}
