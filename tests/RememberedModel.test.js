// What the Names tab and "Who will you remember?" say (docs/specs/remembered-names.md), from a
// real save: the acts, whom a call takes the place of, and the next name's price.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import {
  namesPageModel,
  namesTabVisible,
  rememberChoiceModel,
  rememberedNote,
} from '../src/ui/rememberedModel.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
let meta;
beforeEach(() => {
  vi.stubGlobal('localStorage', createFakeStorage());
  meta = new MetaProgressionManager(data.metaUpgrades, 'test-meta');
});

/** Runs end and each of these is remembered in turn. */
function remember(...people) {
  for (const [name, className, from = 'act1', extra = {}] of people) {
    meta.recordRememberedRunEnd({
      runId: `run-${name}`,
      candidates: [{ name, className, from, traits: ['stalwart'], battles: 7, ...extra }],
      marched: [],
    });
    expect(meta.rememberName(name).ok).toBe(true);
  }
}
const choices = (page) => page.choices.map((c) => [c.label, c.on, c.replaces, c.off]);

describe('the Names tab', () => {
  it('is hidden until a run leaves someone to remember', () => {
    expect(namesTabVisible(meta)).toBe(false);
    meta.recordRememberedRunEnd({
      runId: 'r',
      candidates: [{ name: 'Petra', className: 'Archer', from: 'act1', battles: 3 }],
      marched: [],
    });
    expect(namesTabVisible(meta)).toBe(true);
    meta.rememberName('Petra');
    expect(namesTabVisible(meta)).toBe(true);
  });

  it('opens on the one who was called, with every act to choose', () => {
    remember(['Petra', 'Archer'], ['Ilse', 'Myrmidon']);
    const page = namesPageModel(meta, data);
    expect(page.acts.map((a) => [a.label, a.person?.name ?? null])).toEqual([
      ['Act I', 'Petra'],
      ['Act II', null],
      ['Act III', null],
    ]);
    expect(page.open).toMatchObject({
      title: 'Petra',
      className: 'Archer',
      weapons: 'Bows',
      marched: 'Marched with you once',
    });
    expect(page.open.traits[0].name).toBe(data.traits.find((t) => t.id === 'stalwart').name);
    expect(choices(page)).toEqual([
      ['Act I', true, null, false],
      ['Act II', false, null, false],
      ['Act III', false, null, false],
      ['Not called', false, null, false],
    ]);
  });

  it('with one name to call, calling another says whom it replaces', () => {
    remember(['Petra', 'Archer'], ['Lenka', 'Thief', 'act2']);
    const page = namesPageModel(meta, data, 'Lenka');
    expect(choices(page)).toEqual([
      ['Act II', false, 'Petra', false],
      ['Act III', false, 'Petra', false],
      ['Not called', true, null, false],
    ]);
    expect(meta.setNameCall('Lenka', 'act2').ok).toBe(true);
    expect(namesPageModel(meta, data).open.name).toBe('Lenka');
  });

  it('with two called, a third can only take one of their acts', () => {
    meta.addSupply(300);
    expect(meta.buyUpgrade('long_memory').ok).toBe(true);
    remember(['Petra', 'Archer'], ['Ilse', 'Myrmidon'], ['Bram', 'Fighter']);
    const page = namesPageModel(meta, data, 'Bram');
    expect([page.used, page.limit]).toEqual([2, 2]);
    expect(choices(page)).toEqual([
      ['Act I', false, 'Petra', false],
      ['Act II', false, 'Ilse', false],
      ['Act III', false, null, true],
      ['Not called', true, null, false],
    ]);
  });

  it('sells the second name for 300 Supply and the third for 600, then nothing', () => {
    remember(['Petra', 'Archer']);
    meta.addSupply(900);
    const offer = () => namesPageModel(meta, data).offer;
    expect(offer()).toEqual({
      price: 300,
      affordable: true,
      label: 'Call a second name',
      cost: '300 Supply',
    });
    meta.buyUpgrade('long_memory');
    expect(offer()).toMatchObject({ price: 600, affordable: true, label: 'Call a third name' });
    meta.buyUpgrade('long_memory');
    expect(offer()).toBeNull();
    expect(meta.totalSupply).toBe(0);
    expect(meta.calledNameLimit()).toBe(3);
  });
});

describe('who will you remember', () => {
  it('shows them as they ended the run, and what comes back', () => {
    meta.recordRememberedRunEnd({
      runId: 'r',
      candidates: [
        {
          name: 'Petra',
          className: 'Archer',
          promotedClass: 'Sniper',
          from: 'act1',
          battles: 9,
          fallen: true,
        },
      ],
      marched: [],
    });
    const choice = rememberChoiceModel(meta, data);
    expect(choice.full).toBe(false);
    expect(choice.people[0]).toMatchObject({
      className: 'Sniper',
      battles: '9 battles',
      fallen: true,
      returns: 'Comes back as an Archer at the usual level, without this run’s skills or gear.',
    });
    meta.rememberName('Petra');
    expect(rememberChoiceModel(meta, data)).toBeNull();
    expect(rememberedNote(meta, 'Petra')).toBe('Called to Act I of your next run.');
  });

  it('asks who makes room once five are remembered', () => {
    remember(...['Ann', 'Bea', 'Cal', 'Dov', 'Eve'].map((n) => [n, 'Archer']));
    meta.recordRememberedRunEnd({
      runId: 'r',
      candidates: [{ name: 'Fen', className: 'Mage', from: 'act1', battles: 4 }],
      marched: [],
    });
    const choice = rememberChoiceModel(meta, data);
    expect(choice.full).toBe(true);
    expect(choice.book.map((p) => p.name)).toEqual(['Ann', 'Bea', 'Cal', 'Dov', 'Eve']);
  });
});
