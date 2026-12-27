// canvasDensity: more pixels behind the same battle.
//
// The battle is laid out on a 640 x 480 canvas (wider or taller on a phone) that the
// browser stretches over the screen, so a map sprite was sampled onto about 27 to 50
// canvas pixels and then blown up two or three times: its edges broke and its shading
// turned to blotches. The canvas can hold more pixels than its layout says. Everything the
// game reads keeps the layout's numbers (scale size, cameras, pointers, HUD positions);
// only the drawing buffer behind them is larger, by `density`.
//
// Phaser 3 dropped its own setting for this, so it is done at the last step, where the
// renderer talks to WebGL: the viewport and the scissor it asks for are scaled when it
// draws to the screen (or to a buffer that stands in for the screen: the atmosphere pass).
// The page keeps scaling the canvas by whole pixels (index.html `pixelated`): a phone's
// screen has about three for every two of the canvas's, and a soft scale over that last step
// takes the edge off every pixel of the art.
//
// Settings -> Sharp battles is the player's switch. Until they touch it, a phone leaves it off
// (the map is shown so close there that the gain is slight, and the battery pays) and any
// larger screen has it on (the whole map fits, so the layout has one pixel for every two of a
// sprite's and faces blur away). Effects quality "Low", the canvas renderer and software WebGL
// never use it.
import { isPhoneSized } from './portraitBattle.js';

/** Device pixels per CSS pixel worth drawing: past two the eye gains little, the GPU pays. */
export const MAX_DEVICE_RATIO = 2;
/**
 * The most canvas pixels per layout pixel: a map sprite has two of its own to each of the
 * board's, so on the whole map this gives each exactly one, and more would show nothing new.
 */
export const MAX_DENSITY = 2;
/** The most pixels a battle draws, for a tall layout on a large screen (a tablet upright). */
export const MAX_CANVAS_PIXELS = 2_400_000;
/** A gain smaller than this is not worth a resampled canvas. */
const MIN_GAIN = 1.05;

/**
 * Drawing-buffer pixels per layout pixel for a canvas of `width` x `height` shown
 * `cssWidth` CSS pixels wide. Never below 1. Pure.
 */
export function densityFor({ width, height, cssWidth, dpr = 1 }) {
  if (!(width > 0) || !(height > 0) || !(cssWidth > 0)) return 1;
  const ratio = Math.min(MAX_DEVICE_RATIO, Math.max(1, Number(dpr) || 1));
  const screen = Math.round(cssWidth * ratio) / width;
  const room = Math.sqrt(MAX_CANVAS_PIXELS / (width * height));
  const density = Math.min(screen, room, MAX_DENSITY);
  return density >= MIN_GAIN ? density : 1;
}

/**
 * `?renderScale=<n>` pins the density and `?renderScale=device` asks for the screen's own,
 * whatever draws it (dev only, for captures and browser specs); null when neither. Pure.
 */
export function pinnedDensity(
  search = globalThis.location?.search || '',
  dev = Boolean(import.meta.env?.DEV),
) {
  if (!dev) return null;
  const asked = new URLSearchParams(search || '').get('renderScale');
  if (asked === 'device') return asked;
  return Number(asked) >= 1 ? Math.min(4, Number(asked)) : null;
}

/** Whether Sharp battles is on here: the player's choice, else off on a phone. */
export function sharpBattlesOn(settings, env = globalThis) {
  const choice = settings?.getSharpBattles?.();
  return typeof choice === 'boolean' ? choice : !isPhoneSized(env);
}

/** A renderer drawing on the CPU (tests, a machine with no usable GPU) can't spare pixels. */
export function drawsInSoftware(gl) {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

const states = new WeakMap(); // renderer -> { density, framebuffer, screenBox }

/** Drawing-buffer pixels per layout pixel right now (1 unless a battle raised it). */
export function canvasDensity(game) {
  return states.get(game?.renderer)?.density ?? 1;
}

const isScreenSized = (renderer, framebuffer, density) => {
  const texture = renderer.glFramebufferWrappers?.find(
    (wrapper) => wrapper?.webGLFramebuffer === framebuffer,
  )?.renderTexture;
  return (
    !!texture &&
    texture.width === Math.round(renderer.width * density) &&
    texture.height === Math.round(renderer.height * density)
  );
};

/** Wrap the calls that place a drawing on its target; once per renderer. */
function install(renderer) {
  const known = states.get(renderer);
  if (known) return known;
  const gl = renderer.gl;
  const state = { density: 1, framebuffer: null, screenBox: null };
  const native = {
    bindFramebuffer: gl.bindFramebuffer,
    viewport: gl.viewport,
    scissor: gl.scissor,
  };
  const scaled = (call, x, y, w, h) => {
    const k = state.density;
    const left = Math.round(x * k);
    const bottom = Math.round(y * k);
    call.call(gl, left, bottom, Math.round((x + w) * k) - left, Math.round((y + h) * k) - bottom);
  };
  const placeScreenBox = () => {
    const { density, framebuffer, screenBox } = state;
    if (density === 1 || (framebuffer && !isScreenSized(renderer, framebuffer, density)))
      native.viewport.apply(gl, screenBox);
    else scaled(native.viewport, ...screenBox);
  };
  // Phaser copies a stamp (the night's lanterns, the Danger area) into its texture by asking
  // for the viewport first and binding the texture second: a box asked for with no buffer
  // bound is placed again once it is known where the drawing goes.
  gl.bindFramebuffer = (target, framebuffer) => {
    const next = framebuffer || null;
    const moved = next !== state.framebuffer;
    state.framebuffer = next;
    native.bindFramebuffer.call(gl, target, framebuffer);
    if (moved && state.screenBox && state.density !== 1) placeScreenBox();
  };
  // A buffer's viewport is asked for in the buffer's own pixels; the screen's in the layout's.
  gl.viewport = (...box) => {
    state.screenBox = state.framebuffer ? null : box;
    if (state.screenBox) placeScreenBox();
    else native.viewport.apply(gl, box);
  };
  // A camera's scissor is in the layout's pixels, also while it draws to a stand-in screen.
  gl.scissor = (x, y, w, h) => {
    if (
      state.density === 1 ||
      (state.framebuffer && !isScreenSized(renderer, state.framebuffer, state.density))
    )
      native.scissor.call(gl, x, y, w, h);
    else scaled(native.scissor, x, y, w, h);
  };
  // The renderer measures scissors from the bottom of the drawing buffer: tell it the
  // layout's height each time it reads the real one. That is a resize, a restored context and
  // the end of every stamp into a texture (resetViewport), after which each camera's scissor
  // would land above the picture and the map go black.
  renderer.on('resize', () => measure(renderer));
  const { resetViewport } = renderer;
  renderer.resetViewport = function () {
    resetViewport.call(this);
    this.drawingBufferHeight = this.height;
  };
  states.set(renderer, state);
  return state;
}

function measure(renderer) {
  renderer.drawingBufferHeight = renderer.height;
  renderer.gl.viewport(0, 0, renderer.width, renderer.height);
  renderer.gl.scissor(0, 0, renderer.width, renderer.height);
}

/**
 * Give the canvas `density` times its layout's pixels. Safe to repeat: Phaser sets the
 * canvas back to the layout's size whenever the layout changes, so this runs after it.
 * Returns the density in force.
 */
export function setCanvasDensity(game, density) {
  const renderer = game?.renderer;
  const canvas = game?.canvas;
  if (!renderer?.gl || !canvas) return 1;
  if (density === 1 && !states.has(renderer)) return 1;
  const state = install(renderer);
  const changed = state.density !== density;
  state.density = density;
  const width = Math.round(renderer.width * density);
  const height = Math.round(renderer.height * density);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  // Buffers that stand in for the screen follow its size (AtmosphereFX).
  if (changed) renderer.emit('resize', renderer.width, renderer.height);
  else measure(renderer);
  return density;
}

/**
 * Draw `scene` at the screen's own resolution until `destroy()`: follows every resize and
 * the player's settings, keeps the scene's texts as sharp as the canvas, and hands the
 * canvas back as it was.
 */
export function followCanvasDensity(scene) {
  const game = scene?.game;
  const scale = scene?.scale;
  if (!game?.renderer?.gl || !game.canvas || !scale?.on || !scene.events?.on)
    return { refresh() {}, destroy() {} };
  const software = drawsInSoftware(game.renderer.gl);
  const settings = scene.registry?.get?.('settings');
  const allowed = () =>
    !software && sharpBattlesOn(settings) && settings?.getEffectsQuality?.() !== 'low';
  let density = 1;
  const sharpen = (object) => {
    if (object?.type === 'Text' && object.style?.resolution !== density)
      object.setResolution?.(density);
    else if (object?.type === 'Container') object.list?.forEach(sharpen);
  };
  const refresh = () => {
    const pinned = pinnedDensity();
    let wanted = 1;
    if (typeof pinned === 'number') wanted = pinned;
    else if (pinned === 'device' || allowed())
      wanted = densityFor({
        width: scale.width,
        height: scale.height,
        cssWidth: scale.displaySize?.width,
        dpr: globalThis.devicePixelRatio,
      });
    const before = density;
    density = setCanvasDensity(game, wanted);
    if (density !== before) scene.children?.list?.forEach(sharpen);
  };
  const added = (object) => {
    if (density !== 1) sharpen(object);
  };
  scale.on('resize', refresh);
  const unsubscribe = settings?.onChange?.(refresh);
  scene.events.on('addedtoscene', added);
  refresh();
  return {
    refresh,
    destroy() {
      scale.off('resize', refresh);
      unsubscribe?.();
      scene.events?.off?.('addedtoscene', added);
      if (!game.renderer?.gl || !game.canvas) return;
      setCanvasDensity(game, 1);
    },
  };
}
