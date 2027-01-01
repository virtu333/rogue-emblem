/**
 * ThreadbindController — Sera's Threadbind on the board (docs/specs/threadbind.md §5): the
 * strands that run from her hand as she casts, the binding a held foe wears and hangs in, and
 * the burn as the foes' phase begins. The rules are engine/ThreadBind.js and AreaStrike.js.
 *
 * The binding is never told when to come and go: each frame it asks which units `threadsOn`
 * holds (a foe in Sera's gold; one of the army in the Lieutenant's red, LieutenantSight.js), so a resume, a Vision rewind, a cure and a fall are followed without a hook in any of
 * them. A held foe is drawn a few pixels above its place by moving its sprite only while the
 * frame renders (the scene's `prerender` to `render`): nothing that reads or sets the sprite's
 * position (walks, lunges, shadows, HP bars) ever sees the lift.
 *
 * Presentation only but for `processThreadBurns`, whose HP changes are all applied before
 * anything is drawn. Never Math.random. A drawing failure takes the threads away and leaves
 * the board as it was.
 */
import { canInspectUnit } from '../engine/BattleInformation.js';
import { burnThreads, threadsOn } from '../engine/ThreadBind.js';
import { combatDuration } from '../utils/combatTiming.js';
import { withPresentationRandom } from '../utils/presentationRandom.js';
import { battleSession, isCurrentBattleSession } from './BattleSession.js';
import { floatCombatNumber } from './CombatNumberFloat.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
import {
  bindingRuns,
  dropAt,
  liftAt,
  RED_THREAD_SHADES,
  strandRuns,
  THREAD_SHADES,
  THREAD_TIMING,
} from './threadbindModel.js';
import { unitPoints } from './unitPoints.js';

const STRAND_DEPTH = 11.8; // over every unit, under the HP bars
const REDRAW_MS = 80; // the glint moves in steps, as the sprites do
const STRAND_LIFE_MS = 6000; // a cast cut short never leaves its strands behind
const HAND = { x: 9, y: -5 };

function paint(graphics, runs, shades = THREAD_SHADES) {
  graphics.clear();
  for (const [x, y, width, shade] of runs) {
    graphics.fillStyle(shades[shade], 1);
    graphics.fillRect(x, y, width, 1);
  }
}

/** A body's size for the binding: from the points effects land on (CombatFxController). */
function boxOf(unit) {
  const { body, feet } = unitPoints(unit);
  const half = feet.y - body.y;
  return { half, wide: Math.round(unit.isEntity ? half * 0.95 : Math.min(13, half * 0.66)) };
}

export class ThreadbindController {
  constructor(scene) {
    this.scene = scene;
    this.failed = false;
    /** unit -> { back, front, since, goneAt, dropFrom, lift, burnUntil, drawn } */
    this.bindings = new Map();
    /** { strands: [{ unit, graphics, from, to, bow, delay, caught, missedAt }], at, letGoAt } */
    this.casting = null;
    this._lifted = [];
    this._on = [
      ['postupdate', () => this._safely(() => this.update())],
      ['prerender', () => this._raise()],
      ['render', () => this._lower()],
    ];
    for (const [event, handler] of this._on) scene.events.on(event, handler);
    scene.events.once('shutdown', () => this.destroy());
  }

  // ------------------------------------------------------------------- the cast --

  /** Strands reach from the caster's hand to every seen foe the art is over (awaited). */
  async cast(unit, foes, center) {
    if (this.failed || !this.scene) return;
    this._endCast();
    const from = unitPoints(unit)?.body;
    const seen = foes.filter((foe) => this._shown(foe));
    if (!from || seen.length === 0) return;
    const side = center.x < from.x ? -1 : 1;
    const hand = { x: Math.round(from.x + HAND.x * side), y: Math.round(from.y + HAND.y) };
    const still = this._still();
    this.casting = {
      at: this._now(),
      letGoAt: null,
      strands: seen.map((foe, i) => ({
        unit: foe,
        graphics: this._graphics(STRAND_DEPTH),
        from: hand,
        bow: (i % 2 ? -1 : 1) * (1 - i * 0.12),
        delay: still ? 0 : this._ms(THREAD_TIMING.stagger) * i,
        missedAt: null,
      })),
    };
    this._safely(() => this.update());
    const wait = still
      ? THREAD_TIMING.stagger
      : THREAD_TIMING.reach + THREAD_TIMING.stagger * (seen.length - 1);
    await this.scene._awaitSceneDelay(this._ms(wait), { label: 'threadbind_cast' });
  }

  /** The threads went by this foe: its strand falls. */
  slip(unit) {
    const strand = this.casting?.strands.find((s) => s.unit === unit);
    if (strand) strand.missedAt = this._now();
  }

  /** The caught hang a moment on the strands, then her hand lets go (awaited). */
  async letGo() {
    const cast = this.casting;
    if (!cast) return;
    const wait = (ms) => this.scene._awaitSceneDelay(this._ms(ms), { label: 'threadbind_cast' });
    if (cast.strands.some((s) => s.missedAt === null)) await wait(THREAD_TIMING.taut);
    if (this.casting !== cast) return;
    cast.letGoAt = this._now();
    await wait(THREAD_TIMING.letGo);
    if (this.casting === cast) this._endCast();
  }

  _endCast() {
    for (const { graphics } of this.casting?.strands || []) if (graphics.scene) graphics.destroy();
    this.casting = null;
  }

  // ------------------------------------------------------------------- the burn --

  /** The bindings of these foes burn: bright, with what each cost. */
  showBurns(burns) {
    const until = this._now() + this._ms(THREAD_TIMING.burn);
    for (const { unit } of burns) {
      const binding = this.bindings.get(unit);
      if (binding) binding.burnUntil = until;
    }
  }

  // ------------------------------------------------------------------ each frame --

  update() {
    if (this.failed || !this.scene) return;
    const now = this._now();
    const { enemyUnits = [], playerUnits = [], npcUnits = [] } = this.scene;
    for (const unit of [...enemyUnits, ...playerUnits, ...npcUnits])
      if (!this.bindings.has(unit) && this._shown(unit) && threadsOn(unit))
        this.bindings.set(unit, {
          back: this._graphics(0),
          front: this._graphics(0),
          since: now,
          goneAt: null,
          dropFrom: 0,
          lift: 0,
          burnUntil: 0,
          drawn: null,
          // Her threads are gold; the Lieutenant's, on the army, are red.
          shades: enemyUnits.includes(unit) ? THREAD_SHADES : RED_THREAD_SHADES,
        });
    for (const [unit, binding] of this.bindings) this._updateBinding(unit, binding, now);
    this._updateCast(now);
  }

  _updateBinding(unit, binding, now) {
    const g = unit.graphic;
    if (!g?.scene) return this._drop(unit);
    const still = this._still();
    const held = Boolean(threadsOn(unit)) && unit.currentHP > 0;
    if (held) binding.goneAt = null;
    else if (binding.goneAt === null) {
      binding.goneAt = now;
      binding.dropFrom = binding.lift;
    }
    const drop = this._ms(THREAD_TIMING.drop);
    const age = now - binding.since;
    const off = held ? 0 : now - binding.goneAt;
    if (!held && (still || off >= drop)) return this._drop(unit);
    const rise = this._ms(THREAD_TIMING.rise);
    binding.lift = held
      ? liftAt(age, { rise, still })
      : dropAt(off, binding.dropFrom, { drop, still });

    const shown = this._shown(unit);
    for (const part of [binding.back, binding.front]) part.setVisible(shown);
    if (!shown) return undefined;
    const burning = held && now < binding.burnUntil;
    const loose = still ? 0 : held ? Math.max(0, 1 - age / rise) : off / drop;
    // Redrawn as it moves: every frame while it goes on or comes off, else a step at a time.
    const step = loose > 0 ? now : still ? 0 : Math.floor(age / REDRAW_MS);
    const drawn = `${step}|${burning}|${binding.lift}`;
    if (drawn !== binding.drawn) {
      binding.drawn = drawn;
      const { half, wide } = boxOf(unit);
      const ground = half + binding.lift;
      const runs = bindingRuns({ half, wide, ground }, age, { loose, burning, still });
      paint(binding.back, runs.back, binding.shades);
      paint(binding.front, runs.front, binding.shades);
    }
    const { body, x, y } = unitPoints(unit);
    const alpha = held ? 1 : 1 - off / drop;
    for (const [part, over] of [
      [binding.back, -0.01],
      [binding.front, 0.01],
    ])
      part
        .setPosition(Math.round(g.x + body.x - x), Math.round(g.y + body.y - y - binding.lift))
        .setDepth((g.depth ?? 10) + over)
        .setAlpha(alpha);
    return undefined;
  }

  _updateCast(now) {
    const cast = this.casting;
    if (!cast) return;
    if (now - cast.at > STRAND_LIFE_MS) {
      this._endCast();
      return;
    }
    const still = this._still();
    const fade = this._ms(THREAD_TIMING.letGo);
    for (const strand of cast.strands) {
      const points = unitPoints(strand.unit);
      if (!strand.graphics.scene) continue;
      if (points) strand.to = points.body;
      const lift = this.bindings.get(strand.unit)?.lift ?? 0;
      const to = { x: Math.round(strand.to.x), y: Math.round(strand.to.y - lift) };
      const missed = strand.missedAt === null ? 0 : Math.min(1, (now - strand.missedAt) / fade);
      const gone = cast.letGoAt === null ? 0 : Math.min(1, (now - cast.letGoAt) / fade);
      const u = still
        ? 1
        : Math.min(1, Math.max(0, (now - cast.at - strand.delay) / this._ms(THREAD_TIMING.reach)));
      const caught = this.bindings.has(strand.unit) && strand.missedAt === null;
      strand.taut = caught ? Math.min(1, (strand.taut || 0) + 0.2) : 0;
      paint(
        strand.graphics,
        strandRuns(strand.from, to, {
          reach: 1 - (1 - u) ** 2,
          taut: still && caught ? 1 : strand.taut,
          gone: still ? 0 : gone,
          fall: still ? 0 : 16 * missed ** 2,
          bow: strand.bow,
        }),
      );
      strand.graphics.setAlpha(still ? 1 - Math.max(gone, missed) : 1 - missed);
    }
  }

  // --------------------------------------------------------- the lift, while drawn --

  _raise() {
    this._lower(); // a frame that failed part way never leaves a sprite up
    for (const [unit, { lift }] of this.bindings) {
      const g = unit.graphic;
      if (!g?.scene || !lift) continue;
      this._lifted.push([g, g.y]);
      g.y -= lift;
    }
  }

  _lower() {
    for (const [g, y] of this._lifted) g.y = y;
    this._lifted.length = 0;
  }

  // --------------------------------------------------------------------- plumbing --

  _graphics(depth) {
    return withPresentationRandom(() => this.scene.add.graphics()).setDepth(depth);
  }

  _shown(unit) {
    const g = unit?.graphic;
    return Boolean(
      g?.scene && g.visible && g.alpha > 0.02 && canInspectUnit(this.scene.grid, unit),
    );
  }

  _now() {
    return this.scene.time?.now ?? 0;
  }

  _ms(ms) {
    return Math.max(1, combatDuration(this.scene, ms));
  }

  _still() {
    return Boolean(this.scene._reduceMotion?.());
  }

  _drop(unit) {
    const binding = this.bindings.get(unit);
    this.bindings.delete(unit);
    for (const part of [binding?.back, binding?.front]) if (part?.scene) part.destroy();
  }

  _clear() {
    this._lower();
    this._endCast();
    for (const unit of [...this.bindings.keys()]) this._drop(unit);
  }

  _safely(draw) {
    try {
      draw();
    } catch (error) {
      this.failed = true;
      this._clear();
      console.warn('[Threadbind]', error?.message || error);
    }
  }

  destroy() {
    for (const [event, handler] of this._on) this.scene?.events?.off?.(event, handler);
    this._clear();
    if (this.scene?._threadbind === this) this.scene._threadbind = null;
    this.scene = null;
  }
}

/** The battle's threads (attached with the board's dressing, or as they are first needed). */
export function attachThreadbind(scene) {
  if (typeof scene?.events?.on !== 'function' || !scene.add?.graphics) return null;
  return (scene._threadbind ||= new ThreadbindController(scene));
}

/**
 * The threads on these units burn as their phase begins (BattleScene.processTurnStartEffects).
 * Every burn is settled before the first is drawn, and they are drawn together: one short wait,
 * however many are held.
 */
export async function processThreadBurns(scene, units, isCurrent = () => true) {
  const session = battleSession(scene);
  const burns = [];
  for (const unit of units || []) {
    const lost = burnThreads(unit);
    if (lost > 0) burns.push({ unit, lost });
  }
  const seen = burns.filter(({ unit }) => canInspectUnit(scene.grid, unit));
  await safeBattlePresentation(
    'thread burns',
    async () => {
      for (const { unit } of burns) scene.updateHPBar(unit);
      if (seen.length === 0 || !isCurrent() || !isCurrentBattleSession(scene, session)) return;
      attachThreadbind(scene)?.showBurns(seen);
      const reducedMotion = Boolean(scene._reduceMotion?.());
      for (const { unit, lost } of seen) {
        const { x, y } = scene.grid.gridToPixel(unit.col, unit.row);
        floatCombatNumber(scene, { kind: 'threads', value: lost, x, y: y - 16, reducedMotion });
      }
      await scene._awaitSceneDelay(combatDuration(scene, THREAD_TIMING.burn), {
        label: 'threadbind_burn',
      });
    },
    { scene },
  );
}
