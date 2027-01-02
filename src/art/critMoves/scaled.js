// A canvas painted on in one size of pixels that holds another.
//
// A move is written in the pixels of the drawing it was made with. The map sprites have changed
// size since (owner, 2027-01-02: foot soldiers were too big beside riders), and the sheets with
// them (tools/art/crit-poses/resize.mjs). So that a glint is still on the edge of the axe, what
// a move paints goes through here: each rectangle `by` times as large, in whole pixels.
export class ScaledCanvas {
  /** @param {CanvasRenderingContext2D} raw  what is really painted on */
  constructor(raw, by) {
    this.raw = raw;
    this.by = by;
  }

  /** From `at` on, `size` long: [first pixel, how many]. Rows that touch stay touching. */
  _span(at, size, least) {
    const from = Math.round(at * this.by);
    if (size <= 0) return [from, 0];
    return [from, Math.max(least, Math.round((at + size) * this.by) - from)];
  }

  fillRect(x, y, w, h) {
    // a grain is always there; a row of something half clear that falls on its neighbour's is not
    const least = (w <= 3 && h <= 3) || this.raw.globalAlpha === 1 ? 1 : 0;
    const [left, wide] = this._span(x, w, least);
    const [top, tall] = this._span(y, h, least);
    if (wide && tall) this.raw.fillRect(left, top, wide, tall);
  }

  clearRect(x, y, w, h) {
    this.raw.clearRect(...this._box(x, y, w, h));
  }

  rect(x, y, w, h) {
    this.raw.rect?.(...this._box(x, y, w, h));
  }

  _box(x, y, w, h) {
    const [left, wide] = this._span(x, w, 1);
    const [top, tall] = this._span(y, h, 1);
    return [left, top, wide, tall];
  }

  translate(x, y) {
    this.raw.translate(x * this.by, y * this.by);
  }

  scale(x, y) {
    this.raw.scale(x, y);
  }

  save() {
    this.raw.save();
  }

  restore() {
    this.raw.restore();
  }

  beginPath() {
    this.raw.beginPath?.();
  }

  clip() {
    this.raw.clip?.();
  }
}

for (const name of ['fillStyle', 'globalAlpha', 'globalCompositeOperation'])
  Object.defineProperty(ScaledCanvas.prototype, name, {
    get() {
      return this.raw[name];
    },
    set(value) {
      this.raw[name] = value;
    },
  });
