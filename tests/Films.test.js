import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { installFakeStorage } from './helpers/fakeStorage.js';
import {
  FILMS,
  filmDue,
  filmUrl,
  markFilmSeen,
  metFilms,
  playsCrisp,
  shippedFilms,
} from '../src/utils/films.js';

const films = [
  { id: 'opening', title: 'A', length: '1:18', file: 'a.mp4' },
  { id: 'farSide', title: 'B', length: '2:48', file: 'b.mp4' },
];
const online = { onLine: true };

describe('films', () => {
  beforeEach(() => installFakeStorage());

  it('a film with no file never plays and is never listed', () => {
    const none = shippedFilms({ films: films.map((f) => ({ ...f, file: null })), search: '' });
    expect(none).toEqual([]);
    expect(filmDue('opening', { films: none, nav: online })).toBeNull();
    expect(metFilms({ films: none, startedRun: true })).toEqual([]);
  });

  it('every shipped film names a file that is in the build', () => {
    for (const film of FILMS.filter((f) => f.file))
      expect(existsSync(`public/assets/films/${film.file}`), film.file).toBe(true);
  });

  it('waits while offline or saving data, and stays due for later', () => {
    expect(filmDue('opening', { films, nav: { onLine: false } })).toBeNull();
    const saving = { onLine: true, connection: { saveData: true } };
    expect(filmDue('opening', { films, nav: saving })).toBeNull();
    expect(filmDue('opening', { films, nav: online })?.id).toBe('opening');
  });

  it('lists The Far Side once it has been met, or once a run has begun', () => {
    const ids = (options) => metFilms({ films, ...options }).map((f) => f.id);
    expect(ids()).toEqual(['opening']);
    expect(ids({ startedRun: true })).toEqual(['opening', 'farSide']);
    markFilmSeen('farSide');
    expect(ids()).toEqual(['opening', 'farSide']);
    expect(filmDue('farSide', { films, nav: online })).toBeNull();
  });

  it('streams from the site inside the apps, whose download leaves the films out', () => {
    const web = { hostname: 'example.com', protocol: 'https:', port: '' };
    const ios = { hostname: 'localhost', protocol: 'capacitor:', port: '' };
    expect(filmUrl(films[0], { native: null, location: web })).toBe('/assets/films/a.mp4');
    expect(filmUrl(films[0], { native: null, location: ios })).toBe(
      'https://emblem-rogue.netlify.app/assets/films/a.mp4',
    );
  });

  it('hard pixel edges only for pixel art shown at twice its size or more', () => {
    const at = (film, shownWidth, pixelRatio) =>
      playsCrisp(film, { videoWidth: 960, shownWidth, pixelRatio });
    expect(at({ pixelArt: true }, 1920, 1)).toBe(true);
    expect(at({ pixelArt: true }, 390, 3)).toBe(false); // an upright phone: 1.2 times
    expect(at({}, 1920, 1)).toBe(false);
  });
});
