// A lord who sets out with a legendary trait shows it once, before the run's first battle
// (docs/specs/lord-legendary-traits-2026-09-21.md). Failures this guards: the rarest roll of a
// run found only under Roster, Stats; a card at every visit to the map; a card for a run whose
// lords rolled nothing, or in the prologue.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { installMenuDom } from './helpers/menuDom.js';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { GrowthCeremonyController } from '../src/ui/GrowthCeremonyController.js';
import { recruitCardContent } from '../src/ui/growthContent.js';
import { showLordTraits } from '../src/ui/LordTraitCard.js';

const gameData = loadGameData();
let shown;

function setup({ traits = ['standard_bearer'] } = {}) {
  const run = new RunManager(gameData);
  run.startRun({ runSeed: 5 });
  for (const unit of run.roster) unit.traits = unit.name === 'Edric' ? [...traits] : [];
  const scene = { runManager: run, gameData, persistRunSave: vi.fn() };
  return { run, scene };
}

beforeEach(() => {
  installMenuDom(vi);
  shown = [];
  vi.spyOn(GrowthCeremonyController, 'available').mockReturnValue(true);
  vi.spyOn(GrowthCeremonyController.prototype, 'showRecruit').mockImplementation(
    async ({ unit, kind }) => {
      shown.push([unit.name, kind]);
      return true;
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the card of a lord who starts with a legendary trait', () => {
  it('shows once, and stays shown over a reload', async () => {
    const { run, scene } = setup();
    await showLordTraits(scene);
    await showLordTraits(scene);
    expect(shown).toEqual([['Edric', 'start']]);
    expect(scene.persistRunSave).toHaveBeenCalledTimes(1);
    const reloaded = RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), gameData);
    await showLordTraits({ ...scene, runManager: reloaded });
    expect(shown).toHaveLength(1);
  });

  it('says whose it is, the trait and what it does, and no recruit’s line', () => {
    const { run } = setup();
    const card = recruitCardContent(
      run.roster.find((unit) => unit.name === 'Edric'),
      {
        dialogue: gameData.dialogue,
        classes: gameData.classes,
        traits: gameData.traits,
        kind: 'start',
      },
    );
    expect(card).toMatchObject({
      kicker: 'Your lord',
      name: 'Edric',
      line: '',
      legendary: {
        name: 'Standard Bearer',
        description: '+2 Atk and +2 Def while adjacent to a living ally.',
      },
    });
  });

  it('never for an ordinary trait, after the first battle, or in the prologue', async () => {
    await showLordTraits(setup({ traits: ['vigorous'] }).scene);
    const later = setup();
    later.run.completedBattles = 1;
    await showLordTraits(later.scene);
    const prologue = setup();
    prologue.run.mode = 'prologue';
    await showLordTraits(prologue.scene);
    expect(shown).toEqual([]);
  });
});
