// unitPoints.js — where things drawn on a unit belong (no Phaser import: the board's dressing
// reads it as well as the combat effects).

/** Where effects land on a unit: its body (a little above the tile centre) and feet. */
export function unitPoints(unit) {
  const g = unit?.graphic;
  if (!g) return null;
  const x = g._fxHomeX ?? g.x;
  const y = g._fxHomeY ?? g.y;
  const tall = (g.displayHeight || 32) > 40;
  const entity = unit?.isEntity === true;
  return {
    x,
    y,
    body: { x, y: entity ? y : y - (tall ? 6 : 1) },
    feet: { x, y: entity ? y + 40 : y + (tall ? 13 : 12) },
  };
}
