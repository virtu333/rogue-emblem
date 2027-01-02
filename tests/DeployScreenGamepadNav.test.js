// The deploy screen on a pad: every row and button is reached with the stick, Confirm presses
// what is focused, and the menu gives the pad back when it closes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { buttonNamed, installMenuDom, makeEmitter } from './helpers/menuDom.js';
import { DeployScreenOverlay } from '../src/ui/DeployScreenOverlay.js';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';

beforeEach(() => {
  installMenuDom(vi);
  _resetInputFocus();
});
afterEach(() => {
  vi.unstubAllGlobals();
  _resetInputFocus();
});

function show(count, limits = { min: 1, max: 6 }) {
  const roster = Array.from({ length: count }, (_, i) => ({
    name: `Unit${i}`,
    className: 'Soldier',
    level: 5,
    isCommander: i === 0,
    currentHP: 20,
    stats: { HP: 20, MOV: 5 },
  }));
  const scene = {
    events: makeEmitter(),
    registry: { get: () => null },
    battleParams: { objective: 'rout' },
  };
  const onConfirm = vi.fn();
  const overlay = new DeployScreenOverlay(
    scene,
    { roster, getRoster: () => roster },
    { classes: [] },
  );
  overlay.show(roster, limits, onConfirm);
  const { root } = overlay.domMenu;
  const rows = () => root.querySelectorAll('.re-party-row');
  /** Step down until `target()` has focus, as a player would; fails if it is never reached. */
  const stepTo = (target) => {
    for (let i = 0; i < count + 12 && document.activeElement !== target(); i++)
      dispatchInputAction(InputAction.NAVIGATE, { dy: 1, dx: 0 });
    expect(document.activeElement).toBe(target());
  };
  return {
    overlay,
    roster,
    onConfirm,
    root,
    row: (i) => rows()[i],
    stepTo,
    chosen: () => rows().filter((r) => r.getAttribute('aria-pressed') === 'true').length,
  };
}
const confirm = () => dispatchInputAction(InputAction.CONFIRM);

describe('DeployScreenOverlay gamepad navigation', () => {
  it('claims the pad and starts with something focused', () => {
    const { overlay, root } = show(5);
    expect(activeInputOwner()).toBe(overlay.domMenu);
    expect(root.contains(document.activeElement)).toBe(true);
    expect(document.activeElement.tagName).toBe('BUTTON');
  });

  it('the stick reaches the last row of a long roster', () => {
    const { row, stepTo, chosen } = show(14);
    stepTo(() => row(13));
    confirm();
    expect(chosen()).toBe(2);
  });

  it('Confirm on a row toggles it, and the row keeps the focus', () => {
    const { row, stepTo, chosen } = show(5);
    expect(chosen()).toBe(1);
    stepTo(() => row(1));
    confirm();
    expect(chosen()).toBe(2);
    expect(document.activeElement).toBe(row(1));
    confirm();
    expect(chosen()).toBe(1);
  });

  it('Confirm on the commander changes nothing', () => {
    const { row, stepTo, chosen } = show(5);
    stepTo(() => row(0));
    confirm();
    expect(row(0).getAttribute('aria-pressed')).toBe('true');
    expect(chosen()).toBe(1);
  });

  it('Confirm on Deploy starts the battle with the commander', () => {
    const { root, roster, stepTo, onConfirm } = show(5);
    stepTo(() => buttonNamed(root, 'Deploy 1 of 6'));
    confirm();
    // Going short is asked about once, on the same button, which keeps the focus.
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(buttonNamed(root, 'Deploy anyway'));
    confirm();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0]).toContain(roster[0]);
  });

  it('gives the pad back on cleanup', () => {
    const { overlay } = show(5);
    overlay._cleanup();
    expect(activeInputOwner()).toBe(null);
  });
});
