// While the Descent is dark (data/descent.json `enabled: false`, or no such file) a player
// can meet nothing of Act V, so Help and the Compendium must not teach or list it: the
// Court Circle page, the Circle Adept, the Hollowed and Greycord's "???" slot. With the
// Descent on they all appear; a save that has already met one keeps it. The flag is read
// through engine/DescentSwitch.js only. The shipped file has it on, so the dark data here
// is built by the test itself.
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { HELP_TABS, helpTabsFor } from '../src/data/helpContent.js';
import { HelpOverlay } from '../src/ui/HelpOverlay.js';
import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { CompendiumOverlay, TAB_DEFS } from '../src/ui/CompendiumOverlay.js';
import { compendiumEntries } from '../src/ui/ReferenceMenu.js';
import { OUT_OF_PRINT } from '../src/data/compendiumHints.js';
import { discoveryView } from '../src/engine/CompendiumDiscovery.js';
import { descentEntryShown, isDescentEnabled, isDescentOnly } from '../src/engine/DescentSwitch.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { installMenuDom, menuScene, press } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const store = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', {
  value: store,
  configurable: true,
  writable: true,
});
let dom;
beforeEach(() => {
  store.clear();
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

const base = loadGameData();
// Dark by absence: the game data with no descent.json at all (this tree ships it, switched on).
const { descent: _shippedDescent, ...dark } = base;
const darkByFlag = { ...base, descent: { enabled: false } };
const lit = { ...base, descent: { enabled: true } };

// The Arms tab lists every weapon but those kept only for old saves.
const LISTED_WEAPONS = base.weapons.length - OUT_OF_PRINT.length;

const HIDDEN_CLASSES = ['Circle Adept', 'Glasswalker', 'Hollowed'];
const HIDDEN_WEAPON = 'Greycord';
const BOSS_WEAPON = 'Foregone'; // the Lieutenant's, whose hall is the Descent's
const tab = (key) => TAB_DEFS.findIndex((t) => t.key === key);
const names = (list) => list.map((e) => e.name);

/** A Compendium view with a save that has met these items. */
function compendium(gameData, seenItems = []) {
  const view = Object.create(CompendiumOverlay.prototype);
  view.gameData = gameData;
  view._discovery = discoveryView({ items: seenItems });
  return view;
}

function helpTitles(tabs) {
  return tabs.flatMap((t) => t.pages.map((p) => p.title));
}

describe('the data tags', () => {
  it('marks exactly the five Descent-only entries', () => {
    expect(base.classes.filter(isDescentOnly).map((c) => c.name)).toEqual(HIDDEN_CLASSES);
    expect(base.weapons.filter(isDescentOnly).map((w) => w.name)).toEqual([
      HIDDEN_WEAPON,
      BOSS_WEAPON,
    ]);
  });

  it('the switch reads only an explicit true', () => {
    expect(isDescentEnabled(base)).toBe(true); // the shipped data.descent.json is on
    expect(isDescentEnabled(dark)).toBe(false);
    expect(isDescentEnabled(darkByFlag)).toBe(false);
    expect(isDescentEnabled({ ...base, descent: { enabled: 'yes' } })).toBe(false);
    expect(isDescentEnabled(lit)).toBe(true);
    expect(isDescentEnabled(null)).toBe(false);
  });

  it('descentEntryShown: a Descent entry needs the switch or a meeting; others always show', () => {
    const adept = base.classes.find((c) => c.name === 'Circle Adept');
    const mage = base.classes.find((c) => c.name === 'Mage');
    expect(descentEntryShown(adept, dark)).toBe(false);
    expect(descentEntryShown(adept, dark, true)).toBe(true);
    expect(descentEntryShown(adept, lit)).toBe(true);
    expect(descentEntryShown(mage, dark)).toBe(true);
  });
});

describe('Help', () => {
  it('shows the Court Circle, Vigil and Lieutenant pages only when the Descent is on', () => {
    for (const title of ['The Court Circle', 'The Vigil', "The Lieutenant's Sight"]) {
      expect(helpTitles(helpTabsFor(dark))).not.toContain(title);
      expect(helpTitles(helpTabsFor(darkByFlag))).not.toContain(title);
      expect(helpTitles(helpTabsFor(null))).not.toContain(title);
      expect(helpTitles(helpTabsFor(lit))).toContain(title);
      // The catalog keeps the page.
      expect(helpTitles(HELP_TABS)).toContain(title);
    }
    // Nothing else is dropped while dark.
    expect(helpTitles(helpTabsFor(dark)).length).toBe(helpTitles(HELP_TABS).length - 3);
  });

  const scene = (extra) => menuScene(extra);

  it('the overlay lists and searches the tabs it was given', () => {
    const search = (gameData) => {
      const overlay = new HelpOverlay(scene(), vi.fn(), gameData);
      overlay.show();
      overlay.domMenu.setQuery('court circle');
      const found = overlay.domMenu.list.querySelectorAll('.re-row').length > 0;
      overlay.hide();
      return found;
    };
    expect(helpTitles(new HelpOverlay(scene(), vi.fn(), dark).tabs)).not.toContain(
      'The Court Circle',
    );
    expect(search(dark)).toBe(false);
    expect(helpTitles(new HelpOverlay(scene(), vi.fn(), lit).tabs)).toContain('The Court Circle');
    expect(search(lit)).toBe(true);
  });

  it('a scene that owns the game data (the title) is read when none is passed', () => {
    expect(helpTitles(new HelpOverlay(scene({ gameData: lit }), vi.fn()).tabs)).toContain(
      'The Court Circle',
    );
    expect(helpTitles(new HelpOverlay(scene({ gameData: dark }), vi.fn()).tabs)).not.toContain(
      'The Court Circle',
    );
  });

  it("the pause menu hands Help the game data (its own, else its scene's)", () => {
    const open = (gameData, sceneData) => {
      const pause = new PauseOverlay(scene({ gameData: sceneData }), {
        onResume: vi.fn(),
        gameData,
      });
      pause.show();
      press(dom.host.querySelector('.mp-backdrop'), 'More Info');
      const titles = helpTitles(pause.helpOverlay.tabs);
      pause.hideForTransition();
      return titles;
    };
    expect(open(lit, undefined)).toContain('The Court Circle');
    expect(open(undefined, lit)).toContain('The Court Circle'); // the route map's pause
    expect(open(dark, undefined)).not.toContain('The Court Circle');
    expect(open(undefined, undefined)).not.toContain('The Court Circle');
  });
});

describe('the Compendium', () => {
  const classNames = (gameData, seen) =>
    names(compendium(gameData, seen)._getItemsForTab(tab('classes')));
  const armsNames = (gameData, seen) =>
    names(compendium(gameData, seen)._getItemsForTab(tab('weapons')));
  const foeClassNames = (gameData, seen) =>
    names(
      compendium(gameData, seen)
        ._getFoesItems()
        .filter((i) => i._kind === 'class'),
    );

  it('leaves out the Circle Adept, the Hollowed and Greycord while the Descent is off', () => {
    for (const gameData of [dark, darkByFlag]) {
      for (const n of HIDDEN_CLASSES) {
        expect(classNames(gameData)).not.toContain(n);
        expect(foeClassNames(gameData)).not.toContain(n);
      }
      expect(armsNames(gameData)).not.toContain(HIDDEN_WEAPON);
      expect(armsNames(gameData)).not.toContain(BOSS_WEAPON);
    }
    // Only those five, and the closed Bard, go: every other class and weapon is still listed.
    expect(classNames(dark)).toHaveLength(base.classes.length - 4);
    expect(armsNames(dark)).toHaveLength(LISTED_WEAPONS - 2);
    expect(foeClassNames(dark)).toHaveLength(base.classes.length - 4);
  });

  it('lists them with the Descent on', () => {
    for (const n of HIDDEN_CLASSES) {
      expect(classNames(lit)).toContain(n);
      expect(foeClassNames(lit)).toContain(n);
    }
    expect(armsNames(lit)).toContain(HIDDEN_WEAPON);
    expect(armsNames(lit)).toContain(BOSS_WEAPON);
    expect(classNames(lit)).toHaveLength(base.classes.length - 1);
    expect(armsNames(lit)).toHaveLength(LISTED_WEAPONS);
  });

  it('shows no "???" slot for Greycord, and counts the tab without it', () => {
    const rows = compendiumEntries(compendium(dark, ['Iron Sword']), tab('weapons'), 0, 'weapons');
    expect(rows).toHaveLength(LISTED_WEAPONS - 2);
    expect(rows.at(-1).lines.at(-1)).toBe(`1 of ${LISTED_WEAPONS - 2} found.`);
    const litRows = compendiumEntries(
      compendium(lit, ['Iron Sword']),
      tab('weapons'),
      0,
      'weapons',
    );
    expect(litRows).toHaveLength(LISTED_WEAPONS);
  });

  it('keeps an entry the save has already met, even while dark', () => {
    // Greycord met: the weapon row stays, and so does the Adept who carries it.
    expect(armsNames(dark, [HIDDEN_WEAPON])).toContain(HIDDEN_WEAPON);
    expect(classNames(dark, [HIDDEN_WEAPON])).toContain('Circle Adept');
    expect(foeClassNames(dark, [HIDDEN_WEAPON])).toContain('Circle Adept');
    // The Hollowed has no weapon of its own to have met it by: it stays out.
    expect(classNames(dark, [HIDDEN_WEAPON])).not.toContain('Hollowed');
    // Meeting some other weapon changes nothing.
    expect(armsNames(dark, ['Iron Sword'])).not.toContain(HIDDEN_WEAPON);
  });

  it('never finds a hidden entry by search', () => {
    // Every category searched, as a player would look for the word: the names it finds.
    const hit = (gameData, word) => {
      const overlay = new CompendiumOverlay(menuScene(), gameData, vi.fn());
      overlay.show();
      const menu = overlay.domMenu;
      const found = TAB_DEFS.flatMap((_, i) => {
        menu.selectTab(i);
        menu.setQuery(word);
        return menu.list
          .querySelectorAll('.re-row')
          .map((r) => r.querySelector('strong').textContent);
      });
      overlay.hide();
      return found;
    };
    expect(hit(dark, 'greycord')).toEqual([]);
    expect(hit(dark, 'hollowed')).toEqual([]);
    // Divine Flare's own rule names the class it strikes harder, as it does in the shop and in
    // battle; the class itself has no entry.
    expect(hit(dark, 'circle adept')).toEqual(['Divine Flare']);
    expect(hit(lit, 'hollowed')).toContain('Hollowed');
  });
});
