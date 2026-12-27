import { closeSceneVeil, openSceneVeil, openSceneVeilWhenReady } from './sceneVeil.js';
import { markStartup } from './startupTelemetry.js';
import { captureResourceSnapshot } from './resourceSnapshot.js';

export const TRANSITION_REASONS = {
  BATTLE_COMPLETE: 'battle_complete',
  VICTORY: 'victory',
  DEFEAT: 'defeat',
  ENTER_BATTLE: 'enter_battle',
  BEGIN_RUN: 'begin_run',
  CONTINUE: 'continue',
  NEW_GAME: 'new_game',
  SAVE_EXIT: 'save_exit',
  ABANDON_RUN: 'abandon_run',
  RETRY: 'retry',
  RETURN_HOME: 'return_home',
  RETURN_TITLE: 'return_title',
  BOOT: 'boot',
  BACK: 'back',
};

const TRANSITION_REASON_VALUES = new Set(Object.values(TRANSITION_REASONS));

export function normalizeTransitionReason(reason, context = 'startSceneLazy') {
  if (reason == null) return null;
  if (TRANSITION_REASON_VALUES.has(reason)) return reason;
  if (import.meta?.env?.DEV) {
    console.warn(`[SceneLoader] Invalid transition reason in ${context}:`, reason);
  }
  return null;
}

const SCENE_LOADERS = {
  Title: () => import('../scenes/TitleScene.js').then((m) => m.TitleScene),
  SlotPicker: () => import('../scenes/SlotPickerScene.js').then((m) => m.SlotPickerScene),
  HomeBase: () => import('../scenes/HomeBaseScene.js').then((m) => m.HomeBaseScene),
  DifficultySelect: () =>
    import('../scenes/DifficultySelectScene.js').then((m) => m.DifficultySelectScene),
  BlessingSelect: () =>
    import('../scenes/BlessingSelectScene.js').then((m) => m.BlessingSelectScene),
  NodeMap: () => import('../scenes/NodeMapScene.js').then((m) => m.NodeMapScene),
  Battle: () => import('../scenes/BattleScene.js').then((m) => m.BattleScene),
  RunComplete: () => import('../scenes/RunCompleteScene.js').then((m) => m.RunCompleteScene),
  // Darkest Before Dawn, the survivors mode (docs/specs/survivors-mode.md): web only.
  Survivors: () => import('../scenes/SurvivorsScene.js').then((m) => m.SurvivorsScene),
};
// The scenes a player reaches from the title, fetched in the background once the title
// is up. They are lazy chunks, kept out of the startup bundle so the title shows sooner;
// this keeps the first route map and battle from waiting on a download.
export const WARM_SCENES = Object.freeze(['HomeBase', 'NodeMap', 'Battle']);
let sceneWarmupStarted = false;

/**
 * Import the given scenes' modules one after another, after `delayMs`, once per page.
 * A failure is left for the real start to retry. Resolves with the keys it loaded.
 */
export function warmSceneModules(keys = WARM_SCENES, options = {}) {
  if (sceneWarmupStarted && !options.force) return Promise.resolve([]);
  sceneWarmupStarted = true;
  const delayMs = Number.isFinite(options.delayMs) ? options.delayMs : 2000;
  const loaders = options.loaders || SCENE_LOADERS;
  const wait = options.wait || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  return wait(delayMs).then(async () => {
    const loaded = [];
    for (const key of keys) {
      try {
        if (typeof loaders[key] !== 'function') continue;
        await loaders[key]();
        loaded.push(key);
      } catch (_) {
        // Offline or a stale deploy: startSceneLazy fetches it again when it is needed.
      }
    }
    return loaded;
  });
}

let globalStartSceneInFlight = false;
let globalSceneStartCooldownUntil = 0;
const GLOBAL_SCENE_START_COOLDOWN_MS = 350;
const GLOBAL_SCENE_START_LOCK_MS = 700;
const AUDIO_DIAG_FLAG_KEY = 'emblem_rogue_audio_diag';

function isAudioDiagEnabled() {
  try {
    const host = globalThis?.location?.hostname;
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    const raw = globalThis?.localStorage?.getItem(AUDIO_DIAG_FLAG_KEY);
    const forced = raw === '1' || raw === 'true';
    return isLocalHost || forced;
  } catch (_) {
    return false;
  }
}

function getAudioSnapshot(scene) {
  try {
    // BootScene registers the manager under 'audio' (every scene callsite uses
    // that key); reading 'audioManager' here left these diagnostics dead.
    const audio = scene?.registry?.get?.('audio');
    if (!audio || typeof audio.getActiveMusicKeys !== 'function') {
      return { available: false, activeMusicKeys: [] };
    }
    return {
      available: true,
      activeMusicKeys: audio.getActiveMusicKeys(),
      currentMusicKey: audio.currentMusicKey || null,
      currentMusicOwner: audio.currentMusicOwner || null,
    };
  } catch (_) {
    return { available: false, activeMusicKeys: [] };
  }
}

function markAudioDiag(scene, phase, extra = {}) {
  if (!isAudioDiagEnabled()) return;
  const sourceScene = scene?.sys?.settings?.key || null;
  const snapshot = getAudioSnapshot(scene);
  const payload = { phase, sourceScene, ...snapshot, ...extra };
  markStartup('audio_diag', payload);
  console.info('[AudioDiag]', payload);
}

function hasScene(scene, key) {
  try {
    return Boolean(scene.scene.get(key));
  } catch (_) {
    return false;
  }
}

export async function ensureSceneLoaded(scene, key) {
  if (!scene || !key) return;
  if (hasScene(scene, key)) return;
  const load = SCENE_LOADERS[key];
  if (!load) throw new Error(`Unknown scene key: ${key}`);
  markStartup('scene_lazy_load_start', { key });
  const SceneClass = await load();
  if (!hasScene(scene, key)) {
    scene.scene.add(key, SceneClass, false);
  }
  markStartup('scene_lazy_load_complete', { key });
}

export const TRANSITION_RESULTS = {
  STARTED: 'started',
  BLOCKED: 'blocked',
  FAILED: 'failed',
};

/**
 * Like startSceneLazy but returns a structured result so callers can tell a
 * transient BLOCKED (cooldown / another transition in flight — self-heals in
 * under a second) apart from a real FAILED (load/start error). Callers must
 * never reset transition locks on BLOCKED; the lock belongs to a legitimate
 * in-flight transition.
 * @returns {Promise<{ status: string, blockReason?: string }>}
 */
export async function startSceneLazyDetailed(scene, key, data = undefined, { reason } = {}) {
  if (!scene || !key) return { status: TRANSITION_RESULTS.FAILED };
  const sourceKey = scene?.sys?.settings?.key || null;

  // Build transition metadata early so all exit paths can clean it up
  const meta = {
    reason: normalizeTransitionReason(reason),
    pre: null,
    from: sourceKey,
    to: key,
    token: Date.now(),
  };

  const now = Date.now();
  if (now < globalSceneStartCooldownUntil) {
    markAudioDiag(scene, 'transition_blocked_cooldown', { targetScene: key });
    return { status: TRANSITION_RESULTS.BLOCKED, blockReason: 'cooldown' };
  }
  if (scene.__startSceneLazyInFlight) {
    markAudioDiag(scene, 'transition_blocked_scene_inflight', { targetScene: key });
    return { status: TRANSITION_RESULTS.BLOCKED, blockReason: 'scene_inflight' };
  }
  if (globalStartSceneInFlight) {
    markAudioDiag(scene, 'transition_blocked_global_inflight', { targetScene: key });
    return { status: TRANSITION_RESULTS.BLOCKED, blockReason: 'global_inflight' };
  }
  scene.__startSceneLazyInFlight = true;
  globalStartSceneInFlight = true;
  markAudioDiag(scene, 'transition_start', { targetScene: key });

  let started = false;
  const releaseTransitionLock = () => {
    globalStartSceneInFlight = false;
    scene.__startSceneLazyInFlight = false;
  };
  const scheduleRelease = () => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      markAudioDiag(scene, 'transition_lock_release', { targetScene: key });
      releaseTransitionLock();
    };
    const timer = setTimeout(release, GLOBAL_SCENE_START_LOCK_MS);
    if (typeof timer?.unref === 'function') timer.unref();
    try {
      if (typeof scene.events?.once === 'function') {
        scene.events.once('shutdown', release);
        scene.events.once('destroy', release);
      }
    } catch (_) {}
  };

  const cleanupMeta = () => {
    if (globalThis.__sceneState?._pendingTransitionMeta?.token === meta.token) {
      globalThis.__sceneState._pendingTransitionMeta = null;
    }
  };

  let veil = 0;
  try {
    // The veil closes while the scene's code loads; the start waits for whichever is last.
    [, veil] = await Promise.all([ensureSceneLoaded(scene, key), closeSceneVeil(scene)]);
    const isActive = typeof scene.sys?.isActive === 'function' ? scene.sys.isActive() : true;
    if (!isActive) {
      markAudioDiag(scene, 'transition_blocked_inactive_source', { targetScene: key });
      return { status: TRANSITION_RESULTS.BLOCKED, blockReason: 'inactive_source' };
    }

    // Capture pre-snapshot AFTER lock acquired, BEFORE scene.start()
    meta.pre = captureResourceSnapshot(scene);

    // Write metadata for SceneGuard to merge on the success path
    if (globalThis.__sceneState) {
      globalThis.__sceneState._pendingTransitionMeta = meta;
    }

    const manager = scene.scene;
    manager.start(key, data);
    started = true;
    openSceneVeilWhenReady(veil, manager, key);
    globalSceneStartCooldownUntil = Date.now() + GLOBAL_SCENE_START_COOLDOWN_MS;
    markAudioDiag(scene, 'transition_started', { targetScene: key });
    clearStaleChunkReload(key);
    scheduleRelease();
    return { status: TRANSITION_RESULTS.STARTED };
  } catch (err) {
    cleanupMeta();
    markAudioDiag(scene, 'transition_error', {
      targetScene: key,
      message: err?.message || String(err),
    });
    console.error('[SceneLoader] startSceneLazy failed:', key, err);
    // Stale chunk recovery: reload the page once per screen to get fresh chunk hashes.
    // Only in startSceneLazy (transition path), never in ensureSceneLoaded (preload path).
    if (tryStaleChunkReload(err, key)) return { status: TRANSITION_RESULTS.FAILED };
    return { status: TRANSITION_RESULTS.FAILED };
  } finally {
    if (!started) {
      openSceneVeil(veil);
      cleanupMeta();
      markAudioDiag(scene, 'transition_aborted', { targetScene: key });
      releaseTransitionLock();
    }
  }
}

export async function startSceneLazy(scene, key, data = undefined, { reason } = {}) {
  const result = await startSceneLazyDetailed(scene, key, data, { reason });
  return result.status === TRANSITION_RESULTS.STARTED;
}

export function resetTransitionLocks(scene) {
  globalStartSceneInFlight = false;
  globalSceneStartCooldownUntil = 0;
  if (scene) scene.__startSceneLazyInFlight = false;
}

const CHUNK_RELOAD_KEY = '__er_chunk_reload';

/**
 * Heuristic: does this error look like a stale Vite chunk import failure?
 * Requires message-level matching to avoid false positives on unrelated
 * TypeErrors (null refs) and SyntaxErrors (parse bugs).
 */
export function isLikelyStaleChunkError(err) {
  if (!err) return false;
  const msg = String(err?.message || '').toLowerCase();
  // SyntaxError from HTML parsed as JS (e.g., "Unexpected token '<'")
  if (err instanceof SyntaxError && msg.includes('unexpected token')) return true;
  // TypeError/Error from failed dynamic import or module fetch
  return (
    msg.includes('dynamically imported module') ||
    msg.includes('failed to fetch') ||
    msg.includes('failed to load module') ||
    msg.includes('loading chunk') ||
    msg.includes('mime type')
  );
}

/** The scenes this tab has already reloaded the page for (each once, until it starts). */
function reloadedScenes() {
  const raw = globalThis.sessionStorage?.getItem(CHUNK_RELOAD_KEY) || '';
  return raw.split(',').filter(Boolean);
}

/**
 * If this looks like a stale chunk error and we haven't already reloaded for this scene,
 * reload the page once so fresh index.html pulls new chunk hashes.
 * Returns true if a reload was triggered (caller should bail out).
 * One reload per scene per tab: only that scene starting earns it another (another scene
 * starting says nothing about this one, and the page passes through Title on every load, so
 * forgetting it there reloaded the page on every try). sessionStorage resets on tab close.
 */
export function tryStaleChunkReload(err, key) {
  if (!key || !isLikelyStaleChunkError(err)) return false;
  // Session-only play (storageGuard.js) keeps the run in memory: a reload would wipe it.
  if (globalThis.__emblemRogueSessionOnly === true) return false;
  try {
    const reloaded = reloadedScenes();
    if (reloaded.includes(key)) return false; // Already reloaded once for it
    if (typeof globalThis.location?.reload !== 'function') return false;
    if (typeof globalThis.sessionStorage?.setItem !== 'function') return false;
    globalThis.sessionStorage.setItem(CHUNK_RELOAD_KEY, [...reloaded, key].join(','));
    globalThis.location.reload();
    return true;
  } catch (_) {
    // sessionStorage unavailable (private browsing, etc.) — skip auto-reload
    return false;
  }
}

/** `key` started: its code is fine, so a later deploy may earn it a reload again. */
function clearStaleChunkReload(key) {
  try {
    const reloaded = reloadedScenes();
    if (!reloaded.includes(key)) return;
    const left = reloaded.filter((k) => k !== key);
    if (left.length) globalThis.sessionStorage.setItem(CHUNK_RELOAD_KEY, left.join(','));
    else globalThis.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
  } catch (_) {}
}

// Backward-compat alias for existing tests
export const __resetSceneLoaderForTests = resetTransitionLocks;
