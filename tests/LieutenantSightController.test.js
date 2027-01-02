// The battle side of the Lieutenant's sight (ui/LieutenantSightController.js): the state is kept
// whatever the drawing does, the tiles shown are the tiles that close, and the second go is
// announced once.
import { describe, expect, it, vi } from 'vitest';
import { LieutenantSightController } from '../src/ui/LieutenantSightController.js';
import { sanitizeLieutenantSightState } from '../src/engine/LieutenantSight.js';

vi.mock('phaser', () => ({ default: {} }));

function setup({ turn = 1, broken = false } = {}) {
  const unit = (name, col, row, over) => ({
    name,
    col,
    row,
    currentHP: 20,
    stats: { HP: 20 },
    hasActed: true,
    ...over,
  });
  const scene = {
    _battleSession: 1,
    battleConfig: {
      cols: 10,
      rows: 10,
      lieutenantSight: { doubleTurn: { every: 4 }, threads: { every: 2 } },
    },
    _lieutenantSightState: sanitizeLieutenantSightState(null),
    turnManager: { turnNumber: turn, currentPhase: 'enemy' },
    enemyUnits: [
      unit('The Lieutenant', 0, 5, { faction: 'enemy', isBoss: true }),
      unit('Fighter', 2, 5, { faction: 'enemy' }),
    ],
    playerUnits: [unit('Sera', 5, 5, { faction: 'player' })],
    npcUnits: [],
    grid: {
      gridToPixel: (col, row) => {
        if (broken) throw new Error('no picture');
        return { x: col * 32, y: row * 32 };
      },
      getTerrainAt: () => ({ name: 'Plain', moveCost: { Infantry: '1' } }),
    },
    undimUnit: vi.fn(),
    showBriefBanner: vi.fn(async () => {
      if (broken) throw new Error('no banner');
    }),
    showMinorHintAt: vi.fn(),
  };
  return { scene, ctrl: new LieutenantSightController(scene).create() };
}

describe('LieutenantSightController', () => {
  it('shows the tiles it will close on, then names whoever it caught there', async () => {
    const { scene, ctrl } = setup();
    expect(ctrl.shown).toEqual([]);
    await ctrl.processPhase();
    const shown = ctrl.shown.map((t) => `${t.col},${t.row}`).sort();
    expect(shown).toEqual(['4,5', '5,4', '5,5', '5,6', '6,5']);
    expect(scene.showBriefBanner).not.toHaveBeenCalled();

    scene.turnManager.turnNumber = 2;
    await ctrl.processPhase();
    expect(scene.showBriefBanner.mock.calls[0][0]).toBe('Red threads hold Sera');
    expect(scene.playerUnits[0]._conditions[0].id).toBe('root');
    expect(ctrl.shown).toEqual([]);
  });

  it('says what the threads do on their own tiles only', async () => {
    const { ctrl } = setup();
    expect(ctrl.infoLine(5, 5)).toBeNull();
    await ctrl.processPhase();
    expect(ctrl.infoLine(5, 5)).toMatch(/^Red threads: .*rooted\.$/);
    expect(ctrl.infoLine(4, 4)).toBeNull();
  });

  it('readies every foe once on the doubled turn, and on no other', async () => {
    const early = setup({ turn: 3 });
    expect(await early.ctrl.secondGo()).toBe(false);
    const { scene, ctrl } = setup({ turn: 4 });
    expect(await ctrl.secondGo()).toBe(true);
    expect(scene.enemyUnits.map((u) => u.hasActed)).toEqual([false, false]);
    expect(scene.undimUnit).toHaveBeenCalledTimes(2);
    expect(ctrl.model().text).toBe('Foes act twice');
    expect(await ctrl.secondGo()).toBe(false);
  });

  it('a drawing that throws costs neither the hold nor the second go', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { scene, ctrl } = setup({ broken: true });
    await ctrl.processPhase();
    scene.turnManager.turnNumber = 2;
    await ctrl.processPhase();
    expect(scene.playerUnits[0]._conditions[0].id).toBe('root');
    scene.turnManager.turnNumber = 4;
    expect(await ctrl.secondGo()).toBe(true);
    expect(scene.enemyUnits[1].hasActed).toBe(false);
    vi.restoreAllMocks();
  });
});
