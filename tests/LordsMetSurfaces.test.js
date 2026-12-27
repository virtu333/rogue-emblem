// Lords met (playtest 2026-09-29, row 15): the home base's Starting lords tab, the
// Compendium and the Reference menu list only lords this save has met; an unmet lord's name and portrait never reach the page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { MobileHomeBase } from '../src/ui/MobileHomeBase.js';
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

describe('phone home base: Starting lords', () => {
  function render(meta, role = 'commander') {
    installFakeDom(vi);
    const home = Object.create(MobileHomeBase.prototype);
    Object.assign(home, {
      meta,
      role,
      tab: 'lords',
      visible: true,
      onboarding: [],
      root: document.createElement('section'),
      scene: {
        gameData,
        _getHealedLordSelection: () =>
          HomeBaseScene.prototype._getHealedLordSelection.call({ meta, gameData }),
      },
    });
    home.render();
    return home.root;
  }
  const cardNames = (root) =>
    root.querySelectorAll('.mh-lord').map((b) => b.querySelector('strong').textContent);

  const pairNames = (root) =>
    root.querySelectorAll('.mh-role').map((b) => b.querySelector('strong').textContent);
  const texts = (root, sel) => root.querySelectorAll(sel).map((n) => n.textContent);

  it('a new save shows Edric and Sera as its pair, ready to read, and nobody greyed out', () => {
    for (const [role, change] of [
      ['commander', 'who leads'],
      ['partner', 'your partner'],
    ]) {
      const root = render(newSave(), role);
      expect(pairNames(root)).toEqual(['Edric', 'Sera']);
      expect(texts(root, '.mh-role span')).toEqual(['Commander', 'Partner']);
      expect(root.querySelectorAll('.mh-role').map((b) => b.disabled ?? false)).toEqual([
        false,
        false,
      ]);
      expect(cardNames(root)).toEqual([]);
      // With nobody else to put forward there is nothing to unlock yet: one line says how it goes.
      expect(allText(root)).not.toContain('Unlock ');
      expect(root.querySelector('.mh-more-lords').textContent).toBe(
        `More lords join as you meet them. You can change ${change} in Upgrades.`,
      );
    }
  });

  it('a lord met before the upgrade is greyed, with what opens the place', () => {
    for (const [role, upgrade] of [
      ['commander', 'Banner of Command'],
      ['partner', 'Chosen Companions'],
    ]) {
      const root = render(newSave(['Cael']), role);
      expect(cardNames(root)).toEqual(['Cael']);
      expect(root.querySelectorAll('.mh-lord').map((b) => b.disabled)).toEqual([true]);
      expect(allText(root)).toContain(`Unlock ${upgrade} in Upgrades`);
    }
  });

  it('the page tabs hold pages only; the pair stands apart, on the two pages it belongs to', () => {
    const root = render(newSave());
    const labels = root.querySelector('.mu-tabs').querySelectorAll('button');
    expect(labels.map((b) => b.textContent)).toEqual(['Lords', 'Skills', 'Wardrobe']);
    expect(labels.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Starting lords',
      'Starting skills',
      null,
    ]);
    expect(root.querySelector('.mu-tabs').querySelectorAll('.mh-role')).toEqual([]);
  });

  it('no unmet lord leaves a trace', () => {
    for (const role of ['commander', 'partner']) {
      const root = render(metaWith([]), role);
      const text = allText(root);
      for (const name of UNMET_ON_A_NEW_SAVE) {
        expect(text).not.toContain(name);
        expect(text.toLowerCase()).not.toContain(`lord_${name.toLowerCase()}`);
      }
      expect(root.querySelector('.mh-more-lords')?.textContent).toBe(
        'More lords join as you meet them.',
      );
    }
  });

  it('a met lord appears (lords.json order) and every lord once all are met', () => {
    // The one already in the place is above, never listed again; the partner may take command.
    expect(cardNames(render(metaWith(['Cael'])))).toEqual(['Sera', 'Cael']);
    expect(cardNames(render(metaWith(['Cael']), 'partner'))).toEqual(['Cael']);
    const root = render(metaWith(ALL));
    expect(cardNames(root)).toEqual(ALL.filter((n) => n !== 'Edric'));
    expect(root.querySelector('.mh-more-lords')).toBe(null);
  });

  it('shows who the chosen lord is, and what a friend the save has met says of them', () => {
    const [edric, voss] = ['Edric', 'Voss'].map((n) => gameData.lords.find((l) => l.name === n));
    const fresh = allText(render(metaWith([])));
    expect(fresh).toContain(edric.bio);
    expect(fresh).toContain(edric.remark.line);
    for (const [met, says] of [
      [['Voss'], false], // Rowan speaks of Voss, and this save has not met Rowan
      [['Voss', 'Rowan'], true],
    ]) {
      const meta = metaWith(met);
      expect(meta.setCommander('Voss')).toBe(true);
      const text = allText(render(meta));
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
