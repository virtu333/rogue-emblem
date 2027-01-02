// Ending.js — from the last blow to Fin (docs/specs/last-thread.md), one scene after another:
//   blow     the cloth comes down over it, on the map
//   give     the names, lent: the player taps the first
//   cloth    the cutscene in which it is woven shut
//   under    the lake comes into the hole, on the map
//   fate     the FALLEN screen, and the way past it
//   rescue   the cutscene under the water
//   dawn     the lake in the morning, and the last talk
//   fin      the last picture
// Each has its own Skip and is safe to miss: the win is saved before the first of them, and a
// scene that can't be shown is passed. A save that has seen it is asked first.

import { CLOTH_PLATES, CLOTH_SHOTS } from '../../art/lastThread/clothShots.js';
import {
  lakeAtDawn,
  lastPicture,
  RESCUE_PLATES,
  RESCUE_SHOTS,
  SHORE_PLATES,
} from '../../art/lastThread/shoreShots.js';
import { MenuSurface } from '../MenuSurface.js';
import { el } from '../ceremonyDom.js';
import { playCue } from '../ceremonyMusic.js';
import { safeBattlePresentation } from '../safeBattlePresentation.js';
import { BELL, ENDING } from './cues.js';
import { showLastFate } from './fateScreen.js';
import { FilmStage, tell } from './FilmStage.js';
import { entriesOf, runTokens } from './lines.js';
import { MapEnding } from './MapEnding.js';
import { loadShoreFigures } from './plates.js';
import { SceneSkip } from './SceneSkip.js';

export const ENDING_SCENES = Object.freeze(['blow', 'give', 'cloth', 'under', 'fate', 'rescue', 'dawn', 'fin']); // prettier-ignore
/** When each voice calls him, and where on the picture: [ms, left %, top %, size]. */
const CALLS = [[1500, 30, 20, 1], [2300, 62, 34, 0.9], [2800, 14, 46, 0.8], [3150, 70, 62, 1.1], [3450, 40, 74, 1.3]]; // prettier-ignore
const FIN_HOLD_MS = 90000;
/** The scenes that fill the page. */
const FILMS = new Set(['cloth', 'rescue', 'dawn', 'fin']);

/**
 * @param {object} battle  the LastThreadBattle it ends
 * @param {{ fallen: object, ally: object|null, seen: boolean, from?: string|null }} o
 */
export async function playLastThreadEnding(battle, { fallen, ally, seen = false, from = null }) {
  const ending = new Ending(battle, { fallen, ally });
  try {
    await ending.play({ seen, from });
  } finally {
    ending.map?.destroy();
  }
}

class Ending {
  constructor(battle, { fallen, ally }) {
    this.battle = battle;
    this.scene = battle.scene;
    this.words = battle.config.ending;
    this.stage = null;
    this.map =
      safeBattlePresentation(
        'the ending on the map',
        () =>
          new MapEnding(this.scene, {
            fallen,
            ally,
            say: (lines, skip) => battle._bubbles(lines, { skip, as: ally ? { Emrys: ally } : {} }),
          }),
        { scene: this.scene },
      ) || null;
  }

  get live() {
    return Boolean(this.battle.scene) && this.scene.scene?.isActive?.() !== false;
  }

  async play({ seen, from }) {
    const start = Math.max(0, ENDING_SCENES.indexOf(from));
    if (start > ENDING_SCENES.indexOf('cloth')) this.map?.empty();
    else if (start > 0) await this.map?.drop({ skipped: true, wait: () => Promise.resolve() });
    for (const name of ENDING_SCENES.slice(start)) {
      if (!this.live) return;
      if (name === 'give' && seen && !from && !(await this.askToWatch())) return;
      const skip =
        name === 'fate'
          ? null
          : new SceneSkip(this.scene, { frame: FILMS.has(name) ? 'screen' : 'map' });
      await safeBattlePresentation(`ending: ${name}`, () => this[name](skip), {
        scene: this.scene,
      });
      skip?.end();
    }
  }

  /** What a save that has seen it is asked, once the cloth is down. */
  askToWatch() {
    const { ask, watch, results } = this.words.again;
    return new Promise((resolve) => {
      const surface = new MenuSurface(this.scene, ask, () => {}, { modal: true });
      surface.root.classList.add('lt-again');
      surface.root.style.height = 'fit-content';
      surface.header.querySelector('button')?.remove();
      const done = (answer) => {
        this.scene.events?.off?.('shutdown', stop);
        surface.destroy();
        resolve(answer);
      };
      const stop = () => done(false);
      this.scene.events?.once?.('shutdown', stop);
      for (const [label, answer] of [
        [watch, true],
        [results, false],
      ]) {
        // prettier-ignore
        const button = el('button', `re-btn${answer ? ' re-btn--primary' : ''}`, label);
        button.type = 'button';
        button.addEventListener('click', () => done(answer));
        surface.body.append(button);
      }
      surface.focusContent();
    });
  }

  _music(key, fadeMs) {
    const audio = this.scene.registry.get('audio');
    audio?.handOffMusic?.(this.scene, this.scene); // what plays now fades under it, not cut
    void audio?.playMusic?.(key, this.scene, fadeMs);
  }

  _quiet(fadeMs) {
    this.scene.registry.get('audio')?.stopMusic?.(this.scene, fadeMs, true);
  }

  // ── On the map ─────────────────────────────────────────────────────────

  async blow(skip) {
    await this.map?.drop(skip);
    await this.map?.say([this.words.blow], skip);
  }

  /** The silence on the last blow is over: something is there to play under the names. */
  give(skip) {
    if (!skip.skipped) this._music(ENDING.names, 2500);
    return this.map?.give(this.words, skip);
  }

  async under(skip) {
    this.map?.empty();
    await this.map?.flood(this.words, skip);
  }

  fate() {
    return showLastFate(this.scene, this.words.fate);
  }

  // ── On the film stage ──────────────────────────────────────────────────

  async cloth(skip) {
    const stage = new FilmStage(this.scene, { label: 'The cloth', skip });
    if (!(await stage.open(CLOTH_PLATES))) return;
    this._music(ENDING.cloth, 1400);
    try {
      for (const shot of CLOTH_SHOTS) {
        if (skip.skipped) break;
        await stage.run(shot);
      }
    } finally {
      this.map?.empty();
      this._quiet(900);
      await stage.close(700);
    }
  }

  /** The rescue and the two pictures after it are one showing: the map never comes back. */
  async _shore(skip) {
    if (this.stage && !this.stage.destroyed) {
      this.stage.skip = skip;
      return this.stage;
    }
    const stage = new FilmStage(this.scene, { label: 'The shore', skip });
    const figures = loadShoreFigures();
    if (!(await stage.open([...RESCUE_PLATES, ...SHORE_PLATES]))) return null;
    Object.assign(stage.plates, await figures);
    return (this.stage = stage);
  }

  async rescue(skip) {
    const stage = await this._shore(skip);
    if (!stage) return;
    const [sinks, taken] = RESCUE_SHOTS;
    void playCue(this.scene, BELL.cue, { waitMs: 600, duck: 1, overHush: true });
    await stage.run(sinks);
    if (!skip.skipped) this._voices(stage);
    if (!skip.skipped) await stage.run(taken);
    stage.over.replaceChildren();
  }

  _voices(stage) {
    this.words.calls.forEach((call, i) => {
      const [ms, left, top, size] = CALLS[i % CALLS.length];
      stage.at(ms, () => {
        const voice = el('span', 'lt-call', call);
        voice.style.cssText = `left:${left}%;top:${top}%;--lt-call:${size}`;
        stage.over?.append(voice);
      });
    });
  }

  async dawn(skip) {
    const stage = await this._shore(skip);
    this._music(ENDING.shore, 1200);
    if (stage) {
      stage.show(lakeAtDawn);
      await skip.until(() => stage.wait(3600));
    }
    const lines = entriesOf(this.scene, this.words.dawn, { tokens: runTokens(this.scene) });
    if (skip.skipped) return;
    skip.stepAside();
    await tell(this.scene, lines);
  }

  async fin(skip) {
    const stage = await this._shore(skip);
    if (!stage) return;
    stage.show(lastPicture);
    const word = el('p', 'lt-fin', this.words.fin);
    await skip.until(() => stage.wait(3200));
    stage.over.append(word);
    await stage.hold(FIN_HOLD_MS, { patient: true });
    stage.blackOut();
  }
}
