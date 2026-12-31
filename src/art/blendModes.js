// blendModes — the one blend the map's light needs that Phaser does not ship (WebGL only).
//
// Light: result = 2 x light x paint. The light texture stores half the light, so 0.5 leaves
// the paint alone, below it is shade and above it is lamplight up to twice as bright. Black
// stays black at every setting, which is why the lit ground keeps its contrast.
// Added once per renderer; the index is what a game object's setBlendMode takes.

const MULTIPLY = 2; // Phaser.BlendModes.MULTIPLY (avoid importing Phaser here)
const added = new WeakMap(); // renderer -> blend index

export function lightBlendMode(scene) {
  const renderer = scene?.sys?.game?.renderer;
  const gl = renderer?.gl;
  if (!gl || typeof renderer.addBlendMode !== 'function') return MULTIPLY;
  if (!added.has(renderer))
    added.set(renderer, renderer.addBlendMode([gl.DST_COLOR, gl.SRC_COLOR], gl.FUNC_ADD));
  return added.get(renderer);
}
