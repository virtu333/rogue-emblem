// The deploy screen (DeployScreenOverlay over PartyMenus.showDeploymentMenu): who may fight,
// what Deploy hands back, where Back and Roster lead, and when the overlay lets go.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { transitionToSceneMock } = vi.hoisted(() => ({
  transitionToSceneMock: vi.fn().mockResolvedValue(true),
}));
vi.mock('../src/utils/SceneRouter.js', () => ({
  transitionToScene: transitionToSceneMock,
  TRANSITION_REASONS: { BACK: 'BACK' },
}));

const { rosterSheets } = vi.hoisted(() => ({ rosterSheets: [] }));
vi.mock('../src/ui/MobileRosterSheet.js', () => ({
  MobileRosterSheet: class {
    constructor(options) {
      this.options = options;
      this.destroyed = false;
      rosterSheets.push(this);
    }
    destroy() {
      this.destroyed = true;
    }
  },
}));

import { buttonNamed, installMenuDom, press, makeEmitter } from './helpers/menuDom.js';
import { DeployScreenOverlay } from '../src/ui/DeployScreenOverlay.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

const makeUnit = (name) => ({
  name,
  level: 1,
  className: 'Fighter',
  currentHP: 18,
  stats: { HP: 18 },
});
const units = (...names) => names.map(makeUnit);

function open({
  roster = units('Edric', 'Sera', 'Brom'),
  limits = { min: 1, max: 3 },
  runManager = { roster, getRoster: vi.fn(() => roster) },
  initial = null,
} = {}) {
  const scene = {
    events: makeEmitter(),
    registry: { get: () => null },
    battleParams: { objective: 'rout' },
  };
  const gameData = { classes: [], lords: [] };
  const onConfirm = vi.fn();
  const overlay = new DeployScreenOverlay(scene, runManager, gameData);
  scene._deployOverlay = overlay;
  overlay.show(roster, limits, onConfirm, initial);
  const { root } = overlay.domMenu;
  const rows = () => root.querySelectorAll('.re-party-row');
  return {
    scene,
    gameData,
    runManager,
    overlay,
    onConfirm,
    root,
    row: (name) => rows().find((r) => r.querySelector('strong').textContent === name),
    names: () => rows().map((r) => r.querySelector('strong').textContent),
    chosen: () =>
      rows()
        .filter((r) => r.getAttribute('aria-pressed') === 'true')
        .map((r) => r.querySelector('strong').textContent),
    deployed: () => onConfirm.mock.calls[0][0].map((u) => u.name),
  };
}

describe('DeployScreenOverlay', () => {
  beforeEach(() => {
    installMenuDom(vi);
    _resetInputFocus();
    transitionToSceneMock.mockReset().mockResolvedValue(true);
    rosterSheets.length = 0;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    _resetInputFocus();
  });

  it('shows a row for every unit and the Deploy, Back and Roster buttons', () => {
    const { root, names } = open();
    expect(root.getAttribute('aria-label')).toBe('Deploy units');
    expect(names()).toEqual(['Edric', 'Sera', 'Brom']);
    for (const label of ['Deploy', 'Back', 'Roster']) expect(buttonNamed(root, label)).toBeTruthy();
  });

  it('lists every unit of a long roster, and any of them can be chosen', () => {
    const roster = units('Edric', ...Array.from({ length: 12 }, (_, i) => `Unit${i + 1}`));
    const { names, row, chosen } = open({ roster, limits: { min: 1, max: 6 } });
    expect(names()).toHaveLength(13);
    row('Unit12').click();
    expect(chosen()).toEqual(['Edric', 'Unit12']);
  });

  it('Edric is always chosen and cannot be left out', () => {
    const { row, chosen } = open();
    expect(row('Edric').textContent).toContain('Commander · Required');
    expect(row('Edric').getAttribute('aria-disabled')).toBe('true');
    expect(chosen()).toEqual(['Edric']);
    row('Edric').click();
    expect(chosen()).toEqual(['Edric']);
  });

  it('pressing a row toggles that unit', () => {
    const { row, chosen } = open();
    row('Sera').click();
    expect(chosen()).toEqual(['Edric', 'Sera']);
    row('Sera').click();
    expect(chosen()).toEqual(['Edric']);
  });

  it('Deploy hands back the chosen units in roster order', () => {
    const { root, row, onConfirm, deployed } = open();
    row('Brom').click();
    row('Sera').click();
    row('Sera').click();
    press(root, 'Deploy');
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(deployed()).toEqual(['Edric', 'Brom']);
  });

  it('Deploy is blocked below the minimum', () => {
    const { root, onConfirm, overlay } = open({ limits: { min: 2, max: 3 } });
    expect(buttonNamed(root, 'Deploy').disabled).toBe(true);
    // Even a press that reaches the handler starts nothing.
    buttonNamed(root, 'Deploy').click();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(overlay._closed).toBe(false);
  });

  it('never takes more than the maximum', () => {
    const { root, row, deployed } = open({
      roster: units('Edric', 'Sera', 'Brom', 'Thorn'),
      limits: { min: 1, max: 2 },
    });
    row('Sera').click();
    row('Brom').click();
    press(root, 'Deploy');
    expect(deployed()).toEqual(['Edric', 'Sera']);
  });

  it('Back goes to the route map and closes once the map is up', async () => {
    const { root, scene, gameData, runManager, overlay } = open();
    press(root, 'Back');
    expect(transitionToSceneMock).toHaveBeenCalledWith(
      scene,
      'NodeMap',
      { gameData, runManager },
      { reason: 'BACK' },
    );
    await vi.waitFor(() => expect(overlay._closed).toBe(true));
    expect(root.isConnected).toBe(false);
  });

  it('Back does nothing without a run to go back to', () => {
    const { root, overlay } = open({ runManager: null });
    expect(() => press(root, 'Back')).not.toThrow();
    expect(transitionToSceneMock).not.toHaveBeenCalled();
    expect(root.isConnected).toBe(true);
    expect(overlay._closed).toBe(false);
  });

  it('opens with the units it is given, whoever fought last', () => {
    const { chosen } = open({ initial: new Set(['Sera']) });
    expect(chosen()).toEqual(['Edric', 'Sera']);
  });

  it('Roster opens the roster, and closing it keeps the choice on the fresh roster', () => {
    const { root, row, chosen, runManager, scene, onConfirm } = open();
    row('Sera').click();
    press(root, 'Roster');
    expect(rosterSheets).toHaveLength(1);
    expect(rosterSheets[0].options.units).toBe(runManager.roster);

    const refreshed = units('Edric', 'Brom', 'Sera');
    runManager.getRoster.mockReturnValue(refreshed);
    rosterSheets[0].options.onClose();
    expect(rosterSheets[0].destroyed).toBe(true);
    expect(chosen()).toEqual(['Edric', 'Sera']);
    expect(scene.roster).toBe(refreshed);
    press(root, 'Deploy');
    expect(onConfirm.mock.calls[0][0]).toEqual([refreshed[0], refreshed[2]]);
  });

  it('cleanup takes the menu off the page and lets the scene go', () => {
    const { overlay, scene, root } = open();
    overlay._cleanup();
    expect(root.isConnected).toBe(false);
    expect(overlay._closed).toBe(true);
    expect(scene._deployOverlay).toBeNull();
  });

  it('a second Deploy press after the first starts nothing more', () => {
    const { root, onConfirm, overlay } = open();
    const deploy = buttonNamed(root, 'Deploy');
    deploy.click();
    deploy.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(overlay._closed).toBe(true);
  });

  it('cleanup leaves the scene alone when a newer overlay has taken its place', () => {
    const { overlay, scene } = open();
    const newer = new DeployScreenOverlay(scene, null, {});
    scene._deployOverlay = newer;
    overlay._cleanup();
    expect(scene._deployOverlay).toBe(newer);
  });
});
