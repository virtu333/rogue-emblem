// The battle's canvas can hold more pixels than its 640 x 480 layout says. What matters:
// how many it takes, that everything the game reads keeps the layout's numbers, that the
// screen and the buffer standing in for it are filled edge to edge, and that the canvas is
// handed back as it was.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_CANVAS_PIXELS,
  canvasDensity,
  densityFor,
  followCanvasDensity,
  pinnedDensity,
  setCanvasDensity,
  sharpBattlesOn,
} from '../src/utils/canvasDensity.js';
import { gamePxPerCssPx } from '../src/utils/touchSlop.js';
import { SettingsManager } from '../src/utils/SettingsManager.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

afterEach(() => vi.unstubAllGlobals());

const GPU = 'Apple GPU';

/** A game as far as its canvas goes: Phaser's order of events, and a GL that records. */
function fakeGame({ width = 640, height = 480, gpu = GPU, webgl = true } = {}) {
  const on = (map) => (event, fn) => map.set(event, [...(map.get(event) || []), fn]);
  const rendererEvents = new Map();
  const scaleEvents = new Map();
  const placed = { viewport: null, scissor: null };
  const canvas = { width, height, style: { imageRendering: 'pixelated' } };
  const gl = {
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
    getParameter: () => gpu,
    bindFramebuffer: vi.fn(),
    viewport: (...box) => (placed.viewport = box),
    scissor: (...box) => (placed.scissor = box),
  };
  const renderer = {
    gl: webgl ? gl : null,
    width,
    height,
    drawingBufferHeight: height,
    glFramebufferWrappers: [],
    on: on(rendererEvents),
    emit: (event, ...args) => (rendererEvents.get(event) || []).forEach((fn) => fn(...args)),
    // WebGLRenderer.resize: reads the real buffer's height, then tells its pipelines.
    resize(w, h) {
      this.width = w;
      this.height = h;
      this.gl.viewport(0, 0, w, h);
      this.drawingBufferHeight = canvas.height;
      this.gl.scissor(0, canvas.height - h, w, h);
      this.emit('resize', w, h);
    },
    // WebGLRenderer.resetViewport: what DynamicTexture.endDraw calls after every stamp.
    resetViewport() {
      this.gl.viewport(0, 0, this.width, this.height);
      this.drawingBufferHeight = canvas.height;
    },
  };
  const game = { renderer, canvas };
  const scale = {
    width,
    height,
    displaySize: { width },
    on: on(scaleEvents),
    off: (event, fn) =>
      scaleEvents.set(
        event,
        (scaleEvents.get(event) || []).filter((f) => f !== fn),
      ),
    // ScaleManager.setGameSize: the canvas back at the layout's size, then the event.
    setGameSize(w, h, cssWidth = this.displaySize.width) {
      this.width = w;
      this.height = h;
      this.displaySize = { width: cssWidth };
      canvas.width = w;
      canvas.height = h;
      renderer.resize(w, h);
      (scaleEvents.get('resize') || []).forEach((fn) => fn());
    },
  };
  const sceneEvents = new Map();
  const scene = {
    game,
    scale,
    events: {
      on: on(sceneEvents),
      off: (event) => sceneEvents.delete(event),
      emit: (event, ...args) => (sceneEvents.get(event) || []).forEach((fn) => fn(...args)),
    },
    children: { list: [] },
    // a player who turned Sharp battles on
    registry: { get: (key) => (key === 'settings' ? { getSharpBattles: () => true } : null) },
  };
  return { game, gl, canvas, renderer, scale, scene, placed };
}

const text = (resolution = 1) => ({
  type: 'Text',
  style: { resolution },
  setResolution(value) {
    this.style.resolution = value;
  },
});

describe('how many pixels a battle draws', () => {
  it('matches the screen, up to two device pixels per CSS pixel', () => {
    // An upright phone: 640 layout pixels over 390 CSS pixels at 3x is drawn as 780.
    expect(densityFor({ width: 640, height: 928, cssWidth: 390, dpr: 3 }) * 640).toBeCloseTo(780);
    expect(densityFor({ width: 640, height: 480, cssWidth: 1200, dpr: 1 }) * 640).toBeCloseTo(1200);
  });

  it('never draws fewer than the layout, and skips a gain nobody would see', () => {
    expect(densityFor({ width: 640, height: 928, cssWidth: 390, dpr: 1 })).toBe(1);
    expect(densityFor({ width: 640, height: 480, cssWidth: 660, dpr: 1 })).toBe(1);
    expect(densityFor({ width: 640, height: 480, cssWidth: undefined, dpr: 2 })).toBe(1);
  });

  it('stops at one canvas pixel for each of a sprite’s, however large the screen', () => {
    expect(densityFor({ width: 640, height: 480, cssWidth: 1900, dpr: 2 })).toBe(2);
    expect(densityFor({ width: 640, height: 480, cssWidth: 1440, dpr: 1 })).toBe(2);
  });

  it('stops at a few megapixels for a tall layout on a large screen', () => {
    const k = densityFor({ width: 640, height: 1263, cssWidth: 598, dpr: 2 });
    expect(640 * k * 1263 * k).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1);
    expect(k).toBeGreaterThan(1.7);
  });

  it('is pinned by ?renderScale only in dev', () => {
    expect(pinnedDensity('?renderScale=2', true)).toBe(2);
    expect(pinnedDensity('?renderScale=2', false)).toBe(null);
    expect(pinnedDensity('?renderScale=device', true)).toBe('device');
    expect(pinnedDensity('?seed=2', true)).toBe(null);
  });
});

describe('the drawing buffer behind the layout', () => {
  it('grows while the renderer and the pointers keep the layout’s numbers', () => {
    const { game, canvas, renderer, placed } = fakeGame();
    setCanvasDensity(game, 1.5);
    expect([canvas.width, canvas.height]).toEqual([960, 720]);
    expect([renderer.width, renderer.height, renderer.drawingBufferHeight]).toEqual([
      640, 480, 480,
    ]);
    expect(placed.viewport).toEqual([0, 0, 960, 720]);
    expect(placed.scissor).toEqual([0, 0, 960, 720]);
    // 640 layout pixels over 320 CSS pixels: a finger's slop is still counted two for one.
    canvas.getBoundingClientRect = () => ({ width: 320 });
    expect(gamePxPerCssPx({ manager: { game } })).toBe(2);
  });

  it('places a camera’s window on the larger screen without a gap', () => {
    const { game, gl, placed } = fakeGame();
    setCanvasDensity(game, 1.21875);
    gl.scissor(0, 224, 640, 128);
    const [, bottom, width, height] = placed.scissor;
    gl.scissor(0, 224 + 128, 640, 128);
    expect(width).toBe(780);
    expect(placed.scissor[1]).toBe(bottom + height);
  });

  it('leaves a texture’s own viewport and scissor alone', () => {
    const { game, gl, renderer, placed } = fakeGame();
    setCanvasDensity(game, 2);
    const light = {};
    renderer.glFramebufferWrappers.push({
      webGLFramebuffer: light,
      renderTexture: { width: 128, height: 80 },
    });
    gl.bindFramebuffer(1, light);
    gl.viewport(0, 0, 128, 80);
    gl.scissor(8, 8, 16, 16);
    expect(placed).toEqual({ viewport: [0, 0, 128, 80], scissor: [8, 8, 16, 16] });
    gl.bindFramebuffer(1, null);
    gl.viewport(0, 0, 640, 480);
    expect(placed.viewport).toEqual([0, 0, 1280, 960]);
  });

  it('cuts a camera to its window in the buffer that stands in for the screen', () => {
    const { game, gl, renderer, placed } = fakeGame();
    setCanvasDensity(game, 2);
    const graded = {};
    renderer.glFramebufferWrappers.push({
      webGLFramebuffer: graded,
      renderTexture: { width: 1280, height: 960 },
    });
    gl.bindFramebuffer(1, graded);
    gl.viewport(0, 0, 1280, 960); // asked for in the buffer's own pixels
    gl.scissor(0, 0, 640, 480); // the camera's window, in the layout's
    expect(placed).toEqual({ viewport: [0, 0, 1280, 960], scissor: [0, 0, 1280, 960] });
  });

  it('tells the screen-sized buffers when it changes, and only then', () => {
    const { game, renderer } = fakeGame();
    const resized = vi.fn();
    renderer.on('resize', resized);
    setCanvasDensity(game, 2);
    setCanvasDensity(game, 2);
    expect(resized).toHaveBeenCalledTimes(1);
    expect(resized).toHaveBeenCalledWith(640, 480);
  });

  it('survives a restored context, which measures the real buffer again', () => {
    const { game, renderer, placed } = fakeGame();
    setCanvasDensity(game, 2);
    renderer.resize(640, 480);
    expect(renderer.drawingBufferHeight).toBe(480);
    expect(placed.scissor).toEqual([0, 0, 1280, 960]);
  });

  it('survives a stamp into a texture, which measures the real buffer again', () => {
    const { game, renderer, placed } = fakeGame();
    setCanvasDensity(game, 2);
    renderer.resetViewport();
    expect(renderer.drawingBufferHeight).toBe(480);
    expect(placed.viewport).toEqual([0, 0, 1280, 960]);
  });

  it('copies a stamp at the texture’s own size, though its viewport is asked for first', () => {
    const { game, gl, renderer, placed } = fakeGame();
    setCanvasDensity(game, 2);
    const danger = {};
    renderer.glFramebufferWrappers.push({
      webGLFramebuffer: danger,
      renderTexture: { width: 520, height: 328 },
    });
    // UtilityPipeline.blitFrame: the viewport, then the texture it is for.
    gl.viewport(0, 0, 520, 328);
    gl.bindFramebuffer(1, danger);
    expect(placed.viewport).toEqual([0, 0, 520, 328]);
    gl.bindFramebuffer(1, null);
    renderer.resetViewport();
    expect(placed.viewport).toEqual([0, 0, 1280, 960]);
  });

  it('fills the buffer standing in for the screen with the viewport the screen had', () => {
    const { game, gl, renderer, placed } = fakeGame();
    setCanvasDensity(game, 2);
    const graded = {};
    renderer.glFramebufferWrappers.push({
      webGLFramebuffer: graded,
      renderTexture: { width: 1280, height: 960 },
    });
    gl.viewport(0, 0, 640, 480);
    gl.bindFramebuffer(1, graded); // RenderTarget.bind() asks for no viewport of its own
    expect(placed.viewport).toEqual([0, 0, 1280, 960]);
  });

  it('touches nothing without WebGL', () => {
    const { game, canvas, scene } = fakeGame({ webgl: false });
    expect(setCanvasDensity(game, 2)).toBe(1);
    followCanvasDensity(scene).destroy();
    expect([canvas.width, canvasDensity(game)]).toEqual([640, 1]);
  });
});

describe('a battle at the screen’s resolution', () => {
  it('follows a turned phone, and gives the canvas back at the end', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const { game, scene, scale, canvas, renderer, placed } = fakeGame();
    scale.displaySize.width = 390;
    const battle = followCanvasDensity(scene);
    expect(canvas.width).toBe(780);
    // the page's own scaling of the canvas stays as it is: by whole pixels
    expect(canvas.style.imageRendering).toBe('pixelated');
    scale.setGameSize(766, 480, 622);
    expect([canvas.width, canvas.height]).toEqual([1244, 780]);
    expect(placed.viewport).toEqual([0, 0, 1244, 780]);
    expect(renderer.drawingBufferHeight).toBe(480);

    battle.destroy();
    expect([canvas.width, canvas.height, canvasDensity(game)]).toEqual([766, 480, 1]);
    expect(placed.viewport).toEqual([0, 0, 766, 480]);
    scale.setGameSize(640, 480, 390);
    expect(canvas.width).toBe(640);
  });

  it('keeps every text as sharp as the canvas, old and new, in a box or not', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const { scene, scale } = fakeGame();
    const boxed = text();
    const old = text();
    scene.children.list = [old, { type: 'Container', list: [boxed] }, { type: 'Image' }];
    const battle = followCanvasDensity(scene);
    const added = text(0);
    scene.events.emit('addedtoscene', added);
    expect([old, boxed, added].map((t) => t.style.resolution)).toEqual([2, 2, 2]);
    scene.children.list.push(added);
    scale.setGameSize(640, 480, 480);
    expect([old, boxed, added].map((t) => t.style.resolution)).toEqual([1.5, 1.5, 1.5]);
    battle.destroy();
  });

  it('stays at the layout’s size on a software renderer', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const { scene, canvas } = fakeGame({ gpu: 'ANGLE (Google, Vulkan 1.3 (SwiftShader Device))' });
    followCanvasDensity(scene);
    expect(canvas.width).toBe(640);
  });

  it('is off on a phone and on elsewhere until the player picks, for old saves too', () => {
    vi.stubGlobal('localStorage', createFakeStorage());
    const phone = { screen: { width: 844, height: 390 } };
    const tablet = { screen: { width: 1180, height: 820 } };
    const computer = { screen: { width: 1440, height: 900 } };
    const here = (env) => sharpBattlesOn(new SettingsManager(), env);
    expect([phone, tablet, computer].map(here)).toEqual([false, true, true]);
    // Saving some other setting on a computer never settles the choice for a phone.
    localStorage.setItem('emblem_rogue_settings', JSON.stringify({ musicVolume: 0.2 }));
    new SettingsManager().setMusicVolume(0.4);
    expect([phone, tablet, computer].map(here)).toEqual([false, true, true]);
    new SettingsManager().setSharpBattles(true);
    expect([phone, computer].map(here)).toEqual([true, true]);
    new SettingsManager().setSharpBattles(false);
    expect([phone, computer].map(here)).toEqual([false, false]);
  });

  it('is the player’s to turn on and off, at once, and low effects keep it off', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    vi.stubGlobal('localStorage', createFakeStorage());
    vi.stubGlobal('screen', { width: 390, height: 844 });
    const { scene, canvas } = fakeGame();
    const settings = new SettingsManager();
    scene.registry = { get: (key) => (key === 'settings' ? settings : null) };
    const battle = followCanvasDensity(scene);
    expect(canvas.width).toBe(640);
    settings.setSharpBattles(true);
    expect(canvas.width).toBe(1280);
    settings.setSharpBattles(false);
    expect(canvas.width).toBe(640);
    settings.setSharpBattles(true);
    expect(canvas.width).toBe(1280);
    settings.setEffectsQuality('low');
    expect(canvas.width).toBe(640);
    // A battle that is over listens no more: the next screen's canvas is its own.
    battle.destroy();
    settings.setEffectsQuality('high');
    expect(canvas.width).toBe(640);
  });
});
