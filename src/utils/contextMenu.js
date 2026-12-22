// The browser's context menu is turned off on the game canvas once per game. Phaser's
// MouseManager.disableContextMenu adds a listener on every call and has no way to take
// it off, so a scene that called it at each battle start gathered one more each time.

/** Turn the canvas's context menu off, once per input manager. */
export function disableContextMenuOnce(inputPlugin) {
  const manager = inputPlugin?.manager?.mouse;
  if (!inputPlugin?.mouse || manager?._noContextMenu) return false;
  inputPlugin.mouse.disableContextMenu();
  if (manager) manager._noContextMenu = true;
  return true;
}
