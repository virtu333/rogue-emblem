import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { showTransitionRecoveryPrompt } from '../src/ui/TransitionRecoveryPrompt.js';
import { transitionToScene, TRANSITION_REASONS } from '../src/utils/SceneRouter.js';
import { resetTransitionLocks } from '../src/utils/sceneLoader.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { buttonNamed, buttonNames, installMenuDom, menuScene, press } from './helpers/menuDom.js';

// ---- Mock deps used by TransitionRecoveryPrompt ----
vi.mock('../src/utils/SceneRouter.js', () => ({
  TRANSITION_REASONS: {
    SAVE_EXIT: 'save_exit',
    ABANDON_RUN: 'abandon_run',
    BACK: 'back',
    VICTORY: 'victory',
    DEFEAT: 'defeat',
    RETRY: 'retry',
  },
  transitionToScene: vi.fn().mockResolvedValue(true),
}));
vi.mock('../src/utils/sceneLoader.js', () => ({
  resetTransitionLocks: vi.fn(),
}));

let dom;
beforeEach(() => {
  vi.clearAllMocks();
  transitionToScene.mockResolvedValue(true);
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const mockScene = (extra = {}) =>
  menuScene({
    scene: { start: vi.fn() },
    gameData: {},
    pauseOverlay: { visible: false },
    ...extra,
  });

const prompts = () => dom.host.querySelectorAll('.re-live-menu');
const status = () => prompts()[0].querySelector('[role="status"]').textContent;

// ---- The prompt, under each scene's guard ----

describe.each([
  ['Battle', 'pauseTransitionRecovery', TRANSITION_REASONS.SAVE_EXIT],
  ['NodeMap', 'nodeMapTransitionRecovery', TRANSITION_REASONS.ABANDON_RUN],
])('showTransitionRecoveryPrompt (%s guard)', (_name, guardKey, reason) => {
  const show = (scene, extra = {}) =>
    showTransitionRecoveryPrompt(scene, {
      reason,
      guardKey,
      titleData: { gameData: scene.gameData },
      ...extra,
    });

  it('asks once: Retry or Reload, held under its guard key', () => {
    const scene = mockScene();
    const group = show(scene);
    expect(group.length).toBeGreaterThan(0);
    expect(scene[guardKey]).toBe(group);
    expect(buttonNames(prompts()[0])).toEqual(['Retry', 'Reload']);
    expect(status()).toMatch(/could not return to the title/);

    expect(show(scene)).toBeNull();
    expect(scene[guardKey]).toBe(group);
    expect(prompts()).toHaveLength(1);
  });

  it('a cleared guard allows a new prompt', () => {
    const scene = mockScene();
    scene[guardKey] = null; // the scene's init() / create() reset
    expect(show(scene)).not.toBeNull();
  });

  it('is taken away with the scene, which can then ask again', () => {
    const scene = mockScene();
    show(scene);
    scene.events.emit('shutdown');
    expect(prompts()).toHaveLength(0);
    expect(scene[guardKey]).toBeNull();
    expect(activeInputOwner()).toBe(null);
    expect(show(scene)).not.toBeNull();
  });

  it('clears the stale pauseOverlay ref only when overlayKey names it', () => {
    const kept = mockScene({ pauseOverlay: { visible: true } });
    show(kept);
    expect(kept.pauseOverlay).toEqual({ visible: true });
    const cleared = mockScene({ pauseOverlay: { visible: true } });
    show(cleared, { overlayKey: 'pauseOverlay' });
    expect(cleared.pauseOverlay).toBeNull();
  });
});

// ---- Tests: PauseOverlay rejection safety (via the real menu) ----

describe('PauseOverlay async callback rejection safety', () => {
  let consoleError;
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  /** Opens the menu with these callbacks and presses the named tiles in turn. */
  async function pauseAndPress(callbacks, ...names) {
    new PauseOverlay(menuScene(), { onResume: vi.fn(), ...callbacks }).show();
    for (const name of names) press(dom.host.querySelector('.mp-backdrop'), name);
    await settle();
  }

  it('Save & Return to Title sync throw caught by production wrapper', async () => {
    const error = new Error('transition kaboom');
    await pauseAndPress(
      {
        onSaveAndExit: () => {
          throw error;
        }, // sync throw — no onSaveAndExitWarning → direct path
      },
      'Save & Return to Title',
    );
    expect(consoleError).toHaveBeenCalledWith('[PauseOverlay] onSaveAndExit rejected:', error);
  });

  it('Save & Return to Title async rejection caught by production wrapper', async () => {
    const error = new Error('async kaboom');
    await pauseAndPress({ onSaveAndExit: () => Promise.reject(error) }, 'Save & Return to Title');
    expect(consoleError).toHaveBeenCalledWith('[PauseOverlay] onSaveAndExit rejected:', error);
  });

  it('Abandon Run rejection caught through confirm dialog', async () => {
    const error = new Error('abandon kaboom');
    await pauseAndPress({ onAbandon: () => Promise.reject(error) }, 'Abandon Run', 'Abandon run');
    expect(consoleError).toHaveBeenCalledWith('[PauseOverlay] onAbandon rejected:', error);
  });

  it('Save & Return to Title warning-confirm rejection caught', async () => {
    const error = new Error('warning confirm kaboom');
    await pauseAndPress(
      {
        onSaveAndExit: () => Promise.reject(error),
        onSaveAndExitWarning: 'Battle Progress Will Be Lost',
      },
      'Save & Return to Title',
      'Save & return',
    );
    expect(consoleError).toHaveBeenCalledWith('[PauseOverlay] onSaveAndExit rejected:', error);
  });
});

// ---- Tests: TransitionRecoveryPrompt button behavior ----

describe('showTransitionRecoveryPrompt button behavior', () => {
  const titleData = { gameData: {} };
  const open = () => {
    const scene = mockScene();
    showTransitionRecoveryPrompt(scene, {
      reason: TRANSITION_REASONS.SAVE_EXIT,
      guardKey: 'pauseTransitionRecovery',
      titleData,
    });
    const root = prompts()[0];
    return { scene, root, retry: buttonNamed(root, 'Retry'), reload: buttonNamed(root, 'Reload') };
  };

  it('Retry frees the transition locks and goes to Title once, however often it is pressed', () => {
    const { scene, root, retry, reload } = open();
    press(root, 'Retry');
    retry.onclick(); // a second press while the first is on its way

    expect(resetTransitionLocks).toHaveBeenCalledWith(scene);
    expect(transitionToScene).toHaveBeenCalledTimes(1);
    expect(transitionToScene).toHaveBeenCalledWith(scene, 'Title', titleData, {
      reason: TRANSITION_REASONS.SAVE_EXIT,
    });
    expect(status()).toBe('Returning to title…');
    expect([retry.disabled, reload.disabled]).toEqual([true, true]);
  });

  it('Retry starts Title itself when the transition is refused', async () => {
    transitionToScene.mockResolvedValueOnce(false);
    const { scene, root } = open();
    press(root, 'Retry');
    await settle();
    expect(scene.scene.start).toHaveBeenCalledWith('Title', titleData);
  });

  it('Retry can be pressed again after a transition that throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    transitionToScene.mockRejectedValueOnce(new Error('boom'));
    const { scene, root, retry } = open();
    press(root, 'Retry');
    await settle();
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
    expect(retry.disabled).toBe(false);
    expect(status()).toMatch(/Try again or Reload/);
    press(root, 'Retry');
    await settle();
    expect(transitionToScene).toHaveBeenCalledTimes(2);
    expect(scene.scene.start).not.toHaveBeenCalled();
  });

  it('Reload reloads the page', () => {
    const reload = vi.fn();
    window.location = { reload };
    press(open().root, 'Reload');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('Cancel leaves it open: there is nothing to go back to', () => {
    open();
    dispatchInputAction(InputAction.CANCEL);
    expect(prompts()).toHaveLength(1);
    expect(status()).toBe('Choose Retry or Reload to continue.');
  });
});

// ---- Tests: Scene wrapper arg wiring (runtime) ----

describe('Scene recovery wrapper arg wiring', () => {
  function extractMethod(source, methodName) {
    const rx = new RegExp(`\\b${methodName}\\s*\\([^)]*\\)\\s*\\{`);
    const match = rx.exec(source);
    if (!match) return null;
    let i = match.index + match[0].length;
    let depth = 1;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    return source.slice(match.index, i);
  }

  function loadWrapperMethod(filePath, methodName, promptSpy) {
    const src = readFileSync(path.resolve(filePath), 'utf8');
    const methodSrc = extractMethod(src, methodName);
    expect(methodSrc).not.toBeNull();
    return Function(
      'showTransitionRecoveryPrompt',
      'TRANSITION_REASONS',
      `return ({ ${methodSrc} }).${methodName};`,
    )(promptSpy, TRANSITION_REASONS);
  }

  it('BattleScene.showPauseTransitionRecovery forwards correct helper args', () => {
    const promptSpy = vi.fn();
    const scene = { gameData: { runId: 'battle' } };
    const method = loadWrapperMethod(
      'src/scenes/BattleScene.js',
      'showPauseTransitionRecovery',
      promptSpy,
    );

    method.call(scene, TRANSITION_REASONS.ABANDON_RUN);

    expect(promptSpy).toHaveBeenCalledWith(scene, {
      reason: TRANSITION_REASONS.ABANDON_RUN,
      sceneName: 'Battle',
      guardKey: 'pauseTransitionRecovery',
      overlayKey: 'pauseOverlay',
      titleData: { gameData: scene.gameData },
    });
  });

  it('NodeMapScene.showNodeMapTransitionRecovery forwards correct helper args', () => {
    const promptSpy = vi.fn();
    const scene = { gameData: { runId: 'node' } };
    const method = loadWrapperMethod(
      'src/scenes/NodeMapScene.js',
      'showNodeMapTransitionRecovery',
      promptSpy,
    );

    method.call(scene, TRANSITION_REASONS.SAVE_EXIT);

    expect(promptSpy).toHaveBeenCalledWith(scene, {
      reason: TRANSITION_REASONS.SAVE_EXIT,
      sceneName: 'NodeMap',
      guardKey: 'nodeMapTransitionRecovery',
      overlayKey: 'pauseOverlay',
      titleData: { gameData: scene.gameData },
    });
  });
});
