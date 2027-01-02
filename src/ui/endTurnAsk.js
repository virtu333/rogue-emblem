// endTurnAsk.js - ending a turn in which nobody has acted asks once, in the button that was
// pressed: the same button or key again ends it. A turn the army has used ends at once. Both
// battle panels (MobileBattleHUD, DesktopBattlePanel) hold the question as `endTurnPending`, so
// Back, Escape and a press on the board take it back (`cancelEndTurn`). The question is the
// panel's: BattleScene.forceEndTurn itself never asks.

/** What the button says while it asks: one line on the desktop, two on a phone. */
export const END_TURN_ASK = Object.freeze({
  why: 'No one has acted.',
  brief: 'No one acted.',
  ask: 'End turn?',
});

/** True while no living unit has done anything this turn that it cannot take back. */
export function nobodyActed(scene) {
  const living = (scene.playerUnits || []).filter((u) => u.currentHP > 0 && !u._removing);
  return living.length > 0 && !living.some((u) => u.hasActed || u._movementCommitted);
}

/** The panel's question for this very state and turn, or null (anything since ends it). */
export function pendingEndTurn(panel) {
  const s = panel.scene;
  const token = panel.endTurnPending;
  return token && token.state === s.battleState && token.turn === s.turnManager?.turnNumber
    ? token
    : null;
}

/** A press of End turn. True when it asked or ended the turn. `ask` false: no button to ask in. */
export function requestEndTurn(panel, { ask = true } = {}) {
  const s = panel.scene;
  const asked = pendingEndTurn(panel);
  panel.endTurnPending = null;
  // A guided step answers for itself (forceEndTurn says where to go instead).
  if (!s._isPrologueGateActive?.()) {
    if (!s.canForceEndTurn()) return false;
    if (ask && !asked && nobodyActed(s)) {
      panel.endTurnPending = { state: s.battleState, turn: s.turnManager.turnNumber };
      return true;
    }
  }
  s.forceEndTurn();
  return true;
}
