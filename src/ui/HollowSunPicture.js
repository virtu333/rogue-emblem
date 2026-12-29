// HollowSunPicture — the prologue's ending as a living picture (docs/specs/prologue-chapter.md,
// "The hollow sun"): the view east from the quarry gate, under the ending's dialogue. It loads
// the plates (assets/ui/moments/hollow-sun), mounts the painter (art/keyart/hollowSunEnding.js)
// on a ceremony layer and plays the beats the scenes name (art/keyart/hollowSunBeats.js) with
// their sound and haptics.
//
// Presentation only. If the plates can't be had in time, or anything here throws, the ending
// falls back to the drawn veil (CeremonyController.showVeil) and plays on.

import { HOLLOW_SUN_PLATES } from '../art/keyart/hollowSunPlates.js';
import { createHollowSunEnding, CAST } from '../art/keyart/hollowSunEnding.js';
import { BEATS, createBeatPlayer } from '../art/keyart/hollowSunBeats.js';
import { mountKeyArtBackdrop } from '../art/keyart/keyArtBackdrop.js';
import { makeCanvas } from '../art/keyart/plateKit.js';
import { getMusicLoop } from '../utils/musicConfig.js';
import { reduceMotionOf } from '../utils/motionRoot.js';
import { haptic } from '../utils/haptics.js';
import { playCue } from './ceremonyMusic.js';

/** How long the ending waits for its picture before it goes on with the plain veil. */
export const PICTURE_WAIT_MS = 2500;
/** The short side of the picture, in its own pixels: about 293 x 633 on an upright phone. */
const PICTURE_TARGET = 290;
const PICTURE_MAX = 684;

const LANDS = Object.freeze(['dawn', 'hollow', 'apart']);

function plateUrl(name) {
  let base = './';
  try {
    base = import.meta.env?.BASE_URL ?? './';
  } catch {
    /* the page's own folder */
  }
  const url = `${base}assets/ui/moments/hollow-sun/${name}.png?v=${HOLLOW_SUN_PLATES.version}`;
  try {
    return new URL(url, document.baseURI).href;
  } catch {
    return url;
  }
}

/**
 * Colors back to palette places: 0 clear, i + 1 the palette's color i. A browser that
 * smudges canvas reads (fingerprinting protection) lands on the nearest color instead.
 */
export function indexPixels(rgba, palette) {
  const colors = palette.map((hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  });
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

async function loadPlate(name, { w, h, palette }) {
  const img = new Image();
  img.src = plateUrl(name);
  await img.decode();
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const px = indexPixels(ctx.getImageData(0, 0, w, h).data, palette);
  canvas.width = canvas.height = 0;
  return { w, h, px };
}

/** The heroes of the picture who are in this army. */
const castOf = (army) => CAST.filter((name) => army.some((n) => String(n).toLowerCase() === name));

/** Fetch an army's plates into the browser's cache ahead of the ending; decodes nothing. */
export function prefetchHollowSunPlates(army = []) {
  for (const name of [...LANDS, ...castOf(army), 'pale-man']) new Image().src = plateUrl(name);
}

/** Every plate this cast's picture needs, or a rejection. */
export async function loadHollowSunPlates(cast = CAST) {
  const info = HOLLOW_SUN_PLATES;
  const figures = [...CAST.filter((name) => cast.includes(name)), 'pale-man'];
  const [lands, people] = await Promise.all([
    Promise.all(LANDS.map((name) => loadPlate(name, info.land[name]))),
    Promise.all(
      figures.map((name) => loadPlate(name, name === 'pale-man' ? info.pale : info.heroes[name])),
    ),
  ]);
  return {
    info,
    land: Object.fromEntries(LANDS.map((name, i) => [name, lands[i]])),
    figures: Object.fromEntries(figures.map((name, i) => [name, people[i]])),
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class HollowSunPicture {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./CeremonyController.js').CeremonyController} ceremonies
   * @param {{ army: string[], music?: string }} o  the names in the army (who stands at the
   *   gate), and the ending's track, whose key its cues are decoded in ahead of time
   */
  constructor(scene, ceremonies, { army = [], music = null } = {}) {
    this.scene = scene;
    this.ceremonies = ceremonies;
    this.cast = castOf(army);
    this.layer = null;
    this.backdrop = null;
    this._timers = new Set();
    this._loading = loadHollowSunPlates(this.cast).catch(() => null);
    this.player = createBeatPlayer({
      now: () => performance.now(),
      still: () => this.still(),
    });
    try {
      const cues = Object.values(BEATS).flatMap((beat) => (beat.cue ? [beat.cue[0]] : []));
      const audio = scene?.registry?.get?.('audio');
      audio?.preloadStingers?.(cues, getMusicLoop(music)?.tonic ?? null);
    } catch {
      /* the cue decodes as it is played */
    }
  }

  still() {
    return reduceMotionOf(this.scene?.registry?.get?.('settings'));
  }

  /** Put the picture up. Resolves to its layer, or null when it can't be shown. */
  async open() {
    if (this.layer) return this.layer;
    const plates = await Promise.race([this._loading, wait(PICTURE_WAIT_MS).then(() => null)]);
    if (!plates || this.destroyed || this.ceremonies?.destroyed) return null;
    try {
      const layer = this.ceremonies.showPicture('hollow-sun');
      if (!layer) return null;
      this.layer = layer;
      this.backdrop = mountKeyArtBackdrop(layer.stage, {
        fit: 'compose',
        target: PICTURE_TARGET,
        maxSide: PICTURE_MAX,
        fps: 30,
        reducedMotion: () => this.still(),
        createScene: ({ width, height, reducedMotion }) =>
          createHollowSunEnding({
            width,
            height,
            plates,
            reducedMotion,
            cast: this.cast,
            state: () => this.player.state(),
          }),
      });
      return layer;
    } catch {
      this.destroy();
      return null;
    }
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
      if (!ms || (await this.layer.hold(ms)) !== 'skipped') continue;
      this._clearTimers();
      this.player.finish();
      glancing = false;
    }
  }

  _sound(beat) {
    const quiet = this.still();
    const at = (ms, run) => {
      const timer = setTimeout(
        () => {
          this._timers.delete(timer);
          if (!this.destroyed) run();
        },
        quiet ? 0 : ms,
      );
      this._timers.add(timer);
    };
    if (beat.cue)
      at(beat.cue[1], () => void playCue(this.scene, beat.cue[0], { waitMs: 400, duck: 0.3 }));
    if (beat.sfx)
      at(beat.sfx[1], () => {
        try {
          this.scene?.registry?.get?.('audio')?.playSFX?.(beat.sfx[0]);
        } catch {
          /* sound is decoration */
        }
      });
    if (beat.buzz) at(beat.buzz[1], () => haptic(beat.buzz[0]));
  }

  _clearTimers() {
    for (const timer of this._timers) clearTimeout(timer);
    this._timers.clear();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this._clearTimers();
    this.backdrop?.destroy?.();
    this.layer?.destroy?.();
    this.backdrop = this.layer = this.scene = null;
  }
}
