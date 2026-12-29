// The Echo with a full convoy: the fallen ally's gear that has no room goes with them for good, so
// the page names it, sends the player to the Roster first, and asks once more before it is gone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './harness/JourneyTestSetup.js';
import { JourneyStorage } from './harness/RunDriver.js';
import { EventDriver, nodeText } from './harness/EventDriver.js';
import { addUnit, fallAlly, newRun } from './eventKit.js';
import { eventView } from '../src/engine/EventCommands.js';
import { rosterItemAction } from '../src/engine/RosterInventory.js';

let rosterOptions = null;
vi.mock('../src/ui/MobileRosterSheet.js', () => ({
  MobileRosterSheet: class {
    constructor(options) {
      rosterOptions = options;
    }
    destroy() {}
  },
}));

beforeEach(() => {
  rosterOptions = null;
  vi.stubGlobal('localStorage', new JourneyStorage());
  vi.stubGlobal('document', { activeElement: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const weapon = (run, name) => ({
  ...structuredClone(run.gameData.weapons.find((w) => w.name === name)),
  uid: `t_${name}`,
});

/** Rook has fallen holding a Silver Lance and one Poultice; `free` weapon slots are left. */
function echo({ free = 0 } = {}) {
  const run = newRun({ gold: 1000 });
  addUnit(run, 'Cavalier', { name: 'Hale', level: 5 }).skills = [];
  const rook = addUnit(run, 'Cavalier', { name: 'Rook', level: 5 });
  rook.inventory = [weapon(run, 'Silver Lance')];
  rook.weapon = rook.inventory[0];
  rook.consumables = [{ ...run.getConsumableTemplate('Poultice'), uid: 't_poultice' }];
  rook.skills = ['vantage'];
  fallAlly(run, rook);
  const room = run.getConvoyCapacities().weapons - free;
  for (let i = 0; i < room; i++)
    run.addToConvoy({ ...weapon(run, 'Iron Sword'), uid: `fill_${i}` });
  const d = new EventDriver({ run, eventId: 'the_echo' });
  d.open();
  return { d, run };
}
/** What a choice's ⓘ explains (the two warnings that follow the choice are tested below). */
const explained = (d, id) =>
  eventView(d.run, d.node.id)
    .choices.find((choice) => choice.id === id)
    .preview.flatMap((line) => line.notes.map((note) => `${note.term}: ${note.text}`))
    .join(' ');
const convoyNames = (run) => run.getConvoyItems().weapons.map((w) => w.name);

describe('the Echo and a full convoy', () => {
  it('names only the gear that does not fit, on both choices that lay the ally to rest', () => {
    const { d } = echo();
    for (const id of ['rest', 'lesson']) {
      expect(explained(d, id)).toContain('No room in the convoy: Lost for good: Silver Lance.');
      expect(explained(d, id)).not.toContain('Poultice'); // consumables have room
    }
    expect(explained(d, 'walk_on')).not.toContain('Lost for good');
  });

  it('warns twice before the gear is lost, and closing either warning loses nothing', () => {
    const { d, run } = echo();
    d.press(d.choice('rest'));
    expect(d.picker.title).toBe('The convoy is full');
    expect(d.picker.describe(d.picker.choices[0])).toContain('Silver Lance');
    d.esc();
    d.press(d.choice('rest'));
    d.confirm(1);
    expect(d.picker.title).toBe('Lose this gear for good?');
    expect(d.picker.label(d.picker.choices[0])).toBe('Silver Lance');
    d.esc();
    expect(run.fallenUnits[0].inventory.map((w) => w.name)).toEqual(['Silver Lance']);

    d.press(d.choice('rest'));
    d.confirm(1);
    expect(run.laidToRest || []).toHaveLength(0);
    d.confirm(0);
    expect(run.laidToRest.map((u) => u.name)).toEqual(['Rook']);
    expect(d.text()).toContain('Lost with them: Silver Lance.');
  });

  it('opens the Roster from the first warning; once there is room nothing is lost or warned', () => {
    const { d, run } = echo();
    d.press(d.choice('rest'));
    d.confirm(0);
    expect(rosterOptions).toBeTruthy();
    const item = run.convoy.weapons[0];
    expect(rosterItemAction(run, run.roster[0], item, 'discard', 'convoy')).toBe('');
    rosterOptions.onClose();

    expect(nodeText(d.choice('rest'))).not.toContain('Lost for good');
    d.choose('rest');
    expect(run.laidToRest.map((u) => u.name)).toEqual(['Rook']);
    expect(convoyNames(run)).toContain('Silver Lance');
    expect(d.text()).not.toContain('Lost with them');
  });

  it('asks for the last time after the student is picked for the lesson', () => {
    const { d, run } = echo();
    const student = run.roster.find((u) => u.name === 'Hale');
    d.press(d.choice('lesson'));
    d.confirm(1);
    d.confirm(d.picker.choices.findIndex((row) => row.name === 'Hale' && row.ok));
    expect(run.laidToRest || []).toHaveLength(0);
    expect(d.picker.title).toBe('Lose this gear for good?');
    d.confirm(0);
    expect(run.laidToRest.map((u) => u.name)).toEqual(['Rook']);
    expect(student.skills.length + (student.benchedSkills || []).length).toBeGreaterThan(0);
  });

  it('with room in the convoy the choice is confirmed once, as before', () => {
    const { d, run } = echo({ free: 1 });
    d.choose('rest');
    expect(convoyNames(run)).toContain('Silver Lance');
  });
});
