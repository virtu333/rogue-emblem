// The prologue's copy: every beat names copy that exists, spoken lines follow the voice
// sheet (docs/lore-style-guide.md), and touch/desktop read their own verbs.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import {
  NOTE_HINT_IDS,
  PRACTISED_HINT_IDS,
  PROLOGUE_FORK_NOTE,
  PROLOGUE_COACH,
  PROLOGUE_NOTES,
  prologueCoachGoal,
  prologueHandoff,
  prologueNoteText,
  prologueNudgeText,
} from '../src/data/prologueContent.js';
import { hintReadingPolicy } from '../src/ui/HintDisplay.js';

import { TUTORIAL_HINT_IDS } from '../src/ui/prologueLessons.js';
import { readFileSync } from 'fs';

const data = {
  ...loadGameData(),
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const chapters = data.prologue.chapters;
const actionsOf = (chapter) => chapter.beats.flatMap((beat) => beat.do);

describe('prologue copy', () => {
  it('every coach, tip and dialogue id a beat names has copy', () => {
    for (const chapter of chapters) {
      for (const action of actionsOf(chapter)) {
        if ('coach' in action)
          expect(PROLOGUE_COACH[action.coach], action.coach).toBeTypeOf('function');
        if ('tip' in action) expect(PROLOGUE_NOTES[action.tip], action.tip).toBeTypeOf('function');
        if ('dialogue' in action)
          expect(data.dialogue.prologue[action.dialogue], action.dialogue).toBeInstanceOf(Array);
      }
    }
    // The chapter's restart line exists even though no beat names it.
    expect(data.dialogue.prologue.not_this_thread.length).toBeGreaterThan(0);
  });

  it('spoken lines keep to the voice sheet: one line, 90 characters, no double quotes', () => {
    for (const [key, entries] of Object.entries(data.dialogue.prologue)) {
      expect(entries.length, key).toBeGreaterThan(0);
      for (const { speaker, line } of entries) {
        expect(typeof speaker, key).toBe('string');
        expect(line.length, `${key}: ${line}`).toBeLessThanOrEqual(90);
        expect(line, key).not.toMatch(/["\n]/);
      }
    }
    // Sera's voice stays unnamed on a restart; Gaspar rides in at P1's end.
    expect(data.dialogue.prologue.not_this_thread.every((e) => e.speaker === '???')).toBe(true);
    expect(data.dialogue.prologue.p1_gaspar_arrives.map((e) => e.speaker)).toEqual([
      'Edric',
      'Gaspar',
    ]);
  });

  it("Varro's boss lines keep to the voice sheet too (bossEncounters, outside `prologue`)", () => {
    const varro = data.dialogue.bossEncounters?.['Captain Varro'];
    expect(varro).toBeTypeOf('object');
    expect(Object.keys(varro).sort()).toEqual(['defeat', 'halfHealth', 'preBattle']);
    let lines = 0;
    for (const [moment, pools] of Object.entries(varro)) {
      expect(Object.keys(pools).length, moment).toBeGreaterThan(0);
      for (const [pool, entries] of Object.entries(pools)) {
        const at = `${moment}.${pool}`;
        expect(Array.isArray(entries) && entries.length > 0, at).toBe(true);
        for (const { speaker, line } of entries) {
          expect(typeof speaker, at).toBe('string');
          expect(typeof line, at).toBe('string');
          expect(line.length, `${at}: ${line}`).toBeLessThanOrEqual(90);
          expect(line, at).not.toMatch(/["\n]/);
          lines++;
        }
      }
    }
    expect(lines).toBeGreaterThanOrEqual(3);
    // He speaks first at the gate and last when it falls.
    expect(varro.preBattle.base[0].speaker).toBe('Captain Varro');
    expect(varro.defeat.base[0].speaker).toBe('Captain Varro');
  });

  // Dave, Dec 2026: "too much text, too much reading". One voice, one short line at a time.
  const ctx = {
    touch: true,
    lord: 'Edric',
    veteran: 'Gaspar',
    npc: 'Sera',
    unit: 'Tamsin',
    ally: 'Gaspar',
    boss: 'Captain Varro',
    par: 10,
    slots: 3,
    count: 3,
  };

  it('a goal is a few words, with at most one short sentence under it', () => {
    for (const id of Object.keys(PROLOGUE_COACH)) {
      const { goal, detail } = prologueCoachGoal(id, ctx);
      expect(goal.length, goal).toBeGreaterThan(0);
      expect(goal.length, goal).toBeLessThanOrEqual(45);
      expect(detail.length, detail).toBeLessThanOrEqual(60);
      expect(`${goal}${detail}`, id).not.toMatch(/\n/);
    }
  });

  it('a tip is one line of at most 90 characters; only the deploy screen has two', () => {
    for (const id of Object.keys(PROLOGUE_NOTES)) {
      for (const touch of [true, false]) {
        const lines = prologueNoteText(id, { ...ctx, touch }).split('\n');
        expect(lines, id).toHaveLength(id === 'p4_deploy' ? 2 : 1);
        for (const line of lines) expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(90);
      }
    }
  });

  it("the route map's fork note is short enough never to stop play", () => {
    expect(hintReadingPolicy(PROLOGUE_FORK_NOTE).requiresDismissal).toBe(false);
  });

  it('phrases taps on touch and clicks on desktop', () => {
    expect(PROLOGUE_COACH.p1_select_edric({ touch: true }).goal).toBe('Tap Edric');
    expect(PROLOGUE_COACH.p1_select_edric({ touch: false }).goal).toBe('Click Edric');
    expect(prologueNoteText('battle_danger_zone', { touch: false })).toMatch(/^Danger \[D\] /);
    expect(prologueNoteText('battle_danger_zone', { touch: true })).toMatch(/^Danger shows/);
    expect(prologueNoteText('p3_plan_cancel', { touch: true })).toContain('Back undoes');
    expect(prologueNoteText('p3_plan_cancel', { touch: false })).toContain('Esc or right-click');
  });

  it('copy reads the names and numbers it is given', () => {
    expect(prologueNoteText('p3_fragile', { unit: 'Tamsin', count: 1 })).toBe(
      'Tamsin is fragile, and 1 enemy can reach this tile.',
    );
    expect(prologueNoteText('p3_fragile', { unit: 'Sera', count: 3 })).toContain('3 enemies');
    expect(prologueCoachGoal('p4_objective', { boss: 'Captain Varro', par: 10 })).toMatchObject({
      goal: 'Defeat Captain Varro, then Seize the gate',
      detail: 'Bonus gold if you win by turn 10.',
    });
    expect(prologueCoachGoal('p4_objective', {}).detail).toBe('');
    expect(prologueNoteText('nope')).toBe('');
    expect(prologueNudgeText('gate_select', { lord: 'Kira' })).toBe('Select Kira first.');
  });

  it("P4's deploy note: how many to choose, what the gate's men carry, how to face their captain", () => {
    expect(prologueNoteText('p4_deploy', { slots: 3, boss: 'Captain Varro' }).split('\n')).toEqual([
      'Edric always fights. Choose 2 more.',
      "Swords beat the gate men's axes, and Captain Varro can't hit back from 2 tiles.",
    ]);
  });

  it('the handoff names the chapter and sends the player back to the title', () => {
    expect(prologueHandoff({ title: 'Banner at Dawn' })).toBe(
      'Victory! Banner at Dawn is yours.\nYour saves are waiting on the title screen.',
    );
  });

  it('a tip or a practised lesson stands in only for in-run hints that exist', () => {
    for (const table of [NOTE_HINT_IDS, PRACTISED_HINT_IDS])
      for (const [id, hints] of Object.entries(table))
        for (const hint of hints) expect(TUTORIAL_HINT_IDS.has(hint), `${id}: ${hint}`).toBe(true);
    for (const id of Object.keys(NOTE_HINT_IDS)) expect(PROLOGUE_NOTES[id], id).toBeDefined();
    // Every practised key is a lesson some beat marks practised.
    const practised = new Set(
      chapters.flatMap((c) =>
        actionsOf(c)
          .filter((a) => a.markLesson?.kind === 'practised')
          .map((a) => a.markLesson.id),
      ),
    );
    for (const id of Object.keys(PRACTISED_HINT_IDS)) expect(practised, id).toContain(id);
    // Weapon uses coming back says nothing of a Poultice's, which are gone for good.
    expect(NOTE_HINT_IDS.p1_weapon_uses).toBeUndefined();
  });
});
