import { RunSetupMenu } from '../ui/RunSetupMenu.js';
// BlessingSelectScene — Choose a shrine blessing before the run begins

import Phaser from 'phaser';
import { MUSIC } from '../utils/musicConfig.js';
import { RunManager, clearSavedRun } from '../engine/RunManager.js';
import { claimSlotForNewRun } from '../engine/RunSaveOwnership.js';
import { deleteRunSave } from '../cloud/CloudSync.js';
import { recordBlessingSelection } from '../utils/blessingAnalytics.js';
import { presentGiftReveal } from '../ui/GiftReveal.js';
import { giftRevealModel } from '../ui/giftRevealModel.js';
import { transitionToScene, TRANSITION_REASONS } from '../utils/SceneRouter.js';
import { devRoutesEnabled } from '../utils/devRoutes.js';
import {
  clearPendingRunSeed,
  readPendingRunSeed,
  writePendingRunSeed,
} from '../utils/pendingRunSeed.js';

// The seed of a run offered but not yet begun is kept for each slot (utils/pendingRunSeed.js:
// the slot's localStorage key, the registry when storage refuses): backing out of the shrine,
// opening another slot's shrine or reloading the page shows the same offer and gift, so neither
// can be re-rolled for free (docs/specs/blessings-v3.md §3.2). Cleared once the run begins.
export { PENDING_RUN_SEED_KEY } from '../utils/pendingRunSeed.js';

/** The save's run count (the pending seed is stale once it moves). */
const runsStartedOf = (registry) => registry?.get?.('meta')?.getRunsStarted?.() ?? 0;

/**
 * Dev routes only (`devRoutesEnabled`, as `?devScene=` is): `?runSeed=<n>` fixes the offered
 * run's seed, so a browser spec can pin what the shrine offers (a seed and its gift,
 * tests/e2e/start-gift.spec.js). Never read in a production build. `env` is injectable for tests.
 */
export function devRunSeedParam(search = globalThis.location?.search, env = import.meta.env) {
  if (!devRoutesEnabled(env)) return null;
  const raw = new URLSearchParams(search || '').get('runSeed');
  if (raw === null || raw.trim() === '') return null;
  const seed = Number(raw);
  return Number.isFinite(seed) ? seed : null;
}

export class BlessingSelectScene extends Phaser.Scene {
  constructor() {
    super('BlessingSelect');
  }

  init(data) {
    this.gameData = data.gameData;
    this.difficultyId = data.difficultyId || 'normal';
    this.noMetaUpgrades = data.noMetaUpgrades === true;
    this.ngPlusRun = data.ngPlusRun === true && !this.noMetaUpgrades;
    this.ngPlusPreference = data.ngPlusPreference !== false;
    // Omens (engine/Omens.js): the ranks the difficulty screen chose, or null.
    this.omens = data.omens && typeof data.omens === 'object' ? data.omens : null;
    this.isTransitioning = false;
    this._blessingCommitted = false;
    this._blessingRunSeed =
      devRunSeedParam() ??
      readPendingRunSeed(this.registry, { runsStarted: runsStartedOf(this.registry) });
    this._pendingBlessingSelection = null;
  }

  create() {
    const audio = this.registry.get('audio');
    if (audio) audio.playMusic(MUSIC.shrine, this);

    // The menu takes the keys while it holds the focus; these answer once the focus is off it.
    this._onKeyUp = () => this._navigate(-1);
    this._onKeyDown = () => this._navigate(1);
    this._onKeyEnter = () => this._confirm();
    this._onKeyEsc = () => this._back();

    this.events.once('shutdown', () => {
      const keyboard = this.input?.keyboard;
      if (keyboard?.off) {
        keyboard.off('keydown-UP', this._onKeyUp);
        keyboard.off('keydown-DOWN', this._onKeyDown);
        keyboard.off('keydown-ENTER', this._onKeyEnter);
        keyboard.off('keydown-ESC', this._onKeyEsc);
      }
      this._onKeyUp = null;
      this._onKeyDown = null;
      this._onKeyEnter = null;
      this._onKeyEsc = null;
      const audio = this.registry.get('audio');
      if (audio) audio.releaseMusic(this, 0);
    });

    BlessingSelectScene.prototype._rebuildRunManager.call(this);
    this.selectedIndex = 0;

    this.input.keyboard.on('keydown-UP', this._onKeyUp);
    this.input.keyboard.on('keydown-DOWN', this._onKeyDown);
    this.input.keyboard.on('keydown-ENTER', this._onKeyEnter);
    this.input.keyboard.on('keydown-ESC', this._onKeyEsc);

    this._draw();
  }

  _rebuildRunManager() {
    const meta = this.registry.get('meta');
    const metaEffects =
      !this.noMetaUpgrades && meta
        ? meta.getActiveEffects({
            weaponArtCatalog: this.gameData?.weaponArts?.arts || [],
          })
        : null;
    this.runManager = new RunManager(this.gameData, metaEffects);
    this.runManager.noMetaMode = this.noMetaUpgrades;
    this.runManager.startRun({
      difficultyId: this.difficultyId,
      applyBlessingsAtStart: false,
      runSeed: this._blessingRunSeed,
      // The gift with a catch is offered from the save's second run on (StartGifts.js). The
      // count only moves once a run begins, so backing out and returning offers the same gift.
      runsStarted: meta?.getRunsStarted?.() ?? 0,
      narrativeSeen: meta?.getNarrativeSeen?.() ?? null,
      // NG+: the veterans brought and the Barracks lords' kits (NgPlusRun.js).
      ngPlus: this.ngPlusRun ? (meta?.ngPlusRunStart?.(this.difficultyId) ?? null) : null,
      omens: this.omens,
      // Who was called from the remembered names, and where (CalledRecruits.js): an upgrade's
      // gift like the rest, so a run without Home Base upgrades has none.
      calledNames: this.noMetaUpgrades ? null : (meta?.calledNamesStart?.() ?? null),
    });
    if (!Number.isFinite(this._blessingRunSeed)) this._blessingRunSeed = this.runManager.runSeed;
    writePendingRunSeed(this.registry, this._blessingRunSeed, {
      runsStarted: runsStartedOf(this.registry),
    });
    this.options = this.runManager.getBlessingOptions().slice(0, 4);
    // The fourth card (after the blessings, before No blessing): a gift, or none.
    this.gift = this.runManager.getStartGiftOffer?.() ?? null;
  }

  /** The index of "No blessing": after the blessings and the gift, always last. */
  _skipIndex() {
    return this.options.length + (this.gift ? 1 : 0);
  }

  /** True when the selection is the offered gift (the card right after the blessings). */
  _giftSelected() {
    return Boolean(this.gift) && this.selectedIndex === this.options.length;
  }

  _rollbackBlessingCommit() {
    this._blessingCommitted = false;
    this._pendingBlessingSelection = null;
    if (!this.gameData) return;
    BlessingSelectScene.prototype._rebuildRunManager.call(this);
    this.selectedIndex = Math.min(this.selectedIndex, this._skipIndex());
    this._draw();
  }

  _select(index) {
    if (this._blessingCommitted) return; // selection locked after commit
    if (index === this.selectedIndex) return;
    this.selectedIndex = index;
    const audio = this.registry.get('audio');
    if (audio) audio.playSFX('sfx_cursor');
    this._draw();
  }

  _navigate(dir) {
    // The blessings, then the gift (when offered), then skip, last.
    const max = this._skipIndex();
    const next = this.selectedIndex + dir;
    if (next < 0 || next > max) return;
    this._select(next);
  }

  _confirm() {
    if (this.isTransitioning) return;

    let giftTaken = false;
    if (!this._blessingCommitted) {
      // The gift is taken in place of a blessing (StartGifts.chooseStartGift: no blessing is
      // chosen, the gift's grant and catch apply once). A failed transition rebuilds the run.
      const giftId = this._giftSelected() ? this.gift.id : null;
      const isSkip = !giftId && this.selectedIndex >= this.options.length;
      const blessing = isSkip || giftId ? null : this.options[this.selectedIndex];
      const blessingId = blessing ? blessing.id : null;

      if (giftId) {
        let taken = null;
        try {
          taken = this.runManager.chooseStartGift(giftId);
        } catch (err) {
          console.error('[BlessingSelectScene] the gift could not be taken:', err);
        }
        if (!taken?.ok) {
          // A refused take changed nothing, but one that failed or threw part-way may have left
          // the run half-changed (no blessing chosen, part of a grant): rebuild it from the
          // slot's seed, so the shrine offers the same cards and gift and nothing leaks.
          this._rollbackBlessingCommit();
          return;
        }
        giftTaken = true;
      } else if (!this.runManager.chooseBlessing(blessingId)) return;
      this._blessingCommitted = true;
      const telemetry = this.runManager.blessingSelectionTelemetry;
      this._pendingBlessingSelection = {
        offeredIds: telemetry?.offeredIds || [],
        chosenId: blessingId,
        // The gift: counted as a gift run (never a skipped blessing), and a card it handed out
        // as a gift's, never a pick.
        giftOfferedId: telemetry?.gift?.offeredId || null,
        giftId,
        grantedBlessingId:
          this.runManager.startGift?.granted?.find((entry) => entry.kind === 'blessing')?.id ||
          null,
      };
    }

    this.isTransitioning = true;
    const audio = this.registry.get('audio');
    if (audio) audio.playSFX('sfx_confirm');
    // A gift's contents are rolled at the take (the Sealed Reliquary's blessing, the Hoard's
    // accessories): show what it held before the run begins. The run is already committed, so
    // the reveal's only way out is Begin; without a DOM the run begins at once.
    const reveal = giftTaken ? presentGiftReveal(this, giftRevealModel(this.runManager)) : null;
    if (reveal) {
      reveal.then(() => this._beginRun());
      return;
    }
    this._beginRun();
  }

  /** Hand the committed run to the route map (the confirm's second half). */
  _beginRun() {
    const { runManager } = this;
    if (!claimSlotForNewRun(this.registry.get('activeSlot'), runManager)) {
      this.isTransitioning = false; // another tab began a run here: the stop screen is up
      return;
    }
    this.isTransitioning = true;
    transitionToScene(
      this,
      'NodeMap',
      {
        gameData: this.gameData,
        runManager: this.runManager,
      },
      { reason: TRANSITION_REASONS.BEGIN_RUN, retryBlocked: true },
    )
      .then((ok) => {
        if (!ok) {
          this.isTransitioning = false;
          this._rollbackBlessingCommit();
          return;
        }
        // The run is committed: count the attempt (finished runs are counted
        // separately when the run settles). The next run gets a fresh seed.
        clearPendingRunSeed(this.registry);
        this.registry.get('meta')?.incrementRunsStarted?.();
        // Clear stale run save only after transition success.
        const cloud = this.registry.get('cloud');
        const slot = this.registry.get('activeSlot');
        clearSavedRun(
          cloud
            ? (resolvedSlot, abandonedRun) =>
                deleteRunSave(cloud.userId, resolvedSlot, abandonedRun)
            : null,
          slot,
          { runManager },
        );
        if (this._pendingBlessingSelection) {
          recordBlessingSelection(this._pendingBlessingSelection);
          this._pendingBlessingSelection = null;
        }
      })
      .catch((err) => {
        console.error('[BlessingSelectScene] transition failed:', err);
        this.isTransitioning = false;
        this._rollbackBlessingCommit();
      });
  }

  _back() {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    const audio = this.registry.get('audio');
    if (audio) audio.playSFX('sfx_cancel');
    transitionToScene(
      this,
      'DifficultySelect',
      {
        gameData: this.gameData,
        noMetaUpgrades: this.noMetaUpgrades === true,
        ngPlusRun: this.ngPlusPreference,
        omensChoice: this.omens,
      },
      { reason: TRANSITION_REASONS.BACK, retryBlocked: true },
    ).then((ok) => {
      if (!ok) this.isTransitioning = false;
    });
  }

  _draw() {
    if (!this.domSetup || this.domSetup.surface.destroyed)
      this.domSetup = new RunSetupMenu(this, 'blessing');
    this.domSetup.render();
  }
}
