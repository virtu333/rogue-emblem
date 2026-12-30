// LivingPicture — a picture that moves, over the whole screen and under any dialogue: the
// prologue's ending (ui/HollowSunPicture.js), the Lieutenant's mirrors and the eye below
// (ui/BossPictures.js). It fetches the pixel plates (assets/ui/moments/<name>), mounts the
// painter on a ceremony layer and plays the beats it is told to (art/keyart/pictureBeats.js)
// with their sound and haptics.
//
// Presentation only. A picture whose plates can't be had, or whose painter throws, is not shown
// (`open` resolves null) and its scene goes on without it; how long that may take is
// ui/openPicture.js. What moves, what sounds and how long a moment is held are all timed on one
// clock, which stands still while the page is hidden (utils/foregroundClock.js).

import { mountKeyArtBackdrop } from '../art/keyart/keyArtBackdrop.js';
import { makeCanvas } from '../art/keyart/plateKit.js';
import { rgbOf } from '../art/keyart/pixelColor.js';
import { reduceMotionOf } from '../utils/motionRoot.js';
import { haptic } from '../utils/haptics.js';
import { ForegroundClock } from '../utils/foregroundClock.js';
import { playCue } from './ceremonyMusic.js';

/** The picture's own pixels: about 290 on its short side, 293 x 633 on an upright phone. */
export const PICTURE_FRAME = Object.freeze({ target: 290, maxSide: 684 });

/** Where a plate is served: `folder` under assets/ui/moments, `version` its cache key. */
export function plateUrl(folder, name, version) {
  let base = './';
  try {
    base = import.meta.env?.BASE_URL ?? './';
  } catch {
    /* the page's own folder */
  }
  const url = `${base}assets/ui/moments/${folder}/${name}.png?v=${version}`;
  try {
    return new URL(url, document.baseURI).href;
  } catch {
    return url;
  }
}

/** Fetch plates into the browser's cache ahead of time; decodes nothing. */
export function prefetchPlates(folder, names, version) {
  for (const name of names) new Image().src = plateUrl(folder, name, version);
}

/**
 * Colors back to palette places: 0 clear, i + 1 the palette's color i. A browser that
 * smudges canvas reads (fingerprinting protection) lands on the nearest color instead.
 */
export function indexPixels(rgba, palette) {
  const colors = palette.map(rgbOf);
  const place = new Map(colors.map(([r, g, b], i) => [(r << 16) | (g << 8) | b, i + 1]));
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, p = 0; p < out.length; i += 4, p++) {
    if (rgba[i + 3] < 128) continue;
    const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    let at = place.get(key);
    if (at === undefined) {
      let best = Infinity;
      colors.forEach(([r, g, b], c) => {
        const d = (r - rgba[i]) ** 2 + (g - rgba[i + 1]) ** 2 + (b - rgba[i + 2]) ** 2;
        if (d < best) {
          best = d;
          at = c + 1;
        }
      });
      place.set(key, at);
    }
    out[p] = at;
  }
  return out;
}

/** One plate as { w, h, px }, px its palette places; rejects when it can't be had. */
export async function loadPlate(folder, name, version, { w, h, palette }) {
  const img = new Image();
  img.src = plateUrl(folder, name, version);
  await img.decode();
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const px = indexPixels(ctx.getImageData(0, 0, w, h).data, palette);
  canvas.width = canvas.height = 0;
  return { w, h, px };
}

/** What a beat sounds: [name, ms], or a list of them. */
const each = (what) => (!what ? [] : Array.isArray(what[0]) ? what : [what]);

export class LivingPicture {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./CeremonyController.js').CeremonyController} ceremonies
   * @param {object} o
   * @param {string} o.name   its layer's class
   * @param {string} o.label  what a screen reader calls a wordless moment
   * @param {Promise<object>} o.plates
   * @param {(clock: { now: () => number, still: () => boolean }) => object} o.player  makes
   *   its createPicturePlayer
   * @param {(box: { width: number, height: number, plates: object, state: () => object,
   *   reducedMotion: boolean }) => object} o.paint  makes the painter for a box
   * @param {string[]} [o.cues]  the cues its beats play, decoded ahead of time
   * @param {string|null} [o.tonic]  the key of the track they play over
   */
  constructor(scene, ceremonies, { name, label, plates, player, paint, cues = [], tonic = null }) {
    this.scene = scene;
    this.ceremonies = ceremonies;
    this.name = name;
    this.label = label;
    this.clock = new ForegroundClock();
    this.player = player({ now: () => this.clock.now(), still: () => this.still() });
    this.paint = paint;
    this.layer = null;
    this.backdrop = null;
    /** Whether what is on the screen is the picture: its last frame was drawn. */
    this.painted = false;
    /** More plates are on their way, so a painter that can't work yet may still. */
    this._morePlates = false;
    this._firstFrame = new Promise((resolve) => (this._settleFirstFrame = resolve));
    this._timers = new Set();
    this._loading = Promise.resolve(plates).catch(() => null);
    // A scene that is left takes its picture with it, whatever was waiting on it.
    this._onShutdown = () => this.destroy();
    scene?.events?.once?.('shutdown', this._onShutdown);
    try {
      if (cues.length) scene?.registry?.get?.('audio')?.preloadStingers?.(cues, tonic);
    } catch {
      /* the cue decodes as it is played */
    }
  }

  still() {
    return reduceMotionOf(this.scene?.registry?.get?.('settings'));
  }

  /** The backdrop drew a frame, or could not. */
  _onPaint(ok) {
    this.painted = ok;
    this._paintFailed = !ok;
    if (ok || !this._morePlates) this._settleFirstFrame(ok);
  }

  /**
   * Put the picture up. Resolves to its layer once its first frame is drawn, or to null when it
   * can't be shown (then nothing of it is left).
   */
  async open() {
    if (this.layer) return this.layer;
    const plates = await this._loading;
    if (!plates || this.destroyed || this.ceremonies?.destroyed) return null;
    try {
      const layer = this.ceremonies.showPicture(this.name, this.label);
      if (!layer) return null;
      this.layer = layer;
      this.backdrop = mountKeyArtBackdrop(layer.stage, {
        fit: 'compose',
        ...PICTURE_FRAME,
        fps: 30,
        reducedMotion: () => this.still(),
        onPaint: (ok) => this._onPaint(ok),
        createScene: ({ width, height, reducedMotion }) =>
          this.paint({ width, height, reducedMotion, plates, state: () => this.player.state() }),
      });
      if (await this._firstFrame) return layer;
    } catch {
      /* not shown */
    }
    this.destroy();
    return null;
  }

  /**
   * Play a line's beats: a name, several in order, or nothing. Resolves once the dialogue
   * may show its line: at once, or after a wordless beat has been seen (a tap moves on).
   * `alone`: no lines are coming, so each beat is shown for a moment (its `glance`); one
   * tap passes them all, up to the next wordless one.
   */
  async play(beats, { alone = false } = {}) {
    let glancing = alone;
    for (const name of [beats].flat()) {
      if (!name || !this.layer || this.destroyed) continue;
      const beat = this.player.play(name);
      if (!beat) continue;
      this._sound(beat);
      if (this.still()) this.backdrop?.refreshMotion?.();
      const ms = beat.hold ? (this.still() ? beat.still : beat.hold) : glancing ? beat.glance : 0;
      if (!ms || (await this.layer.hold(ms, this.clock.wait(ms))) !== 'skipped') continue;
      this._clearTimers();
      this.player.finish();
      glancing = false;
    }
  }

  _sound(beat) {
    const quiet = this.still();
    const at = (ms, run) => {
      const drop = this.clock.at(quiet ? 0 : ms, () => {
        this._timers.delete(drop);
        run();
      });
      this._timers.add(drop);
    };
    for (const [cue, ms] of each(beat.cue))
      at(ms, () => void playCue(this.scene, cue, { waitMs: 400, duck: 0.3 }));
    // Under Reduce motion a beat is one picture, so it is one sound: its loudest is its last.
    const sounds = each(beat.sfx);
    for (const [sfx, ms] of quiet ? sounds.slice(-1) : sounds)
      at(ms, () => {
        try {
          this.scene?.registry?.get?.('audio')?.playSFX?.(sfx);
        } catch {
          /* sound is decoration */
        }
      });
    const buzzes = each(beat.buzz);
    for (const [kind, ms] of quiet ? buzzes.slice(-1) : buzzes) at(ms, () => haptic(kind));
  }

  _clearTimers() {
    for (const drop of this._timers) drop();
    this._timers.clear();
  }

  /** Fade it out over what is under it, then take it down. */
  async close(ms = 0) {
    if (this.destroyed) return;
    this._clearTimers();
    try {
      await this.layer?.close?.(this.still() ? 0 : ms);
    } finally {
      this.destroy();
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene?.events?.off?.('shutdown', this._onShutdown);
    this._clearTimers();
    this.clock.destroy();
    this._settleFirstFrame(false);
    this.backdrop?.destroy?.();
    this.layer?.destroy?.();
    this.backdrop = this.layer = this.scene = null;
  }
}
