// The Compendium's Deeds tab: the deeds this player's armies have earned, in full
// (title, Oath, lore), and a "???" page for each of the rest: a riddle and how it is done,
// never its name, title or Oath.
import { deedTitleExample } from '../engine/DeedSystem.js';
import { deedMysteryDetail } from './compendiumHintModel.js';
import { LOCKED_NAME } from './compendiumLocked.js';

const STARS = ['', '★', '★★', '★★★', '★★★★', '★★★★★'];

/**
 * @param {object} gameData  needs `deeds` and `skills`
 * @param {Set<string>|string[]} earned  deed ids earned in any save
 * @returns {{name, type, referenceLines?: string[], mystery?: object}[]}
 */
export function deedReferenceEntries(gameData, earned) {
  const found = earned instanceof Set ? earned : new Set(earned || []);
  const deeds = (gameData?.deeds?.deeds || []).filter((d) => d?.id && d?.name);
  const skills = gameData?.skills || [];
  const entries = deeds
    .filter((deed) => found.has(deed.id))
    .sort((a, b) => b.prestige - a.prestige || a.name.localeCompare(b.name))
    .map((deed) => {
      const skill = skills.find((s) => s.id === deed.oathSkill);
      const lines = [`Title: ${deedTitleExample(deed)} · ${STARS[deed.prestige] || ''}`];
      lines.push(
        skill
          ? `Oath: ${skill.name}${skill.description ? ` — ${skill.description}` : ''}`
          : 'No Oath.',
      );
      if (deed.lore) lines.push(deed.lore);
      return { name: deed.name, type: 'Found', referenceLines: lines };
    });
  const foundLine = `${entries.length} of ${deeds.length} found.`;
  for (const deed of deeds.filter((d) => !found.has(d.id)))
    entries.push({
      name: LOCKED_NAME,
      type: STARS[deed.prestige] || '',
      mystery: deedMysteryDetail(deed, { foundLine }),
    });
  return entries;
}
