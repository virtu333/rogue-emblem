// The plate behind the focused row of the canvas action menu. Focus used to be the row's
// text turning gold, which says nothing on a row that is gold already (Attack, Talk).
import { UI_HEX } from '../utils/uiStyles.js';

// Between the menu's backing (400) and its rows' text (401).
const PLATE_DEPTH = 400.5;

/**
 * A hidden plate for one row, shown while the pointer or the menu focus is on it.
 * The caller keeps it with the menu's other objects, which are destroyed together.
 */
export function addFocusPlate(scene, text, { x, width, height }) {
  const plate = scene.add
    .rectangle(x, text.y, width, height, UI_HEX.selected, 1)
    .setDepth(PLATE_DEPTH)
    .setVisible(false);
  text._focusPlate = plate;
  text.on('pointerover', () => plate.setVisible(true));
  text.on('pointerout', () => plate.setVisible(false));
  return plate;
}
