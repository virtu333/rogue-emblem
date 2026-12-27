// PostCombatEffects — what happens after a combat resolves: on-hit affixes, Intimidate,
// Divine Charge, and weapon-art Tier 2 / Tier 5 / miss / kill effects. The single
// implementation behind BattleScene and the headless harness (no Phaser deps).
//
// It is a generator. Every state change happens here, in order; between changes it
// yields "beats" for the caller to act on:
//   { kind: 'remove', unit, killer }  REQUIRED — the unit fell; remove it now
//   { kind: 'moved', units, slides? } REQUIRED — units changed tile; refresh what
//                                     depends on positions (fog, danger). `slides`
//                                     ({ unit, from, to, path }) lists a push that slid on
//                                     Ice, for the scene to draw; the tiles are settled
//   { kind: 'hp', unit }              presentation — HP changed
//   { kind: 'poison', unit, amount }  presentation — a damage-over-time number
//   { kind: 'status', unit, status }  presentation — a status condition landed
//   { kind: 'hint', unit, text, tone} presentation — a short floating label
//   { kind: 'stone', unit }           presentation — a Revival Stone broke and refilled the bar
//                                     (UnitHealth.damageUnitDetailed; the refill is settled)
//   { kind: 'banner', unit }          presentation — the Unbroken Banner held the unit at 1 HP
//                                     (UnitHealth.damageUnitDetailed; the hold is settled)
// The scene awaits each beat (a death animation plays before the next effect); the
// harness acts on the required beats and skips the rest. Either way the effects
// resolve in the same order against the same state.
//
// `world` is the battle as these effects see it:
//   affixes                         gameData.affixes
//   cols, rows, getMoveCost(col, row, moveType), getUnitAt(col, row)
//   hostilesOf(unit), alliesOf(unit)   (area victims; Divine Charge / buff allies, reached by
//                                       combatDistance: the Entity at its nearest body tile)
//   getTerrainAt?(col, row)            (an area victim's terrain DEF; none when absent)
//   turnNumber
//   skillsData?                        gameData.skills (the on-kill skills' catalog)
//   marksData?                         gameData.marks (Mark of the Ember's catalog)
//   entityKit?, entityKitState?        the Entity's kit and the battle's state (EntityKit.js:
//                                      a strike's tile noted for a limb, the undertow's drag)
//   battleBlessings?                   the battle's earned blessings (engine/BattleBlessings.js):
//                                      the Unbroken Banner on every blow that can fell a unit,
//                                      the Ember Lantern after the steps (absent: neither acts)
//
// A unit the Unbroken Banner held in this combat (in the exchange, or by one of these effects)
// cannot fall again in this combat: what follows can take it no lower than 1 HP. That is all it
// is spared. Status and debuff effects (an imbue's status, Grievous, Corrosive, Intimidate, an
// art's tier-2 status or debuff) still land, as they do after a broken Revival Stone. A death
// trigger outside this pipeline is not covered either: a Deathburst raised by a `remove` beat
// (the scene's, after the fall it reports) meets the banner already spent, so it can fell the
// unit the banner held.
//
// Area arts also leave a credit for every victim they hit on `result.areaCredits`
// ({ source, victim, damage, hpBefore, killed }): plain state for the owner's XP award,
// read after the effects finish, so presentation can never lose one.

import { applyGrievousStatus, getAttackAffixes, isDisplacementImmune } from './AffixSystem.js';
import { planAreaBlows } from './AreaDamage.js';
import { planAreaPush } from './AreaPush.js';
import { combatDistance, getFootprint } from './EntitySystem.js';
import { recordEpicCombat } from './EpicWeapons.js';
import { slowUnit } from './MoveSlow.js';
import { GALEFORCE_NAME, rollGaleforce } from './GaleforceCharm.js';
import { entityKitAfterCombat } from './EntityKit.js';
import { applyCondition, isSilenced, isStatusImmune } from './StatusConditionSystem.js';
import { damageUnit, damageUnitDetailed, healUnit, setUnitHP } from './UnitHealth.js';
import { markHoldDisturbed } from './HoldDisturbance.js';
import { applyBattleDebuff } from './BattleStatDeltas.js';
import { bindWithThreads, THREAD_LABEL } from './ThreadBind.js';
import { rollHit } from './HitRoll.js';
import { applyTimedBuffEntry, resolveTimedBuffExpiry } from './TimedWeaponArtBuffs.js';
import { getMarkDef, markProcs } from './MarkSystem.js';
import { LANTERN, LANTERN_NAME, lanternReady, spendBattleBlessing } from './BattleBlessings.js';
import {
  didCombatSideLandHit,
  getPostCombatPipelineSteps,
  resolvePostCombatMove,
} from './WeaponArtPostCombat.js';

const STATUS_LABELS = { root: 'Rooted!', silence: 'Silenced!', sleep: 'Asleep!', acid: 'Acid!' };

/** Every post-combat effect of one resolved combat, in pipeline order. */
export function* postCombatEffects(
  { attacker, defender, result, attackerWeaponArt = null, defenderWeaponArt = null },
  world,
) {
  const steps = getPostCombatPipelineSteps({
    attacker,
    defender,
    result,
    attackerWeaponArt,
    defenderWeaponArt,
    skillsData: world?.skillsData ?? null,
    marksData: world?.marksData ?? null,
  });
  const held = bannerHeldUnits(result, attacker, defender);
  // Where the attacker struck from, before any art moves it (the Entity's limbs rise there).
  const strikeTile = attacker ? { col: attacker.col, row: attacker.row } : null;
  for (const step of steps) {
    const sourceUnit = step.sourceSide === 'defender' ? defender : attacker;
    const targetUnit = step.targetSide
      ? step.targetSide === 'attacker'
        ? attacker
        : defender
      : step.sourceSide === 'defender'
        ? attacker
        : defender;
    yield* postCombatStep(
      step,
      { attacker, defender, result, sourceUnit, targetUnit, held },
      world,
    );
  }
  yield* earnedOnKill({ attacker, defender, result }, world);
  yield* entityKitAfterCombat({ attacker, defender, result, strikeTile }, world);
}

/** The units the Unbroken Banner held in the exchange itself (Combat's `bannerHeld`). */
function bannerHeldUnits(result, attacker, defender) {
  const held = new Set();
  if (result?.bannerHeld?.attacker && attacker) held.add(attacker);
  if (result?.bannerHeld?.defender && defender) held.add(defender);
  return held;
}

/** A blow's floor: a unit the banner already held in this combat falls no further. */
function heldFloor(unit, floor, held) {
  return held?.has(unit) ? Math.max(1, floor) : floor;
}

/**
 * Ember Lantern (an earned blessing, engine/BattleBlessings.js): the army's first kill of the
 * battle heals the killer, through UnitHealth (so Wounded blocks it). The kill is this combat's,
 * read as on-kill skills read it (`killedInCombat`: the primary down, a counter-kill, or one of
 * the side's own area/line/ram strikes felling a victim), after every step. Only a living
 * player unit lights it; an NPC ally's or a foe's kill never does. It is spent by that kill
 * even when it heals nothing (full HP, Wounded): a muted line says so.
 */
function* earnedOnKill({ attacker, defender, result }, world) {
  const state = world?.battleBlessings;
  if (!lanternReady(state)) return;
  for (const [unit, other] of [
    [attacker, defender],
    [defender, attacker],
  ]) {
    if (!unit || unit.faction !== 'player' || !(unit.currentHP > 0)) continue;
    if (!killedInCombat(unit, other, result)) continue;
    spendBattleBlessing(state, LANTERN);
    const healed = healUnit(unit, state.firstKillHeal);
    if (healed > 0) {
      yield { kind: 'hp', unit };
      yield { kind: 'hint', unit, text: `${LANTERN_NAME} +${healed}`, tone: 'heal' };
    } else {
      yield { kind: 'hint', unit, text: `${LANTERN_NAME} +0`, tone: 'muted' };
    }
    return;
  }
}

function* postCombatStep(
  step,
  { attacker, defender, result, sourceUnit, targetUnit, held },
  world,
) {
  switch (step.type) {
    case 'affix':
      yield* onAttackAffixes(sourceUnit, targetUnit, result.events, step.sourceSide, world);
      break;
    case 'poison':
      // resolveCombat already took the poison off; this is its number.
      if (targetUnit && targetUnit.currentHP > 0)
        yield { kind: 'poison', unit: targetUnit, amount: step.damage };
      break;
    case 'debuff':
      if (!targetUnit || targetUnit.currentHP <= 0) break;
      for (const [stat, val] of Object.entries(step.debuffs || {})) {
        applyBattleDebuff(targetUnit, stat, val);
      }
      yield { kind: 'hint', unit: targetUnit, text: 'Intimidated!', tone: 'intimidate' };
      break;
    case 'divine_charge':
      yield* divineChargeHeal(step, attacker, defender, world);
      break;
    case 'tier2_damage':
      if (!targetUnit || targetUnit.currentHP <= 0) break;
      yield* damageOverTime(targetUnit, step.amount, step.nonLethal ? 1 : 0, world, held);
      break;
    case 'tier2_debuff':
      if (!targetUnit || targetUnit.currentHP <= 0) break;
      applyBattleDebuff(targetUnit, step.stat, step.amount);
      yield {
        kind: 'hint',
        unit: targetUnit,
        text: `-${Math.abs(step.amount)} ${step.stat}`,
        tone: 'bad',
      };
      break;
    case 'tier2_status': {
      if (!targetUnit || targetUnit.currentHP <= 0) break;
      // durationPhases = full phases; recovery decrements at the start of the
      // afflicted side's phase before it acts, hence the +1.
      const applied = applyCondition(targetUnit, step.status, step.durationPhases + 1, {
        recoveryChance: 0,
      });
      if (!applied) {
        // A statusImmunity accessory (or an invalid status) blocked it.
        yield { kind: 'hint', unit: targetUnit, text: 'Immune!', tone: 'good' };
        break;
      }
      yield { kind: 'status', unit: targetUnit, status: step.status };
      yield {
        kind: 'hint',
        unit: targetUnit,
        text: STATUS_LABELS[step.status] || 'Afflicted!',
        tone: 'status',
      };
      break;
    }
    case 'epic_self_heal': {
      // Pilgrim's Lamp (an Epic weapon): the wielder mends after a combat it hit in.
      if (!sourceUnit || sourceUnit.currentHP <= 0) break;
      const healed = healUnit(sourceUnit, step.amount);
      if (healed > 0) {
        yield { kind: 'hp', unit: sourceUnit };
        yield { kind: 'hint', unit: sourceUnit, text: `+${healed}`, tone: 'heal' };
      }
      break;
    }
    case 'art_miss_self_damage':
      if (!targetUnit || targetUnit.currentHP <= 0) break;
      yield* damageOverTime(targetUnit, step.amount, step.nonLethal === false ? 0 : 1, world, held);
      break;
    case 'art_kill_buff':
      if (!sourceUnit || sourceUnit.currentHP <= 0) break;
      if (!targetUnit || targetUnit.currentHP > 0) break;
      {
        const { expiryPhase, expiryTurn } = resolveTimedBuffExpiry(
          sourceUnit,
          world.turnNumber,
          step.durationPhases,
        );
        applyTimedBuffEntry(sourceUnit, {
          key: `${String(step.artId || 'kill_buff')}::${String(sourceUnit.name || '')}::self`,
          artId: step.artId || null,
          sourceName: sourceUnit.name || null,
          sourceFaction: sourceUnit.faction || null,
          expiryPhase,
          expiryTurn,
          stats: { ...(step.stats || {}) },
        });
        yield { kind: 'hint', unit: sourceUnit, text: 'Bloodlust!', tone: 'bloodlust' };
      }
      break;
    case 'skill_on_kill':
      yield* skillOnKill(step, sourceUnit, targetUnit, result, world);
      break;
    case 'galeforce':
      // The Onrush Charm: a kill on its wearer's own attack may ready it to act again.
      if (!sourceUnit || sourceUnit.currentHP <= 0) break;
      if (!killedInCombat(sourceUnit, targetUnit, result)) break;
      if (rollGaleforce(sourceUnit))
        yield { kind: 'hint', unit: sourceUnit, text: `${GALEFORCE_NAME}!`, tone: 'buff' };
      break;
    case 'epic_combat_record':
      // An Epic weapon's count of its combats and kills (EpicWeapons.recordEpicCombat).
      if (!sourceUnit || sourceUnit.currentHP <= 0) break;
      for (const hint of recordEpicCombat(sourceUnit, {
        struck: step.struck === true,
        killed: killedInCombat(sourceUnit, targetUnit, result),
        turn: world.turnNumber,
      }))
        yield { kind: 'hint', unit: sourceUnit, text: hint.text, tone: hint.tone };
      break;
    case 'weapon_slow':
      // An ice tome's hit: less Move through the foe's next phase (MoveSlow).
      if (!targetUnit || targetUnit.currentHP <= 0) break;
      if (
        slowUnit(targetUnit, {
          mov: step.mov,
          source: sourceUnit,
          initiated: step.sourceSide === 'attacker',
          turn: world.turnNumber,
        })
      )
        yield { kind: 'hint', unit: targetUnit, text: `−${-step.mov} Move`, tone: 'status' };
      else if (isStatusImmune(targetUnit))
        yield { kind: 'hint', unit: targetUnit, text: 'Immune!', tone: 'good' };
      break;
    case 'epic_reveal':
      // Wakelight: a foe it hit stays shown for the rest of this phase (Grid.revealContact).
      if (targetUnit && targetUnit.currentHP > 0) world.revealContact?.(getFootprint(targetUnit));
      break;
    case 'tier2_move':
      yield* postCombatMove(sourceUnit, targetUnit, step, world, result, held);
      break;
    case 'tier2_set_hp':
      yield* setHp(step, sourceUnit, targetUnit);
      break;
    case 'area_damage':
      yield* areaDamage(step, sourceUnit, targetUnit, world, result, held);
      break;
    case 'ally_heal':
      yield* allyHeal(step, sourceUnit, world);
      break;
    case 'tier5_ally_buff':
      yield* allyBuff(step, sourceUnit, world);
      break;
    default:
      break;
  }
}

/** The most Quickening stacks a unit may hold when its skill names none. */
const DEFAULT_SPEEDTAKER_MAX = 5;

/**
 * Did this side's combat kill? The primary target is down, or one of the side's own
 * area or line strikes (or a ram's collision) in this combat felled a victim: those left
 * `result.areaCredits` when their blows were dealt, earlier in the pipeline. A kill that
 * is not part of a combat (Deathburst, terrain, poison ticks) never leaves a credit.
 */
function killedInCombat(sourceUnit, targetUnit, result) {
  if (targetUnit && targetUnit.currentHP <= 0) return true;
  return (result?.areaCredits || []).some(
    (credit) => credit?.source === sourceUnit && credit.killed === true,
  );
}

/**
 * On-kill skills (docs/specs/phase3.md 3B): a side that killed in this combat and still
 * stands applies each of its on-kill skills once, however many foes fell. Death is read
 * here, at application, after the art kill buff and every blast has resolved. So is
 * Silence: a Silenced unit's skills (learned, the weapon's or the ring's) give nothing, as
 * in every other skill trigger, but its Mark is not a skill and still fires.
 */
function* skillOnKill(step, sourceUnit, targetUnit, result, world) {
  if (!sourceUnit || sourceUnit.currentHP <= 0) return;
  if (!killedInCombat(sourceUnit, targetUnit, result)) return;
  const catalog = Array.isArray(world?.skillsData) ? world.skillsData : [];
  const applied = new Set();
  const skillIds = isSilenced(sourceUnit) ? [] : step.skillIds || [];
  for (const skillId of skillIds) {
    if (applied.has(skillId)) continue;
    applied.add(skillId);
    const skill = catalog.find((entry) => entry?.id === skillId);
    if (!skill || skill.trigger !== 'on-kill' || !skill.effects) continue;
    yield* onKillHeal(skill, sourceUnit);
    yield* onKillSpeed(skill, sourceUnit);
  }
  if (step.markId) yield* onKillMark(step.markId, sourceUnit, world);
}

/**
 * Mark of the Ember (3C): a chance on the battle's Math.random to restore flat HP on a kill,
 * through UnitHealth (Wounded blocks it). The roll is taken whether or not it heals.
 */
function* onKillMark(markId, unit, world) {
  const mark = getMarkDef(markId, world?.marksData);
  if (!mark || mark.trigger !== 'on-kill' || unit.markId !== markId) return;
  if (!markProcs(mark)) return;
  const amount = Math.max(0, Math.trunc(Number(mark.effect?.healFlat) || 0));
  if (amount <= 0) return;
  const healed = healUnit(unit, amount);
  if (healed <= 0) return;
  yield { kind: 'hp', unit };
  yield { kind: 'hint', unit, text: `${mark.name} +${healed}`, tone: 'mark' };
}

/** Reaper's Due: heal a share of max HP (floored, at least 1) through UnitHealth, so Wounded blocks it. */
function* onKillHeal(skill, unit) {
  const percent = Number(skill.effects.healPercentMaxHp) || 0;
  if (percent <= 0) return;
  const amount = Math.max(1, Math.floor(((Number(unit.stats?.HP) || 0) * percent) / 100));
  const healed = healUnit(unit, amount);
  if (healed <= 0) return;
  yield { kind: 'hp', unit };
  yield { kind: 'hint', unit, text: `${skill.name} +${healed}`, tone: 'heal' };
}

/** Quickening: +SPD for the battle per kill up to a cap; the stacks ride `_speedtakerStacks`. */
function* onKillSpeed(skill, unit) {
  const gain = Math.trunc(Number(skill.effects.spdPerKill) || 0);
  if (gain <= 0) return;
  const max = Math.max(0, Math.trunc(Number(skill.effects.spdMax) || DEFAULT_SPEEDTAKER_MAX));
  const stacks = Math.max(0, Math.trunc(Number(unit._speedtakerStacks) || 0));
  if (stacks >= max) return;
  applyBattleDebuff(unit, 'SPD', gain);
  unit._speedtakerStacks = stacks + 1;
  yield { kind: 'hint', unit, text: `${skill.name} +${gain} SPD`, tone: 'buff' };
}

function* damageOverTime(unit, amount, floor, world, held) {
  const {
    lost: actual,
    stoneBroken,
    bannerHeld,
  } = damageUnitDetailed(unit, amount, {
    floor: heldFloor(unit, floor, held),
    blessings: world?.battleBlessings ?? null,
  });
  if (bannerHeld) held?.add(unit);
  if (actual > 0) {
    yield { kind: 'hp', unit };
    yield { kind: 'poison', unit, amount: actual };
    if (stoneBroken) yield { kind: 'stone', unit };
  }
  if (bannerHeld) yield { kind: 'banner', unit };
}

/** On-hit affixes of the side that landed a hit (poison never kills; a stat debuff; Wounded). */
function* onAttackAffixes(attacker, defender, events, sourceSide, world) {
  if (!attacker || !defender || defender.currentHP <= 0) return;
  const side = sourceSide || null;
  const didLandHit = side
    ? didCombatSideLandHit(
        events,
        side,
        side === 'attacker' ? attacker : defender,
        side === 'attacker' ? defender : attacker,
      )
    : events.some((e) => e.type === 'strike' && !e.miss && e.attacker === attacker.name);
  if (!didLandHit || !attacker.affixes?.length) return;
  const affixResult = getAttackAffixes(attacker, world.affixes);

  if (affixResult.poisonDamage > 0 && defender.currentHP > 0) {
    // Floor 1: the number shown is what the bar lost (none on a unit at 1 HP, as one the
    // Unbroken Banner just held; 2 on a unit at 3 HP), never the affix's whole amount.
    const lost = damageUnit(defender, affixResult.poisonDamage, { floor: 1 });
    if (lost > 0) {
      yield { kind: 'hp', unit: defender };
      yield { kind: 'poison', unit: defender, amount: lost };
    }
  }

  if (affixResult.debuffStat && defender.currentHP > 0) {
    applyBattleDebuff(defender, affixResult.debuffStat, affixResult.debuffValue);
    yield {
      kind: 'hint',
      unit: defender,
      text: `-${Math.abs(affixResult.debuffValue)} ${affixResult.debuffStat}`,
      tone: 'bad',
    };
  }

  // Grievous: the hit leaves the defender Wounded (no healing but a staff's).
  if (affixResult.inflictStatus && defender.currentHP > 0) {
    if (applyGrievousStatus(defender, affixResult)) {
      yield { kind: 'status', unit: defender, status: affixResult.inflictStatus };
      yield { kind: 'hint', unit: defender, text: 'Wounded', tone: 'bad' };
    }
  }
}

/** Divine Charge: part of the damage dealt heals the most-hurt ally in range. */
function* divineChargeHeal(step, attacker, defender, world) {
  const caster = step.side === 'defender' ? defender : attacker;
  if (!caster || caster.currentHP <= 0) return;
  const healAmount = Math.floor((step.damageDealt * step.percent) / 100);
  if (healAmount <= 0) return;
  const allies = world
    .alliesOf(caster)
    .filter(
      (u) =>
        u.currentHP > 0 &&
        u.currentHP < u.stats.HP &&
        u !== caster &&
        combatDistance(caster, u) <= step.range,
    );
  if (allies.length === 0) return;
  allies.sort((a, b) => a.currentHP / a.stats.HP - b.currentHP / b.stats.HP);
  const healTarget = allies[0];
  const actualHeal = healUnit(healTarget, healAmount);
  yield { kind: 'hp', unit: healTarget };
  if (actualHeal > 0)
    yield { kind: 'hint', unit: healTarget, text: `+${actualHeal} HP`, tone: 'heal' };
}

function* postCombatMove(sourceUnit, targetUnit, step, world, result, held = null) {
  if (!sourceUnit) return;
  if (step.mode === 'pushAreaVictims') {
    yield* pushAreaVictims(sourceUnit, targetUnit, step, world);
    return;
  }
  const moveResult = resolvePostCombatMove({
    sourceUnit,
    targetUnit,
    mode: step.mode,
    distance: step.distance,
    cols: world.cols,
    rows: world.rows,
    getMoveCost: world.getMoveCost,
    getUnitAt: world.getUnitAt,
    getTerrainAt: world.getTerrainAt,
    // An Epic weapon moves a foe on every hit, so it never moves a boss (as Smite never does).
    isImmovable: (unit) =>
      isDisplacementImmune(unit, world.affixes) ||
      (Boolean(step.epicWeapon) && unit?.isBoss === true),
  });
  // A dash held short by units on the line past its landing: the scene shows each one the fog
  // hid and says the run was blocked (a walk's ambush rule). It reads the real board, so this
  // comes after the commit, before the user moves.
  if (step.mode === 'dash' && moveResult.blockers?.length)
    yield { kind: 'contact', units: moveResult.blockers };
  if (!moveResult.ok) {
    const pinned = moveResult.reason === 'rooted' || moveResult.reason === 'immovable';
    if ((step.mode === 'ram' || step.epicWeapon) && pinned && targetUnit?.currentHP > 0)
      yield { kind: 'hint', unit: targetUnit, text: 'Braced!', tone: 'good' };
    return;
  }
  const units = [];
  const slides = [];
  for (const assignment of moveResult.assignments) {
    const moved = assignment.unit.col !== assignment.col || assignment.unit.row !== assignment.row;
    // A pushed unit that slid on Ice: the tiles it crossed, for the scene to draw. A dash
    // (Oathblade) is drawn the same way, as one run through the line.
    if (moved && (assignment.slid || step.mode === 'dash'))
      slides.push({
        unit: assignment.unit,
        from: { col: assignment.unit.col, row: assignment.unit.row },
        to: { col: assignment.col, row: assignment.row },
        ...(assignment.slid ? { path: assignment.path } : {}),
      });
    assignment.unit.col = assignment.col;
    assignment.unit.row = assignment.row;
    if (moved) markHoldDisturbed(assignment.unit, 'moved');
    units.push(assignment.unit);
  }
  if (units.length > 0) yield { kind: 'moved', units, ...(slides.length > 0 ? { slides } : {}) };
  if (moveResult.collision)
    yield* collide(step, sourceUnit, targetUnit, moveResult, world, result, held);
}

/**
 * Override: after the line's blows, the primary and every foe the line hit are driven
 * away from the user, the farthest first (engine/AreaPush.js plans it over the real
 * board; the preview plans the same push over the board the player knows). One `moved`
 * beat settles every tile, then each foe that stood firm says so. A source that fell to
 * the counter pushes nothing, as for every art move.
 */
function* pushAreaVictims(sourceUnit, primary, step, world) {
  if (sourceUnit.currentHP <= 0 || !step.area) return;
  const plan = planAreaPush({
    source: sourceUnit,
    primary,
    area: step.area,
    distance: step.distance,
    units: world.hostilesOf(sourceUnit),
    world,
    getUnitAt: world.getUnitAt,
  });
  const units = [];
  const slides = [];
  for (const entry of plan.entries) {
    if (!entry.moved) continue;
    const { unit } = entry;
    // A pushed unit that slid on Ice: the tiles it crossed, for the scene to draw.
    if (entry.slid) slides.push({ unit, from: entry.from, to: entry.to, path: entry.path });
    unit.col = entry.to.col;
    unit.row = entry.to.row;
    markHoldDisturbed(unit, 'moved');
    units.push(unit);
  }
  if (units.length > 0) yield { kind: 'moved', units, ...(slides.length > 0 ? { slides } : {}) };
  for (const entry of plan.entries)
    if (entry.reason && entry.reason !== 'blocked' && entry.unit.currentHP > 0)
      yield { kind: 'hint', unit: entry.unit, text: 'Braced!', tone: 'good' };
}

/**
 * A ram that stopped short: the target takes the collision damage, and so does a foe of
 * the user it hit (an ally of the user never). Both take their damage before either
 * falls. The target is the combat's primary, so its owner removes it (and pays its XP);
 * the obstacle is an area victim: it falls here and leaves a credit.
 */
function* collide(step, sourceUnit, targetUnit, moveResult, world, result, held = null) {
  const amount = Math.max(0, Math.trunc(Number(step.collisionDamage) || 0));
  if (amount <= 0) return;
  const obstacle = moveResult.collision.obstacle;
  const hostile =
    obstacle && obstacle.currentHP > 0 && world.hostilesOf(sourceUnit).includes(obstacle);
  const struck = [targetUnit, hostile ? obstacle : null].filter((u) => u && u.currentHP > 0);
  const dealt = new Map();
  for (const unit of struck) {
    const hpBefore = unit.currentHP;
    const {
      lost: actual,
      stoneBroken,
      bannerHeld,
    } = damageUnitDetailed(unit, amount, {
      floor: heldFloor(unit, 0, held),
      blessings: world?.battleBlessings ?? null,
    });
    dealt.set(unit, { hpBefore, actual });
    if (bannerHeld) held?.add(unit);
    if (actual > 0) {
      yield { kind: 'hp', unit };
      yield { kind: 'hint', unit, text: `Crash -${actual}`, tone: 'splash', impact: 'crash' };
      if (stoneBroken) yield { kind: 'stone', unit };
    }
    if (bannerHeld) yield { kind: 'banner', unit };
  }
  if (hostile && dealt.get(obstacle)?.actual > 0) {
    if (result)
      (result.areaCredits ||= []).push({
        source: sourceUnit,
        victim: obstacle,
        damage: dealt.get(obstacle).actual,
        hpBefore: dealt.get(obstacle).hpBefore,
        killed: obstacle.currentHP <= 0,
      });
    if (obstacle.currentHP <= 0 && stillStanding(obstacle, sourceUnit, world))
      yield { kind: 'remove', unit: obstacle, killer: sourceUnit };
  }
}

/** Benediction: on hit, each ally beside the user heals a share of the damage dealt. */
function* allyHeal(step, sourceUnit, world) {
  if (!sourceUnit || sourceUnit.currentHP <= 0) return;
  const amount = Math.floor(
    (Math.max(0, Number(step.dealt) || 0) * (Number(step.percent) || 0)) / 100,
  );
  if (amount <= 0) return;
  const radius = Math.max(0, Math.trunc(Number(step.radius) || 0));
  const allies = world
    .alliesOf(sourceUnit)
    .filter((ally) => ally && ally !== sourceUnit && ally.currentHP > 0)
    .filter((ally) => combatDistance(sourceUnit, ally) <= radius)
    .sort((a, b) => {
      const da = combatDistance(sourceUnit, a);
      const db = combatDistance(sourceUnit, b);
      if (da !== db) return da - db;
      if (a.row !== b.row) return a.row - b.row;
      return a.col - b.col;
    });
  for (const ally of allies) {
    const healed = healUnit(ally, amount);
    if (healed <= 0) continue;
    yield { kind: 'hp', unit: ally };
    yield { kind: 'hint', unit: ally, text: `+${healed} HP`, tone: 'heal' };
  }
}

function* setHp(step, sourceUnit, targetUnit) {
  if (!sourceUnit || sourceUnit.currentHP <= 0) return;
  if (!targetUnit || targetUnit.currentHP <= 0) return;
  // A warded Voice (engine/Vigil.js) keeps its HP: an art's "HP -> N" is turned aside too.
  if (targetUnit.warded === true) return;
  const value = Math.max(1, Math.trunc(Number(step?.value) || 0));
  if (value <= 0) return;
  const maxHp = Math.max(1, Math.trunc(Number(targetUnit.stats?.HP) || 1));
  const nextHp = Math.min(maxHp, value);
  if (targetUnit.currentHP === nextHp) return;
  setUnitHP(targetUnit, nextHp);
  yield { kind: 'hp', unit: targetUnit };
  yield { kind: 'hint', unit: targetUnit, text: `HP -> ${nextHp}`, tone: 'warn' };
}

/**
 * An area art's blows (docs/specs/aoe-weapon-arts.md §2.3), in two phases: every victim
 * takes its blow(s) first, then each one the blows dropped falls, in area order. So a
 * death's own effects (a Deathburst) can never change another victim's blow, and the
 * preview, which is the first phase, is exact. Each victim hit leaves one credit.
 *
 * An area with a `hitRoll` (Threadbind) rolls every victim first, in area order, on the
 * battle's stream: a miss takes nothing. One that `binds` holds each foe it caught.
 */
export function* areaDamage(step, sourceUnit, primary, world, result = null, held = new Set()) {
  if (!sourceUnit || !step?.area) return;
  if (step.requiresLiveSource !== false && sourceUnit.currentHP <= 0) return;
  const planned = planAreaBlows({
    source: sourceUnit,
    primary,
    center: step.center ?? null,
    area: step.area,
    units: world.hostilesOf(sourceUnit),
    world,
    strikeMods: step.strikeMods,
  });
  // Every roll is taken before the first blow lands, so no blow's own effect can move one.
  const missed = new Set(
    planned.filter(({ hit }) => hit !== undefined && !rollHit(hit)).map(({ unit }) => unit),
  );
  const plan = planned.filter(({ unit }) => !missed.has(unit));
  for (const unit of missed) yield { kind: 'miss', unit };
  if (plan.length <= 0) return;
  const blows = Math.max(0, Math.trunc(Number(step.blows) || 0));
  const floor = step.area.nonLethal ? 1 : 0;
  const binds = step.area.binds ?? null;
  const [label, tone] = binds
    ? [THREAD_LABEL, 'splash']
    : step.area.shape === 'line'
      ? ['Pierce', 'pierce']
      : ['Splash', 'splash'];
  const dealt = new Map(plan.map(({ unit }) => [unit, { hpBefore: unit.currentHP, damage: 0 }]));

  // A victim whose Revival Stone broke is struck no more by this art: one bar per blow
  // sequence, as a broken stone ends a combat's exchange. So is one the Unbroken Banner held.
  const brokeBar = new Set();
  for (let blow = 0; blow < blows; blow++) {
    for (const { unit, damage } of plan) {
      if (unit.currentHP <= 0 || damage <= 0 || brokeBar.has(unit)) continue;
      const {
        lost: actual,
        stoneBroken,
        bannerHeld,
      } = damageUnitDetailed(unit, damage, {
        floor: heldFloor(unit, floor, held),
        blessings: world?.battleBlessings ?? null,
      });
      if (bannerHeld) {
        held?.add(unit);
        brokeBar.add(unit);
      }
      if (actual > 0) {
        dealt.get(unit).damage += actual;
        yield { kind: 'hp', unit };
        yield { kind: 'hint', unit, text: `${label} -${actual}`, tone, areaBlow: actual };
        if (stoneBroken) {
          brokeBar.add(unit);
          yield { kind: 'stone', unit };
        }
      }
      if (bannerHeld) yield { kind: 'banner', unit };
    }
  }

  // Threadbind holds each foe it caught, and leaves its blow burning (engine/ThreadBind.js).
  if (binds)
    for (const { unit, damage } of plan) {
      if (unit.currentHP <= 0 || unit.warded === true) continue;
      if (bindWithThreads(unit, { phases: binds.phases, burn: damage })) {
        // The threads round it say what holds it: no vines, no word over every foe caught.
        yield { kind: 'status', unit, status: 'root', threads: true };
      } else yield { kind: 'hint', unit, text: 'Immune!', tone: 'good' };
    }

  // Who the blows themselves killed is settled before anyone falls: a fall's own effects
  // (a Deathburst finishing a survivor) are that unit's to remove, never ours again.
  const fellToBlows = [];
  for (const { unit } of plan) {
    const { hpBefore, damage } = dealt.get(unit);
    if (damage <= 0) continue;
    const killed = unit.currentHP <= 0;
    if (killed) fellToBlows.push(unit);
    if (result)
      (result.areaCredits ||= []).push({
        source: sourceUnit,
        victim: unit,
        damage,
        hpBefore,
        killed,
      });
  }
  // A draining area (Hollow Feast) heals its user from what the blows dealt.
  const drainPercent = Number(step.area.drainPercent) || 0;
  if (drainPercent > 0 && sourceUnit.currentHP > 0) {
    let total = 0;
    for (const { damage } of dealt.values()) total += damage;
    const healed = healUnit(sourceUnit, Math.floor(total * drainPercent));
    if (healed > 0) {
      yield { kind: 'hp', unit: sourceUnit };
      yield { kind: 'hint', unit: sourceUnit, text: `Drain +${healed}`, tone: 'heal' };
    }
  }
  for (const unit of fellToBlows) {
    if (!stillStanding(unit, sourceUnit, world)) continue;
    yield { kind: 'remove', unit, killer: sourceUnit };
  }
}

/** A unit still on the board to be removed: not mid-removal and still on its roster. */
function stillStanding(unit, sourceUnit, world) {
  if (!unit || unit._removing) return false;
  const roster = world.hostilesOf?.(sourceUnit);
  return !Array.isArray(roster) || roster.includes(unit);
}

/**
 * A Tier 5 ally buff (also the Rally action ability): every living ally within range
 * gains the step's stats until the source's phase `durationPhases` turns on. A `selfOnly`
 * step (Hunter's Focus) buffs the source alone, whatever its range.
 */
export function* allyBuff(step, sourceUnit, world) {
  if (!sourceUnit || sourceUnit.currentHP <= 0) return;
  const range = Math.max(0, Math.trunc(Number(step?.range) || 0));
  if (range <= 0 && step?.selfOnly !== true) return;
  const rawStats = step?.stats;
  if (!rawStats || typeof rawStats !== 'object') return;
  const stats = {};
  for (const [rawStat, rawValue] of Object.entries(rawStats)) {
    const stat = String(rawStat || '')
      .trim()
      .toUpperCase();
    if (!stat) continue;
    const value = Math.trunc(Number(rawValue) || 0);
    if (value === 0) continue;
    stats[stat] = value;
  }
  if (Object.keys(stats).length <= 0) return;

  const includeSelf = step?.includeSelf === true;
  const allies =
    step?.selfOnly === true
      ? [sourceUnit]
      : world
          .alliesOf(sourceUnit)
          .filter((ally) => ally && ally.currentHP > 0)
          .filter((ally) => includeSelf || ally !== sourceUnit)
          .filter((ally) => combatDistance(sourceUnit, ally) <= range);
  if (allies.length <= 0) return;

  const { expiryPhase, expiryTurn } = resolveTimedBuffExpiry(
    sourceUnit,
    world.turnNumber,
    step?.durationPhases,
  );
  const keyRoot = `${String(step?.artId || 'tier5_buff')}::${String(sourceUnit.name || '')}`;
  for (const ally of allies) {
    applyTimedBuffEntry(ally, {
      key: `${keyRoot}::${String(ally.name || '')}`,
      artId: step?.artId || null,
      sourceName: sourceUnit.name || null,
      sourceFaction: sourceUnit.faction || null,
      expiryPhase,
      expiryTurn,
      stats,
    });
    yield { kind: 'hint', unit: ally, text: 'Buffed!', tone: 'buff' };
  }
}

/**
 * Run the effects without presentation (the headless harness): act on the required
 * beats, skip the rest.
 */
export function runPostCombatEffectsSync(beats, { remove, moved } = {}) {
  for (const beat of beats) {
    if (beat.kind === 'remove') remove?.(beat.unit, { killer: beat.killer });
    else if (beat.kind === 'moved') moved?.(beat.units);
  }
}
