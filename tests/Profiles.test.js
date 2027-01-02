// The Compendium's pages with blanks (docs/specs/profiles.md; engine/Profiles.js).
//
// Ways this can fail: a page opens before its boss is met, or fills from something the save never
// did; an old save that already beat him starts blank; the question takes more than three wrong
// answers, or a win doesn't give them back; a question with two right answers takes one of them only,
// or forgets which was given; what Sera says somewhere counts before she has said it; a page held
// back shows in a list, on a card or on a map; the talk comes before the page is ready, twice, or to
// somebody who is no lord or not beside him; two devices lose what one of them found; a save that
// wants nothing gets other places or another boss than its seed always had; a name in the data
// points at nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  allProfiles,
  answerProfile,
  bossTalkEntries,
  bossTalkTarget,
  factsOfMetaSave,
  foundOnFirstFall,
  guessesLeft,
  isProfileMet,
  isReadyToTalk,
  knownBossName,
  normalizeProfiles,
  onProfileNews,
  placeChoices,
  profileView,
  profileWants,
  showHeldProfiles,
} from '../src/engine/Profiles.js';
import { recordRunDiscoveries } from '../src/engine/CompendiumDiscovery.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { settleMetaCopies } from '../src/engine/MetaSaveFields.js';
import { placeById } from '../src/engine/PlaceNames.js';
import { RunManager } from '../src/engine/RunManager.js';
import { resolveSeatedBoss } from '../src/engine/SeatedBoss.js';
import { loadGameData } from './testData.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const store = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', { value: store, writable: true });
const data = loadGameData();
const WALL = 'Iron Wall';
const LORD_NAMES = data.lords.map(({ name }) => name);

const open = () => new MetaProgressionManager(data.metaUpgrades, 'slot');
const filledOf = (facts) =>
  profileView(facts, WALL)
    .blanks.filter(({ filled }) => filled)
    .map(({ id }) => id);
/** What a save knows, said directly. */
const knows = ({ places = [], beaten = [], ...profile } = {}) =>
  factsOfMetaSave({
    placesWalked: Object.fromEntries(places.map((id) => [id, [1, '', 0]])),
    storyFlags: { bossSlain: Object.fromEntries(beaten.map((name) => [name, 1])) },
    profiles: { iron_wall: { met: true, ...profile } },
  });
const allButHisName = { places: ['the_breach'], beaten: ['Dark Rider'], answered: ['stand'] };

beforeEach(() => store.clear());
afterEach(() => showHeldProfiles(false));

describe('what fills a page', () => {
  it('is nothing until he is met, then only what the save has done', () => {
    expect(profileView(factsOfMetaSave({}), WALL).met).toBe(false);
    expect(filledOf(knows())).toEqual([]);
    expect(filledOf(knows({ places: ['the_breach'] }))).toEqual(['where']);
    expect(filledOf(knows({ places: ['the_riders_cross'] }))).toEqual(['late']);
    // The courier fills two: that he was late, and what he carried.
    expect(filledOf(knows({ beaten: ['Dark Rider'] }))).toEqual(['late', 'order']);
  });

  it('counts a save from before the pages: a kill or a fall to him opens his', () => {
    for (const storyFlags of [{ bossSlain: { [WALL]: 2 } }, { defeatedBy: { [WALL]: 1 } }]) {
      const facts = factsOfMetaSave({ storyFlags, placesWalked: { the_breach: [1, '', 0] } });
      expect(isProfileMet(facts, WALL)).toBe(true);
      expect(filledOf(facts)).toEqual(['where']);
    }
  });

  it('never fills the question or his name by itself', () => {
    const facts = knows({
      places: ['the_breach', 'the_riders_cross'],
      beaten: ['Dark Rider', WALL],
    });
    const view = profileView(facts, WALL);
    expect(view.blanks.filter((blank) => !blank.filled).map(({ id }) => id)).toEqual([
      'stand',
      'name',
    ]);
    expect(JSON.stringify(view)).not.toMatch(/defiant/i); // nor is the answer on the page
  });

  it('a boss without a story has no page', () => {
    expect(profileView(knows(), 'Warchief')).toBeNull();
    expect(knownBossName(knows({ named: true }), 'Warchief')).toBeNull();
  });
});

describe('the question', () => {
  it('takes three wrong answers, then none until a battle is won, on a saved file', () => {
    const meta = open();
    meta.meetProfile(WALL);
    for (const skill of ['vantage', 'wrath', 'sol'])
      expect(meta.answerProfile(WALL, 'stand', { skill }).outcome).toBe('wrong');
    expect(meta.answerProfile(WALL, 'stand', { skill: 'defiant' }).outcome).toBe('refused');
    // Closing and opening the game gives nothing back; a won battle does.
    expect(guessesLeft(open(), WALL)).toBe(0);
    meta.restoreProfileGuesses();
    expect(guessesLeft(open(), WALL)).toBe(3);
    expect(meta.answerProfile(WALL, 'stand', { skill: 'defiant' }).outcome).toBe('right');
    expect(filledOf(open())).toEqual(['stand']);
  });

  it('takes no second answer, no other blank, and nothing before he is met', () => {
    const right = { skill: 'defiant' };
    expect(answerProfile(knows({ answered: ['stand'] }), WALL, 'stand', right).outcome).toBe(
      'refused',
    );
    expect(answerProfile(knows(), WALL, 'where', right).outcome).toBe('refused');
    expect(answerProfile(factsOfMetaSave({}), WALL, 'stand', right).outcome).toBe('refused');
  });
});

describe('the pages held back', () => {
  const [LT, SERA] = ['The Lieutenant', 'Sera'];
  const ids = (facts, name) =>
    profileView(facts, name)
      .blanks.filter(({ filled }) => filled)
      .map(({ id }) => id);
  const blankOf = (facts, name, id) => profileView(facts, name).blanks.find((b) => b.id === id);

  it('are nowhere in the game: no page, no card, no place asked for', () => {
    const heard = [];
    const stop = onProfileNews((news) => heard.push(...news));
    const meta = open();
    meta.meetProfile(LT);
    meta.recordBossSlain(LT);
    meta.recordPlaceTalk('the_copying_room', 0);
    meta.recordMilestone('lastThread:named');
    stop();
    expect(heard).toEqual([]);
    expect(allProfiles().map(({ boss }) => boss)).toEqual([WALL]);
    expect([LT, SERA].map((name) => profileView(meta, name))).toEqual([null, null]);
    expect(profileWants(meta)).toEqual({ places: [], bosses: {} });
  });

  it("the Lieutenant's opens once he is met and fills only from answers", () => {
    showHeldProfiles();
    expect(profileView(factsOfMetaSave({}), LT).met).toBe(false);
    const meta = open();
    meta.meetProfile(LT);
    meta.placesWalked = { the_chapter_house: [3, '', 1], a_drowned_village: [3, '', 2] };
    expect(ids(meta, LT)).toEqual([]);
    expect(placeChoices(meta).map(({ id }) => id)).toEqual([
      'a_drowned_village',
      'the_chapter_house',
    ]);
    const say = (blank, answer) => meta.answerProfile(LT, blank, answer).outcome;
    expect(say('slept', { place: 'a_drowned_village' })).toBe('wrong');
    expect(say('slept', { item: 'the_chapter_house' })).toBe('wrong');
    expect(say('years', { place: 'a_drowned_village' })).toBe('right');
    expect(say('book', { item: 'Lunge Scroll' })).toBe('right');
    expect(blankOf(meta, LT, 'name').text).toBe('No book in the empire has it.');
    expect(say('slept', { place: 'the_novices_wing' })).toBe('right');
    // The one of the two that was given is the one the page keeps, through the save.
    const kept = open();
    expect(blankOf(kept, LT, 'slept').source).toBe("The Novices' Wing");
    expect(blankOf(kept, LT, 'book').item).toBe('Lunge Scroll');
    expect(blankOf(kept, LT, 'years').text).toBe(
      'Reed boats tied up at one door, one for every year.',
    );
    expect(blankOf(kept, LT, 'name').text).toMatch(/Sera still carries it/);
  });

  it('his name comes with the milestone, for the page only, whatever else is blank', () => {
    showHeldProfiles();
    const heard = [];
    const meta = open();
    meta.meetProfile(LT);
    const stop = onProfileNews((news) => heard.push(...news.map((n) => `${n.name}: ${n.text}`)));
    meta.recordMilestone('lastThread:named');
    stop();
    expect(heard).toEqual(['Emrys: His name']);
    const saved = factsOfMetaSave({
      profiles: { the_lieutenant: { met: true } },
      milestones: ['lastThread:named'],
    });
    expect(profileView(saved, LT)).toMatchObject({ name: 'Emrys', named: true, filled: 1 });
    expect(knownBossName(saved, LT)).toBeNull(); // in battle he is still the Lieutenant
    expect(isReadyToTalk(saved, LT)).toBe(false);
  });

  it("Sera's is open from the start, and waits for her to say it", () => {
    showHeldProfiles();
    const walked = (placesWalked, milestones = []) => factsOfMetaSave({ placesWalked, milestones });
    expect(profileView(walked({}), SERA)).toMatchObject({ met: true, name: 'Sera', filled: 0 });
    // Been there without her, or before she says it: nothing.
    expect(ids(walked({ the_copying_room: [2, '', 0] }), SERA)).toEqual([]);
    const said = walked({
      the_copying_room: [1, '', 1],
      the_chapter_house: [2, '', 1],
      a_drowned_village: [1, '', 1],
    });
    expect(ids(said, SERA)).toEqual(['read', 'slept', 'bowl']);
    expect(blankOf(said, SERA, 'slept').text).toBe(
      'The one with no bell was mine. It never had one.',
    );
    expect(blankOf(said, SERA, 'bowl').text).toBe('I told her yes. She set out another bowl.');
    for (const place of ['cockcrow_chapel', 'the_weather_tower'])
      expect(answerProfile(said, SERA, 'twice', { place }).outcome).toBe('right');
    expect(blankOf(walked({}, ['lastThread:done']), SERA, 'name').text).toMatch(/^Serafen\./);
  });

  it('asks the maps for a place until it has given what the page needs', () => {
    showHeldProfiles();
    const wants = (placesWalked, profiles = {}) =>
      profileWants(factsOfMetaSave({ placesWalked, profiles })).places;
    expect(wants({})).toEqual([
      'the_copying_room',
      'the_chapter_house',
      'a_drowned_village',
      'cockcrow_chapel',
      'the_weather_tower',
    ]);
    // The Chapter-House once more, for what she says the second time; one of two places is enough.
    const once = { the_chapter_house: [1, '', 0], cockcrow_chapel: [1, '', 0] };
    expect(wants(once)).toEqual(['the_copying_room', 'the_chapter_house', 'a_drowned_village']);
    const all = {
      the_copying_room: [1, '', 1],
      the_chapter_house: [2, '', 1],
      cockcrow_chapel: [1, '', 0],
      a_drowned_village: [1, '', 1],
    };
    expect(wants(all, { the_lieutenant: { met: true } })).toEqual([]);
  });
});

describe('the talk', () => {
  const edric = { name: 'Edric', isLord: true, col: 3, row: 3 };
  const wall = { name: WALL, isBoss: true, currentHP: 40, col: 4, row: 3 };

  it('waits for every other blank, and comes once', () => {
    expect(isReadyToTalk(knows({ ...allButHisName, answered: [] }), WALL)).toBe(false);
    expect(isReadyToTalk(knows({ ...allButHisName, places: [] }), WALL)).toBe(false);
    expect(isReadyToTalk(knows(allButHisName), WALL)).toBe(true);
    const after = knows({ ...allButHisName, named: true });
    expect(isReadyToTalk(after, WALL)).toBe(false);
    expect(knownBossName(after, WALL)).toBe('Bertil Stane');
    expect(profileView(after, WALL)).toMatchObject({ name: 'Bertil Stane', filled: 5, total: 5 });
  });

  it('is for a lord right beside him', () => {
    const facts = knows(allButHisName);
    expect(bossTalkTarget(facts, edric, [wall])).toBe(wall);
    expect(bossTalkTarget(facts, { ...edric, isLord: false }, [wall])).toBeNull();
    expect(bossTalkTarget(facts, edric, [{ ...wall, col: 5 }])).toBeNull();
    expect(bossTalkTarget(facts, edric, [{ ...wall, row: 4 }])).toBeNull(); // a corner
    expect(bossTalkTarget(facts, edric, [{ ...wall, name: 'Blade Lord' }])).toBeNull();
    expect(bossTalkTarget(null, edric, [wall])).toBeNull();
  });

  it('has Edric say whose order it was, and no other lord', () => {
    for (const lord of LORD_NAMES) {
      const said = bossTalkEntries(WALL, lord).filter(({ speaker }) => speaker === lord);
      expect(said).toHaveLength(3);
      expect(
        said.some(({ line }) => /my grandfather/i.test(line)),
        lord,
      ).toBe(lord === 'Edric');
    }
  });
});

describe('the letter', () => {
  it('turns up when the Dark Rider first falls, and not again', () => {
    expect(foundOnFirstFall(factsOfMetaSave({}), 'Dark Rider').map(({ line }) => line)).toContain(
      'To Bertil Stane, at the north wall.',
    );
    expect(foundOnFirstFall(knows({ beaten: ['Dark Rider'] }), 'Dark Rider')).toEqual([]);
    expect(foundOnFirstFall(factsOfMetaSave({}), 'Blade Lord')).toEqual([]);
  });
});

describe('a save on two devices', () => {
  it('keeps what either one found, and no more guesses than the one that used more', () => {
    const phone = { profiles: { iron_wall: { met: true, answered: ['stand'], misses: 1 } } };
    const desk = { profiles: { iron_wall: { met: true, misses: 2, named: true } } };
    for (const [a, b] of [
      [phone, desk],
      [desk, phone],
    ])
      expect(settleMetaCopies(a, b).meta.profiles).toEqual({
        iron_wall: { met: true, answered: ['stand'], misses: 2, named: true },
      });
  });

  it('reads a damaged record as far as it goes, and keeps a page it does not know', () => {
    expect(normalizeProfiles([1])).toEqual({});
    expect(
      normalizeProfiles({ iron_wall: 'x', later: { met: true, answered: [3, 'a', 'a'] } }),
    ).toEqual({ later: { met: true, answered: ['a'], misses: 0, named: false } });
  });
});

describe('the news of a page', () => {
  it('says when it opens and what fills, once each, and never what fills before he is met', () => {
    const heard = [];
    const stop = onProfileNews((news) => heard.push(...news.map((n) => `${n.text} ${n.count}`)));
    const meta = open();
    meta.recordBossSlain('Dark Rider');
    expect(heard).toEqual([]);
    meta.meetProfile(WALL);
    meta.meetProfile(WALL);
    meta.recordBossSlain(WALL);
    meta.recordBossSlain('Dark Rider');
    meta.nameProfile(WALL);
    stop();
    expect(heard).toEqual([
      'New page 2 of 5',
      'Where he stood, What they call his stand, His name 5 of 5',
    ]);
  });
});

describe('what it changes in a run', () => {
  /** A Nightfall run on `act` that wants `wants`. */
  function runOn(act, seed, wants = null) {
    const run = new RunManager(data);
    run.startRun({ runSeed: seed, difficultyId: 'hard', applyBlessingsAtStart: false });
    if (wants) run.profileWants = wants;
    while (run.currentAct !== act) run.advanceAct();
    return run;
  }
  const namesOf = (run) => run.nodeMap.nodes.map((node) => node.place ?? null);
  const SEEDS = Array.from({ length: 30 }, (_, i) => 500 + i * 41);
  const mapsWith = (place, wants) =>
    SEEDS.filter((seed) => namesOf(runOn('act2', seed, wants)).includes(place)).length;

  it('asks for the places still missing once he is met, and for him once he would talk', () => {
    expect(profileWants(factsOfMetaSave({}))).toEqual({ places: [], bosses: {} });
    expect(profileWants(knows())).toEqual({
      places: ['the_breach', 'the_riders_cross'],
      bosses: {},
    });
    expect(profileWants(knows(allButHisName))).toEqual({ places: [], bosses: { act3: WALL } });
    expect(profileWants(knows({ ...allButHisName, named: true }))).toEqual({
      places: [],
      bosses: {},
    });
  });

  it('a wanted place stands on more maps; a save that wants none keeps the names it had', () => {
    const wants = { places: ['the_breach'], bosses: {} };
    const plain = mapsWith('the_breach', null);
    const leaning = mapsWith('the_breach', wants);
    expect(leaning).toBeGreaterThan(plain);
    for (const seed of SEEDS.slice(0, 5)) {
      const empty = { places: [], bosses: {} };
      expect(namesOf(runOn('act2', seed, empty))).toEqual(namesOf(runOn('act2', seed)));
    }
  });

  it('a boss who would talk holds the act, through the save, and only its boss battle', () => {
    const meta = open();
    meta.meetProfile(WALL);
    meta.recordBossSlain('Dark Rider');
    meta.recordPlacesWalked = vi.fn(); // the run below has walked nowhere
    meta.placesWalked = { the_breach: [1, '', 0] };
    const run = runOn('act3', 7);
    recordRunDiscoveries(meta, run);
    const boss = run.nodeMap.nodes.find(({ id }) => id === run.nodeMap.bossNodeId);
    const other = run.nodeMap.nodes.find(({ type }) => type === 'battle');
    expect(run.getBattleParams(boss).storyBoss).toBeUndefined(); // not answered yet
    meta.answerProfile(WALL, 'stand', { skill: 'defiant' });
    recordRunDiscoveries(meta, run);
    expect(run.getBattleParams(boss).storyBoss).toBe(WALL);
    expect(run.getBattleParams(other).storyBoss).toBeUndefined();
  });

  it('seats him whatever the draw, for the same one draw; a route that names its boss wins', () => {
    const seat = (params, roll) => {
      let draws = 0;
      const random = () => (draws++, roll);
      const found = resolveSeatedBoss(
        { act: 'act3', ...params },
        { enemies: data.enemies, random },
      );
      return [found.bossDef.name, draws];
    };
    for (const roll of [0, 0.4, 0.99]) {
      expect(seat({ storyBoss: WALL }, roll)).toEqual([WALL, 1]);
      expect(seat({ storyBoss: WALL, bossName: 'Blade Lord' }, roll)[0]).toBe('Blade Lord');
    }
  });
});

describe('data/profiles.json', () => {
  it('points at places, bosses, skills and books the game has, and its lines fit their boxes', () => {
    showHeldProfiles();
    const known = {
      skill: data.skills.map(({ id }) => id),
      item: [...data.weapons, ...data.consumables].map(({ name }) => name),
    };
    for (const profile of allProfiles()) {
      const bosses = data.enemies.bosses;
      const cast = profile.lord ? data.lords : bosses[profile.act];
      expect(cast.map(({ name }) => name)).toContain(profile.boss);
      expect(new Set(profile.blanks.map(({ id }) => id)).size).toBe(profile.blanks.length);
      expect(profile.blanks.filter((blank) => blank.talk || blank.last)).toHaveLength(1);
      expect(Boolean(profile.talk)).toBe(profile.blanks.some((blank) => blank.talk));
      for (const blank of profile.blanks) {
        // One way in each: something done, something answered, or the talk.
        expect([blank.from, blank.answer, blank.talk].filter(Boolean), blank.id).toHaveLength(1);
        for (const source of blank.from || [])
          if (source.milestone) expect(source.name && source.text).toBeTruthy();
          else if (source.talk) {
            const say = placeById(source.place).after[source.talk - 1].say[source.line - 1];
            expect(say.speaker, source.place).toBe(profile.boss);
          } else if (source.place) expect(placeById(source.place), source.place).toBeTruthy();
          else
            expect(
              Object.values(bosses)
                .flat()
                .map(({ name }) => name),
            ).toContain(source.boss);
        const { line = 1, ...answer } = blank.answer || {};
        for (const [kind, right] of Object.entries(answer))
          for (const id of [].concat(right))
            if (kind === 'place') expect(placeById(id)?.lines[line - 1], id).toBeTruthy();
            else expect(known[kind], id).toContain(id);
        expect(blank.hint.length, blank.hint).toBeLessThanOrEqual(90);
      }
      for (const entry of LORD_NAMES.flatMap((lord) => bossTalkEntries(profile.boss, lord))) {
        expect(entry.line.length, entry.line).toBeLessThanOrEqual(90);
        expect(entry.line).not.toContain('"');
      }
    }
  });
});
