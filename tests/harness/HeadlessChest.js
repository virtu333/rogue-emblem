// A treasure chest in a headless battle: the actions of src/ui/ChestController.js without the
// drawing. Every rule is engine/ChestSystem.js's own.
import {
  CHEST_STATUS,
  breakChest,
  canBreakChest,
  chestItem,
  chestTakeBlock,
  settleChestTake,
} from '../../src/engine/ChestSystem.js';

const itemIn = (battle) =>
  chestItem(battle.battleConfig?.chest, {
    run: battle.runManager,
    weapons: battle.gameData.weapons,
    accessories: battle.gameData.accessories,
    consumables: battle.runManager?.getConsumableCatalog?.() ?? battle.gameData.consumables,
  });

const clearTile = (battle) => {
  const { col, row } = battle._chestState;
  battle.grid.setTerrainAt(col, row, battle.battleConfig.chest.under);
};

const occupied = (battle) => (col, row) =>
  [...battle.playerUnits, ...battle.enemyUnits, ...battle.npcUnits].some(
    (u) => u.col === col && u.row === row && u.currentHP > 0,
  );

const canBreak = (battle, unit) =>
  canBreakChest(battle._chestState, unit, {
    skillsData: battle.gameData.skills,
    isOccupied: occupied(battle),
  });

const canTake = (battle, unit) =>
  chestTakeBlock(battle._chestState, unit, itemIn(battle), battle.runManager) === null;

/** The closed chest's rows of the unit menu. */
export function chestActions(battle, unit) {
  if (battle._chestState?.status !== CHEST_STATUS.CLOSED) return [];
  return [
    canBreak(battle, unit) && { label: 'Break Chest', supported: true },
    canTake(battle, unit) && { label: 'Steal: Chest', supported: true },
  ].filter(Boolean);
}

/** Do one of those rows; the caller ends the unit's action. */
export function runChestAction(battle, label) {
  const unit = battle.selectedUnit;
  if (!chestActions(battle, unit).some((a) => a.label === label))
    throw new Error(`Cannot do "${label}" here`);
  if (label === 'Break Chest') breakChest(battle._chestState);
  else settleChestTake(battle._chestState, unit, itemIn(battle), battle.runManager);
  clearTile(battle);
}

/** A unit that ends its action on the broken chest takes the item. */
export function takeFromBrokenChest(battle, unit) {
  if (battle._chestState?.status !== CHEST_STATUS.OPEN || !canTake(battle, unit)) return;
  settleChestTake(battle._chestState, unit, itemIn(battle), battle.runManager);
}
