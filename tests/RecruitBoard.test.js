// Who joins, on an upright phone (ui/recruitBoard.js through PartyMenus.showArrivalMenu): faces
// to pick from over the picked one in full, and the same draft when the phone is turned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { createRecruitUnit } from '../src/engine/UnitManager.js';
import { showArrivalMenu } from '../src/ui/PartyMenus.js';
import { PORTRAIT_UI_CLASS, PORTRAIT_UI_EVENT } from '../src/ui/portraitListLayout.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const gameData = loadGameData();

function recruit(className, name) {
  const cls = gameData.classes.find((c) => c.name === className);
  return createRecruitUnit({ name, className, level: 5 }, cls, gameData.weapons, null, null, null, gameData.classes); // prettier-ignore
}

let turned;
function hold(upright) {
  document.documentElement.classList.toggle(PORTRAIT_UI_CLASS, upright);
  for (const fn of [...turned]) fn();
}

beforeEach(() => {
  installFakeDom(vi);
  document.documentElement = document.createElement('html');
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  turned = new Set();
  vi.stubGlobal('localStorage', createFakeStorage());
  vi.stubGlobal('matchMedia', (query) => ({
    matches: query === '(orientation: portrait)',
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal('addEventListener', (type, fn) => type === PORTRAIT_UI_EVENT && turned.add(fn));
  vi.stubGlobal('removeEventListener', (type, fn) => turned.delete(fn));
  hold(true);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function open(title, options) {
  const scene = {
    registry: { get: () => null },
    events: { once() {}, on() {}, off() {} },
    sys: { isActive: () => true },
    scene: { isActive: () => true },
  };
  const owner = {
    scene,
    gameData,
    runManager: { roster: [recruit('Myrmidon', 'Ayla'), recruit('Fighter', 'Brom')] },
  };
  const units = [recruit('Cleric', 'Cora'), recruit('Knight', 'Dain'), recruit('Archer', 'Esk')];
  const taken = [];
  const resolve = (unit) => {
    taken.push(unit?.name ?? null);
    owner.domMenu.destroy();
  };
  showArrivalMenu(owner, title, units.map((unit) => ({ unit })), resolve, options); // prettier-ignore
  return { root: owner.domMenu.root, units, taken };
}

const press = (root, name) => {
  const target = root.querySelectorAll('button').find((b) => b.textContent === name);
  if (!target) throw new Error(`No "${name}" button`);
  target.click();
};
const picked = (root) =>
  root
    .querySelectorAll('.rb-pick')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.querySelector('.rb-name').textContent);
const stat = (root, label) =>
  root
    .querySelectorAll('.rb-stats .rd-tile')
    .find((t) => t.querySelector('dt').textContent === label);

describe('the recruit board, upright', () => {
  it('shows the picked unit alone in full and hands over exactly that one', async () => {
    vi.useFakeTimers();
    const { root, units, taken } = open('Boss recruit', { skip: true, hints: false });
    expect(picked(root)).toEqual(['Cora']);
    root.querySelectorAll('.rb-pick')[1].click();
    expect(picked(root)).toEqual(['Dain']);
    const [, knight] = units;
    expect(stat(root, 'Defense').querySelector('dd').textContent).toBe(String(knight.stats.DEF));
    expect(stat(root, 'Move').querySelector('dd').textContent).toBe(String(knight.mov));
    expect(root.querySelector('.rb-weapon h4').textContent).toBe(knight.weapon.name);
    press(root, 'Recruit Dain');
    vi.runAllTimers();
    expect(taken).toEqual(['Dain']);
  });

  it('the recruit the player called is marked before they are picked', () => {
    const { root } = open('Boss recruit', { skip: true, remembered: (u) => u.name === 'Dain' });
    const marks = root
      .querySelectorAll('.rb-pick')
      .map((b) => b.querySelector('.rb-mark')?.textContent ?? '');
    expect(marks).toEqual(['', 'Remembered', '']);
  });

  it('a boss reward gives no advice; a lord’s arrival marks the best', () => {
    const boss = open('Boss recruit', { skip: true, hints: false }).root;
    expect(boss.querySelectorAll('.is-best, .is-grows, .rb-legend, .ch-cue')).toHaveLength(0);
    const { root, units } = open('Lord arrival', {});
    root.querySelectorAll('.rb-pick')[1].click();
    const best = Math.max(...units.map((u) => u.stats.DEF));
    expect(units[1].stats.DEF).toBe(best);
    expect(stat(root, 'Defense').classList.contains('is-best')).toBe(true);
    expect(root.querySelectorAll('.rb-legend')).toHaveLength(1);
  });

  it('Take nobody hands back null; a lord’s arrival has no such way out', () => {
    const { root, taken } = open('Boss recruit', { skip: true, hints: false });
    press(root, 'Take nobody');
    expect(taken).toEqual([null]);
    const lord = open('Lord arrival', { reroll: () => {} }).root;
    expect(lord.querySelectorAll('.rb-exits button').map((b) => b.textContent)).toEqual(['Reroll']);
  });

  it('turning the phone keeps the pick and shows each control once', () => {
    const { root, taken } = open('Boss recruit', { skip: true, hints: false });
    root.querySelectorAll('.rb-pick')[2].click();
    hold(false);
    expect(root.querySelectorAll('.rb-pick')).toHaveLength(0);
    const chosen = root
      .querySelectorAll('.ch-card')
      .filter((c) => c.getAttribute('aria-pressed') === 'true');
    expect(chosen.map((c) => c.dataset.choiceCard)).toEqual(['Esk']);
    const exits = () =>
      root.querySelectorAll('button').filter((b) => b.textContent === 'Take nobody').length;
    expect(exits()).toBe(1);
    hold(true);
    expect(picked(root)).toEqual(['Esk']);
    expect(exits()).toBe(1);
    press(root, 'Take nobody');
    expect(taken).toEqual([null]);
    expect(turned.size).toBe(0);
  });
});
