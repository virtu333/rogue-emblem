import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { STILL_CLASS, setStillRoot, isStillRoot, bindStillRoot } from '../src/utils/motionRoot.js';
import { markMenuEntering, resetMenuMotion, MENU_ENTRY_MS } from '../src/ui/menuMotion.js';

// A page root with a class list and nothing else: the flag is all these modules touch.
function fakeDoc() {
  const classes = new Set();
  return {
    documentElement: {
      classList: {
        toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
        contains: (name) => classes.has(name),
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
      },
    },
    classes,
  };
}

// The settings' own contract: a reading, and listeners told of every change.
function fakeSettings(initial) {
  const listeners = new Set();
  let value = initial;
  return {
    getReduceMotion: () => value,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set(next) {
      value = next;
      for (const fn of listeners) fn();
    },
    listeners,
  };
}

describe('the still root (one Reduce motion switch for the stylesheets)', () => {
  it('sets and clears the root class from a reading', () => {
    const doc = fakeDoc();
    setStillRoot(true, doc);
    expect(doc.classes.has(STILL_CLASS)).toBe(true);
    expect(isStillRoot(doc)).toBe(true);
    setStillRoot(false, doc);
    expect(doc.classes.has('re-still')).toBe(false);
    expect(isStillRoot(doc)).toBe(false);
  });

  it('follows the setting now and on every change, until unbound', () => {
    const doc = fakeDoc();
    const settings = fakeSettings(true);
    const unbind = bindStillRoot(settings, doc);
    expect(isStillRoot(doc)).toBe(true);
    settings.set(false);
    expect(isStillRoot(doc)).toBe(false);
    settings.set(true);
    expect(isStillRoot(doc)).toBe(true);
    unbind();
    expect(settings.listeners.size).toBe(0);
    settings.set(false);
    expect(isStillRoot(doc)).toBe(true);
  });

  it('a second binding replaces the first, so an old settings object stops writing', () => {
    const doc = fakeDoc();
    const first = fakeSettings(false);
    const second = fakeSettings(true);
    bindStillRoot(first, doc);
    bindStillRoot(second, doc);
    expect(first.listeners.size).toBe(0);
    first.set(false);
    expect(isStillRoot(doc)).toBe(true);
    second.set(false);
    expect(isStillRoot(doc)).toBe(false);
  });

  it('does nothing without a page or a settings object', () => {
    expect(() => setStillRoot(true, null)).not.toThrow();
    expect(isStillRoot(null)).toBe(false);
    expect(typeof bindStillRoot(null, fakeDoc())).toBe('function');
  });
});

function fakeEl() {
  const classes = new Set();
  return {
    classList: {
      add: (n) => classes.add(n),
      remove: (n) => classes.delete(n),
      contains: (n) => classes.has(n),
    },
    classes,
  };
}

describe('a menu opening (menuMotion.js)', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetMenuMotion();
  });

  it('marks the root as opening for the entry window only', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    resetMenuMotion();
    const root = fakeEl();
    markMenuEntering(root);
    expect(root.classes.has('is-entering')).toBe(true);
    vi.advanceTimersByTime(MENU_ENTRY_MS - 1);
    expect(root.classes.has('is-entering')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(root.classes.has('is-entering')).toBe(false);
  });

  it('a menu opened as another closes is a swap (no fade), its shield too; a later one is not', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    resetMenuMotion();
    const first = fakeEl();
    const release = markMenuEntering(first);
    expect(first.classes.has('is-swapping')).toBe(false);
    release();
    expect(first.classes.has('is-entering')).toBe(false);

    const next = fakeEl();
    const shield = fakeEl();
    const releaseNext = markMenuEntering(next, { also: [shield, null] });
    expect(next.classes.has('is-swapping')).toBe(true);
    expect(shield.classes.has('is-swapping')).toBe(true);
    releaseNext();

    vi.advanceTimersByTime(400);
    const later = fakeEl();
    markMenuEntering(later);
    expect(later.classes.has('is-swapping')).toBe(false);
  });

  it('releasing twice notes the close once', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    resetMenuMotion();
    const release = markMenuEntering(fakeEl());
    release();
    vi.advanceTimersByTime(400);
    release();
    const after = fakeEl();
    markMenuEntering(after);
    expect(after.classes.has('is-swapping')).toBe(false);
  });
});

describe('the corners settle inside their panel', () => {
  // A corner drawn past the panel's edge, even for a frame, widens what the panel can
  // scroll: an upright shop's picker once scrolled sideways by 2px while its corners settled.
  const css = (name) => readFileSync(new URL(`../src/ui/${name}`, import.meta.url), 'utf8');
  const px = (value) => Number(/^(-?\d+(?:\.\d+)?)px$/.exec(value.trim())?.[1]);

  it('starts every frame of the settle at or inside the corners resting inset', () => {
    const rest = /\.re-compact-menu::after,[^{]*\{[^}]*?inset:\s*([^;]+);/.exec(
      css('reliquary.css'),
    );
    expect(rest, 'the resting inset').toBeTruthy();
    const frames = /@keyframes re-corners-in\s*\{([\s\S]*?)\n\}/.exec(css('menuMotion.css'));
    expect(frames, 'the settle keyframes').toBeTruthy();
    const insets = [...frames[1].matchAll(/inset:\s*([^;]+);/g)].map((m) => px(m[1]));
    expect(insets.length).toBeGreaterThan(0);
    for (const inset of insets) expect(inset).toBeGreaterThanOrEqual(px(rest[1]));
  });
});
