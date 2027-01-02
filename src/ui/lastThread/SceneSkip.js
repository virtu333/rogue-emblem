// SceneSkip.js — one Skip button over a whole scene of the last thread, and the waits it cuts
// short. A scene makes one as it starts, times itself with `wait` and talks through `until`, and
// calls `end` when it is over: once Skip is pressed every wait after it is over at once, and the
// scene runs to its end without its show. The rules were settled before it began, so nothing but
// the show is lost.

import { DOM_UI_DEPTHS } from '../../utils/uiDepths.js';
import { el } from '../ceremonyDom.js';
import './lastThread.css';

export class SceneSkip {
  constructor(scene) {
    this.scene = scene;
    this.skipped = false;
    this._waits = new Set();
    this._gate = new Promise((resolve) => (this._open = resolve));
    this._onShutdown = () => this.end();
    scene?.events?.once?.('shutdown', this._onShutdown);
    if (typeof document === 'undefined' || !document.body?.append) return;
    this.button = el('button', 're-btn re-btn--quiet lt-skip', 'Skip');
    this.button.type = 'button';
    this.button.style.setProperty('--lt-skip-z', DOM_UI_DEPTHS.FILM);
    this.button.addEventListener('click', () => this.skip());
    document.body.append(this.button);
  }

  skip() {
    if (this.skipped) return;
    this.skipped = true;
    this.button?.remove();
    for (const done of [...this._waits]) done();
    this._open();
    this.scene?.dialogueOverlay?.skipSequence?.();
  }

  /** Time passing, or none of it. */
  wait(ms) {
    if (this.skipped || !(ms > 0)) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this._waits.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this._waits.add(done);
    });
  }

  /** What `run` starts, until it is over or passed; not started at all once skipped. */
  async until(run) {
    if (this.skipped) return;
    await Promise.race([run(), this._gate]);
  }

  /** The scene is over: the button goes, and whatever still waits goes on. */
  end() {
    this.button?.remove();
    this.button = null;
    for (const done of [...this._waits]) done();
    this.scene?.events?.off?.('shutdown', this._onShutdown);
  }
}
