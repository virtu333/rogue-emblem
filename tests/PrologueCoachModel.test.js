// What the prologue's guide strip says (prologueCoachModel, pure): the live guided step,
// in the first turn the next tap, and after that nothing unless a new player could miss
// it. Desktop menu rows are Phaser Text objects (label in `.text`, no `.label`); the phone
// rail's items carry `label` and `disabled`. A greyed row is not an option.
import { describe, it, expect } from 'vitest';
import {
  availableMenuLabels,
  coachDocksBottom,
  prologueCoachState,
} from '../src/ui/prologueCoachModel.js';
import { prologueCoachGoal } from '../src/data/prologueContent.js';

// Shaped like BattleScene._makeMenuTextButton's result, plus a background that is not a row.
const row = (text, { disabled = false } = {}) => ({
  text,
  _action: () => {},
  _menuDisabled: disabled,
});
const panel = { type: 'Rectangle' };

const free = (overrides = {}) =>
  prologueCoachState({
    scripted: null,
    gated: false,
    phase: 'player',
    state: 'UNIT_ACTION_MENU',
    touch: false,
    commanderName: 'Edric',
    units: [],
    enemies: 1,
    menu: [],
    selected: 'Edric',
    ...overrides,
  });

describe('Prologue coach: the guided step', () => {
  it('shows the beat goal while its step is live, with its anchor', () => {
    const scripted = prologueCoachGoal('p1_move_to_fort', {
      touch: true,
      lord: 'Edric',
      gateTile: { col: 3, row: 2 },
    });
    expect(free({ scripted, state: 'UNIT_SELECTED' })).toEqual({
      id: 'p1_move_to_fort',
      goal: 'Move onto the Fort',
      detail: 'Cover: less damage, harder to hit.',
      anchor: { kind: 'tile', col: 3, row: 2 },
      scriptedStep: true,
    });
    expect(prologueCoachGoal('p1_select_edric', { touch: false }).goal).toBe('Click Edric');
    expect(prologueCoachGoal('p1_select_edric', { touch: true }).goal).toBe('Tap Edric');
  });

  it('says nothing between two guided steps', () => {
    expect(free({ gated: true })).toBeNull();
    expect(free({ gated: true, basics: true, menu: ['Attack', 'Wait'] })).toBeNull();
  });
});

describe('Prologue coach: the first turn names the next tap (basics), later turns do not', () => {
  const edric = { name: 'Edric', col: 0, row: 2, acted: false, hp: 20, maxHp: 20 };
  const steps = [
    [{ state: 'PLAYER_IDLE', units: [edric] }, 'select', 'Click Edric'],
    [{ menu: ['Attack', 'Item', 'Wait'] }, 'act-attack', 'Choose Attack'],
    [{ state: 'SELECTING_TARGET' }, 'target', 'Click the enemy'],
    [{ phase: 'enemy', state: 'ENEMY_PHASE' }, 'enemy', 'Enemy turn'],
  ];
  it.each(steps)('%o', (moment, id, goal) => {
    expect(free({ ...moment, basics: true })).toMatchObject({ id, goal });
    expect(free({ ...moment, basics: false })).toBeNull();
  });

  it('taps on touch', () => {
    expect(free({ state: 'SELECTING_TARGET', basics: true, touch: true }).goal).toBe(
      'Tap the enemy',
    );
  });

  it('a menu with nothing in reach is left to its own rows', () => {
    expect(free({ menu: ['Item', 'Wait'], basics: true })).toBeNull();
  });
});

describe('Prologue coach: quiet in ordinary play', () => {
  const edric = { name: 'Edric', col: 2, row: 6, acted: false, hp: 20, maxHp: 20 };
  const gaspar = { name: 'Gaspar', col: 4, row: 6, acted: false, hp: 30, maxHp: 30 };
  const coming = [{ name: 'Fighter', col: 5, row: 5, waits: false }];
  const idle = (overrides) =>
    free({ state: 'PLAYER_IDLE', selected: null, units: [edric, gaspar], ...overrides });

  it('a foe in reach, or one that will come: the objective line on screen is enough', () => {
    expect(idle({ strikers: ['Gaspar'], foes: coming })).toBeNull();
    expect(idle({ strikers: [], foes: coming })).toBeNull();
    expect(free({ state: 'UNIT_SELECTED', units: [edric] })).toBeNull();
    expect(idle({ enemies: 0 })).toBeNull(); // the victory flow owns the screen
  });

  it('one foe that comes among those that wait: nothing to go and find', () => {
    const foes = [...coming, { name: 'Soldier', col: 9, row: 0, waits: true }];
    expect(idle({ enemies: 2, strikers: [], foes })).toBeNull();
  });

  it('only foes that hold their posts, none in reach: go to them, the nearest pointed at', () => {
    expect(
      idle({ strikers: [], foes: [{ name: 'Soldier', col: 9, row: 0, waits: true }] }),
    ).toEqual({
      id: 'advance',
      goal: 'Advance on the last enemy',
      // Never "won't come": it wakes once someone enters its reach or strikes it.
      detail: 'It holds its post until you come close.',
      anchor: { kind: 'tile', col: 9, row: 0 },
    });
    const two = [
      { name: 'Soldier', col: 9, row: 0, waits: true },
      { name: 'Archer', col: 3, row: 1, waits: true },
    ];
    expect(idle({ enemies: 2, strikers: [], foes: two })).toMatchObject({
      goal: 'Advance on the enemy',
      anchor: { kind: 'tile', col: 3, row: 1 },
    });
    // Someone can strike one: no need to say it. Reach unknown: it never guesses.
    expect(idle({ enemies: 2, strikers: ['Edric'], foes: two })).toBeNull();
    expect(idle({ enemies: 2, strikers: undefined, foes: two })).toBeNull();
  });

  it('everyone has acted: End your turn, pointing at the button', () => {
    const units = [edric, gaspar].map((u) => ({ ...u, acted: true }));
    expect(idle({ units, foes: coming, strikers: [] })).toEqual({
      id: 'end-turn',
      goal: 'End your turn',
      detail: '',
      anchor: { kind: 'hud', hud: 'end-turn' },
    });
  });

  it('a clear field that still waits on a recruit names them, whatever is open', () => {
    for (const state of ['PLAYER_IDLE', 'UNIT_SELECTED', 'UNIT_ACTION_MENU'])
      expect(idle({ enemies: 0, recruitsPending: ['Sera'], state })).toMatchObject({
        id: 'recruit-required',
        goal: 'Reach Sera and Talk',
        detail: 'Sera must join Edric first.',
      });
  });
});

describe('Prologue coach: protecting a hurt unit names what it can heal with', () => {
  const hurt = (units) => free({ state: 'PLAYER_IDLE', selected: null, enemies: 1, units });
  const gaspar = (healItem) => ({ name: 'Gaspar', acted: false, hp: 9, maxHp: 30, healItem });
  const edric = (healItem) => ({ name: 'Edric', acted: false, hp: 20, maxHp: 20, healItem });

  it("its own Poultice, an ally's by Trade (never an Item it lacks), or only distance", () => {
    expect(hurt([edric(null), gaspar('Poultice')])).toMatchObject({
      id: 'protect',
      goal: 'Protect Gaspar',
      detail: 'Item → Poultice, or pull back.',
    });
    expect(hurt([edric('Poultice'), gaspar(null)]).detail).toBe(
      "Trade for Edric's Poultice, or pull back.",
    );
    expect(hurt([edric(null), gaspar(null)]).detail).toBe('Pull back out of reach.');
  });

  it('a unit that has already acted can do none of it: nothing is said', () => {
    expect(hurt([edric('Poultice'), { ...gaspar(null), acted: true }])).toBeNull();
  });
});

describe('Prologue coach: a hurt ally and a healer', () => {
  const sera = { name: 'Sera', hp: 18, maxHp: 18, healer: true };
  const tamsin = { name: 'Tamsin', hp: 6, maxHp: 17 };
  const edric = { name: 'Edric', hp: 20, maxHp: 20 };
  const rows = ['Attack', 'Staff', 'Wait'];

  it('the goal holds from the idle board through the move to the menu', () => {
    const units = [sera, tamsin];
    expect(free({ state: 'PLAYER_IDLE', selected: null, units })).toMatchObject({
      id: 'heal',
      goal: 'Heal Tamsin',
      anchor: { kind: 'unit', name: 'Sera' },
    });
    expect(free({ state: 'UNIT_SELECTED', selected: 'Sera', units })).toMatchObject({
      id: 'heal',
      goal: 'Heal Tamsin',
      anchor: { kind: 'unit', name: 'Tamsin' },
    });
    // Ahead of the first turn's Attack advice, and by the row's own name.
    expect(free({ selected: 'Sera', units, menu: rows, basics: true })).toMatchObject({
      id: 'act-heal',
      goal: 'Heal Tamsin',
      detail: 'Choose Staff.',
    });
  });

  it('a non-healer selected, nobody hurt, or only the healer hurt: nothing', () => {
    expect(
      free({ state: 'UNIT_SELECTED', selected: 'Edric', units: [edric, sera, tamsin] }),
    ).toBeNull();
    const well = { ...tamsin, hp: 17 };
    expect(free({ selected: 'Sera', units: [sera, well], menu: rows })).toBeNull();
    expect(free({ selected: 'Sera', units: [{ ...sera, hp: 5 }, edric], menu: rows })).toBeNull();
  });
});

describe('Prologue coach: which actions the open menu offers', () => {
  it('reads desktop canvas rows by their text', () => {
    const scene = { actionMenu: [panel, row('Attack'), row('Item'), row('Wait')] };
    expect(availableMenuLabels(scene)).toEqual(['Attack', 'Item', 'Wait']);
  });

  it('leaves out a greyed row on desktop and on the phone rail', () => {
    const desktop = { actionMenu: [row('Attack', { disabled: true }), row('Wait')] };
    expect(availableMenuLabels(desktop)).toEqual(['Wait']);
    const phone = {
      actionMenu: [row('Attack'), row('Wait')],
      _mobileBattleHud: {
        menu: {
          items: [
            { label: 'Attack', disabled: true },
            { label: 'Wait', disabled: false },
          ],
        },
      },
    };
    expect(availableMenuLabels(phone)).toEqual(['Wait']);
  });

  it('offers nothing when no menu is open', () => {
    expect(availableMenuLabels({})).toEqual([]);
    expect(availableMenuLabels({ actionMenu: null })).toEqual([]);
  });
});

describe('Prologue coach: which edge it docks on', () => {
  // An upright phone's map, 565 px tall, tiles of 40; the strip is 64 tall and 8 in.
  const dock = (facts) =>
    coachDocksBottom({
      map: { top: 80, height: 565 },
      strip: { left: 8, width: 374, height: 64 },
      inset: 8,
      anchor: null,
      units: [],
      tile: 40,
      ...facts,
    });
  const high = { x: 200, y: 200 };
  const low = { x: 200, y: 600 };
  const topRow = { x: 60, y: 110 };
  const bottomRow = { x: 60, y: 620 };

  it('goes away from what it points at, and to the top with nothing to point at', () => {
    expect(dock({ anchor: high })).toBe(true);
    expect(dock({ anchor: low })).toBe(false);
    expect(dock({})).toBe(false);
  });

  it("leaves that edge when it would cover units there and the other is clear (P4's turn 1)", () => {
    expect(dock({ anchor: high, units: [bottomRow] })).toBe(false);
    expect(dock({ units: [topRow] })).toBe(true);
    // Units on both edges, or what it points at on the other: it stays.
    expect(dock({ anchor: high, units: [bottomRow, topRow] })).toBe(true);
    expect(dock({ anchor: topRow, units: [bottomRow] })).toBe(true);
    // A unit beside the strip is not under it.
    expect(dock({ anchor: high, units: [{ x: 460, y: 620 }] })).toBe(true);
  });

  it('stays where it is while its message holds, until it covers someone', () => {
    expect(dock({ anchor: high, current: false })).toBe(false);
    expect(dock({ anchor: high, units: [topRow], current: false })).toBe(true);
  });
});
