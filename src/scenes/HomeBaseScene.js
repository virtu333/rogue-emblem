import { UI_PALETTE, applyTextResolution } from '../utils/uiStyles.js';
import { startDeferredAssetWarmup } from '../utils/assetWarmup.js';
import { routeMobileAction } from '../utils/overlayStack.js';
import { MobileHomeBase } from '../ui/MobileHomeBase.js';
import { upgradeEffectAtLevel, upgradeMaxedAt } from '../engine/RepeatableUpgrades.js';
import { callLimitFor } from '../engine/RememberedNames.js';
// HomeBaseScene — owns meta-progression, transitions and upgrade copy; MobileHomeBase and
// MobileUpgradeMenu (src/ui) draw it.

import Phaser from 'phaser';
import { resolveStartingLordDefs } from '../engine/Commander.js';
import { homeBaseMusic } from '../utils/musicConfig.js';
import {
  DOUBLE_ATTACK_SPD_THRESHOLD,
  MAX_STARTING_SKILLS,
  STARTING_ACCESSORY_TIERS,
  startingStaffNames,
} from '../utils/constants.js';
import { showImportantHint, showMinorHint } from '../ui/HintDisplay.js';
import { transitionToScene, TRANSITION_REASONS } from '../utils/SceneRouter.js';
import {
  BEGIN_RUN_CANCELLED,
  routeForBeginRun,
  PROLOGUE_ROUTES,
} from '../engine/PrologueRouting.js';
import {
  skipPrologueToFirstRun,
  startFirstRunFastPath,
  startPrologueRun,
} from '../utils/firstRunFastPath.js';
import { PROLOGUE_HOME_BASE_NOTE, PROLOGUE_LOST } from '../data/prologueContent.js';
import { ensureAudioUnlocked } from '../utils/audioUnlock.js';
import {
  retryPendingEndRunPayout,
  baseVisionChargesFor,
  legendaryLordChanceFor,
} from '../engine/RunManager.js';
import { deleteRunSave } from '../cloud/CloudSync.js';
import { withCommas } from '../utils/numberText.js';

const PAYOUT_OWED_NOTE =
  "Your last run's rewards couldn't be saved yet, and a new run would erase them. Free some storage on this device, then try again.";

const EXTRA_STARTER_TIER_LABELS = {
  1: 'Archer',
  2: 'Archer/Knight',
  3: 'Archer/Knight/Cavalier',
  4: 'Archer/Knight/Cavalier/Paladin',
};
const LOOT_CATEGORY_LABELS = {
  weapon: 'Weapons',
  healing: 'Healing',
  statBooster: 'Stat Booster',
  promotion: 'Promotion',
  skillScroll: 'Skill Scroll',
  weaponArtScroll: 'Weapon Art',
  legendaryWeapon: 'Legendary',
  accessory: 'Accessory',
  forge: 'Forge',
  gold: 'Gold',
};

const STAT_GAMEPLAY_HINTS = {
  HP: 'Hit Points are the damage a unit can take.',
  STR: 'Strength adds to physical attack damage.',
  MAG: 'Magic adds to magical damage and healing.',
  SKL: 'Skill improves hit rate, crit chance and how often skills fire.',
  // Doubling runs on Atk Spd (SPD less weapon weight past STR / 5), as Combat.canDouble does.
  SPD: `Speed improves avoid and Atk Spd. Strike twice when Atk Spd beats the foe's by ${DOUBLE_ATTACK_SPD_THRESHOLD}; heavy weapons lower it.`,
  DEF: 'Defense reduces physical damage taken.',
  RES: 'Resistance reduces magical damage taken.',
  LCK: 'Luck adds a little hit and avoid, and lowers enemy crit.',
};
const GROWTH_HINT = 'A growth is the chance to gain +1 at each level-up.';
const FLAT_HINT_RECRUIT = 'Recruits start with this bonus at recruitment.';
const FLAT_HINT_LORD = 'Lords begin each run with this bonus.';

function beginSceneLifecycle(scene) {
  const nextGeneration =
    (Number.isInteger(scene?._sceneLifecycleGeneration) ? scene._sceneLifecycleGeneration : 0) + 1;
  scene._sceneLifecycleGeneration = nextGeneration;
  scene._sceneShuttingDown = false;
  scene._sceneShutdownCleanedUp = false;
  scene._sceneTimers = new Set();
  return nextGeneration;
}

function isSceneLifecycleActive(scene, generation = scene?._sceneLifecycleGeneration) {
  if (!scene || scene._sceneShuttingDown) return false;
  const currentGeneration = Number.isInteger(scene._sceneLifecycleGeneration)
    ? scene._sceneLifecycleGeneration
    : null;
  if (
    Number.isInteger(generation) &&
    Number.isInteger(currentGeneration) &&
    generation !== currentGeneration
  ) {
    return false;
  }
  return scene.sys?.isActive?.() !== false;
}

function trackSceneTimer(scene, timer) {
  if (!timer) return null;
  if (!scene._sceneTimers || typeof scene._sceneTimers.add !== 'function') {
    scene._sceneTimers = new Set();
  }
  scene._sceneTimers.add(timer);
  return timer;
}

function clearTrackedSceneTimer(scene, timer) {
  if (!timer) return;
  if (scene?._sceneTimers && typeof scene._sceneTimers.delete === 'function') {
    scene._sceneTimers.delete(timer);
  }
  try {
    timer.remove?.();
  } catch (_) {}
}

function clearAllSceneTimers(scene) {
  if (!scene?._sceneTimers || typeof scene._sceneTimers.values !== 'function') return;
  for (const timer of Array.from(scene._sceneTimers.values())) {
    clearTrackedSceneTimer(scene, timer);
  }
}

export class HomeBaseScene extends Phaser.Scene {
  constructor() {
    super('HomeBase');
  }

  init(data) {
    this.gameData = data.gameData;
    this.isTransitioning = false;
    this._corruptRunDetected = data.corruptRunDetected || false;
  }

  create() {
    beginSceneLifecycle(this);

    const audio = this.registry.get('audio');
    if (audio) audio.playMusic(homeBaseMusic(this.registry.get('meta')), this);
    // Picks up the deferred assets if the title was left before they had loaded.
    startDeferredAssetWarmup(this, { resumeOnly: true });

    if (this._corruptRunDetected) {
      showMinorHint(this, 'Save data could not be loaded. Starting fresh for this slot.');
    }

    this.events.once('shutdown', () => HomeBaseScene.prototype._onSceneShutdown.call(this));

    this.meta = this.registry.get('meta');
    // A finished run whose rewards could not be written is kept; credit it
    // before anything here can start a new run over its save.
    this._retryOwedPayout();

    const flags = this.registry.get('startupFlags');
    this.isMobileInput = Boolean(flags?.isMobile);
    if (this.isMobileInput) {
      const ge = this.game?.events;
      if (ge) {
        this._mobileHandlers = {
          cancel: () => this.requestCancel({ allowExit: false }),
          menu: () => this.requestCancel({ allowExit: true }),
        };
        for (const [action, handler] of Object.entries(this._mobileHandlers)) {
          const routed = () => routeMobileAction(this, action, handler);
          this._mobileHandlers[action] = routed;
          ge.on(`mobile:${action}`, routed);
        }
        ge.emit('mobile:setContext', { context: 'homebase' });
      }
    }

    this.mobileHome = new MobileHomeBase(this);
  }

  _onSceneShutdown() {
    this.mobileHome?.destroy();
    this.mobileHome = null;
    this.mobileUpgrades?.destroy();
    this.mobileUpgrades = null;
    if (this._sceneShutdownCleanedUp) return;
    this._sceneShutdownCleanedUp = true;
    this._sceneShuttingDown = true;
    this.isTransitioning = false;

    clearAllSceneTimers(this);
    this._transientMessageTimer = null;

    if (this.transientMessage) {
      this.transientMessage.destroy();
      this.transientMessage = null;
    }

    if (this.isMobileInput) {
      const ge = this.game?.events;
      if (ge && this._mobileHandlers) {
        for (const [action, handler] of Object.entries(this._mobileHandlers)) {
          ge.off(`mobile:${action}`, handler);
        }
      }
      if (ge) ge.emit('mobile:setContext', { context: 'none', resetStack: true });
      this._mobileHandlers = null;
    }

    const audio = this.registry.get('audio');
    if (audio) audio.releaseMusic(this, 0);
  }

  /** The first visit after the prologue says what its grant is for (once per slot). */
  _prologueGrantNote(hints) {
    if (!hints || this.registry.get('meta')?.getPrologueState?.() !== 'complete') return null;
    return hints.shouldShow('homebase_prologue_grant') ? PROLOGUE_HOME_BASE_NOTE : null;
  }

  /** The upgrades menu closed or changed something: draw the home base again. */
  drawUI() {
    this.mobileHome?.render();
  }

  _formatEffectValue(effect) {
    if (effect.recruitGrowth !== undefined || effect.lordGrowth !== undefined)
      return `+${effect.growthValue}%`;
    if (effect.stat !== undefined || effect.lordStat !== undefined) return `+${effect.value}`;
    if (effect.goldBonus !== undefined) return `+${withCommas(effect.goldBonus)} G`;
    if (effect.battleGoldMultiplier !== undefined)
      return `+${Math.round(effect.battleGoldMultiplier * 100)}%`;
    if (effect.extraVulnerary !== undefined) return `+${effect.extraVulnerary}`;
    if (effect.vulneraryUses !== undefined) return `${effect.vulneraryUses} uses`;
    if (effect.rewardRerolls !== undefined)
      return `${effect.rewardRerolls} ${effect.rewardRerolls === 1 ? 'reroll' : 'rerolls'} per run`;
    if (effect.lootWeaponQualityBonus !== undefined) return `+${effect.lootWeaponQualityBonus}%`;
    if (effect.lootWeaponWeightBonus !== undefined) return `+${effect.lootWeaponWeightBonus}%`;
    if (effect.lootCategoryWeightBonuses !== undefined) {
      const display = this._formatLootCategoryBonuses(effect.lootCategoryWeightBonuses);
      if (display) return display;
    }
    if (effect.lordRecruitChanceBonus !== undefined)
      return `+${Math.round(effect.lordRecruitChanceBonus * 100)}%`;
    if (effect.recruitPromotionChanceBonus !== undefined)
      return `+${Math.round(effect.recruitPromotionChanceBonus * 100)}%`;
    if (effect.caravanChanceBonus !== undefined)
      return `+${Math.round(effect.caravanChanceBonus * 100)}%`;
    if (effect.legendaryLordChanceBonus !== undefined)
      return `${Math.round(legendaryLordChanceFor(effect.legendaryLordChanceBonus) * 100)}% chance`;
    if (effect.visionChargesBonus !== undefined) {
      // The bonus is the run's total (tiers and chained upgrades replace, never
      // add), so name the charges a run starts with, as the battle counts them.
      const charges = baseVisionChargesFor(effect.visionChargesBonus);
      return `Start with ${charges} ${charges === 1 ? 'Vision' : 'Visions'}`;
    }
    if (effect.deployBonus !== undefined) return `+${effect.deployBonus}`;
    if (effect.recruitStartingVulnerary !== undefined) return `+${effect.recruitStartingVulnerary}`;
    if (effect.extraStartingUnitTier !== undefined)
      return (
        EXTRA_STARTER_TIER_LABELS[effect.extraStartingUnitTier] ||
        `Tier ${effect.extraStartingUnitTier}`
      );
    if (effect.lethalArmoryTier !== undefined) return `Tier ${effect.lethalArmoryTier}`;
    if (effect.recruitWeaponForge !== undefined) return `+${effect.recruitWeaponForge}`;
    if (effect.recruitStartingAccessory !== undefined) return 'Enabled';
    if (effect.recruitXpBonus !== undefined) return `+${Math.round(effect.recruitXpBonus * 100)}%`;
    if (effect.markChance !== undefined) return `1 in ${Math.round(1 / effect.markChance)}`;
    if (effect.calledNamesBonus !== undefined)
      return `${callLimitFor(effect.calledNamesBonus)} names`;
    if (effect.startingWeaponForge !== undefined) return `+${effect.startingWeaponForge}`;
    if (effect.deadlyArsenalTier !== undefined) return `Tier ${effect.deadlyArsenalTier}`;
    if (effect.deadlyArsenal !== undefined) return 'Tier 2';
    if (effect.recruitRandomSkill) return '+1 random combat skill';
    if (effect.startingAccessoryTier !== undefined)
      return (
        STARTING_ACCESSORY_TIERS[effect.startingAccessoryTier] ||
        `Tier ${effect.startingAccessoryTier}`
      );
    if (effect.startingStaffTier !== undefined)
      return startingStaffNames(effect.startingStaffTier).join(' + ');
    if (effect.startingReclassSeal !== undefined)
      return `+${effect.startingReclassSeal} Infantry Seal`;
    if (effect.ironArms !== undefined || effect.steelArms !== undefined) return 'Enabled';
    if (effect.artAdept !== undefined) return `+${effect.artAdept} art`;
    if (effect.extraSkillSlot !== undefined)
      return `${Math.min(1 + effect.extraSkillSlot, MAX_STARTING_SKILLS)} skill slots`;
    if (effect.commanderChoiceTier !== undefined)
      return effect.commanderChoiceTier >= 2 ? 'Choose both lords' : 'Choose commander';
    if (effect.unlockSkill !== undefined) return 'Unlocked';
    if (effect.masterOfArms) return 'Enabled';
    if (effect.thirdLordMode !== undefined) {
      const labels = {
        random: 'Random lord',
        pick3: 'Pick 1 of 3',
        pick3_reroll: 'Pick 1 of 3, with a reroll',
        pick_all: 'Pick any lord',
      };
      return labels[effect.thirdLordMode] || 'Enabled';
    }
    // Unknown effect: _getValueTexts names the tier instead of a placeholder.
    return null;
  }

  _getValueTexts(upgrade, level) {
    // A repeatable upgrade's tiers past its list continue it (RepeatableUpgrades.js).
    const format = (tier) =>
      this._formatEffectValue(upgradeEffectAtLevel(upgrade, tier) || {}) || `Tier ${tier}`;
    const current = level > 0 ? format(level) : null;
    const next = !upgradeMaxedAt(upgrade, level) ? format(level + 1) : null;
    return { current, next };
  }

  _getActionDesc(upgrade) {
    const effect = upgrade?.effects ? upgrade.effects[0] : upgrade || {};
    const weaponArtUnlockText = this._getWeaponArtUnlockText(effect);
    if (effect.recruitGrowth !== undefined) return `${effect.recruitGrowth} growth rate`;
    if (effect.lordGrowth !== undefined) return `${effect.lordGrowth} growth rate`;
    if (effect.stat !== undefined) return `Base ${effect.stat}`;
    if (effect.lordStat !== undefined) return `Base ${effect.lordStat}`;
    if (effect.goldBonus !== undefined) return 'Starting gold bonus';
    if (effect.battleGoldMultiplier !== undefined) return 'Battle gold bonus';
    if (effect.extraVulnerary !== undefined) return 'Starting Poultice';
    if (effect.vulneraryUses !== undefined) return 'Uses per Poultice';
    if (effect.rewardRerolls !== undefined) return 'Reroll battle loot or a level-up';
    if (effect.lootWeaponQualityBonus !== undefined) return 'Higher chance for upgraded weapons';
    if (effect.lootWeaponWeightBonus !== undefined) return 'Higher chance for upgraded weapons';
    if (effect.lordRecruitChanceBonus !== undefined) return 'Lord recruit probability';
    if (effect.recruitPromotionChanceBonus !== undefined) return 'Recruit promotion probability';
    if (effect.deployBonus !== undefined) return 'Deploy slots';
    if (effect.recruitStartingVulnerary !== undefined) return 'Recruits start with Poultice';
    if (effect.extraStartingUnitTier !== undefined) return 'Extra random starting unit class pool';
    if (effect.lethalArmoryTier !== undefined) return 'Recruits can gain extra weapons';
    if (effect.recruitWeaponForge !== undefined) return 'Recruits join with forged weapons';
    if (effect.recruitStartingAccessory !== undefined) return 'Recruits join with a stat accessory';
    if (effect.recruitXpBonus !== undefined) return 'Combat XP bonus for non-lord units';
    if (effect.markChance !== undefined) return 'Recruits that bear a Mark (base 1 in 10)';
    if (effect.calledNamesBonus !== undefined) return 'Remembered recruits called back each run';
    if (effect.startingWeaponForge !== undefined) return 'Forge starting weapons';
    if (effect.deadlyArsenalTier !== undefined || effect.deadlyArsenal !== undefined)
      return "Commander's starting weapon upgrades";
    if (effect.ironArms !== undefined) return 'Iron weapons can spawn with arts';
    if (effect.steelArms !== undefined) return 'Steel weapons can spawn with arts';
    if (effect.artAdept !== undefined) return 'Extra art on a lord starting weapon';
    if (effect.masterOfArms) return 'Recruits equipped for all proficiencies';
    if (effect.recruitRandomSkill) return 'Recruit starts with 1 random combat skill';
    if (effect.startingAccessoryTier !== undefined) return 'Starting accessory for your commander';
    if (effect.startingStaffTier !== undefined) {
      const selection = this._getHealedLordSelection();
      const seraSelected =
        !selection.commander || selection.commander === 'Sera' || selection.partner === 'Sera';
      return seraSelected
        ? "Sera's second staff"
        : "Sera's second staff (inactive: Sera not selected)";
    }
    if (effect.commanderChoiceTier !== undefined) return 'Choose your starting lords (Skills tab)';
    if (weaponArtUnlockText) return weaponArtUnlockText;
    return upgrade.description;
  }

  _getWeaponArtUnlockText(effect = {}) {
    const ids = new Set();
    const pushId = (value) => {
      if (!value) return;
      const id = String(value).trim();
      if (id) ids.add(id);
    };

    pushId(effect.unlockWeaponArt);
    if (Array.isArray(effect.unlockWeaponArts)) {
      for (const id of effect.unlockWeaponArts) pushId(id);
    }
    const hasBundleUnlock =
      effect.unlockWeaponArtsByWeaponType !== undefined &&
      effect.unlockWeaponArtsByWeaponType !== null;

    if (hasBundleUnlock && ids.size > 0) return `Unlocks ${ids.size}+ weapon arts`;
    if (hasBundleUnlock) return 'Unlocks weapon-art bundles';
    if (ids.size === 1) return 'Unlocks 1 weapon art';
    if (ids.size > 1) return `Unlocks ${ids.size} weapon arts`;
    return null;
  }

  _getUpgradeTooltipLines(upgrade) {
    if (!upgrade) return [];
    const effect = upgrade.effects?.[0];
    if (!effect) return upgrade.description ? [upgrade.description] : [];

    // Growth upgrades
    const statKey = effect.recruitGrowth || effect.lordGrowth;
    if (statKey) {
      const lines = [upgrade.name];
      const hint = STAT_GAMEPLAY_HINTS[statKey];
      lines.push(hint || upgrade.description || `${statKey} stat`);
      lines.push(GROWTH_HINT);
      return lines;
    }

    // Flat stat upgrades
    const flatKey = effect.stat || effect.lordStat;
    if (flatKey) {
      const lines = [upgrade.name];
      const hint = STAT_GAMEPLAY_HINTS[flatKey];
      lines.push(hint || upgrade.description || `${flatKey} stat`);
      lines.push(effect.lordStat ? FLAT_HINT_LORD : FLAT_HINT_RECRUIT);
      return lines;
    }

    // Named upgrades — show name + description
    if (upgrade.name && upgrade.description) {
      return [upgrade.name, upgrade.description];
    }

    return upgrade.description ? [upgrade.description] : [];
  }

  _formatLootCategoryBonuses(weightBonuses) {
    if (!weightBonuses || typeof weightBonuses !== 'object') return null;
    const SHORT_LABELS = {
      skillScroll: 'Scroll',
      weaponArtScroll: 'W.Art',
      accessory: 'Accessory',
      weapon: 'Weapon',
      forge: 'Forge',
      legendaryWeapon: 'Legendary',
    };
    const entries = Object.entries(weightBonuses)
      .filter(([, value]) => Number(value) > 0)
      .map(([key]) => `+${SHORT_LABELS[key] || LOOT_CATEGORY_LABELS[key] || key}`);
    return entries.length > 0 ? entries.join(', ') : null;
  }

  /**
   * Saved selection healed against lords.json — a stale/corrupted name in a
   * meta save must display the pair the run will actually start with.
   */
  _getHealedLordSelection() {
    const [cmdDef, partnerDef] = resolveStartingLordDefs(
      { startingLords: this.meta?.getLordSelection?.() },
      this.gameData?.lords,
    );
    return { commander: cmdDef?.name, partner: partnerDef?.name };
  }

  /** Credit a finished run whose rewards could not be written: 'none', 'paid' or 'owed'. */
  _retryOwedPayout() {
    const cloud = this.registry.get('cloud');
    return retryPendingEndRunPayout(
      this.gameData,
      this.registry.get('meta'),
      this.registry.get('activeSlot'),
      {
        onClear: cloud
          ? (resolvedSlot, abandonedRun) => deleteRunSave(cloud.userId, resolvedSlot, abandonedRun)
          : null,
      },
    );
  }

  /**
   * Begin Run's road (PrologueRouting.routeForBeginRun): a completed prologue's first
   * real run takes the first-run fast path (First Light, no blessing); every other
   * run goes to Difficulty Select. Resolves the transition result; callers wrap it
   * in runTransition. Rewards still owed from the last run come first: the new run would
   * be saved over the only record of them.
   */
  async startRunFromHomeBase() {
    if (this._retryOwedPayout() === 'owed') {
      await showImportantHint(this, PAYOUT_OWED_NOTE);
      return BEGIN_RUN_CANCELLED;
    }
    const meta = this.registry.get('meta');
    const route = routeForBeginRun(meta, { hasPrologue: Boolean(this.gameData?.prologue?.route) });
    if (route === PROLOGUE_ROUTES.OFFER) return this.offerLostPrologue();
    if (route === PROLOGUE_ROUTES.FAST_PATH) {
      return startFirstRunFastPath(this, {
        gameData: this.gameData,
        slot: this.registry.get('activeSlot'),
      });
    }
    // A tap inside the router's post-start cooldown (Home Base is barely open) retries
    // instead of failing, as the phone's Begin Run always did.
    return transitionToScene(
      this,
      'DifficultySelect',
      { gameData: this.gameData },
      { reason: TRANSITION_REASONS.BEGIN_RUN, retryBlocked: true },
    );
  }

  /**
   * The prologue's run save was lost (its state left 'in_progress'): restart it from
   * P1 in this slot, or skip to the first run (state 'skipped', the fast path, no
   * grant). Back resolves BEGIN_RUN_CANCELLED and leaves Home Base as it was.
   */
  async offerLostPrologue() {
    const opts = { gameData: this.gameData, slot: this.registry.get('activeSlot') };
    const choice = await showImportantHint(this, PROLOGUE_LOST.body, {
      actions: [
        { label: PROLOGUE_LOST.back, value: 'back' },
        { label: PROLOGUE_LOST.restart, value: 'restart', primary: true },
        { label: PROLOGUE_LOST.skip, value: 'skip' },
      ],
    });
    if (choice === 'restart') return startPrologueRun(this, opts);
    if (choice === 'skip') return skipPrologueToFirstRun(this, opts);
    return BEGIN_RUN_CANCELLED;
  }

  async runTransition(action) {
    const lifecycleGeneration = this._sceneLifecycleGeneration;
    if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
    if (this.isTransitioning) return false;
    this.isTransitioning = true;
    if (this.input) this.input.enabled = false;
    try {
      await ensureAudioUnlocked(this);
      if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
      const transitioned = await action();
      if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
      if (transitioned === BEGIN_RUN_CANCELLED) {
        // The player stepped back from a choice: nothing to report.
        this.isTransitioning = false;
        if (this.input) this.input.enabled = true;
        return BEGIN_RUN_CANCELLED;
      }
      if (transitioned) {
        const audio = this.registry.get('audio');
        if (audio) audio.playSFX('sfx_confirm');
        return true;
      }
      this.isTransitioning = false;
      if (this.input) this.input.enabled = true;
      this.showTransientMessage('Could not start transition. Try again.', UI_PALETTE.bad);
      const audio = this.registry.get('audio');
      if (audio) audio.playSFX('sfx_cancel');
      return false;
    } catch (err) {
      if (!isSceneLifecycleActive(this, lifecycleGeneration)) return false;
      console.error('[HomeBaseScene] transition failed:', err);
      this.isTransitioning = false;
      if (this.input) this.input.enabled = true;
      const msg = (err?.message || '').includes('dynamically imported module')
        ? 'Update detected. Refresh page to continue.'
        : 'Transition failed. Please try again.';
      this.showTransientMessage(msg, UI_PALETTE.bad);
      const audio = this.registry.get('audio');
      if (audio) audio.playSFX('sfx_cancel');
      return false;
    }
  }

  showTransientMessage(text, color = UI_PALETTE.bad) {
    if (this.transientMessage) this.transientMessage.destroy();
    clearTrackedSceneTimer(this, this._transientMessageTimer);
    this._transientMessageTimer = null;
    this.transientMessage = applyTextResolution(
      this.add.text(this.cameras.main.centerX, 414, text, {
        fontFamily: 'Arial',
        fontSize: '11px',
        color,
        backgroundColor: '#000000cc',
        padding: { x: 8, y: 4 },
      }),
    )
      .setOrigin(0.5)
      .setDepth(950);
    this._transientMessageTimer = trackSceneTimer(
      this,
      this.time?.delayedCall?.(2200, () => {
        this._transientMessageTimer = null;
        if (this.transientMessage) {
          this.transientMessage.destroy();
          this.transientMessage = null;
        }
      }),
    );
  }

  requestCancel({ allowExit = true } = {}) {
    if (this.mobileHome?.visible) {
      return this.mobileHome.back({ allowExit });
    }
    if (this.mobileUpgrades?.visible) {
      this.mobileUpgrades.back();
      return true;
    }
    return this._sceneShuttingDown === true;
  }
}
