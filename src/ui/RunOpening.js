// RunOpening — how a run opens on the route map: the seer's words, then the commander's, over
// the act's title card. A save's first run, and its second after a defeat, opens on the night
// before the banner instead (lines with `picture: 'night_before'` in dialogue.json
// `actTransitions.runStart`): the living picture of a camp fire over the fens, which is where
// the prologue's ending leads back to. Then the act card, with the commander's line. It is one
// conversation to the player: "Skip conversation" at the fire goes straight to the map.
//
// Plays once per run (the `runStart` dialogue mark, saved before the first line), and is
// presentation only: without the picture the lines are read over a dark sky.

import { adaptDialogueEntries } from '../engine/DialogueCast.js';
import { buildNarrativeContext, selectDialogueEntries } from '../engine/NarrativeDirector.js';
import { firstRunAfterPrologue, prologueJoinedKeys } from '../engine/Prologue.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { specialCharacterEntries } from '../engine/SpecialCharacterDialogue.js';
import { hasDOMHost } from '../utils/domUI.js';
import { CeremonyController } from './CeremonyController.js';
import { openPictureInTime } from './openPicture.js';

const NIGHT = 'night_before';
export const NIGHT_CAPTION = 'The night before the banner';
const CLOSE_MS = 700;

/** The lines of this run's start: `night` over the picture, `words` over the act card. */
export function runStartLines(scene) {
  const { runManager, gameData } = scene;
  const meta = scene.registry?.get?.('meta');
  const ctx = buildNarrativeContext({ meta, runManager });
  const lines = gameData?.dialogue?.actTransitions;
  // Two composed beats: the seer's words (they vary by how the last run ended), then the
  // commander's.
  const vision = selectDialogueEntries(lines?.runStart, ctx) || [];
  const voice = selectDialogueEntries(lines?.runStartCommander, ctx) || [];
  const veteran = runManager.roster?.find((unit) => unit.specialCharId);
  // A veteran the prologue already brought in (its joins, by the chapters this slot won) needs
  // no introduction in the first real run after it; every later run introduces him as before.
  const introduced = firstRunAfterPrologue(ctx)
    ? prologueJoinedKeys(gameData?.prologue, meta?.getPrologue?.()?.chaptersCompleted || [])
    : new Set();
  const intro =
    veteran && introduced.has(veteran.specialCharId)
      ? []
      : specialCharacterEntries(gameData, veteran, 'intro');
  // The night is where a road begins: a run opened further on (the review routes) has its card.
  const begun = runManager.actIndex > 0 || runManager.completedBattles > 0;
  if (begun || !vision.some((e) => e?.picture === NIGHT)) {
    const seer = vision.filter((e) => e?.picture !== NIGHT);
    return { night: [], words: [...seer, ...voice, ...intro] };
  }
  // Gaspar speaks at the fire only when he rides with this run.
  const lords = new Set((gameData?.lords || []).map((lord) => lord?.name));
  const here = new Set((runManager.roster || []).map((unit) => unit?.name));
  return {
    night: vision.filter((e) => lords.has(e?.speaker) || here.has(e?.speaker)),
    words: [...voice, ...intro],
  };
}

export class RunOpening {
  /**
   * @param {Phaser.Scene} scene  NodeMapScene
   * @param {() => boolean} live  whether this visit to the route map still goes on
   */
  constructor(scene, live) {
    this.scene = scene;
    this.live = live;
    this.dark = null;
  }

  /** This run's start has not been played. */
  get due() {
    const rm = this.scene.runManager;
    return Boolean(rm && !isPrologueRun(rm) && !rm.hasShownDialogue('runStart'));
  }

  get ceremonies() {
    return (this.scene._ceremonies ||= new CeremonyController(this.scene));
  }

  /** Called as the map is drawn: a run that opens on the night never shows the map first. */
  cover() {
    if (!this.due || !hasDOMHost() || !runStartLines(this.scene).night.length) return;
    this.dark = this.ceremonies.showVeil('night');
    // Nothing under it can be seen, so nothing under it can be tapped.
    this.dark?.root.classList.add('is-blocking');
  }

  /** Play the run's start, if it has not been. Resolves when the map may be used. */
  async play() {
    const { scene } = this;
    try {
      if (!this.due || !scene.dialogueOverlay || !this.live()) return;
      const { night, words } = runStartLines(scene);
      if (!night.length && !words.length) return;
      scene._storyDialogueActive = true;
      scene.runManager.markDialogueShown('runStart');
      // The commander's pool rotates by what this save has heard (NarrativeDirector).
      scene.registry
        .get('meta')
        ?.recordLinesPlayed?.([...night, ...words].map((e) => e?.lineKey).filter(Boolean));
      scene.persistRunSave();
      if (night.length) await this._playNight(night);
      const skipped = night.length > 0 && scene.dialogueOverlay.lastSequenceSkipped === true;
      if (this.live() && !skipped) await this._playTitle(words);
    } finally {
      if (this.live()) scene._storyDialogueActive = false;
      this.dark?.root.classList.remove('is-blocking'); // the map can be used as it appears
      if (this.live()) void this.dark?.close();
      else this.dark?.destroy();
      this.dark = null;
    }
  }

  _cast(entries) {
    return adaptDialogueEntries(entries, this.scene.runManager.getStartingLordNames?.());
  }

  async _playNight(night) {
    const { scene } = this;
    const caption = hasDOMHost() ? () => this.ceremonies.showCaption(NIGHT_CAPTION) : () => null;
    const picture = hasDOMHost()
      ? await openPictureInTime(
          () => import('./HollowSunPicture.js'),
          ({ NightBeforePicture }) =>
            this.live() ? new NightBeforePicture(scene, this.ceremonies) : null,
        )
      : null;
    if (!this.live()) return void picture?.destroy();
    const words = caption();
    try {
      await scene.dialogueOverlay.showSequence(this._cast(night), {
        category: 'runStart',
        key: NIGHT,
        beforeLine: (i) => (i === 0 ? picture?.play('arrive') : undefined),
      });
    } finally {
      words?.destroy();
      if (this.live()) await picture?.close(CLOSE_MS);
      else picture?.destroy();
    }
  }

  /** The run opens on its act title (once: after the run-start mark). */
  async _playTitle(words) {
    const { scene } = this;
    const card = hasDOMHost()
      ? this.ceremonies.showActCard({ actId: scene.runManager.currentAct, withLines: true })
      : null;
    this.dark?.destroy();
    this.dark = null;
    try {
      if (words.length)
        await scene.dialogueOverlay.showSequence(this._cast(words), {
          category: 'runStart',
          key: 'runStart',
        });
      // Lines read over the title already gave it its time (it fades out on its own); with
      // none, or a sequence skipped as seen, the title holds, skippable, on its own.
      if (!card || !this.live()) card?.destroy();
      else if (!words.length || scene.dialogueOverlay?.lastSequenceSkippedAsSeen)
        await card.finish();
      else void card.close();
    } catch (err) {
      card?.destroy();
      throw err;
    }
  }
}
