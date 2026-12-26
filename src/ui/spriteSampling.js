// spriteSampling: how the map sprites' pixels meet the canvas's.
//
// The sprites are pixel art, two of their pixels to one of the board's. While the canvas has
// at least a pixel for each of them they are read pixel by pixel, so every one keeps its hard
// edge (a phone held upright with Sharp battles on, a full-screen desktop). Where there are
// fewer (Sharp battles off, the map zoomed out) reading them that way would skip whole rows
// of a blade or a face, so they are averaged instead. The choice follows the camera's zoom
// and the canvas's density while a battle runs; every other screen averages.
import { TRACED_PREFIX } from './battlefieldArtFlags.js';
import { canvasDensity } from '../utils/canvasDensity.js';

const AVERAGE = 0; // Phaser.Textures.FilterMode.LINEAR
const PIXEL = 1; // Phaser.Textures.FilterMode.NEAREST

let filter = AVERAGE;

/** The filter for sprites shown with `shown` canvas pixels to each of their own. Pure. */
export const filterFor = (shown) => (shown >= 1 ? PIXEL : AVERAGE);

/** Give a sprite's texture, or a source added to one, the filter in force. */
export const sampleSprite = (texture) => texture?.setFilter?.(filter);

function setSpriteFilter(textures, next) {
  if (next === filter) return;
  filter = next;
  // hundreds of sprites share an atlas page: each source once
  const sources = new Set();
  for (const key of textures?.getTextureKeys?.() || [])
    if (key.startsWith(TRACED_PREFIX))
      for (const source of textures.get(key).source) sources.add(source);
  sources.forEach(sampleSprite);
}

/** Follow `scene`'s zoom and canvas until the returned function is called. */
export function followSpriteSampling(scene, artDensity) {
  const { textures, game, events } = scene;
  const check = () => {
    const zoom = scene.cameras?.main?.zoom ?? 1;
    setSpriteFilter(textures, filterFor((zoom * canvasDensity(game)) / artDensity));
  };
  events?.on?.('postupdate', check);
  check();
  return () => {
    events?.off?.('postupdate', check);
    setSpriteFilter(textures, AVERAGE);
  };
}
