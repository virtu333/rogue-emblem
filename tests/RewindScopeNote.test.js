// The first real battle's Rewind note named Black Sun, a difficulty a new player has not
// met. Each rung now hears only its own rule.
import { describe, expect, it } from 'vitest';
import { rewindScopeNote } from '../src/engine/Guidance.js';
import { resolveRewindGranularity } from '../src/engine/BattleTimeline.js';

const noteFor = (rung) => rewindScopeNote(resolveRewindGranularity(rung) === 'turn');

describe('the Rewind note', () => {
  it('offers each action on First Light and names no other difficulty', () => {
    expect(noteFor('normal')).toContain('before each unit acted this turn');
    expect(noteFor('normal')).not.toMatch(/Black Sun/);
  });
  it('promises only turn starts on Black Sun', () => {
    expect(noteFor('lunatic')).not.toContain('before each unit acted');
    expect(noteFor('lunatic')).toContain('the start of this turn');
  });
});
