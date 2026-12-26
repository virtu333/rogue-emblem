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

/** A slot-1 meta with every commander-choice tier, having met `met` besides the pair. */
function metaWith(met) {
  const meta = new MetaProgressionManager(gameData.metaUpgrades, getMetaKey(1));
  meta.milestones.add('beatHard');
  meta.purchasedUpgrades.legendary_heir = 1;
  meta.purchasedUpgrades.commander_choice = 1;
  meta.purchasedUpgrades.partner_choice = 1;
  meta.recordLordsMet(met);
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

  it('a new save lists Edric and Sera only, with no trace of the others', () => {
    for (const role of ['commander', 'partner']) {
      const root = render(metaWith([]), role);
      expect(cardNames(root)).toEqual(['Edric', 'Sera']);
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
    expect(cardNames(render(metaWith(['Cael'])))).toEqual(['Edric', 'Sera', 'Cael']);
    const root = render(metaWith(ALL));
    expect(cardNames(root)).toEqual(ALL);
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
