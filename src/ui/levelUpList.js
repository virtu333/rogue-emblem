// Levels given away from the battlefield (Team XP, and the levels a battle ended on), as one
// quiet list: a face, "Lv 4 → 5", the stats that grew as the level-up card sets them, and the
// skills and the mastery that came with them. MobileRewards shows it; PendingRewardController
// owns what it says and every command.
import './levelUpList.css';
import { LEVEL_UP_CARD_STATS, levelUpContent, skillLimitNote } from './growthContent.js';
import { element } from './MenuSurface.js';
import { formatPerkMods } from './rosterDisplay.js';
import { unitPortrait } from './unitPortrait.js';

/** "Lv 4 → 5" ("20 → 20+1" past the cap), or null for a unit that only learned something. */
function levelSpanElement(unit, levelUps) {
  if (!levelUps.length) return null;
  const span = element('span', null, 'lu-level');
  span.append(
    element('small', 'Lv'),
    ` ${levelUpContent(unit, levelUps[0]).levelFrom} `,
    element('i', '→'),
    ' ',
    element('b', levelUpContent(unit, levelUps.at(-1)).levelTo),
  );
  return span;
}

/** The stats that grew: name, the number it is now, and by how much. */
function gainsElement(unit, gains) {
  const grown = LEVEL_UP_CARD_STATS.filter((stat) => gains[stat] > 0);
  if (!grown.length) return null;
  const list = element('dl', null, 'lu-gains');
  for (const stat of grown) {
    const cell = element('div');
    const value = element('dd', String(unit.stats[stat]));
    value.append(' ', element('b', `+${gains[stat]}`));
    cell.append(element('dt', stat), ' ', value);
    list.append(cell);
  }
  return list;
}

/** What came with the level, a line each: skills learned or benched, a class mastered. */
function newsLines({ entry, mastery }, skillsData) {
  const name = (id) => skillsData.find((s) => s.id === id)?.name || id;
  const line = (lead, what, rest = '') => {
    // One inline run: the mastery's line is a flex row with its ⓘ.
    const text = element('span', `${lead} `);
    text.append(element('b', what));
    if (rest) text.append(rest);
    const p = element('p', null, 'lu-news');
    p.append(text);
    return p;
  };
  const lines = (entry?.learned || []).map((id) => line('Learned', name(id)));
  if (entry?.blocked?.length)
    lines.push(element('p', skillLimitNote(entry.blocked.map(name)), 'lu-news'));
  if (mastery) {
    const mods = formatPerkMods(mastery.perk?.mods);
    const perk = [mastery.perk?.name, mods].filter(Boolean).join(', ');
    const mastered = line('Mastered', mastery.className, perk ? `: ${perk}` : '');
    mastered.classList.add('is-mastery');
    lines.push(mastered);
  }
  return lines;
}

/**
 * One unit's row.
 * @param {{ unit: object, entry?: object | null, mastery?: object | null }} row  `entry` as
 *   engine/TeamXp.js reports it; `mastery` `{ className, perk }`
 * @param {{ scene: object, gameData: object, reroll?: HTMLElement | null }} options
 */
export function levelUpRow(row, { scene, gameData, reroll = null } = {}) {
  const { unit, entry } = row;
  const item = element('li', null, 'lu-row');
  const face = unitPortrait(scene, gameData, unit, 'lu-face');
  if (face) item.append(face);
  const body = element('div', null, 'lu-body');
  const head = element('div', null, 'lu-head');
  head.append(element('strong', unit.name));
  const level = levelSpanElement(unit, entry?.levelUps || []);
  if (level) head.append(' ', level);
  body.append(head);
  const gains = gainsElement(unit, entry?.gains || {});
  if (gains) body.append(gains);
  body.append(...newsLines(row, gameData?.skills || []));
  if (reroll) body.append(reroll);
  item.append(body);
  return item;
}
