// Home Base driven as a player drives it: the real scene over its page menus, by pad,
// keyboard and the phone's Back and Menu buttons. Cancel steps back one stage at a time
// (a refund question, the upgrades, the loadout tab) before it ever leaves for the title.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/utils/SceneRouter.js', async (importOriginal) => ({
  ...(await importOriginal()),
  transitionToScene: vi.fn(async () => true),
  transitionToSceneWithBlockedRetry: vi.fn(async () => ({ status: 'started' })),
}));

import { HomeBaseScene } from '../src/scenes/HomeBaseScene.js';
import { PROLOGUE_HOME_BASE_NOTE } from '../src/data/prologueContent.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { transitionToSceneWithBlockedRetry } from '../src/utils/SceneRouter.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { buttonNamed, installMenuDom, makeEmitter, menuScene, nameOf } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

const gameData = loadGameData();
let dom, scene, meta, gameEvents;

const press = (action, payload) => dispatchInputAction(action, payload);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const upgrades = () => scene.mobileUpgrades;
const wentTo = () => vi.mocked(transitionToSceneWithBlockedRetry).mock.calls.map((c) => c[1]);
/** Step the pad's focus until it rests on the named button. */
function step(name) {
  for (let i = 0; i < 80; i++) {
    const el = dom.doc.activeElement;
    if (nameOf(el) === name || el.getAttribute('aria-label') === name) return;
    press(InputAction.NAVIGATE, { dy: 1 });
  }
  throw new Error(`The d-pad never reached ${name}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  _resetInputFocus();
  dom = installMenuDom(vi);
  const store = createFakeStorage();
  vi.stubGlobal('localStorage', store);
  meta = new MetaProgressionManager(gameData.metaUpgrades, 'emblem_rogue_slot_1_meta');
  meta.totalSupply = 1000;
  gameEvents = makeEmitter();
  scene = Object.assign(
    new HomeBaseScene(),
    menuScene({ registry: { meta, activeSlot: 1, startupFlags: { isMobile: true } } }),
    {
      gameData,
      game: { events: gameEvents },
      sys: { isActive: () => true },
      input: { enabled: true },
      sound: { locked: false },
    },
  );
  scene.create();
});
afterEach(() => {
  scene.events.emit('shutdown');
  _resetInputFocus();
  vi.unstubAllGlobals();
});

describe('Home Base by pad', () => {
  it('the d-pad and A open Upgrades; B comes back, with the pad back on Home Base', () => {
    step('Upgrades');
    press(InputAction.CONFIRM);
    expect(upgrades().visible).toBe(true);
    expect(scene.mobileHome.visible).toBe(false);
    press(InputAction.CANCEL);
    expect(upgrades().visible).toBe(false);
    expect(activeInputOwner()).toBe(scene.mobileHome);
    expect(wentTo()).toEqual([]);
  });

  it('the d-pad reaches another tab and A opens it; B returns to the lords, then leaves', async () => {
    step('Skills');
    press(InputAction.CONFIRM);
    expect(scene.mobileHome.tab).toBe('skills');
    press(InputAction.CANCEL);
    expect(scene.mobileHome.tab).toBe('lords');
    expect(wentTo()).toEqual([]);
    press(InputAction.CANCEL);
    press(InputAction.CANCEL); // a second press while the road opens starts nothing more
    await flush();
    expect(wentTo()).toEqual(['Title']);
  });

  it('Start leaves for the title as Cancel does', async () => {
    press(InputAction.PAUSE);
    await flush();
    expect(wentTo()).toEqual(['Title']);
  });
});

describe('Home Base: a first visit', () => {
  it('says what the currencies are for, once', () => {
    const lines = (seen, prologue = 'none') => {
      const asked = new Set(seen);
      const hints = { shouldShow: (key) => !asked.has(key) && Boolean(asked.add(key)) };
      vi.spyOn(meta, 'getPrologueState').mockReturnValue(prologue);
      const registry = { get: (key) => ({ meta, hints })[key] ?? null };
      const visit = Object.assign(new HomeBaseScene(), menuScene(), {
        gameData,
        registry,
        input: { enabled: true },
      });
      visit.create();
      const text = visit.mobileHome.root.querySelector('.mh-onboarding')?.textContent ?? '';
      visit.events.emit('shutdown');
      return text;
    };
    expect(lines([])).toContain('Spend Valor and Supply');
    expect(lines(['homebase_intro'])).toBe('');
    // After the prologue its own line stands for it; the handoff screen said the rest.
    expect(lines([], 'complete')).toContain(PROLOGUE_HOME_BASE_NOTE);
    expect(lines([], 'complete')).not.toMatch(/across runs|starting lords|between runs/);
  });
});

describe('Home Base: the first-visit note', () => {
  it('is gone once an upgrade is owned, even unanswered', () => {
    scene.mobileHome.onboarding = 'Spend your first Valor and Supply in Upgrades.';
    scene.mobileHome.render();
    expect(scene.mobileHome.root.querySelector('.mh-onboarding')).toBeTruthy();
    expect(meta.buyUpgrade('recruit_hp_growth').ok).toBe(true);
    scene.mobileHome.render();
    expect(scene.mobileHome.root.querySelector('.mh-onboarding')).toBeNull();
  });
});

describe('Home Base: leaving', () => {
  it('a transition that began blocks every later one', async () => {
    expect(await scene.runTransition(async () => true)).toBe(true);
    const second = vi.fn(async () => true);
    expect(await scene.runTransition(second)).toBe(false);
    expect(second).not.toHaveBeenCalled();
  });
});

describe('Home Base: refunding an upgrade', () => {
  const ID = 'recruit_hp_growth';
  let supply;
  beforeEach(() => {
    expect(meta.buyUpgrade(ID).ok).toBe(true);
    supply = meta.totalSupply;
    buttonNamed(scene.mobileHome.root, 'Upgrades').click();
    buttonNamed(upgrades().root, 'Refund one tier').click();
  });

  it('asks first: Cancel drops the question, then the upgrades, then leaves', async () => {
    expect(meta.getUpgradeLevel(ID)).toBe(1); // nothing refunded by asking
    expect(nameOf(dom.doc.activeElement)).toBe('Confirm refund');
    press(InputAction.CANCEL);
    expect(upgrades().refundPending).toBe(false);
    expect(upgrades().visible).toBe(true);
    press(InputAction.CANCEL);
    expect(upgrades().visible).toBe(false);
    expect(wentTo()).toEqual([]);
    press(InputAction.CANCEL);
    await flush();
    expect(wentTo()).toEqual(['Title']);
    expect(meta.getUpgradeLevel(ID)).toBe(1);
    expect(meta.totalSupply).toBe(supply);
  });

  it('Escape steps back the same way', () => {
    dom.key('Escape');
    expect(upgrades().refundPending).toBe(false);
    expect(upgrades().visible).toBe(true);
    buttonNamed(upgrades().root, 'Refund one tier').focus();
    dom.key('Escape');
    expect(scene.mobileHome.visible).toBe(true);
  });

  it('confirming refunds one tier once and closes the question', () => {
    const { refundAmount, refundFee } = meta.canRefund(ID);
    press(InputAction.CONFIRM);
    expect(meta.getUpgradeLevel(ID)).toBe(0);
    expect(meta.totalSupply).toBe(supply + refundAmount - refundFee);
    expect(upgrades().refundPending).toBe(false);
    press(InputAction.CONFIRM);
    expect(meta.totalSupply).toBe(supply + refundAmount - refundFee);
    expect(upgrades().visible).toBe(true);
  });

  it("choosing another upgrade drops the question: it never refunds the one that wasn't asked", () => {
    upgrades().root.querySelector('[data-upgrade="recruit_str_growth"]').click();
    expect(upgrades().refundPending).toBe(false);
    expect(meta.getUpgradeLevel(ID)).toBe(1);
  });
});

describe("Home Base: the phone's Back and Menu", () => {
  it('Back never leaves the scene from the lords tab; Menu does', async () => {
    gameEvents.emit('mobile:cancel');
    await flush();
    expect(wentTo()).toEqual([]);
    gameEvents.emit('mobile:menu');
    await flush();
    expect(wentTo()).toEqual(['Title']);
  });

  it('Back closes the upgrades', () => {
    buttonNamed(scene.mobileHome.root, 'Upgrades').click();
    gameEvents.emit('mobile:cancel');
    expect(upgrades().visible).toBe(false);
    expect(scene.mobileHome.visible).toBe(true);
  });

  it('shutdown takes both menus down and hears neither button again', async () => {
    scene.events.emit('shutdown');
    expect(dom.host.querySelector('.mu-screen')).toBeNull();
    expect(dom.host.querySelector('.mu-launch')).toBeNull();
    gameEvents.emit('mobile:menu');
    await flush();
    expect(wentTo()).toEqual([]);
    expect(activeInputOwner()).toBeNull();
  });
});

describe('Home Base: an upgrade still hidden behind a milestone', () => {
  it('has no row, and its list ends on how many wait and for what', () => {
    const sealed = gameData.metaUpgrades.filter((u) => meta.isMilestoneLocked(u));
    const { category } = sealed[0];
    const here = sealed.filter((u) => u.category === category);
    buttonNamed(scene.mobileHome.root, 'Upgrades').click();
    upgrades().selectCategory(category);
    const { root } = upgrades();
    for (const upgrade of here) {
      expect(root.querySelector(`[data-upgrade="${upgrade.id}"]`), upgrade.id).toBeNull();
      expect(nameOf(root)).not.toContain(upgrade.name);
    }
    const lines = root.querySelectorAll('.mu-later').map((line) => line.textContent);
    const waiting = lines.reduce(
      (sum, line) => sum + Number(line.match(/^(\d+) more after/)[1]),
      0,
    );
    expect(waiting).toBe(here.length);
  });

  it('shows once its milestone is reached', () => {
    const sealed = gameData.metaUpgrades.find((u) => meta.isMilestoneLocked(u));
    for (const milestone of sealed.requires.milestones) meta.milestones.add(milestone);
    buttonNamed(scene.mobileHome.root, 'Upgrades').click();
    upgrades().selectCategory(sealed.category);
    const row = upgrades().root.querySelector(`[data-upgrade="${sealed.id}"]`);
    expect(row.querySelector('strong').textContent).toBe(sealed.name);
  });
});
