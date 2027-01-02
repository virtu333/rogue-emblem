// One critical hit as it plays: two small canvases (what lies behind the units, what stands in
// front of them) in whole sprite pixels, painted for a moment in time. Pure: no Phaser, no
// clock of its own. The fighter's feet start at (x, y); the foe's are at (x + foe.x, y + foe.y).
// All of these are in the drawing's pixels; where the map sprite has another size than it was
// drawn at, body.by says how much (scaled.js), and `canvas` has the sizes in the sprite's.
import { cl, ease, lerp, rng, seg } from './brush.js';
import { ScaledCanvas } from './scaled.js';

const WHITE = '#fff6da';
const TURN = 2 * Math.PI;
/** Afterimages: [how long ago, how strong]. */
const TRAIL = [
  [66, 0.2],
  [44, 0.33],
  [22, 0.5],
];
const PAST = 24; // from the middle of a foe to where one is no longer in front of it
const THROUGH_MS = 50; // after the blow has landed
const LEAVE_MS = 60; // a fighter that vanishes turns white first
const SPARKS = (() => {
  const r = rng(4);
  return Array.from({ length: 34 }, () => ({
    angle: -0.9 + r() * 1.8,
    speed: 90 + r() * 240,
    life: 0.1 + r() * 0.22,
    colour: ['#fff0bd', '#f3cb6c', '#e0832f', '#ffffff'][Math.floor(r() * 4)],
  }));
})();

/** The last entry of [[from, ...what]] that has begun. */
export const nowIn = (list, q) => list.findLast(([from]) => from <= q) ?? list[0];

/** When a move is over, on its own clock. */
export const endOf = (move) => move.hit + (move.after ?? move.hold + 170);

/** How long it takes: a blow may hang in the air for `freeze` ms, and there time crawls. */
export const lengthOf = (move) => endOf(move) + (move.freeze ?? 0) * 0.9;

/** Each pixel in one of `colours`, dark to light, by how light it is (RGBA bytes, in place). */
function toned(data, colours) {
  const rgb = colours.map((c) => parseInt(c.slice(1), 16));
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const light = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 190;
    const c = rgb[Math.min(rgb.length - 1, Math.floor(light * rgb.length))];
    data[i] = c >> 16;
    data[i + 1] = (c >> 8) & 255;
    data[i + 2] = c & 255;
  }
}

export class CritStage {
  /**
   * @param {object} o
   * @param {object} o.move   one of the moves (index.js)
   * @param {object} o.body   its entry in casts.json
   * @param {object} o.sheet  a canvas with the body's poses, in this fighter's colours
   * @param {{x: number, y: number}} o.foe  where the foe stands, in the sprite's pixels
   * @param {string[]} [o.tone]  a spell's colours, dark to light
   * @param {boolean} [o.away]   it strikes from a tile that is not its own: it ends by vanishing
   * @param {{past?: boolean, behind?: boolean, near?: boolean}} [o.shut]  the tile past its foe,
   *   or the one behind it, is taken (or no ground to stand on): a dash is home as soon as it is
   *   through. `near`: so are both beside a foe above or below
   * @param {(w: number, h: number) => object} o.makeCanvas
   */
  constructor({ move, body, sheet, foe, tone = null, away = false, shut = {}, makeCanvas }) {
    Object.assign(this, { move, body, sheet, tone, away, shut, makeCanvas });
    const by = (this.by = body?.by ?? 1);
    this.foe = { x: foe.x / by, y: foe.y / by };
    const [left, right] = move.reach ?? [170, 170];
    const sky = move.sky ?? 190;
    // its feet are on a whole pixel of the canvas
    this.x = Math.ceil(left * by) / by;
    this.y = Math.ceil((sky + Math.max(0, -this.foe.y)) * by) / by;
    this.width = Math.ceil(left + Math.max(0, this.foe.x) + right);
    this.height = Math.ceil(this.y + Math.max(0, this.foe.y) + 40);
    this.H = move.hit;
    this.end = endOf(move);
    this.through = shut.past ? this._through() : Infinity;
    this.length = lengthOf(move);
    this._flat = new Map();
    this._bounds = new Map();
    this.memo = move.init?.() ?? null;
    this.ctx = null;
    this._scaled = new Map();
  }

  /** The canvases it needs, and where on them its feet start, in the sprite's pixels. */
  get canvas() {
    const { by, x, y, width, height } = this;
    return {
      width: Math.ceil(width * by),
      height: Math.ceil(height * by),
      x: Math.round(x * by),
      y: Math.round(y * by),
    };
  }

  /** A canvas as the moves paint on it, in the drawing's pixels. */
  _inDrawing(ctx) {
    if (this.by === 1) return ctx;
    if (!this._scaled.has(ctx)) this._scaled.set(ctx, new ScaledCanvas(ctx, this.by));
    return this._scaled.get(ctx);
  }

  /** The canvas as it is, and where (dx, dy) from its feet's start is on it: for its poses. */
  _spot(dx, dy) {
    const { ctx, by } = this;
    return [ctx.raw ?? ctx, Math.round((this.x + dx) * by), Math.round((this.y + dy) * by)];
  }

  /** When a move that vanishes past its foe is as far as it goes with that tile taken. */
  _through() {
    const { move, H, foe } = this;
    const place = (q) => move.body?.(q, H, () => {})?.[1] ?? move.along?.(q, H) ?? 0;
    if (move.home === 'flash')
      for (let q = 0; q < this.end; q += 4)
        if (place(q) > foe.x + PAST) return Math.max(q, H + THROUGH_MS);
    return Infinity;
  }

  /** As far as it may go: no further than just through its foe with the tile past it taken. */
  held(dx) {
    return this.shut.past ? Math.min(dx, this.foe.x + PAST) : dx;
  }

  /** Let go of the canvases made for it (not of the sheet, which others play from). */
  release() {
    for (const canvas of [...this._flat.values(), this._scratch])
      if (canvas) canvas.width = canvas.height = 0;
    this._flat.clear();
    this._scratch = null;
  }

  /** The move's own clock at `ms` after its start (the blow may freeze for a moment). */
  clock(ms) {
    const { hit, freeze = 0 } = this.move;
    if (ms < hit) return ms;
    if (ms < hit + freeze) return hit + (ms - hit) * 0.1;
    return ms - freeze * 0.9;
  }

  paint(onFront, onBack, ms) {
    const [front, back] = [onFront, onBack].map((ctx) => this._inDrawing(ctx));
    // over, and the strike not done yet: it stands where it began, unless that was elsewhere
    const over = ms >= this.length;
    const q = over ? this.end - 0.01 : this.clock(ms);
    const { move } = this;
    front.clearRect(0, 0, this.width, this.height);
    back.clearRect(0, 0, this.width, this.height);
    if (over && this.away) return;
    if (move.draw) {
      this.ctx = back;
      move.back?.(this, q);
      this.ctx = front;
      move.draw(this, q);
    } else this._drawn(front, back, q);
    if (!this.away) return;
    // at a tile that is not its own it is suddenly there, and as suddenly not
    const gone = Math.max(1 - seg(q, 0, LEAVE_MS * 2), seg(q, this.end - LEAVE_MS * 2, this.end));
    if (gone > 0) {
      front.globalCompositeOperation = 'source-atop';
      front.fillStyle = gone > 0.5 ? WHITE : (move.tint ?? WHITE);
      front.fillRect(0, 0, this.width, this.height);
      front.globalCompositeOperation = 'source-over';
    }
  }

  /** A move of twelve drawn poses: where it stands, its afterimages, the way home. */
  _drawn(front, back, q) {
    const { move, H, x: X, y: F, foe, tone } = this;
    const poses = move.poses(H, foe);
    const along = (t) => this.held(move.along?.(t, H) ?? 0);
    const lift = (t) => move.lift?.(t, H) ?? 0;
    const home = Math.min(H + move.hold + 50, this.through);
    const [recover, rest] = this.body.home ?? [10, 11];
    const dx = along(q);
    const dy = lift(q);
    this.ctx = front;
    move.back?.(back, q, H, X, F, dx, dy, foe, tone);
    if (q < home || move.home !== 'flash') {
      const [from, to] = move.trail ?? [0, 0];
      if (q > from && q < to)
        for (const [ago, alpha] of TRAIL) {
          const t = q - ago;
          if (t < from) continue;
          const [, pose, turned] = nowIn(poses, t);
          const fade = alpha * (1 - seg(q, to - 80, to));
          this.cell(pose, along(t), lift(t), { colour: move.tint, alpha: fade, turned });
        }
      const leaving = move.home === 'flash' ? seg(q, home - LEAVE_MS, home) : 0;
      const colour = leaving > 0.5 ? WHITE : leaving > 0 ? move.tint : null;
      const echo = (pose, tint, ex, ey, alpha, mirror) =>
        this.cell(pose, this.held(ex), ey, { colour: tint, alpha, mirror });
      const own = move.body?.(q, H, echo);
      if (own) {
        // pose 0 of a move that places itself: nobody to be seen
        if (own[0])
          this.cell(own[0], this.held(own[1]), own[2], { colour, mirror: own[3], turned: own[4] });
      } else if (q >= home) {
        const u = seg(q, home, home + 90);
        const hop = move.home === 'step' ? -8 * Math.sin(u * Math.PI) : 0;
        this.cell(u < 1 && move.home === 'step' ? recover : rest, dx * (1 - ease(u)), hop);
      } else {
        const [, pose, turned] = nowIn(poses, q);
        this.cell(pose, dx, dy, { colour, turned });
      }
    } else {
      const since = q - home;
      const colour = since < 33 ? WHITE : since < 66 ? move.tint : null;
      this.cell(since < 90 ? recover : rest, 0, 0, { colour });
    }
    move.front?.(front, q, H, X, F, dx, dy, foe, tone, home);
    this.sparks(foe.x, foe.y - 34, q);
  }

  // ------------------------------------------------------------------ what moves draw with --

  /** Where pose `pose` (its number, or its frame in the clip) lies on the sheet. */
  _source(pose) {
    const { cell, across, frames } = this.body;
    const i = typeof pose === 'string' ? frames.indexOf(pose) : pose;
    return [(i % across) * cell[0], Math.floor(i / across) * cell[1], cell[0], cell[1]];
  }

  /** A pose in one colour, or in a list of them from dark to light. */
  _tinted(pose, colour) {
    const key = `${pose} ${colour}`;
    let canvas = this._flat.get(key);
    if (!canvas) {
      const [sx, sy, w, h] = this._source(pose);
      canvas = this.makeCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (Array.isArray(colour)) {
        const image = this.sheet.getContext('2d').getImageData(sx, sy, w, h);
        toned(image.data, colour);
        ctx.putImageData(image, 0, 0);
      } else {
        ctx.drawImage(this.sheet, sx, sy, w, h, 0, 0, w, h);
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, w, h);
      }
      this._flat.set(key, canvas);
    }
    return canvas;
  }

  /** The middle of what is drawn in a pose's cell. */
  _middle(pose) {
    let middle = this._bounds.get(pose);
    if (!middle) {
      const [sx, sy, w, h] = this._source(pose);
      const { data } = this.sheet.getContext('2d').getImageData(sx, sy, w, h);
      let [x0, x1, y0, y1] = [w, 0, h, 0];
      for (let i = 0; i < w * h; i++) {
        if (!data[i * 4 + 3]) continue;
        x0 = Math.min(x0, i % w);
        x1 = Math.max(x1, i % w);
        y0 = Math.min(y0, Math.floor(i / w));
        y1 = Math.max(y1, Math.floor(i / w));
      }
      middle = [(x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2];
      this._bounds.set(pose, middle);
    }
    return middle;
  }

  /** The fighter in a pose, its feet (dx, dy) from where it began. */
  cell(pose, dx, dy = 0, { colour = null, alpha = 1, mirror = false, turned = false } = {}) {
    if (alpha <= 0) return;
    const { body } = this;
    const [ctx, x, ground] = this._spot(dx, dy);
    const [sx, sy, w, h] = this._source(pose);
    const y = ground - body.feet[1];
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    if (mirror) {
      ctx.translate(x, 0);
      ctx.scale(-1, 1);
      ctx.translate(-x, 0);
    }
    if (turned) {
      // head over heels, about its own middle
      const [mx, my] = this._middle(pose);
      const [cx, cy] = [x - body.feet[0] + mx, y + my];
      ctx.translate(2 * cx, 2 * cy);
      ctx.scale(-1, -1);
    }
    const at = [x - body.feet[0], y, w, h];
    if (colour) ctx.drawImage(this._tinted(pose, colour), 0, 0, w, h, ...at);
    else ctx.drawImage(this.sheet, sx, sy, w, h, ...at);
    ctx.restore();
  }

  /** A pose with its middle at (dx, dy), turned by `angle`. */
  figure(pose, dx, dy, angle = 0) {
    const [ctx, ...at] = this._spot(dx, dy);
    const [sx, sy, w, h] = this._source(pose);
    const [mx, my] = this._middle(pose);
    ctx.save();
    ctx.translate(...at);
    if (angle) ctx.rotate(angle);
    ctx.drawImage(this.sheet, sx, sy, w, h, -Math.round(mx), -Math.round(my), w, h);
    ctx.restore();
  }

  /**
   * A part of a pose, [left, top, right, bottom] from its feet, with its middle at (dx, dy):
   * a shield or an axe that is not in anyone's hand. `wide`: how much of its width is seen.
   */
  piece(pose, box, dx, dy, { colour = null, alpha = 1, angle = 0, wide = 1 } = {}) {
    if (alpha <= 0) return;
    const { body } = this;
    const [ctx, ...at] = this._spot(dx, dy);
    const [x0, y0, x1, y1] = box.map((n) => Math.round(n * this.by));
    const [sx, sy] = colour ? [0, 0] : this._source(pose);
    const [w, h] = [x1 - x0, y1 - y0];
    const from = [sx + body.feet[0] + x0, sy + body.feet[1] + y0, w, h];
    const to = Math.max(1, Math.round(w * Math.abs(wide)));
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.translate(...at);
    if (angle) ctx.rotate(angle);
    if (wide < 0) ctx.scale(-1, 1);
    const sheet = colour ? this._tinted(pose, colour) : this.sheet;
    ctx.drawImage(sheet, ...from, -(to >> 1), -(h >> 1), to, h);
    ctx.restore();
  }

  /** A pose remade pixel by pixel: change(rgba, at, x, y), on a picture of its own. */
  remade(pose, dx, dy, alpha, change) {
    const { body } = this;
    const [ctx, x, y] = this._spot(dx, dy);
    const [sx, sy, w, h] = this._source(pose);
    this._scratch ||= this.makeCanvas(w, h);
    const scratch = this._scratch.getContext('2d');
    const image = this.sheet.getContext('2d').getImageData(sx, sy, w, h);
    for (let i = 0; i < w * h; i++)
      if (image.data[i * 4 + 3]) change(image.data, i * 4, i % w, Math.floor(i / w));
    scratch.putImageData(image, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(this._scratch, 0, 0, w, h, x - body.feet[0], y - body.feet[1], w, h);
    ctx.globalAlpha = 1;
  }

  px(dx, dy, colour, w = 1, h = 1, alpha = 1) {
    if (alpha <= 0) return;
    const { ctx } = this;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = colour;
    ctx.fillRect(Math.round(this.x + dx), Math.round(this.y + dy), Math.round(w), Math.round(h));
    ctx.globalAlpha = 1;
  }

  line(x0, y0, x1, y1, colour, alpha = 1) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1;
    for (let i = 0; i <= n; i++)
      this.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, colour, 1, 1, alpha);
  }

  shadow(dx, r, alpha = 0.42) {
    for (let y = -3; y <= 3; y++) {
      const half = Math.round(r * Math.sqrt(1 - (y / 3.6) ** 2));
      this.px(dx - half, y - 2, '#07060b', half * 2, 1, alpha);
    }
  }

  /** A glint: a cross and, `heart` wide, its diagonals. */
  glint(dx, dy, reach, heart = 0) {
    const l = Math.round(reach);
    const m = Math.round(heart);
    this.px(dx - l, dy, '#fff0bd', l * 2 + 1, 1);
    this.px(dx, dy - l, '#fff0bd', 1, l * 2 + 1);
    for (let i = -m; i <= m; i++) {
      this.px(dx + i, dy + i, '#fff0bd');
      this.px(dx + i, dy - i, '#fff0bd');
    }
  }

  /** A spike of ice standing at (dx, dy). */
  ice(dx, dy, height, half, lean, alpha = 0.92) {
    for (let i = 0; i < height; i++) {
      const k = i / height;
      const hw = half * (1 - k) ** 0.8 * (k < 0.15 ? 0.8 + k : 1);
      const x = dx + lean * k - hw;
      const n = Math.max(1, Math.round(hw * 2));
      const lit = Math.ceil(n * 0.45);
      this.px(x, dy - i, '#e9fbff', 1, 1, alpha);
      this.px(x + 1, dy - i, '#a5dcf0', lit, 1, alpha);
      this.px(x + 1 + lit, dy - i, '#4f93c4', Math.max(1, Math.floor(n * 0.5)), 1, alpha);
    }
  }

  /** What a blow strikes off its foe. `from`, `n`: which of the sparks. */
  sparks(dx, dy, q, { from = 0, n = 34 } = {}) {
    const s = (q - this.H) / 1000;
    if (s <= 0) return;
    for (const p of SPARKS.slice(from, from + n)) {
      const k = s / (p.life * 1.6);
      if (k > 1) continue;
      const d = p.speed * s * (1 - k * 0.4);
      const length = Math.round(6 * (1 - k)) + 1;
      for (let i = 0; i < length; i++)
        this.px(
          dx + Math.cos(p.angle) * (d - i),
          dy + Math.sin(p.angle) * (d - i) + 80 * s * s,
          p.colour,
        );
    }
  }

  /** The cut a blade leaves in the air: a bright bar that runs out behind it. */
  slash(q, y, [a0, a1], [b0, b1], thick = 5) {
    const u = seg(q, this.H - 30, this.H + 190);
    if (u <= 0 || u >= 1) return;
    const h = Math.max(1, Math.round(thick * (1 - u)));
    const from = lerp(a0, a1, ease(seg(u, 0.25, 1)));
    const to = lerp(b0, b1, ease(cl(u * 5)));
    this.px(from, y - (h >> 1), '#fff6da', to - from, h);
    if (h > 2) this.px(from + 6, y - (h >> 2), '#ffffff', to - from - 12, h >> 1);
  }

  /** Half of a blade's ring about the fighter: the far side of it, or the near one. */
  sweep(q, t0, t1, dx, front) {
    const k = seg(q, t0, t1);
    if (k <= 0 || k >= 1) return;
    const head = -2.6 + k * 8.2;
    const length = 3.6 * Math.sin(Math.PI * Math.min(1, k * 1.15 + 0.12));
    for (let i = 0; i < 150; i++) {
      const u = i / 150;
      const a = head - u * length;
      if (Math.sin(a) > 0 !== front) continue;
      const w = Math.max(1, Math.round(4 * (1 - u)));
      const colour = u < 0.3 ? '#ffffff' : u < 0.65 ? '#dff3ef' : '#8fd6cf';
      this.px(dx + Math.cos(a) * 47, Math.sin(a) * 13 - 34 - (w >> 1), colour, 2, w, 1 - u * 0.55);
    }
  }
}

/** A circle's worth of anything: see(angle, i). */
export function round(n, see) {
  for (let i = 0; i < n; i++) see((i / n) * TURN, i);
}
