// Tests for the per-scene LIFO overlay stack (structural ESC routing).
// The stack replaces registration-order races: an overlay's ESC handler only
// acts while it is top-of-stack, and scene-level handlers defer entirely
// while any overlay is open.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  pushOverlay,
  removeOverlay,
  isTopOverlay,
  hasOpenOverlay,
  getTopOverlayName,
  cancelTopOverlay,
  clearOverlayStack,
  routeCancel,
} from '../src/utils/overlayStack.js';
import { HelpOverlay } from '../src/ui/HelpOverlay.js';
import { CampaignMapOverlay } from '../src/ui/CampaignMapOverlay.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { installMenuDom, menuScene } from './helpers/menuDom.js';

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

/** A scene whose shutdown listeners are counted. */
function makeScene() {
  const scene = menuScene();
  vi.spyOn(scene.events, 'once');
  scene.emitShutdown = () => scene.events.emit('shutdown');
  return scene;
}

describe('overlayStack core', () => {
  it('tracks LIFO order with push/remove and tolerates out-of-order close', () => {
    const scene = makeScene();
    expect(hasOpenOverlay(scene)).toBe(false);

    const a = pushOverlay(scene, { name: 'a' });
    const b = pushOverlay(scene, { name: 'b' });
    const c = pushOverlay(scene, { name: 'c' });

    expect(hasOpenOverlay(scene)).toBe(true);
    expect(getTopOverlayName(scene)).toBe('c');
    expect(isTopOverlay(scene, c)).toBe(true);
    expect(isTopOverlay(scene, a)).toBe(false);

    // Out-of-order close: removing the middle entry keeps c on top.
    expect(removeOverlay(scene, b)).toBe(true);
    expect(isTopOverlay(scene, c)).toBe(true);

    removeOverlay(scene, c);
    expect(isTopOverlay(scene, a)).toBe(true);
    removeOverlay(scene, a);
    expect(hasOpenOverlay(scene)).toBe(false);

    // Idempotent removal
    expect(removeOverlay(scene, a)).toBe(false);
    expect(removeOverlay(scene, null)).toBe(false);
  });

  it('cancelTopOverlay invokes only the top onCancel and force-removes broken handlers', () => {
    const scene = makeScene();
    const lowCancel = vi.fn(() => true);
    pushOverlay(scene, { name: 'low', onCancel: lowCancel });
    const topCancel = vi.fn(() => true);
    pushOverlay(scene, { name: 'top', onCancel: topCancel });

    expect(cancelTopOverlay(scene)).toBe(true);
    expect(topCancel).toHaveBeenCalledTimes(1);
    expect(lowCancel).not.toHaveBeenCalled();

    // Broken handler: must be force-removed so the stack can't wedge.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const brokenToken = pushOverlay(scene, {
      name: 'broken',
      onCancel: () => {
        throw new Error('boom');
      },
    });
    expect(getTopOverlayName(scene)).toBe('broken');
    expect(cancelTopOverlay(scene)).toBe(true);
    expect(isTopOverlay(scene, brokenToken)).toBe(false);
    vi.restoreAllMocks();
  });

  it('auto-clears on scene shutdown so stale entries cannot survive restarts', () => {
    const scene = makeScene();
    pushOverlay(scene, { name: 'leaked' });
    expect(hasOpenOverlay(scene)).toBe(true);

    scene.emitShutdown();
    expect(hasOpenOverlay(scene)).toBe(false);

    // Stack re-arms after shutdown (scene instances are reused by Phaser).
    pushOverlay(scene, { name: 'fresh' });
    expect(hasOpenOverlay(scene)).toBe(true);
    expect(scene.events.once).toHaveBeenCalledTimes(2);
    clearOverlayStack(scene);
    expect(hasOpenOverlay(scene)).toBe(false);
  });
});

describe('overlay ESC routing via the stack', () => {
  it('a lower overlay ignores ESC while a newer overlay is on top (LIFO by construction)', () => {
    const scene = makeScene();

    // CampaignMapOverlay opened first…
    const campaign = new CampaignMapOverlay(scene, {});
    campaign.show();
    expect(getTopOverlayName(scene)).toBe('Campaign map');

    // …then HelpOverlay opens on top of it.
    const help = new HelpOverlay(scene, null);
    help.show();
    expect(getTopOverlayName(scene)).toBe('Help');

    dom.key('Escape');

    // Only the top overlay closed; the campaign map is still open and is now top.
    expect(help.visible).toBe(false);
    expect(campaign.visible).toBe(true);
    expect(getTopOverlayName(scene)).toBe('Campaign map');

    // The next one (a pad's B or a phone's Back this time) closes the campaign map.
    routeCancel(scene);
    expect(campaign.visible).toBe(false);
    expect(hasOpenOverlay(scene)).toBe(false);
  });

  it('overlays remove themselves from the stack on hide', () => {
    const scene = makeScene();
    const help = new HelpOverlay(scene, null);
    help.show();
    expect(hasOpenOverlay(scene)).toBe(true);
    help.hide();
    expect(hasOpenOverlay(scene)).toBe(false);
  });
});

describe('routeCancel (device-independent back: gamepad B / mobile back)', () => {
  function makeCancelScene() {
    return { requestCancel: vi.fn(() => true), isStoryInputLocked: () => false };
  }

  it('closes only the topmost overlay per press, then falls through to requestCancel', () => {
    const scene = makeCancelScene();
    const closed = [];
    const tokenA = pushOverlay(scene, {
      name: 'a',
      onCancel: () => {
        closed.push('a');
        removeOverlay(scene, tokenA);
      },
    });
    const tokenB = pushOverlay(scene, {
      name: 'b',
      onCancel: () => {
        closed.push('b');
        removeOverlay(scene, tokenB);
      },
    });

    // First B: closes only the top overlay (b), not a, and does NOT requestCancel.
    expect(routeCancel(scene)).toBe(true);
    expect(closed).toEqual(['b']);
    expect(scene.requestCancel).not.toHaveBeenCalled();

    // Second B: closes a.
    expect(routeCancel(scene)).toBe(true);
    expect(closed).toEqual(['b', 'a']);
    expect(scene.requestCancel).not.toHaveBeenCalled();

    // Third B: no overlays left -> normal cancel chain.
    expect(routeCancel(scene)).toBe(true);
    expect(scene.requestCancel).toHaveBeenCalledTimes(1);
    clearOverlayStack(scene);
  });

  it('does nothing while story input is locked', () => {
    const scene = { requestCancel: vi.fn(() => true), isStoryInputLocked: () => true };
    expect(routeCancel(scene)).toBe(false);
    expect(scene.requestCancel).not.toHaveBeenCalled();
  });

  it('is safe with a minimal scene that has no requestCancel', () => {
    expect(routeCancel({})).toBe(false);
    expect(routeCancel(null)).toBe(false);
  });
});
