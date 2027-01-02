// LordTraitCard.js - a lord who sets out with a legendary trait shows it once, before the run's
// first battle (docs/specs/lord-legendary-traits-2026-09-21.md), on the card an arriving lord's
// trait is shown on. Nothing when no lord rolled one. Shown is saved before the card opens, so a
// reload never repeats it.
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { hasDOMHost } from '../utils/domUI.js';
import { GrowthCeremonyController, growthCeremonies } from './GrowthCeremonyController.js';
import { legendaryTrait } from './growthContent.js';

export const LORD_TRAIT_SHOWN = 'lordTrait';

/** The lords whose legendary trait this run has not shown yet; none once a battle is won. */
export function lordsToShow(run, traits) {
  if (!run || isPrologueRun(run) || run.completedBattles > 0) return [];
  if (run.hasShownDialogue?.(LORD_TRAIT_SHOWN)) return [];
  return (run.roster || []).filter((unit) => unit?.isLord && legendaryTrait(unit, traits));
}

/** On the route map, after the run's opening lines. Resolves when the cards are done. */
export async function showLordTraits(scene, isLive = () => true) {
  const run = scene.runManager;
  const lords = lordsToShow(run, scene.gameData?.traits);
  if (!lords.length || !hasDOMHost() || !GrowthCeremonyController.available()) return;
  run.markDialogueShown(LORD_TRAIT_SHOWN);
  scene.persistRunSave?.();
  const growth = growthCeremonies(scene);
  for (const unit of lords) {
    if (!isLive()) return;
    await growth?.showRecruit({ unit, kind: 'start', frame: 'screen' });
  }
}
