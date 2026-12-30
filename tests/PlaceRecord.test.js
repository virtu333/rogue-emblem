// The places a save has walked, and what the army says there (engine/PlaceRecord.js;
// docs/specs/named-places.md). Ways it could go wrong:
//   - one run counts a place twice (a reload, a second save), so its second line and Act II's old
//     name come a run early;
//   - a stop the dark took counts as walked, or a talk plays over its ashes;
//   - a talk plays with its lord dead or never met, repeats, or skips one;
//   - a lord is made to speak to themself;
//   - two copies of a save lose a visit or a talk when they meet.
import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { placeLine, placeById } from '../src/engine/PlaceNames.js';
import {
  mergePlacesWalked,
  normalizePlacesWalked,
  placeKnown,
  placeTalk,
  visitsBefore,
} from '../src/engine/PlaceRecord.js';

const data = loadGameData();
beforeEach(() => void installFakeStorage());
const openSave = () => new MetaProgressionManager(data.metaUpgrades, getMetaKey(1));

const stop = (place, more = {}) => ({ id: `n_${place}`, type: 'battle', place, ...more });
const lord = (name, more = {}) => ({ name, isLord: true, currentHP: 20, ...more });
const run = (id, nodes, roster = [lord('Edric', { isCommander: true }), lord('Sera')]) => ({
  runRecordId: id,
  nodeMap: { nodes },
  roster,
});
const won = { completed: true };

describe('the visits', () => {
  it('count once a run, however often it is saved, and last past a reload', () => {
    const meta = openSave();
    const first = run('one', [stop('wendhall', won), stop('birchwick')]);
    meta.recordPlacesWalked(first);
    meta.recordPlacesWalked(first);
    expect(openSave().placesWalked.wendhall[0]).toBe(1);
    expect(openSave().placesWalked.birchwick).toBeUndefined();

    openSave().recordPlacesWalked(run('two', [stop('wendhall', won)]));
    expect(openSave().placesWalked.wendhall[0]).toBe(2);
  });

  it('do not count a stop the dark took', () => {
    const meta = openSave();
    meta.recordPlacesWalked(run('one', [stop('wendhall', { ...won, eclipse: {} })]));
    expect(meta.placesWalked).toEqual({});
  });

  it('leave this run out while it still stands on the map', () => {
    // The card of a stop just won keeps the line it had going in.
    const meta = openSave();
    const now = run('one', [stop('wendhall', won)]);
    meta.recordPlacesWalked(now);
    expect(visitsBefore(meta, now, 'wendhall')).toBe(0);
    expect(visitsBefore(meta, run('two', []), 'wendhall')).toBe(1);
  });

  it('turn through a place’s lines, one a run', () => {
    const { lines } = placeById('wendhall');
    expect([0, 1, 2, 3].map((n) => placeLine(placeById('wendhall'), n))).toEqual([
      lines[0],
      lines[1],
      lines[0],
      lines[1],
    ]);
  });

  it('give a place’s only line first, then every other run, with the road’s between', () => {
    const [only, ...rest] = placeById('drownlow').lines;
    expect(rest).toEqual([]);
    const said = [0, 1, 2, 3].map((n) => placeLine(placeById('drownlow'), n));
    expect(said).toEqual([only, null, only, null]);
  });

  it('make a place known: from the battle there on, and in every later run', () => {
    const meta = openSave();
    const node = stop('hartsmead');
    const here = run('one', [node]);
    expect(placeKnown(meta, here, node)).toBe(false);
    here.battleInProgress = { nodeId: node.id };
    expect(placeKnown(meta, here, node)).toBe(true);
    delete here.battleInProgress;
    node.completed = true;
    expect(placeKnown(meta, here, node)).toBe(true);
    meta.recordPlacesWalked(here);
    expect(placeKnown(meta, run('two', []), stop('hartsmead'))).toBe(true);
  });
});

describe('what the army says there', () => {
  const village = (more) => stop('a_drowned_village', more);
  const says = (talk) => talk?.entries.map((e) => `${e.speaker}: ${e.line}`);

  it('is said with its lord alive in the army, and by nobody else', () => {
    const meta = openSave();
    const talk = placeTalk(village(), { meta, run: run('one', []) });
    expect(talk.entries.map((e) => e.speaker)).toEqual(['Sera', 'Edric', 'Sera']);
    expect(talk.entries[0].portrait).toBe('portrait_lord_sera');
    const without = [
      [lord('Edric', { isCommander: true })],
      [lord('Edric', { isCommander: true }), lord('Sera', { currentHP: 0 })],
    ];
    for (const roster of without)
      expect(placeTalk(village(), { meta, run: run('one', [], roster) })).toBeNull();
  });

  it('is answered by the leader, or by another when the leader is the one speaking', () => {
    const meta = openSave();
    const led = (roster) => placeTalk(village(), { meta, run: run('one', [], roster) });
    const seraLeads = lord('Sera', { isCommander: true });
    expect(led([seraLeads, lord('Voss')]).entries.map((e) => e.speaker)).toEqual([
      'Sera',
      'Voss',
      'Sera',
    ]);
    expect(led([seraLeads])).toBeNull(); // nobody to answer her
  });

  it('is said once a save, then the next one', () => {
    const meta = openSave();
    const first = placeTalk(village(), { meta, run: run('one', []) });
    meta.recordPlaceTalk('a_drowned_village', first.index);
    const later = openSave();
    const second = placeTalk(village(), { meta: later, run: run('two', []) });
    expect(says(second)).not.toEqual(says(first));
    later.recordPlaceTalk('a_drowned_village', second.index);
    expect(placeTalk(village(), { meta: openSave(), run: run('three', []) })).toBeNull();
  });

  it('waits for the visit it belongs to, and never plays over ashes', () => {
    const meta = openSave();
    const house = stop('the_chapter_house');
    expect(placeTalk(house, { meta, run: run('one', []) })).toBeNull();
    meta.recordPlacesWalked(run('one', [stop('the_chapter_house', won)]));
    expect(says(placeTalk(house, { meta, run: run('two', []) }))).toHaveLength(1);
    expect(
      placeTalk({ ...house, eclipse: { fromType: 'battle' } }, { meta, run: run('two', []) }),
    ).toBeNull();
  });
});

describe('two copies of the record', () => {
  it('keep the fuller count of each place and every talk either heard', () => {
    const a = { wendhall: [3, 'x', 1], birchwick: [1, 'x', 0] };
    const b = { wendhall: [2, 'y', 2], the_barrows: [1, 'y', 0] };
    const both = {
      wendhall: [3, 'x', 2],
      birchwick: [1, 'x', 0],
      the_barrows: [1, 'y', 0],
    };
    expect(mergePlacesWalked(a, b)).toEqual(both);
    expect(mergePlacesWalked(b, a)).toEqual(both);
    expect(mergePlacesWalked(undefined, a)).toEqual(a);
  });

  it('a broken record reads as what of it is whole; a later build’s place is kept', () => {
    expect(
      normalizePlacesWalked({
        wendhall: [2.7, 5, -1],
        birchwick: 'yes',
        the_barrows: [0, 'x', 0],
        a_later_place: [1, 'x', 0],
      }),
    ).toEqual({ wendhall: [2, '', 0], a_later_place: [1, 'x', 0] });
    for (const bad of [null, 7, 'x', []]) expect(normalizePlacesWalked(bad)).toEqual({});
  });
});
