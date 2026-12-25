// Playtest 2026-09-25 (iOS save audit): the roster sheet saved some changes as
// they applied (item use, equip, store, withdraw) but left gifts, scroll
// teaching, weapon-art binds, reclassing and accessory changes in memory until
// the sheet closed — closing the iOS app with the sheet open dropped them.
// Every roster mutation now saves the moment it applies.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));

import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { MobileRosterSheet } from '../src/ui/MobileRosterSheet.js';
import { saveServiceRun } from '../src/ui/serviceSave.js';
import { RunManager } from '../src/engine/RunManager.js';
import { createRecruitUnit } from '../src/engine/UnitManager.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { commitBattleDeeds, emptyBattleDeeds, unitEpithet } from '../src/engine/DeedSystem.js';

const gameData = loadGameData();
const cls = (name) => gameData.classes.find((c) => c.name === name);

function eventsFor() {
  const handlers = new Map();
  const listeners = (name) => handlers.get(name) || handlers.set(name, new Set()).get(name);
  return {
    once: (name, fn) => listeners(name).add(fn),
    on: (name, fn) => listeners(name).add(fn),
    off: (name, fn) => listeners(name).delete(fn),
    emit: (name) => [...listeners(name)].forEach((fn) => fn()),
  };
}

function setup({ persist = null } = {}) {
  const run = new RunManager(gameData);
  run.startRun();
  const archer = createRecruitUnit({ name: 'Daska', level: 3 }, cls('Archer'), gameData.weapons);
  const fighter = createRecruitUnit({ name: 'Brom', level: 3 }, cls('Fighter'), gameData.weapons);
  run.roster.push(archer, fighter);
  const scene = {
    gameData,
    runManager: run,
    events: eventsFor(),
    registry: { get: () => null },
    textures: { exists: () => false },
    sys: { settings: { key: 'NodeMap' } },
  };
  const sheet = new MobileRosterSheet({
    scene,
    units: run.roster,
    run,
    gameData,
    persist,
    onClose: vi.fn(),
  });
  return { run, sheet, archer, fighter };
}

async function confirm(sheet, choice) {
  const picker = sheet.picker;
  expect(picker).toBeTruthy();
  if (choice !== undefined) picker.selected = choice;
  await picker.confirm();
  await vi.advanceTimersByTimeAsync(0);
}

// The trade menu opens with nothing held: the first tap holds the card's item (the
// first on the unit's side), the next gives it to the first slot on the other side.
function commitToFirstRow(sheet) {
  const row = (side) =>
    sheet.picker.surface.root
      .querySelectorAll('.tm-row')
      .find((el) => el.dataset.side === side && el.dataset.index === '0');
  row('left').click();
  row('right').click();
}

beforeEach(() => {
  vi.useFakeTimers();
  installFakeDom(vi);
  _resetInputFocus();
  vi.mocked(saveServiceRun).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  _resetInputFocus();
});

describe('roster sheet saves each change as it applies', () => {
  it('trading an item to another unit', async () => {
    const { sheet, archer, fighter } = setup();
    const vulnerary = structuredClone(gameData.consumables.find((c) => c.name === 'Poultice'));
    archer.consumables = [vulnerary];
    fighter.consumables = [];
    sheet.tradeItem(archer, vulnerary);
    await confirm(sheet, fighter);
    commitToFirstRow(sheet);
    expect(fighter.consumables).toEqual([vulnerary]);
    expect(archer.consumables).toEqual([]);
    expect(saveServiceRun).toHaveBeenCalledTimes(1);
    sheet.destroy();
  });

  it('drinking a Poultice says what it healed, not only its name', () => {
    const { sheet, archer } = setup();
    archer.consumables = [structuredClone(gameData.consumables.find((c) => c.name === 'Poultice'))];
    archer.currentHP = 2;
    sheet.index = sheet.units.indexOf(archer);
    sheet.tab = 'gear';
    sheet.render();
    const render = vi.spyOn(sheet, 'render');
    sheet.root
      .querySelectorAll('button')
      .find((b) => b.textContent === 'Use' && !b.disabled)
      .click();
    expect(render).toHaveBeenLastCalledWith(`Daska healed 10 HP (12/${archer.stats.HP}).`);
    sheet.destroy();
  });

  it('a recipient who cannot wield the weapon is told the rank in plain words', () => {
    const { sheet, archer, fighter } = setup();
    const lance = structuredClone(
      gameData.weapons.find((w) => w.type === 'Lance' && w.tier === 'Iron'),
    );
    archer.inventory.push(lance);
    sheet.tradeItem(archer, lance);
    // Fighters carry axes only; no Mast/Prof code reaches the player.
    const rows = sheet.picker.surface.body.querySelectorAll('button').map((b) => b.textContent);
    expect(rows).toContain(
      `${fighter.name}Items ${fighter.inventory.length}/5 · Needs Lance proficiency`,
    );
    sheet.destroy();
  });

  it('choosing a title and an Oath (playtest 2026-09-28)', () => {
    const { sheet, fighter } = setup();
    fighter.faction = 'player'; // as a recruit is once it joins
    fighter._battleDeeds = {
      ...emptyBattleDeeds(),
      heldPhases: 3,
      heldPlaces: ['Bridge', 'Bridge', 'Bridge'],
      crits: 3,
    };
    commitBattleDeeds([fighter], gameData.deeds, { battleKey: 'roster-choice' });
    sheet.index = sheet.units.indexOf(fighter);
    sheet.render();
    const press = (label) => {
      const b = sheet.root.querySelectorAll('button').find((x) => x.textContent === label);
      expect(b, label).toBeTruthy();
      b.click();
    };
    // The other deeds and Oaths are folded; opening a fold saves nothing.
    sheet.root.querySelector('.mr-deed-toggle').click();
    expect(saveServiceRun).not.toHaveBeenCalled();
    press('Use as title');
    expect(unitEpithet(fighter).text).toBe('the Keen Edge');
    expect(saveServiceRun).toHaveBeenCalledTimes(1);
    press('No title');
    expect(unitEpithet(fighter)).toBeNull();
    press('Greatest deed');
    expect(unitEpithet(fighter).text).toBe('Who Held the Bridge');
    sheet.root.querySelector('.mr-oath-toggle').click();
    press('Oath of the Edge · Cold Eye');
    expect(fighter.deeds.pledge).toBe('keen_edge');
    expect(saveServiceRun).toHaveBeenCalledTimes(4);
    sheet.destroy();
  });

  it('teaching a scroll', async () => {
    const { run, sheet, fighter } = setup();
    const scroll = structuredClone(gameData.weapons.find((w) => w.type === 'Scroll'));
    run.scrolls = [scroll];
    sheet.teachScroll(scroll);
    await confirm(sheet, fighter);
    expect(fighter.skills).toContain(scroll.skillId);
    expect(saveServiceRun).toHaveBeenCalledTimes(1);
    sheet.destroy();
  });

  it('reclassing with a seal', async () => {
    const { sheet, fighter } = setup();
    const seal = structuredClone(
      gameData.consumables.find((c) => c.effect === 'reclass' && c.subEffect === 'infantry'),
    );
    fighter.level = 10;
    fighter.consumables = [seal];
    sheet.changeClass(fighter, seal);
    const target = sheet.picker.choices.find((c) => c.name !== 'Fighter');
    await confirm(sheet, target);
    expect(fighter.className).toBe(target.name);
    expect(saveServiceRun).toHaveBeenCalledTimes(1);
    sheet.destroy();
  });

  it('equipping and unequipping an accessory', () => {
    const { run, sheet, archer } = setup();
    const ring = structuredClone(gameData.accessories[0]);
    run.accessories = [ring];
    sheet.index = sheet.units.indexOf(archer);
    sheet.tab = 'gear';
    sheet.render();
    const press = (label) => {
      const button = sheet.root
        .querySelectorAll('button')
        .find((b) => b.textContent === label && !b.disabled);
      expect(button, label).toBeTruthy();
      button.click();
    };
    press('Equip accessory');
    expect(archer.accessory?.name).toBe(ring.name);
    expect(saveServiceRun).toHaveBeenCalledTimes(1);
    press('Unequip accessory');
    expect(archer.accessory).toBeFalsy();
    expect(saveServiceRun).toHaveBeenCalledTimes(2);
    sheet.destroy();
  });

  it('uses the context persist (rewards) instead of a direct save when given', async () => {
    const persist = vi.fn(() => true);
    const { sheet, archer, fighter } = setup({ persist });
    const vulnerary = structuredClone(gameData.consumables.find((c) => c.name === 'Poultice'));
    archer.consumables = [vulnerary];
    fighter.consumables = [];
    sheet.tradeItem(archer, vulnerary);
    await confirm(sheet, fighter);
    commitToFirstRow(sheet);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(saveServiceRun).not.toHaveBeenCalled();
    sheet.destroy();
  });

  it('read-only inspection (no run) never saves', () => {
    const { sheet } = setup();
    sheet.run = null;
    expect(sheet.persistNow()).toBe('');
    expect(saveServiceRun).not.toHaveBeenCalled();
    sheet.destroy();
  });
});

describe('the roster header names the deploy slots', () => {
  beforeEach(() => {
    installFakeDom(vi);
    _resetInputFocus();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the run's deploy slots beside the title, and none when only inspecting", () => {
    const { run, sheet } = setup();
    sheet.render();
    expect(sheet.root.querySelector('.mr-deploy-cap')?.textContent).toBe('Deploy up to 4');
    run.metaEffects = { ...(run.metaEffects || {}), deployBonus: 1 };
    sheet.render();
    const cap = sheet.root.querySelector('.mr-deploy-cap');
    expect(cap.textContent).toBe('Deploy up to 5');
    expect(cap.title).toContain('1 of them from upgrades and blessings');

    const inspect = new MobileRosterSheet({
      scene: sheet.scene,
      units: run.roster,
      gameData,
      onClose: vi.fn(),
    });
    inspect.render();
    expect(inspect.root.querySelector('.mr-deploy-cap')).toBeNull();
  });
});
