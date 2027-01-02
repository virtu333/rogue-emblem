// The Iron Wall's page, its question and its letter, the pages held back, and the Places list, as a player meets them
// in the Compendium (docs/specs/profiles.md, named-places.md; ui/profilePage.js,
// placeReference.js). The rules behind them: tests/Profiles.test.js.
//
// Ways this can fail: his page tells his story before he is met; a blank looks filled; the
// question offers a skill this save never found, or takes an answer that isn't saved; a page
// read from the title screen asks what no save could keep; a page held back shows; an answer that
// is wrong for one blank can't be given to another; a place not seen yet is named, or a
// line the player hasn't reached is shown.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompendiumOverlay, TAB_DEFS } from '../src/ui/CompendiumOverlay.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { placeById, placesOf } from '../src/engine/PlaceNames.js';
import { showHeldProfiles } from '../src/engine/Profiles.js';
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
  showHeldProfiles(false);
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
      .find((b) => b.dataset.choice === id);
    row.click();
    press(question(), `Answer: ${skill(id)}`);
  }

  it('offers only found skills, greys a wrong one, and fills the blank with the right one', () => {
    const meta = save({ skills: FOUND });
    const { menu, page } = open('foes', meta);
    press(page(WALL), 'Choose a skill');
    const ids = question()
      .querySelectorAll('.pf-choices button')
      .map((b) => b.dataset.choice);
    expect(ids.sort()).toEqual([...FOUND].sort());
    answer('vantage');
    expect(question().textContent).toContain('Two answers left');
    const wrong = question()
      .querySelectorAll('button')
      .find((b) => b.dataset.choice === 'vantage');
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

describe('the pages held back', () => {
  const LT = 'The Lieutenant';
  const WALKED = {
    a_drowned_village: [1, '', 1],
    birchwick: [1, '', 0],
    the_chapter_house: [1, '', 0],
  };
  /** A save that has met the Lieutenant, been about, and found three books. */
  function farther() {
    const meta = save({ places: WALKED });
    meta.recordMilestone('reachedFinalBoss');
    meta.itemsSeen = ['Drill Primer', 'Iron Sword', 'Lunge Scroll', 'Pass Scroll'];
    meta.meetProfile(LT);
    return meta;
  }
  const choices = () =>
    question()
      .querySelectorAll('.pf-choices button')
      .map((b) => b.dataset.choice);
  function answer(id, name) {
    question()
      .querySelectorAll('button')
      .find((b) => b.dataset.choice === id)
      .click();
    press(question(), `Answer: ${name}`);
  }
  const ask = (page, id) => page.querySelector(`[data-focus="clue-${id}"]`).click();

  it('leave his entry and hers as they were', () => {
    const meta = farther();
    const { page } = open('foes', meta);
    expect(page(LT).querySelectorAll('.pf-clue, .pf-count')).toHaveLength(0);
    expect(open('lords', meta).page('Sera').querySelectorAll('.pf-clue')).toHaveLength(0);
  });

  it('his takes a place and a book, each from what the save has', () => {
    showHeldProfiles();
    const { menu, page } = open('foes', farther());
    ask(page(LT), 'slept');
    expect(choices()).toEqual(['a_drowned_village', 'birchwick', 'the_chapter_house']);
    expect(question().textContent).toContain('From the 3 places you have been.');
    answer('a_drowned_village', 'A Drowned Village');
    answer('the_chapter_house', 'The Chapter-House');
    expect(menu.detail.textContent).toContain('1 of 4');
    // Wrong there, and right here.
    ask(menu.detail, 'years');
    answer('a_drowned_village', 'A Drowned Village');
    ask(menu.detail, 'book');
    expect(choices()).toEqual(['Drill Primer', 'Lunge Scroll', 'Pass Scroll']);
    answer('Drill Primer', 'Drill Primer');
    expect(menu.detail.textContent).toContain('3 of 4');
    expect(menu.detail.textContent).toContain('page nine is wrong');
    expect(menu.detail.textContent).not.toContain('Emrys');
  });

  it('his goes by his own name once it is known', () => {
    showHeldProfiles();
    const meta = farther();
    meta.recordMilestone('lastThread:named');
    const { rows, page } = open('foes', meta);
    expect(rows()).not.toContain(LT);
    expect(page('Emrys').querySelector('.rd-kicker').textContent).toBe(LT);
  });

  it('hers stands under what the Lords list said of her already', () => {
    showHeldProfiles();
    const text = open('lords', farther()).page('Sera').textContent;
    expect(text).toContain('1 of 5');
    expect(text).toContain('Renewal Aura');
    expect(text).toContain('I told her yes. She set out another bowl.');
    expect(text).not.toMatch(/Serafen|Copying Room/);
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
