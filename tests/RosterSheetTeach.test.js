// Teach… on a scroll's card asks who learns it. A scroll is gone once used, so the
// unit whose page is open must be the one picked to start with, and the button must
// say what it does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));

import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { MobileRosterSheet } from '../src/ui/MobileRosterSheet.js';
import { RunManager } from '../src/engine/RunManager.js';
import { createRecruitUnit } from '../src/engine/UnitManager.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

const gameData = loadGameData();
const cls = (name) => gameData.classes.find((c) => c.name === name);

beforeEach(() => {
  installFakeDom(vi);
  _resetInputFocus();
});
afterEach(() => {
  vi.unstubAllGlobals();
  _resetInputFocus();
});

function setup() {
  const run = new RunManager(gameData);
  run.startRun();
  const units = [
    createRecruitUnit({ name: 'Daska', level: 3 }, cls('Archer'), gameData.weapons),
    createRecruitUnit({ name: 'Brom', level: 3 }, cls('Fighter'), gameData.weapons),
  ];
  run.roster = units;
  run.scrolls = [{ name: 'Guard Scroll', type: 'Scroll', skillId: 'guard' }];
  const scene = {
    gameData,
    runManager: run,
    events: { once: vi.fn(), on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    registry: { get: () => null },
    textures: { exists: () => false },
    sys: { settings: { key: 'NodeMap' } },
  };
  const sheet = new MobileRosterSheet({ scene, units, run, gameData, onClose: vi.fn() });
  return { run, sheet };
}

describe('teaching a scroll from a unit page', () => {
  it('picks that unit, and the button says Teach', async () => {
    const { run, sheet } = setup();
    sheet.index = 1; // Brom's page
    sheet.teachScroll(run.scrolls[0]);
    const picker = sheet.picker;
    expect(picker.confirmButton.textContent).toBe('Teach');
    await picker.confirm();
    expect(run.roster[1].skills).toContain('guard');
    expect(run.roster[0].skills).not.toContain('guard');
  });

  it('a unit that already knows it is not the one picked', () => {
    const { run, sheet } = setup();
    run.roster[1].skills.push('guard');
    sheet.index = 1;
    sheet.teachScroll(run.scrolls[0]);
    expect(sheet.picker.selected.name).toBe('Daska');
  });
});
