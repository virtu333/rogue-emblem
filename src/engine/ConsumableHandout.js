// ConsumableHandout.js - a blessing that hands every unit one of an item (Field Medic): where each
// one goes, worked out before anything moves. The unit's belt first, then the convoy; one that fits
// in neither is lost, so the altar says so before the vow and again after it. The handler that
// hands them out (RunStartBlessingEffects) follows the same plan, so the words cannot disagree
// with what happens. Pure: no Phaser, no DOM.

import { CONSUMABLE_MAX } from '../utils/constants.js';

/**
 * Where one `template` for each roster unit would go now, in roster order.
 * @returns {{ itemName: string, places: { unit: object, to: 'belt'|'convoy'|null }[],
 *   count: number, toBelts: number, toConvoy: number, lost: number }}
 */
export function planHandout(run, template) {
  const room = run.getConvoyCapacities().consumables - run.getConvoyCounts().consumables;
  let toConvoy = 0;
  const places = (run.roster || []).map((unit) => {
    if ((unit.consumables?.length || 0) < CONSUMABLE_MAX) return { unit, to: 'belt' };
    if (toConvoy >= room) return { unit, to: null };
    toConvoy++;
    return { unit, to: 'convoy' };
  });
  const lost = places.filter((p) => !p.to).length;
  return {
    itemName: template.name,
    places,
    count: places.length,
    toBelts: places.length - toConvoy - lost,
    toConvoy,
    lost,
  };
}

/** The plan of a blessing's handout if the run took it now; null when it hands nothing out. */
export function blessingHandout(run, blessing) {
  const effect = (blessing?.boons || []).find((b) => b?.type === 'starting_consumable_all');
  const template = effect && run?.getConsumableTemplate?.(String(effect.params?.name || '').trim());
  return template ? planHandout(run, template) : null;
}

/** Before the blessing is taken: what would be lost, and how to avoid it. '' when all fit. */
export function handoutWarning(plan) {
  if (!plan?.lost) return '';
  return `Bags and convoy are full: ${plan.lost} of ${plan.count} ${plan.itemName}s would be lost. Make room in Roster first.`;
}

/** After it: what was lost. '' when every unit's arrived. */
export function handoutLoss(plan) {
  if (!plan?.lost) return '';
  return `No room: ${plan.lost} of ${plan.count} ${plan.itemName}s lost.`;
}
