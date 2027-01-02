// The Iron Wall's page, its question and its letter, and the Places list, as a player meets them
// in the Compendium (docs/specs/profiles.md, named-places.md; ui/profilePage.js,
// placeReference.js). The rules behind them: tests/Profiles.test.js.
//
// Ways this can fail: his page tells his story before he is met; a blank looks filled; the
// question offers a skill this save never found, or takes an answer that isn't saved; a page
// read from the title screen asks what no save could keep; a place not seen yet is named, or a
// line the player hasn't reached is shown.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompendiumOverlay, TAB_DEFS } from '../src/ui/CompendiumOverlay.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { placeById, placesOf } from '../src/engine/PlaceNames.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { installMenuDom, menuScene, press } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const store = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', { value: store, writable: true });
const data = loadGameData();
const WALL = 'Iron Wall';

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

/** A save that reached Act III, as slot 1. */
function save({ met = true, places = {}, skills = [] } = {}) {
  const meta = new MetaProgressionManager(data.metaUpgrades, getMetaKey(1));
  for (const act of ['reachedAct1', 'reachedAct2', 'reachedAct3']) meta.recordMilestone(act);
  meta.placesWalked = places;
  meta.skillsSeen = skills;
  if (met) meta.meetProfile(WALL);
  return meta;
}

/** The Compendium on a category: with `meta` open, or from the title screen. */
function open(tab, meta = null) {
  const scene = menuScene({ registry: { meta } });
  const overlay = new CompendiumOverlay(scene, data, vi.fn());
  overlay.show();
  const menu = overlay.domMenu;
  menu.selectTab(TAB_DEFS.findIndex(({ key }) => key === tab));
  const rows = () => menu.list.querySelectorAll('strong').map((el) => el.textContent);
  return {
    menu,
    rows,
    /** The page of the entry with this name. */
    page(name) {
      const row = menu.list
        .querySelectorAll('button')
        .find((b) => b.querySelector('strong')?.textContent === name);
      row.click();
      return menu.detail;
    },
  };
}
const question = () => dom.doc.body.querySelector('.pf-question');

describe('his page', () => {
  it('is a ??? row until he is met', () => {
    const { rows } = open('foes', save({ met: false }));
    expect(rows()).not.toContain(WALL);
    expect(rows()).toContain('???');
  });

  it('shows what is known and a hint for what is not', () => {
    const meta = save({ places: { the_breach: [1, '', 0] } });
    const page = open('foes', meta).page(WALL);
    expect(page.textContent).toContain('1 of 5');
    expect(page.querySelectorAll('.pf-clue')).toHaveLength(5);
    expect(page.querySelectorAll('.is-blank')).toHaveLength(4);
    expect(page.textContent).toContain('The Breach');
    expect(page.textContent).toContain('A rider stopped at an inn.');
    expect(page.textContent).not.toMatch(/Defiant|Bertil|letter with a crown/);
  });

  it('asks nothing when no save is open', () => {
    save();
    const page = open('foes').page(WALL);
    expect(page.textContent).toContain('Open a save to answer.');
    expect(page.querySelectorAll('button').map((b) => b.textContent)).not.toContain(
      'Choose a skill',
    );
  });

  it('opens the letter the Dark Rider carried', () => {
    const meta = save();
    meta.recordBossSlain('Dark Rider');
    press(open('foes', meta).page(WALL), 'Read the letter');
    expect(dom.doc.body.querySelector('.pf-letter').textContent).toContain(
      'To Bertil Stane, at the north wall.',
    );
  });

  it('carries his own name once he has been talked to', () => {
    const meta = save();
    meta.nameProfile(WALL);
    const view = open('foes', meta);
    expect(view.rows()).not.toContain(WALL);
    expect(view.page('Bertil Stane').textContent).toContain('5 of 5');
  });
});

describe('the question', () => {
  const FOUND = ['defiant', 'vantage', 'wrath', 'sol'];
  const skill = (id) => data.skills.find((entry) => entry.id === id).name;
  /** Pick a skill in the open question and answer with it. */
  function answer(id) {
    const row = question()
      .querySelectorAll('button')
      .find((b) => b.dataset.skill === id);
    row.click();
    press(question(), `Answer: ${skill(id)}`);
  }

  it('offers only found skills, greys a wrong one, and fills the blank with the right one', () => {
    const meta = save({ skills: FOUND });
    const { menu, page } = open('foes', meta);
    press(page(WALL), 'Choose a skill');
    const ids = question()
      .querySelectorAll('.pf-choices button')
      .map((b) => b.dataset.skill);
    expect(ids.sort()).toEqual([...FOUND].sort());
    answer('vantage');
    expect(question().textContent).toContain('Two answers left');
    const wrong = question()
      .querySelectorAll('button')
      .find((b) => b.dataset.skill === 'vantage');
    expect(wrong.disabled).toBe(true);
    answer('defiant');
    expect(question()).toBeNull();
    expect(menu.detail.textContent).toContain('1 of 5');
    expect(menu.detail.textContent).toContain(skill('defiant'));
    const kept = new MetaProgressionManager(data.metaUpgrades, getMetaKey(1));
    expect(kept.profiles.iron_wall).toMatchObject({ answered: ['stand'], misses: 1 });
  });

  it('closes after three wrong answers until a battle is won', () => {
    const meta = save({ skills: FOUND });
    press(open('foes', meta).page(WALL), 'Choose a skill');
    for (const id of ['vantage', 'wrath', 'sol']) answer(id);
    expect(question().textContent).toContain('No answers left. Win a battle to try again.');
    expect(
      question()
        .querySelectorAll('.pf-choices button')
        .every((b) => b.disabled),
    ).toBe(true);
  });

  it('says so when the answer could not be saved, and keeps the guess', () => {
    const meta = save({ skills: FOUND });
    press(open('foes', meta).page(WALL), 'Choose a skill');
    vi.spyOn(meta, 'answerProfile').mockReturnValue({ ok: false, reason: 'save' });
    answer('defiant');
    expect(question().textContent).toContain("That couldn't be saved. Try again.");
    expect(question().textContent).toContain('Three answers left');
  });
});

describe('the Places list', () => {
  it('has the places walked, with the lines seen so far, and counts the rest', () => {
    const place = placeById('the_breach');
    const meta = save({ places: { the_breach: [1, '', 0] } });
    const { rows, page } = open('places', meta);
    expect(rows()).toEqual(['The Breach']);
    const text = page('The Breach').textContent;
    expect(text).toContain(place.lines[0]);
    for (const later of place.lines.slice(1)) expect(text).not.toContain(later);
    expect(text).toContain(`1 of ${placesOf().length} places found.`);
  });

  it('is empty, with a word about why, on a save that has walked nowhere', () => {
    const { menu, rows } = open('places', save());
    expect(rows()).toEqual([]);
    expect(menu.surface.root.textContent).toContain('Nothing unlocked here yet.');
  });
});
