// The between-battles Roster (RosterOverlay over MobileRosterSheet): opening and closing it,
// driving it with a pad, and what its Equipment, Weapon arts and Convoy pages do to the run.
// Trades, discards and saving are in RosterSheetTrade / Discard / Persistence.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));

import { installMenuDom, press, makeEmitter } from './helpers/menuDom.js';
import { loadGameData } from './testData.js';
import { RosterOverlay } from '../src/ui/RosterOverlay.js';
import { RunManager } from '../src/engine/RunManager.js';
import { applyForge } from '../src/engine/ForgeSystem.js';
import { applyImbue, getImbueById } from '../src/engine/ImbueSystem.js';
import { lullForges } from '../src/engine/KeptForges.js';
import { createRecruitUnit } from '../src/engine/UnitManager.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  popInputScope,
  pushInputScope,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';

const gameData = loadGameData();
const weaponNamed = (name) => structuredClone(gameData.weapons.find((w) => w.name === name));
const itemNamed = (name) => structuredClone(gameData.consumables.find((c) => c.name === name));

function makeRun(count = 3) {
  const run = new RunManager(gameData);
  run.startRun();
  const fighter = gameData.classes.find((c) => c.name === 'Fighter');
  run.roster = run.roster.slice(0, Math.min(1, count));
  while (run.roster.length < count) {
    const unit = createRecruitUnit(
      { name: `Unit${run.roster.length + 1}`, level: 3 },
      fighter,
      gameData.weapons,
    );
    unit.faction = 'player';
    run.roster.push(unit);
  }
  run.scrolls = [];
  run.accessories = [];
  return run;
}

/** The Roster open on `unit` (its detail page), or on its overview when none is named. */
function open(run, { unit = run.roster[0], tab = 'stats', onClose = vi.fn() } = {}) {
  const scene = {
    gameData,
    runManager: run,
    events: makeEmitter(),
    registry: { get: () => null },
    textures: { exists: () => false },
    sys: { settings: { key: 'NodeMap' } },
  };
  const overlay = new RosterOverlay(scene, run, gameData, {
    onClose,
    ...(unit ? { initialUnit: unit } : {}),
  });
  overlay.show();
  const sheet = overlay._mobileSheet;
  if (tab !== 'stats') show(sheet, tab);
  return { overlay, sheet, scene, onClose };
}
function show(sheet, tab) {
  sheet.tab = tab;
  sheet.render();
}
const card = (sheet, title) =>
  sheet.root
    .querySelectorAll('.mr-item-card')
    .find((c) => c.querySelector('h4')?.textContent.startsWith(title));
const labels = (sheet) => sheet.root.querySelectorAll('button').map((b) => b.textContent);
const openTab = (sheet) =>
  sheet.root
    .querySelector('.mr-tabs')
    .querySelectorAll('button')
    .find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent;

beforeEach(() => {
  installMenuDom(vi);
  _resetInputFocus();
});
afterEach(() => {
  vi.unstubAllGlobals();
  _resetInputFocus();
});

describe('opening and closing the Roster', () => {
  it('tells the scene once, when it closes and never as it opens', () => {
    const { overlay, onClose, sheet } = open(makeRun());
    expect(onClose).not.toHaveBeenCalled();
    overlay.hide();
    overlay.hide();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sheet.root.isConnected).toBe(false);
    expect(overlay.visible).toBe(false);
  });

  it('opens on the unit it is given: the object, or the same unit by its id', () => {
    const run = makeRun();
    expect(open(run, { unit: run.roster[2] }).sheet.index).toBe(2);
    run.roster[1].unitUid = 'ru77';
    const copy = { ...run.roster[1] };
    expect(open(run, { unit: copy }).sheet.index).toBe(1);
  });

  it('opens on every unit at once when none is named, the last of a long roster included', () => {
    for (const count of [1, 14]) {
      const { sheet, overlay } = open(makeRun(count), { unit: null });
      const cards = sheet.root.querySelectorAll('button.mr-ov-card');
      expect(cards).toHaveLength(count);
      cards.at(-1).click();
      expect(sheet.index).toBe(count - 1);
      overlay.hide();
    }
  });

  it('opens with an empty roster, its convoy too', () => {
    const run = makeRun(0);
    run.addToConvoy(itemNamed('Poultice'));
    const { sheet, overlay } = open(run, { unit: null });
    expect(() => show(sheet, 'convoy')).not.toThrow();
    overlay.hide();
  });

  it('a unit that left the roster while the sheet was open is not shown again', () => {
    const run = makeRun(3);
    const { overlay } = open(run, { unit: null });
    const gone = run.roster.pop();
    overlay.show();
    expect(overlay._mobileSheet.root.textContent).not.toContain(gone.name);
    expect(overlay._mobileSheet.root.querySelectorAll('button.mr-ov-card')).toHaveLength(2);
  });
});

describe('the Roster on a pad', () => {
  const act = (action, payload) => dispatchInputAction(InputAction[action], payload);

  it('takes the pad while open and gives it back when closed', () => {
    const { overlay, sheet } = open(makeRun());
    expect(activeInputOwner()).toBe(sheet);
    overlay.hide();
    expect(activeInputOwner()).toBe(null);
  });

  it('a scene shutdown gives the pad back too', () => {
    const { scene, sheet, overlay } = open(makeRun());
    scene.events.emit('shutdown');
    expect(activeInputOwner()).toBe(null);
    expect(sheet.root.isConnected).toBe(false);
    expect(() => overlay.hide()).not.toThrow();
  });

  it('L1 and R1 step through the units, wrapping, each on its Stats', () => {
    const { sheet } = open(makeRun(3), { tab: 'gear' });
    act('NEXT_UNIT');
    expect([sheet.index, openTab(sheet)]).toEqual([1, 'Stats']);
    act('NEXT_UNIT');
    act('NEXT_UNIT');
    expect(sheet.index).toBe(0);
    act('PREV_UNIT');
    expect(sheet.index).toBe(2);
  });

  it('left and right change the page and keep the unit', () => {
    const run = makeRun(14);
    const { sheet } = open(run, { unit: run.roster[13] });
    expect(openTab(sheet)).toBe('Stats');
    act('NAVIGATE', { dx: 1 });
    expect(openTab(sheet)).not.toBe('Stats');
    act('NAVIGATE', { dx: -1 });
    expect(openTab(sheet)).toBe('Stats');
    expect(sheet.index).toBe(13);
  });

  it('Confirm presses what is focused: a convoy item is withdrawn', () => {
    const run = makeRun(2);
    run.roster[0].inventory = [];
    run.addToConvoy(weaponNamed('Iron Sword'));
    const { sheet } = open(run, { tab: 'convoy' });
    for (let i = 0; i < 40 && document.activeElement?.textContent !== 'Withdraw'; i++)
      act('NAVIGATE', { dy: 1 });
    expect(document.activeElement.textContent).toBe('Withdraw');
    act('CONFIRM');
    expect(run.getConvoyItems().weapons).toHaveLength(0);
    expect(run.roster[0].inventory.map((w) => w.name)).toEqual(['Iron Sword']);
    expect(sheet.root.isConnected).toBe(true);
  });

  it('a picker over the Roster owns the pad: L1/R1 keep the unit, Cancel closes only it', () => {
    const run = makeRun(3);
    run.scrolls = [structuredClone(gameData.weapons.find((w) => w.type === 'Scroll' && w.skillId))];
    const { sheet, overlay } = open(run, { tab: 'gear' });
    sheet.teachScroll(run.scrolls[0]);
    expect(activeInputOwner()).toBe(sheet.picker.surface);
    act('NEXT_UNIT');
    expect(sheet.index).toBe(0);
    // The stick walks the choices and Confirm takes the focused one.
    act('NAVIGATE', { dy: 1 });
    act('CONFIRM');
    expect(sheet.picker.selected).toBe(run.roster[1]);
    act('CANCEL');
    expect(sheet.picker).toBeNull();
    expect(run.scrolls).toHaveLength(1);
    expect(activeInputOwner()).toBe(sheet);
    expect(overlay.visible).toBe(true);
  });

  it('Cancel steps back to the overview, then closes', () => {
    const { overlay, onClose } = open(makeRun(3));
    act('CANCEL');
    expect(overlay.visible).toBe(true);
    act('CANCEL');
    expect(overlay.visible).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(activeInputOwner()).toBe(null);
  });

  it('over a church or shop it covers the menu below and uncovers it exactly once', () => {
    const cover = [];
    const parent = {};
    pushInputScope(
      parent,
      () => {},
      (isTop) => cover.push(isTop),
    );
    cover.length = 0; // the parent's own gain
    const { sheet } = open(makeRun(2), { unit: null });
    expect(activeInputOwner()).toBe(sheet);
    expect(cover).toEqual([false]);
    act('CANCEL');
    expect(activeInputOwner()).toBe(parent);
    expect(cover).toEqual([false, true]);
    popInputScope(parent);
  });
});

describe('the Equipment page', () => {
  it('stores a supply in the convoy', () => {
    const run = makeRun();
    const unit = run.roster[0];
    unit.inventory = [];
    unit.consumables = [itemNamed('Poultice')];
    const { sheet } = open(run, { tab: 'gear' });
    press(card(sheet, 'Poultice'), 'Store');
    expect(unit.consumables).toHaveLength(0);
    expect(run.getConvoyCounts().consumables).toBe(1);
  });

  it("stores a unit's last weapon after saying so, and leaves it unarmed", () => {
    const run = makeRun();
    const unit = run.roster[0];
    const sword = weaponNamed('Iron Sword');
    unit.inventory = [sword];
    unit.weapon = sword;
    unit.consumables = [];
    const { sheet } = open(run, { tab: 'gear' });
    expect(card(sheet, 'Iron Sword').textContent).toContain(`Leaves ${unit.name} unarmed`);
    press(card(sheet, 'Iron Sword'), 'Store');
    expect(unit.inventory).toEqual([]);
    expect(unit.weapon).toBeNull();
    // addToConvoy stores its own copy (with a uid).
    expect(run.convoy.weapons.map((w) => w.name)).toEqual(['Iron Sword']);
  });

  const pendant = () => ({ name: 'Fatethread Pendant', type: 'Accessory', effects: { LCK: 5 } });
  const powerRing = () => ({ name: 'Power Ring', type: 'Accessory', effects: { STR: 2 } });

  it('offers Equip on every accessory in the pool, and Unequip only when one is worn', () => {
    const run = makeRun();
    const unit = run.roster[0];
    unit.accessory = null;
    run.accessories = Array.from({ length: 10 }, (_, i) => ({ ...powerRing(), name: `Ring ${i}` }));
    const bare = open(run, { tab: 'gear' });
    expect(labels(bare.sheet).filter((l) => l === 'Equip accessory')).toHaveLength(10);
    expect(labels(bare.sheet)).not.toContain('Unequip accessory');
    bare.overlay.hide();

    unit.accessory = powerRing();
    run.accessories = [pendant()];
    const { sheet } = open(run, { tab: 'gear' });
    expect(labels(sheet)).toContain('Unequip accessory');
    expect(labels(sheet)).toContain('Equip accessory');
  });

  it('equipping another accessory returns the worn one to the pool', () => {
    const run = makeRun();
    const unit = run.roster[0];
    unit.accessory = { name: 'Old Charm', type: 'Accessory', effects: {} };
    run.accessories = [pendant()];
    const { sheet } = open(run, { tab: 'gear' });
    press(card(sheet, 'Fatethread Pendant'), 'Equip accessory');
    expect(unit.accessory?.name).toBe('Fatethread Pendant');
    expect(run.accessories.map((a) => a.name)).toEqual(['Old Charm']);
  });

  it('names the arts bound to a weapon on its card, and none on a plain one', () => {
    const run = makeRun();
    const unit = run.roster[0];
    const bound = weaponNamed('Iron Sword');
    bound.weaponArtIds = ['sword_precise_cut'];
    bound.weaponArtSources = ['scroll'];
    unit.inventory = [bound, weaponNamed('Steel Sword')];
    unit.weapon = bound;
    const { sheet } = open(run, { tab: 'gear' });
    expect(card(sheet, 'Iron Sword').textContent).toContain('Weapon art: Precise Cut');
    expect(card(sheet, 'Steel Sword').textContent).not.toContain('Weapon art:');
  });
});

describe('what an item card says', () => {
  const gear = (items) => {
    const run = makeRun();
    const unit = run.roster[0];
    unit.inventory = items;
    unit.weapon = null;
    return open(run, { tab: 'gear' }).sheet;
  };
  const tiles = (node) =>
    Object.fromEntries(
      node
        .querySelectorAll('.rd-tile')
        .map((tile) => [tile.children[0].textContent, tile.children[1].textContent]),
    );
  // What the card says before a tap: the story waits behind its ⓘ.
  const lines = (node) =>
    node.children.filter((n) => n.tagName === 'P' && !n.hidden).map((p) => p.textContent);

  const forges = (node) => {
    const fold = node.querySelector('.forge-card');
    return {
      title: fold.querySelector('.fold-title').textContent,
      count: fold.querySelector('.fold-glance').textContent,
      stats: Object.fromEntries(
        fold
          .querySelectorAll('.rd-tile')
          .map(({ children: [label, value, pips] }) => [
            label.textContent,
            [value.textContent, pips.getAttribute('aria-label')],
          ]),
      ),
    };
  };

  it('a weapon that strikes twice says so in a sentence, not only on its tag', () => {
    expect(lines(card(gear([weaponNamed('Twinsworn')]), 'Twinsworn'))).toContain(
      'Each of its attacks strikes twice in a row, attacking or countering.',
    );
  });

  it("a staff's reach and uses stand in tiles, over what it does, once", () => {
    const solace = card(gear([weaponNamed('Solace')]), 'Solace');
    expect(tiles(solace)).toEqual({ Range: '1', Uses: '2/2' });
    expect(lines(solace)).toEqual(['Heals MAG + 10 HP']);
  });

  it('an imbue reads as a rule; the forges fold into a card of what each stat gained', () => {
    const sword = weaponNamed('Steel Sword');
    applyForge(sword, 'might');
    applyForge(sword, 'weight');
    applyImbue(sword, getImbueById(gameData.imbues, 'venom'));
    const shown = card(gear([sword]), sword.name);
    expect(lines(shown)).toHaveLength(1);
    expect(lines(shown)[0]).toMatch(/^Venomous Foe loses \d+ HP/);
    expect(forges(shown)).toEqual({
      title: 'Forges',
      count: '2/15',
      stats: {
        Might: ['+1', '1 of 5 forged'],
        Hit: ['\u2013', '0 of 5 forged'],
        Crit: ['\u2013', '0 of 5 forged'],
        Weight: ['\u22121', '1 of 5 forged'],
      },
    });
  });

  it("an NG+ weapon's sleeping forges take their slots without being counted as gained", () => {
    const sword = weaponNamed('Silver Sword');
    for (const stat of ['might', 'might', 'crit']) applyForge(sword, stat);
    lullForges(sword, 1);
    const shown = forges(card(gear([sword]), sword.name));
    expect(shown.count).toBe('3/15 · 2 asleep');
    expect(shown.stats.Might).toEqual(['+1', '1 of 5 forged, 1 asleep']);
    expect(shown.stats.Crit).toEqual(['\u2013', '0 of 5 forged, 1 asleep']);
  });

  it('a tap opens every comparison on the page, forges apart, and the next hero keeps it', () => {
    const run = makeRun();
    for (const unit of run.roster.slice(0, 2)) {
      unit.proficiencies = [{ type: 'Sword', rank: 'Prof' }];
      const forged = weaponNamed('Steel Sword');
      applyForge(forged, 'might');
      unit.inventory = [weaponNamed('Iron Sword'), forged, weaponNamed('Silver Sword')];
      unit.weapon = unit.inventory[0];
    }
    const { sheet } = open(run, { tab: 'gear' });
    const state = (kind) => sheet.root.querySelectorAll(kind).map((fold) => fold.open);
    const tap = (n) => sheet.root.querySelectorAll('.mr-compare')[n].querySelector('summary');
    expect(state('.mr-compare')).toEqual([false, false]);
    tap(1).click();
    expect(state('.mr-compare')).toEqual([true, true]);
    expect(state('.forge-card')).toEqual([false]);
    sheet.index = 1;
    sheet.render();
    expect(state('.mr-compare')).toEqual([true, true]);
    tap(0).click();
    expect(state('.mr-compare')).toEqual([false, false]);
    sheet.render();
    expect(state('.mr-compare')).toEqual([false, false]);
  });

  it('several weapon arts each fold out, with the shared rules offered once', () => {
    const sword = weaponNamed('Silver Sword');
    sword.weaponArtIds = ['sword_precise_cut', 'sword_seal_speed', 'sword_poison_strike'];
    const silver = card(gear([sword]), 'Silver Sword');
    expect(silver.querySelectorAll('.item-art-details')).toHaveLength(3);
    expect(silver.querySelectorAll('.item-art-help')).toHaveLength(1);
    // One heading for them all; each line is the art's name and its price.
    expect(silver.querySelectorAll('.item-art-heading')).toHaveLength(1);
    expect(
      silver
        .querySelectorAll('.item-art-details')
        .map((art) => art.querySelector('summary').textContent),
    ).toEqual(['Precise Cut−2 HP', 'Hamstring−6 HP', 'Poison Strike−5 HP']);
  });
});

describe('the Convoy page', () => {
  it('withdraws a supply into the bag', () => {
    const run = makeRun();
    const unit = run.roster[0];
    unit.consumables = [];
    run.addToConvoy(itemNamed('Poultice'));
    const { sheet } = open(run, { tab: 'convoy' });
    press(card(sheet, 'Poultice'), 'Withdraw');
    expect(unit.consumables.map((c) => c.name)).toEqual(['Poultice']);
    expect(run.getConvoyCounts().consumables).toBe(0);
  });

  it('lists a full convoy whole, and follows it as it empties', () => {
    const run = makeRun();
    for (let i = 0; i < 20; i++) run.addToConvoy(weaponNamed('Iron Sword'));
    const held = run.getConvoyCounts().weapons;
    expect(held).toBeGreaterThan(5);
    const { sheet } = open(run, { tab: 'convoy' });
    expect(sheet.root.querySelectorAll('.mr-item-card')).toHaveLength(held);
    while (run.convoy.weapons.length) run.takeFromConvoy('weapon', 0);
    sheet.render();
    expect(card(sheet, 'Iron Sword')).toBeUndefined();
  });
});

describe('binding a weapon-art scroll', () => {
  const FULL = ['legend_gemini_tempest', 'custom_art_a', 'custom_art_b'];
  const preciseCut = () => ({
    name: 'Precise Cut Scroll',
    type: 'Scroll',
    teachesWeaponArtId: 'sword_precise_cut',
    allowedWeaponTypes: ['Sword'],
  });

  /** The scroll's picker open over a sword holding `arts`. */
  function binding(arts = []) {
    const run = makeRun();
    const unit = run.roster[0];
    const sword = weaponNamed('Iron Sword');
    if (arts.length) {
      sword.weaponArtIds = [...arts];
      sword.weaponArtSources = arts.map((_, i) => (i ? 'scroll' : 'innate'));
      sword.weaponArtId = arts[0];
      sword.weaponArtSource = 'innate';
    }
    unit.inventory = [sword];
    unit.weapon = sword;
    run.scrolls = [preciseCut()];
    const { sheet } = open(run);
    sheet.bindArt(run.scrolls[0]);
    return { run, unit, sword, sheet };
  }
  const unchanged = ({ run, sword }, arts = FULL) => {
    expect(run.scrolls).toHaveLength(1);
    expect(sword.weaponArtIds).toEqual(arts);
    expect(sword.weaponArtSources).toEqual(['innate', 'scroll', 'scroll']);
    expect([sword.weaponArtId, sword.weaponArtSource]).toEqual([arts[0], 'innate']);
  };

  it('binds to a weapon with room and uses the scroll', async () => {
    const { run, sword, sheet } = binding();
    await sheet.picker.confirm();
    expect(sword.weaponArtIds).toEqual(['sword_precise_cut']);
    expect(sword.weaponArtSources).toEqual(['scroll']);
    expect([sword.weaponArtId, sword.weaponArtSource]).toEqual(['sword_precise_cut', 'scroll']);
    expect(run.scrolls).toHaveLength(0);
    expect(sheet.picker).toBeNull();
  });

  it('a full weapon asks which art goes, names both, and swaps one for one scroll', async () => {
    const at = binding(FULL);
    await at.sheet.picker.confirm();
    unchanged(at); // choosing the weapon alone changes nothing
    const { picker } = at.sheet;
    expect(picker.choices.map((c) => c.id)).toEqual(FULL);
    const words = picker.preview(picker.choices[0]);
    expect(words).toMatch(/REMOVE[\s\S]*ADD[\s\S]*Precise Cut/);
    picker.selected = picker.choices[0];
    await picker.confirm();
    expect(at.run.scrolls).toHaveLength(0);
    expect(at.sword.weaponArtIds).toEqual(['sword_precise_cut', 'custom_art_a', 'custom_art_b']);
    expect(at.sword.weaponArtSources).toEqual(['scroll', 'scroll', 'scroll']);
    expect([at.sword.weaponArtId, at.sword.weaponArtSource]).toEqual([
      'sword_precise_cut',
      'scroll',
    ]);
  });

  it('replaces only the chosen slot and keeps the others in order', async () => {
    const at = binding(['legend_gemini_tempest', 'sword_comet_edge', 'custom_art_b']);
    await at.sheet.picker.confirm();
    at.sheet.picker.selected = at.sheet.picker.choices[1];
    await at.sheet.picker.confirm();
    expect(at.sword.weaponArtIds).toEqual([
      'legend_gemini_tempest',
      'sword_precise_cut',
      'custom_art_b',
    ]);
    expect(at.sword.weaponArtSources).toEqual(['innate', 'scroll', 'scroll']);
  });

  it('Back from the replacement, then Close, changes nothing', async () => {
    const at = binding(FULL);
    await at.sheet.picker.confirm();
    press(at.sheet.picker.surface.root, 'Back');
    expect(at.sheet.picker.choices[0].weapon).toBe(at.sword);
    press(at.sheet.picker.surface.root, 'Close');
    expect(at.sheet.picker).toBeNull();
    unchanged(at);
  });

  it('a scroll that is gone by the confirmation changes no weapon', async () => {
    const at = binding(FULL);
    await at.sheet.picker.confirm();
    const [scroll] = at.run.scrolls.splice(0);
    await at.sheet.picker.confirm();
    expect(at.sheet.picker.surface.root.textContent).toContain('Scroll is no longer available.');
    at.run.scrolls.push(scroll);
    unchanged(at);
  });

  it('writes over the weapon as it is at the confirmation, not as it was when asked', async () => {
    const at = binding(FULL);
    await at.sheet.picker.confirm();
    at.sword.weaponArtIds = ['legend_gemini_tempest', 'custom_art_a', 'custom_art_z'];
    at.sheet.picker.selected = at.sheet.picker.choices[0];
    await at.sheet.picker.confirm();
    expect(at.run.scrolls).toHaveLength(0);
    expect(at.sword.weaponArtIds).toEqual(['sword_precise_cut', 'custom_art_a', 'custom_art_z']);
    expect(at.sword.weaponArtSources).toEqual(['scroll', 'scroll', 'scroll']);
  });

  it('a slot that changed since it was chosen is asked again, nothing lost', async () => {
    const at = binding(FULL);
    await at.sheet.picker.confirm();
    at.sheet.picker.selected = at.sheet.picker.choices[1];
    at.sword.weaponArtIds = ['legend_gemini_tempest', 'custom_art_z', 'custom_art_b'];
    await at.sheet.picker.confirm();
    expect(at.sheet.picker.surface.root.textContent).toContain('Choose a slot again');
    unchanged(at, ['legend_gemini_tempest', 'custom_art_z', 'custom_art_b']);
  });

  it('lists every team scroll on the Skills page, however many', () => {
    const run = makeRun();
    run.scrolls = gameData.weapons
      .filter((w) => w.type === 'Scroll')
      .slice(0, 12)
      .map((w) => structuredClone(w));
    const { sheet } = open(run, { tab: 'skills' });
    for (const scroll of run.scrolls) expect(card(sheet, scroll.name), scroll.name).toBeTruthy();
  });
});

describe('Gaspar, the special character', () => {
  function gaspar() {
    const run = new RunManager(gameData);
    run.startRun();
    return { run, unit: run.roster.find((u) => u.specialCharId) };
  }

  it('his Stats page tells his whole trait and his whole story', () => {
    const { run, unit } = gaspar();
    const { sheet } = open(run, { unit });
    const text = sheet.root.textContent;
    expect(text).toContain('Campaign Veteran');
    expect(text).toContain('Home-base growth upgrades count half');
    expect(text).toContain('Cannot reclass or promote again');
    expect(text).toContain(gameData.specialChars.find((d) => d.id === unit.specialCharId).bio);
  });

  it('his refusal of a seal is read from his card, and reading it spends no line', () => {
    const { run, unit } = gaspar();
    const seal = structuredClone(gameData.consumables.find((c) => c.effect === 'promote'));
    unit.consumables = [seal];
    run.convoy.consumables.push(structuredClone(seal));
    const before = structuredClone(run.narrativeSeen);
    const { sheet } = open(run, { unit, tab: 'gear' });
    for (let i = 0; i < 3; i++) {
      show(sheet, 'gear');
      show(sheet, 'convoy');
    }
    show(sheet, 'gear');
    const promote = card(sheet, seal.name)
      .querySelectorAll('button')
      .find((b) => b.textContent === 'Promote');
    expect(promote.disabled).toBe(true);
    expect(card(sheet, seal.name).querySelector('small').textContent).toBeTruthy();
    expect(run.narrativeSeen).toEqual(before);
    expect(unit.consumables).toContain(seal);
  });
});
