// Profiles.js — what a save knows about a boss with a story (docs/specs/profiles.md). Pure.
//
// A profile (data/profiles.json) is a Compendium page of blanks. Most fill by themselves from
// what the save already records: a place walked (PlaceRecord.js), a boss beaten (story flags).
// One is the player's to answer. The last is filled by talking to the boss, once a save, when
// all the others are; from then on he goes by his own name, and the fight is the usual one.
//
// `meta.profiles`: `{ <profile id>: { met, answered: [blank ids], misses, named } }` holds only
// what nothing else remembers. It only grows, except `misses`, which a won battle clears.
//
// Everything here reads `facts`: a MetaProgressionManager, or `factsOfMetaSave` of a saved
// payload. Both have `profiles`, `placesWalked` and `storyFlags`.

import profilesData from '../../data/profiles.json' with { type: 'json' };
import { placeById } from './PlaceNames.js';
import { combatDistance } from './EntitySystem.js';

/** Wrong answers a save may give before it has to win a battle. */
export const PROFILE_GUESSES = 3;

const PROFILES = Object.entries(profilesData).map(([boss, profile]) => ({ boss, ...profile }));
const BY_BOSS = new Map(PROFILES.map((profile) => [profile.boss, profile]));

/** The profile of a boss (by its catalog name), or null for a boss without a story. */
export const profileOf = (boss) => BY_BOSS.get(boss) || null;
export const allProfiles = () => PROFILES;

// ── The record ───────────────────────────────────────────────────────────

const whole = (value) => Math.max(0, Math.trunc(Number(value)) || 0);
const EMPTY = Object.freeze({ met: false, answered: Object.freeze([]), misses: 0, named: false });

/** A saved record made whole. An id of a later build's profile is kept. */
export function normalizeProfiles(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const answered = Array.isArray(entry.answered) ? entry.answered : [];
    out[id] = {
      met: entry.met === true,
      answered: [...new Set(answered.filter((blank) => typeof blank === 'string' && blank))],
      misses: whole(entry.misses),
      named: entry.named === true,
    };
  }
  return out;
}

/** Two copies of a save's record: everything either one knows. */
export function mergeProfiles(a, b) {
  const out = normalizeProfiles(a);
  for (const [id, theirs] of Object.entries(normalizeProfiles(b))) {
    const ours = out[id] || EMPTY;
    out[id] = {
      met: ours.met || theirs.met,
      answered: [...new Set([...ours.answered, ...theirs.answered])].sort(),
      misses: Math.max(ours.misses, theirs.misses),
      named: ours.named || theirs.named,
    };
  }
  return out;
}

/** What a saved meta payload knows, in the shape this module reads. */
export function factsOfMetaSave(saved) {
  return {
    profiles: normalizeProfiles(saved?.profiles),
    placesWalked: saved?.placesWalked || {},
    storyFlags: saved?.storyFlags || {},
  };
}

const entryOf = (facts, profile) => facts?.profiles?.[profile.id] || EMPTY;

/** The record with one profile's entry changed; the same object when nothing is new. */
function patched(profiles, profile, patch) {
  const before = profiles[profile.id] || EMPTY;
  const same = Object.entries(patch).every(([key, value]) => before[key] === value);
  return same ? profiles : { ...profiles, [profile.id]: { ...before, ...patch } };
}

// ── What is filled ───────────────────────────────────────────────────────

const beaten = (facts, boss) => whole(facts?.storyFlags?.bossSlain?.[boss]) > 0;
const fellTo = (facts, boss) => whole(facts?.storyFlags?.defeatedBy?.[boss]) > 0;
const walked = (facts, place) => whole(facts?.placesWalked?.[place]?.[0]) > 0;

const holds = (facts, source) =>
  source.place ? walked(facts, source.place) : beaten(facts, source.boss);

/** What filled a blank: `{ name, text }` of its first source that holds, or null. */
function sourceOf(facts, blank) {
  const source = blank.from?.find((entry) => holds(facts, entry));
  if (!source) return null;
  if (!source.place) return { name: `The ${source.boss.replace(/^The /, '')}`, text: source.text };
  const place = placeById(source.place);
  return { name: place.name, text: place.lines[0] };
}

function isFilled(facts, profile, blank) {
  const entry = entryOf(facts, profile);
  if (entry.named) return true;
  if (blank.talk) return false;
  if (blank.answer) return entry.answered.includes(blank.id);
  return sourceOf(facts, blank) !== null;
}

/** Has this save stood in a battle with him? A kill or a fall from before the record counts. */
export function isProfileMet(facts, boss) {
  const profile = profileOf(boss);
  if (!profile) return false;
  return entryOf(facts, profile).met || beaten(facts, boss) || fellTo(facts, boss);
}

/** The blanks filled so far, by id. */
function filledBlanks(facts, profile) {
  return profile.blanks.filter((blank) => isFilled(facts, profile, blank)).map(({ id }) => id);
}

/** Everything but his name is known, and he has not been talked to. */
export function isReadyToTalk(facts, boss) {
  const profile = profileOf(boss);
  if (!profile || entryOf(facts, profile).named || !isProfileMet(facts, boss)) return false;
  return profile.blanks.every((blank) => blank.talk || isFilled(facts, profile, blank));
}

/** Wrong answers left until a battle is won. */
export function guessesLeft(facts, boss) {
  const profile = profileOf(boss);
  return profile ? Math.max(0, PROFILE_GUESSES - entryOf(facts, profile).misses) : 0;
}

/**
 * A boss's page for a save, or null for a boss without a story.
 * @returns {{ id, boss, met, named, name, filled, total, ready, guesses, blanks: {
 *   id, label, filled: boolean, source: string|null, text: string, skill: string|null,
 *   asks: boolean, letter: object|null }[] }|null}
 *   `text`: what it says, or its hint while blank. `skill`: the right answer, only once given.
 */
export function profileView(facts, boss) {
  const profile = profileOf(boss);
  if (!profile) return null;
  const { named } = entryOf(facts, profile);
  const ready = isReadyToTalk(facts, boss);
  const blanks = profile.blanks.map((blank) => {
    const filled = isFilled(facts, profile, blank);
    const source = filled ? sourceOf(facts, blank) : null;
    const hint = blank.talk && ready ? profile.ready : blank.hint;
    return {
      id: blank.id,
      label: blank.label,
      filled,
      source: source?.name ?? null,
      text: filled ? (source?.text ?? blank.text ?? '') : hint,
      skill: filled ? (blank.answer?.skill ?? null) : null,
      asks: !filled && Boolean(blank.answer),
      letter: filled ? (blank.letter ?? null) : null,
    };
  });
  return {
    id: profile.id,
    boss,
    met: isProfileMet(facts, boss),
    named,
    name: named ? profile.name : boss,
    filled: blanks.filter((blank) => blank.filled).length,
    total: blanks.length,
    ready,
    guesses: guessesLeft(facts, boss),
    blanks,
  };
}

// ── Changing it (MetaProgressionManager writes the results) ──────────────

/** The record with the boss met. */
export function withProfileMet(profiles, boss) {
  const profile = profileOf(boss);
  return profile ? patched(profiles, profile, { met: true }) : profiles;
}

/** The record with the boss talked to: his name known, and with it the whole page. */
export function withProfileNamed(profiles, boss) {
  const profile = profileOf(boss);
  return profile ? patched(profiles, profile, { met: true, named: true }) : profiles;
}

/** The record after a won battle: every guess back. */
export function withGuessesBack(profiles) {
  let out = profiles;
  for (const profile of PROFILES)
    if (out[profile.id]?.misses) out = patched(out, profile, { misses: 0 });
  return out;
}

/**
 * Answer a blank. A page already answered, or out of guesses, takes none.
 * @returns {{ outcome: 'right'|'wrong'|'refused', profiles: object }}
 */
export function answerProfile(facts, boss, blankId, answer) {
  const profile = profileOf(boss);
  const blank = profile?.blanks.find((entry) => entry.id === blankId && entry.answer);
  const profiles = facts?.profiles || {};
  if (!blank || isFilled(facts, profile, blank) || !isProfileMet(facts, boss))
    return { outcome: 'refused', profiles };
  if (guessesLeft(facts, boss) <= 0) return { outcome: 'refused', profiles };
  const entry = entryOf(facts, profile);
  if (answer?.skill === blank.answer.skill)
    return {
      outcome: 'right',
      profiles: patched(profiles, profile, { answered: [...entry.answered, blankId].sort() }),
    };
  return { outcome: 'wrong', profiles: patched(profiles, profile, { misses: entry.misses + 1 }) };
}

// ── What it changes in a run ─────────────────────────────────────────────

/** The name a boss goes by on this save once he has been talked to, or null. */
export function knownBossName(facts, boss) {
  const profile = profileOf(boss);
  return profile && entryOf(facts, profile).named ? profile.name : null;
}

/** Story entries with each boss under the name this save knows him by. */
export function withKnownNames(entries, facts) {
  if (!Array.isArray(entries)) return entries;
  return entries.map((entry) => {
    const name = knownBossName(facts, entry?.speaker);
    return name ? { ...entry, speaker: name } : entry;
  });
}

/**
 * What the next maps and bosses lean towards for this save: the places a met boss's page still
 * misses (PlaceNames.stampPlaces), and the boss a full page waits for (SeatedBoss.js), by act.
 * @returns {{ places: string[], bosses: Record<string, string> }}
 */
export function profileWants(facts) {
  const places = new Set();
  const bosses = {};
  for (const profile of PROFILES) {
    if (!isProfileMet(facts, profile.boss)) continue;
    if (isReadyToTalk(facts, profile.boss)) bosses[profile.act] ??= profile.boss;
    for (const blank of profile.blanks) {
      if (isFilled(facts, profile, blank)) continue;
      for (const source of blank.from || []) if (source.place) places.add(source.place);
    }
  }
  return { places: [...places], bosses };
}

/** Hand a run what the save wants of it. Never saved: it is read again beside every run save. */
export function leanRunToProfiles(meta, run) {
  if (run && meta?.profiles) run.profileWants = profileWants(meta);
}

/** The boss `lord` can talk to from where they stand, or null. */
export function bossTalkTarget(facts, lord, enemies) {
  if (!lord?.isLord || !facts) return null;
  return (
    (enemies || []).find(
      (foe) =>
        foe?.isBoss &&
        foe.currentHP > 0 &&
        isReadyToTalk(facts, foe.name) &&
        combatDistance(lord, foe) === 1,
    ) || null
  );
}

/** The conversation, as story entries: `lord` is whoever stands beside him. */
export function bossTalkEntries(boss, lordName) {
  const profile = profileOf(boss);
  if (!profile) return [];
  return [
    ...profile.talk.lines.map(({ who, line, as }) =>
      who === 'lord'
        ? {
            speaker: lordName,
            portrait: `portrait_lord_${lordName.toLowerCase()}`,
            line: as?.[lordName] ?? line,
          }
        : { speaker: profile.name, portrait: `portrait_boss_${profile.id}`, line },
    ),
    { speaker: null, portrait: null, line: profile.talk.left },
  ];
}

/**
 * What a boss's first fall turns up for somebody's page (the Dark Rider's letter), as story
 * entries; [] for one that turns up nothing or was beaten before.
 */
export function foundOnFirstFall(facts, boss) {
  if (beaten(facts, boss)) return [];
  return PROFILES.flatMap((profile) =>
    profile.blanks
      .filter((blank) => blank.found && blank.from.some((source) => source.boss === boss))
      .flatMap((blank) => [blank.found, ...blank.letter.lines]),
  ).map((line) => ({ speaker: null, portrait: null, line }));
}

// ── News ─────────────────────────────────────────────────────────────────

/** Where each page a save has open stands: `{ <boss>: [filled blank ids] }`. */
export function profileProgress(facts) {
  const out = {};
  for (const profile of PROFILES)
    if (isProfileMet(facts, profile.boss)) out[profile.boss] = filledBlanks(facts, profile);
  return out;
}

/** What changed between two `profileProgress` readings, as lines for a card. */
export function profileNews(before, facts) {
  const now = profileProgress(facts);
  return Object.entries(now).flatMap(([boss, filled]) => {
    const was = before[boss];
    const fresh = filled.filter((id) => !was?.includes(id));
    if (was && !fresh.length) return [];
    const profile = profileOf(boss);
    const view = profileView(facts, boss);
    const label = (id) => profile.blanks.find((blank) => blank.id === id)?.label;
    return [
      {
        id: profile.id,
        name: view.name,
        text: was ? fresh.map(label).join(', ') : 'New page',
        count: `${view.filled} of ${view.total}`,
      },
    ];
  });
}

const listeners = new Set();

/** Listen for news of a page (ui/AchievementToast.js). Returns the unsubscribe. */
export function onProfileNews(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tell every listener; a listener's failure never reaches the caller. */
export function announceProfileNews(news) {
  if (!news.length) return;
  for (const listener of [...listeners]) {
    try {
      listener(news);
    } catch (err) {
      console.warn('[Profiles] notice listener failed:', err?.message || err);
    }
  }
}
