// The pad on the Compendium: L1/R1 turn categories, the d-pad moves the focus through the
// filters and entries, A presses it, B and Start close. Real menu, real game data.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputAction } from '../src/utils/InputActions.js';
import {
  activeInputOwner,
  dispatchInputAction,
  pushInputScope,
  _resetInputFocus,
} from '../src/utils/inputFocus.js';
import { loadGameData } from './testData.js';
import { CompendiumOverlay, TAB_DEFS } from '../src/ui/CompendiumOverlay.js';
import { OUT_OF_PRINT } from '../src/data/compendiumHints.js';
import { installMenuDom, menuScene } from './helpers/menuDom.js';

const gameData = loadGameData();
const LABELS = TAB_DEFS.map((d) => d.label);
const LORDS_TAB = LABELS.indexOf('Lords'); // filter-less

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

function open() {
  const scene = menuScene();
  const onClose = vi.fn();
  const overlay = new CompendiumOverlay(scene, gameData, onClose);
  overlay.show();
  const menu = overlay.domMenu;
  const strips = () => menu.surface.root.querySelectorAll('nav');
  const pressed = (strip) => strip?.querySelector('[aria-pressed="true"]').textContent;
  return {
    overlay,
    scene,
    onClose,
    menu,
    strips,
    category: () => pressed(strips()[0]),
    filter: () => pressed(strips()[1]),
    rows: () => menu.list.querySelectorAll('.re-row'),
  };
}

/** Step the d-pad until the control with this focus key has the focus. */
function stepTo(key) {
  for (let i = 0; i < 400; i++) {
    if (dom.doc.activeElement.dataset.focus === key) return;
    dispatchInputAction(InputAction.NAVIGATE, { dy: 1 });
  }
  throw new Error(`The d-pad never reached ${key}`);
}

describe('CompendiumOverlay gamepad', () => {
  it('show() claims the input stack on the first category; hide() releases it', () => {
    const { overlay, menu, category } = open();
    expect(activeInputOwner()).toBe(menu.surface);
    expect(category()).toBe(LABELS[0]);
    overlay.hide();
    expect(activeInputOwner()).toBe(null);
    expect(dom.host.querySelector('.re-live-menu')).toBe(null);
  });

  it('L1/R1 turn categories with wraparound, the focus following', () => {
    const { category } = open();
    dispatchInputAction(InputAction.NEXT_UNIT);
    expect(category()).toBe(LABELS[1]);
    expect(dom.doc.activeElement.textContent).toBe(LABELS[1]);
    dispatchInputAction(InputAction.PREV_UNIT);
    dispatchInputAction(InputAction.PREV_UNIT);
    expect(category()).toBe(LABELS.at(-1));
  });

  it('A on a filter narrows the list; another category drops the filter', () => {
    const { filter, rows } = open();
    const all = rows().length;
    expect(filter()).toBe('All');
    stepTo('filter-1');
    dispatchInputAction(InputAction.CONFIRM);
    expect(filter()).toBe(TAB_DEFS[0].filters[1]);
    expect(rows()).toHaveLength(
      gameData.weapons.filter((w) => w.type === 'Sword' && !OUT_OF_PRINT.includes(w.name)).length,
    );
    expect(rows().length).toBeLessThan(all);
    // The filter keeps the focus, so the next step goes on from it.
    expect(dom.doc.activeElement.dataset.focus).toBe('filter-1');
    dispatchInputAction(InputAction.NEXT_UNIT);
    expect(filter()).toBe('All');
    // Less Dawn Dance (closed) and the retired ones.
    expect(rows()).toHaveLength(gameData.skills.filter((s) => !s.retired).length - 1);
  });

  it('a category without filters shows no filter strip', () => {
    const { category, strips } = open();
    for (let i = 0; i < LORDS_TAB; i++) dispatchInputAction(InputAction.NEXT_UNIT);
    expect(category()).toBe('Lords');
    expect(strips()).toHaveLength(1);
  });

  it('the d-pad walks the entries and A opens the focused one', () => {
    const { menu, overlay } = open();
    for (let i = 0; i < LABELS.indexOf('Terrain'); i++) dispatchInputAction(InputAction.NEXT_UNIT);
    stepTo('entry-2');
    dispatchInputAction(InputAction.CONFIRM);
    expect(menu.detail.querySelector('h3').textContent).toBe(gameData.terrain[2].name);
    expect(overlay.visible).toBe(true);
  });

  it('CANCEL and PAUSE close it, firing onClose once', () => {
    for (const action of [InputAction.CANCEL, InputAction.PAUSE]) {
      const { overlay, onClose } = open();
      dispatchInputAction(action);
      expect(overlay.visible).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(activeInputOwner()).toBe(null);
    }
  });

  it('only the topmost (compendium) scope receives dispatched actions', () => {
    const sceneSpy = vi.fn();
    pushInputScope({ id: 'pause' }, sceneSpy);
    const { category } = open();
    dispatchInputAction(InputAction.NEXT_UNIT);
    expect(sceneSpy).not.toHaveBeenCalled();
    expect(category()).toBe(LABELS[1]);
  });

  it('scene shutdown while open releases the input scope (no leak to the next scene)', () => {
    const { overlay, scene } = open();
    scene.events.emit('shutdown'); // hard shutdown, host never called hide()
    expect(activeInputOwner()).toBe(null);
    expect(dom.host.querySelector('.re-live-menu')).toBe(null);
    expect(() => overlay.hide()).not.toThrow(); // later host-driven hide stays safe
  });
});
