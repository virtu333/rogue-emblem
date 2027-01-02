/**
 * CombatChoreography — plays one resolved strike (Combat v2).
 *
 * BattleScene resolves combat first, then hands each strike here with callbacks for
 * the game-facing parts (damage numbers, HP bars). The sequence comes from the pure
 * plan in src/art/combatFx/strikePlan.js and every object it draws is owned by the
 * scene's CombatFxController, so interrupted strikes (rewind, shutdown, restore) clean
 * up through the controller.
 *
 *   windup -> lunge (the units face each other, the weapon is drawn back and swung with
 *   its streak: CombatStances; afterimages) -> travel (arrows arc,
 *   bolts chain, breath rolls) -> contact (impact frame held, hit flash, damage number,
 *   crit ink vignette + shock ring) -> hit-stop -> react (knockback + ground dust,
 *   crimson tint, the swing's follow-through) -> hold -> recover
 *
 * A crit drawn for the striker's class, or a lord's own (CritMoves), plays from its start to
 * the blow in place of the first three, and to its end in place of the way back.
 *
 * Presentation only: never reads or writes RNG, never changes the outcome.
 */
import { combatDistance } from '../engine/EntitySystem.js';
import { battleSpeed } from '../utils/combatTiming.js';
import { CombatFxController } from './CombatFxController.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
import { unitPoints } from './unitPoints.js';
import { fxFamilyForWeapon, fxFamilyIdForWeapon } from '../art/combatFx/fxFamilies.js';
import { planStrike, fxSeed } from '../art/combatFx/strikePlan.js';
import { ART_MOVES, artFamilyFor } from '../art/combatFx/artMoves.js';
import { MOTE_COLORS } from '../art/combatFx/fxPalette.js';
import { findArtByName } from './ProcVisualTheme.js';
import { UI_HEX } from '../utils/uiStyles.js';

// A blow that meets nothing runs on after this long.
const MISS_FOLLOW_MS = 70;
const HIT_FLASH = MOTE_COLORS.emberHot;

/** How far apart they are, from the nearest tile of a body that fills several. */
function tileDistance(a, b) {
  if (!a || !b) return 1;
  return Math.max(1, combatDistance(a, b) || 1);
}

export class CombatChoreography {
  constructor(scene) {
    this.scene = scene;
  }

  get fx() {
    return (this.scene._combatFx ||= new CombatFxController(this.scene));
  }

  settings() {
    const scene = this.scene;
    return {
      speed: battleSpeed(scene),
      reduced: Boolean(scene._reduceMotion?.()),
      quality: scene._effectsQuality?.() ?? 'high',
    };
  }

  /** A critical hit's cut-in is about to show: get ready behind it what the strike will play. */
  prepare(s) {
    if (!this._ownCrit(s)) return;
    const { striker, target } = s;
    const distance = tileDistance(striker, target);
    const familyId = fxFamilyIdForWeapon(striker?.weapon, { distance });
    safeBattlePresentation(
      'critical move',
      () => this.fx.crits.prepare(striker, target, { familyId, distance }),
      { scene: this.scene },
    );
  }

  /** Whether a strike may play a critical hit of one's own (CritMoves): an opening, plain one. */
  _ownCrit({ event, followUp = false, artStrike = false, legendaryArt = null }) {
    return Boolean(event?.isCrit && !event.miss && !followUp && !artStrike && !legendaryArt);
  }

  /** The family and plan for a strike (pure inputs; exposed for tests and tools). */
  describe(s) {
    const { event, striker, target, legendaryArt = null, followUp = false, windUp = false } = s;
    const distance = tileDistance(striker, target);
    const held = { distance, entity: striker?.isEntity === true };
    const familyId = fxFamilyIdForWeapon(striker?.weapon, held);
    const family = fxFamilyForWeapon(striker?.weapon, held);
    const artFamily = this._artFamily(s, family);
    const critMove = this._ownCrit(s)
      ? this.fx.crits.plan(striker, target, { familyId, distance })
      : null;
    const plan = planStrike(
      {
        miss: Boolean(event?.miss),
        crit: Boolean(event?.isCrit),
        followUp,
        windUp,
        signature: Boolean(legendaryArt),
        distance,
        projectile: family.projectile
          ? { kind: family.projectile.kind, slow: Boolean(family.projectile.slow) }
          : null,
        artMove: ART_MOVES[artFamily] || null,
        critMove,
      },
      this.settings(),
    );
    return { familyId, family, plan, distance, artFamily, critMove };
  }

  /** The shared choreography of the art behind this strike (artMoves.js), or null. */
  _artFamily({ artStrike, split, artCatalog, legendaryArt, striker, followUp }, family) {
    if (followUp || (!artStrike && !legendaryArt)) return null;
    const entry = (split?.striker || []).find((e) => e.id === 'weapon_art');
    const art = legendaryArt || findArtByName(entry?.name, artCatalog);
    return artFamilyFor(art, {
      ranged: Boolean(family.projectile),
      bow: striker?.weapon?.type === 'Bow',
    });
  }

  /**
   * @param {object} s { event, striker, target, split, legendaryArt, followUp, windUp,
   *   strikeIndex, signatureKey, artStrike, artCatalog, onStrikeSound, onContact, onMiss }
   */
  async playStrike(s) {
    const scene = this.scene;
    const fx = this.fx;
    const { event, striker, target } = s;
    const { family, plan, distance, artFamily, critMove } = this.describe(s);
    const seed = fxSeed(
      striker?.battleEntityId || striker?.name,
      target?.battleEntityId || target?.name,
      scene.turnManager?.turnNumber,
      s.strikeIndex ?? 0,
    );
    const miss = Boolean(event?.miss);
    const tempo = plan.flags.ranged ? 'ranged' : s.followUp ? 'followup' : 'normal';
    const holdStep = plan.steps.find((st) => st.id === 'hitStop');
    const holdMs = holdStep && plan.flags.hitStop ? holdStep.baseMs : 0;

    const sg = striker?.graphic;
    // A rewind, checkpoint restore or shutdown mid-strike bumps the controller's epoch:
    // the rest of this strike belongs to a discarded timeline (or a dead scene), so it
    // stops at the next step instead of drawing or moving anything more.
    const epoch = fx.epoch;
    // A strike resolved after the scene stopped (or before it runs) draws nothing.
    if (!fx._live()) return;
    fx.tintUnit(striker, 0xffffff);
    // The weapon of an art, or of a crit of one's own, is heard as it moves, not while it is
    // held back.
    const artMove = plan.steps.some((st) => st.id === 'artMove');
    const ownCrit = plan.steps.some((st) => st.id === 'critMove');
    let critDrawn = true;
    if (!artMove && !ownCrit) s.onStrikeSound?.();
    for (const step of plan.steps) {
      if (fx.stale(epoch)) return;
      switch (step.id) {
        case 'windup':
          break; // folded into the lunge (it owns the pull-back)
        case 'lunge':
          if (!s.followUp) fx.castCircles(family, striker, target);
          await fx.lungeForward(striker, target, {
            windUp: plan.steps.some((st) => st.id === 'windup'),
            tempo,
            px: plan.mode === 'full' ? plan.flags.lungePx : undefined,
            ghost: plan.flags.ghosts && !plan.flags.ranged,
            cockMs: plan.flags.cockMs,
            art: Boolean(s.artStrike || s.signatureKey),
          });
          if (sg && !fx.stale(epoch)) fx.restTint(striker);
          break;
        case 'artMove':
          fx.castCircles(family, striker, target);
          await fx.arts.approach(artFamily, striker, target, {
            ms: step.baseMs,
            miss,
            flies: Boolean(family.projectile),
            onSound: () => s.onStrikeSound?.(),
          });
          if (sg && !fx.stale(epoch)) fx.restTint(striker);
          break;
        case 'critMove':
          critDrawn = await fx.crits.approach(critMove, striker, target, {
            onSound: () => s.onStrikeSound?.(),
          });
          if (!fx.stale(epoch)) fx.crits.land();
          break;
        case 'critEnd':
          if (target?.graphic) fx.restTint(target);
          if (step.baseMs) await scene._awaitSceneDelay(step.baseMs, { label: step.label });
          if (!fx.stale(epoch)) fx.crits.end();
          if (!critDrawn && !fx.stale(epoch)) await fx.lungeBack(striker, target);
          break;
        case 'travel':
          if (artMove && ART_MOVES[artFamily].rain) {
            await fx.arts.rain(striker, unitPoints(target)?.feet, { ms: step.baseMs, miss, seed });
            break;
          }
          await fx.travel(family, striker, target, {
            tiles: distance,
            miss,
            ms: step.baseMs,
            seed,
          });
          break;
        case 'contact':
          if (artMove) fx.arts.arrive(artFamily, striker, target, family, { miss });
          if (miss) {
            fx.dodge(target, striker, { ghost: plan.flags.ghosts });
            fx._later(MISS_FOLLOW_MS, () => fx.followThrough(striker));
            s.onMiss?.();
          } else this._contact(s, family, plan, { holdMs, distance, seed, artMove, artFamily });
          break;
        case 'hitStop':
        case 'hold':
        case 'missHold':
          if (step.wait) await scene._awaitSceneDelay(step.baseMs, { label: step.label });
          break;
        case 'react':
          this._react(s, family, plan, { critMove });
          if (artMove) fx.arts.carryThrough(artFamily, striker, target);
          break;
        case 'recover':
          if (target?.graphic && !miss) fx.restTint(target);
          await fx.lungeBack(striker, target, { wait: step.wait });
          break;
        default:
          break;
      }
    }
  }

  _contact(s, family, plan, { holdMs, distance, seed, artMove, artFamily }) {
    const fx = this.fx;
    const { event, striker, target, split } = s;
    const tg = target?.graphic;
    // Readable impact frame: the target flashes hot through the hit-stop.
    // Two frames of hot flash, then the body shows through the rest of the freeze.
    if (plan.flags.hitStop && tg?.setTintFill) {
      fx.tintUnit(target, HIT_FLASH, { fill: true });
      fx._later(Math.min(34, holdMs), () => {
        if (tg.scene && tg.isTinted) fx.tintUnit(target, 0xffe2c0);
      });
    } else fx.tintUnit(target, UI_HEX.dangerLine);
    fx.bodyPose(target, split?.target?.length > 0 ? 'guard' : 'hurt');
    fx.playImpact(event, striker, target, {
      family,
      distance,
      holdMs,
      signatureKey: s.signatureKey || null,
    });
    fx.playProcOverlays(split, striker, target, { seed });
    // The shared moves mark their own arts; the rune ring stays for a held blow, and for
    // every art when nothing moves.
    if (s.artStrike && (!artMove || ART_MOVES[artFamily].ring))
      fx.playArtBurst(split, target, s.artCatalog, { once: artMove });
    const pts = unitPoints(target);
    if (pts) {
      if (plan.flags.impactLight) fx.impactLight(pts.body.x, pts.body.y, family.light);
      if (plan.flags.vignette) {
        const sp = unitPoints(striker);
        const cx = sp && distance <= 3 ? (sp.body.x + pts.body.x) / 2 : pts.body.x;
        const cy = sp && distance <= 3 ? (sp.body.y + pts.body.y) / 2 : pts.body.y;
        fx.vignettePulse(cx, cy, {
          peak: s.signatureKey ? 0.55 : 0.46,
          holdMs: Math.max(0, holdMs - 40),
          outMs: s.signatureKey ? 320 : 220,
        });
      }
      if (plan.flags.motes && (event?.isCrit || s.signatureKey)) {
        fx.moteBurst(pts.body.x, pts.body.y, {
          count: s.signatureKey ? 22 : 10,
          radius: s.signatureKey ? 26 : 16,
          colors: family.magic
            ? [MOTE_COLORS.emberHot, MOTE_COLORS.ember, MOTE_COLORS.emberDeep]
            : [MOTE_COLORS.gilt, MOTE_COLORS.ember, MOTE_COLORS.emberDim],
          seed,
        });
      }
    }
    s.onContact?.();
    if (event?.isCrit || s.signatureKey) {
      fx.critImpact(striker);
      fx.zoomPunch();
    }
  }

  _react(s, family, plan, { critMove = null } = {}) {
    const fx = this.fx;
    const { striker, target, split } = s;
    fx.tintUnit(target, UI_HEX.dangerLine);
    if (!critMove) fx.followThrough(striker);
    // Defensive proc: the target braces in place instead of getting knocked back.
    if (split?.target?.length > 0) fx.brace(target);
    else {
      const px = s.event?.isCrit
        ? plan.flags.knockPx
        : family.heavy
          ? Math.max(plan.flags.knockPx, 6)
          : plan.flags.knockPx;
      fx.recoil(target, striker, px);
      if (plan.flags.dust) fx.playDust(target, striker);
    }
    if (plan.flags.ranged && !critMove) fx.driftHome(striker);
  }
}
