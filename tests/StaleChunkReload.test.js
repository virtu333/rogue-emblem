import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isLikelyStaleChunkError,
  resetTransitionLocks,
  startSceneLazy,
  tryStaleChunkReload,
} from '../src/utils/sceneLoader.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

describe('isLikelyStaleChunkError', () => {
  it('returns true for TypeError with dynamic import message', () => {
    expect(
      isLikelyStaleChunkError(new TypeError('Failed to fetch dynamically imported module')),
    ).toBe(true);
  });

  it('returns true for SyntaxError with unexpected token (HTML served as JS)', () => {
    expect(isLikelyStaleChunkError(new SyntaxError('Unexpected token <'))).toBe(true);
  });

  it('returns true for message containing "loading chunk"', () => {
    expect(isLikelyStaleChunkError(new Error('Loading chunk 42 failed'))).toBe(true);
  });

  it('returns true for message containing "failed to load module"', () => {
    expect(isLikelyStaleChunkError(new Error('Failed to load module script'))).toBe(true);
  });

  it('returns true for message containing "mime type"', () => {
    expect(isLikelyStaleChunkError(new Error('MIME type mismatch'))).toBe(true);
  });

  it('returns false for "failed to load" without "module" (too broad)', () => {
    expect(isLikelyStaleChunkError(new Error('failed to load config'))).toBe(false);
  });

  it('returns false for "chunk" without "loading" prefix (too broad)', () => {
    expect(isLikelyStaleChunkError(new Error('invalid chunk encoding'))).toBe(false);
  });

  it('returns false for "MIME" without "type" suffix (too broad)', () => {
    expect(isLikelyStaleChunkError(new Error('MIME actor timed out'))).toBe(false);
  });

  it('returns true for message containing "failed to fetch"', () => {
    expect(isLikelyStaleChunkError(new Error('Failed to fetch'))).toBe(true);
  });

  it('returns false for generic TypeError without matching message', () => {
    expect(isLikelyStaleChunkError(new TypeError('Cannot read properties of undefined'))).toBe(
      false,
    );
  });

  it('returns false for generic SyntaxError without unexpected token', () => {
    expect(isLikelyStaleChunkError(new SyntaxError('missing ) after argument list'))).toBe(false);
  });

  it('returns false for generic Error without matching message', () => {
    expect(isLikelyStaleChunkError(new Error('Something unrelated happened'))).toBe(false);
  });

  it('returns false for null/undefined', () => {
    expect(isLikelyStaleChunkError(null)).toBe(false);
    expect(isLikelyStaleChunkError(undefined)).toBe(false);
  });
});

describe('tryStaleChunkReload', () => {
  let originalSessionStorage;
  let originalLocation;
  let mockStorage;

  beforeEach(() => {
    mockStorage = createFakeStorage();
    originalSessionStorage = globalThis.sessionStorage;
    originalLocation = globalThis.location;

    Object.defineProperty(globalThis, 'sessionStorage', {
      value: mockStorage,
      configurable: true,
      writable: true,
    });

    Object.defineProperty(globalThis, 'location', {
      value: { reload: vi.fn() },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: originalSessionStorage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'location', {
      value: originalLocation,
      configurable: true,
      writable: true,
    });
  });

  it('returns false for non-stale-chunk errors', () => {
    expect(tryStaleChunkReload(new Error('unrelated'), 'Battle')).toBe(false);
    expect(globalThis.location.reload).not.toHaveBeenCalled();
  });

  it('triggers reload on first stale chunk error and remembers the scene', () => {
    const result = tryStaleChunkReload(
      new TypeError('Failed to fetch dynamically imported module'),
      'Battle',
    );
    expect(result).toBe(true);
    expect(globalThis.sessionStorage.setItem).toHaveBeenCalledWith('__er_chunk_reload', 'Battle');
    expect(globalThis.location.reload).toHaveBeenCalledTimes(1);
  });

  it('never reloads a session-only run (its memory would be wiped)', () => {
    globalThis.__emblemRogueSessionOnly = true;
    try {
      const result = tryStaleChunkReload(
        new TypeError('Failed to fetch dynamically imported module'),
        'Battle',
      );
      expect(result).toBe(false);
      expect(globalThis.location.reload).not.toHaveBeenCalled();
    } finally {
      delete globalThis.__emblemRogueSessionOnly;
    }
  });

  it('does not reload if already reloaded once this session', () => {
    mockStorage.setItem('__er_chunk_reload', 'Battle');

    const result = tryStaleChunkReload(
      new TypeError('Failed to fetch dynamically imported module'),
      'Battle',
    );
    expect(result).toBe(false);
    expect(globalThis.location.reload).not.toHaveBeenCalled();
  });

  it('does not reload on second stale error even after delay', () => {
    // First reload happened
    mockStorage.setItem('__er_chunk_reload', 'Battle');

    // Even with time passing, the per-scene guard prevents reload
    const result = tryStaleChunkReload(new Error('Loading chunk 42 failed'), 'Battle');
    expect(result).toBe(false);
    expect(globalThis.location.reload).not.toHaveBeenCalled();
  });

  it('returns false when location.reload is unavailable', () => {
    Object.defineProperty(globalThis, 'location', {
      value: {},
      configurable: true,
      writable: true,
    });

    const result = tryStaleChunkReload(
      new TypeError('Failed to fetch dynamically imported module'),
      'Battle',
    );
    expect(result).toBe(false);
    expect(globalThis.sessionStorage.setItem).not.toHaveBeenCalled();
  });

  it('returns false when sessionStorage.setItem is missing (partial impl)', () => {
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: {
        getItem: vi.fn(() => null),
        // setItem intentionally missing
      },
      configurable: true,
      writable: true,
    });

    const result = tryStaleChunkReload(
      new TypeError('Failed to fetch dynamically imported module'),
      'Battle',
    );
    expect(result).toBe(false);
    expect(globalThis.location.reload).not.toHaveBeenCalled();
  });

  it('returns false if sessionStorage throws', () => {
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('SecurityError');
        },
        removeItem: () => {
          throw new Error('SecurityError');
        },
      },
      configurable: true,
      writable: true,
    });

    const result = tryStaleChunkReload(
      new TypeError('Failed to fetch dynamically imported module'),
      'Battle',
    );
    expect(result).toBe(false);
  });

  // Every page load goes through Title, so forgetting the reload when any scene starts
  // reloaded the page again each time the player tried the screen that could not load.
  it('reloads once for a screen that keeps failing, though Title starts each time', async () => {
    vi.doMock('../src/scenes/SlotPickerScene.js', () => ({
      get SlotPickerScene() {
        throw new TypeError('Failed to fetch dynamically imported module');
      },
    }));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const page = async (key) => {
      resetTransitionLocks(); // a fresh page
      const loaded = new Set(['Title', 'HomeBase']);
      const scene = {
        sys: { isActive: () => true, settings: { key: 'Boot' } },
        events: { once: () => {} },
        scene: { get: (k) => (loaded.has(k) ? {} : null), start: () => {}, add: () => {} },
        game: { sound: { sounds: [] } },
        tweens: { getTweens: () => [] },
      };
      return startSceneLazy(scene, key);
    };
    try {
      for (let visit = 0; visit < 4; visit++) {
        expect(await page('Title')).toBe(true);
        expect(await page('SlotPicker')).toBe(false);
      }
      expect(globalThis.location.reload).toHaveBeenCalledTimes(1);
      // Another screen's own failure still gets its one reload...
      const stale = new TypeError('Failed to fetch dynamically imported module');
      expect(tryStaleChunkReload(stale, 'HomeBase')).toBe(true);
      expect(tryStaleChunkReload(stale, 'HomeBase')).toBe(false);
      // ...and earns another once it has started (the next deploy).
      expect(await page('HomeBase')).toBe(true);
      expect(tryStaleChunkReload(stale, 'SlotPicker')).toBe(false);
      expect(tryStaleChunkReload(stale, 'HomeBase')).toBe(true);
    } finally {
      vi.doUnmock('../src/scenes/SlotPickerScene.js');
      error.mockRestore();
      resetTransitionLocks();
    }
  });
});
