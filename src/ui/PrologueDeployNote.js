// PrologueDeployNote — a prologue chapter's deploy screen opens with its own short note,
// the prologue's only one that stops play (docs/specs/prologue-chapter.md §6 P4): who
// always fights and how many to choose, and what the gate's men are weak to. The
// chapter's deploy rule names it (data/prologue.json `deploy.note`; copy in
// prologueContent). In the prologue run it shows once per slot (it marks the in-run
// deploy hint it stands in for); a replay shows it each time. Guidance Off shows none.
// The PrologueController, created once the battle begins, adds those hint ids to the
// lessons it records (`scene._prologueDeployTaught`).

import { prologueChapterOf, isStandaloneScriptedBattle } from '../engine/ScriptedBattle.js';
import { prologueDeployRule } from '../engine/Prologue.js';
import { NOTE_HINT_IDS, prologueNoteText } from '../data/prologueContent.js';
import { showImportantHint } from './HintDisplay.js';
import { guidanceLevelOf } from './guidanceGate.js';
import { prologueGuidanceAllows } from '../engine/Guidance.js';

/**
 * Show the deploy note for this battle's chapter, once. Resolves when read (null when
 * there is none to show).
 * @param {Phaser.Scene} scene - BattleScene at its deploy screen
 * @param {{ max?: number }} [limits] - the deploy screen's limits (its slot count)
 */
export function showPrologueDeployNote(scene, limits = {}) {
  const chapter = prologueChapterOf(scene?.battleParams, scene?.gameData);
  const rule = prologueDeployRule(chapter);
  if (!rule?.note || scene._prologueDeployNoteShown) return null;
  // Guidance Off: no field notes, this one included (nothing is marked read).
  if (!prologueGuidanceAllows(guidanceLevelOf(scene), 'note')) return null;
  const ids = NOTE_HINT_IDS[rule.note] || [];
  const inRun = !isStandaloneScriptedBattle(scene.battleParams, scene.runManager);
  const hints = scene.registry?.get?.('hints');
  if (inRun && ids.length && ids.every((id) => hints?.hasSeen?.(id))) return null;
  const boss = (chapter.enemies || []).find((e) => e?.isBoss);
  const text = prologueNoteText(rule.note, {
    slots: Number(limits?.max) || chapter.playerSpawns?.length || null,
    boss: boss?.name || null,
  });
  if (!text) return null;
  scene._prologueDeployNoteShown = true;
  scene._prologueDeployTaught = [...ids];
  if (inRun) for (const id of ids) hints?.markSeen?.(id);
  return showImportantHint(scene, text);
}
