// A lord's short biography and what a friend says about them (data/lords.json `bio`,
// `remark`), as the Compendium, Home Base and the Roster show them.
import { ALWAYS_MET_LORD_NAMES } from '../engine/LordsMet.js';

export function lordDefinition(gameData, name) {
  return (gameData?.lords || []).find((lord) => lord.name === name) || null;
}

/**
 * "Edric: “…”", or '' while the save has not met the lord speaking: an unmet lord's name
 * never reaches a page. `isMet` is a predicate over lord names.
 */
export function lordRemarkText(lord, lords, isMet = () => false) {
  const { by, line } = lord?.remark || {};
  if (!by || !line) return '';
  const isLord = (lords || []).some((entry) => entry.name === by);
  if (isLord && !ALWAYS_MET_LORD_NAMES.includes(by) && !isMet(by)) return '';
  return `${by}: \u201c${line}\u201d`;
}
