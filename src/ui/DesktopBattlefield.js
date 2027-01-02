import { TILE_SIZE } from '../utils/constants.js';
import { UI_PALETTE } from '../utils/uiStyles.js';

/** CSS px kept clear around the board, and the largest a tile is drawn (a first prologue map
 *  of 8 by 6 would otherwise fill a big window with very large pixels). */
export const MAP_MARGIN = 22;
export const MAX_TILE_CSS = 112;

/**
 * Logical canvas for the space beside the panel: never under the 640 by 480 that the canvas's
 * own UI is laid out for, and larger along the longer side so the picture is not stretched. Pure.
 */
export function desktopCanvasSize(cssWidth, cssHeight) {
  return cssWidth * 3 >= cssHeight * 4
    ? { width: Math.round((480 * cssWidth) / cssHeight), height: 480 }
    : { width: 640, height: Math.round((640 * cssHeight) / cssWidth) };
}

/**
 * The camera zoom that shows the whole board as large as the space beside the panel allows.
 * `map` is the board in world px; the canvas is `canvasWidth` px drawn `cssWidth` wide. Pure.
 */
export function desktopMapZoom({ cssWidth, cssHeight, canvasWidth, map, tile = TILE_SIZE }) {
  if (!(cssWidth > 0) || !(cssHeight > 0) || !(canvasWidth > 0) || !map) return 1;
  const margin = Math.min(MAP_MARGIN, cssWidth * 0.02, cssHeight * 0.03);
  const cssPerWorldPx = Math.min(
    (cssWidth - 2 * margin) / map.width,
    (cssHeight - 2 * margin) / map.height,
    MAX_TILE_CSS / tile,
  );
  return (cssPerWorldPx * canvasWidth) / cssWidth;
}

/**
 * The desktop battlefield: the canvas takes the whole window beside the side panel, and the
 * board fills it. The phone's counterpart is BattlefieldLab, with the same contract (`resize`,
 * `syncUiCamera`, `destroy`). The mouse never moves this view, so it is always the whole board.
 */
export class DesktopBattlefield {
  constructor(scene) {
    this.scene = scene;
    this.container = document.getElementById('game-container');
    this.originalSize = { width: scene.scale.width, height: scene.scale.height };
    this.originalBackground = scene.cameras.main.backgroundColor?.rgba;
    scene.cameras.main.setBackgroundColor(UI_PALETTE.sunken);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.container);
    this.resize();
  }

  resize() {
    if (this.destroyed) return;
    const rect = this.container.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const s = this.scene;
    const map = s._getBattleMapBounds();
    const { width, height } = desktopCanvasSize(rect.width, rect.height);
    const key = [width, Math.round(rect.width), Math.round(rect.height), map?.width, map?.height];
    if (String(key) === this.lastViewportKey) return;
    this.lastViewportKey = String(key);
    s._inputController?.invalidatePointerGestures?.();
    s.scale.setGameSize(width, height);
    s.cameras.main.setSize(width, height);
    this.syncUiCamera();
    const view = s._battleCamera;
    if (view && map) {
      const fit = desktopMapZoom({
        cssWidth: rect.width,
        cssHeight: rect.height,
        canvasWidth: width,
        map,
      });
      view.minZoom = fit;
      view.maxZoom = fit;
      view.resetView();
    }
    s.scale.getParentBounds();
    s.scale.refresh();
  }

  /** The canvas's own UI (banners, toasts) keeps its layout, centred on the board's area. */
  syncUiCamera() {
    const cam = this.scene._uiCamera;
    if (!cam) return;
    cam.setOrigin(0, 0).setZoom(1);
    cam.setViewport(0, 0, this.scene.scale.width, this.scene.scale.height);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.observer.disconnect();
    const s = this.scene;
    if (this.originalBackground) s.cameras?.main?.setBackgroundColor?.(this.originalBackground);
    s.scale?.setGameSize?.(this.originalSize.width, this.originalSize.height);
  }
}
