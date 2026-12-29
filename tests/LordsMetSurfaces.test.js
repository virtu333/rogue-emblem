// Lords met (playtest 2026-09-29, row 15): the home base's Starting lords tab, the
// Compendium and the Reference menu list only lords this save has met; an unmet lord's name and portrait never reach the page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { MobileHomeBase } from '../src/ui/MobileHomeBase.js';
import { CampCourt } from '../src/ui/CampCourt.js';
import { HomeBaseScene } from '../src/scenes/HomeBaseScene.js';
import { CompendiumOverlay } from '../src/ui/CompendiumOverlay.js';
import { compendiumEntries } from '../src/ui/ReferenceMenu.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const store = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', {
  value: store,
  configurable: true,
  writable: true,
});

const gameData = loadGameData();
const ALL = gameData.lords.map((l) => l.name);
const UNMET_ON_A_NEW_SAVE = ALL.filter((n) => n !== 'Edric' && n !== 'Sera');

beforeEach(() => {
  store.clear();
});
afterEach(() => vi.unstubAllGlobals());

/** A slot-1 meta as a new save has it: no lord-choice upgrade bought. */
function newSave(met = []) {
  const meta = new MetaProgressionManager(gameData.metaUpgrades, getMetaKey(1));
  meta.recordLordsMet(met);
  return meta;
}

/** The same with every commander-choice tier, having met `met` besides the pair. */
function metaWith(met) {
  const meta = newSave(met);
  meta.milestones.add('beatHard');
  meta.purchasedUpgrades.legendary_heir = 1;
  meta.purchasedUpgrades.commander_choice = 1;
  meta.purchasedUpgrades.partner_choice = 1;
  return meta;
}

function allText(el) {
  const parts = [el.textContent || ''];
  for (const node of el.querySelectorAll('img')) parts.push(node.alt || '', node.src || '');
  return parts.join(' ');
}

describe('Home base: the lords in the camp', () => {
  function open(meta) {
    installFakeDom(vi);
    const home = Object.create(MobileHomeBase.prototype);
    Object.assign(home, {
      meta,
      role: 'commander',
      seen: null,
      tab: 'lords',
      visible: true,
      onboarding: null,
      camp: new CampCourt(),
      root: document.createElement('section'),
      scene: {
        gameData,
        _getHealedLordSelection: () =>
          HomeBaseScene.prototype._getHealedLordSelection.call({ meta, gameData }),
      },
    });
    home.render();
    return home;
  }
  const render = (meta) => open(meta).root;
  const texts = (root, sel) => root.querySelectorAll(sel).map((n) => n.textContent);
  const camp = (root) => texts(root, '.mh-stand-name');
  const tapLord = (home, name) =>
    home.root
      .querySelectorAll('.mh-stand')
      .find((b) => b.dataset.focus === `lord-${name}`)
      .click();
  const card = (root) => root.querySelector('.mu-detail');
  const buttons = (root) =>
    root
      .querySelector('.mu-actions')
      .querySelectorAll('button')
      .map((b) => b.textContent);

  it('a new save has Edric and Sera at the fire, the commander in front of you, nothing greyed out', () => {
    const root = render(newSave());
    expect(camp(root)).toEqual(['Edric', 'Sera']);
    expect(texts(card(root), 'h2')).toEqual(['Edric']);
    expect(card(root).textContent).toContain('Commander · Lord');
    expect(root.querySelectorAll('button').filter((b) => b.disabled)).toEqual([]);
    // One dark shape for each lord still to meet, and the words for whoever can't see them.
    expect(root.querySelectorAll('.mh-unmet')).toHaveLength(UNMET_ON_A_NEW_SAVE.length);
    expect(texts(root, '.mh-more-lords')).toEqual(['More lords join as you meet them.']);
    // Nobody else to put forward, so nothing is said about unlocking it, and no numbers yet.
    expect(allText(root)).not.toContain('Banner of Command');
    expect(root.querySelector('.mh-stats')).toBe(null);
  });

  it('a lord met before the upgrade stands there to read, and says what lets them lead', () => {
    const home = open(newSave(['Cael']));
    expect(camp(home.root)).toEqual(['Edric', 'Sera', 'Cael']);
    tapLord(home, 'Cael');
    expect(texts(card(home.root), 'h2')).toEqual(['Cael']);
    expect(texts(home.root, '.mh-locked')).toEqual([
      'Banner of Command, in Upgrades, lets another lord lead.',
    ]);
    expect(buttons(home.root)).not.toContain('Lead the run');
    expect(home.meta.getCommanderName?.() ?? 'Edric').toBe('Edric');
  });

  it('a lord is given a place from their own card, and the card then says so', () => {
    const home = open(metaWith(['Cael', 'Voss']));
    tapLord(home, 'Voss');
    expect(buttons(home.root)).toEqual(expect.arrayContaining(['Lead the run', 'Join as partner']));
    const press = (label) =>
      home.root
        .querySelectorAll('button')
        .find((b) => b.textContent === label)
        .click();
    press('Join as partner');
    expect(home.scene._getHealedLordSelection()).toMatchObject({
      commander: 'Edric',
      partner: 'Voss',
    });
    expect(card(home.root).textContent).toContain('Partner · Ranger');
    // A partner can still take the lead; the two then change places.
    expect(buttons(home.root)).not.toContain('Join as partner');
    press('Lead the run');
    const { commander, partner } = home.scene._getHealedLordSelection();
    expect(commander).toBe('Voss');
    expect(partner).not.toBe('Voss');
    expect(card(home.root).textContent).toContain('Commander · Ranger');
    expect(buttons(home.root)).not.toContain('Lead the run');
  });

  it('the page tabs hold pages only', () => {
    const root = render(newSave());
    const labels = root.querySelector('.mu-tabs').querySelectorAll('button');
    expect(labels.map((b) => b.textContent)).toEqual(['Lords', 'Skills', 'Wardrobe']);
    expect(labels.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Starting lords',
      'Starting skills',
      null,
    ]);
  });

  it('no unmet lord leaves a trace', () => {
    const root = render(metaWith([]));
    const said = [
      allText(root),
      ...root.querySelectorAll('button').map((b) => b.getAttribute('aria-label') || ''),
      ...root.querySelectorAll('button').map((b) => b.dataset.focus || ''),
    ].join(' ');
    for (const name of UNMET_ON_A_NEW_SAVE)
      expect(said.toLowerCase()).not.toContain(name.toLowerCase());
    expect(root.querySelector('.mh-more-lords')).not.toBe(null);
  });

  it('every lord stands in the camp once all are met, each once', () => {
    const root = render(metaWith(ALL));
    expect([...camp(root)].sort()).toEqual([...ALL].sort());
    expect(root.querySelector('.mh-more-lords')).toBe(null);
    expect(root.querySelectorAll('.mh-unmet')).toEqual([]);
  });

  it('shows who the open lord is, and what a friend the save has met says of them', () => {
    const [edric, voss] = ['Edric', 'Voss'].map((n) => gameData.lords.find((l) => l.name === n));
    const fresh = allText(render(metaWith([])));
    expect(fresh).toContain(edric.bio);
    expect(fresh).toContain(edric.remark.line);
    for (const [met, says] of [
      [['Voss'], false], // Rowan speaks of Voss, and this save has not met Rowan
      [['Voss', 'Rowan'], true],
    ]) {
      const home = open(metaWith(met));
      tapLord(home, 'Voss');
      const text = allText(home.root);
      expect(text).toContain(voss.bio);
      expect(text.includes(voss.remark.line)).toBe(says);
    }
  });
});

describe('Compendium and Reference menu: Lords', () => {
  const scene = () => ({
    cameras: { main: { centerX: 320, centerY: 240 } },
    add: {},
    input: { keyboard: { on() {}, off() {} } },
    events: { emit() {}, on() {}, off() {}, once() {} },
  });
  const LORDS_TAB = 5;

  it('lists met lords only; a lord met in any slot appears', () => {
    const overlay = new CompendiumOverlay(scene(), gameData, vi.fn());
    const names = () =>
      compendiumEntries(overlay, LORDS_TAB, 0, 'lords').map((entry) => entry.name);
    expect(names()).toEqual(['Edric', 'Sera']);
    const lines = compendiumEntries(overlay, LORDS_TAB, 0, 'lords')
      .flatMap((e) => e.lines)
      .join('\n');
    for (const name of UNMET_ON_A_NEW_SAVE) expect(lines).not.toContain(name);
    // Who they are closes the entry, after what they can do.
    const [edric] = compendiumEntries(overlay, LORDS_TAB, 0, 'lords');
    const lord = gameData.lords.find((l) => l.name === 'Edric');
    expect(edric.lines.at(-2)).toBe(lord.bio);
    expect(edric.lines.at(-1)).toContain(lord.remark.line);

    store.setItem(getMetaKey(3), JSON.stringify({ lordsMet: ['Astrid'] }));
    overlay._lordsItems = null; // what show() does on every open
    expect(names()).toEqual(['Edric', 'Sera', 'Astrid']);
    expect(overlay._getItemsForTab(LORDS_TAB).map((l) => l.name)).toEqual([
      'Edric',
      'Sera',
      'Astrid',
    ]);
  });
});
