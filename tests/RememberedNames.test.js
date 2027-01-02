// The book of remembered names (docs/specs/remembered-names.md): who is in it, who is called to
// which act, and what a run's end leaves to choose from. Expected values are worked by hand.
import { describe, expect, it } from 'vitest';
import {
  applyRememberedRunEnd,
  callLimitFor,
  callName,
  calledNamesStart,
  defaultRememberedNames,
  normalizeRememberedNames,
  rememberName,
} from '../src/engine/RememberedNames.js';

const person = (name, from = 'act1', extra = {}) => ({
  name,
  className: from === 'act1' ? 'Archer' : 'Thief',
  promotedClass: null,
  traits: ['nimble'],
  title: null,
  portraitVariant: null,
  from,
  times: 1,
  ...extra,
});
const withBook = (...people) =>
  normalizeRememberedNames({ book: people.map((p) => (typeof p === 'string' ? person(p) : p)) });
const waiting = (state, ...people) => {
  applyRememberedRunEnd(state, {
    runId: 'run-1',
    candidates: people.map((p) => ({ ...(typeof p === 'string' ? person(p) : p), battles: 5 })),
  });
  return state;
};
const names = (state) => state.book.map((r) => r.name);

describe('who will you remember', () => {
  it('the one chosen joins the book and is called to Act I of the next run', () => {
    const state = waiting(defaultRememberedNames(), 'Petra', 'Oskar');
    expect(rememberName(state, 'Oskar')).toEqual({ ok: true, called: 'act1' });
    expect(names(state)).toEqual(['Oskar']);
    expect(state.pending).toBeNull();
    expect(calledNamesStart(state, 1).acts).toEqual({ act1: person('Oskar') });
  });

  it('a Thief is called to Act II, the first act their class is found in', () => {
    const state = waiting(defaultRememberedNames(), person('Lenka', 'act2'));
    expect(rememberName(state, 'Lenka').called).toBe('act2');
  });

  it('with the one call in use the new name waits in the book, uncalled', () => {
    const state = withBook('Ilse');
    callName(state, 'Ilse', 'act1', 1);
    waiting(state, 'Petra');
    expect(rememberName(state, 'Petra')).toEqual({ ok: true, called: null });
    expect(state.calls).toEqual({ act1: 'Ilse' });
  });

  it('a full book takes a sixth only in place of someone, whose call goes with them', () => {
    const state = withBook('A', 'B', 'C', 'D', 'E');
    callName(state, 'C', 'act1', 1);
    waiting(state, 'Petra');
    expect(rememberName(state, 'Petra')).toEqual({ ok: false, reason: 'full' });
    expect(names(state)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(rememberName(state, 'Petra', { replace: 'C' })).toEqual({ ok: true, called: 'act1' });
    expect(names(state)).toEqual(['A', 'B', 'D', 'E', 'Petra']);
    expect(state.calls).toEqual({ act1: 'Petra' });
  });

  it('only someone who was offered can be remembered', () => {
    const state = waiting(defaultRememberedNames(), 'Petra');
    expect(rememberName(state, 'Edric')).toEqual({ ok: false, reason: 'unknown' });
    expect(state.book).toEqual([]);
  });
});

describe('calling a name', () => {
  it('limits: one, then two and three with the upgrade, never more than the acts', () => {
    expect([undefined, 0, 1, 2, 9].map(callLimitFor)).toEqual([1, 1, 2, 3, 3]);
  });

  it('with one call, calling someone else simply takes its place', () => {
    const state = withBook('Ilse', 'Petra');
    callName(state, 'Ilse', 'act1', 1);
    expect(callName(state, 'Petra', 'act3', 1).ok).toBe(true);
    expect(state.calls).toEqual({ act3: 'Petra' });
  });

  it('with two calls a third name needs someone else’s act', () => {
    const state = withBook('Ilse', 'Petra', 'Oskar');
    callName(state, 'Ilse', 'act1', 2);
    callName(state, 'Petra', 'act2', 2);
    expect(callName(state, 'Oskar', 'act3', 2)).toEqual({ ok: false, reason: 'limit' });
    expect(callName(state, 'Oskar', 'act2', 2).ok).toBe(true);
    expect(state.calls).toEqual({ act1: 'Ilse', act2: 'Oskar' });
  });

  it('one name is called to one act, and can be called to none', () => {
    const state = withBook('Ilse');
    callName(state, 'Ilse', 'act1', 3);
    callName(state, 'Ilse', 'act2', 3);
    expect(state.calls).toEqual({ act2: 'Ilse' });
    callName(state, 'Ilse', null, 3);
    expect(state.calls).toEqual({});
  });

  it('a class first met in Act II cannot be called to Act I', () => {
    const state = withBook(person('Lenka', 'act2'));
    expect(callName(state, 'Lenka', 'act1', 1)).toEqual({ ok: false, reason: 'act' });
    expect(callName(state, 'Lenka', 'act2', 1).ok).toBe(true);
  });

  it('an upgrade handed back leaves the earliest calls, and the rest return with it', () => {
    const state = withBook('Ilse', 'Petra');
    callName(state, 'Petra', 'act3', 2);
    callName(state, 'Ilse', 'act1', 2);
    expect(Object.keys(calledNamesStart(state, 1).acts)).toEqual(['act1']);
    expect(Object.keys(calledNamesStart(state, 2).acts)).toEqual(['act1', 'act3']);
  });

  it('a run is told every remembered name, called or not; an empty book tells it nothing', () => {
    const state = withBook('Ilse', 'Petra');
    expect(calledNamesStart(state, 1)).toEqual({ acts: {}, book: ['Ilse', 'Petra'] });
    expect(calledNamesStart(defaultRememberedNames(), 1)).toBeNull();
  });
});

describe('a run’s end', () => {
  it('those who marched are counted once more, and keep the title they ended with', () => {
    const state = withBook('Ilse', 'Petra');
    const title = { id: 'untouched', text: 'the Untouched', form: 'the' };
    applyRememberedRunEnd(state, { runId: 'r', marched: [person('Ilse', 'act1', { title })] });
    expect(state.book[0]).toMatchObject({ name: 'Ilse', times: 2, title });
    expect(state.book[1]).toMatchObject({ name: 'Petra', times: 1, title: null });
  });

  it('a choice still to be made stands until another run offers one', () => {
    const state = waiting(defaultRememberedNames(), 'Petra');
    applyRememberedRunEnd(state, { runId: 'short-run', candidates: [] });
    expect(state.pending.candidates.map((c) => c.name)).toEqual(['Petra']);
    waiting(state, 'Oskar');
    expect(state.pending.candidates.map((c) => c.name)).toEqual(['Oskar']);
  });
});

describe('a saved book of any shape', () => {
  it('reads as an empty one when it is not a book', () => {
    for (const raw of [null, undefined, 7, 'x', [], { book: 'no', calls: 3, pending: [] }])
      expect(normalizeRememberedNames(raw)).toEqual(defaultRememberedNames());
  });

  it('drops a sixth name, a second copy, and calls to people or acts that cannot be', () => {
    const state = normalizeRememberedNames({
      book: [...'AABCDEF'].map((n) => person(n, n === 'B' ? 'act2' : 'act1')),
      calls: { act1: 'B', act2: 'Nobody', act3: 'C' },
      pending: { runId: 'r', candidates: [person('A'), { name: '' }] },
    });
    expect(names(state)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(state.calls).toEqual({ act3: 'C' });
    expect(state.pending).toBeNull();
  });
});
