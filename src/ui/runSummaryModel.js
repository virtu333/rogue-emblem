// runSummaryModel — what the run-end summary shows, as plain data (pure; the DOM is in
// runSummaryView.js). The summary is the ceremony's last page: the card's word over the run's
// place, who walked it (or stood when it was cut), the grade, the run in six tiles, what was
// carried home, and the full ledger folded away under the seed.

import { everFallenUnits } from '../engine/LaidToRest.js';
import { wholeWinReward } from '../engine/LastThread.js';
import { formatPlayTime } from '../engine/RunGrade.js';
import { runPlayTimeOf } from '../engine/RunLedger.js';
import { actRegion, runEndContent } from './ceremonyContent.js';
import { actPhaseName, runEclipseSummary } from './eclipseContent.js';
import { runCreditsModel } from './runCreditsModel.js';
import { runRoadModel } from './runRoadModel.js';
import { withCommas } from '../utils/numberText.js';

/** The plate behind the summary, by the card's tone (art/keyart/runEndVista.js). */
export const RUN_END_PLATES = Object.freeze({ holds: 'threadHolds', cut: 'threadCut' });

/**
 * What the run-end card says (ceremonyContent.runEndContent's input): the commander, where the
 * run ended, the turn it was cut on (a defeat with a defeat record only: an abandoned run has
 * none) and the Eclipse.
 */
export function runEndContextOf(rm, result) {
  let commander;
  try {
    commander = rm?.getStartingLordNames?.()?.[0] || null;
  } catch {
    commander = null;
  }
  const report = rm?.lastBattleReport;
  const lastEntry = Array.isArray(report?.entries) ? report.entries.at(-1) : null;
  const turn = Number.isFinite(lastEntry?.turnNumber)
    ? lastEntry.turnNumber
    : Number.isFinite(report?.currentTurn)
      ? report.currentTurn
      : null;
  return {
    result,
    commander,
    actId: rm?.currentAct,
    // The report's last turn is where the run died; an abandoned run has none.
    turn: result !== 'victory' && rm?.defeatContext ? turn : null,
    defeatContext: rm?.defeatContext || null,
    battlesWon: rm?.completedBattles,
    eclipse: runEclipseSummary(rm),
  };
}

/** Today's name for the run's rung (a run saved before the ladder stored its old label). */
export function rungLabelOf(rm, gameData) {
  return (
    gameData?.difficulty?.modes?.[rm?.difficultyId]?.label ||
    rm?.difficultyModifiers?.label ||
    rm?.difficultyId ||
    ''
  );
}

const whole = (n) => Math.max(0, Math.trunc(Number(n)) || 0);

/**
 * The run's people: who walked it to the end (a win: the roster) or who stood when it was cut
 * (a loss: the last battle's survivors and the bench), then everyone who fell on the march. A
 * lost run's people are its terminal summary's (name, class, level); each carries the whole unit
 * it names when the run still holds one, for its face.
 */
export function runPartyModel(rm, result) {
  const terminal = result === 'victory' ? null : rm?.runLedger?.terminal || null;
  const known = [...(rm?.roster || []), ...everFallenUnits(rm)];
  const unitNamed = (name) => known.find((unit) => unit?.name === name) || null;
  const member = (unit, fallen) => {
    const full = terminal ? unitNamed(unit.name) : unit;
    return {
      name: String(unit?.name || ''),
      className: String(unit?.className || ''),
      level: whole(unit?.level),
      fallen,
      unit: full || { name: unit?.name, className: unit?.className, faction: 'player' },
    };
  };
  const standing = (terminal ? terminal.survivors : rm?.roster || []).filter((u) => u?.name);
  const fallen = [...everFallenUnits(rm), ...(terminal?.fallen || [])].filter((u) => u?.name);
  return {
    label: result === 'victory' ? 'Who walked it to the end' : 'Who stood at the end',
    members: standing.map((unit) => member(unit, false)),
    fallenLabel: 'Fallen on the march',
    fallen: fallen.map((unit) => member(unit, true)),
  };
}

/**
 * The run in tiles, `[{ key, label, value }]`: battles won, turns, battles under par, the
 * fallen and the Eclipse's phase, each only when the run knows it. A row left short takes the
 * time played, so the grid stays whole where it can. How far it got is the road's
 * (runRoadModel.js).
 */
export function runTiles(rm, { result, credits, now } = {}) {
  const tiles = [];
  const add = (key, label, value) => {
    if (value != null && value !== '') tiles.push({ key, label, value: String(value) });
  };
  const detail = (key) => credits?.details?.find((row) => row.key === key)?.value;
  add('battles', 'Battles won', whole(rm?.completedBattles));
  add('turns', 'Turns', detail('turns'));
  const ledger = rm?.runLedger;
  if (ledger?.parBattles > 0)
    add('par', 'Under par', `${whole(ledger.underPar)} / ${whole(ledger.parBattles)}`);
  const party = runPartyModel(rm, result);
  add('fallen', 'Fallen', party.fallen.length);
  add('eclipse', 'Eclipse', actPhaseName(rm));
  if (tiles.length % 3) {
    const playMs = runPlayTimeOf(rm, now);
    if (playMs != null) add('time', 'Time played', formatPlayTime(playMs));
  }
  return tiles;
}

/**
 * The whole summary. `rewards` is `settleEndRunRewards`' result; `meta` (optional) gives the
 * totals after the payout; `grade` is `gradeRunOf`'s (null for a loss or an ungraded run).
 */
export function runSummaryModel(
  rm,
  { result, rewards = {}, meta = null, gameData = null, grade = null, now } = {},
) {
  const content = runEndContent(runEndContextOf(rm, result));
  const rung = rungLabelOf(rm, gameData);
  const region = actRegion(rm?.currentAct);
  const credits = runCreditsModel(rm, { result, grade, gameData, now });
  const multiplier = Number(rewards.currencyMultiplier);
  const multiplierText = Number.isFinite(multiplier) ? `×${multiplier.toFixed(2)}` : '';
  const eclipse = runEclipseSummary(rm);
  const cloth = result === 'victory' ? wholeWinReward(rm, gameData || undefined) : null;
  // The ledger: the credits' rows, with the rung, the rate and the Eclipse's full line before
  // the seed (which names the fold).
  const rows = credits.details.filter((row) => row.key !== 'seed');
  if (rung) rows.push({ key: 'difficulty', label: 'Difficulty', value: rung });
  if (multiplierText)
    rows.push({ key: 'multiplier', label: 'Currency multiplier', value: multiplierText });
  if (cloth)
    rows.push({
      key: 'cloth',
      label: 'The cloth, closed',
      value: `+${cloth.valor} Valor, +${cloth.supply} Supply`,
    });
  if (eclipse) rows.push({ key: 'eclipse', label: 'Eclipse', value: eclipse });
  const seed = credits.details.find((row) => row.key === 'seed');
  if (seed) rows.push(seed);
  const paid = rewards.appliedToMeta !== false;
  return {
    tone: content.tone,
    plate: RUN_END_PLATES[content.tone],
    hero: {
      word: content.word,
      sub: content.sub,
      kicker: [rung, region].filter(Boolean),
    },
    road: runRoadModel(rm, { result, rewards, rung }),
    party: runPartyModel(rm, result),
    grade: credits.grade,
    rung,
    tiles: runTiles(rm, { result, credits, now }),
    purse: {
      heading: ['Carried home', [multiplierText, rung].filter(Boolean).join(' ')].filter(Boolean),
      coins: [
        {
          key: 'valor',
          label: 'Valor',
          amount: whole(rewards.valor),
          value: `+${withCommas(whole(rewards.valor))}`,
          tier: 'gold',
        },
        {
          key: 'supply',
          label: 'Supply',
          amount: whole(rewards.supply),
          value: `+${withCommas(whole(rewards.supply))}`,
          tier: 'silver',
        },
      ],
      total:
        meta && paid && typeof meta.getTotalValor === 'function'
          ? `Total: ${withCommas(meta.getTotalValor())} Valor · ${withCommas(meta.getTotalSupply())} Supply`
          : '',
      bonus: cloth
        ? `The cloth, closed: +${cloth.valor} Valor and +${cloth.supply} Supply of it`
        : '',
    },
    ledger: {
      summary: seed ? `Seed ${seed.value} · Full ledger` : 'Full ledger',
      rows,
    },
  };
}
