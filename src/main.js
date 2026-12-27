import './utils/storageGuard.js';
import { showUpdateToast } from './ui/UpdateToast.js';
import { askAboutUnreadableBackup } from './ui/BackupUnreadablePrompt.js';
import { installRunSupersededNotice } from './ui/RunSupersededNotice.js';
import { installAchievementToasts } from './ui/AchievementToast.js';
import { restoreAccountAchievements } from './engine/AchievementStore.js';
import { ownRecoveryInput, installDOMDragRelease } from './utils/domInputBoundary.js';
import { UI_PALETTE } from './utils/uiStyles.js';
import { installAudioRecovery } from './utils/audioRecovery.js';
// Rogue Dawn - Entry Point

import Phaser from 'phaser';
import { installSeedSafeCanvasTextures } from './utils/seedSafeCanvasTextures.js';
import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/cinzel/latin-500.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/cinzel/latin-900.css';
import './ui/styles.css';
import { enableSceneVeil } from './utils/sceneVeil.js';
import { installPixelFontGrid } from './utils/pixelFontGrid.js';
import { installCrispCanvasText } from './utils/crispCanvasText.js';
import { BootScene } from './scenes/BootScene.js';
import { supabase, signUp, signIn, getSession } from './cloud/supabaseClient.js';
import {
  fetchAllToLocalStorage,
  getCloudSyncStatus,
  isCloudHydrationComplete,
} from './cloud/CloudSync.js';
import { getStartupFlags } from './utils/runtimeFlags.js';
import { MobileControls } from './utils/MobileControls.js';
import { GamepadReader } from './utils/GamepadReader.js';
import { INPUT_ACTION_EVENT } from './utils/InputActions.js';
import { dispatchInputAction } from './utils/inputFocus.js';
import {
  getStartupTelemetry,
  initStartupTelemetry,
  markStartup,
} from './utils/startupTelemetry.js';
import { reportAsyncError } from './utils/errorReporter.js';
import { createStartupViewportGuard } from './utils/startupViewportGuard.js';
import { createViewportReconciler } from './utils/viewportReconciler.js';
import { requireAuthUser } from './auth/requireAuthUser.js';
import { createRuntimeFatalRecovery, getSceneGuardRuntimeContext } from './utils/SceneGuard.js';
import { recordAudioFault } from './utils/audioDeviceFaults.js';
import { registerSW } from 'virtual:pwa-register';
import { readSlotMilestones, selectTitleVariant } from './art/keyart/titleVariant.js';
import { throttledRead } from './utils/throttledRead.js';
import { applyPortraitQuery, installPortraitUi } from './utils/portraitBattle.js';
import { installSaveLifecycle } from './utils/saveLifecycle.js';
import { installAndroidBackButton } from './utils/androidBackButton.js';
import { nativeCapacitor, startNativeSaveMirror } from './utils/nativeSaveMirror.js';
import { GAME_TITLE } from './utils/gameIdentity.js';
import { setWornOutfitSource } from './ui/lordOutfitArt.js';
import { setStillRoot } from './utils/motionRoot.js';

// Module-level cloud state accessible by scenes via import
export let cloudState = null;
const GAME_BOOT_FLAG = '__emblemRogueGameBooted';
const GAME_INSTANCE_KEY = '__emblemRogueGame';
const SHARED_AUDIO_CTX_KEY = '__emblemRogueSharedAudioContext';
const STARTUP_FLAG_STORAGE_KEY = 'emblem_rogue_startup_flags';
const startupFlags = getStartupFlags();
// Portrait mode is on by default on phones; `?portrait=0|1` turns it off or on for this
// device (the escape hatch). `portrait-ui` on <html> then follows the phone for the
// life of the page.
applyPortraitQuery();
installPortraitUi();
if (startupFlags.isMobile) document.documentElement.classList.add('touch-ui');
// Reduce motion reaches the page's own stylesheets through one root class
// (utils/motionRoot): set here from the saved setting (else the device's) for the sign-in
// gate, then kept in step with the settings once Boot has them.
setStillRoot(readAuthReducedMotion());
// Desktop only (the Mac playtest report): Press Start 2P on whole device pixels
// (Retina, browser zoom), and smooth downsampling for supersampled canvas text.
// Touch builds keep the playtested phone sizes and sampling. Presentation only.
if (!startupFlags.isMobile) {
  installPixelFontGrid(window);
  installCrispCanvasText(Phaser);
}
if (import.meta.env.DEV && new URLSearchParams(location.search).get('mobilePreview') === '1') {
  document.documentElement.classList.add('mobile-preview');
  document.title = `${GAME_TITLE} · Mobile preview`;
}

const CLOUD_SYNC_TIMEOUT_MS = startupFlags.mobileSafeBoot ? 1200 : 1500;
const BOOT_WATCHDOG_TIMEOUT_MS = startupFlags.mobileSafeBoot ? 30000 : 22000;
const STARTUP_VIEWPORT_GUARD_TIMEOUT_MS = Math.max(
  BOOT_WATCHDOG_TIMEOUT_MS,
  startupFlags.mobileSafeBoot ? 18000 : 14000,
);
// iOS app only: read the durable native save mirror back before anything reads
// a save (see nativeSaveMirror.js). Web builds keep their synchronous boot.
const nativeSavesReady = nativeCapacitor(globalThis)
  ? startNativeSaveMirror({
      onUnreadable: askAboutUnreadableBackup,
      log: (event, data) => markStartup(`save_mirror_${event}`, data || {}),
    }).catch(() => null)
  : null;
// Persist on page hide / pagehide / freeze / app pause (all platforms).
installSaveLifecycle();

/** Boot once native saves are read back (immediately on the web). */
function bootGameWhenSavesReady(user) {
  if (!nativeSavesReady) return bootGame(user);
  return nativeSavesReady.then(() => bootGame(user));
}

const startupQuery = new URLSearchParams(globalThis?.location?.search || '');
const devStartupRequested = startupQuery.has('qaStep') || startupQuery.has('devScene');

initStartupTelemetry({
  isMobile: startupFlags.isMobile,
  isIOSSafari: startupFlags.isIOSSafari,
  mobileSafeBoot: startupFlags.mobileSafeBoot,
  reducedPreload: startupFlags.reducedPreload,
  startupViewportGuard: startupFlags.startupViewportGuard,
});

const startupViewportGuard = createStartupViewportGuard({
  enabled: startupFlags.startupViewportGuard,
  timeoutMs: STARTUP_VIEWPORT_GUARD_TIMEOUT_MS,
  mark: markStartup,
  gameGetter: () => window[GAME_INSTANCE_KEY],
});
let startupActivationWindowOpen = true;

function hasGameBootStarted() {
  return !!(window[GAME_BOOT_FLAG] || window[GAME_INSTANCE_KEY]);
}

function closeStartupActivationWindow() {
  startupActivationWindowOpen = false;
}

function activateStartupViewportGuard(reason) {
  const gameBootStarted = hasGameBootStarted();
  if (!startupActivationWindowOpen || gameBootStarted) {
    markStartup('startup_viewport_guard_activate_skipped', {
      reason,
      startupWindowOpen: startupActivationWindowOpen,
      gameBootStarted,
    });
    return false;
  }
  return startupViewportGuard.activate(reason);
}

function shouldIgnoreLateSessionRestore() {
  return !startupActivationWindowOpen || hasGameBootStarted();
}

function installDevDiagnostics() {
  const host = globalThis?.location?.hostname;
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';
  let forced = false;
  try {
    const raw = globalThis?.localStorage?.getItem('emblem_rogue_audio_diag');
    forced = raw === '1' || raw === 'true';
  } catch (_) {}
  if (!isLocalHost && !forced) return;

  window.__emblemDumpStartupTelemetry = (filter = null) => {
    const telemetry = getStartupTelemetry();
    if (!telemetry) {
      console.info('[StartupDiag] telemetry unavailable');
      return null;
    }
    const markers = Array.isArray(telemetry.markers) ? telemetry.markers : [];
    const filtered =
      typeof filter === 'string' && filter.length > 0
        ? markers.filter((m) => String(m?.name || '').includes(filter))
        : markers;
    const rows = filtered.map((m, idx) => ({
      idx,
      name: m?.name || null,
      at: Number.isFinite(m?.at) ? Math.round(m.at) : null,
      data: m?.data || {},
    }));
    console.info('[StartupDiag] markers:', rows);
    return rows;
  };

  window.__emblemDumpAudioDiag = async () => {
    const all = window.__emblemDumpStartupTelemetry('audio_diag') || [];
    const asyncErrors = window.__emblemDumpStartupTelemetry('async_error') || [];
    const summary = {
      audioDiagCount: all.length,
      asyncErrorCount: asyncErrors.length,
    };
    console.info('[StartupDiag] audio summary:', summary);
    const audio = window.__emblemRogueGame?.registry?.get?.('audio')?.getAudioDiagnostics?.();
    const controller = navigator.serviceWorker?.controller?.scriptURL || null;
    let registration;
    try {
      registration = await navigator.serviceWorker?.getRegistration?.();
    } catch {
      /* Diagnostics must also work without service-worker access. */
    }
    return {
      summary,
      audioDiag: all,
      asyncErrors,
      audio,
      serviceWorker: {
        controller,
        active: registration?.active?.scriptURL || null,
        waiting: registration?.waiting?.scriptURL || null,
      },
    };
  };
}
installDevDiagnostics();

function enableSafeBootAndReload() {
  try {
    const raw = localStorage.getItem(STARTUP_FLAG_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const next = {
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
      mobileSafeBoot: true,
      reducedPreload: true,
    };
    localStorage.setItem(STARTUP_FLAG_STORAGE_KEY, JSON.stringify(next));
    delete globalThis.__emblemRogueStartupFlags;
    markStartup('startup_safe_mode_enabled', next);
  } catch (_) {
    markStartup('startup_safe_mode_enable_failed');
  }
  window.location.reload();
}

const runtimeFatalRecovery = createRuntimeFatalRecovery({
  mark: markStartup,
  report: reportAsyncError,
  onSafeReload: enableSafeBootAndReload,
});

function showBootRecoveryOverlay(message) {
  if (document.getElementById('boot-recovery-overlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'boot-recovery-overlay';
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.background = 'rgba(0, 0, 0, 0.78)';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.zIndex = '99999';

  const panel = document.createElement('div');
  panel.style.background = UI_PALETTE.panel;
  panel.style.border = `1px solid ${UI_PALETTE.lineStrong}`;
  panel.style.padding = '16px';
  panel.style.maxWidth = '420px';
  panel.style.fontFamily = 'Arial, sans-serif';
  panel.style.width = 'min(90vw, 460px)';
  panel.style.maxHeight = '90dvh';
  panel.style.overflowY = 'auto';
  panel.style.overflowWrap = 'anywhere';
  panel.style.color = UI_PALETTE.text;
  panel.style.textAlign = 'center';
  const heading = document.createElement('div');
  heading.style.cssText = `font-size:18px; color:${UI_PALETTE.warn}; margin-bottom:12px;`;
  heading.textContent = 'Startup Taking Too Long';
  panel.appendChild(heading);

  const body = document.createElement('div');
  body.style.cssText = `font-size:14px; line-height:1.5; color:${UI_PALETTE.text}; margin-bottom:16px;`;
  body.textContent = message;
  panel.appendChild(body);

  const retryBtn = document.createElement('button');
  retryBtn.textContent = 'Reload';
  retryBtn.style.margin = '0 8px';
  retryBtn.style.padding = '8px 12px';
  retryBtn.style.font = '14px Arial, sans-serif';
  retryBtn.style.minHeight = '44px';
  retryBtn.style.borderRadius = '0';
  retryBtn.style.background = UI_PALETTE.raised;
  retryBtn.style.color = UI_PALETTE.text;
  retryBtn.style.border = `1px solid ${UI_PALETTE.lineStrong}`;
  retryBtn.style.marginBottom = '8px';
  retryBtn.style.cursor = 'pointer';
  retryBtn.onclick = () => {
    markStartup('boot_watchdog_reload');
    window.location.reload();
  };

  const safeBtn = document.createElement('button');
  safeBtn.textContent = 'Reload Safe Mode';
  safeBtn.style.margin = '0 8px';
  safeBtn.style.padding = '8px 12px';
  safeBtn.style.font = '14px Arial, sans-serif';
  safeBtn.style.minHeight = '44px';
  safeBtn.style.borderRadius = '0';
  safeBtn.style.background = UI_PALETTE.raised;
  safeBtn.style.color = UI_PALETTE.text;
  safeBtn.style.border = `1px solid ${UI_PALETTE.lineStrong}`;
  safeBtn.style.marginBottom = '8px';
  safeBtn.style.cursor = 'pointer';
  safeBtn.onclick = () => {
    markStartup('boot_watchdog_safe_reload');
    enableSafeBootAndReload();
  };

  panel.appendChild(retryBtn);
  panel.appendChild(safeBtn);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  overlay.releaseInput = ownRecoveryInput(overlay);
}

function hideBootRecoveryOverlay() {
  const overlay = document.getElementById('boot-recovery-overlay');
  if (overlay) {
    overlay.releaseInput?.();
    overlay.remove();
  }
}

// Passive bottom-right toast shown when a freshly deployed service worker is waiting.
// registerType is 'prompt' (see vite.config.js) so the new build never swaps under a
// live run — it activates only when the user chooses. onReload calls updateSW(true),
// which skipWaiting()s the waiting worker and reloads THIS client. Dismiss hides it for
// this page load only; onNeedRefresh fires again next load while the worker still waits.
// Register the service worker exactly once (the in-bundle import stops the plugin from
// injecting its own registerSW.js). No-ops gracefully in dev where the SW is disabled.
const updateSW = registerSW({
  onNeedRefresh() {
    showUpdateToast(() => updateSW(true));
  },
});

// The achievement card (ui/AchievementToast.js): told once each meta write that earned one lands.
installAchievementToasts();

function hasReachedStartupTarget() {
  const telemetry = getStartupTelemetry();
  const markers = telemetry?.markers || [];
  const reachedTitle = markers.some(
    (m) => m.name === 'title_scene_create' || m.name === 'first_interactive_frame',
  );
  if (reachedTitle) return true;
  if (!devStartupRequested) return false;

  // 'boot_dev_route' fires BEFORE the transition is attempted and
  // 'scene_lazy_load_complete' fires when the chunk loads, BEFORE
  // scene.start() — accepting either let hung dev-route boots satisfy the
  // watchdog. Only the post-start completion marker counts.
  return markers.some((m) => m?.name === 'boot_dev_route_complete');
}

function installStartupErrorHooks() {
  window.addEventListener('error', (event) => {
    markStartup('window_error', {
      message: event?.message || 'unknown',
      file: event?.filename || null,
      line: event?.lineno || null,
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    markStartup('window_unhandled_rejection', {
      message: reason?.message || String(reason || 'unknown'),
    });
  });
}

function installBootWatchdog() {
  const started = performance.now();
  let recoveryVisible = false;
  const monitor = window.setInterval(() => {
    if (hasReachedStartupTarget()) {
      startupViewportGuard.stop('startup_target_reached');
      if (recoveryVisible) markStartup('boot_watchdog_recovered_after_timeout');
      hideBootRecoveryOverlay();
      window.clearInterval(monitor);
      return;
    }
    if (performance.now() - started < BOOT_WATCHDOG_TIMEOUT_MS) return;
    const boot = window[GAME_INSTANCE_KEY]?.scene?.getScene?.('Boot');
    // A slow connection with live byte/file progress is still working. Do not
    // overlay the loader with reload actions just because boot crossed a timer.
    if (
      boot?._preloadComplete === false &&
      performance.now() - boot._lastPreloadProgressAt < 30000
    ) {
      if (recoveryVisible) {
        hideBootRecoveryOverlay();
        recoveryVisible = false;
      }
      return;
    }
    if (recoveryVisible) return;
    recoveryVisible = true;
    startupViewportGuard.stop('boot_watchdog_timeout');
    markStartup('boot_watchdog_timeout', { timeoutMs: BOOT_WATCHDOG_TIMEOUT_MS });
    const timeoutMessage = devStartupRequested
      ? 'Startup has stopped making progress. You can keep waiting, reload, or try safe mode.'
      : 'Loading has stopped making progress. You can keep waiting, reload, or try safe mode.';
    showBootRecoveryOverlay(timeoutMessage);
  }, 1000);
}
installStartupErrorHooks();

// Create Web Audio context early so Phaser always reuses it (starts suspended).
// Call unlockAudio() during a user gesture to resume it before Phaser boots.
const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
const sharedAudioContext =
  window[SHARED_AUDIO_CTX_KEY] || (AudioContextCtor ? new AudioContextCtor() : null);
if (sharedAudioContext) window[SHARED_AUDIO_CTX_KEY] = sharedAudioContext;

// iOS routes Web Audio to the "ambient" channel, which the hardware ring/silent
// switch mutes (HTML media elements + Spotify/YouTube use the "media" channel and are
// exempt). Declaring the session "playback" promotes our audio to the media channel so
// game music plays even on silent. Safari 16.4+ / iOS 17+; feature-detected, no-op elsewhere.
function configureAudioSessionForPlayback() {
  try {
    if (navigator?.audioSession && 'type' in navigator.audioSession) {
      navigator.audioSession.type = 'playback';
    }
  } catch (_) {}
}

// Foreground recovery is bounded, with a gesture retry when iOS requires it.
configureAudioSessionForPlayback();
const disposeAudioRecovery = installAudioRecovery(sharedAudioContext, {
  document,
  window,
  configure: configureAudioSessionForPlayback,
  // A refused resume (iOS: "Failed to start the audio device") is kept locally;
  // the next gesture or return to the foreground tries again after the cooldown.
  onFailure: (error) =>
    recordAudioFault(error, {
      source: 'resume',
      sceneKey: getSceneGuardRuntimeContext().sceneKey,
    }),
});
if (import.meta.hot) import.meta.hot.dispose(disposeAudioRecovery);

// Returns a promise that settles when the AudioContext resume settles, bounded to
// 250ms so a gesture-synchronous boot is never noticeably delayed. Awaiting this
// before bootGame() lets the context reach 'running' before Phaser's
// WebAudioSoundManager snapshots `locked` at construction — otherwise it initializes
// locked=true (state still 'suspended') and TitleScene shows "TAP FOR SOUND" until a
// second input, even though the user just tapped.
function unlockAudio() {
  configureAudioSessionForPlayback();
  try {
    if (sharedAudioContext && sharedAudioContext.state !== 'running') {
      return Promise.race([
        (
          sharedAudioContext.__audioResumeGate?.request({ gesture: true }) ??
          sharedAudioContext.resume()
        ).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]);
    }
  } catch (_) {}
  return Promise.resolve();
}

async function startCloudPull(userId, mode) {
  markStartup('cloud_sync_gate_start', { mode, timeoutMs: CLOUD_SYNC_TIMEOUT_MS });
  const result = await fetchAllToLocalStorage(userId, { timeoutMs: CLOUD_SYNC_TIMEOUT_MS });
  markStartup('cloud_sync_gate_done', { mode });
  return result;
}

const BACKGROUND_REFETCH_TIMEOUT_MS = 10000;
const BACKGROUND_REFETCH_MAX_ATTEMPTS = 3;
const BACKGROUND_REFETCH_BACKOFF_MS = [2000, 4000];

// The boot gate uses a short timeout so slow networks don't block startup, which
// means the player can boot with stale/empty local slots. Keep retrying in the
// background with realistic timeouts until a full fetch succeeds — the merge
// guards in CloudSync make late application safe.
async function backgroundCloudRefetch(userId, mode) {
  for (let attempt = 1; attempt <= BACKGROUND_REFETCH_MAX_ATTEMPTS; attempt++) {
    try {
      const result = await fetchAllToLocalStorage(userId, {
        timeoutMs: BACKGROUND_REFETCH_TIMEOUT_MS,
      });
      if (isCloudHydrationComplete(result)) {
        markStartup('cloud_sync_background_complete', { mode, attempt });
        return;
      }
    } catch (err) {
      reportAsyncError(`cloud_sync_background_${mode}`, err, { mode, attempt });
    }
    const backoff = BACKGROUND_REFETCH_BACKOFF_MS[attempt - 1];
    if (backoff != null) await new Promise((resolve) => setTimeout(resolve, backoff));
  }
  markStartup('cloud_sync_background_exhausted', { mode });
}

function bootGame(user) {
  if (hasGameBootStarted()) return false;
  // Ensure the guard is active at boot time even if a long pre-boot gate
  // outlived a prior activation window.
  activateStartupViewportGuard('boot_game_preflight');
  closeStartupActivationWindow();
  window[GAME_BOOT_FLAG] = true;
  markStartup('phaser_boot_start', { hasUser: !!user });
  installBootWatchdog();

  if (user) {
    restoreAccountAchievements(user.id); // what it left here at sign-out, before a slot loads
    cloudState = {
      userId: user.id,
      displayName: user.user_metadata?.display_name || 'Player',
      syncStatus: getCloudSyncStatus(),
    };
  }

  // Stop auth screen animation + music before Phaser takes over
  startupViewportGuard.beforeBootGame();
  authBackdrop?.destroy();
  authBackdrop = null;
  if (window.stopAuthScreen) window.stopAuthScreen();

  // Remove auth listeners to prevent stale handlers from re-triggering
  authSkip.removeEventListener('click', handleSkip);
  authForm.removeEventListener('submit', handleSubmit);

  document.getElementById('auth-overlay').style.display = 'none';
  document.getElementById('game-wrapper').style.display = 'flex';
  document.getElementById('game-container').style.display = 'block';

  const config = {
    type: Phaser.AUTO,
    width: 640,
    height: 480,
    pixelArt: true,
    backgroundColor: '#0a0c1e',
    parent: 'game-container',
    scene: [BootScene],
    callbacks: { preBoot: (game) => installSeedSafeCanvasTextures(game.textures) },
    audio: sharedAudioContext
      ? {
          disableWebAudio: false,
          context: sharedAudioContext,
        }
      : {
          disableWebAudio: true,
        },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
  };

  window[GAME_INSTANCE_KEY] = new Phaser.Game(config);
  // The Wardrobe: portraits and map sprites read what the open slot's lords wear.
  const game = window[GAME_INSTANCE_KEY];
  setWornOutfitSource((lordName) => game.registry?.get?.('meta')?.wornLordOutfit?.(lordName));
  enableSceneVeil();
  installRunSupersededNotice(game);
  installDOMDragRelease(window[GAME_INSTANCE_KEY]);
  startupViewportGuard.reconcileNow('phaser_boot_complete');

  // Global gamepad reader: polls each game step and broadcasts device-independent
  // input actions on game.events; scenes subscribe regardless of input device.
  // `?gamepadSim` lets e2e/dev inject a scripted fake pad via window.__gamepadSim.
  const gamepadSimEnabled =
    typeof location !== 'undefined' && new URLSearchParams(location.search).has('gamepadSim');
  const gamepadReader = new GamepadReader({
    getPads: () => {
      if (gamepadSimEnabled && window.__gamepadSim?.pads) return window.__gamepadSim.pads;
      return typeof navigator !== 'undefined' && navigator.getGamepads
        ? navigator.getGamepads()
        : [];
    },
    dispatch: (action, payload) =>
      window[GAME_INSTANCE_KEY].events.emit(INPUT_ACTION_EVENT, action, payload),
  });
  window[GAME_INSTANCE_KEY].events.on('step', (time) => gamepadReader.poll(time));
  // Bridge the bus to the LIFO input-focus stack: only the topmost scope (active
  // scene, or an overlay above it) receives each action. Scenes/overlays register
  // scopes via pushInputScope/popInputScope rather than subscribing here directly.
  window[GAME_INSTANCE_KEY].events.on(INPUT_ACTION_EVENT, dispatchInputAction);
  // The Android app's system Back is the same Cancel (the title's root menu: leave).
  installAndroidBackButton({
    dispatch: (action) => window[GAME_INSTANCE_KEY].events.emit(INPUT_ACTION_EVENT, action),
  });

  if (startupFlags.isMobile) {
    new MobileControls(window[GAME_INSTANCE_KEY]).show();
  }
  const viewportReconciler = createViewportReconciler({
    enabled: startupFlags.isMobile,
    gameGetter: () => window[GAME_INSTANCE_KEY],
    mark: markStartup,
  });
  viewportReconciler.start();
  markStartup('phaser_boot_complete');
  runtimeFatalRecovery.arm();
  return true;
}

// --- Auth UI ---

const authOverlay = document.getElementById('auth-overlay');
const authForm = document.getElementById('auth-form');
const authUsername = document.getElementById('auth-username');
const authPassword = document.getElementById('auth-password');
const authSubmit = document.getElementById('auth-submit');
const authError = document.getElementById('auth-error');
const authToggle = document.getElementById('auth-toggle');
const authSkip = document.getElementById('auth-skip');

let isRegisterMode = false;

// The auth gate shows The Hollow Sun through the same backdrop helper as the title.
// It is decoration: loaded lazily, never awaited, and skipped once the game boots.
let authBackdrop = null;
// The backdrop's frame loop asks every frame; the saved setting is parsed at most twice a second.
const authReducedMotion = throttledRead(readAuthReducedMotion);
function readAuthReducedMotion() {
  try {
    const saved = JSON.parse(localStorage.getItem('emblem_rogue_settings') || '{}');
    if (typeof saved.reduceMotion === 'boolean') return saved.reduceMotion;
  } catch (_) {}
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
function mountAuthBackdrop() {
  const host = document.getElementById('auth-wrapper');
  const canvas = document.getElementById('auth-bg');
  if (!host || !canvas) return;
  import('./art/keyart/keyArtBackdrop.js')
    .then(({ mountKeyArtBackdrop }) => {
      if (hasGameBootStarted() || !canvas.isConnected || authBackdrop) return;
      const coarse = !!window.matchMedia?.('(pointer: coarse)').matches;
      authBackdrop = mountKeyArtBackdrop(host, {
        canvas,
        variant: selectTitleVariant(readSlotMilestones()),
        reducedMotion: authReducedMotion,
        maxCrop: coarse ? 1.3 : 1.12,
        // Portrait crops to a narrow strip: keep the Hollow Sun in it.
        anchor: ({ width, height }) => (height > width ? { anchorX: 0.72 } : {}),
      });
    })
    .catch(() => {
      markStartup('auth_backdrop_unavailable');
    });
}

if (!supabase) {
  // Local-only by default; no session restoration or cloud pulls.
  authOverlay.style.display = 'none';
  markStartup('local_play_boot');
  bootGameWhenSavesReady(null);
} else {
  authOverlay.style.display = 'flex';
  mountAuthBackdrop();
  // Cloud-enabled builds only: check existing session
  getSession()
    .then(async (session) => {
      if (session) {
        if (shouldIgnoreLateSessionRestore()) {
          markStartup('session_restore_ignored_after_boot');
          return;
        }
        activateStartupViewportGuard('session_restore');
        // Local saves (and any native read-back) settle before a cloud pull.
        if (nativeSavesReady) await nativeSavesReady;
        let pullResult;
        try {
          pullResult = await startCloudPull(session.user.id, 'session');
        } catch (_) {
          markStartup('cloud_sync_gate_fallback', { mode: 'session' });
        }
        if (shouldIgnoreLateSessionRestore()) {
          markStartup('session_restore_ignored_after_boot');
          return;
        }
        const didBoot = bootGame(session.user);
        if (!didBoot) {
          markStartup('session_restore_ignored_after_boot');
          return;
        }
        if (!isCloudHydrationComplete(pullResult)) {
          void backgroundCloudRefetch(session.user.id, 'session');
        }
      }
      // else: show auth overlay (already visible)
    })
    .catch(() => {
      // Supabase unreachable - show auth overlay
      markStartup('session_check_failed');
    });
}

authToggle.addEventListener('click', () => {
  isRegisterMode = !isRegisterMode;
  authSubmit.textContent = isRegisterMode ? 'Register' : 'Log In';
  authToggle.textContent = isRegisterMode
    ? 'Already have an account? Log In'
    : "Don't have an account? Register";
  authError.textContent = '';
});

async function handleSkip() {
  if (!document.getElementById('offline-confirm')?.open) {
    const dialog = document.getElementById('offline-confirm');
    dialog.showModal();
    dialog.querySelector('[data-offline-cancel]').focus();
    return;
  }
  document.getElementById('offline-confirm').close();
  // Await the unlock (bounded to 250ms) so the AudioContext is 'running' before
  // bootGame() constructs Phaser — otherwise TitleScene shows a stale "TAP FOR
  // SOUND" hint even though this click already unlocked audio.
  await unlockAudio();
  activateStartupViewportGuard('offline_skip');
  if (nativeSavesReady) await nativeSavesReady;
  bootGame(null);
}

const offlineConfirm = document.getElementById('offline-confirm');
offlineConfirm.querySelector('[data-offline-cancel]').addEventListener('click', () => {
  offlineConfirm.close();
  authSkip.focus();
});
offlineConfirm.querySelector('[data-offline-continue]').addEventListener('click', handleSkip);

async function handleSubmit(e) {
  e.preventDefault();
  // Consistent with the Skip path; the submit gesture makes the resume settle fast
  // (well under the 250ms cap), and the cloud round-trip below gives further margin.
  await unlockAudio();
  activateStartupViewportGuard(isRegisterMode ? 'register_submit' : 'login_submit');
  authError.textContent = '';
  authSubmit.disabled = true;
  authSubmit.textContent = 'Loading...';

  const username = authUsername.value.trim();
  const password = authPassword.value;

  try {
    let result;
    if (isRegisterMode) {
      result = await signUp(username, password);
    } else {
      result = await signIn(username, password);
    }

    const user = requireAuthUser(result);
    if (nativeSavesReady) await nativeSavesReady;
    let cloudPullResult;
    try {
      cloudPullResult = await startCloudPull(user.id, 'login');
    } catch (_) {
      markStartup('cloud_sync_gate_fallback', { mode: 'login' });
    }
    const didBoot = bootGame(user);
    if (didBoot && !isCloudHydrationComplete(cloudPullResult)) {
      void backgroundCloudRefetch(user.id, 'login');
    }
  } catch (err) {
    startupViewportGuard.stop('auth_submit_error');
    authError.textContent = err.message || 'Authentication failed';
    authSubmit.disabled = false;
    authSubmit.textContent = isRegisterMode ? 'Register' : 'Log In';
  }
}

authSkip.addEventListener('click', handleSkip);
authForm.addEventListener('submit', handleSubmit);
