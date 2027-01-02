// PrologueEnding — how the prologue run ends (docs/specs/prologue-chapter.md §5 beats
// 7-8, §9): the ending's scenes (data: `prologue.ending`, lines from dialogue.json
// `prologue.<scene.dialogue>`), the slot's record (meta.completePrologue: state
// 'complete', the Home Base grant paid once), the device's lesson record, the run save
// cleared, then the first run, which opens on the night Sera goes back to
// (ui/RunOpening.js). Home Base opens after that run. Reached from the last chapter's
// victory (battle or, after a reload, the route map) and from "Skip the rest of the
// prologue" (either scene).
//
// The scenes (presentation only, every piece optional): the music turns to
// `ending.music`, and a living picture goes up for as long as the ending lasts
// (ui/HollowSunPicture: the view east from the gate, this army from behind). Each scene
// may play the picture's `beats` (one entry per line, shown as that line comes; some hold
// the picture alone for a few seconds first) and one `after` its lines, say when it is
// (`caption`, counted from the gate, so only after a win), hold a title card
// over its lines (`card: 'complete'`: PROLOGUE COMPLETE, the win said before the world
// breaks), leave the run end's card up as THE THREAD BREAKS (`veil: 'thread'`) and sound a
// ceremony cue (`cue`, in the key of the track). Where the picture can't be shown, a scene
// with beats falls back to its own `cue`, `shake` and the drawn `veil: 'hollow_sun'`. A
// `won` scene plays only when the last chapter was won, never after a skip, and a line
// may be for one of the two alone (`won: true` or `false`). The picture stays up until the
// route map has the screen.
//
// Order: presentation first, then the one meta write, then the save is cleared. A
// refresh during the lines leaves the run save in place, so the route map reaches
// this ending again; a refresh after the meta write finds the grant paid and only
// clears the save. A meta write that fails keeps the run save (the ending retries
// from the route map) and says so.

import { hasDOMHost } from '../utils/domUI.js';
import { showImportantHint, showMinorHint } from './HintDisplay.js';
import { prologueCompleteCard, prologueThreadCard } from '../data/prologueContent.js';
import { prologueFinalNodeId } from '../engine/Prologue.js';
import { CeremonyController } from './CeremonyController.js';
import { playCue } from './ceremonyMusic.js';
import { openPictureInTime } from './openPicture.js';
import { prologueSpeakerPortrait } from './PrologueArrival.js';
import { recordTaughtLessons } from './prologueLessons.js';
import { clearSavedRun } from '../engine/RunManager.js';
import { SAVE_SUPERSEDED, refuseSupersededRun } from '../engine/RunSaveOwnership.js';
import { deleteRunSave } from '../cloud/CloudSync.js';
import { transitionToScene, TRANSITION_REASONS } from '../utils/SceneRouter.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { startFirstRunFastPath } from '../utils/firstRunFastPath.js';

/** The chapters the run won, by chapter id (from its node map). */
export function prologueChaptersWon(runManager) {
  const nodes = Array.isArray(runManager?.nodeMap?.nodes) ? runManager.nodeMap.nodes : [];
  return nodes
    .filter((n) => n?.completed && typeof n.battleParams?.prologueChapter === 'string')
    .map((n) => n.battleParams.prologueChapter);
}

/**
 * The prologue was won, not skipped: the last chapter's node is complete (its victory
 * committed through completeBattle before the ending).
 */
export function prologueWasWon(runManager, prologue) {
  const id = prologueFinalNodeId(prologue);
  const nodes = Array.isArray(runManager?.nodeMap?.nodes) ? runManager.nodeMap.nodes : [];
  return Boolean(id && nodes.find((n) => n?.id === id)?.completed);
}

/**
 * Commit the prologue's end on the slot: meta state and grant (once), the device's
 * lesson record, and the run save cleared. Pure of presentation; returns what
 * happened. `taught` / `practised`: the live chapter's ledgers, if any.
 */
export function commitPrologueEnd(
  scene,
  { taught = [], practised = [], chaptersWon = null, slot: slotArg } = {},
) {
  // Never an optional call in a default parameter: the build's lowering of one (for
  // Chrome 87) leaked a temporary and threw `o is not defined` here (eslint.config.js).
  const slot = slotArg === undefined ? scene.registry?.get?.('activeSlot') : slotArg;
  const rm = scene.runManager;
  const meta = scene.registry?.get?.('meta');
  const prologue = scene.gameData?.prologue;
  const grant = prologue?.grant || { valor: 0, supply: 0 };
  if (refuseSupersededRun(rm)) return { ok: false, reason: SAVE_SUPERSEDED };
  // The device's lesson record is optional onboarding state (it never throws).
  recordTaughtLessons(taught);
  let paid = false;
  if (meta?.completePrologue) {
    let result;
    try {
      result = meta.completePrologue({
        grant,
        chaptersCompleted: chaptersWon || prologueChaptersWon(rm),
        practised,
      });
    } catch {
      // A write that threw (not merely refused) paid nothing: completePrologue
      // rolls its memory back before a save, so the retry pays, never twice.
      result = { ok: false, paid: false };
    }
    if (!result?.ok) return { ok: false, reason: 'meta_write_failed' };
    paid = result.paid;
  }
  if (Number.isInteger(slot)) {
    const cloud = scene.registry?.get?.('cloud');
    clearSavedRun(
      cloud
        ? (resolvedSlot, abandonedRun) => deleteRunSave(cloud.userId, resolvedSlot, abandonedRun)
        : null,
      slot,
      { runManager: rm },
    );
  }
  return { ok: true, paid, grant };
}

/**
 * Play the ending, commit it, and begin the first run.
 * Resolves true once the transition started. Both the battle scene and the route
 * map call it; whichever is current.
 * @param {Phaser.Scene} scene - BattleScene or NodeMapScene of a prologue run
 * @param {{ taught?: Iterable<string>, practised?: Iterable<string> }} [ledgers]
 */
export function finishPrologue(scene, ledgers = {}) {
  if (!isPrologueRun(scene.runManager)) return Promise.resolve(false);
  // One at a time: a second call while the ending plays (a double tap) joins it instead of starting another ending and commit.
  if (scene._prologueFinishing) return scene._prologueFinishing;
  const finishing = runFinishPrologue(scene, ledgers).finally(() => {
    if (scene._prologueFinishing === finishing) scene._prologueFinishing = null;
  });
  scene._prologueFinishing = finishing;
  return finishing;
}

async function runFinishPrologue(scene, { taught = [], practised = [], onCommitFailed = null }) {
  // The ending plays once per run (the scene object outlives it): a retry (a failed meta write, a transition that
  // didn't start) only commits and leaves again.
  let drop = null;
  try {
    if (scene._prologueEndingPresented !== scene.runManager) {
      drop = await presentPrologueEnding(scene);
      if (scene.sys?.isActive?.() === false) return false;
      scene._prologueEndingPresented = scene.runManager;
    }
    return await commitAndLeavePrologue(scene, { taught, practised, onCommitFailed });
  } finally {
    // Its last picture goes with the scene: still here, the first run didn't open.
    drop?.();
  }
}

/**
 * The ending's scenes as data: `ending.scenes`, or a lone `ending.dialogue` key (the
 * Phase 2 shape) as one scene. Entries without lines, a cue, a veil or a shake drop.
 */
export function prologueEndingScenes(prologue) {
  const ending = prologue?.ending;
  if (!ending || typeof ending !== 'object') return [];
  const raw = Array.isArray(ending.scenes)
    ? ending.scenes
    : typeof ending.dialogue === 'string'
      ? [{ dialogue: ending.dialogue }]
      : [];
  return raw
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({
      dialogue: typeof s.dialogue === 'string' ? s.dialogue : null,
      cue: typeof s.cue === 'string' ? s.cue : null,
      shake: s.shake === true,
      veil: typeof s.veil === 'string' ? s.veil : null,
      card: typeof s.card === 'string' ? s.card : null,
      won: s.won === true,
      caption: typeof s.caption === 'string' ? s.caption : null,
      beats: Array.isArray(s.beats) ? s.beats : null,
      after: typeof s.after === 'string' ? s.after : null,
    }))
    .filter((s) => s.dialogue || s.cue || s.shake || s.veil || s.card);
}

/**
 * The lines of one ending scene that this army can speak. The ending also plays after a
 * skip, before the army met everyone: a speaker of the ending's cast (everyone who
 * speaks in any of its scenes) who is not in the army speaks as `unmet` when the line
 * allows it (Sera, a voice not yet met: '???') and is otherwise left out, and a line
 * that names a cast member not in the army is left out. A `guest` (a traveler who comes to
 * the gate) is in no army and always speaks.
 * @param {Array<{speaker, line, unmet?, won?, guest?}>} entries
 * @param {Iterable<string>} army - the names in the army
 * @param {Iterable<string>} cast - every named speaker of the ending
 * @param {{ won?: boolean }} [options] - the prologue was won: a line with `won` is for one
 *   of the two endings alone
 */
export function endingLinesFor(entries, army, cast, { won = false } = {}) {
  const inArmy = new Set(army);
  const named = [...new Set(cast)].filter((name) => name && name !== '???');
  const out = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || typeof entry.line !== 'string') continue;
    if (typeof entry.won === 'boolean' && entry.won !== won) continue;
    let speaker = entry.speaker || null;
    if (speaker && named.includes(speaker) && !inArmy.has(speaker)) {
      if (typeof entry.unmet !== 'string' || !entry.unmet) continue;
      speaker = entry.unmet;
    }
    const strangers = named.filter((name) => name !== entry.speaker && !inArmy.has(name));
    if (strangers.some((name) => new RegExp(`\\b${name}\\b`).test(entry.line))) continue;
    out.push({ speaker, line: entry.line });
  }
  return out;
}

/**
 * A scene as this army plays it: its lines, each with the picture's beats that lead to it.
 * A line left out leaves its beats to the next one (the ground shakes whoever is there to
 * say so); `rest` are those after the last line.
 */
export function endingScript(ending, entries, army, cast, options) {
  const lines = [];
  let rest = [];
  (Array.isArray(entries) ? entries : []).forEach((entry, i) => {
    rest.push(...[ending.beats?.[i]].flat().filter(Boolean));
    const [line] = endingLinesFor([entry], army, cast, options);
    if (!line) return;
    lines.push({ ...line, beats: rest });
    rest = [];
  });
  return { lines, rest };
}

/** Every named speaker of the ending's scenes (the cast endingLinesFor checks). */
function endingCast(scene, scenes) {
  const lines = scene.gameData?.dialogue?.prologue || {};
  return scenes.flatMap((s) => (Array.isArray(lines[s.dialogue]) ? lines[s.dialogue] : []).map((e) => (e?.guest ? null : e?.speaker))); // prettier-ignore
}

/** One scene: cue, card, veil, its lines with the picture's beats. A veil it leaves up stays. */
async function playEndingScene(
  scene,
  ending,
  ceremonies,
  cast,
  { won = false, chapters = 0, picture = null } = {},
) {
  const live = () => scene.sys?.isActive?.() !== false;
  // The picture's beats carry their own sound and shaking.
  const painted = Boolean(picture?.painted && ending.beats);
  if (ending.cue && !painted) void playCue(scene, ending.cue, { waitMs: 400, duck: 0.35 });
  if (ending.shake && !painted) scene.shakeScreen?.('crash');
  // A title card held over this scene's lines, then gone before the next scene.
  let card = null;
  if (ending.card === 'complete' && ceremonies) {
    try {
      card = ceremonies.showRunEnd({}, { withLines: true, content: prologueCompleteCard({ chapters }) }); // prettier-ignore
    } catch {
      card = null;
    }
  }
  let veil = null;
  if (ending.veil && ceremonies && !(painted && ending.veil === 'hollow_sun')) {
    try {
      veil =
        ending.veil === 'thread'
          ? ceremonies.showRunEnd({}, { withLines: true, content: prologueThreadCard({ won }) })
          : ceremonies.showVeil(ending.veil);
    } catch {
      veil = null;
    }
  }
  const { lines, rest } = endingScript(
    ending,
    ending.dialogue ? scene.gameData?.dialogue?.prologue?.[ending.dialogue] : null,
    armyNames(scene),
    cast,
    { won },
  );
  let shown = 0; // lines whose beats have played
  // The day it is, once the nights on the way there have passed.
  let caption = null;
  const showDay = () => {
    if (won && ending.caption) caption ??= ceremonies?.showCaption(ending.caption) ?? null;
  };
  if (!painted) showDay();
  if (live() && lines.length && scene.dialogueOverlay?.showSequence) {
    scene._storyDialogueActive = true;
    const options = { category: 'prologue', key: ending.dialogue };
    if (painted)
      options.beforeLine = async (i) => {
        shown = i + 1;
        await picture.play(lines[i].beats);
        if (live()) showDay();
      };
    try {
      await scene.dialogueOverlay.showSequence(
        lines.map((e) => ({
          speaker: e.speaker,
          line: e.line,
          portrait: prologueSpeakerPortrait(scene, e.speaker),
        })),
        options,
      );
    } catch {
      /* a line is presentation: the ending goes on without it */
    } finally {
      scene._storyDialogueActive = false;
    }
  }
  if (painted && live()) {
    // What the lines didn't get to: they were skipped, seen before, or nobody is there to
    // say them. With no line shown at all the picture tells it alone, a moment for each.
    const left = [...lines.slice(shown).flatMap((e) => e.beats), ...rest];
    await picture.play(left, { alone: shown === 0 });
    void caption?.close();
    caption = null;
    if (ending.after && live()) {
      await veil?.close?.();
      await picture.play(ending.after);
    }
  }
  void caption?.close();
  if (card) {
    try {
      // The rest of its reading window (skippable), then it leaves.
      if (live()) await card.finish?.();
      else card.destroy?.();
    } catch {
      /* presentation only */
    }
  }
}

const armyNames = (scene) => (scene.runManager?.roster || []).map((u) => u?.name);

/** The last chapter is won: fetch the ending's picture while its loot is chosen. */
export function warmEndingPicture(scene) {
  if (!hasDOMHost()) return;
  if (!prologueEndingScenes(scene.gameData?.prologue).some((s) => s.beats)) return;
  import('./HollowSunPicture.js')
    .then((m) => m.prefetchHollowSunPlates(armyNames(scene)))
    .catch(() => {});
}

/** The living picture under the scenes that play beats, or null when it can't be shown. */
function openEndingPicture(scene, scenes, ceremonies, music) {
  if (!ceremonies || !scenes.some((s) => s.beats)) return null;
  // Presentation only: without it the drawn veil stands in.
  return openPictureInTime(
    () => import('./HollowSunPicture.js'),
    ({ HollowSunPicture }) =>
      new HollowSunPicture(scene, ceremonies, { army: armyNames(scene), music }),
  );
}

/**
 * The ending's scenes (presentation only, never a write). Resolves to what takes their last
 * picture down: it stays up while the first run opens.
 */
export async function presentPrologueEnding(scene) {
  const prologue = scene.gameData?.prologue;
  const live = () => scene.sys?.isActive?.() !== false;
  const music = prologue?.ending?.music;
  const audio = scene.registry?.get?.('audio');
  if (music && audio?.playMusic) {
    try {
      void audio.playMusic(music, scene, 1200);
    } catch {
      /* sound is decoration */
    }
  }
  const ceremonies =
    hasDOMHost() && CeremonyController.available() ? new CeremonyController(scene) : null;
  let picture = null;
  const drop = () => {
    picture?.destroy();
    ceremonies?.destroy();
  };
  try {
    // A skip plays the ending too: then its won-only scenes stay out, and the cards
    // say only that the world broke.
    const won = prologueWasWon(scene.runManager, prologue);
    const chapters = prologueChaptersWon(scene.runManager).length;
    const scenes = prologueEndingScenes(prologue).filter((s) => won || !s.won);
    const cast = endingCast(scene, scenes);
    picture = await openEndingPicture(scene, scenes, ceremonies, music);
    for (const ending of scenes) {
      if (!live()) break;
      await playEndingScene(scene, ending, ceremonies, cast, { won, chapters, picture });
    }
  } catch (err) {
    drop();
    throw err;
  }
  return drop;
}

/** The commit (meta, lessons, save cleared) and the first run. Resolves true once it started. */
export async function commitAndLeavePrologue(
  scene,
  { taught = [], practised = [], onCommitFailed = null } = {},
) {
  if (!isPrologueRun(scene.runManager) || scene.sys?.isActive?.() === false) return false;
  // A commit that throws is a failed commit: the caller offers its retry, never a crash
  // (the meta write pays once, so the retry pays nothing twice).
  let committed;
  try {
    committed = commitPrologueEnd(scene, { taught: [...taught], practised: [...practised] });
  } catch (err) {
    console.error('[PrologueEnding] commit failed', err);
    committed = { ok: false, reason: 'commit_threw' };
  }
  if (!committed.ok) {
    if (typeof onCommitFailed === 'function') onCommitFailed(committed);
    else
      void showMinorHint(scene, 'Save failed — storage may be unavailable. The ending will retry.');
    return false;
  }
  const audio = scene.registry?.get?.('audio');
  if (audio) audio.stopMusic(scene, 0);
  // The grant is paid and the save cleared: a first run that fails to open is retried
  // by the caller (the same commit pays nothing the second time) and never thrown. No
  // film comes between: the run opens on the night the ending leads back to.
  try {
    return (
      (await startFirstRunFastPath(scene, {
        gameData: scene.gameData,
        slot: scene.registry?.get?.('activeSlot'),
        film: false,
      })) === true
    );
  } catch (err) {
    console.error('[PrologueEnding] the first run did not open', err);
    return false;
  }
}

/** The copy when the first run would not open after the ending (the prologue is saved as finished). */
export const PROLOGUE_LEAVE_FAILED =
  "Your first run didn't open. The prologue is saved as finished: Retry, or return to the title and open your save there.";

/**
 * The ending was committed but the first run did not open: Retry (runs `retry`) or Title.
 * Never the run's victory recovery (the prologue never opens Run Complete).
 */
export async function offerPrologueLeaveRetry(scene, retry) {
  if (scene.sys?.isActive?.() === false) return false;
  if (!hasDOMHost()) {
    void showMinorHint(scene, PROLOGUE_LEAVE_FAILED);
    return false;
  }
  let choice;
  try {
    choice = await showImportantHint(scene, PROLOGUE_LEAVE_FAILED, {
      actions: [
        { label: 'Retry', value: 'retry', primary: true },
        { label: 'Title', value: 'title' },
      ],
    });
  } catch {
    return false;
  }
  if (choice === 'retry' && typeof retry === 'function') return retry();
  if (choice === 'title')
    return (
      (await transitionToScene(
        scene,
        'Title',
        { gameData: scene.gameData },
        { reason: TRANSITION_REASONS.CONTINUE, retryBlocked: true },
      )) === true
    );
  return false;
}

/** The copy a failed skip shows, with its real retry (PrologueController, NodeMapScene). */
export const PROLOGUE_SKIP_FAILED =
  'The prologue could not be saved as finished: device storage may be full or unavailable. Retry, or keep playing and skip again later.';

/**
 * A skip whose save failed: offer Retry (runs `retry`) or Keep playing. Resolves with
 * what the retry resolved, or false.
 */
export async function offerSkipRetry(scene, retry) {
  if (scene.sys?.isActive?.() === false) return false;
  if (!hasDOMHost()) {
    void showMinorHint(scene, PROLOGUE_SKIP_FAILED);
    return false;
  }
  let choice;
  try {
    choice = await showImportantHint(scene, PROLOGUE_SKIP_FAILED, {
      actions: [
        { label: 'Retry', value: 'retry', primary: true },
        { label: 'Keep playing', value: false },
      ],
    });
  } catch {
    return false;
  }
  if (choice === 'retry' && typeof retry === 'function') return retry();
  return false;
}
