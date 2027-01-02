// MarchStory.js — the Lieutenant hunts the people who set out to join the army
// (docs/specs/prologue-chapter.md §5 "Into the first run"). Pure: no Phaser, no draw.
//
// The first recruit stop a run fights in Act I is his: at least one of its garrison is his own
// hooded soldier (LieutenantSoldiers.js), and the stop says so on the road. Once a save, the recruit
// says what happened to the others and he is seen watching from a ridge after the win
// (ui/MarchScenes.js).

import { isRecruitBattleNode } from './RecruitNodeSystem.js';
import { isPrologueRun } from './ScriptedBattle.js';

/** What a save remembers of it (meta milestones). */
export const MARCH_MILESTONES = Object.freeze({
  recruit: 'marchFirstRecruit',
  sighting: 'marchSighting',
});

/**
 * True for the recruit stop whose fight is the run's first in Act I. Never the run's very first
 * battle, which fields Fighters alone.
 */
export function isHuntedStop(run, node) {
  if (!run || node?.type !== 'recruit' || node.completed || isPrologueRun(run)) return false;
  if (run.currentAct !== 'act1' || !(run.completedBattles > 0)) return false;
  return !(run.nodeMap?.nodes || []).some((n) => n?.completed && isRecruitBattleNode(n));
}

/**
 * The recruit's line at such a stop, or null (no lines in this build).
 * @param {object} dialogue dialogue.json
 * @param {{ captive?: boolean }} [options] the recruit is a prisoner there
 */
export function huntedRecruitLine(dialogue, { captive = false } = {}) {
  const lines = dialogue?.march?.firstRecruit;
  const line = captive ? lines?.captive : lines?.recruit;
  return typeof line === 'string' && line ? line : null;
}

/**
 * Who says what when he is seen: the seer names him, so without her it is not said. A speaker
 * who is not with the army (Gaspar) leaves the line to the commander.
 * @param {object} dialogue dialogue.json
 * @param {{ roster?: Array<{ name: string }>, pair?: string[] }} run `pair`: the starting lords,
 *   who speak Edric's and Sera's lines (DialogueCast)
 */
export function sightingLines(dialogue, { roster = [], pair = ['Edric', 'Sera'] } = {}) {
  const here = new Set(roster.map((unit) => unit?.name));
  if (!pair.every((name) => here.has(name))) return [];
  return (dialogue?.march?.sighting || []).map((entry) =>
    ['Edric', 'Sera'].includes(entry.speaker) || here.has(entry.speaker)
      ? entry
      : { ...entry, speaker: 'Edric', portrait: 'portrait_lord_edric' },
  );
}
