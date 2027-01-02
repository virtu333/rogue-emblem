// FilmStage.js — the screen the last thread's scenes are shown on: one 480x270 picture scaled
// up over the whole game, under any dialogue (CeremonyController.showPicture), drawn by the
// shot it is given. A shot is { ms, paint(f, t, stage), focus, rest, sounds }:
//   paint   draws the whole picture `t` seconds into it
//   focus   the point of the picture a narrower screen keeps in view: [x, y], or of t
//   whole   never cropped but on an upright phone: black above and below, or beside
//   rest    the moment that stands for it under Reduce motion, in seconds
//   sounds  [[ms, sound effect, volume], …]
// A phone held upright shows a 256-pixel-wide part of it in the upper half, lines under it.
//
// Presentation only: where it can't be shown `open` resolves false and its scene goes on
// without it. Everything is timed on a clock that stands still while the page is hidden.

import { H, W } from '../../art/lastThread/pixelKit.js';
import { ForegroundClock } from '../../utils/foregroundClock.js';
import { reduceMotionOf } from '../../utils/motionRoot.js';
import { CeremonyController } from '../CeremonyController.js';
import { el } from '../ceremonyDom.js';
import { loadPlates } from './plates.js';
import './lastThread.css';

const FRAME_MS = 1000 / 30;
const UPRIGHT_W = 256;
/** Under Reduce motion a shot is one picture, seen for at most this long. */
const STILL_MS = 2200;
/** How long the black after the last picture waits for the next scene. */
const BLACK_MS = 9000;

/** The scene's own ceremony presenter, whichever scene it is. */
export function ceremoniesOf(scene) {
  if (typeof scene?._getCeremonies === 'function') return scene._getCeremonies();
  if (!scene._ceremonies || scene._ceremonies.destroyed)
    scene._ceremonies = new CeremonyController(scene);
  return scene._ceremonies;
}

/** Dialogue over whatever is up, in a battle or on the road. */
export async function tell(scene, entries) {
  if (!entries?.length || !scene) return;
  if (typeof scene._showStorySequence === 'function') {
    await scene._showStorySequence(entries, { cast: 'exact' });
    return;
  }
  if (!scene.dialogueOverlay) return;
  const was = scene._storyDialogueActive;
  scene._storyDialogueActive = true;
  try {
    await scene.dialogueOverlay.showSequence(entries, { cast: 'exact' });
  } finally {
    scene._storyDialogueActive = was;
  }
}

/** The part of the picture a box shows, and how large: { w, h, scale, upright }. */
export function viewFor(width, height, whole = false) {
  const aspect = width / Math.max(1, height);
  if (whole && aspect >= 1)
    return { w: W, h: H, scale: Math.min(width / W, height / H), upright: false };
  if (aspect < 1) {
    const scale = width / UPRIGHT_W;
    return { w: UPRIGHT_W, h: H, scale, upright: true };
  }
  if (aspect >= W / H) {
    const h = Math.max(200, Math.round(W / aspect));
    return { w: W, h, scale: Math.max(width / W, height / h), upright: false };
  }
  const w = Math.min(W, Math.round(H * aspect));
  return { w, h: H, scale: Math.max(width / w, height / H), upright: false };
}

export class FilmStage {
  /** `skip`: the SceneSkip of the scene that is on, which ends every wait here. */
  constructor(scene, { label = 'A scene', name = 'last', skip = null } = {}) {
    this.scene = scene;
    this.skip = skip;
    this.label = label;
    this.name = name;
    this.clock = new ForegroundClock();
    this.plates = {};
    this.shot = null;
    this.layer = null;
    this._began = 0;
    this._last = -Infinity;
    this._drops = new Set();
    this._onShutdown = () => this.destroy();
    scene?.events?.once?.('shutdown', this._onShutdown);
  }

  get live() {
    return !this.destroyed && Boolean(this.layer) && !ceremoniesOf(this.scene).destroyed;
  }

  get still() {
    return reduceMotionOf(this.scene?.registry?.get?.('settings'));
  }

  get audio() {
    return this.scene?.registry?.get?.('audio') || null;
  }

  async open(names) {
    try {
      this.plates = await loadPlates(names);
      if (this.destroyed || names.some((name) => !this.plates[name])) return false;
      this.layer = ceremoniesOf(this.scene).showPicture(this.name, this.label);
      if (!this.layer) return false;
      this.canvas = el('canvas', 'lt-film');
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      this.buffer = new ImageData(W, H);
      this.frame = new Uint32Array(this.buffer.data.buffer).fill(0xff000000);
      this.layer.stage.append(this.canvas);
      this.layer.stage.classList.add('re-keyart-ready');
      /** Where a scene puts words or buttons of its own. */
      this.over = el('div', 'lt-over');
      this.layer.root.append(this.over);
      this._fit();
      this._resize = new ResizeObserver(() => this._fit());
      this._resize.observe(this.layer.root);
      this._loop = requestAnimationFrame((now) => this._tick(now));
      return true;
    } catch {
      this.destroy();
      return false;
    }
  }

  /** More pictures for the shots to come; false when one of them can't be had. */
  async more(names) {
    const wanted = names.filter((name) => !this.plates[name]);
    Object.assign(this.plates, await loadPlates(wanted));
    return wanted.every((name) => this.plates[name]);
  }

  _fit() {
    const box = this.layer?.root?.getBoundingClientRect?.();
    if (!box?.width || !box.height) return;
    this.view = viewFor(box.width, box.height, this.shot?.whole);
    const { w, h, scale, upright } = this.view;
    this.canvas.width = w;
    this.canvas.height = h;
    const top = upright
      ? Math.max(0, (box.height - h * scale) * 0.24)
      : (box.height - h * scale) / 2;
    Object.assign(this.canvas.style, {
      width: `${w * scale}px`,
      height: `${h * scale}px`,
      left: `${(box.width - w * scale) / 2}px`,
      top: `${top}px`,
    });
    this.layer.root.classList.toggle('lt-upright', upright);
    this._last = -Infinity;
  }

  _tick(now) {
    if (this.destroyed) return;
    this._loop = requestAnimationFrame((next) => this._tick(next));
    if (now - this._last < FRAME_MS - 3) return;
    if (this.still && this._last > -Infinity && !this._stale) return;
    this._stale = false;
    this._last = now;
    this.draw();
  }

  /** Seconds into the shot that is on. */
  get t() {
    if (!this.shot) return 0;
    if (this.still) return this.shot.rest ?? (this.shot.ms || 0) / 1000;
    return (this.clock.now() - this._began) / 1000;
  }

  draw() {
    const { shot, view } = this;
    if (!view || !shot) return;
    const { t } = this;
    try {
      shot.paint(this.frame, t, this);
    } catch (err) {
      if (!this._warned) console.warn('[FilmStage] a shot could not be drawn:', err);
      this._warned = true;
    }
    const at = typeof shot.focus === 'function' ? shot.focus(t) : shot.focus;
    const [fx, fy] = at || [W / 2, H / 2];
    this.x = Math.round(Math.min(W - view.w, Math.max(0, fx - view.w / 2)));
    this.y = Math.round(Math.min(H - view.h, Math.max(0, fy - view.h / 2)));
    this.ctx.putImageData(this.buffer, -this.x, -this.y);
  }

  /** A point of the screen as a point of the picture. */
  toPicture(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect();
    return [
      this.x + (clientX - box.left) / this.view.scale,
      this.y + (clientY - box.top) / this.view.scale,
    ];
  }

  /** Put a shot on and leave it there. */
  show(shot) {
    this._quiet();
    const refit = Boolean(this.shot?.whole) !== Boolean(shot.whole);
    this.shot = shot;
    if (refit) this._fit();
    this._began = this.clock.now();
    this._stale = true;
    this._last = -Infinity;
    for (const [ms, sfx, volume = 1] of this.still ? [] : shot.sounds || [])
      this.at(ms, () => this.sfx(sfx, volume));
  }

  /** Do something later in this shot; forgotten when the shot is passed. */
  at(ms, run) {
    const drop = this.clock.at(ms, () => {
      this._drops.delete(drop);
      run();
    });
    this._drops.add(drop);
  }

  _quiet() {
    for (const drop of this._drops) drop();
    this._drops.clear();
  }

  sfx(name, volume = 1) {
    try {
      this.audio?.playSFX?.(name, volume, { overHush: true });
    } catch {
      /* sound is decoration */
    }
  }

  /** A shot seen through; a tap passes it. Resolves false when the stage is gone. */
  async run(shot, ms = shot.ms) {
    if (!this.live) return false;
    this.show(shot);
    await this.hold(ms);
    return this.live;
  }

  /** Time passing on the shot that is on; a tap passes it. `patient`: all of it, moving or not. */
  async hold(ms, { patient = false } = {}) {
    if (!this.live || this.skip?.skipped) return false;
    const wait = this.still && !patient ? Math.min(ms, STILL_MS) : ms;
    const held = this.layer.hold(wait, Promise.race([this.clock.wait(wait), this._passed()]));
    return (await held) !== 'skipped';
  }

  /** Settles when Skip is pressed; never, for a scene without one. */
  _passed() {
    return this.skip ? this.skip.pressed : new Promise(() => {});
  }

  /** Time passing that no tap shortens. */
  wait(ms) {
    if (this.skip?.skipped) return Promise.resolve();
    return Promise.race([this.clock.wait(this.still ? Math.min(ms, 400) : ms), this._passed()]);
  }

  /** The last picture goes to black and stays there, for whatever scene comes next. */
  blackOut() {
    const black = el('div', 'lt-black');
    this.layer?.root.append(black);
    // Should no scene come, the one under it must not stay hidden.
    this.at(BLACK_MS, () => void this.close(400));
    return this.clock.wait(this.still ? 0 : 900);
  }

  async close(ms = 600) {
    if (this.destroyed) return;
    this._quiet();
    try {
      await this.layer?.close?.(this.still ? 0 : ms);
    } finally {
      this.destroy();
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene?.events?.off?.('shutdown', this._onShutdown);
    this._quiet();
    cancelAnimationFrame(this._loop);
    this._resize?.disconnect();
    this.clock.destroy();
    this.layer?.destroy?.();
    this.layer = null;
    this.plates = {};
  }
}
