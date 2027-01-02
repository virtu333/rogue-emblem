// RememberedNames.js - the recruits a save remembers and calls back (docs/specs/remembered-names.md).
//
// Pure: no Phaser, no storage, no RNG, no game data. MetaProgressionManager holds one state
// (`meta.rememberedNames`, saved as its own key) and calls these to read and change it. The run
// side (who can be remembered, how a called name is met) is engine/CalledRecruits.js.
//
//   state = {
//     v: 1,
//     book,     // up to BOOK_SIZE records
//     calls,    // { act1: name, act2: name, act3: name }: who the next run meets, and where
//     pending,  // the last finished run's "Who will you remember?": { runId, candidates }, or null
//   }
//
// A record is the person, not the unit: who they are (name, base class, traits, face, title), the
// first act they can be called to, and how many runs they have marched in. Nothing they earned or
// carried in a run is in it. A name is in the book once.
import { DEED_FORMS } from './DeedTitles.js';

export const REMEMBERED_NAMES_VERSION = 1;
/** Names a save remembers at once; another takes one's place. */
export const BOOK_SIZE = 5;
/** Battles a recruit fights in one run before the run can remember them. */
export const REMEMBER_MIN_BATTLES = 3;
/** The acts a name can be called to, in order. Every rung plays them. */
export const CALL_ACTS = Object.freeze(['act1', 'act2', 'act3']);
/** Names called into a run with no upgrade, and the upgrade that calls more. */
export const BASE_CALL_LIMIT = 1;
export const CALLED_NAMES_UPGRADE = 'long_memory';

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 64) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const count = (v) => Math.max(0, Math.floor(Number(v) || 0));

export function defaultRememberedNames() {
  return { v: REMEMBERED_NAMES_VERSION, book: [], calls: {}, pending: null };
}

/** Names called into one run with `bonus` more bought (metaUpgrades `calledNamesBonus`). */
export function callLimitFor(bonus) {
  return Math.min(CALL_ACTS.length, BASE_CALL_LIMIT + count(bonus));
}

/** A saved title `{ id, text, form }`, or null. */
export function sanitizeTitle(raw) {
  const words = text(raw?.text, 80);
  if (!words) return null;
  return {
    id: text(raw.id),
    text: words,
    form: DEED_FORMS.includes(raw.form) ? raw.form : 'the',
  };
}

/** A clean copy of a remembered person, or null. */
export function sanitizeRemembered(raw) {
  const name = text(raw?.name);
  const className = text(raw?.className);
  if (!name || !className) return null;
  const traits = (Array.isArray(raw.traits) ? raw.traits : [])
    .map((id) => text(id))
    .filter(Boolean);
  return {
    name,
    className,
    promotedClass: text(raw.promotedClass) || null,
    traits: [...new Set(traits)].slice(0, 4),
    title: sanitizeTitle(raw.title),
    portraitVariant: text(raw.portraitVariant) || null,
    from: CALL_ACTS.includes(raw.from) ? raw.from : CALL_ACTS[0],
    times: Math.max(1, count(raw.times)),
  };
}

/** A candidate: the record, with what the choice shows of this run. */
function sanitizeCandidate(raw) {
  const record = sanitizeRemembered(raw);
  return record && { ...record, battles: count(raw.battles), fallen: raw.fallen === true };
}

function uniqueByName(records, max = Infinity) {
  const seen = new Set();
  return records
    .filter((record) => record && !seen.has(record.name) && seen.add(record.name))
    .slice(0, max);
}

/** True when `record` can be called to `actId`: their class is found there or earlier. */
export function canCallTo(record, actId) {
  const act = CALL_ACTS.indexOf(actId);
  return act >= 0 && act >= CALL_ACTS.indexOf(record?.from);
}

/** A saved state as this build reads it (any shape in, a whole state out). */
export function normalizeRememberedNames(raw) {
  const state = defaultRememberedNames();
  if (!isRecord(raw)) return state;
  state.book = uniqueByName(
    (Array.isArray(raw.book) ? raw.book : []).map(sanitizeRemembered),
    BOOK_SIZE,
  );
  const called = new Set();
  for (const act of CALL_ACTS) {
    const name = isRecord(raw.calls) ? raw.calls[act] : null;
    const record = state.book.find((r) => r.name === name);
    if (!record || called.has(name) || !canCallTo(record, act)) continue;
    called.add(name);
    state.calls[act] = name;
  }
  const held = new Set(state.book.map((r) => r.name));
  const candidates = uniqueByName(
    (Array.isArray(raw.pending?.candidates) ? raw.pending.candidates : []).map(sanitizeCandidate),
  ).filter((c) => !held.has(c.name));
  if (candidates.length) state.pending = { runId: text(raw.pending.runId, 160), candidates };
  return state;
}

/** The act `name` is called to, or null. */
export function callOf(state, name) {
  return CALL_ACTS.find((act) => state.calls[act] === name) || null;
}

/**
 * The calls a run takes: the first `limit` by act. A save can hold more than its limit once an
 * upgrade is refunded; the rest wait, and come back with the upgrade.
 */
export function callsWithin(state, limit) {
  const acts = CALL_ACTS.filter((act) => state.calls[act]).slice(0, limit);
  return Object.fromEntries(acts.map((act) => [act, state.calls[act]]));
}

/** What a new run is told (RunManager.startRun's `calledNames`), or null when the book is empty. */
export function calledNamesStart(state, limit) {
  if (!state.book.length) return null;
  const acts = {};
  for (const [act, name] of Object.entries(callsWithin(state, limit)))
    acts[act] = structuredClone(state.book.find((r) => r.name === name));
  return { acts, book: state.book.map((r) => r.name) };
}

/** Call `name` to `actId` (or, with null, nowhere). Whoever was called there steps back. */
export function callName(state, name, actId, limit) {
  const record = state.book.find((r) => r.name === name);
  if (!record) return { ok: false, reason: 'unknown' };
  if (actId !== null && !canCallTo(record, actId)) return { ok: false, reason: 'act' };
  const calls = callsWithin(state, limit);
  for (const act of CALL_ACTS) if (calls[act] === name) delete calls[act];
  if (actId !== null) {
    delete calls[actId];
    // With one name to call, the new one simply takes the place of the old.
    if (limit === 1) for (const act of CALL_ACTS) delete calls[act];
    if (Object.keys(calls).length >= limit) return { ok: false, reason: 'limit' };
    calls[actId] = name;
  }
  const same = CALL_ACTS.every((act) => calls[act] === state.calls[act]);
  state.calls = calls;
  return same ? { ok: true, unchanged: true } : { ok: true };
}

/**
 * "Who will you remember?": a pending candidate joins the book. A full book needs `replace`, the
 * name that leaves it. With a call to spare they are called at once, to the first act they can
 * come to, so a player who never opens the book still meets them.
 * @returns {{ ok: boolean, reason?: string, called?: string|null }}
 */
export function rememberName(state, name, { replace = null, limit = BASE_CALL_LIMIT } = {}) {
  const candidate = state.pending?.candidates.find((c) => c.name === name);
  if (!candidate) return { ok: false, reason: 'unknown' };
  if (replace !== null) {
    if (!state.book.some((r) => r.name === replace)) return { ok: false, reason: 'unknown' };
    const act = callOf(state, replace);
    if (act) delete state.calls[act];
    state.book = state.book.filter((r) => r.name !== replace);
  }
  if (state.book.length >= BOOK_SIZE) return { ok: false, reason: 'full' };
  state.book = [...state.book, sanitizeRemembered(candidate)];
  state.pending = null;
  const free = CALL_ACTS.find((act) => !state.calls[act] && canCallTo(candidate, act));
  if (!free || Object.keys(state.calls).length >= limit) return { ok: true, called: null };
  state.calls = { ...state.calls, [free]: name };
  return { ok: true, called: free };
}

/**
 * A run's end (CalledRecruits.rememberedRunEnd): who it can remember replaces an earlier run's
 * unmade choice (a run with nobody to offer leaves that choice standing), and each called name
 * who marched in it has one more run behind them, under the title they ended it with.
 */
export function applyRememberedRunEnd(state, { runId, candidates = [], marched = [] }) {
  const next = normalizeRememberedNames({
    ...state,
    book: state.book.map((record) => {
      const seen = marched.find((m) => m.name === record.name);
      if (!seen) return record;
      return {
        ...record,
        times: record.times + 1,
        title: seen.title || record.title,
        promotedClass: seen.promotedClass || record.promotedClass,
        traits: record.traits.length ? record.traits : seen.traits,
      };
    }),
    pending: candidates.length ? { runId, candidates } : state.pending,
  });
  Object.assign(state, next);
  return { ok: true };
}
