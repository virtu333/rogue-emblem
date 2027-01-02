// MapEnding.js — the parts of the ending that happen on the battle map (docs/specs/last-thread.md):
// the cloth comes down over it, the commander asks for the names again and each goes to Sera as a
// gold thread, and after the cutscene the lake fills the hole and the one left standing in it goes
// under. The battle is won and saved before any of it: what it moves are pictures, never units.

import { bodyCenter, footprintSize } from '../../engine/EntitySystem.js';
import { trueNameOf } from '../../engine/TakenNames.js';
import { CLOTH_SPAN, paintCloth, paintPit, paintWater } from '../../art/lastThread/mapCloth.js';
import { TILE_SIZE } from '../../utils/constants.js';
import { InputAction } from '../../utils/InputActions.js';
import { popInputScope, pushInputScope } from '../../utils/inputFocus.js';
import { lordCue } from '../../utils/musicConfig.js';
import { DOM_UI_DEPTHS } from '../../utils/uiDepths.js';
import { drawArrivalGraphic, setUnitPartsVisible } from '../arrivalGraphic.js';
import { el } from '../ceremonyDom.js';
import { playCue } from '../ceremonyMusic.js';
import { safeBattlePresentation } from '../safeBattlePresentation.js';
import { partsOf } from './takenBack.js';
import './lastThread.css';

const DEPTH = Object.freeze({ pit: 8.55, water: 8.6, ripple: 9, thread: 930 });
const GOLD = 0xffc24a;
const PALE = 0xfff0c4;
const DROP_MS = 430;
const STEP_MS = 190; // his walk, a tile
const BEATS = 3; // pictures of moving water
const BEAT_MS = 420;
/** The ring of tiles round its bed, in the order the water takes them; the middle goes last. */
const INWARD = [[2, 0], [0, 2], [0, 0], [2, 2], [1, 0], [2, 1], [0, 1], [1, 2], [1, 1]]; // prettier-ignore

const sideOf = (from, to) => [Math.sign(to[0] - from[0]), Math.sign(to[1] - from[1])];

export class MapEnding {
  /**
   * @param {object} scene  the battle, won
   * @param {{ fallen: object, ally: object|null, say: Function }} o  `fallen`: the body still on
   *   the board; `say(lines, skip)`: bubbles over the map, one after another
   */
  constructor(scene, { fallen, ally, say }) {
    Object.assign(this, { scene, fallen, ally, say });
    this.still = Boolean(scene._reduceMotion?.());
    this.drawn = new Set();
    this.keys = new Set();
    this.seer = scene.playerUnits.find((unit) => unit.isLord && trueNameOf(unit) === 'Sera');
    const { col, row } = bodyCenter(fallen);
    this.mid = { col, row, ...scene.grid.gridToPixel(col, row) };
    this._onShutdown = () => this.destroy();
    scene.events.once('shutdown', this._onShutdown);
  }

  // ── Small tools ────────────────────────────────────────────────────────

  _keep(object) {
    this.drawn.add(object);
    return object;
  }

  _drop(object) {
    this.drawn.delete(object);
    object?.destroy?.();
  }

  _texture(key, paint) {
    const { textures } = this.scene;
    if (textures.exists(key)) return key;
    const { w, h, px } = paint();
    const texture = textures.createCanvas(key, w, h);
    const ctx = texture.getContext();
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0);
    texture.refresh();
    this.keys.add(key);
    return key;
  }

  /** One tween, or its end at once under Reduce motion and once skipped. */
  _move(skip, targets, to, duration, ease = 'Sine.easeInOut') {
    const list = [targets].flat().filter((t) => t && t.active !== false);
    const settle = () => {
      for (const target of list) Object.assign(target, to);
    };
    if (!list.length) return Promise.resolve();
    if (this.still || skip.skipped) {
      settle();
      return Promise.resolve();
    }
    let tween;
    const played = new Promise((resolve) => {
      tween = this.scene.tweens.add({ targets: list, ...to, duration, ease, onComplete: resolve });
    });
    return Promise.race([played, skip.wait(duration + 400)]).then(() => {
      if (!skip.skipped) return;
      tween?.stop?.();
      settle();
    });
  }

  _sfx(name, volume = 1) {
    this.scene.registry.get('audio')?.playSFX?.(name, volume, { overHush: true });
  }

  // ── 1: the cloth comes down ────────────────────────────────────────────

  async drop(skip) {
    const { scene, fallen, mid } = this;
    document.documentElement.classList.add('lt-ending');
    for (const unit of scene.enemyUnits) {
      const parts = partsOf(unit);
      if (unit !== fallen)
        void this._move(skip, parts, { alpha: 0 }, 700).then(() =>
          setUnitPartsVisible(unit, false),
        );
    }
    for (const part of [fallen.hpBar?.bg, fallen.hpBar?.fill, fallen.factionIndicator])
      part?.setVisible?.(false);
    await skip.wait(900);
    const cloth = this._keep(
      scene.add
        .image(
          mid.x,
          mid.y - (this.still || skip.skipped ? 0 : 190),
          this._texture('lt-cloth', paintCloth),
        ) // prettier-ignore
        .setDepth((fallen.graphic?.depth ?? 10) + 0.004),
    );
    this.cloth = cloth;
    const full = CLOTH_SPAN / cloth.width;
    cloth.setScale(full);
    if (!this.still && !skip.skipped) {
      this._sfx('sfx_cloak_turn');
      cloth.setAlpha(0.2).setScale(full * 1.12, full * 1.2);
      await this._move(skip, cloth, { y: mid.y, alpha: 1, scaleX: full, scaleY: full }, DROP_MS, 'Quad.easeIn'); // prettier-ignore
      this._sfx('sfx_quake', 0.5);
      scene._combatFx?.shake?.('crit');
      await this._move(skip, cloth, { scaleY: full * 0.94 }, 70);
      await this._move(skip, cloth, { scaleY: full }, 160);
    }
    this._cords();
    await skip.wait(700);
  }

  /** What ties it: a gold cord at each corner, going off to where it was fastened. */
  _cords() {
    const { scene, mid } = this;
    const cords = this._keep(scene.add.graphics().setDepth(this.cloth.depth - 0.002));
    const half = CLOTH_SPAN / 2 - 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) // prettier-ignore
      for (const [width, color, alpha] of [
        [3, 0x7a4a1c, 0.5],
        [1, GOLD, 0.95],
      ]) {
        // prettier-ignore
        cords.lineStyle(width, color, alpha);
        cords.lineBetween(
          mid.x + sx * half,
          mid.y + sy * half,
          mid.x + sx * (half + 30),
          mid.y + sy * (half + 24),
        );
      }
  }

  // ── 2: the names, given ────────────────────────────────────────────────

  /**
   * @param {object} words  data/lastThread.json's `ending`
   */
  async give(words, skip) {
    const { scene, seer } = this;
    await this.say(words.give, skip);
    const army = scene.playerUnits.filter((unit) => unit.currentHP > 0);
    const first = army.find((unit) => unit.isCommander && unit !== seer) || army.find((u) => u !== seer); // prettier-ignore
    if (first && !skip.skipped) await this._ask(first, words.giveHint, skip);
    const rest = army.filter((unit) => unit !== first && unit !== seer);
    const walk = this._walkRound(skip);
    if (first) await this._lend(first, skip);
    for (const unit of [...rest.filter((u) => u.isLord), ...rest.filter((u) => !u.isLord)])
      await this._lend(unit, skip);
    await walk;
    await this.say(words.farSide, skip);
    await skip.wait(500);
  }

  /** The commander's plate, lit: it waits for the player. */
  _ask(unit, hint, skip) {
    const { scene } = this;
    const plate = el('button', 'lt-give');
    plate.type = 'button';
    plate.style.setProperty('--lt-give-z', DOM_UI_DEPTHS.RALLY);
    plate.append(el('strong', '', trueNameOf(unit)), el('small', '', hint));
    document.body.append(plate);
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const at = this._onPage(unit);
      if (!at) return;
      const { width, height } = plate.getBoundingClientRect();
      const x = Math.min(innerWidth - width - 8, Math.max(8, at.x - width / 2));
      const above = at.y - at.tile * 1.15 - height;
      plate.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(8, above))}px)`;
    };
    follow();
    plate.focus({ preventScroll: true });
    this._asking = plate;
    return skip
      .until(
        () =>
          new Promise((resolve) => {
            plate.addEventListener('click', resolve, { once: true });
            for (const type of ['keydown', 'pointerdown'])
              plate.addEventListener(type, (event) => event.stopPropagation());
            pushInputScope(plate, (action) => action === InputAction.CONFIRM && plate.click());
          }),
      )
      .finally(() => {
        cancelAnimationFrame(frame);
        popInputScope(plate);
        plate.remove();
        this._asking = null;
      });
  }

  /** Where a unit is on the page, and how large a tile is there. */
  _onPage(unit) {
    const { scene } = this;
    const world = scene.grid.gridToPixel(unit.col, unit.row);
    const canvas = scene.game.canvas.getBoundingClientRect();
    const k = canvas.width / scene.scale.width;
    const a = scene._worldToScreen(world.x, world.y);
    const b = scene._worldToScreen(world.x + TILE_SIZE, world.y);
    if (!a || !b) return null;
    return { x: canvas.left + a.x * k, y: canvas.top + a.y * k, tile: Math.abs(b.x - a.x) * k };
  }

  /** A hero says their own name, and it goes to her as a thread. */
  async _lend(unit, skip) {
    const { scene, seer } = this;
    if (skip.skipped || !unit.graphic) return;
    const name = trueNameOf(unit);
    const ms = unit.isLord ? 1000 : 640;
    const cue = lordCue({ isLord: unit.isLord, name });
    if (cue) void playCue(scene, cue, { duck: 1, overHush: true });
    scene._battleBeats?.speakOver?.(unit, `${name}.`, { holdMs: ms + 200, fadeMs: 200 });
    safeBattlePresentation('a name lent', () => this._thread(unit, seer, skip), { scene });
    await skip.wait(ms);
  }

  _thread(from, to, skip) {
    if (!from?.graphic || !to?.graphic) return;
    const { scene } = this;
    const line = this._keep(scene.add.graphics().setDepth(DEPTH.thread));
    line._forceWorldCamera = true; // it runs between tiles, whatever the map's zoom
    const a = { x: from.graphic.x, y: from.graphic.y - 4 };
    const b = { x: to.graphic.x, y: to.graphic.y - 6 };
    const sag = 10 + Math.hypot(a.x - b.x, a.y - b.y) * 0.12;
    const points = Array.from({ length: 29 }, (_, i) => {
      const t = i / 28;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t + Math.sin(Math.PI * t) * sag,
      };
    });
    const draw = (p) => {
      const upTo = points.slice(0, Math.max(2, Math.ceil(p * points.length)));
      line.clear();
      line.lineStyle(3, GOLD, 0.28).strokePoints(upTo);
      line.lineStyle(1, PALE, 0.95).strokePoints(upTo);
      const head = upTo.at(-1);
      if (p < 1) line.fillStyle(PALE, 1).fillCircle(head.x, head.y, 2);
    };
    if (this.still) {
      draw(1);
      return;
    }
    const reel = { p: 0 };
    scene.tweens.add({
      targets: reel,
      p: 1,
      duration: 620,
      ease: 'Sine.easeInOut',
      onUpdate: () => !skip.skipped && line.active && draw(reel.p),
      onComplete: () => line.active && draw(1),
    });
  }

  /** He goes round it, to the side away from her. */
  async _walkRound(skip) {
    const { scene, ally, seer } = this;
    if (!ally) return;
    if (!ally.graphic) {
      // He had gone down on a knee and left the field: he gets up where he was.
      drawArrivalGraphic(scene, ally, 'last battle ally');
      await skip.wait(300);
    }
    ally.hpBar?.bg?.setVisible(false);
    ally.hpBar?.fill?.setVisible(false);
    const to = this._farSide(seer || ally);
    const at = [ally.col, ally.row];
    for (const [col, row] of this._wayRound(at, to)) {
      const { x, y } = scene.grid.gridToPixel(col, row);
      const by = { x: x - ally.graphic.x, y: y - ally.graphic.y };
      const far = Math.hypot(by.x, by.y) / TILE_SIZE;
      const moved = partsOf(ally).map((part) =>
        this._move(skip, part, { x: part.x + by.x, y: part.y + by.y }, far * STEP_MS, 'Linear'),
      );
      await Promise.all(moved);
      ally.graphic?.setDepth?.(10 + row * 0.01);
    }
    Object.assign(ally, { col: to[0], row: to[1] });
  }

  _free([col, row]) {
    const { scene, ally } = this;
    if (col < 0 || row < 0 || col >= scene.grid.cols || row >= scene.grid.rows) return false;
    return !scene.playerUnits.some((u) => u !== ally && u.col === col && u.row === row);
  }

  /** The tile beside it that is farthest from `who`, with nobody on it. */
  _farSide(who) {
    const { mid } = this;
    const beside = [-1, 0, 1].flatMap((i) => [
      [mid.col + i, mid.row - 2],
      [mid.col + i, mid.row + 2],
      [mid.col - 2, mid.row + i],
      [mid.col + 2, mid.row + i],
    ]);
    const far = ([col, row]) => Math.abs(col - who.col) + Math.abs(row - who.row) + (col === mid.col || row === mid.row ? 0.5 : 0); // prettier-ignore
    return beside.filter((tile) => this._free(tile)).sort((a, b) => far(b) - far(a))[0] || [who.col, who.row]; // prettier-ignore
  }

  /** Corners to turn between two places so that the walk goes round the body, never over it. */
  _wayRound(from, to) {
    const { mid } = this;
    const a = sideOf([mid.col, mid.row], from);
    const b = sideOf([mid.col, mid.row], to);
    const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]; // prettier-ignore
    const find = ([x, y]) => ring.findIndex(([X, Y]) => X === x && Y === y);
    const [start, end] = [find(a), find(b)];
    if (start < 0 || end < 0) return [to];
    const ways = [1, -1].map((turn) => {
      const way = [];
      for (let i = start; i !== end; i = (i + turn + 8) % 8) way.push(ring[i]);
      return way;
    });
    const way = ways[0].length <= ways[1].length ? ways[0] : ways[1];
    return [
      ...way
        .filter(([x, y]) => x && y)
        .map(([x, y]) => [mid.col + x * 2, mid.row + y * 2])
        .filter(([col, row]) => col !== from[0] || row !== from[1]),
      to,
    ];
  }

  // ── 4: the hole, and the lake coming in ────────────────────────────────

  /** What is there once the cloth has closed: nothing, and him standing in it. */
  empty() {
    const { scene, fallen, ally, mid } = this;
    document.documentElement.classList.add('lt-ending');
    for (const object of [...this.drawn]) this._drop(object);
    this.cloth = null;
    for (const unit of scene.enemyUnits) if (unit !== fallen) setUnitPartsVisible(unit, false);
    setUnitPartsVisible(fallen, false);
    const { width } = footprintSize(fallen);
    const span = TILE_SIZE * width;
    const pit = this._keep(
      scene.add
        .image(
          mid.x,
          mid.y,
          this._texture('lt-pit', () => paintPit(span)),
        )
        .setDepth(DEPTH.pit),
    );
    pit.setDisplaySize(span, span);
    if (!ally) return;
    if (!ally.graphic) drawArrivalGraphic(scene, ally, 'last battle ally');
    const by = { x: mid.x - (ally.graphic?.x ?? mid.x), y: mid.y - (ally.graphic?.y ?? mid.y) };
    for (const part of partsOf(ally)) {
      part.x += by.x;
      part.y += by.y;
    }
    for (const part of [ally.hpBar?.bg, ally.hpBar?.fill, ally.factionIndicator])
      part?.setVisible?.(false);
    ally.graphic?.setDepth?.(10 + mid.row * 0.01);
    Object.assign(ally, { col: mid.col, row: mid.row });
  }

  async flood(words, skip) {
    const { ally } = this;
    await skip.wait(900);
    if (!skip.skipped) this._sfx('sfx_quake', 0.35);
    const tiles = INWARD.slice(0, 8);
    const rising = (async () => {
      for (const tile of tiles) {
        this._pour(tile, skip);
        await skip.wait(680);
      }
    })();
    await skip.wait(900);
    await this.say(words.stays.slice(0, 2), skip);
    await rising;
    await this.say(words.stays.slice(2), skip);
    this._pour(INWARD[8], skip);
    await skip.wait(300);
    if (ally?.graphic) await this._sink(ally, skip);
    await skip.wait(900);
  }

  _pour([i, j], skip) {
    const { scene, mid } = this;
    const at = scene.grid.gridToPixel(mid.col - 1 + i, mid.row - 1 + j);
    const keys = Array.from({ length: BEATS }, (_, beat) =>
      this._texture(`lt-water-${i}${j}-${beat}`, () => paintWater(TILE_SIZE, [i, j], beat)),
    );
    const tile = this._keep(scene.add.image(at.x, at.y, keys[0]).setDepth(DEPTH.water));
    tile.setDisplaySize(TILE_SIZE, TILE_SIZE).setAlpha(0);
    void this._move(skip, tile, { alpha: 1 }, 520);
    if (this.still) return;
    let beat = 0;
    const flow = scene.time.addEvent({
      delay: BEAT_MS,
      loop: true,
      callback: () => tile.active && tile.setTexture(keys[++beat % BEATS]),
    });
    tile.once('destroy', () => flow.remove());
  }

  /** The water has his tile: he goes straight down, and it closes. */
  async _sink(ally, skip) {
    const { graphic } = ally;
    const { mid } = this;
    const foot = mid.y + TILE_SIZE / 2 - 2;
    const top = graphic.y;
    const crop = () => {
      const k = graphic.displayHeight / graphic.height;
      const shown = foot - (graphic.y - graphic.displayHeight / 2);
      graphic.setCrop?.(0, 0, graphic.width, Math.max(0, shown / k));
    };
    this._ripple(1);
    if (!skip.skipped) this._sfx('sfx_sword_sinks', 0.8);
    const reel = { y: 0 };
    if (!this.still && !skip.skipped) {
      await Promise.race([
        new Promise((resolve) => {
          let rung = 0;
          this.scene.tweens.add({
            targets: reel,
            y: 52,
            duration: 3000,
            ease: 'Sine.easeIn',
            onUpdate: () => {
              if (!graphic.active) return;
              graphic.y = top + reel.y;
              crop();
              if (reel.y > rung * 9) {
                rung++;
                this._ripple(0.7);
              }
            },
            onComplete: resolve,
          });
        }),
        skip.wait(3400),
      ]);
    }
    setUnitPartsVisible(ally, false);
    this._ripple(1.4);
  }

  _ripple(size) {
    if (this.still) return;
    const { scene, mid } = this;
    const y = mid.y + 13;
    const ring = this._keep(
      scene.add.ellipse(mid.x, y, 14, 6).setStrokeStyle(1, 0xd8b4dc, 0.9).setDepth(DEPTH.ripple),
    );
    scene.tweens.add({
      targets: ring,
      scaleX: 4.4 * size,
      scaleY: 4.4 * size,
      alpha: 0,
      duration: 1400,
      ease: 'Quad.easeOut',
      onComplete: () => this._drop(ring),
    });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.events?.off?.('shutdown', this._onShutdown);
    this._asking?.remove();
    document.documentElement.classList.remove('lt-ending');
    for (const object of [...this.drawn]) this._drop(object);
    for (const key of this.keys)
      if (this.scene.textures?.exists?.(key)) this.scene.textures.remove(key);
    this.keys.clear();
  }
}
