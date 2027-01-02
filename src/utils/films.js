// films.js — the game's films: which there are, where their files live, which this device
// has seen and when one plays by itself (docs/specs/films.md). Pure but for storage.
//
//   opening   Steal the Dawn: the first time the game is opened, before the title
//   farSide   The Far Side of the Glass: before the prologue, or the first run if it is skipped
//
// Each plays by itself once per device; the title's Films entry plays any met one again.
// A film whose `file` is null has not shipped: nothing plays and nothing lists it, so the
// player can be merged before the films are finished.
import { appShellOrigin } from './survivorsEntry.js';
import { nativeCapacitor } from './nativeSaveMirror.js';
import { devRoutesEnabled } from './devRoutes.js';

export const FILMS = Object.freeze([
  Object.freeze({ id: 'opening', title: 'Steal the Dawn', length: '1:18', file: null }),
  Object.freeze({
    id: 'farSide',
    title: 'The Far Side of the Glass',
    length: '2:48',
    file: null,
    pixelArt: true,
  }),
]);

/**
 * Whether a film drawn as pixel art is enlarged with hard edges: only from twice its size up.
 * Below that some of its pixels would come out twice as wide as their neighbours.
 */
export function playsCrisp(film, { videoWidth, shownWidth, pixelRatio = 1 }) {
  return !!film.pixelArt && videoWidth > 0 && shownWidth * pixelRatio >= videoWidth * 2;
}

export const FILMS_SEEN_KEY = 'emblem_rogue_films_seen';
const SITE = 'https://emblem-rogue.netlify.app';
const FILM_DIR = '/assets/films/';

// When storage refuses, the visit still remembers what it has shown.
const seenThisVisit = new Set();

function readSeen() {
  try {
    const saved = JSON.parse(localStorage.getItem(FILMS_SEEN_KEY) || '[]');
    return new Set([...(Array.isArray(saved) ? saved : []), ...seenThisVisit]);
  } catch {
    return new Set(seenThisVisit);
  }
}

export function filmSeen(id) {
  return readSeen().has(id);
}

export function markFilmSeen(id) {
  const seen = readSeen().add(id);
  seenThisVisit.add(id);
  try {
    localStorage.setItem(FILMS_SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    /* seenThisVisit holds it */
  }
}

/** Dev and preview builds only: `?films=standin` gives both films a stand-in file. */
function standInFilms(search) {
  return devRoutesEnabled() && new URLSearchParams(search || '').get('films') === 'standin';
}

/** The films this build can play, in the order a player meets them. */
export function shippedFilms({ films = FILMS, search = globalThis.location?.search } = {}) {
  const standIn = standInFilms(search);
  return films
    .map((film) => (film.file || !standIn ? film : { ...film, file: `standin-${film.id}.mp4` }))
    .filter((film) => film.file);
}

/** The films the title's Films entry lists: the opening, and any other this device has met. */
export function metFilms({ films = shippedFilms(), startedRun = false } = {}) {
  return films.filter(
    (film) => film.id === 'opening' || filmSeen(film.id) || (film.id === 'farSide' && startedRun),
  );
}

/**
 * The film's address. The apps do not carry the films (they would add tens of MB to the
 * download), so there they stream from the live site.
 */
export function filmUrl(film, { native = nativeCapacitor(), location = globalThis.location } = {}) {
  return `${native || appShellOrigin(location) ? SITE : ''}${FILM_DIR}${film.file}`;
}

/** The film `id` when it should play by itself now, else null. */
export function filmDue(id, { films = shippedFilms(), nav = globalThis.navigator } = {}) {
  const film = films.find((f) => f.id === id);
  if (!film || filmSeen(id)) return null;
  // Offline or saving data: not now. It stays due for another time.
  if (nav?.onLine === false || nav?.connection?.saveData) return null;
  return film;
}
