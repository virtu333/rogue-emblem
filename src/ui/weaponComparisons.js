// A weapon beside what each unit that can wield it holds now: one card a unit, folded, its
// face and name over the first number that changes. The shop's detail, the battle rewards and
// their detail sheet all compare this way.
import './weaponComparisons.css';
import { canEquip } from '../engine/UnitManager.js';
import { comparisonCard } from './comparisonCard.js';
import { weaponComparisonRows } from './equipmentComparison.js';
import { element } from './MenuSurface.js';
import { unitPortrait } from './unitPortrait.js';

function faceOf(unit, scene, gameData) {
  if (!scene) return null;
  try {
    return unitPortrait(scene, gameData, unit, 'mr-unit-face');
  } catch {
    return null; // decoration only
  }
}

/**
 * The biggest change of Attack first. A unit already holding this very weapon has nothing to
 * compare. `folds`: foldCard's `folds` and `page`, so one tap opens or closes them all.
 */
export function weaponComparisons(item, { scene, gameData, roster = [], folds } = {}) {
  return roster
    .filter((unit) => Array.isArray(unit?.proficiencies) && unit.weapon !== item)
    .filter((unit) => canEquip(unit, item))
    .map((unit) => ({ unit, rows: weaponComparisonRows(unit, item) }))
    .sort((a, b) => (b.rows[0]?.delta || 0) - (a.rows[0]?.delta || 0))
    .map(({ unit, rows }) => {
      const face = faceOf(unit, scene, gameData);
      const title = [...(face ? [face] : []), element('strong', unit.name)];
      const card = comparisonCard(title, rows, folds);
      card.classList.add('rw-compare');
      return card;
    });
}
