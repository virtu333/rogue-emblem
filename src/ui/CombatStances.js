/**
 * CombatStances — how the two units of a strike stand: which way they face, the poses of the
 * swing (cock -> swing -> hit -> follow) with the weapon really used, the streak it leaves, and what the struck
 * unit does (hurt, duck, guard).
 *
 * Owned by CombatFxController, which holds the pose on the sprite (setPose) and cleans up
 * after a strike. Poses come from unitPoses.js; a sprite without them lunges in its idle
 * frame, and has no hurt, duck or guard. Reduced motion shows the blow as one still pose, and
 * Instant only what is ready.
 */
import { SMEAR_PAD } from '../art/spriteRig/smearPad.js';
import { MOTE_COLORS } from '../art/combatFx/fxPalette.js';
import { handOf, poseFrame, poseKind } from './unitPoses.js';

/** How long a unit keeps facing its foe after a strike, so it does not turn between blows. */
const FACE_HOLD_MS = 450;
const SMEAR_FADE_MS = 90;
/** The steps of a throw after the weapon has left the hand. */
const LET_GO = ['hit', 'follow'];

export class CombatStances {
  constructor(fx) {
    this.fx = fx;
    this._facing = new Map(); // graphic -> the flipX to give back
    this._faceTimer = null;
    this._swing = null; // { striker, set, second, arm, thrown } of the strike being played
    this._last = null; // the same, of the strike before it while its facing is held
    this._streak = null; // { image, graphic }
  }

  /**
   * Turn striker and target to face each other and choose the strike's direction. Every
   * sprite is drawn facing right; a foe straight above or below leaves the facing alone. `flies`: something is thrown or shot at it.
   */
  begin(striker, target, { followUp = false, fresh = false, flies = false } = {}) {
    const a = striker?.graphic;
    const b = target?.graphic;
    const { nx, ny } = this.fx._dir(a, b);
    const beside = Math.abs(nx) >= Math.abs(ny);
    this._stopTimer();
    if (Math.abs(nx) > 0.2) {
      this._turn(striker, nx < 0);
      this._turn(target, nx > 0);
    }
    // The second blow of a double comes back the other way; an art starts afresh.
    const before = !fresh && this._last?.striker === striker ? this._last : null;
    this._swing = {
      striker,
      set: beside ? 'side' : ny < 0 ? 'up' : 'down',
      second: before ? !before.second : followUp,
      arm: handOf(a, striker?.weapon),
      thrown: handOf(a, striker?.weapon, { thrown: flies }),
    };
  }

  /**
   * A healer turns to its ally and raises the staff. A healer drawn with a weapon keeps it
   * down (a swing at an ally would read as a blow). False when nothing was changed.
   */
  cast(healer, ally) {
    if (!['staff', 'tome'].includes(poseKind(healer?.graphic)) || !ally?.graphic) return false;
    this.begin(healer, ally);
    Object.assign(this._swing, { arm: null, thrown: null }); // the staff it is drawn with
    this.strike(healer, 'hit', { streak: false });
    return true;
  }

  _turn(unit, flip) {
    const g = unit?.graphic;
    if (!g?.setFlipX || unit.isEntity || !g.texture?.has?.('idle0')) return;
    if (!this._facing.has(g)) this._facing.set(g, Boolean(g.flipX));
    g.setFlipX(flip);
  }

  /** Reduce motion: the blow as one still picture, the unit facing as it stood. */
  still(striker) {
    const g = striker?.graphic;
    this.fx.setPose(striker, poseFrame(g, 'side', 'hit', { arm: handOf(g, striker?.weapon) }));
  }

  /** What the striker of this strike holds in place of its drawn weapon, or null (handOf). */
  get arm() {
    return this._swing?.arm ?? null;
  }

  /** The direction of the strike being played ('side', 'up' or 'down'). */
  get set() {
    return this._swing?.set ?? 'side';
  }

  /** Swing the rest of this strike in another direction (a leap comes down on its foe). */
  aim(set) {
    if (this._swing) this._swing.set = set;
  }

  /** Turn the striker about mid-swing (a spin); its facing is given back as after any turn. */
  faceAway(unit, flip) {
    if (Boolean(unit?.graphic?.flipX) !== flip) this._turn(unit, flip);
  }

  /** Hold one step of the swing on the striker, with its streak. `ready`: build nothing. */
  strike(striker, step, { ready = false, streak = true, tint = null, set = null } = {}) {
    const g = striker?.graphic;
    const swing = this._swing?.striker === striker ? this._swing : null;
    const way = set || swing?.set;
    let frame = null;
    let name = step;
    const arm = (LET_GO.includes(step) ? swing?.thrown : swing?.arm) ?? null;
    if (swing) {
      if (swing.second && !step.endsWith('2')) {
        name = `${step}2`;
        frame = poseFrame(g, way, name, { ready, arm });
      }
      if (!frame) {
        name = step;
        frame = poseFrame(g, way, name, { ready, arm });
      }
    }
    this.fx.setPose(striker, frame);
    if (frame && streak && !this.fx._low()) this._drawStreak(g, way, name, { tint, arm });
    else if (step !== 'follow') this._dropStreak();
  }

  /**
   * A step only some sprites have, between the four of a swing: 'coil' (the blow gathering, on
   * the way in) and 'recover' (standing up out of it, on the way home). Others keep their pose.
   */
  between(striker, step) {
    const swing = this._swing?.striker === striker ? this._swing : null;
    const ready = this.fx._speed() === 'instant';
    if (!swing) return;
    const { set, arm } = swing;
    this.fx.setPose(striker, poseFrame(striker?.graphic, set, step, { ready, arm }));
  }

  _drawStreak(g, set, name, { tint, arm }) {
    this._dropStreak();
    const frame = poseFrame(g, set, name, { kind: 'smear', ready: true, arm });
    const add = this.fx.scene.add;
    if (!frame || !add?.image || !this.fx._live()) return;
    const cell = g.frame.realWidth;
    const origin = (o) => ((o ?? 0.5) * cell + SMEAR_PAD) / (cell + SMEAR_PAD * 2);
    const image = this.fx._own(add.image(g.x, g.y, g.texture.key, frame));
    image.setOrigin(origin(g.originX), origin(g.originY));
    image.setScale(g.scaleX, g.scaleY);
    image.setFlipX(Boolean(g.flipX));
    image.setDepth((g.depth ?? 10) - 0.005);
    if (tint !== null) image.setTint(tint);
    this._streak = { image, graphic: g };
  }

  /** The blow has landed: its streak fades where it is. */
  fadeStreak() {
    const streak = this._streak;
    if (!streak) return;
    this._streak = null;
    this.fx._motion({
      targets: streak.image,
      alpha: 0,
      duration: SMEAR_FADE_MS,
      ease: 'Quad.easeOut',
      onComplete: () => this.fx._dispose(streak.image),
    });
  }

  _dropStreak() {
    if (this._streak) this.fx._dispose(this._streak.image);
    this._streak = null;
  }

  /** The streak travels with the lunging sprite (each frame, after its tween moved it). */
  follow() {
    if (!this._streak) return;
    const { image, graphic } = this._streak;
    image.x = graphic.x;
    image.y = graphic.y;
  }

  /** What the struck unit does: 'hurt' | 'duck' | 'guard'. False when its sprite has none. */
  react(unit, name) {
    const frame = poseFrame(unit?.graphic, 'body', name);
    return Boolean(frame) && this.fx.setPose(unit, frame);
  }

  /** The strike is over: units keep facing each other a moment, then turn back. */
  end() {
    this._streak = null; // finishStrike disposed of the image with the strike's sprites
    if (this._swing) this._last = this._swing;
    this._swing = null;
    if (!this._facing.size || this._faceTimer) return;
    this._faceTimer = this.fx.scene.time?.delayedCall?.(FACE_HOLD_MS, () => {
      this._faceTimer = null;
      this.turnBack();
    });
    if (!this._faceTimer) this.turnBack();
  }

  /** A unit that swung with no strike to follow (an area art's user) is done. */
  release(unit) {
    if (this._swing?.striker === unit) this.end();
  }

  turnBack() {
    this._stopTimer();
    for (const [g, flip] of this._facing) if (g.scene) g.setFlipX(flip);
    this._facing.clear();
    this._last = null;
  }

  /** A unit falls as the blow left it: facing its killer, bent by the hit. */
  fall(unit, { still = false } = {}) {
    const g = unit.graphic;
    this.forget(g);
    const frame = still ? null : poseFrame(g, 'body', 'hurt');
    if (frame) g.setFrame(frame, false, false);
  }

  /** A sprite is going away. */
  forget(g) {
    this._facing.delete(g);
  }

  _stopTimer() {
    this._faceTimer?.remove?.(false);
    this._faceTimer = null;
  }
}

/** A weapon art's streak is gilt. */
export const ART_STREAK = MOTE_COLORS.gilt;
