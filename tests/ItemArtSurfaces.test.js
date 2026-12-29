// Item art reaches every surface that shows an item (docs/specs/items-art.md, Wiring).
// Playtest 2026-09-26: the roster's equipped accessory was a generic "Equipped accessory"
// card with the name buried in its detail line and no picture or story, and the shared
// accessory pool, team scrolls, battle trade rows and the compendium showed no art.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));

import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { MobileRosterSheet } from '../src/ui/MobileRosterSheet.js';
import { BattleTradeMenu } from '../src/ui/BattleTradeMenu.js';
import { compendiumEntries } from '../src/ui/ReferenceMenu.js';
import { discoveryView } from '../src/engine/CompendiumDiscovery.js';
import { CompendiumOverlay, TAB_DEFS } from '../src/ui/CompendiumOverlay.js';
import { RunManager } from '../src/engine/RunManager.js';
import { createRecruitUnit } from '../src/engine/UnitManager.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

const gameData = loadGameData();
const cls = (name) => gameData.classes.find((c) => c.name === name);
const accessory = (name) => structuredClone(gameData.accessories.find((a) => a.name === name));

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

function rosterSheet() {
  const run = new RunManager(gameData);
  run.startRun();
  const archer = createRecruitUnit({ name: 'Daska', level: 3 }, cls('Archer'), gameData.weapons);
  run.roster.push(archer);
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
    persist: null,
    onClose: vi.fn(),
  });
  sheet.index = sheet.units.indexOf(archer);
  return { run, sheet, archer };
}

// A card's parts, read without descendant selectors (the fake DOM has none).
function cardParts(card) {
  const all = card._descendants();
  const text = (tag) =>
    all
      .filter((n) => n.tagName === tag)
      .map((n) => n.textContent)
      .join(' | ');
  return {
    title: text('H4'),
    icon: all.find((n) => n.classList?.contains('ia-icon'))?.dataset.iconId,
    hero: all.find((n) => n.classList?.contains('ia-hero'))?.dataset.iconId,
    lore: all.find((n) => n.classList?.contains('mr-lore'))?.textContent,
    about: all.some((n) => n.getAttribute?.('aria-label') === 'About this item'),
    equipped: all.some((n) => n.classList?.contains('mr-equipped')),
  };
}

beforeEach(() => {
  installFakeDom(vi);
  _resetInputFocus();
});
afterEach(() => {
  vi.unstubAllGlobals();
  _resetInputFocus();
});

describe('roster sheet', () => {
  it('the equipped accessory is a named item card with its icon and story', () => {
    const { sheet, archer } = rosterSheet();
    archer.accessory = accessory('Forest Charm');
    sheet.tab = 'gear';
    sheet.render();
    const cards = sheet.root.querySelectorAll('.mr-item-card').map(cardParts);
    expect(cards.some((c) => c.title.includes('Equipped accessory'))).toBe(false);
    const charm = cards.find((c) => c.title.startsWith('Forest Charm'));
    expect(charm).toBeTruthy();
    expect(charm.icon).toBe('forest-charm');
    // The icon at the head is its one picture: the story opens without a second one.
    expect(charm.hero).toBeUndefined();
    expect(charm.about).toBe(true);
    expect(charm.lore).toBe(archer.accessory.lore);
    expect(charm.equipped).toBe(true);
    // Its effect reads as an accessory, not as a weapon with blank stats.
    const detail = sheet.root
      .querySelectorAll('.mr-item-card')
      .find((c) => cardParts(c).title.startsWith('Forest Charm'))
      ._descendants()
      .find((n) => n.tagName === 'P' && !n.hidden).textContent;
    expect(detail).toContain('+2 Def');
    expect(detail).not.toContain('Might');
    sheet.destroy();
  });

  it('pool accessories carry their icon and story; none is marked equipped', () => {
    const { run, sheet } = rosterSheet();
    run.accessories = [accessory('Power Ring'), accessory('Mercury Sandals')];
    sheet.tab = 'gear';
    sheet.render();
    const cards = sheet.root.querySelectorAll('.mr-item-card').map(cardParts);
    for (const item of run.accessories) {
      const card = cards.find((c) => c.title.startsWith(item.name));
      expect(card, item.name).toBeTruthy();
      expect(card.hero, item.name).toBeUndefined();
      expect(card.icon.startsWith('generic-')).toBe(false);
      expect(card.lore).toBe(item.lore);
      expect(card.equipped).toBe(false);
    }
    expect(cards.find((c) => c.title === 'No accessory')).toBeUndefined();
    sheet.destroy();
  });

  it('without an accessory the section says so plainly', () => {
    const { sheet, archer } = rosterSheet();
    archer.accessory = null;
    sheet.tab = 'gear';
    sheet.render();
    expect(sheet.root.querySelectorAll('.mr-empty').map((n) => n.textContent)).toContain(
      'No accessory equipped.',
    );
    sheet.destroy();
  });

  it('team scrolls tell their story under their seal', () => {
    const { run, sheet } = rosterSheet();
    const scroll = structuredClone(gameData.weapons.find((w) => w.name === 'Reclaim Scroll'));
    run.scrolls = [scroll];
    sheet.tab = 'skills';
    sheet.render();
    const card = sheet.root
      .querySelectorAll('.mr-item-card')
      .map(cardParts)
      .find((c) => c.title === 'Reclaim Scroll');
    expect(card.icon).toBe('reclaim-scroll');
    expect(card.lore).toBe(scroll.lore);
    sheet.destroy();
  });
});

describe('battle trade', () => {
  it('every item row leads with its item icon, on both tabs', () => {
    const iron = structuredClone(gameData.weapons.find((w) => w.name === 'Iron Bow'));
    const salve = structuredClone(gameData.consumables.find((c) => c.name === 'Poultice'));
    const left = { name: 'Daska', inventory: [iron], consumables: [salve], weapon: iron };
    const right = { name: 'Brom', inventory: [], consumables: [], weapon: null };
    const menu = new BattleTradeMenu({ events: eventsFor() }, left, right, { commit: vi.fn() });
    const icons = () =>
      menu.menu.surface.root
        .querySelectorAll('.tm-row')
        .filter((r) => !r.classList.contains('is-empty'))
        .map((r) =>
          r.children[0].classList.contains('ia-icon') ? r.children[0].dataset.iconId : null,
        );
    expect(icons()).toEqual(['iron-bow']);
    menu.menu.setBag('consumables');
    expect(icons()).toEqual(['poultice']);
    menu.destroy();
  });
});

describe('compendium', () => {
  const view = () => {
    const overlay = Object.create(CompendiumOverlay.prototype);
    overlay.gameData = gameData;
    overlay.searchQuery = '';
    // Every entry met: these read what a found entry shows (locked rows: CompendiumDiscovery).
    overlay._discovery = discoveryView({ all: true });
    return overlay;
  };
  const tab = (key) => TAB_DEFS.findIndex((t) => t.key === key);

  it.each([
    ['weapons', 'item'],
    ['items', 'item'],
    ['blessings', 'blessing'],
  ])('%s entries carry their art', (key, kind) => {
    const entries = compendiumEntries(view(), tab(key), 0, key);
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry.art?.kind, entry.name).toBe(kind);
      expect(entry.art.subject.name).toBe(entry.name);
    }
  });

  it('classes and skills stay text', () => {
    for (const key of ['classes', 'skills']) {
      const entries = compendiumEntries(view(), tab(key), 0, key);
      expect(entries.length).toBeGreaterThan(0);
      expect(entries.every((e) => !e.art)).toBe(true);
    }
  });
});
