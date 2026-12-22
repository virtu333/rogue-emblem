import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  countDurationMs,
  countValueAt,
  resetCounts,
  settleCount,
  showCount,
  showRunGold,
} from '../src/ui/countUp.js';

// An element with what a count touches: text, classes, data, inline style, a page.
function fakeEl({ display = 'inline', position = 'static', color = 'rgb(240, 200, 80)' } = {}) {
  const classes = new Set();
  const props = new Map();
  const el = {
    textContent: '',
    isConnected: true,
    dataset: {},
    classList: {
      add: (n) => classes.add(n),
      remove: (n) => classes.delete(n),
      contains: (n) => classes.has(n),
    },
    style: {
      display: '',
      position: '',
      setProperty: (k, v) => props.set(k, v),
      removeProperty: (k) => props.delete(k),
    },
    ownerDocument: {
      defaultView: { getComputedStyle: () => ({ display, position, color, textShadow: 'none' }) },
    },
    classes,
    props,
  };
  return el;
}

// A frame clock the test steps by hand.
function fakeClock() {
  let t = 0;
  let queue = [];
  let id = 0;
  return {
    raf: (fn) => {
      queue.push({ id: ++id, fn });
      return id;
    },
    cancelRaf: (cancel) => {
      queue = queue.filter((f) => f.id !== cancel);
    },
    now: () => t,
    frame(ms) {
      t += ms;
      const run = queue;
      queue = [];
      for (const f of run) f.fn(t);
    },
    pending: () => queue.length,
  };
}

const G = (n) => `${n} G`;

describe('count-up timing', () => {
  it('runs longer for a bigger change, never past 640 ms, and not at all for none', () => {
    expect(countDurationMs(100, 100)).toBe(0);
    // 240 + 110 * log10(delta + 1): a change of 9 is 350 ms, of 99 is 460 ms.
    expect(countDurationMs(0, 9)).toBe(350);
    expect(countDurationMs(100, 1)).toBe(460);
    expect(countDurationMs(0, 1e9)).toBe(640);
    expect(countDurationMs(undefined, 5)).toBe(0);
  });

  it('eases out in whole numbers from one end to the other', () => {
    expect(countValueAt(0, 1000, 0)).toBe(0);
    // 1 - (1 - 0.5)^3 = 0.875 of the way at half time.
    expect(countValueAt(0, 1000, 0.5)).toBe(875);
    expect(countValueAt(0, 1000, 1)).toBe(1000);
    expect(countValueAt(500, 300, 2)).toBe(300);
    expect(countValueAt(500, 300, -1)).toBe(500);
  });
});

describe('showCount', () => {
  beforeEach(() => resetCounts());

  it('the first sight of a value shows it as it is: no count', () => {
    const el = fakeEl();
    const clock = fakeClock();
    expect(showCount(el, 500, { key: 'gold:a', format: G, ...clock, still: false })).toBe(false);
    expect(el.textContent).toBe('500 G');
    expect(clock.pending()).toBe(0);
  });

  it('keeps the final text from the first moment and counts over it from the last value', () => {
    const clock = fakeClock();
    showCount(fakeEl(), 500, { key: 'gold:a', format: G, ...clock, still: false });
    const el = fakeEl();
    expect(showCount(el, 300, { key: 'gold:a', format: G, ...clock, still: false })).toBe(true);
    expect(el.textContent).toBe('300 G');
    clock.frame(16);
    expect(el.classes.has('is-counting')).toBe(true);
    expect(el.dataset.shown).toBe('500 G');
    // The overlay needs a box: the inline span became an inline-block, and a containing block.
    expect(el.style.display).toBe('inline-block');
    expect(el.style.position).toBe('relative');
    expect(el.props.get('--re-count-ink')).toBe('rgb(240, 200, 80)');
    const ms = countDurationMs(500, 300);
    clock.frame(ms / 2);
    expect(el.dataset.shown).toBe(G(countValueAt(500, 300, 0.5)));
    expect(el.textContent).toBe('300 G');
    clock.frame(ms);
    expect(el.classes.has('is-counting')).toBe(false);
    expect(el.dataset.shown).toBeUndefined();
    expect(el.style.display).toBe('');
    expect(el.style.position).toBe('');
    expect(el.props.size).toBe(0);
    expect(clock.pending()).toBe(0);
  });

  it('counts nothing when the root says still, or the value did not move', () => {
    const clock = fakeClock();
    showCount(fakeEl(), 500, { key: 'k', ...clock, still: false });
    expect(showCount(fakeEl(), 900, { key: 'k', ...clock, still: true })).toBe(false);
    // Still or not, the last value is remembered: the next count starts from 900.
    expect(showCount(fakeEl(), 900, { key: 'k', ...clock, still: false })).toBe(false);
    expect(clock.pending()).toBe(0);
  });

  it('keeps each key apart', () => {
    const clock = fakeClock();
    showCount(fakeEl(), 500, { key: 'valor:1', ...clock, still: false });
    expect(showCount(fakeEl(), 200, { key: 'valor:2', ...clock, still: false })).toBe(false);
  });

  it('a reveal counts from an explicit start and holds there through its delay', () => {
    const clock = fakeClock();
    const el = fakeEl({ display: 'block', position: 'relative' });
    const plus = (n) => `+${n}`;
    showCount(el, 340, {
      from: 0,
      format: plus,
      delayMs: 1000,
      durationMs: 900,
      ...clock,
      still: false,
    });
    expect(el.textContent).toBe('+340');
    clock.frame(16);
    expect(el.dataset.shown).toBe('+0');
    // A block that already holds its overlay is left as it was.
    expect(el.style.display).toBe('');
    expect(el.style.position).toBe('');
    clock.frame(900);
    expect(el.dataset.shown).toBe('+0');
    clock.frame(100 + 450);
    expect(el.dataset.shown).toBe(plus(countValueAt(0, 340, 0.5)));
    clock.frame(500);
    expect(el.classes.has('is-counting')).toBe(false);
    expect(el.textContent).toBe('+340');
  });

  it('a new value settles the running count first, and a removed element stops counting', () => {
    const clock = fakeClock();
    const el = fakeEl();
    showCount(el, 100, { key: 'g', ...clock, still: false });
    showCount(el, 400, { key: 'g', ...clock, still: false });
    clock.frame(16);
    expect(el.classes.has('is-counting')).toBe(true);
    showCount(el, 450, { key: 'g', ...clock, still: false });
    // One frame queued: the old count's frame was cancelled.
    expect(clock.pending()).toBe(1);
    clock.frame(16);
    expect(el.dataset.shown).toBe('400');
    el.isConnected = false;
    clock.frame(16);
    expect(el.classes.has('is-counting')).toBe(false);
    expect(clock.pending()).toBe(0);
  });

  it('settleCount shows the final value at once', () => {
    const clock = fakeClock();
    const el = fakeEl();
    showCount(el, 100, { key: 'g', ...clock, still: false });
    showCount(el, 400, { key: 'g', ...clock, still: false });
    clock.frame(16);
    settleCount(el);
    expect(el.classes.has('is-counting')).toBe(false);
    expect(el.textContent).toBe('400');
    expect(clock.pending()).toBe(0);
  });

  it('without a frame clock (a test page, a host with none) it just shows the value', () => {
    const el = fakeEl();
    showCount(el, 1, { key: 'g', raf: null, still: false });
    expect(showCount(el, 9, { key: 'g', raf: null, still: false })).toBe(false);
    expect(el.textContent).toBe('9');
  });
});

describe('showRunGold', () => {
  beforeEach(() => resetCounts());
  afterEach(() => vi.unstubAllGlobals());

  it("keys the purse by the run, so a new run's gold never counts from the last one's", () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const first = fakeEl();
    expect(showRunGold(first, { gold: 800, runRecordId: 'run-a' })).toBe(false);
    expect(first.textContent).toBe('800 G');
    // The same run spends: the purse counts down from what it showed.
    expect(showRunGold(fakeEl(), { gold: 500, runRecordId: 'run-a' })).toBe(true);
    // Another run: first sight, shown as it is.
    const other = fakeEl();
    expect(showRunGold(other, { gold: 120, runRecordId: 'run-b' })).toBe(false);
    expect(other.textContent).toBe('120 G');
    // A run with no record id yet is keyed by its seed.
    expect(showRunGold(fakeEl(), { gold: 50, runSeed: 7 })).toBe(false);
    expect(showRunGold(fakeEl(), { gold: 90, runSeed: 7 })).toBe(true);
  });
});
