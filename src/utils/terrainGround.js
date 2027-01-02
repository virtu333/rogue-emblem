import { TERRAIN } from './constants.js';

/**
 * The terrain a tile is drawn as. A closed chest stands on the ground that was there before it
 * (`config.chest.under`, engine/ChestSystem.js) and is drawn over the map by ui/ChestController.js.
 */
export function groundIndex(index, chestGround) {
  return index === TERRAIN.Chest ? (chestGround ?? TERRAIN.Plain) : index;
}
