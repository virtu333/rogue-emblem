// Gold, Valor and Supply count to a new value instead of jumping (menu motion).
//
// The element's own text is the final value from the first moment, so a screen reader, a
// copy or a test always reads the truth; while a count runs that text is hidden and the
// counting value is drawn over it (menuMotion.css `.re-count`). A count is keyed by what it
// shows (`gold:<run id>`, `valor:<meta key>`): a menu drawn again counts from what the
// last one showed, and the first sight of a value shows it as it is. Under Reduce motion
// (the page root's still flag, utils/motionRoot.js) nothing counts. Frames come from
// requestAnimationFrame and the curve is fixed: no Math.random.

import { isStillRoot } from '../utils/motionRoot.js';
import { withCommas } from '../utils/numberText.js';

const lastShown = new Map();
const running = new WeakMap();

/** How long a count from `from` to `to` runs: longer for a bigger change, 240-640 ms. */
export function countDurationMs(from, to) {
  const delta = Math.abs(Number(to) - Number(from));
  if (!Number.isFinite(delta) || delta === 0) return 0;
  return Math.round(Math.min(640, 240 + 110 * Math.log10(delta + 1)));
}

/** The value a count shows at `t` (0..1 of its time): eased out, whole numbers. */
export function countValueAt(from, to, t) {
  const p = Math.min(1, Math.max(0, t));
  const eased = 1 - (1 - p) ** 3;
  return Math.round(from + (to - from) * eased);
}

/** Forget every remembered value (a new page of tests, a signed-out session). */
export function resetCounts() {
  lastShown.clear();
}

/** Stop a running count on `el` and show its final text. */
export function settleCount(el) {
  const stop = running.get(el);
  if (stop) stop();
}

/**
 * Show `value` in `el` through `format`, counting from the value last shown under `key`
 * (or from `from`, for a reveal that always counts up from it).
 * Options: `delayMs` holds the count at its first value before it runs (it waits on a
 * reveal), `durationMs` replaces the size-based time, `still` overrides the page's flag,
 * `raf` / `now` stand in for the browser's clock (tests).
 * Returns true when a count started.
 */
export function showCount(el, value, options = {}) {
  const { key = null, format = String, delayMs = 0 } = options;
  const to = Number(value);
  if (!el) return false;
  settleCount(el);
  el.textContent = format(to);
  el.classList?.add('re-count');
  const remembered = key != null ? lastShown.get(key) : undefined;
  if (key != null) lastShown.set(key, to);
  const from = Number.isFinite(options.from) ? options.from : remembered;
  const raf = options.raf ?? globalThis.requestAnimationFrame?.bind(globalThis);
  const cancelRaf = options.cancelRaf ?? globalThis.cancelAnimationFrame?.bind(globalThis);
  const still = options.still ?? isStillRoot();
  const ms = countDurationMs(from, to) && (options.durationMs ?? countDurationMs(from, to));
  if (still || !Number.isFinite(from) || !Number.isFinite(to) || !ms || !raf) return false;

  let frame = null;
  let start = null;
  let restoreDisplay = null;
  let begun = false;
  const finish = () => {
    if (frame != null) cancelRaf?.(frame);
    frame = null;
    running.delete(el);
    el.classList?.remove('is-counting');
    if (el.dataset) delete el.dataset.shown;
    el.style?.removeProperty?.('--re-count-ink');
    el.style?.removeProperty?.('--re-count-shadow');
    restoreDisplay?.();
  };
  // The overlay needs a box to sit in: an inline span becomes an inline-block (the same
  // line, width and baseline), a static one a containing block. Read once it is on the page.
  const begin = () => {
    const view = el.ownerDocument?.defaultView;
    const style = view?.getComputedStyle?.(el);
    if (style && el.style) {
      const was = { display: el.style.display, position: el.style.position };
      if (style.display === 'inline') el.style.display = 'inline-block';
      if (style.position === 'static') el.style.position = 'relative';
      el.style.setProperty?.('--re-count-ink', style.color);
      if (style.textShadow && style.textShadow !== 'none')
        el.style.setProperty?.('--re-count-shadow', style.textShadow);
      restoreDisplay = () => {
        el.style.display = was.display;
        el.style.position = was.position;
      };
    }
    el.classList?.add('is-counting');
    begun = true;
  };
  const step = (time) => {
    frame = null;
    const now = options.now ? options.now() : time;
    if (start == null) start = now + delayMs;
    const elapsed = now - start;
    if (elapsed >= ms || el.isConnected === false) {
      finish();
      return;
    }
    if (!begun) begin();
    el.dataset.shown = format(countValueAt(from, to, elapsed / ms));
    frame = raf(step);
  };
  running.set(el, finish);
  frame = raf(step);
  return true;
}

/** The run's gold, keyed by the run, so a new run never counts from an old one's purse. */
export function showRunGold(el, run, format = (n) => `${withCommas(n)} G`) {
  return showCount(el, Number(run?.gold) || 0, {
    key: `gold:${run?.runRecordId ?? run?.runSeed ?? ''}`,
    format,
  });
}
