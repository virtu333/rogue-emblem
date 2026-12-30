// foregroundClock — time as the player sees it pass: it stands still while the page is hidden
// (another app, another tab), and so does everything timed on it. A scene whose picture, sounds
// and waits all read one of these can be left at any moment and goes on from that moment.

const wallNow = () => performance.now();
const isHidden = () => globalThis.document?.hidden === true;

export class ForegroundClock {
  constructor() {
    this._ran = 0; // ms counted up to `_since`
    this._since = isHidden() ? null : wallNow(); // null: standing still
    this._waiting = new Set();
    this._onVisibility = () => (isHidden() ? this._stop() : this._go());
    globalThis.document?.addEventListener?.('visibilitychange', this._onVisibility);
  }

  now() {
    return this._ran + (this._since === null ? 0 : wallNow() - this._since);
  }

  /** Run `run` once `ms` have passed. Returns a cancel. */
  at(ms, run) {
    return this._add(ms, run).drop;
  }

  /** Resolves 'elapsed' after `ms`, or 'cancelled' when the clock is destroyed first. */
  wait(ms) {
    return new Promise((resolve) => {
      this._add(
        ms,
        () => resolve('elapsed'),
        () => resolve('cancelled'),
      );
    });
  }

  _add(ms, run, cancel = null) {
    const entry = { due: this.now() + Math.max(0, Number(ms) || 0), run, cancel, handle: null };
    entry.drop = () => {
      clearTimeout(entry.handle);
      this._waiting.delete(entry);
    };
    if (this.destroyed) {
      cancel?.();
      return entry;
    }
    this._waiting.add(entry);
    if (this._since !== null) this._arm(entry);
    return entry;
  }

  _arm(entry) {
    entry.handle = setTimeout(
      () => {
        entry.drop();
        entry.run();
      },
      Math.max(0, entry.due - this.now()),
    );
  }

  _stop() {
    if (this._since === null) return;
    this._ran = this.now();
    this._since = null;
    for (const entry of this._waiting) clearTimeout(entry.handle);
  }

  _go() {
    if (this._since !== null || this.destroyed) return;
    this._since = wallNow();
    for (const entry of this._waiting) this._arm(entry);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    globalThis.document?.removeEventListener?.('visibilitychange', this._onVisibility);
    for (const entry of [...this._waiting]) {
      entry.drop();
      entry.cancel?.();
    }
  }
}
