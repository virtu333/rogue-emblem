// GridView — a battle map as it will stand once something has happened, for the previews.
// The view reads through to the live grid and never writes to it. Pure, no Phaser.

/**
 * A view of `grid` whose terrain edits stay on the view: its own copy of the layout and of the
 * temporary-terrain list, and a setTerrainAt that only writes the copy (no redraw, no listener,
 * no revision). Grid's own clearTemporaryTerrainAt then runs on it unchanged.
 */
export function overlayGrid(grid) {
  const overlay = Object.create(grid);
  overlay.mapLayout = grid.mapLayout.map((row) => [...row]);
  overlay.temporaryTerrains = [...(grid.temporaryTerrains || [])];
  overlay.setTerrainAt = (col, row, index) => {
    if (!overlay.mapLayout[row] || !overlay.terrainData[index]) return false;
    overlay.mapLayout[row][col] = index;
    return true;
  };
  return overlay;
}

/** The temporary terrains (a Waller's wall) that fall as the next enemy phase starts. */
export function fallingTerrains(grid) {
  // Grid.tickTemporaryTerrains takes one turn off each, then drops those with none left.
  return (grid?.temporaryTerrains || []).filter((entry) => entry.remainingTurns <= 1);
}

/** `grid` as the foes will move on it next enemy phase (itself when nothing falls). */
export function nextEnemyPhaseGrid(grid) {
  const falling = fallingTerrains(grid);
  if (!falling.length) return grid;
  const view = overlayGrid(grid);
  for (const { col, row } of falling) view.clearTemporaryTerrainAt(col, row);
  return view;
}
