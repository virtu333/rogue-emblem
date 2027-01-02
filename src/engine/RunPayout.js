// RunPayout.js - what a finished run pays into the save's Home Base record (Valor, Supply,
// milestones, records), once. RunManager keeps a method of the same name for each function here.
import { difficultyVictoryMilestone } from './DifficultyEngine.js';
import { payFirstLossTopUp } from './FirstUpgrades.js';
import { everFallenUnits } from './LaidToRest.js';
import { LAST_THREAD_MILESTONES, wholeWinReward, wonWhole } from './LastThread.js';
import { runEndMetaReward } from './MetaProgressionManager.js';
import { ngPlusRunEnd } from './NgPlusRun.js';
import { heatVictoryMilestone, runHeat } from './Omens.js';
import * as Ledger from './RunLedger.js';
import { RUN_RECORD_VERSION, fallenForRecord, fallenRecord, survivorRecord } from './RunRecords.js';
import { settleRoad } from './RunRoad.js';
import { refuseSupersededRun } from './RunSaveOwnership.js';
import { compactNarrativeSeen } from '../utils/pickFresh.js';

export function previewEndRunRewards(run, result = 'defeat') {
  if (run.endRunRewards) return { ...run.endRunRewards };
  const multiplier = run.getDifficultyModifier('currencyMultiplier', 1) || 1;
  const pay = runEndMetaReward(run, result === 'victory', multiplier);
  const whole = result === 'victory' ? wholeWinReward(run) : null; // not multiplied
  if (!whole) return pay;
  return { ...pay, valor: pay.valor + whole.valor, supply: pay.supply + whole.supply };
}

/**
 * Compute and apply end-of-run rewards exactly once.
 * Safe to call repeatedly and from multiple scenes. A run another tab has moved on from
 * pays nothing: paying would mark the run id the newer copy still has to be paid under.
 */
export function settleEndRunRewards(run, meta = null, result = run.status) {
  if (refuseSupersededRun(run)) return run.previewEndRunRewards(result);
  if (run.endRunRewards) {
    run._applySettledRewardsToMeta(meta, run.endRunRewards);
    return { ...run.endRunRewards };
  }

  const normalizedResult = result === 'victory' ? 'victory' : 'defeat';
  const currencyMultiplier = run.getDifficultyModifier('currencyMultiplier', 1) || 1;
  const { valor, supply } = run.previewEndRunRewards(normalizedResult);

  run.endRunRewards = {
    result: normalizedResult,
    valor,
    supply,
    currencyMultiplier,
    appliedToMeta: false,
    settledAt: Date.now(),
  };
  run._applySettledRewardsToMeta(meta, run.endRunRewards);
  return { ...run.endRunRewards };
}

export function applySettledRewardsToMeta(run, meta, summary) {
  if (!meta || !summary || summary.appliedToMeta) return;
  // The run save can fail right after a payout, leaving appliedToMeta unset
  // on disk; meta remembers paid runs so a reload never pays twice. Legacy
  // ids are derived from the seed and may collide, so they are not tracked.
  const runId =
    typeof run.runRecordId === 'string' && !run.runRecordId.startsWith('legacy-')
      ? run.runRecordId
      : null;
  if (runId && meta.hasSettledRun?.(runId)) {
    summary.appliedToMeta = true;
    return;
  }
  // One write carries the currencies, records and paid marker; only mark the
  // summary applied once it is on disk, so a failed meta write leaves the
  // payout to retry instead of recording it as paid.
  // The receipt is checked again inside the payout's transaction, after it adopts the latest
  // copy on disk: a stale session whose other copy already paid this run changes nothing.
  const pay = (m) => {
    if (runId && m.hasSettledRun?.(runId)) return;
    if (runId) m.markRunSettled?.(runId);
    summary.road = settleRoad(m, run, summary.result); // before this run's milestones
    m.addValor(summary.valor);
    m.addSupply(summary.supply);
    m.incrementRunsCompleted();
    // Stamp first-clear BEFORE beatGame is recorded — RunComplete dialogue
    // reads it off endRunRewards after the milestone already exists.
    summary.firstClear =
      summary.result === 'victory' &&
      run.actIndex >= 3 &&
      (typeof m.hasMilestone === 'function' ? !m.hasMilestone('beatGame') : false);
    if (run.actIndex >= 1) m.recordMilestone('beatAct1');
    if (run.actIndex >= 2) m.recordMilestone('beatAct2');
    if (run.actIndex >= 3) m.recordMilestone('beatAct3');
    if (summary.result === 'victory' && run.actIndex >= 3) m.recordMilestone('beatGame');
    const ladderMilestone = difficultyVictoryMilestone(run.difficultyId);
    if (summary.result === 'victory' && ladderMilestone) m.recordMilestone(ladderMilestone);
    if (summary.result === 'victory' && wonWhole(run))
      m.recordMilestone(LAST_THREAD_MILESTONES.done);
    // Exactly-once under this guard: NG+'s run end (NgPlusRun.js), achievements, narrative.
    m.recordNgPlusRunEnd?.(ngPlusRunEnd(run, summary));
    const heatMark = heatVictoryMilestone(run, summary); // a won run's Heat (Omens.js)
    if (heatMark) m.recordMilestone(heatMark);
    if (run.defeatContext) payFirstLossTopUp(m, summary); // a fall, never an abandon
    m.recordRunEndAchievements?.(run, summary);
    m.recordRunEnd?.({
      result: summary.result,
      victoryRecord:
        summary.result === 'victory'
          ? {
              v: RUN_RECORD_VERSION,
              id: run.runRecordId || `legacy-${run.runSeed}`,
              endedAt: Date.now(),
              difficulty: run.difficultyId,
              noMetaMode: run.noMetaMode === true,
              seed: run.runSeed,
              actsCleared: run.actIndex + 1,
              totalTurns: run.totalTurns,
              shadow: run.isEclipseActive() ? run.eclipse.shadow : null,
              ...(runHeat(run) ? { heat: runHeat(run) } : {}),
              ...Ledger.gradeRecordField(run, summary.result),
              roster: run.roster.map(survivorRecord),
              fallen: fallenForRecord(everFallenUnits(run)).map(fallenRecord),
            }
          : null,
      act: run.currentAct,
      difficultyId: run.difficultyId || 'normal',
      defeatedBy: run.defeatContext?.defeatedBy || null,
      wasBossDefeat: run.defeatContext?.wasBoss === true,
      lordFalls: Array.isArray(run.runLordFalls) ? run.runLordFalls : [],
      narrativeSeen: compactNarrativeSeen(run.narrativeSeen),
    });
  };
  if (typeof meta.applyRunPayout === 'function') {
    const saved = meta.applyRunPayout(pay);
    if (!saved?.ok) {
      console.warn('[RunManager] end-of-run payout not saved; will retry');
      return;
    }
  } else pay(meta);
  summary.appliedToMeta = true;
}
