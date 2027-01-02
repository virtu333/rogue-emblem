// HollowSunPicture — the prologue's ending as a living picture (docs/specs/prologue-chapter.md,
// "The hollow sun"): the view east from the quarry gate, under the ending's dialogue. The same
// painter shows the night before the banner (NightBeforePicture: a run's first scene,
// ui/RunOpening.js) and the Lieutenant watching from a ridge in Act I (WatchPicture,
// ui/MarchScenes.js). The painter is art/keyart/hollowSunEnding.js, the beats
// art/keyart/hollowSunBeats.js; loading, mounting and sounding are ui/LivingPicture.js.
//
// Presentation only: where one can't be shown its scene falls back to a drawn veil
// (CeremonyController.showVeil) or the map, and plays on.

import { HOLLOW_SUN_PLATES } from '../art/keyart/hollowSunPlates.js';
import { createHollowSunEnding, CAST } from '../art/keyart/hollowSunEnding.js';
import {
  BEATS,
  createBeatPlayer,
  createNightPlayer,
  createWatchPlayer,
} from '../art/keyart/hollowSunBeats.js';
import { getMusicLoop } from '../utils/musicConfig.js';
import { LivingPicture, loadPlate, prefetchPlates } from './LivingPicture.js';

export { indexPixels } from './LivingPicture.js';

const FOLDER = 'hollow-sun';
const LANDS = Object.freeze(['dawn', 'hollow', 'apart']);

/** The heroes of the picture who are in this army. */
const castOf = (army) => CAST.filter((name) => army.some((n) => String(n).toLowerCase() === name));

/** Fetch an army's plates into the browser's cache ahead of the ending; decodes nothing. */
export function prefetchHollowSunPlates(army = []) {
  prefetchPlates(FOLDER, [...LANDS, ...castOf(army), 'pale-man'], HOLLOW_SUN_PLATES.version);
}

/** Every plate this cast's picture needs, or a rejection. */
export async function loadHollowSunPlates(cast = CAST) {
  const info = HOLLOW_SUN_PLATES;
  const load = (name, plate) => loadPlate(FOLDER, name, info.version, plate);
  const figures = [...CAST.filter((name) => cast.includes(name)), 'pale-man'];
  const [lands, people] = await Promise.all([
    Promise.all(LANDS.map((name) => load(name, info.land[name]))),
    Promise.all(
      figures.map((name) => load(name, name === 'pale-man' ? info.pale : info.heroes[name])),
    ),
  ]);
  return {
    info,
    land: Object.fromEntries(LANDS.map((name, i) => [name, lands[i]])),
    figures: Object.fromEntries(figures.map((name, i) => [name, people[i]])),
  };
}

export class HollowSunPicture extends LivingPicture {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./CeremonyController.js').CeremonyController} ceremonies
   * @param {{ army: string[], music?: string }} o  the names in the army (who stands at the
   *   gate), and the ending's track, whose key its cues are decoded in ahead of time
   */
  constructor(scene, ceremonies, { army = [], music = null } = {}) {
    const cast = castOf(army);
    super(scene, ceremonies, {
      name: FOLDER,
      label: 'The Hollow Sun',
      plates: loadHollowSunPlates(cast),
      player: createBeatPlayer,
      paint: (box) => createHollowSunEnding({ ...box, cast }),
      cues: Object.values(BEATS).flatMap((beat) => (beat.cue ? [beat.cue[0]] : [])),
      tonic: getMusicLoop(music)?.tonic ?? null,
    });
    this.cast = cast;
  }
}

/** The same country by night, and a camp fire: Edric, Gaspar, and Sera who walks in. */
export class NightBeforePicture extends LivingPicture {
  constructor(scene, ceremonies) {
    const cast = ['gaspar', 'edric', 'sera'];
    super(scene, ceremonies, {
      name: 'night-before',
      label: 'The night before the banner',
      plates: loadHollowSunPlates(cast),
      player: createNightPlayer,
      paint: (box) => createHollowSunEnding({ ...box, cast }),
    });
  }
}

/** He watches them from a far ridge, under a whole sun. */
export class WatchPicture extends LivingPicture {
  constructor(scene, ceremonies) {
    super(scene, ceremonies, {
      name: 'watch',
      label: 'A pale man on a far ridge',
      plates: loadHollowSunPlates([]),
      player: createWatchPlayer,
      paint: (box) => createHollowSunEnding({ ...box, cast: [] }),
    });
  }
}
