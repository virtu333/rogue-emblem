// The two forced choices on a pad: the promotion chooser (PromotionChoicePanel) and the boss's
// reward draft (BossRecruitOverlay). Navigate moves, Confirm takes the focused control, Cancel
// answers null, and the pad goes back to whatever is below once they close.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { rollDraft } = vi.hoisted(() => ({ rollDraft: vi.fn() }));
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/engine/BossRecruitSystem.js', async () => ({
  ...(await vi.importActual('../src/engine/BossRecruitSystem.js')),
  generateBossRecruitCandidates: rollDraft,
}));

import { installMenuDom, sceneEvents } from './helpers/menuDom.js';
import { loadGameData } from './testData.js';
import { PromotionChoicePanel } from '../src/ui/PromotionChoicePanel.js';
import { BossRecruitOverlay } from '../src/ui/BossRecruitOverlay.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  pushInputScope,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';

const gameData = loadGameData();
const cls = (name) => gameData.classes.find((c) => c.name === name);
const focused = () => document.activeElement;
const navigate = (dx) => dispatchInputAction(InputAction.NAVIGATE, { dx, dy: 0 });
const below = { name: 'the menu below' };

/** Step the pad until `wanted` holds of the focused control. */
function walkTo(wanted) {
  for (let i = 0; i < 40 && !wanted(focused()); i++) navigate(1);
  expect(wanted(focused())).toBe(true);
}

function unitOf(name, className) {
  return {
    name,
    className,
    level: 5,
    currentHP: 20,
    faction: 'player',
    stats: { HP: 20, STR: 8, MAG: 3, SKL: 6, SPD: 7, DEF: 5, RES: 3, LCK: 4, MOV: 5 },
    proficiencies: [{ type: 'Sword', rank: 'Prof' }],
    skills: [],
    consumables: [],
    inventory: [],
  };
}

function makeScene() {
  return {
    gameData,
    events: sceneEvents(),
    textures: { exists: () => false },
    // Reduced motion: the draft's seal beat is skipped, so Recruit answers at once.
    registry: { get: (key) => (key === 'settings' ? { getReduceMotion: () => true } : null) },
    hideLootRoster: vi.fn(),
  };
}

beforeEach(() => {
  installMenuDom(vi);
  _resetInputFocus();
  pushInputScope(below, () => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  _resetInputFocus();
});

describe('PromotionChoicePanel gamepad routing', () => {
  function open() {
    const targets = [cls('Swordmaster'), cls('Assassin')];
    const panel = new PromotionChoicePanel(
      makeScene(),
      unitOf('Daska', 'Myrmidon'),
      targets,
      gameData.skills,
    );
    return { panel, targets, answer: panel.show() };
  }

  it('NAVIGATE moves between the paths; CONFIRM picks one, then confirms it', async () => {
    const { answer, targets } = open();
    expect(focused().dataset.path).toBe('Swordmaster');
    navigate(1);
    expect(focused().dataset.path).toBe('Assassin');
    navigate(-1);
    expect(focused().dataset.path).toBe('Swordmaster');
    navigate(1);
    dispatchInputAction(InputAction.CONFIRM);
    expect(focused().getAttribute('aria-pressed')).toBe('true');
    walkTo((el) => el.textContent === 'Confirm promotion');
    dispatchInputAction(InputAction.CONFIRM);
    await expect(answer).resolves.toBe(targets[1]);
    expect(activeInputOwner()).toBe(below);
  });

  it('CANCEL resolves null and closes it', async () => {
    const { answer } = open();
    dispatchInputAction(InputAction.CANCEL);
    await expect(answer).resolves.toBeNull();
    expect(document.querySelectorAll('.gr-chooser')).toHaveLength(0);
  });

  it('destroy() releases the input-focus scope', async () => {
    const { panel, answer } = open();
    expect(activeInputOwner()).not.toBe(below);
    panel.destroy();
    expect(activeInputOwner()).toBe(below);
    await expect(answer).resolves.toBeNull();
  });
});

describe('BossRecruitOverlay gamepad routing', () => {
  function open() {
    const candidates = ['Daska', 'Brom'].map((name) => ({
      unit: unitOf(name, 'Myrmidon'),
      isLord: false,
      className: 'Myrmidon',
      displayName: name,
    }));
    const run = {
      currentAct: 'act1',
      roster: [],
      fallenUnits: [],
      getEffectiveMetaEffects: () => ({}),
    };
    rollDraft.mockReturnValue(candidates);
    const overlay = new BossRecruitOverlay(makeScene(), run, gameData);
    return { overlay, candidates, answer: new Promise((resolve) => overlay.show(resolve)) };
  }
  const isCard = (name) => (el) => el.dataset.choiceCard === name;

  it('NAVIGATE moves across the cards; CONFIRM picks one, then recruits it', async () => {
    const { answer, candidates } = open();
    walkTo(isCard('Daska'));
    walkTo(isCard('Brom'));
    dispatchInputAction(InputAction.CONFIRM);
    walkTo((el) => el.textContent === 'Recruit');
    dispatchInputAction(InputAction.CONFIRM);
    await expect(answer).resolves.toBe(candidates[1].unit);
    expect(activeInputOwner()).toBe(below);
  });

  it('CANCEL skips (null)', async () => {
    const { answer } = open();
    dispatchInputAction(InputAction.CANCEL);
    await expect(answer).resolves.toBeNull();
  });

  it('_cleanup() releases the input-focus scope', () => {
    const { overlay } = open();
    expect(activeInputOwner()).not.toBe(below);
    overlay._cleanup();
    expect(activeInputOwner()).toBe(below);
  });
});
