// devNamesFixtures.js - the remembered names' review routes (`&preset=names`): a save with five
// people in the book on Home Base and the route map, and a won run whose recruits the run-end
// screen can remember. Dev routes only; its meta lives under the dev meta key, never a real slot.
import { normalizeUnitDeeds } from '../engine/DeedSystem.js';
import { normalizeRememberedNames } from '../engine/RememberedNames.js';
import { createRecruitUnit } from '../engine/UnitManager.js';

const the = (id, text) => ({ id, text, form: 'the' });
const person = (name, className, from, traits, title, times) => ({
  name,
  className,
  promotedClass: null,
  from,
  traits,
  title,
  times,
});

/** Five in the book, two of them called, and the calls a save with one upgrade has. */
export function applyNamesReviewMeta(meta) {
  meta.purchasedUpgrades.long_memory = 1;
  meta.rememberedNames = normalizeRememberedNames({
    book: [
      person('Ilse', 'Myrmidon', 'act1', ['nimble'], the('untouched', 'the Untouched'), 2),
      person('Lenka', 'Thief', 'act2', ['fleet'], null, 1),
      person('Elara', 'Mage', 'act1', ['studious'], null, 3),
      person('Bram', 'Fighter', 'act1', ['vigorous'], null, 1),
      person('Garrick', 'Cavalier', 'act1', ['stalwart'], the('shieldwall', 'the Shieldwall'), 1),
    ],
    calls: { act1: 'Ilse', act2: 'Lenka' },
  });
}

/** Recruits with a run behind them, so the won run has someone to remember. */
export function addNamesReviewRecruits(runManager, gameData) {
  const recruits = [
    ['Petra', 'Archer', 18, ['nimble']],
    ['Oskar', 'Soldier', 15, ['stalwart']],
    ['Wren', 'Cleric', 11, ['studious']],
    ['Tobias', 'Fighter', 6, ['vigorous']],
  ];
  for (const [name, className, battles, traits] of recruits) {
    const classData = gameData.classes.find((c) => c.name === className);
    const unit = createRecruitUnit(
      { name, className, level: 9 },
      classData,
      gameData.weapons,
      null,
      null,
      null,
      gameData.classes,
      { fixedTraits: traits, traitsData: gameData.traits },
    );
    unit.faction = 'player';
    unit.deeds = { stats: { battles } };
    normalizeUnitDeeds(unit);
    (name === 'Tobias' ? runManager.fallenUnits : runManager.roster).push(unit);
  }
}
