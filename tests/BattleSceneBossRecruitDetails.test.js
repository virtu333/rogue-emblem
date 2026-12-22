// The boss recruit draft as the battle opens it: what a candidate's card says, and what
// recruiting does to the run.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateBossRecruitCandidatesMock } = vi.hoisted(() => ({
  generateBossRecruitCandidatesMock: vi.fn(),
}));

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
  },
}));

vi.mock('../src/engine/BossRecruitSystem.js', async () => {
  const actual = await vi.importActual('../src/engine/BossRecruitSystem.js');
  return {
    ...actual,
    generateBossRecruitCandidates: generateBossRecruitCandidatesMock,
  };
});

import { installMenuDom, press, makeEmitter } from './helpers/menuDom.js';
import { BattleScene } from '../src/scenes/BattleScene.js';
import { GrowthCeremonyController } from '../src/ui/GrowthCeremonyController.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

function makeScene() {
  const scene = new BattleScene();
  scene.registry = {
    get: (key) => (key === 'settings' ? { getReduceMotion: () => true } : null),
  };
  scene.events = makeEmitter();
  scene.hideLootRoster = vi.fn();
  scene.showLootScreen = vi.fn();
  scene.runManager = {
    currentAct: 'act2',
    roster: [],
    getEffectiveMetaEffects: () => ({}),
    shouldTriggerThirdLord: () => false,
  };
  scene.gameData = {
    classes: [
      {
        name: 'Wyvern Rider',
        description: 'A flying juggernaut — tough and strong in the air, but magic cuts deep.',
      },
    ],
    skills: [{ id: 'flurry', name: 'Flurry', description: 'Strikes again.' }],
  };
  return scene;
}

const rhea = (over = {}) => ({
  isLord: false,
  displayName: 'Rhea',
  unit: {
    name: 'Rhea',
    className: 'Wyvern Rider',
    level: 10,
    mov: 8,
    currentHP: 32,
    stats: { HP: 32, STR: 14, MAG: 3, SKL: 9, SPD: 12, DEF: 11, RES: 6, LCK: 5, MOV: 8 },
    proficiencies: [],
    skills: [],
    ...over,
  },
});

/** Open the draft on the scene; returns its menu's root and Rhea's card. */
function open(scene) {
  BattleScene.prototype.showBossRecruitScreen.call(scene);
  const { root } = scene._bossRecruitOverlay.domMenu;
  return { root, card: root.querySelector('.ch-card') };
}

describe('BattleScene boss recruit card details', () => {
  beforeEach(() => {
    installMenuDom(vi);
    _resetInputFocus();
    generateBossRecruitCandidatesMock.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    _resetInputFocus();
  });

  it('shows what the candidates are compared by (core stats, MOV, weapons, skill)', () => {
    generateBossRecruitCandidatesMock.mockReturnValue([
      rhea({
        proficiencies: [
          { type: 'Lance', rank: 'Prof' },
          { type: 'Axe', rank: 'Mast' },
        ],
        skills: ['flurry'],
      }),
    ]);
    const { card } = open(makeScene());
    const text = card.textContent;
    expect(text).toContain('Rhea');
    expect(text).toContain('Wyvern Rider');
    expect(text).toContain('HP32/32');
    for (const [stat, value] of Object.entries({ STR: 14, SPD: 12, DEF: 11, RES: 6 }))
      expect(
        card.querySelectorAll('.ch-stat').some((c) => c.textContent.startsWith(`${stat}${value}`)),
        stat,
      ).toBe(true);
    expect(text).toContain('MOV 8');
    const weapons = card.querySelector('.ch-weapons');
    expect(weapons.children.map((w) => w.getAttribute('title')).join()).toMatch(/Lance.*,.*Axe/);
    expect(text).toContain('Flurry');
    // The class's own description is not on the card.
    expect(text).not.toContain('flying juggernaut');
  });

  it('recruiting adds the unit to the army once, shows its join card, then the loot', async () => {
    const join = vi
      .spyOn(GrowthCeremonyController.prototype, 'showRecruit')
      .mockResolvedValue(undefined);
    generateBossRecruitCandidatesMock.mockReturnValue([rhea()]);
    const scene = makeScene();
    const { root, card } = open(scene);

    card.click();
    expect(scene.runManager.roster).toHaveLength(0);
    press(root, 'Recruit');

    expect(scene.runManager.roster).toHaveLength(1);
    expect(scene.runManager.roster[0]?.name).toBe('Rhea');
    expect(scene.hideLootRoster).toHaveBeenCalledTimes(1);
    expect(join).toHaveBeenCalledWith({ unit: scene.runManager.roster[0], kind: 'boss' });
    await vi.waitFor(() => expect(scene.showLootScreen).toHaveBeenCalled());
    expect(scene.showLootScreen).toHaveBeenCalledTimes(1);
  });

  it('reading the full details recruits nobody', () => {
    generateBossRecruitCandidatesMock.mockReturnValue([rhea()]);
    const scene = makeScene();
    scene.textures = { exists: () => false };
    const { root } = open(scene);
    press(root, 'Full unit details');
    const sheet = scene._bossRecruitOverlay.inspector;
    expect(sheet.root.textContent).toContain('Wyvern Rider');
    sheet.onClose();
    expect(scene.runManager.roster).toHaveLength(0);
    expect(scene.showLootScreen).not.toHaveBeenCalled();
    expect(root.isConnected).toBe(true);
  });

  it('opens without class data', () => {
    generateBossRecruitCandidatesMock.mockReturnValue([rhea()]);
    const scene = makeScene();
    scene.gameData = {}; // no classes array
    const { card } = open(scene);
    expect(card.textContent).toContain('Rhea');
    expect(card.textContent).not.toContain('flying juggernaut');
  });
});
