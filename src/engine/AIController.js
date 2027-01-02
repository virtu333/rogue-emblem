import { hitProbability } from './HitRoll.js';
import { keyedBattleRandom } from './BattleRng.js';
// AIController - Enemy AI with boss throne clamping and guard behavior
// Processes enemies sequentially: move toward nearest player, attack if in range.
// Boss enemies on seize maps stay within 1 tile of throne.
// Guard enemies wait until a player enters trigger range, then return to their post when the threat leaves.

import {
  gridDistance,
  isInRange,
  getWeaponTriangleBonus,
  isMagical,
  getCombatForecast,
  forecastStrikeGroups,
  getStaffRemainingUses,
  getEffectiveStaffRange,
  resolveHeal,
  spendStaffUse,
  hasPerBattleUsesLeft,
  nextStrikeWeapon,
} from './Combat.js';
import { canEquip } from './UnitManager.js';
import { enemyWalkCost, planEnemyCanto } from './EnemyCanto.js';
import { computeEffectivePath } from './Grid.js';
import { getTerrainCostReduction } from './SkillSystem.js';
import { effectiveSkills } from './EffectiveSkills.js';
import {
  hasCondition,
  isRooted,
  isSilenced,
  isSleeping,
  isStatusImmune,
  parseStaffRange,
  isHealStaff,
} from './StatusConditionSystem.js';
import {
  isEntity,
  canEntityStrike,
  combatDistance,
  getFootprint,
  isLargeUnit,
  pickBestWeapon,
} from './EntitySystem.js';
import { isAcidTerrainIndex } from './TerrainHazards.js';
import { createScopedLogger } from '../utils/logger.js';
import { setUnitHP } from './UnitHealth.js';
import { enemyTargets } from './RecruitNpc.js';
import { HOLD_AI_MODE, wakeHolders } from './HoldActivation.js';
import { keepsTruce, settleTruce } from './Truce.js';
import {
  artilleryWeapon,
  holdsAuthoredPost,
  isArtilleryPlanted,
  isOffAuthoredPost,
  settleArtilleryStances,
} from './SiegeArtillery.js';

const DEBUG_AI = false;
const aiLog = createScopedLogger('AI', { debug: DEBUG_AI });
const NO_MOVE_STREAK_RECOVERY_THRESHOLD = 2;

// Well-known terrain indices from constants.js (used as fallback when terrain data unavailable)
const FALLBACK_TERRAIN = { Fort: 3, Throne: 4 };

function getTerrainIndexByName(terrainData, name) {
  if (Array.isArray(terrainData)) {
    const idx = terrainData.findIndex((t) => t.name === name);
    if (idx >= 0) return idx;
  }
  return FALLBACK_TERRAIN[name] ?? -1;
}

/**
 * The fewest nodes a path from the enemy's tile to `tile` can have: every path the AI's
 * pathing returns (A*, or a movement range's parent chain with its slides spelled out)
 * starts on the enemy's tile, ends on the goal and moves one tile per node, so it holds at
 * least the Manhattan distance plus one nodes.
 */
function pathNodeLowerBound(enemy, tile) {
  return gridDistance(enemy.col, enemy.row, tile.col, tile.row) + 1;
}

/**
 * What an attack on the army's commander scores over its exchange for a foe that goes for the
 * commander first (Standard of the Sun's cost): more than any blow is worth, so a foe that can
 * strike the commander does (the caravan's 40 included).
 */
export const COMMANDER_PRIORITY_SCORE = 100;

/**
 * The share of foes that go for the commander first while Standard of the Sun is held: each foe
 * rolls once per enemy phase on its own keyed draw (`commanderPriorityRoll`), so the battle's
 * stream never moves and a resume or a rewind replays the same foes.
 */
export const COMMANDER_PRIORITY_CHANCE = 0.5;

/**
 * Whether this foe goes for the commander in this enemy phase: a keyed draw on the battle seed,
 * the turn and the foe's battle id (never Math.random).
 */
export function commanderPriorityRoll(seed, turn, enemy, chance = COMMANDER_PRIORITY_CHANCE) {
  if (!(chance > 0)) return false;
  if (chance >= 1) return true;
  const id = enemy?.battleEntityId ?? `${enemy?.name ?? ''}@${enemy?.col},${enemy?.row}`;
  const draw = keyedBattleRandom(Math.trunc(Number(seed) || 0) >>> 0, `sun:${turn ?? 0}:${id}`);
  return draw() < chance;
}

/** The turn an enemy phase's keyed decisions roll on (the live phase and its preview alike). */
export function enemyPhaseTurn(turnNumber) {
  return Number(turnNumber) || 0;
}

export class AIController {
  constructor(grid, gameData, options = {}) {
    this.grid = grid;
    this.gameData = gameData;
    this.objective = options.objective || 'rout';
    this.thronePos = options.thronePos || null;
    // Standard of the Sun's cost (engine/TradeBoons.js `foes_target_commander`): half the foes
    // go for the army's commander first, chosen per foe and enemy phase on the battle's seed
    // (`commanderPriorityRoll`). The battle's own setting, fixed for the battle.
    this.commanderPriority = options.commanderPriority === true;
    this.commanderPrioritySeed = Math.trunc(Number(options.commanderPrioritySeed) || 0) >>> 0;
    this.phaseTurn = 0;
    this.aggressiveMode = false;
    this.bossEnraged = false;
    this.holdContext = null;
  }

  setAggressiveMode(enabled) {
    this.aggressiveMode = Boolean(enabled);
  }

  /** Turn-pressure boss enrage (TurnPressure): it wakes every holder. */
  setBossEnraged(enabled) {
    this.bossEnraged = Boolean(enabled);
  }

  /**
   * Where the hold wake rules read the board as the player knows it: a function
   * returning the Danger overlay's threat context (ThreatForecast `ctx`, PlayerKnowledge
   * positions). Without one, holders wake only when disturbed or on enrage.
   */
  setHoldContext(provider) {
    this.holdContext = typeof provider === 'function' ? provider : null;
  }

  /**
   * A read-only view of this AI set up for a coming enemy phase, for previews (EnemyIntent).
   * Every per-phase input a decision reads is set here from the arguments, never inherited
   * from the phase this AI last played: `turnNumber` (Standard of the Sun's keyed roll) and the
   * anti-turtle flags (each left as the AI's own when undefined).
   */
  phaseView({ turnNumber, aggressiveMode, bossEnraged } = {}) {
    const view = Object.create(this);
    view.phaseTurn = enemyPhaseTurn(turnNumber);
    if (aggressiveMode !== undefined) view.aggressiveMode = Boolean(aggressiveMode);
    if (bossEnraged !== undefined) view.bossEnraged = Boolean(bossEnraged);
    return view;
  }

  /**
   * Process all enemy units one at a time.
   * @param {Array} enemyUnits
   * @param {Array} playerUnits
   * @param {Object} callbacks - { onMoveUnit(enemy, path), onAttack(enemy, target), onUnitDone(enemy, decision), onDecision(enemy, decision) },
   *   plus `turnNumber`, the turn whose enemy phase this is (the hold wake check runs once per turn),
   *   and `afterUnit(enemy, decision)`, the pause after each enemy (the scene's beat,
   *   ui/EnemyPhasePacing.js); without it every enemy is followed by a fixed 300 ms
   * @returns {Promise<void>}
   */
  async processEnemyPhase(enemyUnits, playerUnits, npcUnits, callbacks) {
    this.phaseTurn = enemyPhaseTurn(callbacks.turnNumber);
    // Holders whose pack meets a wake rule hunt from this phase on (HoldActivation).
    // Anti-turtle aggression is not one of the rules.
    settleTruce(enemyUnits);
    const woken = wakeHolders({
      enemyUnits,
      playerUnits,
      npcUnits,
      threatContext: this.holdContext?.() || null,
      bossEnraged: this.bossEnraged,
      // Once per turn: a phase resumed from a checkpoint skips it (HoldActivation).
      turn: callbacks.turnNumber ?? null,
    });
    if (woken.length) await callbacks.onHoldersWoke?.(woken);
    if (callbacks.isCurrent?.() === false) return;
    // Siege casters' stances (SiegeArtillery). The scene and the harness take them as the
    // phase begins, before its hazards and ballistas; this keeps those (same turn) and
    // covers a caller that did not (a unit that has none for this turn).
    settleArtilleryStances({
      enemyUnits,
      turn: callbacks.turnNumber ?? null,
    });

    // Copy array since units might die during processing
    const enemies = [...enemyUnits];

    for (const enemy of enemies) {
      if (callbacks.isCurrent?.() === false) break;
      if (callbacks.goOn?.() === false) break; // the Lieutenant's second go (LieutenantSight.js)
      // Skip if already dead (removed during a previous enemy's combat)
      if (!enemyUnits.includes(enemy) || enemy.hasActed) continue;
      if (playerUnits.length === 0) break;

      const decision = await this._processOneEnemy(
        enemy,
        enemyUnits,
        playerUnits,
        npcUnits || [],
        callbacks,
      );

      // A pause between enemies for visual clarity: the caller's beat when it gives one.
      if (typeof callbacks.afterUnit === 'function') await callbacks.afterUnit(enemy, decision);
      else await this._delay(300);
    }
  }

  async _processOneEnemy(enemy, allEnemies, playerUnits, npcUnits, callbacks) {
    if (isSleeping(enemy)) {
      const decision = { path: null, target: null, reason: 'asleep' };
      enemy._lastAiDecision = decision;
      callbacks.onDecision?.(enemy, decision);
      await callbacks.onUnitDone(enemy, decision);
      return decision;
    }

    // Entity boss: stationary, dual weapon, strikes within ENTITY_PRIMARY_ATTACK_RANGE of its
    // body or beside one of its Grasping Limbs (EntitySystem.canEntityStrike)
    if (isEntity(enemy)) {
      const decision = this._decideEntityAction(enemy, playerUnits, npcUnits, allEnemies);
      enemy._lastAiDecision = decision;
      callbacks.onDecision?.(enemy, decision);
      if (decision?.target) {
        await callbacks.onAttack(enemy, decision.target);
      }
      await callbacks.onUnitDone(enemy, decision);
      return decision;
    }

    // Any other big body (the Iron Guardian's 2x2): it never steps, and strikes whoever its
    // weapon reaches from its nearest body tile.
    if (isLargeUnit(enemy)) {
      const decision = this._decideBodyAction(enemy, playerUnits, npcUnits);
      enemy._lastAiDecision = decision;
      callbacks.onDecision?.(enemy, decision);
      if (decision?.target) await callbacks.onAttack(enemy, decision.target);
      await callbacks.onUnitDone(enemy, decision);
      return decision;
    }

    const decision = this._decideAction(enemy, allEnemies, playerUnits, npcUnits);
    enemy._lastAiDecision = decision;
    callbacks.onDecision?.(enemy, decision);
    const origin = { col: enemy.col, row: enemy.row };

    // Move if we have a path
    if (decision.path && decision.path.length >= 2) {
      await callbacks.onMoveUnit(enemy, decision.path);
    }
    // What the walk cost, read now on the board it walked on (Canto's budget): the action
    // below can open a shorter road (a kill, a broken wall) that never refunds the detour.
    const walkSpent = this._walkSpent(enemy, origin, allEnemies, playerUnits, npcUnits);

    if (callbacks.isCurrent?.() === false) return decision;
    if (decision.healTarget) {
      const result = this.applyHealDecision(enemy, decision.healTarget, decision.healStaff);
      if (result) await callbacks.onHeal?.(enemy, decision.healTarget, result);
      if (result)
        await this._cantoStep(
          enemy,
          walkSpent,
          false,
          allEnemies,
          playerUnits,
          npcUnits,
          callbacks,
          decision,
        );
      await callbacks.onUnitDone(enemy, decision);
      return decision;
    }

    // Status staff use (separate from normal attack)
    if (decision.statusStaffTarget) {
      await callbacks.onStatusStaff?.(enemy, decision.statusStaffTarget);
      await this._cantoStep(
        enemy,
        walkSpent,
        false,
        allEnemies,
        playerUnits,
        npcUnits,
        callbacks,
        decision,
      );
      await callbacks.onUnitDone(enemy, decision);
      return decision;
    }

    // Attack if we have a target in range. If movement/terrain changed state and the
    // planned target is no longer valid, attempt a fallback retarget in current range.
    if (decision.target) {
      let targetToAttack = decision.target;
      const plannedDist = gridDistance(
        enemy.col,
        enemy.row,
        decision.target.col,
        decision.target.row,
      );
      if (
        !enemy.weapon ||
        !hasPerBattleUsesLeft(enemy.weapon, enemy) ||
        !isInRange(enemy.weapon, plannedDist)
      ) {
        targetToAttack = this._selectBestInRangeTarget(enemy, enemyTargets(playerUnits, npcUnits));
      }
      if (targetToAttack) {
        await callbacks.onAttack(enemy, targetToAttack);
        await this._cantoStep(
          enemy,
          walkSpent,
          true,
          allEnemies,
          playerUnits,
          npcUnits,
          callbacks,
          decision,
        );
      }
    } else if (decision.breakTile) {
      await callbacks.onBreak?.(enemy, decision.breakTile);
      await this._cantoStep(
        enemy,
        walkSpent,
        false,
        allEnemies,
        playerUnits,
        npcUnits,
        callbacks,
        decision,
      );
    }

    await callbacks.onUnitDone(enemy, decision);
    return decision;
  }

  /**
   * Canto for an enemy that acted (EnemyCanto.js): the step away, moved through the same
   * callback as its walk, before its turn is done (so the checkpoint after it holds the
   * tile it ends on). Recorded on the decision as `cantoPath`.
   */
  _walkSpent(enemy, origin, allEnemies, playerUnits, npcUnits) {
    const skills = this.gameData?.skills;
    return enemyWalkCost({
      enemy,
      origin,
      grid: this.grid,
      units: [...allEnemies, ...playerUnits, ...(npcUnits || [])],
      costModifier: (u) => getTerrainCostReduction(u, skills),
    });
  }

  async _cantoStep(
    enemy,
    spent,
    afterCombat,
    allEnemies,
    playerUnits,
    npcUnits,
    callbacks,
    decision,
  ) {
    if (callbacks.isCurrent?.() === false) return;
    if (!playerUnits.some((u) => u && u.currentHP > 0)) return;
    if (!allEnemies.includes(enemy)) return;
    const skills = this.gameData?.skills;
    const plan = planEnemyCanto({
      enemy,
      spent,
      afterCombat,
      grid: this.grid,
      units: [...allEnemies, ...playerUnits, ...(npcUnits || [])],
      playerUnits,
      npcUnits,
      costModifier: (u) => getTerrainCostReduction(u, skills),
      skillsData: skills,
    });
    if (!plan) return;
    decision.cantoPath = plan.path;
    await callbacks.onMoveUnit(enemy, plan.path);
  }

  /** Entity AI: stationary, picks best weapon, targets what canEntityStrike reaches. */
  _decideEntityAction(entity, playerUnits, npcUnits, allEnemies = []) {
    const allTargets = enemyTargets(playerUnits, npcUnits).filter(
      (u) => u && u.currentHP > 0 && !u._removing,
    );
    if (allTargets.length === 0) return { path: null, target: null, reason: 'no_targets' };

    let bestTarget = null;
    let bestScore = -Infinity;

    for (const target of allTargets) {
      if (!canEntityStrike(entity, target, allEnemies)) continue;
      const score = this._scoreAttackTarget(entity, target, false);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = target;
      }
    }

    // Pick best weapon for selected target
    if (bestTarget && entity.inventory?.length > 1) {
      const best = pickBestWeapon(entity, bestTarget, (ent, wpn, tgt) => {
        const atkStat = isMagical(wpn) ? ent.stats.MAG : ent.stats.STR;
        const defStat = isMagical(wpn) ? tgt.stats.RES : tgt.stats.DEF;
        return Math.max(0, atkStat + (wpn.might || 0) - defStat);
      });
      entity.weapon = best;
    }

    return { path: null, target: bestTarget, reason: bestTarget ? 'entity_attack' : 'no_in_range' };
  }

  /**
   * A big body that is not the Entity (EntitySystem.isLargeUnit): no path, the best target its
   * weapon reaches from its nearest body tile (combatDistance), scored as any attack. A body
   * never walks: movement for a footprint is not built (docs/specs/large-units.md).
   */
  _decideBodyAction(unit, playerUnits, npcUnits) {
    if (!unit.weapon || !hasPerBattleUsesLeft(unit.weapon, unit))
      return { path: null, target: null, reason: 'no_weapon' };
    let bestTarget = null;
    let bestScore = -Infinity;
    for (const target of enemyTargets(playerUnits, npcUnits)) {
      if (!target || target.currentHP <= 0 || target._removing) continue;
      if (!isInRange(unit.weapon, combatDistance(unit, target))) continue;
      const score = this._scoreAttackTarget(unit, target, false);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = target;
      }
    }
    return { path: null, target: bestTarget, reason: bestTarget ? 'body_attack' : 'no_in_range' };
  }

  /**
   * A per-battle weapon whose uses are spent this battle (an enemy Breachbolt after its
   * shots) cannot attack or counter (Combat.canCounter, AttackOptions). Swap to the
   * first carried combat weapon that can still strike; with none, keep it: attack
   * planning then skips the unit's attacks (it only moves), as the Danger overlay
   * shows it. Proficiency is not checked: enemy gear is assigned by MapGenerator, not
   * equipped by rank (a Dark Knight carries Breachbolt).
   */
  _equipUsableWeapon(enemy) {
    const next = nextStrikeWeapon(enemy);
    if (next && next !== enemy.weapon) enemy.weapon = next;
  }

  /**
   * A planted siege caster: no path, the best target its siege tome reaches from where
   * it stands (player units and NPCs, scored as any attack), never a weapon swap (its
   * reach is the siege ring the Danger overlay draws).
   */
  _decideArtilleryAction(enemy, playerUnits, npcUnits) {
    const target = this._selectBestInRangeTarget(enemy, enemyTargets(playerUnits, npcUnits));
    return this._finalizeDecision(enemy, {
      path: null,
      target,
      reason: target ? 'artillery_fire' : 'artillery_hold',
      detail: {
        weaponName: enemy.weapon?.name || null,
        post: { col: enemy.col, row: enemy.row },
        targetName: target?.name || null,
      },
    });
  }

  /**
   * Decide where to move and who to attack.
   * Strategy: find tile in movement range that puts a player in weapon range.
   * If none, move toward nearest player.
   *
   * Special behaviors:
   * - Guard enemies: stay put until a player/NPC is within trigger range,
   *   then return toward the remembered post when the threat leaves.
   * - Boss on seize maps: only consider tiles within 1 manhattan tile of throne.
   *   If no attack available, stay put (don't chase away from throne).
   */
  _decideAction(enemy, allEnemies, playerUnits, npcUnits) {
    this._equipUsableWeapon(enemy);
    const forceLowestHpTargeting = this._hasAiOverride(enemy, 'target_lowest_hp');
    let returnToPost = false;
    // A holder stands its post until its pack wakes (HoldActivation), whatever the
    // anti-turtle clock says.
    if (enemy.aiMode === HOLD_AI_MODE || keepsTruce(enemy))
      return this._finalizeDecision(enemy, { path: null, target: null, reason: 'hold' });
    // Post-holders (SiegeArtillery): siege artillery fires from its post at the best
    // target in siege range, or waits there; a status-staff caster casts or strikes from
    // its post below (movement range 0). Neither walks, whatever its orders. An authored
    // post (`aiMode: 'post'`, a set piece's slot) strikes from its tile the same way; moved
    // off its tile it walks back first, whatever it carries (`offPost`, below).
    const offPost = isOffAuthoredPost(enemy);
    const planted = !offPost && isArtilleryPlanted(enemy);
    if (planted && artilleryWeapon(enemy))
      return this._decideArtilleryAction(enemy, playerUnits, npcUnits);
    const holdsPost = planted || holdsAuthoredPost(enemy);
    if (enemy.aiMode === 'guard') {
      enemy.guardPost ||= { col: enemy.col, row: enemy.row };
      const nearestDist = Math.min(
        ...enemyTargets(playerUnits, npcUnits)
          .filter((u) => u && u.currentHP > 0 && !u._removing)
          .map((u) => gridDistance(enemy.guardPost.col, enemy.guardPost.row, u.col, u.row)),
        Infinity,
      );
      returnToPost = !this.aggressiveMode && nearestDist > 3;
      if (returnToPost && enemy.col === enemy.guardPost.col && enemy.row === enemy.guardPost.row)
        return this._finalizeDecision(enemy, { path: null, target: null, reason: 'guard_hold' });
    }

    // Build unit position map (exclude this enemy from blocking)
    const unitPositions = new Map();
    for (const u of [...allEnemies, ...playerUnits, ...(npcUnits || [])]) {
      if (u === enemy) continue;
      if (!u || u._removing || u.currentHP <= 0) continue;
      // Every tile of a big body blocks (the Entity, the Iron Guardian), not only its anchor.
      for (const t of getFootprint(u))
        unitPositions.set(`${t.col},${t.row}`, { faction: u.faction });
    }

    const costMod = getTerrainCostReduction(enemy, this.gameData?.skills);
    // Rooted units cannot move; current tile stays a candidate so they can
    // still attack/staff from in place.
    const moveRange = this.grid.getMovementRange(
      enemy.col,
      enemy.row,
      isRooted(enemy) || holdsPost ? 0 : enemy.mov,
      enemy.moveType,
      unitPositions,
      enemy.faction,
      costMod,
    );

    // Add current position to candidates
    let candidates = [{ col: enemy.col, row: enemy.row }];
    for (const [key, entry] of moveRange) {
      if (entry.stoppable === false) continue;
      const [col, row] = key.split(',').map(Number);
      // Exclude tiles occupied by other units
      if (unitPositions.has(key)) continue;
      candidates.push({ col, row });
    }

    // --- Boss throne clamping ---
    const isBossOnSeize =
      enemy.isBoss && this.objective === 'seize' && this.thronePos && !this.aggressiveMode;
    if (isBossOnSeize) {
      // Only consider tiles within 1 manhattan tile of throne
      candidates = candidates.filter(
        (t) => gridDistance(t.col, t.row, this.thronePos.col, this.thronePos.row) <= 1,
      );
      // Always include current position as fallback
      if (!candidates.some((t) => t.col === enemy.col && t.row === enemy.row)) {
        candidates.push({ col: enemy.col, row: enemy.row });
      }
      aiLog.debug(`Boss clamped to ${candidates.length} tiles near throne`);
    }

    const occupiedTiles = new Set(unitPositions.keys());
    let candidatePlans = [];
    for (const tile of candidates) {
      let path = null;
      if (tile.col !== enemy.col || tile.row !== enemy.row) {
        path = this._buildPath(enemy, tile, unitPositions, moveRange);
        if (!path || path.length < 2) continue;
      }
      const { finalTile } = this._predictFinalTileFromPath(enemy, tile, path, occupiedTiles);
      candidatePlans.push({ tile, path, finalTile });
    }

    // Avoid acidic terrain when there is a safe landing alternative.
    const mapLayout = this.grid?.mapLayout;
    if (
      Array.isArray(mapLayout) &&
      enemy.moveType !== 'Flying' &&
      !enemy.poisonImmune &&
      !enemy.terrainHazardImmune
    ) {
      const safePlans = candidatePlans.filter((candidatePlan) => {
        const idx = mapLayout[candidatePlan.finalTile.row]?.[candidatePlan.finalTile.col];
        if (idx == null) return true;
        return !isAcidTerrainIndex(idx);
      });
      if (safePlans.length > 0) {
        candidatePlans = safePlans;
        const safeTiles = new Set(
          safePlans.map((candidatePlan) => `${candidatePlan.tile.col},${candidatePlan.tile.row}`),
        );
        candidates = candidates.filter((tile) => safeTiles.has(`${tile.col},${tile.row}`));
      }
    }

    if (returnToPost) {
      const distance = (tile) =>
        gridDistance(tile.col, tile.row, enemy.guardPost.col, enemy.guardPost.row);
      const best = candidatePlans.reduce(
        (best, plan) => (distance(plan.finalTile) < distance(best.finalTile) ? plan : best),
        { finalTile: { col: enemy.col, row: enemy.row }, path: null },
      );
      return this._finalizeDecision(enemy, {
        path: best.path,
        target: null,
        reason: 'guard_return',
      });
    }

    // --- An authored post moved off its tile (a Vigil Voice shoved off its sigil) ---
    // It walks back by the tile-seeking walk with its post as the goal: onto the post when it
    // can end there this turn, else along the best path toward it; it strikes a unit standing
    // on the post, or opportunistically from where it lands, and never chases. Back on its
    // post it holds again (movement range 0). Scene and harness share this decision.
    if (offPost) {
      const walk = this._decideSeekTileAction(
        enemy,
        candidates,
        candidatePlans,
        unitPositions,
        moveRange,
        playerUnits,
        npcUnits,
        { goal: enemy.postTile, reasonPrefix: 'post_return' },
      );
      return this._finalizeDecision(enemy, walk);
    }

    // --- Tile-seeking AI (village bandits) ---
    // Carries its own decision pipeline: bandits beeline for aiTargetTile and
    // never chase player units. Placed after the acid filter so candidates and
    // candidatePlans are final.
    if (enemy.aiMode === 'seek_tile' && enemy.aiTargetTile) {
      return this._finalizeDecision(
        enemy,
        this._decideSeekTileAction(
          enemy,
          candidates,
          candidatePlans,
          unitPositions,
          moveRange,
          playerUnits,
          npcUnits,
        ),
      );
    }

    // Healing is a support archetype; explicit village/guard behavior stays prior.
    if (enemy.aiMode === 'heal' && !isSilenced(enemy)) {
      let best = null;
      const staves = (enemy.inventory || []).filter(
        (staff) =>
          isHealStaff(staff) && canEquip(enemy, staff) && getStaffRemainingUses(staff, enemy) > 0,
      );
      for (const staff of staves) {
        const range = getEffectiveStaffRange(staff, enemy);
        for (const candidate of candidatePlans)
          for (const ally of allEnemies) {
            if (
              ally === enemy ||
              ally.currentHP <= 0 ||
              ally._removing ||
              ally.currentHP >= ally.stats.HP * 0.75
            )
              continue;
            // The Entity is healed at its nearest body tile, as applyHealDecision checks.
            const distance = combatDistance(candidate.finalTile, ally);
            if (distance < range.min || distance > range.max) continue;
            const result = resolveHeal(staff, enemy, ally);
            const score = result.healAmount + (ally.isBoss ? 3 : 0);
            if (!best || score > best.score) best = { candidate, ally, staff, score };
          }
      }
      if (best)
        return this._finalizeDecision(enemy, {
          path: best.candidate.path,
          target: null,
          healTarget: best.ally,
          healStaff: best.staff,
          reason: 'heal_ally',
        });
    }

    if (enemy.aiMode === 'heal' && (!enemy.weapon || enemy.weapon.type === 'Staff')) {
      // Stay with combat allies even when nobody needs healing yet (or the
      // healer is temporarily silenced). Never chase players with a staff.
      const allies = allEnemies
        .filter(
          (ally) =>
            ally &&
            ally !== enemy &&
            ally.faction === enemy.faction &&
            ally.currentHP > 0 &&
            !ally._removing &&
            ally.aiMode !== 'heal',
        )
        .sort((a, b) => {
          const wounded = (unit) => (unit.currentHP < unit.stats.HP * 0.75 ? 0 : 1);
          return (
            wounded(a) - wounded(b) ||
            gridDistance(enemy.col, enemy.row, a.col, a.row) -
              gridDistance(enemy.col, enemy.row, b.col, b.row)
          );
        });
      for (const ally of allies) {
        if (gridDistance(enemy.col, enemy.row, ally.col, ally.row) <= 1) break;
        const tile = this._findPathAwareChaseTile(
          { ...enemy, weapon: { range: '1' } },
          ally,
          candidatePlans.map((plan) => plan.tile),
          unitPositions,
          moveRange,
        );
        const plan =
          tile &&
          candidatePlans.find((plan) => plan.tile.col === tile.col && plan.tile.row === tile.row);
        if (plan?.path)
          return this._finalizeDecision(enemy, {
            path: plan.path,
            target: null,
            reason: 'healer_follow',
          });
      }
      return this._finalizeDecision(enemy, { path: null, target: null, reason: 'healer_hold' });
    }

    // --- Status staff targeting (checked before normal attack) ---
    const staff = enemy.statusStaff;
    const staffUsesLeft = staff && staff.uses > 0 && (staff._usesSpent || 0) < staff.uses;
    // Silence blocks staves for AI casters just as it does for player units
    if (staffUsesLeft && !isSilenced(enemy)) {
      const staffRange = parseStaffRange(staff.range);
      const condId = staff.statusEffect;
      const playerTargets = playerUnits.filter(
        (u) =>
          u && u.currentHP > 0 && !u._removing && !hasCondition(u, condId) && !isStatusImmune(u),
      );
      let bestStaffTarget = null;
      let bestStaffScore = -Infinity;
      let bestStaffCandidate = null;
      for (const candidate of candidatePlans) {
        for (const target of playerTargets) {
          const dist = gridDistance(
            candidate.finalTile.col,
            candidate.finalTile.row,
            target.col,
            target.row,
          );
          if (dist < staffRange.min || dist > staffRange.max) continue;
          // Score: prefer high-threat targets
          let score = 0;
          if (condId === 'sleep') {
            // Sleep: lord > high ATK > hasn't acted
            score += target.isLord ? 100 : 0;
            score += (target.stats?.STR || 0) + (target.stats?.MAG || 0);
            score += target.hasActed ? 0 : 10;
          } else {
            // Silence: magic users > units with skills
            const hasMagicProf = target.proficiencies?.some(
              (p) =>
                p.type === 'Tome' ||
                p.type === 'Light' ||
                p.type === 'Staff' ||
                p.type === 'Breath',
            );
            score += hasMagicProf ? 100 : 0;
            score += effectiveSkills(target).length * 5;
          }
          if (score > bestStaffScore) {
            bestStaffScore = score;
            bestStaffTarget = target;
            bestStaffCandidate = candidate;
          }
        }
      }
      if (bestStaffTarget) {
        return this._finalizeDecision(enemy, {
          path: bestStaffCandidate.path,
          target: null,
          statusStaffTarget: bestStaffTarget,
          reason: 'status_staff',
          detail: {
            staffName: staff.name,
            conditionId: condId,
            targetName: bestStaffTarget.name || null,
          },
        });
      }
    }

    // Find best attack opportunity
    let bestAttack = null;
    let bestScore = -Infinity;

    // Combine player + NPC units as valid attack targets
    const attackableUnits = enemyTargets(playerUnits, npcUnits);
    for (const candidate of candidatePlans) {
      // No strike with a spent per-battle weapon and nothing to swap to.
      if (!enemy.weapon || !hasPerBattleUsesLeft(enemy.weapon, enemy)) break;

      for (const target of attackableUnits) {
        if (!target || target.currentHP <= 0 || target._removing) continue;
        const dist = gridDistance(
          candidate.finalTile.col,
          candidate.finalTile.row,
          target.col,
          target.row,
        );
        if (!isInRange(enemy.weapon, dist)) continue;

        const score = this._scoreAttackTarget(
          enemy,
          target,
          forceLowestHpTargeting,
          candidate.finalTile,
        );
        if (score > bestScore) {
          bestScore = score;
          bestAttack = { candidate, target };
        }
      }
    }

    if (bestAttack) {
      // Pick best weapon for selected target (weapon-triangle + damage optimization)
      if (!isEntity(enemy) && enemy.inventory?.length > 1) {
        const dist = gridDistance(
          bestAttack.candidate.finalTile.col,
          bestAttack.candidate.finalTile.row,
          bestAttack.target.col,
          bestAttack.target.row,
        );
        const best = pickBestWeapon(enemy, bestAttack.target, (ent, wpn, tgt) => {
          if (!isInRange(wpn, dist) || !hasPerBattleUsesLeft(wpn, ent)) return -Infinity;
          const atkStat = isMagical(wpn) ? ent.stats.MAG : ent.stats.STR;
          const defStat = isMagical(wpn) ? tgt.stats.RES : tgt.stats.DEF;
          let score = Math.max(0, atkStat + (wpn.might || 0) - defStat);
          if (tgt.weapon) {
            const tri = getWeaponTriangleBonus(wpn, tgt.weapon, ent.weaponRank);
            score += tri.damage;
          }
          return score;
        });
        if (best) enemy.weapon = best;
      }

      // Move to attack tile and attack
      const path = bestAttack.candidate.path;
      return this._finalizeDecision(enemy, {
        path,
        target: bestAttack.target,
        reason: 'attack_in_range',
        detail: {
          targetName: bestAttack.target.name || null,
          targetPos: { col: bestAttack.target.col, row: bestAttack.target.row },
          fromPos: { col: enemy.col, row: enemy.row },
          attackTile: {
            col: bestAttack.candidate.finalTile.col,
            row: bestAttack.candidate.finalTile.row,
          },
          plannedTile: { col: bestAttack.candidate.tile.col, row: bestAttack.candidate.tile.row },
        },
      });
    }

    // A post-holder with nothing in reach waits where it stands: no chase, no wall to break
    // (SiegeArtillery.holdsPost; siege artillery has its own `artillery_hold`).
    if (holdsPost)
      return this._finalizeDecision(enemy, {
        path: null,
        target: null,
        reason: 'post_hold',
        detail: { post: { col: enemy.col, row: enemy.row } },
      });

    // Boss on seize: don't chase if no attack available - stay on throne
    if (isBossOnSeize) {
      aiLog.debug('Boss staying on throne - no targets in range');
      return this._finalizeDecision(enemy, {
        path: null,
        target: null,
        reason: 'boss_hold_throne',
        detail: { thronePos: this.thronePos || null },
      });
    }

    // No attack possible - move toward nearest player using path-aware pursuit.
    const nearest = this._findPriorityTarget(enemy, playerUnits, forceLowestHpTargeting);
    if (!nearest) {
      return this._finalizeDecision(enemy, {
        path: null,
        target: null,
        reason: 'no_viable_target',
        detail: { playerCount: playerUnits.length },
      });
    }

    const pathAwareTile = this._findPathAwareChaseTile(
      enemy,
      nearest,
      candidates,
      unitPositions,
      moveRange,
    );
    if (pathAwareTile) {
      const path = this._buildPath(enemy, pathAwareTile, unitPositions, moveRange);
      if (path && path.length >= 2) {
        return this._finalizeDecision(enemy, {
          path,
          target: null,
          reason: 'chase_path_aware',
          detail: {
            nearestTarget: nearest.name || null,
            destination: { col: pathAwareTile.col, row: pathAwareTile.row },
          },
        });
      }
    }

    // --- WALL FALLBACKS ---
    // If blocked (pathAwareTile is null), try to move adjacent to a wall that's closer to the target
    if (nearest && !pathAwareTile) {
      const bestWallMove = this._findMoveToBreakableWall(enemy, nearest, candidates, unitPositions);
      if (
        bestWallMove &&
        (bestWallMove.tile.col !== enemy.col || bestWallMove.tile.row !== enemy.row)
      ) {
        const path = this._buildPath(enemy, bestWallMove.tile, unitPositions, moveRange);
        if (path && path.length >= 2) {
          return this._finalizeDecision(enemy, {
            path,
            target: null,
            reason: 'move_to_break',
            detail: {
              wallPos: bestWallMove.wall,
              destination: bestWallMove.tile,
            },
          });
        }
      }
    }

    // Find candidate tile closest to nearest player
    let closestDist = Infinity;
    let closestTile = null;
    for (const tile of candidates) {
      const dist = gridDistance(tile.col, tile.row, nearest.col, nearest.row);
      if (dist < closestDist) {
        closestDist = dist;
        closestTile = tile;
      }
    }

    if (closestTile && (closestTile.col !== enemy.col || closestTile.row !== enemy.row)) {
      const path = this._buildPath(enemy, closestTile, unitPositions, moveRange);
      if (path && path.length >= 2) {
        return this._finalizeDecision(enemy, {
          path,
          target: null,
          reason: 'chase_greedy_fallback',
          detail: {
            nearestTarget: nearest.name || null,
            destination: { col: closestTile.col, row: closestTile.row },
            distanceToNearest: closestDist,
          },
        });
      }
    }

    const nextNoMoveStreak = (enemy._aiNoMoveStreak || 0) + 1;
    if (nextNoMoveStreak >= NO_MOVE_STREAK_RECOVERY_THRESHOLD) {
      const recoveryTile = this._findRecoveryFallbackTile(
        enemy,
        enemyTargets(playerUnits, npcUnits),
        candidates,
        unitPositions,
        moveRange,
      );
      if (recoveryTile) {
        const path = this._buildPath(enemy, recoveryTile.tile, unitPositions, moveRange);
        if (path && path.length >= 2) {
          return this._finalizeDecision(enemy, {
            path,
            target: null,
            reason: 'chase_recovery_fallback',
            detail: {
              recoveredFromNoMoveStreak: nextNoMoveStreak,
              destination: { col: recoveryTile.tile.col, row: recoveryTile.tile.row },
              targetName: recoveryTile.target?.name || null,
            },
          });
        }
      }
    }

    const breakTile = this._findAdjacentBreakableWall(enemy, unitPositions);
    if (breakTile) {
      return this._finalizeDecision(enemy, {
        path: null,
        target: null,
        breakTile,
        reason: 'break_wall',
        detail: { breakTile: { ...breakTile } },
      });
    }

    return this._finalizeDecision(enemy, {
      path: null,
      target: null,
      reason: 'no_reachable_move',
      detail: {
        nearestTarget: nearest.name || null,
        nearestDistance: gridDistance(enemy.col, enemy.row, nearest.col, nearest.row),
      },
    });
  }

  /**
   * seek_tile decision: path-aware advance toward enemy.aiTargetTile (the
   * village). The unit does not chase player units. If a player/NPC unit
   * occupies the target tile, attack the blocker when reachable; otherwise
   * advance along the best path and take at most one opportunistic attack
   * from the landing tile (no deviation from the route). An authored post walking back
   * to its tile passes `{ goal: postTile, reasonPrefix: 'post_return' }`.
   */
  _decideSeekTileAction(
    enemy,
    candidates,
    candidatePlans,
    unitPositions,
    moveRange,
    playerUnits,
    npcUnits,
    { goal = enemy.aiTargetTile, reasonPrefix = 'seek_tile' } = {},
  ) {
    const attackable = enemyTargets(playerUnits, npcUnits).filter(
      (u) => u && u.currentHP > 0 && !u._removing,
    );
    const blocker = attackable.find((u) => u.col === goal.col && u.row === goal.row) || null;

    // A unit blocking the village tile is the one target worth deviating for.
    if (blocker && enemy.weapon && hasPerBattleUsesLeft(enemy.weapon, enemy)) {
      let best = null;
      let bestPathLen = Infinity;
      for (const candidate of candidatePlans) {
        const dist = gridDistance(
          candidate.finalTile.col,
          candidate.finalTile.row,
          blocker.col,
          blocker.row,
        );
        if (!isInRange(enemy.weapon, dist)) continue;
        const len = candidate.path ? candidate.path.length : 0;
        if (len < bestPathLen) {
          bestPathLen = len;
          best = candidate;
        }
      }
      if (best) {
        return {
          path: best.path,
          target: blocker,
          reason: `${reasonPrefix}_attack_blocker`,
          detail: { goal: { ...goal }, targetName: blocker.name || null },
        };
      }
    }

    // Destination: the goal tile itself when we can end there this turn,
    // otherwise the farthest reachable node on the best full path toward it
    // (same pattern as _findPathAwareChaseTile, with a tile goal).
    const candidateSet = new Set(candidates.map((t) => `${t.col},${t.row}`));
    let dest = null;
    if (!blocker && candidateSet.has(`${goal.col},${goal.row}`)) {
      dest = { col: goal.col, row: goal.row };
    } else {
      const goalOccupied = blocker || unitPositions.has(`${goal.col},${goal.row}`);
      const goalTiles = goalOccupied ? this._getAdjacentPassableTiles(enemy, goal) : [goal];
      let bestPath = null;
      for (const tile of goalTiles) {
        const path = this._findPathWithIceFallback(
          enemy,
          tile.col,
          tile.row,
          unitPositions,
          moveRange,
        );
        if (!path || path.length < 2) continue;
        if (!bestPath || path.length < bestPath.length) bestPath = path;
      }
      if (bestPath) {
        for (let i = bestPath.length - 1; i >= 1; i--) {
          const node = bestPath[i];
          if (candidateSet.has(`${node.col},${node.row}`)) {
            dest = node;
            break;
          }
        }
      }
      if (!dest) {
        // Greedy fallback: reachable candidate closest to the goal.
        let closestDist = Infinity;
        for (const tile of candidates) {
          const dist = gridDistance(tile.col, tile.row, goal.col, goal.row);
          if (dist < closestDist) {
            closestDist = dist;
            dest = tile;
          }
        }
      }
    }

    let path = null;
    let finalTile = { col: enemy.col, row: enemy.row };
    if (dest && (dest.col !== enemy.col || dest.row !== enemy.row)) {
      path = this._buildPath(enemy, dest, unitPositions, moveRange);
      if (path && path.length >= 2) {
        const plan = candidatePlans.find((c) => c.tile.col === dest.col && c.tile.row === dest.row);
        finalTile = plan ? plan.finalTile : { col: dest.col, row: dest.row };
      } else {
        path = null;
      }
    }

    // Opportunistic attack from the landing tile — may be null; never deviates.
    let target = null;
    if (enemy.weapon && hasPerBattleUsesLeft(enemy.weapon, enemy)) {
      let bestScore = -Infinity;
      for (const unit of attackable) {
        const dist = gridDistance(finalTile.col, finalTile.row, unit.col, unit.row);
        if (!isInRange(enemy.weapon, dist)) continue;
        const score = this._scoreAttackTarget(enemy, unit, false);
        if (score > bestScore) {
          bestScore = score;
          target = unit;
        }
      }
    }

    return {
      path,
      target,
      reason: path ? `${reasonPrefix}_advance` : `${reasonPrefix}_hold`,
      detail: {
        goal: { ...goal },
        destination: path ? { col: finalTile.col, row: finalTile.row } : null,
        opportunisticTarget: target?.name || null,
      },
    };
  }

  _getAdjacentPassableTiles(enemy, tile) {
    const tiles = [];
    const costMod = getTerrainCostReduction(enemy, this.gameData?.skills);
    for (const [dc, dr] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ]) {
      const col = tile.col + dc;
      const row = tile.row + dr;
      if (this.grid.cols !== undefined && (col < 0 || col >= this.grid.cols)) continue;
      if (this.grid.rows !== undefined && (row < 0 || row >= this.grid.rows)) continue;
      if (this.grid.getMoveCost(col, row, enemy.moveType, costMod) === Infinity) continue;
      tiles.push({ col, row });
    }
    return tiles;
  }

  _findPathAwareChaseTile(enemy, target, candidates, unitPositions, moveRange = null) {
    const candidateSet = new Set(candidates.map((t) => `${t.col},${t.row}`));
    const approachTiles = this._getApproachTilesForTarget(enemy, target);
    if (approachTiles.length === 0) return null;

    let bestPath = null;
    for (const tile of approachTiles) {
      // Only a strictly shorter path replaces the best, and no path to the tile can be
      // shorter than this bound (pathNodeLowerBound): skipping it changes nothing.
      if (bestPath && pathNodeLowerBound(enemy, tile) >= bestPath.length) continue;
      const path = this._findPathWithIceFallback(
        enemy,
        tile.col,
        tile.row,
        unitPositions,
        moveRange,
      );
      if (!path || path.length < 2) continue;
      if (!bestPath || path.length < bestPath.length) bestPath = path;
    }
    if (!bestPath) return null;

    // Choose the farthest reachable node on the best long-path approach.
    for (let i = bestPath.length - 1; i >= 1; i--) {
      const node = bestPath[i];
      if (candidateSet.has(`${node.col},${node.row}`)) return node;
    }

    return null;
  }

  _getApproachTilesForTarget(enemy, target) {
    if (!enemy.weapon || typeof this.grid.getAttackRange !== 'function') {
      return [{ col: target.col, row: target.row }];
    }

    const tiles = this.grid.getAttackRange(target.col, target.row, enemy.weapon) || [];
    const passable = [];
    for (const tile of tiles) {
      const costMod = getTerrainCostReduction(enemy, this.gameData?.skills);
      if (this.grid.getMoveCost(tile.col, tile.row, enemy.moveType, costMod) === Infinity) continue;
      passable.push(tile);
    }
    return passable;
  }

  /**
   * The recovery move: toward whichever target (nearest first, ties in the given order)
   * has the shortest path, by node count, to a tile within 2 of it (the first such tile
   * in diamond order), stopping on that path's farthest tile this turn can reach.
   *
   * Branch and bound, exactly the exhaustive search's answer: a best path is replaced
   * only by a strictly shorter one, both within a target and across targets, so a tile
   * whose lower bound (pathNodeLowerBound) already reaches the shorter of the two can
   * never be chosen and is not pathed. A target the bound prunes this way loses at most
   * paths that could not have beaten `best` anyway, so what it reports changes nothing.
   * Paths are memoised per tile: the diamonds of neighbouring targets overlap, and
   * nothing a path depends on changes within one decision.
   */
  _findRecoveryFallbackTile(enemy, targets, candidates, unitPositions, moveRange = null) {
    if (!targets || targets.length === 0) return null;
    const sortedTargets = [...targets].sort(
      (a, b) =>
        gridDistance(enemy.col, enemy.row, a.col, a.row) -
        gridDistance(enemy.col, enemy.row, b.col, b.row),
    );
    const candidateSet = new Set(candidates.map((t) => `${t.col},${t.row}`));
    const paths = new Map();
    const pathTo = (tile) => {
      const key = `${tile.col},${tile.row}`;
      if (!paths.has(key)) {
        paths.set(
          key,
          this._findPathWithIceFallback(enemy, tile.col, tile.row, unitPositions, moveRange),
        );
      }
      return paths.get(key);
    };

    let best = null;
    for (const target of sortedTargets) {
      let path = null;
      for (const tile of this._getRecoveryTilesForTarget(enemy, target)) {
        const lowerBound = pathNodeLowerBound(enemy, tile);
        if (path && lowerBound >= path.length) continue;
        if (best && lowerBound >= best.pathLength) continue;
        const tilePath = pathTo(tile);
        if (!tilePath || tilePath.length < 2) continue;
        if (!path || tilePath.length < path.length) path = tilePath;
      }
      if (!path || path.length < 2) continue;

      let chosenTile = null;
      for (let i = path.length - 1; i >= 1; i--) {
        const node = path[i];
        if (candidateSet.has(`${node.col},${node.row}`)) {
          chosenTile = node;
          break;
        }
      }
      if (!chosenTile) continue;

      if (!best || path.length < best.pathLength) {
        best = { tile: chosenTile, target, pathLength: path.length };
      }
    }
    return best;
  }

  _getRecoveryTilesForTarget(enemy, target) {
    const tiles = [];
    const maxRadius = 2;
    for (let dr = -maxRadius; dr <= maxRadius; dr++) {
      for (let dc = -maxRadius; dc <= maxRadius; dc++) {
        if (Math.abs(dr) + Math.abs(dc) > maxRadius) continue;
        const col = target.col + dc;
        const row = target.row + dr;
        if (this.grid.cols !== undefined && (col < 0 || col >= this.grid.cols)) continue;
        if (this.grid.rows !== undefined && (row < 0 || row >= this.grid.rows)) continue;
        const costMod = getTerrainCostReduction(enemy, this.gameData?.skills);
        if (this.grid.getMoveCost(col, row, enemy.moveType, costMod) === Infinity) continue;
        tiles.push({ col, row });
      }
    }
    return tiles;
  }

  _finalizeDecision(enemy, decision) {
    if (decision?.reason === 'no_reachable_move') {
      enemy._aiNoMoveStreak = (enemy._aiNoMoveStreak || 0) + 1;
      decision.detail = { ...(decision.detail || {}), noMoveStreak: enemy._aiNoMoveStreak };
    } else {
      enemy._aiNoMoveStreak = 0;
    }
    return decision;
  }

  /** True when this foe goes for the commander first in this enemy phase (Standard of the Sun). */
  _goesForCommander(enemy) {
    return (
      this.commanderPriority &&
      commanderPriorityRoll(this.commanderPrioritySeed, this.phaseTurn, enemy)
    );
  }

  /** True when `target` is the army's living commander and this foe goes for it first. */
  _isPriorityCommander(target, enemy) {
    return (
      this.commanderPriority &&
      target?.isCommander === true &&
      target.faction === 'player' &&
      (Number(target.currentHP) || 0) > 0 &&
      this._goesForCommander(enemy)
    );
  }

  _findPriorityTarget(enemy, playerUnits, forceLowestHpTargeting = false) {
    // Standard of the Sun's cost: with no one in reach, a foe that goes for the commander
    // closes on the commander.
    if (!forceLowestHpTargeting && this.commanderPriority) {
      const commander = (playerUnits || []).find((p) => this._isPriorityCommander(p, enemy));
      if (commander) return commander;
    }
    if (forceLowestHpTargeting) {
      let lowest = null;
      for (const p of playerUnits) {
        if (!lowest || (p.currentHP || 0) < (lowest.currentHP || 0)) lowest = p;
      }
      return lowest;
    }

    if (this.aggressiveMode) {
      const fortIdx = getTerrainIndexByName(this.gameData?.terrain, 'Fort');
      const throneIdx = getTerrainIndexByName(this.gameData?.terrain, 'Throne');
      const rank = (unit) => {
        const terrainIdx = this.grid?.mapLayout?.[unit.row]?.[unit.col];
        if (terrainIdx === fortIdx || terrainIdx === throneIdx) return 0;
        if (unit.weapon?.type === 'Staff') return 1;
        return 2;
      };

      const sorted = [...playerUnits].sort((a, b) => {
        const r = rank(a) - rank(b);
        if (r !== 0) return r;
        return (
          gridDistance(enemy.col, enemy.row, a.col, a.row) -
          gridDistance(enemy.col, enemy.row, b.col, b.row)
        );
      });
      return sorted[0] || null;
    }

    let nearest = null;
    let minDist = Infinity;
    for (const p of playerUnits) {
      const dist = gridDistance(enemy.col, enemy.row, p.col, p.row);
      if (dist < minDist) {
        minDist = dist;
        nearest = p;
      }
    }
    return nearest;
  }

  _buildPath(enemy, destTile, unitPositions, moveRange = null) {
    if (destTile.col === enemy.col && destTile.row === enemy.row) return null;
    return this._findPathWithIceFallback(
      enemy,
      destTile.col,
      destTile.row,
      unitPositions,
      moveRange,
      // Hot path: one call per stoppable tile in the enemy's move range. The goal
      // is always inside moveRange here, so reconstruct-from-Dijkstra is exact and
      // skips the full A* + ice-validation pass. Only _buildPath opts in — the
      // chase helpers below rely on A*'s specific path shape for "farthest node on
      // path" selection, so they keep the original A*-first order (behavior-freeze).
      true,
    );
  }

  /**
   * Shared helper: try A* first, then fall back to Dijkstra ice-aware reconstruction.
   * Used by _buildPath, _findPathAwareChaseTile, and _findRecoveryFallbackTile.
   */
  _findPathWithIceFallback(
    enemy,
    goalCol,
    goalRow,
    unitPositions,
    moveRange = null,
    preferReconstruct = false,
  ) {
    const costMod = getTerrainCostReduction(enemy, this.gameData?.skills);
    const goalKey = `${goalCol},${goalRow}`;

    // Reconstruct-first: when a covering Dijkstra range is provided and the goal
    // lies inside it, the range's parent chain already encodes the optimal,
    // ice-correct path (the range itself was computed ice-aware). Reconstruct it
    // directly in O(path length) and skip the full A* + ice-validation pass. Only
    // opted into by _buildPath — the reconstructed route and A* optimize different
    // cost models (Dijkstra range charges ice entry once and slides free; A* treats
    // ice as normal walk cost), so the visible route can differ categorically (e.g.
    // sliding across ice vs walking around it). Only the landing tile is guaranteed
    // identical between the two, and every game-state consumer (movement resolution,
    // occupancy checks) relies only on the landing tile. Callers that consume path
    // shape itself (the chase helpers) leave this off to stay behavior-frozen.
    if (
      preferReconstruct &&
      moveRange &&
      typeof moveRange.has === 'function' &&
      moveRange.has(goalKey) &&
      typeof this.grid.reconstructIcePath === 'function'
    ) {
      const reconstructed = this.grid.reconstructIcePath(
        moveRange,
        enemy.col,
        enemy.row,
        goalCol,
        goalRow,
      );
      if (reconstructed) return reconstructed;
      // Reconstruction only returns null for a degenerate (start === goal) chain;
      // fall through to A* which handles that case identically.
    }

    const path = this.grid.findPath(
      enemy.col,
      enemy.row,
      goalCol,
      goalRow,
      enemy.moveType,
      unitPositions,
      enemy.faction,
      costMod,
    );

    if (path) {
      if (!this._pathCrossesIce(path, enemy.moveType)) {
        return path; // No ice — A* is trustworthy
      }
      // Validate ice-affected path via computeEffectivePath
      const occupiedTiles = new Set(unitPositions ? unitPositions.keys() : []);
      const effective = computeEffectivePath(
        path,
        this.grid.mapLayout,
        this.grid.terrainData,
        this.grid.cols,
        this.grid.rows,
        enemy.moveType,
        occupiedTiles,
        costMod,
      );
      const ep = effective?.effectivePath;
      if (
        ep?.length > 0 &&
        ep[ep.length - 1].col === goalCol &&
        ep[ep.length - 1].row === goalRow
      ) {
        return path; // Ice present but landing matches goal
      }
      // Ice diverted — fall through to Dijkstra
    }

    // A* failed or ice-diverted — try Dijkstra ice-aware reconstruction
    if (typeof this.grid.reconstructIcePath !== 'function') return null;
    const range =
      moveRange ||
      this.grid.getMovementRange(
        enemy.col,
        enemy.row,
        isRooted(enemy) ? 0 : enemy.mov || enemy.stats?.MOV || 5,
        enemy.moveType,
        unitPositions,
        enemy.faction,
        costMod,
      );
    const key = `${goalCol},${goalRow}`;
    if (!range.has(key)) return null;
    return this.grid.reconstructIcePath(range, enemy.col, enemy.row, goalCol, goalRow);
  }

  /** Check if any step in a path crosses an ice tile. Flying units are immune. */
  _pathCrossesIce(path, moveType) {
    if (moveType === 'Flying') return false;
    if (!this.grid?.mapLayout || !this.grid?.terrainData) return false;
    for (let i = 1; i < path.length; i++) {
      const step = path[i];
      const terrainIdx = this.grid.mapLayout[step.row]?.[step.col];
      if (terrainIdx == null) continue;
      if (this.grid.terrainData[terrainIdx]?.name === 'Ice') return true;
    }
    return false;
  }

  /** What a heal decision would do on the board as it stands (null: nothing). No mutation. */
  healOutcome(healer, target, staff) {
    if (
      !staff ||
      !healer.inventory?.includes(staff) ||
      !isHealStaff(staff) ||
      !canEquip(healer, staff) ||
      isSilenced(healer) ||
      isSleeping(healer) ||
      healer.currentHP <= 0 ||
      target.currentHP <= 0 ||
      target._removing ||
      healer === target ||
      healer.faction !== target.faction ||
      getStaffRemainingUses(staff, healer) <= 0
    )
      return null;
    const range = getEffectiveStaffRange(staff, healer);
    const distance = combatDistance(healer, target);
    if (distance < range.min || distance > range.max || target.currentHP >= target.stats.HP)
      return null;
    return resolveHeal(staff, healer, target);
  }

  applyHealDecision(healer, target, staff) {
    const result = this.healOutcome(healer, target, staff);
    if (!result) return null;
    setUnitHP(target, result.targetHPAfter);
    spendStaffUse(staff);
    return result;
  }

  _terrainAt(tile) {
    return (
      this.grid.getTerrainAt?.(tile.col, tile.row) ||
      this.gameData?.terrain?.[this.grid?.mapLayout?.[tile.row]?.[tile.col]] ||
      null
    );
  }

  _scoreAttackTarget(enemy, target, forceLowestHpTargeting = false, landing = enemy) {
    let score;
    if (forceLowestHpTargeting) score = 1000 - (target.currentHP || 0);
    else {
      const attacker = { ...enemy, col: landing.col, row: landing.row };
      const forecast = getCombatForecast(
        attacker,
        enemy.weapon,
        target,
        target.weapon,
        combatDistance(attacker, target), // a big body's nearest tile, as the blow itself
        this._terrainAt(landing),
        this._terrainAt(target),
        { skillsData: this.gameData?.skills || [], imbuesData: this.gameData?.imbues },
      );
      const expected = (side) =>
        forecastStrikeGroups(side).reduce(
          (sum, g) => sum + Math.max(0, Number(g.damage) || 0) * hitProbability(g.hit) * g.count,
          0,
        );
      const dealt = expected(forecast.attacker);
      const taken = forecast.defender?.canCounter ? expected(forecast.defender) : 0;
      const hpFraction = Math.max(0, Math.min(1, enemy.currentHP / (enemy.stats?.HP || 1)));
      const kill = dealt >= target.currentHP && dealt > 0 ? 12 : 0;
      const woundedTie = Math.max(0, (target.stats?.HP || 0) - target.currentHP) * 0.01;
      score = dealt + kill - taken * (0.35 + 0.65 * (1 - hpFraction)) + woundedTie;
      const terrain = this._terrainAt(landing);
      score +=
        ((Number(terrain?.avoidBonus) || 0) * 0.002 + (Number(terrain?.defBonus) || 0) * 0.02) *
        (hpFraction < 0.5 ? 2 : 1);
    }
    // Merchant Caravan: enemies prioritize killing it (unconditional, not
    // gated behind aggressiveMode -- the caravan is the whole point of the
    // micro-objective as soon as it's on the field).
    if (target.isCaravan) score += 40;
    if (this._isPriorityCommander(target, enemy)) score += COMMANDER_PRIORITY_SCORE;
    if (this.aggressiveMode) {
      const terrainIdx = this.grid?.mapLayout?.[target.row]?.[target.col];
      const fortIdx = getTerrainIndexByName(this.gameData?.terrain, 'Fort');
      const throneIdx = getTerrainIndexByName(this.gameData?.terrain, 'Throne');
      if (terrainIdx === fortIdx || terrainIdx === throneIdx) score += 35;
      if (target.weapon?.type === 'Staff') score += 25;
    }
    return score;
  }

  _selectBestInRangeTarget(enemy, targets) {
    if (!enemy?.weapon || !Array.isArray(targets) || targets.length === 0) return null;
    if (!hasPerBattleUsesLeft(enemy.weapon, enemy)) return null;
    const forceLowestHpTargeting = this._hasAiOverride(enemy, 'target_lowest_hp');
    let best = null;
    let bestScore = -Infinity;

    for (const target of targets) {
      if (!target || target.currentHP <= 0 || target._removing) continue;
      const dist = gridDistance(enemy.col, enemy.row, target.col, target.row);
      if (!isInRange(enemy.weapon, dist)) continue;
      const score = this._scoreAttackTarget(enemy, target, forceLowestHpTargeting);
      if (score > bestScore) {
        bestScore = score;
        best = target;
      }
    }
    return best;
  }

  _predictFinalTileFromPath(enemy, tile, path, occupiedTiles) {
    if (!path || path.length < 2) {
      return { finalTile: { col: tile.col, row: tile.row } };
    }

    if (
      !Array.isArray(this.grid?.mapLayout) ||
      !Array.isArray(this.grid?.terrainData) ||
      !Number.isInteger(this.grid?.cols) ||
      !Number.isInteger(this.grid?.rows)
    ) {
      const fallback = path[path.length - 1];
      return { finalTile: { col: fallback.col, row: fallback.row } };
    }

    const costMod = getTerrainCostReduction(enemy, this.gameData?.skills);
    const effective = computeEffectivePath(
      path,
      this.grid.mapLayout,
      this.grid.terrainData,
      this.grid.cols,
      this.grid.rows,
      enemy.moveType,
      occupiedTiles,
      costMod,
    );
    const effectivePath = effective?.effectivePath;
    if (Array.isArray(effectivePath) && effectivePath.length > 0) {
      const dest = effectivePath[effectivePath.length - 1];
      return { finalTile: { col: dest.col, row: dest.row } };
    }

    const fallback = path[path.length - 1];
    return { finalTile: { col: fallback.col, row: fallback.row } };
  }

  _delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  _findAdjacentBreakableWall(enemy, unitPositions) {
    if (typeof this.grid.isTemporaryTerrainAt !== 'function') return null;
    const dirs = [
      { dc: 0, dr: -1 },
      { dc: 0, dr: 1 },
      { dc: -1, dr: 0 },
      { dc: 1, dr: 0 },
    ];
    for (const { dc, dr } of dirs) {
      const col = enemy.col + dc;
      const row = enemy.row + dr;
      if (col < 0 || row < 0 || col >= this.grid.cols || row >= this.grid.rows) continue;
      if (unitPositions?.has(`${col},${row}`)) continue;
      if (this.grid.isTemporaryTerrainAt(col, row)) {
        const terrain = this.grid.getTerrainAt(col, row);
        if (terrain?.name === 'Wall') return { col, row };
      }
    }
    return null;
  }

  /** Find a reachable tile adjacent to a breakable wall that brings us closer to target. */
  _findMoveToBreakableWall(enemy, target, candidates, unitPositions) {
    if (typeof this.grid.isTemporaryTerrainAt !== 'function') return null;

    let best = null;
    let minDist = Infinity;
    const dirs = [
      { dc: 0, dr: -1 },
      { dc: 0, dr: 1 },
      { dc: -1, dr: 0 },
      { dc: 1, dr: 0 },
    ];

    for (const tile of candidates) {
      for (const { dc, dr } of dirs) {
        const wc = tile.col + dc;
        const wr = tile.row + dr;
        if (wc < 0 || wr < 0 || wc >= this.grid.cols || wr >= this.grid.rows) continue;

        if (this.grid.isTemporaryTerrainAt(wc, wr)) {
          const terrain = this.grid.getTerrainAt(wc, wr);
          if (terrain?.name !== 'Wall') continue;

          // If this tile is adjacent to a wall, see how close the WALL is to the target
          const dist = gridDistance(wc, wr, target.col, target.row);
          if (dist < minDist) {
            minDist = dist;
            best = { tile, wall: { col: wc, row: wr } };
          }
        }
      }
    }
    return best;
  }

  _hasAiOverride(enemy, overrideName) {
    if (!enemy?.affixes?.length) return false;
    const affixList = this.gameData?.affixes?.affixes;
    if (!Array.isArray(affixList)) return false;
    for (const id of enemy.affixes) {
      const affix = affixList.find((a) => a.id === id);
      if (affix?.aiOverride === overrideName) return true;
    }
    return false;
  }
}
