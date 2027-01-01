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
 * Presentation only: never Math.random, never the result.
 */
import { battleSpeed } from '../utils/combatTiming.js';
import { FX_TILE } from '../art/combatFx/strikePlan.js';
import { readyCrit, stageOf } from './critSheets.js';
import { hiddenFrame } from './unitPoses.js';
import { sampleSprite } from './spriteSampling.js';

const FRONT = 11.4; // over the units and their labels, under the effects and the HP bars
const BACK = 9.5; // on the ground, over its marks, under every unit
const SWING_MS = 90;
const FEET = 24; // from a sprite's middle down to its feet, in its own pixels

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
    this._onFrame = () => this._draw();
  }

  /**
   * The crit this strike plays, or null: { ms (to the blow), length, ... }.
   * @param {object} blow { familyId, distance }
   */
  plan(striker, target, { familyId, distance }) {
    const { fx } = this;
    const [g, t] = [striker?.graphic, target?.graphic];
    if (!g?.scene || !t || g.visible === false || t.visible === false) return null;
    if (battleSpeed(fx.scene) !== 'normal' || fx._reduced() || fx._low()) return null;
    if (!fx.scene.textures?.createCanvas) return null;
    if (striker.isEntity || target.isEntity) return null;
    const [dx, dy] = between(g, t);
    const steep = Math.abs(dx) >= Math.abs(dy) ? null : dy < 0 ? 'up' : 'down';
    const weaponType = striker.weapon?.type;
    const crit = readyCrit(striker, { weaponType, familyId, distance, steep });
    const place = crit && this._place(g, t, crit);
    return place && { ...crit, ...place, ms: crit.move.hit };
  }

  /**
   * Where it is played from, and which way. Every move strikes to the side: at a foe above or
   * below, a fighter comes at it from the free tile beside it. What flies finds its own way.
   */
  _place(g, t, { far, move }) {
    const [x, y] = [g._fxHomeX ?? g.x, g._fxHomeY ?? g.y];
    const [tx, ty] = [t._fxHomeX ?? t.x, t._fxHomeY ?? t.y];
    const [dx, dy] = between(g, t);
    const beside = Math.abs(dx) >= Math.abs(dy);
    if (far && !beside && !move.anywhere) return null;
    if (far || beside) return { x, y, flip: dx ? dx < 0 : Boolean(g.flipX), dx, dy, away: false };
    // the side it is turned to first
    for (const side of g.flipX ? [1, -1] : [-1, 1])
      if (this._free(tx + side * FX_TILE, ty))
        return {
          x: tx + side * FX_TILE,
          y: ty,
          flip: side > 0,
          dx: -side * FX_TILE,
          dy: 0,
          away: true,
        };
    return null;
  }

  /** Whether the tile drawn at (x, y) is on the board with nobody to be seen on it. */
  _free(x, y) {
    const { scene } = this.fx;
    const tile = scene.grid?.pixelToGrid?.(x, y);
    if (!tile || scene.grid.isVisible?.(tile.col, tile.row) === false) return false;
    if (!(scene.grid.getMoveCost?.(tile.col, tile.row, 'Infantry') < Infinity)) return false;
    const units = [scene.playerUnits, scene.enemyUnits, scene.npcUnits].flatMap(
      (list) => list || [],
    );
    return !units.some(
      ({ graphic: o }) =>
        o?.scene &&
        o.visible !== false &&
        Math.abs((o._fxHomeX ?? o.x) - x) < FX_TILE / 2 &&
        Math.abs((o._fxHomeY ?? o.y) - y) < FX_TILE / 2,
    );
  }

  /** Play until the blow lands (awaited). */
  async approach(plan, striker, target, { onSound = null } = {}) {
    const { fx } = this;
    fx.settle(striker);
    fx.settle(target);
    fx.stances.begin(striker, target, { fresh: true });
    fx.stances.faceAway(striker, plan.flip);
    fx.stances.faceAway(target, !plan.flip);
    this._begin(plan, striker);
    // the weapon is heard as it comes down, not while it is raised
    fx._later(plan.ms - SWING_MS, () => onSound?.());
    await fx.scene._awaitSceneDelay(plan.ms, { label: 'combat_fx_crit_move' });
  }

  _begin(plan, striker) {
    const { fx } = this;
    const { scene } = fx;
    this.end();
    const g = striker.graphic;
    const scale = g.scaleX;
    const stage = stageOf(plan, {
      foe: { x: Math.abs(plan.dx) / scale, y: plan.dy / scale },
      away: plan.away,
    });
    const left = (plan.flip ? stage.width - stage.x : stage.x) * scale;
    const layer = (depth) => {
      const key = `crit-move:${++seq}`;
      const texture = scene.textures.createCanvas(key, stage.width, stage.height);
      sampleSprite(texture);
      const image = scene.add.image(plan.x - left, plan.y + (FEET - stage.y) * scale, key);
      image.setOrigin(0, 0).setScale(scale).setFlipX(plan.flip).setDepth(depth);
      return { key, texture, image, ctx: texture.getContext() };
    };
    this._now = {
      stage,
      striker,
      layers: [layer(FRONT), layer(BACK)],
      from: scene.time.now,
      landed: false,
    };
    fx.setPose(striker, hiddenFrame(g));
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
    for (const { key, image } of now.layers) {
      image.destroy();
      if (scene.textures?.exists?.(key)) scene.textures.remove(key);
    }
    this.fx.releasePose(now.striker);
  }
}
