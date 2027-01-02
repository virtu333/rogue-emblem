import { describe, it, expect, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
  },
}));

// End turn asks only when nobody has acted this turn, in the button or key that was pressed: the
// same press again ends it (endTurnAsk.js). The question must never be a trap: Back, Escape, a
// press off the map and one on the board each take it back without ending the turn, and Back never
// opens Pause while it is up.
const { BattleScene } = await import('../src/scenes/BattleScene.js');
const { InputController } = await import('../src/ui/InputController.js');
const { MobileBattleHUD } = await import('../src/ui/MobileBattleHUD.js');
const { DesktopBattlePanel } = await import('../src/ui/DesktopBattlePanel.js');
const { pendingEndTurn } = await import('../src/ui/endTurnAsk.js');

function hudWithPending() {
  const hud = Object.create(MobileBattleHUD.prototype);
  hud.endTurnPending = { state: 'PLAYER_IDLE', turn: 1 };
  hud.lastSnapshot = 'stale';
  hud.sync = vi.fn();
  return hud;
}

function idleScene(hud) {
  return {
    isStoryInputLocked: () => false,
    _isPrologueGateActive: () => false,
    isDevToolsEnabled: () => false,
    isMobileInput: true,
    inspectMode: false,
    battleState: 'PLAYER_IDLE',
    visionDialog: null,
    unitDetailOverlay: null,
    inspectionPanel: { visible: false, hide: vi.fn() },
    pauseOverlay: null,
    lootGroup: [],
    debugOverlay: null,
    selectedUnit: null,
    forceEndTurn: vi.fn(),
    refreshEndTurnControl: vi.fn(),
    showPauseMenu: vi.fn(),
    handleCancel: vi.fn(),
    clearInspectionVisuals: vi.fn(),
    _mobileBattleHud: hud,
    canRequestCancel(opts) {
      return BattleScene.prototype.canRequestCancel.call(this, opts);
    },
    isCancelableBattleState() {
      return BattleScene.prototype.isCancelableBattleState.call(this);
    },
    requestCancel(opts) {
      return BattleScene.prototype.requestCancel.call(this, opts);
    },
  };
}

/** A battle where pressing End turn is allowed, on a phone's rail or the desktop's panel. */
function planning(Panel, units) {
  const scene = {
    battleState: 'PLAYER_IDLE',
    turnManager: { turnNumber: 2, currentPhase: 'player' },
    playerUnits: units.map((unit) => ({ currentHP: 10, hasActed: false, ...unit })),
    canForceEndTurn: () => true,
    isStoryInputLocked: () => false,
    _isPrologueGateActive: () => false,
    forceEndTurn: vi.fn(),
  };
  const panel = Object.create(Panel.prototype);
  Object.assign(panel, { scene, endTurnPending: null, sync: vi.fn(), available: () => true });
  return { scene, panel };
}

for (const [where, Panel] of [
  ['the phone', MobileBattleHUD],
  ['the desktop', DesktopBattlePanel],
]) {
  describe(`End turn on ${where}`, () => {
    it('asks once when nobody has acted, and the same press again ends the turn', () => {
      // Failure: the press that ended the last turn lands on the new one and throws it away.
      const { scene, panel } = planning(Panel, [{}, {}]);
      panel.requestEndTurn();
      expect(scene.forceEndTurn).not.toHaveBeenCalled();
      expect(pendingEndTurn(panel)).not.toBeNull();
      panel.requestEndTurn();
      expect(scene.forceEndTurn).toHaveBeenCalledTimes(1);
      expect(pendingEndTurn(panel)).toBeNull();
    });

    it('asks nothing once one unit has acted, however many still can', () => {
      const { scene, panel } = planning(Panel, [{ hasActed: true }, {}, {}]);
      panel.requestEndTurn();
      expect(scene.forceEndTurn).toHaveBeenCalledTimes(1);
      // A move that can no longer be taken back counts; the fallen do not.
      const moved = planning(Panel, [{ _movementCommitted: true }, {}]);
      moved.panel.requestEndTurn();
      expect(moved.scene.forceEndTurn).toHaveBeenCalledTimes(1);
      const fallen = planning(Panel, [{ hasActed: true, currentHP: 0 }, {}]);
      fallen.panel.requestEndTurn();
      expect(fallen.scene.forceEndTurn).not.toHaveBeenCalled();
    });

    it('forgets the question when the turn or what the player is doing changes', () => {
      const { scene, panel } = planning(Panel, [{}]);
      panel.requestEndTurn();
      scene.turnManager.turnNumber = 3;
      panel.requestEndTurn();
      expect(scene.forceEndTurn).not.toHaveBeenCalled();
      expect(pendingEndTurn(panel)).not.toBeNull();
      panel.cancelEndTurn();
      expect(pendingEndTurn(panel)).toBeNull();
    });

    it('asks nothing where a guided step answers instead', () => {
      const { scene, panel } = planning(Panel, [{}]);
      scene._isPrologueGateActive = () => true;
      panel.requestEndTurn();
      expect(scene.forceEndTurn).toHaveBeenCalledTimes(1);
      expect(pendingEndTurn(panel)).toBeNull();
    });
  });
}

describe('end-turn confirm dismissal', () => {
  it('cancelEndTurn closes a pending confirm and re-renders the rail', () => {
    const hud = hudWithPending();
    expect(hud.cancelEndTurn()).toBe(true);
    expect(hud.endTurnPending).toBeNull();
    expect(hud.lastSnapshot).toBe('');
    expect(hud.sync).toHaveBeenCalledTimes(1);
    // nothing left to close
    expect(hud.cancelEndTurn()).toBe(false);
    expect(hud.sync).toHaveBeenCalledTimes(1);
  });

  it('Back or Escape closes the confirm instead of opening Pause, and ends no turn', () => {
    const hud = hudWithPending();
    const scene = idleScene(hud);
    expect(scene.canRequestCancel({ allowPause: false })).toBe(true);
    expect(scene.requestCancel({ cancelAction: true })).toBe(true);
    expect(hud.endTurnPending).toBeNull();
    expect(scene.showPauseMenu).not.toHaveBeenCalled();
    expect(scene.forceEndTurn).not.toHaveBeenCalled();
    // the next Back at idle is the ordinary one again: Pause
    expect(scene.requestCancel({ cancelAction: true })).toBe(true);
    expect(scene.showPauseMenu).toHaveBeenCalledTimes(1);
  });

  it('a tap off the map closes the confirm', () => {
    const hud = hudWithPending();
    const scene = idleScene(hud);
    scene.grid = { pixelToGrid: () => null };
    const input = new InputController(scene);
    input._screenToWorld = (x, y) => ({ x, y });
    input._isPointerOverInteractive = () => false;
    input.onClick({ x: -10, y: -10 });
    expect(hud.endTurnPending).toBeNull();
    expect(scene.forceEndTurn).not.toHaveBeenCalled();
  });

  it('a tap on the board closes the confirm and still acts as a tap', () => {
    const hud = hudWithPending();
    const scene = idleScene(hud);
    scene.grid = { pixelToGrid: () => ({ col: 2, row: 3 }) };
    const input = new InputController(scene);
    input._screenToWorld = (x, y) => ({ x, y });
    input.refreshTileInfo = vi.fn();
    input.handleIdleClick = vi.fn();
    input.onClick({ x: 80, y: 112 });
    expect(hud.endTurnPending).toBeNull();
    expect(input.handleIdleClick).toHaveBeenCalledWith({ col: 2, row: 3 });
    expect(scene.forceEndTurn).not.toHaveBeenCalled();
  });
});
