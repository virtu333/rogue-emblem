// Scroll buttons that only stand while there is more to read (review finding 3.4: the
// combat forecast's "Read above / Read below" and the reference menus' "Details ↑ / ↓"
// sat there doing nothing when everything fit). hideWhileFits is the one rule; it is
// pure DOM, so a box and two buttons stand in for the real elements here.
import { describe, expect, it } from 'vitest';
import { hideWhileFits, trackScrollEdges } from '../src/ui/scrollEdgeCue.js';

function fakeBox(size) {
  const listeners = new Map();
  return {
    scrollHeight: 100,
    clientHeight: 100,
    scrollTop: 0,
    scrollWidth: 100,
    clientWidth: 100,
    scrollLeft: 0,
    ...size,
    children: [],
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    scroll() {
      listeners.get('scroll')?.();
    },
    listeners,
  };
}
const fakeButton = () => ({ hidden: false, dataset: {} });

describe('hideWhileFits', () => {
  it('hides the buttons while the box fits and shows them once it overflows', () => {
    const box = fakeBox();
    const up = fakeButton();
    const down = fakeButton();
    const tracker = hideWhileFits(box, [up, down]);
    expect([up.hidden, down.hidden]).toEqual([true, true]);
    // The text outgrows the box (a section opens): both come back.
    box.scrollHeight = 260;
    tracker.update();
    expect([up.hidden, down.hidden]).toEqual([false, false]);
    // Scrolled to the very bottom it still overflows: Up must stay reachable.
    box.scrollTop = 160;
    box.scroll();
    expect([up.hidden, down.hidden]).toEqual([false, false]);
    // A pixel of rounding is not "more to read".
    box.scrollHeight = 101;
    box.scrollTop = 0;
    tracker.update();
    expect([up.hidden, down.hidden]).toEqual([true, true]);
  });

  it('marks the buttons for the [hidden] rule and leaves the box classes alone', () => {
    // No classList on the box: a tracker that wrote classes would throw.
    const box = fakeBox({ scrollHeight: 300 });
    const control = fakeButton();
    const tracker = hideWhileFits(box, control);
    expect(control.dataset.scrollControl).toBe('');
    expect(control.hidden).toBe(false);
    tracker.destroy();
    expect(box.listeners.has('scroll')).toBe(false);
  });

  it('waits for the next frame, coalesced, so the browser never sees a resize loop', () => {
    // Showing a button can resize the observed box; done inside the ResizeObserver's
    // callback that is a "loop completed with undelivered notifications" error, which
    // the game's error screen catches.
    const frames = [];
    const box = fakeBox();
    const control = fakeButton();
    const tracker = hideWhileFits(box, control, { schedule: (fn) => frames.push(fn) });
    expect(control.hidden).toBe(false);
    box.scrollHeight = 300;
    tracker.update();
    tracker.update();
    expect(frames).toHaveLength(1);
    expect(control.hidden).toBe(false);
    frames.shift()();
    // The latest reading wins: the box overflows, so the button stays.
    expect(control.hidden).toBe(false);
    box.scrollHeight = 100;
    tracker.update();
    frames.shift()();
    expect(control.hidden).toBe(true);
    // A frame still owed when the tracker goes leaves the buttons alone.
    box.scrollHeight = 300;
    tracker.update();
    tracker.destroy();
    frames.shift()();
    expect(control.hidden).toBe(true);
  });

  it('keeps the edge classes for a plain tracker', () => {
    const classes = new Set();
    const box = {
      ...fakeBox({ scrollHeight: 300 }),
      classList: {
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
      },
    };
    const seen = [];
    const tracker = trackScrollEdges(box, { onChange: (edges) => seen.push(edges.below) });
    expect([...classes]).toEqual(['is-more-below']);
    expect(seen).toEqual([true]);
    tracker.destroy();
    expect(classes.size).toBe(0);
  });
});
