// The Guidance setting in the prologue (engine/Guidance.js prologueGuidanceAllows): Full
// shows everything, Light drops the tips, Off drops the guided steps too. The controller's side is in
// PrologueController.test.js ("the Guidance setting").
import { describe, expect, it } from 'vitest';

import { prologueGuidanceAllows } from '../src/engine/Guidance.js';
import { prologueBeatsFor } from '../src/engine/Prologue.js';

describe('prologueGuidanceAllows', () => {
  it('Full shows tips and guided steps; Light only guided steps; Off none', () => {
    const table = {};
    for (const level of ['full', 'light', 'off'])
      table[level] = ['tip', 'guided'].filter((k) => prologueGuidanceAllows(level, k));
    expect(table).toEqual({
      full: ['tip', 'guided'],
      light: ['guided'],
      off: [],
    });
  });
});

describe("prologueBeatsFor's one-line slot and what will be heard", () => {
  const chapter = {
    beats: [
      { id: 't', on: 'afterMove', once: true, do: [{ tip: 'x' }, { markLesson: { id: 'a' } }] },
      { id: 'n', on: 'afterMove', once: true, do: [{ dialogue: 'y' }] },
    ],
  };
  const event = { type: 'afterMove' };

  it('by default the first beat that speaks takes the slot; the next waits unspent', () => {
    const { fired } = prologueBeatsFor(chapter, event, {}, { oneNote: true });
    expect(fired).toEqual(['t']);
  });

  it('a beat nobody will hear still fires (its other actions run) but leaves the slot', () => {
    const heard = (a) => !('tip' in a);
    const { fired, actions } = prologueBeatsFor(chapter, event, {}, { oneNote: true, heard });
    expect(fired).toEqual(['t', 'n']);
    expect(actions.map((a) => Object.keys(a)[0])).toEqual(['tip', 'markLesson', 'dialogue']);
  });
});
