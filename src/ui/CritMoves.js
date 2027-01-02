/**
 * CritMoves — plays a class's or a lord's own critical hit (src/art/critMoves/) on the map.
 *
 * The unit's sprite is hidden and the move painted in its place on two canvases, one behind
 * the units and one before them, from the moment it starts to the moment it is home again.
 * CombatChoreography gives it its place in the strike: it waits for the blow to land, does
 * there what every strike does (the number, the HP bar, the flash), then lets the move end.
 *
 * Owned by CombatFxController, whose poses and homes it uses, so a strike cut short cleans up
 * in one place. Only in full motion at Normal speed; anything missing (no drawing for this
 * body, another weapon, a sheet still loading, no room beside the foe) is the ordinary crit.
 * So is every crit after one that could not be drawn: an error here, and above all in the
 * frame callback, where it would stop the game's loop, ends the move and nothing else.
 * Presentation only: never Math.random, never the result.
 */
import { battleSpeed } from '../utils/combatTiming.js';
import { FX_TILE } from '../art/combatFx/strikePlan.js';
import { hurryCrit, readyCrit, stageOf } from './critSheets.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
import { getFootprint, isLargeUnit } from '../engine/EntitySystem.js';
import { hiddenFrame } from './unitPoses.js';
import { sampleSprite } from './spriteSampling.js';

const FRONT = 11.4; // over the units and their labels, under the effects and the HP bars
const BACK = 9.5; // on the ground, over its marks, under every unit
const SWING_MS = 90;
const FX_SCALE = 0.5; // of a fighter's sprite on the map
const FEET = 24; // from a sprite's middle down to its feet, in its own pixels (a large one: move.foot)

let seq = 0;

/** From one sprite's tile to the other's, as they are drawn. */
const between = (g, t) => [
  (t._fxHomeX ?? t.x) - (g._fxHomeX ?? g.x),
  (t._fxHomeY ?? t.y) - (g._fxHomeY ?? g.y),
];

export class CritMoves {
  constructor(fx) {
    this.fx = fx;
    this._now = null; // the move being played
    this._failed = false; // one could not be drawn: no more of them in this battle
    this._onFrame = () => this._try(() => this._draw());
  }

  /** Draw something: false, and the unit its own sprite again, when that fails. */
  _try(draw) {
    const done = safeBattlePresentation('critical move', () => (draw(), true), {
      scene: this.fx.scene,
    });
    if (done) return true;
    this._failed = true;
    this.end();
    return false;
  }

  /** What is struck, for critSheets, or null when no crit of this kind can play now. */
  _blow(striker, target, { familyId, distance }) {
    const { fx } = this;
    const [g, t] = [striker?.graphic, target?.graphic];
    if (!g?.scene || !t || g.visible === false || t.visible === false) return null;
    if (battleSpeed(fx.scene) !== 'normal' || fx._reduced() || fx._low()) return null;
    if (this._failed || !fx.scene.textures?.createCanvas) return null;
    if (target.isEntity) return null;
    const [dx, dy] = between(g, t);
    const steep = Math.abs(dx) >= Math.abs(dy) ? null : dy < 0 ? 'up' : 'down';
    return { weaponType: striker.weapon?.type, familyId, distance, steep };
  }

  /** The cut-in of a crit is about to show: get its drawings ready behind it. */
  prepare(striker, target, facts) {
    const blow = this._blow(striker, target, facts);
    if (blow) hurryCrit(striker, blow);
  }

  /**
   * The crit this strike plays, or null: { ms (to the blow), length, ... }.
   * @param {object} blow { familyId, distance }
   */
  plan(striker, target, facts) {
    const blow = this._blow(striker, target, facts);
    const crit = blow && readyCrit(striker, blow, { finish: true });
    const place = crit && this._place(striker, target, crit);
    return place && { ...crit, ...place, ms: crit.move.hit };
  }

  /**
   * Where it is played from, and which way. Every move strikes to the side: at a foe above or
   * below, a fighter comes at it from the free tile beside it. What flies finds its own way.
   * `shut`: the tiles where it may not be seen, for someone or something is there: past the foe
   * (where a dash ends) and behind itself (where a charge starts).
   */
  _place(striker, target, { far, move }) {
    const [g, t] = [striker.graphic, target.graphic];
    const [x, y] = [g._fxHomeX ?? g.x, g._fxHomeY ?? g.y];
    const [tx, ty] = [t._fxHomeX ?? t.x, t._fxHomeY ?? t.y];
    // all of it where the foe stands
    if (move.still) return { x: tx, y: ty, flip: false, dx: 0, dy: 0, away: false };
    const [dx, dy] = between(g, t);
    const beside = Math.abs(dx) >= Math.abs(dy);
    if (far && !beside && !move.anywhere) return null;
    // a body of several tiles is no one to dash through
    if (!far && !move.anywhere && isLargeUnit(target)) return null;
    const free = (side, tiles) => this._free(striker, tx + side * tiles * FX_TILE, ty);
    const shut = (side) => ({ past: !free(-side, 1), behind: !free(side, 2) });
    // one that comes down next to its foe does so where there is room
    const sides = g.flipX ? [1, -1] : [-1, 1];
    const near = !far && !beside && move.lands ? (sides.find((side) => free(side, 1)) ?? 0) : null;
    if (far || beside || move.anywhere)
      return {
        x,
        y,
        flip: near ? near > 0 : dx ? dx < 0 : Boolean(g.flipX),
        dx,
        dy,
        away: false,
        shut: near === 0 ? { near: true } : far || !beside ? {} : shut(dx < 0 ? 1 : -1),
      };
    // the side it is turned to first
    for (const side of sides)
      if (free(side, 1))
        return {
          x: tx + side * FX_TILE,
          y: ty,
          flip: side > 0,
          dx: -side * FX_TILE,
          dy: 0,
          away: true,
          shut: shut(side),
        };
    return null;
  }

  /** Whether the tile drawn at (x, y) is one it could stand on, with nobody to be seen there. */
  _free(striker, x, y) {
    const { scene } = this.fx;
    const tile = scene.grid?.pixelToGrid?.(x, y);
    if (!tile || scene.grid.isVisible?.(tile.col, tile.row) === false) return false;
    const cost = scene.grid.getMoveCost?.(tile.col, tile.row, striker.moveType || 'Infantry');
    if (!(cost < Infinity)) return false;
    const units = [scene.playerUnits, scene.enemyUnits, scene.npcUnits].flatMap(
      (list) => list || [],
    );
    return !units.some(
      (u) =>
        u !== striker &&
        u?.graphic?.scene &&
        u.graphic.visible !== false &&
        getFootprint(u).some(({ col, row }) => col === tile.col && row === tile.row),
    );
  }

  /** Play until the blow lands (awaited). False: it could not start, and the unit lunged. */
  async approach(plan, striker, target, { onSound = null } = {}) {
    const { fx } = this;
    fx.settle(striker);
    fx.settle(target);
    fx.stances.begin(striker, target, { fresh: true });
    if (!plan.move.still) {
      fx.stances.faceAway(striker, plan.flip);
      fx.stances.faceAway(target, !plan.flip);
    }
    if (!this._try(() => this._begin(plan, striker))) {
      onSound?.();
      await fx.lungeForward(striker, target, { tempo: plan.far ? 'ranged' : 'normal' });
      return false;
    }
    // the weapon is heard as it comes down, not while it is raised
    fx._later(plan.ms - SWING_MS, () => onSound?.());
    await fx.scene._awaitSceneDelay(plan.ms, { label: 'combat_fx_crit_move' });
    return true;
  }

  _begin(plan, striker) {
    const { fx } = this;
    const { scene } = fx;
    this.end();
    const g = striker.graphic;
    const scale = plan.move.still ? FX_SCALE : g.scaleX;
    const foot = plan.move.foot ?? FEET;
    const stage = stageOf(plan, {
      foe: { x: Math.abs(plan.dx) / scale, y: plan.dy / scale + FEET - foot },
      away: plan.away,
      shut: plan.shut,
    });
    const { width, height, x, y } = stage.canvas;
    const left = (plan.flip ? width - x : x) * scale;
    // known to end() from the first texture on, whatever fails after it
    const layers = [];
    this._now = { stage, striker, layers, from: scene.time.now, landed: false };
    for (const depth of [FRONT, BACK]) {
      const layer = { key: `crit-move:${++seq}` };
      layers.push(layer);
      layer.texture = scene.textures.createCanvas(layer.key, width, height);
      sampleSprite(layer.texture);
      layer.ctx = layer.texture.getContext();
      layer.image = scene.add.image(plan.x - left, plan.y + (foot - y) * scale, layer.key);
      layer.image.setOrigin(0, 0).setScale(scale).setFlipX(plan.flip).setDepth(depth);
    }
    if (!plan.move.still) fx.setPose(striker, hiddenFrame(g));
    scene.events.on('postupdate', this._onFrame);
    this._draw();
  }

  /** The blow has landed: the move goes on from there, however late the frame was. */
  land() {
    const now = this._now;
    if (!now) return;
    now.landed = true;
    now.from = this.fx.scene.time.now - now.stage.H;
  }

  _draw() {
    const now = this._now;
    if (!now) return;
    const { stage, layers } = now;
    const ms = this.fx.scene.time.now - now.from;
    // never past the blow before the strike says it landed
    stage.paint(layers[0].ctx, layers[1].ctx, now.landed ? ms : Math.min(ms, stage.H));
    for (const { texture } of layers) texture.refresh();
  }

  /** The unit is home and its own sprite again (also when a strike is cut short). */
  end() {
    const now = this._now;
    if (!now) return;
    this._now = null;
    const { scene } = this.fx;
    scene.events?.off?.('postupdate', this._onFrame);
    this.fx.releasePose(now.striker);
    now.stage.release();
    for (const { key, image } of now.layers)
      for (const free of [
        () => image?.destroy(),
        () => scene.textures?.exists?.(key) && scene.textures.remove(key),
      ])
        safeBattlePresentation('critical move cleanup', free, { scene });
  }
}
