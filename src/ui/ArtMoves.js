/**
 * ArtMoves — plays a weapon art's shared choreography (src/art/combatFx/artMoves.js): how
 * the striker closes on its foe, and what the art draws beside the weapon's own impact.
 *
 * Owned by CombatFxController, whose sprites, timers, poses and homes it uses, so a strike
 * cut short cleans up in one place. Only a strike in full motion comes here: Reduced motion
 * keeps its one still frame and Instant its two baked ones (strikePlan). Presentation only:
 * never Math.random, never the result.
 */
import { ART_MOVES, artFamilyFor, sampleMove } from '../art/combatFx/artMoves.js';
import { FX_TILE, facing, fxRandom, STRIKE_TIMING } from '../art/combatFx/strikePlan.js';
import { combatDuration } from '../utils/combatTiming.js';
import { ART_STREAK } from './CombatStances.js';
import { poseKind } from './unitPoses.js';

const ABOVE_UNITS = 10.95; // a leaping unit passes over every other one
const GROUND = 9; // marks on the ground lie under every unit
const SHADOW_ALPHA = 0.42;
const RAIN_FALL_MS = 78; // fx_art_rain touches the ground this long after it appears
const AREA_POSE_MS = 240;
const FLASH_MS = 50;
const CAST_HOLD_MS = 90; // an area art has struck the ground: its blows are due
const VAULT_PX = 40;

/** Where a drawn-back weapon's point is, from the body, for a unit facing right. */
const TIPS = {
  sword: { side: [-10, -17], up: [8, 12], down: [-6, -20] },
  axe: { side: [-8, -20], up: [9, 12], down: [-5, -21] },
  lance: { side: [15, 0], up: [9, -14], down: [9, 12] },
  bow: { side: [10, -1], up: [7, -9], down: [8, 8] },
  tome: { side: [9, -5], up: [9, -5], down: [9, -5] },
  staff: { side: [-2, -19], up: [-2, -19], down: [-2, -19] },
  none: { side: [8, -4], up: [4, -10], down: [6, 6] },
};

export class ArtMoves {
  constructor(fx) {
    this.fx = fx;
    this._raised = null; // { graphic, depth } of a unit in the air
    this._shadow = null;
    this._flinches = new Map(); // unit -> { flash, timers } struck by an area art
  }

  /**
   * Bring the striker to the point where its blow lands (awaited).
   * opts: ms, miss, onSound (called once, as the weapon starts to move)
   */
  async approach(family, striker, target, { ms, miss = false, onSound = null } = {}) {
    const fx = this.fx;
    const move = ART_MOVES[family];
    const g = striker?.graphic;
    let heard = false;
    const sound = () => {
      if (!heard) onSound?.();
      heard = true;
    };
    if (!move || !g || !fx._live()) {
      sound();
      if (fx._live()) await fx.scene._awaitSceneDelay(ms, { label: 'combat_fx_art_move' });
      return;
    }
    const epoch = fx.epoch;
    fx.settle(striker);
    if (target?.name && target.graphic) fx.settle(target);
    const stances = fx.stances;
    stances.begin(striker, target, { fresh: true });
    const { nx, ny } = fx._dir(g, target?.graphic);
    const [hx, hy] = [g._fxHomeX, g._fxHomeY];
    const own = stances.set;
    // A foe on the row above is struck at upward, whatever the way there.
    const setOf = (pose) => (pose.set === 'down' && own === 'up' ? null : pose.set) || own;
    const base = Boolean(g.flipX);
    let pose = null;
    let cues = 0;
    const from = setOf(move.keys[0]);
    const context = { striker, target, nx, ny, from, base, miss, ms };
    const place = (u) => {
      const at = sampleMove(move, u);
      g.x = hx + nx * at.along - ny * at.side;
      g.y = hy + ny * at.along + nx * at.side - at.lift;
      if (at.pose !== pose) {
        pose = at.pose;
        stances.faceAway(striker, Boolean(pose.turned) !== base);
        stances.strike(striker, pose.step, {
          tint: ART_STREAK,
          streak: pose.streak !== false && pose.step !== 'cock',
          set: setOf(pose),
        });
      }
      while (cues < move.cues.length && u >= move.cues[cues].at)
        this._cue(move.cues[cues].id, context, cues++);
      if (u >= move.sound) sound();
      this._moveShadow(g, hx + nx * at.along, hy + ny * at.along, at.lift);
    };
    place(0);
    await fx.scene._awaitSceneTween(
      {
        targets: g,
        x: hx + nx * move.keys.at(-1).along,
        y: hy + ny * move.keys.at(-1).along,
        duration: ms,
        ease: 'Linear',
        onUpdate: (tween) => {
          if (!fx.stale(epoch) && g._fxHomeX !== undefined) place(tween?.progress ?? 1);
        },
      },
      { label: 'combat_fx_art_move' },
    );
    if (fx.stale(epoch)) return;
    sound();
    this.end();
    stances.faceAway(striker, base);
    stances.aim(setOf(pose));
    stances.strike(striker, 'hit', { tint: ART_STREAK });
  }

  _cue(id, c, index) {
    const fx = this.fx;
    const g = c.striker.graphic;
    if (g.visible === false) return;
    const body = { x: g.x, y: g.y - ((g.displayHeight || 32) > 40 ? 6 : 1) };
    if (id === 'gather') {
      const tips = TIPS[poseKind(g)] || TIPS.none;
      const [tx, ty] = tips[c.from] || tips.side;
      fx.playOverlay('fx_art_gather', body.x + (c.base ? -tx : tx), body.y + ty);
    } else if (id === 'spin') {
      const at = [body.x + c.nx * 6, body.y + c.ny * 6 + 6];
      fx.playOverlay('fx_art_spin_back', ...at, { flipX: c.base, depth: (g.depth ?? 10) - 0.02 });
      fx.playOverlay('fx_art_spin', ...at, { flipX: c.base });
    } else if (id === 'rush') {
      fx.playOverlay('fx_art_dash', body.x + c.nx * 6, body.y + c.ny * 6 + 3, {
        ...facing(c.nx, c.ny),
        delay: c.ms * 0.16,
      });
      for (const share of [0, 0.14, 0.28])
        fx._later(c.ms * share, () => fx.ghost(c.striker, { alpha: 0.5, fadeMs: 170 }));
    } else if (id === 'cut') {
      fx.ghost(c.striker, { alpha: 0.4, fadeMs: 130 });
      const on = c.miss ? null : fx.pointsOf(c.target)?.body;
      if (on) fx.playOverlay('fx_art_cut', on.x, on.y, { flipX: index % 2 === 1 });
    } else if (id === 'leap') {
      fx.ghost(c.striker, { alpha: 0.4, fadeMs: 200 });
      this._raise(g);
    }
  }

  /** Off the ground: over every other unit, its shadow left below. */
  _raise(g) {
    this._raised = { graphic: g, depth: g.depth };
    g.setDepth?.(ABOVE_UNITS);
    if (this.fx._low() || !this.fx._atlasReady()) return;
    this._shadow = this.fx._spawn('fx_art_shadow', g.x, g.y, { depth: GROUND })?.[0] ?? null;
    this._shadow?.setAlpha?.(SHADOW_ALPHA);
  }

  _moveShadow(g, x, y, lift) {
    if (!this._shadow) return;
    this._shadow.x = x;
    this._shadow.y = y + ((g.displayHeight || 32) > 40 ? 13 : 12);
    this._shadow.setFrame?.(`fx_art_shadow/${lift > 17 ? 2 : lift > 7 ? 1 : 0}`);
  }

  /** Back on the ground (also when a strike is cut short). */
  end() {
    if (this._raised?.graphic.scene) this._raised.graphic.setDepth?.(this._raised.depth);
    this._raised = null;
    if (this._shadow) this.fx._dispose(this._shadow);
    this._shadow = null;
  }

  /**
   * A volley's flight (awaited): the shot goes up out of sight and comes down as many. One
   * shaft lands on the foe as the wait ends; the rest fall about it a little before and after.
   * opts.tiles: the tiles of an area art, as { x, y } points on their ground.
   */
  async rain(striker, ground, { ms, miss = false, seed = 0, tiles = null } = {}) {
    const fx = this.fx;
    const from = fx.pointsOf(striker)?.body;
    if (!from || !ground || !fx._live()) return;
    const { count, spread } = ART_MOVES.volley.rain;
    const rand = fxRandom(seed ^ 0x2f6e2b1);
    const epoch = fx.epoch;
    const drop = (x, y, landsAt) =>
      fx.playOverlay('fx_art_rain', Math.round(x), Math.round(y), {
        delay: Math.max(1, landsAt - RAIN_FALL_MS),
      });
    drop(ground.x + (miss ? 13 : 0), ground.y + (miss ? 3 : -2), ms);
    const n = tiles ? Math.min(14, 3 + tiles.length * 2) : count - 1;
    for (let i = 0; i < n; i++) {
      const at = tiles ? tiles[i % tiles.length] : ground;
      const away = (rand() < 0.5 ? -1 : 1) * (0.45 + 0.55 * rand()) * spread;
      drop(at.x + away, at.y - 3 + rand() * 9, ms - 70 + (190 * (i + rand())) / n);
    }
    const up = Math.sign(ground.x - from.x) || 1;
    const arrow = fx._spawn('fx_proj_arrow', from.x, from.y, {
      rotation: -1.15 * up,
      depth: 11.85,
    });
    if (up < 0) arrow?.forEach((s) => s.setRotation(Math.PI + 1.15));
    const state = { u: 0 };
    const fly = () => {
      const u = Math.min(1, state.u / 0.55);
      arrow?.forEach((s) => {
        s.setPosition(from.x + up * (6 + 34 * u), from.y - 8 - 84 * u);
        s.setAlpha?.(u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 1);
      });
    };
    fly();
    await fx.scene._awaitSceneTween(
      { targets: state, u: 1, duration: ms, ease: 'Linear', onUpdate: fly },
      {
        label: 'combat_fx_travel',
        onCancel: () => arrow?.forEach((s) => fx._dispose(s)),
      },
    );
    if (!fx.stale(epoch)) arrow?.forEach((s) => fx._dispose(s));
  }

  /** What the art draws as its blow arrives, hit or miss. */
  arrive(family, striker, target, weaponFamily, { miss = false } = {}) {
    const move = ART_MOVES[family];
    if (!move?.ground) return;
    const feet = this.fx.pointsOf(target)?.feet;
    if (feet) this._ground(family, feet, weaponFamily, miss ? 'fx_art_land' : null);
  }

  _ground(family, feet, weaponFamily, only = null) {
    const erupts = family === 'eruption' && weaponFamily?.impact?.startsWith('fx_magic');
    const key = only || (erupts ? 'fx_art_erupt' : 'fx_art_land');
    const depth = key === 'fx_art_land' ? { depth: GROUND } : {};
    this.fx.playOverlay(key, feet.x, feet.y, depth);
  }

  /** A charge carries on through its foe while the blow is felt. */
  carryThrough(family, striker, target) {
    const px = ART_MOVES[family]?.through;
    const g = striker?.graphic;
    if (!px || !g || g._fxHomeX === undefined) return;
    const { nx, ny } = this.fx._dir(g, target?.graphic);
    this.fx._motion({
      targets: g,
      x: g.x + nx * px,
      y: g.y + ny * px,
      duration: STRIKE_TIMING.hold.normal * 0.8,
      ease: 'Quad.easeOut',
    });
  }

  /**
   * One foe of an area art takes its share (PostCombatEffects `areaDamage`): it flashes and
   * is bent by the blow. It never moves: a push that follows has settled its place already.
   * The blows of an area come after the strike, whose end must not cut this short, so a
   * flinch keeps its own timers and is put back by `keepFlinches`.
   */
  areaHit(unit) {
    const fx = this.fx;
    const g = unit?.graphic;
    if (!g || g.visible === false || !fx._live()) return;
    const body = fx.pointsOf(unit).body;
    fx.playOverlay('fx_shock_small', body.x, body.y);
    if (fx._reduced() || fx._speed() === 'instant') return;
    this.endFlinch(unit);
    const flinch = { flash: true, timers: [] };
    const after = (ms, done) =>
      flinch.timers.push(fx.scene.time?.delayedCall?.(combatDuration(fx.scene, ms), done));
    this._flinches.set(unit, flinch);
    this._showFlinch(unit, flinch);
    after(FLASH_MS, () => {
      flinch.flash = false;
      if (unit.graphic?.scene) fx.restTint(unit);
    });
    after(AREA_POSE_MS, () => this.endFlinch(unit));
  }

  _showFlinch(unit, { flash }) {
    if (flash) this.fx.tintUnit(unit, 0xffe2c0, { fill: true });
    this.fx.bodyPose(unit, 'hurt');
  }

  /** The strike is over; the foes its area caught are still reeling. */
  keepFlinches() {
    for (const [unit, flinch] of this._flinches)
      if (unit.graphic?.scene) this._showFlinch(unit, flinch);
  }

  /** Stand a foe up again (its time is over, or it falls); every one, without a unit. */
  endFlinch(unit = null) {
    for (const [one, flinch] of unit ? [[unit, this._flinches.get(unit)]] : [...this._flinches]) {
      if (!flinch) continue;
      this._flinches.delete(one);
      for (const timer of flinch.timers) timer?.remove?.(false);
      if (!one.graphic?.scene) continue;
      if (flinch.flash) this.fx.restTint(one);
      this.fx.releasePose(one);
    }
  }

  /**
   * An art aimed at the ground (Starfall Volley, Stormcall): the user looses it and it comes
   * down on every tile of the blast. Awaited until the blows are due.
   */
  async cast(unit, art, weaponFamily, { center, tiles, seed = 0, bow = false, onSound = null }) {
    const fx = this.fx;
    const family = artFamilyFor(art, { ranged: true, bow });
    if (!unit?.graphic || !fx._live()) return;
    if (fx._reduced() || fx._speed() === 'instant') {
      onSound?.();
      this._ground(family, center, weaponFamily);
      return;
    }
    const epoch = fx.epoch;
    const mark = { graphic: { x: center.x, y: center.y - FX_TILE / 2 } };
    await this.approach(family, unit, mark, { ms: ART_MOVES[family].ms, onSound });
    if (fx.stale(epoch)) return;
    // With effects set low nothing is seen to fall: straight to the blows.
    if (family === 'volley' && !fx._low())
      await this.rain(unit, center, { ms: ART_MOVES.volley.rain.ms, seed, tiles });
    else {
      const rand = fxRandom(seed);
      for (const at of tiles)
        fx.playOverlay(weaponFamily.impact, at.x, at.y - 12, { delay: 1 + rand() * 160 });
      this._ground(family, center, weaponFamily);
      await fx.scene._awaitSceneDelay(CAST_HOLD_MS, { label: 'combat_fx_hit_stop' });
    }
    if (!fx.stale(epoch)) this._recover(unit);
  }

  /**
   * A leaping art (Lionheart Thrust) is drawn going over the units between by the tween that
   * takes its user to the landing tile. Returns what to do at each share of the way, or null
   * where the move is drawn plainly.
   */
  vault(unit, to) {
    const fx = this.fx;
    const g = unit?.graphic;
    if (!g || g.visible === false || !fx._live() || fx._reduced() || fx._speed() === 'instant')
      return null;
    const from = { x: g.x, y: g.y };
    fx.stances.begin(unit, { graphic: to });
    fx.stances.strike(unit, 'cock', { set: 'down', streak: false });
    fx.ghost(unit, { alpha: 0.4, fadeMs: 200 });
    this._raise(g);
    return (u) => {
      const lift = VAULT_PX * 4 * u * (1 - u);
      const y = from.y + (to.y - from.y) * u;
      g.x = from.x + (to.x - from.x) * u;
      g.y = y - lift;
      if (u > 0.8) fx.stances.strike(unit, 'swing', { set: 'down', tint: ART_STREAK });
      this._moveShadow(g, g.x, y, lift);
    };
  }

  /** The user of a leaping art comes down. */
  landed(unit) {
    const fx = this.fx;
    const flew = Boolean(this._raised);
    this.end();
    const feet = fx.pointsOf(unit)?.feet;
    if (feet && unit.graphic.visible !== false) this._ground('leap', feet, null);
    if (!flew) return;
    fx.stances.strike(unit, 'hit', { set: 'down', tint: ART_STREAK });
    fx._later(CAST_HOLD_MS, () => this._recover(unit));
  }

  /** The user of a cast or a leap stands easy again while its blows are felt. */
  _recover(unit) {
    const fx = this.fx;
    const g = unit.graphic;
    if (g._fxHomeX !== undefined) g.setPosition(g._fxHomeX, g._fxHomeY);
    fx._clearHome(g);
    fx.followThrough(unit);
    fx._later(AREA_POSE_MS, () => {
      fx.releasePose(unit);
      fx.stances.release(unit);
    });
  }
}
