// The difficulty screen on a (fake) DOM: the terms under the banners and the window with the
// rest of a rung's rules (ui/RunSetupMenu.js, ui/difficultyTerms.js). What the numbers are is
// tests/ChoiceContent.test.js's.
//
// Ways this can fail, a test each:
//   1. a rule behind "more rules" cannot be read, or the window shows another rung's;
//   2. Escape in that window leaves the screen, or the window cannot be opened again;
//   3. a rung with a couple of rules hides them behind a button;
//   4. a locked rung's terms cannot be read, or it can be confirmed;
//   5. the army upgrades being off changes who leads and nothing says so (or it is said when
//      nothing changes).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/utils/SceneRouter.js', () => ({
  transitionToScene: vi.fn(() => Promise.resolve(true)),
  TRANSITION_REASONS: { BEGIN_RUN: 'begin_run', BACK: 'back' },
}));

import { FakeEvent } from './helpers/fakeDom.js';
import { buttonNamed, installMenuDom, menuScene, press } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';
import { DifficultySelectScene } from '../src/scenes/DifficultySelectScene.js';
import { rungModifierRules } from '../src/engine/RevivalStoneRoad.js';
import { transitionToScene } from '../src/utils/SceneRouter.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

const data = loadGameData();

beforeEach(() => {
  installMenuDom(vi);
  vi.stubGlobal('localStorage', createFakeStorage());
  _resetInputFocus();
  transitionToScene.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open({ milestones = [], pair = { commander: 'Edric', partner: 'Sera' } } = {}) {
  const meta = {
    hasMilestone: (m) => milestones.includes(m),
    getMilestones: () => milestones,
    getLordSelection: () => pair,
  };
  const scene = Object.assign(new DifficultySelectScene(), menuScene({}));
  scene.init({ gameData: data });
  scene.meta = meta;
  scene.modes = scene._buildModes();
  scene.selectedIndex = 0;
  scene._draw();
  const root = scene.domSetup.surface.root;
  return {
    scene,
    root,
    terms: () => root.querySelector('.ch-banner-detail'),
    choose: (index) => root.querySelector(`[data-focus="choice-${index}"]`).click(),
    more: () => root.querySelector('[data-focus="rules"]'),
    rules: () => scene.domSetup.help?.surface.root ?? null,
  };
}
const textsOf = (root, selector) => root.querySelectorAll(selector).map((n) => n.textContent);

describe('the terms of a rung', () => {
  it('opens every rule the numbers leave out, for the rung that is chosen', () => {
    const page = open({ milestones: ['beatGame', 'beatDusk', 'beatHard'] });
    for (const [index, id] of [
      [1, 'dusk'],
      [3, 'lunatic'],
    ]) {
      page.choose(index);
      page.more().click();
      const rest = rungModifierRules(data, id).filter((rule) => !rule.cell);
      expect(page.more().textContent).toBe(`${rest.length} more rules`);
      expect(textsOf(page.rules(), 'li').sort()).toEqual(rest.map((rule) => rule.text).sort());
      expect(page.rules().getAttribute('aria-label')).toContain(data.difficulty.modes[id].label);
      press(page.rules(), 'Close');
      expect(page.rules()).toBeNull();
    }
  });

  it('closes the rules on Escape, not the screen, and opens them again', () => {
    const page = open({ milestones: ['beatGame'] });
    page.choose(1);
    page.more().click();
    page.rules().dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
    expect(page.rules()).toBeNull();
    expect(transitionToScene).not.toHaveBeenCalled();
    page.more().click();
    expect(page.rules()).not.toBeNull();
  });

  it("reads First Light's two rules where they stand", () => {
    const page = open();
    expect(page.more()).toBeNull();
    expect(textsOf(page.terms(), 'li')).toEqual(
      rungModifierRules(data, 'normal')
        .filter((rule) => !rule.cell)
        .map((rule) => rule.text),
    );
  });

  it('lets a locked rung be read, never confirmed', () => {
    const page = open();
    page.choose(2);
    expect(textsOf(page.terms(), '.dt-cell').length).toBeGreaterThan(0);
    page.more().click();
    expect(page.rules()).not.toBeNull();
    press(page.rules(), 'Close');
    expect(buttonNamed(page.root, 'Confirm').disabled).toBe(true);
    page.scene._confirm();
    expect(transitionToScene).not.toHaveBeenCalled();
  });

  it('says who leads when army upgrades are off, only where that is someone else', () => {
    const says = (page) => textsOf(page.terms(), '.re-note').join(' ');
    const own = open({ pair: { commander: 'Kira', partner: 'Voss' } });
    expect(says(own)).toBe('');
    own.scene._toggleMetaMode();
    expect(says(own)).toBe('Edric leads with Sera while army upgrades are off.');
    const same = open();
    same.scene._toggleMetaMode();
    expect(says(same)).toBe('');
  });
});
