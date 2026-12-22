// PrologueOpening — how the prologue run begins (docs/specs/prologue-chapter.md §5): a chapter
// that names an `opening` (P1) shows its title over the painted Marches, as an act does, and
// its lines (dialogue.json `prologue.<opening.dialogue>`) before turn 1. Once per run, marked
// before it plays: a restarted chapter, a resume or a standalone replay goes straight to the
// field. Presentation only: nothing here changes the battle.

import { isPrologueRun, prologueChapterOf } from '../engine/ScriptedBattle.js';
import { CeremonyController } from './CeremonyController.js';
import { canRenderCeremony } from './ceremonyDom.js';
import { prologueSpeakerPortrait } from './PrologueArrival.js';

/** The run's dialogue key that records the opening as played. */
export const PROLOGUE_OPENING_KEY = 'prologue_opening';

/** The opening this battle should play, or null. */
export function prologueOpeningOf(scene) {
  const rm = scene?.runManager;
  if (!isPrologueRun(rm) || scene._resumeCheckpoint) return null;
  if (rm.hasShownDialogue?.(PROLOGUE_OPENING_KEY)) return null;
  const chapter = prologueChapterOf(scene.battleParams, scene.gameData);
  const lines = scene.gameData?.dialogue?.prologue?.[chapter?.opening?.dialogue];
  if (!Array.isArray(lines) || !lines.length) return null;
  return { title: chapter.title, place: chapter.opening.place || '', lines };
}

export async function playPrologueOpening(scene) {
  const opening = prologueOpeningOf(scene);
  if (!opening) return false;
  scene.runManager.markDialogueShown?.(PROLOGUE_OPENING_KEY);
  let card = null;
  // As a boss's words before the battle: the board waits until the lines are read.
  scene._storyDialogueActive = true;
  try {
    card = canRenderCeremony()
      ? (scene._ceremonies ||= new CeremonyController(scene)).showActCard({
          actId: 'act1',
          withLines: true,
          content: {
            kicker: 'Prologue',
            title: opening.title,
            grade: opening.place,
            plate: 'prologue',
          },
        })
      : null;
    await scene.dialogueOverlay?.showSequence(
      opening.lines.map((entry) => ({
        speaker: entry.speaker || null,
        line: entry.line,
        portrait: prologueSpeakerPortrait(scene, entry.speaker),
      })),
      { category: 'prologue', key: opening.title },
    );
    // Lines read over the title gave it its time; skipped as seen, it holds on its own.
    if (scene.dialogueOverlay?.lastSequenceSkippedAsSeen) await card?.finish();
    else await card?.close();
  } catch (err) {
    card?.destroy();
    console.warn('[Prologue] opening failed, going to the field:', err);
  } finally {
    scene._storyDialogueActive = false;
  }
  return true;
}
