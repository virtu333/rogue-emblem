/**
 * The DOM panel a battle is played from: the phone's command rail (MobileBattleHUD) or the
 * desktop's side panel (DesktopBattlePanel). Both show the open menu, the attack forecast, the
 * placement controls and the HUD's lines beside the map, so none of it is drawn on the canvas.
 *
 * Ask `scene._mobileBattleHud` only for what belongs to touch: its forecast is a dialog with its
 * own keys, and it confirms an end of turn.
 */
export function battleRail(scene) {
  return scene?._mobileBattleHud || scene?._desktopPanel || null;
}
