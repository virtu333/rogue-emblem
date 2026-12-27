// Home Base's Starting skills tab: what it says after Remove is what the save holds.
// So is what its lords pages say after a commander or partner is chosen.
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
    onboarding: [],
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

const removeButton = (home) =>
  home.root.querySelectorAll('button').find((b) => b.dataset.focus === 'remove-sol');
const pageText = (home) => home.root.textContent;
const savedSkills = () =>
  new MetaProgressionManager(gameData.metaUpgrades, getMetaKey(1)).getSkillAssignments();

describe('Home Base: removing a starting skill', () => {
  it('says so once the removal is saved', () => {
    const { home } = openSkills();
    removeButton(home).onclick();
    expect(pageText(home)).toContain('Skill removed.');
    expect(removeButton(home)).toBeUndefined();
    expect(savedSkills()).toEqual({});
  });

  it('says it could not when the device refuses the save, and the skill stays', () => {
    const { home, meta } = openSkills();
    storage.setItem.mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    removeButton(home).onclick();
    expect(pageText(home)).not.toContain('Skill removed.');
    expect(pageText(home)).toContain('Unable to remove this skill.');
    expect(removeButton(home)).toBeDefined();
    expect(meta.getSkillAssignments()).toEqual({ Edric: ['sol'] });
    expect(savedSkills()).toEqual({ Edric: ['sol'] });
  });
});

describe('Home Base: choosing a starting lord', () => {
  const lordButton = (home) =>
    home.root.querySelectorAll('button').find((b) => /^lord-/.test(b.dataset.focus || ''));

  it('says so when the device refuses the save, for the commander and the partner', () => {
    for (const role of ['commander', 'partner']) {
      storage = installFakeStorage();
      const { home, meta } = openSkills();
      meta.getCommanderChoiceTier = () => 2; // both picks unlocked
      meta.hasMetLord = () => true;
      Object.assign(home, { role, tab: 'lords', camp: null });
      home.render(role);
      const { focus } = lordButton(home).dataset;
      const name = focus.slice('lord-'.length);
      storage.setItem.mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
      lordButton(home).onclick();
      expect(pageText(home), role).toContain(`Unable to select ${name}.`);
      expect(lordButton(home).dataset.focus, role).toBe(focus);
      storage = installFakeStorage();
      lordButton(home).onclick();
      expect(pageText(home), role).toContain(`${name} selected.`);
    }
  });
});
