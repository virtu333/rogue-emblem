import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { CompendiumOverlay, TAB_DEFS } from '../src/ui/CompendiumOverlay.js';
import { compendiumEntries } from '../src/ui/ReferenceMenu.js';
import { OUT_OF_PRINT } from '../src/data/compendiumHints.js';
import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { getImbueStoneItems } from '../src/engine/ImbueSystem.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { buttonNames, installMenuDom, menuScene, press } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

// These tests count every catalog entry, so they read the Descent as on (a dark build lists
// fewer: tests/DescentReferenceGating.test.js).
const gameData = { ...loadGameData(), descent: { enabled: true } };

// Foes-tab boss gating reads act-reached milestones across all save slots via
// hasAnySlotMilestone → localStorage. Mock it so tests can seed unlock state.
const localStorageMock = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true });

const ALL_ACT_MILESTONES = [
  'reachedAct1',
  'reachedAct2',
  'reachedAct3',
  'reachedAct4',
  'reachedFinalBoss',
];

function seedSlotMilestones(slot, milestones) {
  localStorageMock.setItem(`emblem_rogue_slot_${slot}_meta`, JSON.stringify({ milestones }));
}

/** A save that has met these items / skills (the Compendium fills them in). */
function seedSeen({ itemsSeen = [], skillsSeen = [] }, slot = 2) {
  // As the current build saves discoveries: keys in purchasedUpgrades (CompendiumDiscovery.js).
  const purchasedUpgrades = {};
  for (const name of itemsSeen) purchasedUpgrades[`__seen_item:${name}`] = 0;
  for (const id of skillsSeen) purchasedUpgrades[`__seen_skill:${id}`] = 0;
  localStorageMock.setItem(`emblem_rogue_slot_${slot}_meta`, JSON.stringify({ purchasedUpgrades }));
}

function unlockAllActs(slot = 1) {
  seedSlotMilestones(slot, ALL_ACT_MILESTONES);
}

let dom;
beforeEach(() => {
  localStorageMock.clear();
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

const makeScene = menuScene;
const tabIndex = (key) => TAB_DEFS.findIndex((t) => t.key === key);
const linesOf = (key, item, data = gameData) =>
  new CompendiumOverlay(makeScene(), data, vi.fn())._entryLines(key, item).filter(Boolean);

/** The Compendium open on a category, with what its page shows. */
function open(data = gameData, key = 'weapons') {
  const overlay = new CompendiumOverlay(makeScene(), data, vi.fn());
  overlay.show();
  const menu = overlay.domMenu;
  menu.selectTab(tabIndex(key));
  return {
    overlay,
    menu,
    names: () => menu.list.querySelectorAll('strong').map((el) => el.textContent),
    page: () => menu.detail.textContent,
  };
}

// All but the closed Bard and its Dawn Dance (engine/ClosedContent.js).
const openClassCount = gameData.classes.length - 1;
const openSkillCount = gameData.skills.filter((s) => !s.retired).length - 1;

describe('CompendiumOverlay', () => {
  it('show() sets visible=true; hide() sets visible=false and calls onClose', () => {
    const onClose = vi.fn();
    const overlay = new CompendiumOverlay(makeScene(), gameData, onClose);
    overlay.show();
    expect(overlay.visible).toBe(true);
    overlay.hide();
    expect(overlay.visible).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("has its ten categories, then the save's records", () => {
    const { menu } = open();
    const strip = menu.surface.root.querySelector('nav');
    expect(buttonNames(strip)).toEqual([
      'Arms',
      'Skills',
      'Arts',
      'Class',
      'Items',
      'Lords',
      'Bless',
      'Terrain',
      'Affixes',
      'Foes',
      'Stats',
      'Run',
      'Deeds',
      'Places',
    ]);
  });

  it('Arms tab returns every weapon but those kept only for old saves', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(overlay._getItemsForTab(0).length).toBe(gameData.weapons.length - OUT_OF_PRINT.length);
  });

  it('Skills tab returns all skills from gameData', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(overlay._getItemsForTab(1).length).toBe(openSkillCount);
  });

  it('Arts tab returns all weapon arts from gameData', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(overlay._getItemsForTab(2).length).toBe(gameData.weaponArts.arts.length);
  });

  it('Class tab returns all classes from gameData', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(overlay._getItemsForTab(3).length).toBe(openClassCount);
  });

  it('Items tab returns consumables + accessories + whetstones + imbuing stones', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    // A retired accessory (the Longarm Bracer) waits for a save that found one: none here.
    const expected =
      gameData.consumables.length +
      gameData.accessories.filter((a) => a.retired !== true).length +
      gameData.whetstones.length +
      getImbueStoneItems(gameData.imbues).length;
    expect(overlay._getItemsForTab(4).length).toBe(expected);
  });

  it('Lords tab lists Edric and Sera until other lords are met, then every met lord', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(overlay._getItemsForTab(5).map((l) => l.name)).toEqual(['Edric', 'Sera']);
    localStorageMock.setItem(
      'emblem_rogue_slot_2_meta',
      JSON.stringify({
        lordsMet: gameData.lords.map((l) => l.name),
      }),
    );
    const later = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(later._getItemsForTab(5).length).toBe(gameData.lords.length);
  });

  it('Blessings tab returns every blessing but the retired cards (weight 0)', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    const shown = overlay._getItemsForTab(6);
    const retired = gameData.blessings.blessings.filter((b) => b.weight === 0);
    // Ember Lantern, Captain's Whistle, the old Chronicle, Kingmaker's Oath, Hollow Sun's Favor
    // and Standard of the Sun, and the Armory Stash card a starting gift replaced.
    expect(retired.map((b) => b.id).sort()).toEqual(
      [
        'armory_stash',
        'captains_whistle',
        'chronicle',
        'ember_lantern',
        'hollow_sun_favor',
        'kingmakers_oath',
        'standard_of_the_sun',
      ].sort(),
    );
    expect(shown.length).toBe(gameData.blessings.blessings.length - retired.length);
    for (const b of retired) expect(shown, b.id).not.toContain(b);
  });

  it('Terrain tab returns all terrain from gameData', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(overlay._getItemsForTab(7).length).toBe(gameData.terrain.length);
  });

  it('Affixes tab returns all affixes from gameData', () => {
    const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
    expect(overlay._getItemsForTab(8).length).toBe(gameData.affixes.affixes.length);
  });

  describe('sub-filters', () => {
    it('Arms "Sword" filter returns only sword-type weapons', () => {
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      overlay.activeTabIndex = 0; // Arms
      overlay.activeFilterIndex = 1; // "Sword"
      const filtered = overlay._getFilteredItems();
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.every((i) => i.type === 'Sword')).toBe(true);
    });

    it('Skills "Attack" filter maps to trigger on-attack', () => {
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      overlay.activeTabIndex = 1; // Skills
      overlay.activeFilterIndex = 4; // "Attack"
      const filtered = overlay._getFilteredItems();
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.every((i) => i.trigger === 'on-attack')).toBe(true);
    });

    it('Bless "T1" returns only tier-1 blessings', () => {
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      overlay.activeTabIndex = 6; // Bless
      overlay.activeFilterIndex = 1; // "T1"
      const filtered = overlay._getFilteredItems();
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.every((i) => i.tier === 1)).toBe(true);
    });

    it('Class "base" returns only base-tier classes', () => {
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      overlay.activeTabIndex = 3; // Class
      overlay.activeFilterIndex = 1; // "base"
      const filtered = overlay._getFilteredItems();
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.every((i) => i.tier === 'base')).toBe(true);
    });

    it('"All" filter returns all items', () => {
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      overlay.activeTabIndex = 0; // Arms
      overlay.activeFilterIndex = 0; // "All"
      expect(overlay._getFilteredItems().length).toBe(
        gameData.weapons.length - OUT_OF_PRINT.length,
      );
    });
  });

  describe('Foes tab (bestiary)', () => {
    const bossCount = Object.values(gameData.enemies.bosses).reduce((n, arr) => n + arr.length, 0);

    it('TAB_DEFS[9] is the Foes tab with All/Bosses/Classes filters', () => {
      expect(TAB_DEFS[9]).toEqual({
        label: 'Foes',
        key: 'foes',
        filters: ['All', 'Bosses', 'Classes'],
      });
    });

    it('returns all bosses (act-flattened) followed by all classes', () => {
      unlockAllActs();
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      const items = overlay._getItemsForTab(9);
      expect(bossCount).toBe(11);
      expect(items.length).toBe(bossCount + openClassCount);
      expect(items.slice(0, bossCount).every((i) => i._kind === 'boss')).toBe(true);
      expect(items.slice(bossCount).every((i) => i._kind === 'class')).toBe(true);
      expect(items[0]._actLabel).toBe('Act I');
      // Memoized: identities stable across calls
      expect(overlay._getItemsForTab(9)).toBe(items);
    });

    it('Bosses/Classes filters split the list', () => {
      unlockAllActs();
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      overlay.activeTabIndex = 9;
      overlay.activeFilterIndex = 1; // Bosses
      expect(overlay._getFilteredItems().length).toBe(bossCount);
      overlay.activeFilterIndex = 2; // Classes
      expect(overlay._getFilteredItems().length).toBe(openClassCount);
    });

    it('a boss entry says its act, class and level, then its lore', () => {
      const lore = 'He held the border for twenty years. No order ever came to relieve him.';
      const lines = linesOf('foes', {
        name: 'Iron Captain',
        className: 'Cavalier',
        level: 3,
        _kind: 'boss',
        _actLabel: 'Act I',
        lore,
      });
      const meta = lines.find((l) => l.includes('Act I'));
      expect(meta).toContain('Cavalier');
      expect(meta).toContain('Level 3');
      expect(lines.some((l) => l.includes(lore))).toBe(true);
    });

    it('a final boss names its difficulties; a class entry carries no such tag', () => {
      const entity = linesOf('foes', {
        name: 'The Entity',
        className: 'Entity',
        level: 20,
        difficultyFilter: ['hard', 'lunatic'],
        _kind: 'boss',
        _actLabel: 'Final',
        lore: 'It was here before the ritual. The ritual only taught it our names.',
      });
      // Modes by their names, not their ids.
      expect(entity.some((l) => l === 'Met on: Nightfall, Black Sun')).toBe(true);

      const klass = linesOf('foes', {
        name: 'Myrmidon',
        tier: 'base',
        moveType: 'Infantry',
        _kind: 'class',
        lore: 'Sword schools of the frontier teach speed first; armor is for the wealthy.',
      });
      expect(klass).toContain('Base class · Infantry');
      expect(klass.some((l) => l.includes('Met on'))).toBe(false);
    });

    it('a boss is found by a word of its lore', () => {
      unlockAllActs();
      const data = { ...gameData, enemies: structuredClone(gameData.enemies) };
      const boss = data.enemies.bosses.act1[0];
      boss.lore = 'He held the xyzzy pass alone.';
      const { menu, names, page } = open(data, 'foes');
      menu.setQuery('xyzzy');
      expect(names()).toEqual([boss.name]);
      expect(page()).toContain('He held the xyzzy pass alone.');
    });
  });

  describe('Foes tab boss gating', () => {
    const bossesOf = (overlay) => overlay._getFoesItems().filter((i) => i._kind === 'boss');
    const labelsOf = (overlay) => new Set(bossesOf(overlay).map((b) => b._actLabel));

    it('hides every boss on a fresh save but keeps all classes', () => {
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      expect(bossesOf(overlay)).toHaveLength(0);
      const classes = overlay._getFoesItems().filter((i) => i._kind === 'class');
      expect(classes.length).toBe(openClassCount);
    });

    it('reveals only the acts that have been reached', () => {
      seedSlotMilestones(1, ['reachedAct1', 'reachedAct2']);
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      expect(labelsOf(overlay)).toEqual(new Set(['Act I', 'Act II']));
    });

    it('gates the final boss behind reachedFinalBoss', () => {
      seedSlotMilestones(1, ['reachedAct4']);
      let overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      expect(labelsOf(overlay).has('Final')).toBe(false);

      seedSlotMilestones(1, ['reachedAct4', 'reachedFinalBoss']);
      overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      expect(labelsOf(overlay).has('Final')).toBe(true);
    });

    it('takes the cross-slot union so a milestone in another slot unlocks it', () => {
      // No registry meta (Title-screen access); milestone lives only in slot 2.
      seedSlotMilestones(2, ['reachedAct3']);
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      expect(labelsOf(overlay).has('Act III')).toBe(true);
    });

    it('never finds a hidden boss by search', () => {
      const data = { ...gameData, enemies: structuredClone(gameData.enemies) };
      data.enemies.bosses.act1[0].lore = 'He held the xyzzy pass alone.';
      const { menu, names } = open(data, 'foes'); // no milestones seeded → act1 boss hidden
      menu.setQuery('xyzzy');
      expect(names()).toEqual([]);
    });

    it('re-reads milestones on each show() (real-time unlock)', () => {
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      overlay.show();
      expect(bossesOf(overlay)).toHaveLength(0);
      overlay.hide();

      seedSlotMilestones(1, ['reachedAct1']);
      overlay.show();
      expect(labelsOf(overlay)).toEqual(new Set(['Act I']));
      overlay.hide();
    });

    it('shows the empty state under the Bosses filter on a fresh save', () => {
      const { menu, names, page } = open(gameData, 'foes');
      press(menu.surface.root, 'Bosses');
      expect(names()).toEqual([]);
      expect(page()).toContain('Nothing unlocked here yet.');
    });
  });

  describe('entry text', () => {
    it('weapons, blessings and items end on their lore; one without lore shows none', () => {
      const lore = 'Issued by the crate to the border levies.';
      const cases = {
        weapons: { name: 'Iron Sword', type: 'Sword', might: 5, hit: 95 },
        blessings: { id: 'test_bless', name: 'Test', tier: 1, description: '+3 Hit.' },
        items: { name: 'Test Ring', type: 'Accessory', effects: { STR: 1 } },
      };
      for (const [key, item] of Object.entries(cases)) {
        const told = linesOf(key, { ...item, lore });
        expect(
          told.filter((l) => l.includes(lore)),
          key,
        ).toHaveLength(1);
        expect(linesOf(key, item), key).toEqual(told.filter((l) => !l.includes(lore)));
      }
      // Lore is never cut short, however long.
      const long = 'x'.repeat(200);
      expect(linesOf('items', { ...cases.items, lore: long }).join('\n')).toContain(long);
    });

    it('a scroll names the art it teaches when it teaches no skill', () => {
      const artScroll = gameData.weapons.find(
        (w) => w.type === 'Scroll' && !w.skillId && w.teachesWeaponArtId,
      );
      expect(artScroll).toBeTruthy();
      const art = gameData.weaponArts.arts.find((a) => a.id === artScroll.teachesWeaponArtId);
      const lines = linesOf('weapons', artScroll);
      // By its name, never its id, and with what the art does.
      expect(lines).toContain(`Weapon art: ${art.name}`);
      expect(lines.some((l) => l.startsWith(`Cost: ${art.hpCost} HP`))).toBe(true);
      expect(lines.join('\n')).not.toContain(art.id);
    });

    it('a class lists its weapon proficiencies when stored as a string', () => {
      const klass = gameData.classes.find((c) => typeof c.weaponProficiencies === 'string');
      expect(klass).toBeTruthy();
      expect(linesOf('classes', klass).some((l) => l.includes(klass.weaponProficiencies))).toBe(
        true,
      );
    });

    it('accessories say their preventEnemyDouble and doubleThresholdReduction effects', () => {
      const text = (name) =>
        linesOf(
          'items',
          gameData.accessories.find((a) => a.name === name),
        ).join('\n');
      expect(text('Counter Seal')).toContain('Foes cannot make follow-up attacks');
      expect(text('Pursuit Ring')).toContain('Make follow-up attacks with 3 more Attack Speed');
    });

    it('a lord names their weapon, not the first character of promotionWeapons', () => {
      const lord = gameData.lords.find((l) => typeof l.weapon === 'string');
      expect(lord).toBeTruthy();
      expect(linesOf('lords', lord)).toContain(`Wields: ${lord.weapon}`);
    });

    it('a terrain says its numbers in whole words, and who cannot enter it', () => {
      const terrain = (name) => gameData.terrain.find((t) => t.name === name);
      expect(linesOf('terrain', terrain('Mountain')).slice(0, 5)).toEqual([
        'Avoid +30 · Defense +2',
        'Infantry: 3 Move',
        'Armored: cannot enter',
        'Cavalry: cannot enter',
        'Flying: 1 Move',
      ]);
      expect(linesOf('terrain', terrain('Plain'))[0]).toBe('Avoid 0 · Defense 0');
    });

    it('a row names its tier in words, never the bare number or the stored key', () => {
      const under = (key, name) => {
        const row = open(gameData, key)
          .menu.list.querySelectorAll('button')
          .find((b) => b.querySelector('strong')?.textContent === name);
        return row.textContent.slice(name.length);
      };
      expect(under('blessings', 'Keen Eye')).toBe('Tier 1');
      expect(under('affixes', 'Waller')).toBe('Tier 2');
      expect(under('classes', 'Myrmidon')).toBe('Base');
      expect(under('classes', 'Swordmaster')).toBe('Promoted');
    });

    it('every entry of every category has a name and some text', () => {
      localStorageMock.setItem(
        'emblem_rogue_slot_1_meta',
        JSON.stringify({
          milestones: ALL_ACT_MILESTONES,
          placesWalked: { the_breach: [1, '', 0] }, // Places has only the ones walked
        }),
      );
      const overlay = new CompendiumOverlay(makeScene(), gameData, vi.fn());
      for (const [i, { key }] of TAB_DEFS.entries()) {
        const entries = compendiumEntries(overlay, i, 0, key);
        expect(entries.length, key).toBeGreaterThan(0);
        for (const entry of entries) {
          expect(entry.name, key).toBeTruthy();
          expect(entry.lines.join(''), `${key}: ${entry.name}`).not.toBe('');
          expect(entry.lines.join('\n'), entry.name).not.toMatch(/undefined|\[object/);
        }
      }
    });
  });

  describe('search', () => {
    it('finds an entry by name and opens it', () => {
      seedSeen({ itemsSeen: ['Iron Sword'] });
      const { menu, names, page } = open();
      menu.setQuery('Iron Sword');
      expect(names()).toContain('Iron Sword');
      expect(page()).toContain('Iron Sword');
    });

    it('searches within the chosen filter and gives the list back when cleared', () => {
      seedSeen({ itemsSeen: ['Iron Sword', 'Iron Lance'] });
      const { menu, names } = open();
      press(menu.surface.root, 'Sword');
      const swords = names();
      menu.setQuery('Iron');
      expect(names()).toEqual(['Iron Sword']);
      menu.setQuery('');
      expect(names()).toEqual(swords);
    });

    it('says so when nothing matches', () => {
      const { menu, names, page } = open();
      menu.setQuery('zzzz_no_result_term');
      expect(names()).toEqual([]);
      expect(page()).toContain('No matching entries in this category.');
    });
  });

  describe('null-safety', () => {
    it('missing weaponArts/blessings/affixes returns empty arrays', () => {
      const sparseData = {
        ...gameData,
        weaponArts: undefined,
        blessings: undefined,
        affixes: undefined,
      };
      const overlay = new CompendiumOverlay(makeScene(), sparseData, vi.fn());
      expect(overlay._getItemsForTab(2)).toEqual([]); // Arts
      expect(overlay._getItemsForTab(6)).toEqual([]); // Bless
      expect(overlay._getItemsForTab(8)).toEqual([]); // Affixes
    });

    it('show() with sparse data does not throw', () => {
      const sparseData = {
        weapons: [],
        skills: [],
        classes: [],
        consumables: [],
        accessories: [],
        whetstones: [],
        lords: [],
        terrain: [],
      };
      const overlay = new CompendiumOverlay(makeScene(), sparseData, vi.fn());
      expect(() => overlay.show()).not.toThrow();
      overlay.hide();
    });
  });

  it('Escape closes it and goes no further', () => {
    const { overlay } = open();
    const event = dom.key('Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(overlay.visible).toBe(false);
  });
});

describe('PauseOverlay — Compendium integration', () => {
  function pauseMenu(extra = {}) {
    const onResume = vi.fn();
    const pause = new PauseOverlay(makeScene(), { onResume, gameData, ...extra });
    pause.show();
    return { pause, onResume, root: dom.host.querySelector('.mp-backdrop') };
  }

  it('hasActiveSubOverlay() is true while the Compendium is open; closing it clears that', () => {
    const { pause, root } = pauseMenu();
    press(root, 'Compendium');
    expect(pause.compendiumOverlay.visible).toBe(true);
    expect(pause.hasActiveSubOverlay()).toBe(true);
    expect(pause.closeActiveSubOverlay()).toBe(true);
    expect(pause.compendiumOverlay).toBeNull(); // onClose nulls it
    expect(pause.hasActiveSubOverlay()).toBe(false);
  });

  it('Escape closes the Compendium before Pause', () => {
    const { pause, onResume, root } = pauseMenu();
    press(root, 'Compendium');
    dom.key('Escape');
    expect(pause.compendiumOverlay).toBeNull();
    expect(pause.visible).toBe(true);
    expect(onResume).not.toHaveBeenCalled();
    pause.hide();
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('opening the Compendium dismisses an open confirmation', () => {
    const { pause, root } = pauseMenu({ onAbandon: vi.fn() });
    press(root, 'Abandon Run');
    expect(pause.confirmActions.length).toBeGreaterThan(0);
    pause.menuActions.find((a) => a.text === 'Compendium').activate();
    expect(pause.confirmActions).toHaveLength(0);
    expect(pause.compendiumOverlay.visible).toBe(true);
  });

  it('is not offered without game data', () => {
    expect(buttonNames(pauseMenu({ gameData: null }).root)).not.toContain('Compendium');
  });
});
