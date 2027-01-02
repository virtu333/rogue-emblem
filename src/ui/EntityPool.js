// EntityPool.js — lays the black water the Entity lies in on the battle map (art/entityPool.js):
// over the floor, under the fog, the ranges and every unit. It moves slowly, and not at all under
// Reduce motion. Presentation only: no terrain changes, no Math.random, nothing saved.

import { bodyCenter, footprintSize, isEntity } from '../engine/EntitySystem.js';
import { paintPool, poolDepths, POOL_BEATS, POOL_REACH } from '../art/entityPool.js';
import { TILE_SIZE } from '../utils/constants.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';

const DEPTH = 0.6; // over the terrain's own shimmer (0.5)
const BEAT_MS = 620;
const FLOOR = 'Floor';

/** The pool for this battle's Entity, or nothing where there is none. */
export function layEntityPool(scene) {
  scene?._entityPool?.destroy();
  const entity = scene?.enemyUnits?.find(isEntity);
  if (!entity || !scene.textures?.createCanvas || !scene.add?.image) return null;
  return (scene._entityPool =
    safeBattlePresentation('the pool it lies in', () => new EntityPool(scene, entity), { scene }) ||
    null);
}

class EntityPool {
  constructor(scene, entity) {
    this.scene = scene;
    const { width } = footprintSize(entity);
    const mid = bodyCenter(entity);
    const { x, y } = scene.grid.gridToPixel(mid.col, mid.row);
    // Asked by where a tile is drawn: upright, the board is turned.
    const off = (i) => (i - POOL_REACH - (width - 1) / 2) * TILE_SIZE;
    const isFloor = (c, r) => {
      const at = scene.grid.pixelToGrid(x + off(c), y + off(r));
      return Boolean(at) && scene.grid.getTerrainAt(at.col, at.row)?.name === FLOOR;
    };
    this.depths = poolDepths({ tile: TILE_SIZE, span: width, isFloor, seed: 11 });
    const beats = scene._reduceMotion?.() ? 1 : POOL_BEATS;
    this.keys = Array.from({ length: beats }, (_, beat) => this._texture(beat));
    const side = (width + 2 * POOL_REACH) * TILE_SIZE;
    this.image = scene.add.image(x, y, this.keys[0]).setDepth(DEPTH);
    this.image.setDisplaySize(side, side);
    let beat = 0;
    if (beats > 1)
      this.flow = scene.time?.addEvent?.({
        delay: BEAT_MS,
        loop: true,
        callback: () => {
          if (!this.image?.active || scene._reduceMotion?.()) return;
          this.image.setTexture(this.keys[++beat % beats]);
        },
      });
    scene.events?.once?.('shutdown', () => this.destroy());
  }

  /** Its eyes are gone: their light goes off the water, which stays. */
  goDark() {
    if (this.dark || !this.image) return;
    this.dark = true;
    const dark = this.keys.map((_, beat) => this._texture(beat, false));
    this.image.setTexture(dark[0]);
    for (const key of this.keys) this.scene.textures.remove(key);
    this.keys = dark;
  }

  _texture(beat, lit = true) {
    const key = `entity-pool-${lit ? 'lit' : 'dark'}-${beat}`;
    const { textures } = this.scene;
    if (textures.exists(key)) textures.remove(key);
    const { w, h, px } = paintPool(this.depths, beat, { lit });
    const texture = textures.createCanvas(key, w, h);
    const ctx = texture.getContext();
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0);
    texture.refresh();
    return key;
  }

  destroy() {
    if (this.scene?._entityPool === this) this.scene._entityPool = null;
    this.flow?.remove?.();
    this.image?.destroy?.();
    this.image = null;
    for (const key of this.keys || [])
      if (this.scene?.textures?.exists?.(key)) this.scene.textures.remove(key);
    this.keys = [];
  }
}
