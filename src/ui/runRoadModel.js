// runRoadModel — the run-end screen's road, as plain data (pure; the DOM is runRoadView.js,
// the thread itself art/loom/roadThread.js). One line for the whole road: the acts as the
// loom's numerals, this run's thread to where it was cut, and this save's best on the rung.

import { roadActs, roadPlaceOf } from '../engine/RunRoad.js';
import { actLabel, romanNumeral } from '../utils/actNames.js';

const placeOr = (value, other) => (Number.isFinite(value) && value >= 0 ? value : other);

/**
 * `{ acts, at, best, held, bestLabel, hereLabel, label }`: `acts` the numerals, `at` and `best`
 * places on the road (engine/RunRoad.js; `best` 0 when no earlier run says), `label` the whole
 * thing in words for a screen reader. `rewards.road` is the payout's own record.
 */
export function runRoadModel(run, { result, rewards = {}, rung = '' } = {}) {
  const ids = roadActs(run);
  const acts = ids.map((_, i) => romanNumeral(i + 1));
  const held = result === 'victory';
  const at = held
    ? acts.length
    : Math.min(placeOr(rewards?.road?.at, roadPlaceOf(run, result)), acts.length - 0.01);
  const best = Math.min(placeOr(rewards?.road?.best, 0), acts.length);
  const beaten = held || at >= best;
  const actName = (place) => {
    const i = Math.min(acts.length - 1, Math.floor(place));
    return actLabel(ids[i]) || `Act ${acts[i]}`;
  };
  const on = rung ? ` on ${rung}` : '';
  const words = [held ? 'The road: walked to its end.' : `The road: cut in ${actName(at)}.`];
  if (!beaten)
    words.push(
      best >= acts.length
        ? `You have won${on} before.`
        : `Your best${on} reached ${actName(best)}.`,
    );
  const furthest = !held && best > 0 && at > best;
  if (furthest) words.push(`Your furthest yet${on}.`);
  return {
    acts,
    at,
    best,
    held,
    bestLabel: beaten ? '' : 'Best',
    hereLabel: furthest ? 'Furthest yet' : '',
    label: words.join(' '),
  };
}
