// Home Base's Skills tab: what it shows after a skill is taken back is what the save holds.
// So is what a lord's card says after a commander or partner is chosen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { installFakeDom } from './helpers/fakeDom.js';
import { installFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { MobileHomeBase } from '../src/ui/MobileHomeBase.js';
import { HomeBaseScene } from '../src/scenes/HomeBaseScene.js';

const gameData = loadGameData();
let storage;

beforeEach(() => {
  installFakeDom(vi);
  storage = installFakeStorage();
});
afterEach(() => vi.unstubAllGlobals());

/** The skills tab of a slot whose commander, Edric, starts with Sol. */
function openSkills() {
  const meta = new MetaProgressionManager(gameData.metaUpgrades, getMetaKey(1));
  meta.purchasedUpgrades.unlock_sol = 1;
  expect(meta.assignSkill('Edric', 'sol')).toBe(true);
  const home = Object.create(MobileHomeBase.prototype);
  Object.assign(home, {
    meta,
    role: 'commander',
    tab: 'skills',
    visible: true,
    onboarding: null,
    root: document.createElement('section'),
    scene: {
      gameData,
      _getHealedLordSelection: () =>
        HomeBaseScene.prototype._getHealedLordSelection.call({ meta, gameData }),
    },
  });
  home.render();
  return { home, meta };
}

const skillButton = (home) =>
  home.root.querySelectorAll('button').find((b) => b.dataset.focus === 'skill-sol');
const held = (home) => skillButton(home).getAttribute('aria-pressed') === 'true';
const said = (home) => home.root.querySelector('.mu-status').textContent;
const savedSkills = () =>
  new MetaProgressionManager(gameData.metaUpgrades, getMetaKey(1)).getSkillAssignments();
const refuseSaves = () =>
  storage.setItem.mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

describe('Home Base: taking a starting skill back', () => {
  it('shows it free once that is saved', () => {
    const { home } = openSkills();
    expect(held(home)).toBe(true);
    skillButton(home).onclick();
    expect(held(home)).toBe(false);
    expect(said(home)).toBe('Reclaim taken back.');
    expect(savedSkills()).toEqual({});
  });

  it('says it could not when the device refuses the save, and the skill stays', () => {
    const { home, meta } = openSkills();
    refuseSaves();
    skillButton(home).onclick();
    expect(said(home)).toBe('Unable to change Reclaim. Please try again.');
    expect(held(home)).toBe(true);
    expect(meta.getSkillAssignments()).toEqual({ Edric: ['sol'] });
    expect(savedSkills()).toEqual({ Edric: ['sol'] });
  });
});

describe('Home Base: choosing a starting lord', () => {
  it('says so when the device refuses the save, for the commander and the partner', () => {
    for (const [action, role] of [
      ['lead', 'commander'],
      ['join', 'partner'],
    ]) {
      storage = installFakeStorage();
      const { home, meta } = openSkills();
      meta.getCommanderChoiceTier = () => 2; // both picks unlocked
      meta.hasMetLord = () => true;
      Object.assign(home, { tab: 'lords', seen: 'Voss' });
      home.render();
      const choose = () =>
        home.root
          .querySelectorAll('button')
          .find((b) => b.dataset.focus === action)
          .onclick();
      const holds = () => home.scene._getHealedLordSelection()[role];
      const before = holds();
      refuseSaves();
      choose();
      expect(said(home), role).toBe('Unable to choose Voss. Please try again.');
      expect(holds(), role).toBe(before);
      storage = installFakeStorage();
      choose();
      expect(holds(), role).toBe('Voss');
      expect(said(home), role).toMatch(/^Voss (leads the run|joins as partner)\.$/);
    }
  });
});
