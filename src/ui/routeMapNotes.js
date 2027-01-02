// routeMapNotes.js: the route map's own notes, worded for a mouse or a finger.
import { inputHint } from '../utils/inputHint.js';
import { PROLOGUE_FORK_NOTE, PROLOGUE_FORK_NOTE_CLICK } from '../data/prologueContent.js';

/** The note at the prologue's first fork. */
export function prologueForkNote(scene) {
  return inputHint(scene, PROLOGUE_FORK_NOTE_CLICK, PROLOGUE_FORK_NOTE);
}

/** The first-run note, or the intro note a later save gets. */
export function mapIntroNote(scene, firstRun) {
  const verb = inputHint(scene, 'Click', 'Tap');
  return firstRun
    ? `Your first run begins here. Home Base upgrades, difficulty and blessings unlock after it ends. ${verb} a node to preview; Travel commits.`
    : `${verb} any node to preview it. Travel enters a connected available node. Inspect service nodes to see what this route offers.`;
}
