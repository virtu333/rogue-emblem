import './filmPlayer.css';
import { element, button } from './MenuSurface.js';
import { DOM_INPUT_EVENTS, hasDOMHost } from '../utils/domUI.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { pushOverlay, removeOverlay } from '../utils/overlayStack.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { filmDue, filmUrl, markFilmSeen, playsCrisp } from '../utils/films.js';

// FilmPlayer — one film over the whole screen (docs/specs/films.md). `playFilm` always
// resolves, never rejects: 'ended' | 'skipped' | 'failed'. A film never holds the game up:
// one that cannot load, or that makes no progress for STALL_MS, ends as 'failed'.
//
// Sound needs a gesture in most browsers. The film is asked to play with sound; where the
// browser refuses, it waits on its first frame behind "Tap to play", and that tap is the
// gesture. Skip is always there for a pad, a keyboard and Back; on screen it fades while
// the film runs and any touch or mouse move brings it back.

export const STALL_MS = 10_000;
const CONTROLS_MS = 2500;

/** Whether the player asked for silence: the film's music follows the music volume. */
function filmVolume(scene) {
  const volume = scene?.registry?.get?.('settings')?.getMusicVolume?.();
  // The slider's default is 0.5, which plays a film at full level.
  return Number.isFinite(volume) ? Math.min(1, volume * 2) : 1;
}

/**
 * @param {Phaser.Scene} scene
 * @param {{ id: string, title: string, file: string }} film
 * @param {{ waitForTap?: boolean }} [options] - always ask before playing (Reduce motion)
 * @returns {Promise<'ended'|'skipped'|'failed'>}
 */
export function playFilm(scene, film, { waitForTap = false } = {}) {
  if (!hasDOMHost()) return Promise.resolve('failed');
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const root = element('section', null, 'film-player');
    root.style.zIndex = DOM_UI_DEPTHS.FILM;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', film.title);
    const video = document.createElement('video');
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.disablePictureInPicture = true;
    video.preload = 'auto';
    const volume = filmVolume(scene);
    video.volume = volume;
    video.muted = volume === 0; // iOS ignores `volume`, but not `muted`
    const status = element('p', 'Loading', 'film-player-status');
    status.setAttribute('role', 'status');
    const start = button('Tap to play', () => play(), 'film-player-start');
    start.hidden = true;
    const skip = button('Skip', () => finish('skipped'), 're-btn film-player-skip');
    root.append(video, status, start, skip);

    let done = false;
    let started = false;
    let token = null;
    let stallTimer = null;
    let controlsTimer = null;

    const fitPixels = () => {
      const { videoWidth, videoHeight, clientWidth, clientHeight } = video;
      const shownWidth = Math.min(clientWidth, (clientHeight * videoWidth) / (videoHeight || 1));
      const pixelRatio = window.devicePixelRatio || 1;
      root.classList.toggle('is-crisp', playsCrisp(film, { videoWidth, shownWidth, pixelRatio }));
    };
    const watch = () => {
      clearTimeout(stallTimer);
      // Waiting for a tap, or out of sight, is not a stall.
      if (!start.hidden || document.hidden) return;
      stallTimer = setTimeout(() => finish('failed'), STALL_MS);
    };
    const showControls = () => {
      root.classList.remove('is-quiet');
      clearTimeout(controlsTimer);
      if (started) controlsTimer = setTimeout(() => root.classList.add('is-quiet'), CONTROLS_MS);
    };
    const ask = () => {
      start.hidden = false;
      status.hidden = true;
      clearTimeout(stallTimer);
      start.focus({ preventScroll: true });
    };
    const play = () => {
      start.hidden = true;
      if (!started) status.hidden = false;
      watch();
      let asked;
      try {
        asked = Promise.resolve(video.play());
      } catch (error) {
        asked = Promise.reject(error);
      }
      asked.catch((error) => {
        if (done) return;
        if (error?.name === 'NotAllowedError') ask();
        else if (error?.name !== 'AbortError') finish('failed'); // Abort: paused by the system
      });
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearTimeout(stallTimer);
        video.pause();
      } else if (start.hidden) play();
    };
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(stallTimer);
      clearTimeout(controlsTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', fitPixels);
      scene.events?.off?.('shutdown', onShutdown);
      popInputScope(root);
      removeOverlay(scene, token);
      video.pause();
      video.removeAttribute('src'); // lets go of the download and the decoder
      video.load();
      root.remove();
      if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
      resolve(result);
    };
    const onShutdown = () => finish('skipped');

    video.addEventListener('playing', () => {
      status.hidden = true;
      if (started) return;
      started = true;
      markFilmSeen(film.id); // from the first frame: a refresh does not start it again
      skip.focus({ preventScroll: true });
      showControls();
    });
    video.addEventListener('timeupdate', watch);
    video.addEventListener('progress', watch);
    video.addEventListener('waiting', () => {
      if (start.hidden) status.hidden = false;
    });
    video.addEventListener('ended', () => finish('ended'));
    video.addEventListener('error', () => finish('failed'));
    document.addEventListener('visibilitychange', onVisibility);
    video.addEventListener('loadedmetadata', fitPixels);
    window.addEventListener('resize', fitPixels);
    scene.events?.once?.('shutdown', onShutdown);

    for (const name of DOM_INPUT_EVENTS)
      root.addEventListener(name, (event) => {
        event.stopPropagation();
        if (name === 'pointerdown' || name === 'pointermove') showControls();
      });
    root.addEventListener('keydown', (event) => {
      event.stopPropagation();
      showControls();
      if (event.key === 'Escape') {
        event.preventDefault();
        finish('skipped');
      } else if (event.key === 'Tab') {
        event.preventDefault();
        (document.activeElement === skip && !start.hidden ? start : skip).focus();
      }
    });
    token = pushOverlay(scene, {
      name: film.title,
      onCancel: () => {
        finish('skipped');
        return true;
      },
    });
    pushInputScope(root, (action) => {
      showControls();
      if ([InputAction.CANCEL, InputAction.PAUSE].includes(action)) finish('skipped');
      if (action === InputAction.CONFIRM) (start.hidden ? skip : start).click();
    });

    document.getElementById('game-wrapper').append(root);
    video.src = filmUrl(film);
    if (waitForTap) ask();
    else {
      skip.focus({ preventScroll: true });
      play();
    }
  });
}

/**
 * Play film `id` if it is due by itself (never seen here, shipped, online), stopping the
 * scene's music first. Resolves false when nothing was due; never rejects, so a caller
 * just goes on to what comes next.
 */
export async function playDueFilm(scene, id) {
  const film = hasDOMHost() ? filmDue(id) : null;
  if (!film) return false;
  scene.registry?.get?.('audio')?.releaseMusic?.(scene, 0);
  const waitForTap = !!scene.registry?.get?.('settings')?.getReduceMotion?.();
  const result = await playFilm(scene, film, { waitForTap });
  // Skipped before its first frame is still a no: do not ask again.
  if (result === 'skipped') markFilmSeen(id);
  return true;
}
