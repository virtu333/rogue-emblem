// The Event page on a real (fake) DOM: the ⓘ on a choice, the sheet that confirms one, the sheet
// that picks a unit (docs/specs/event-nodes.md §10; ui/EventMenu.js, ui/eventConfirm.js, the
// `sheet` dress of ui/ChoicePicker.js). What the words say is tests/EventChoicePreview.test.js's.
//
// Ways this can fail, a test (or a group) each:
//   1. an HP share is previewed as another number than the choice then takes (rounding, the floor
//      of 1, a unit already hurt, full health);
//   2. the ⓘ's note stays open over the page, closes the page instead of itself, or picks the
//      choice it only explains;
//   3. the confirmation leaves an outcome, its chance or what an effect means out;
//   4. Back applies the choice, or the confirm applies it more than once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEvent } from './helpers/fakeDom.js';
import { buttonNamed, installMenuDom, menuScene, press } from './helpers/menuDom.js';
import { createFakeStorage } from './helpers/fakeStorage.js';
import { addUnit, arriveAs, newRun, runWithEvents, soloEvent } from './eventKit.js';
import { EventController } from '../src/ui/EventController.js';
import { hpEffectPreview } from '../src/engine/EventEffects.js';
import { chooseEventOption, eventView } from '../src/engine/EventCommands.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

let dom;
beforeEach(() => {
  dom = installMenuDom(vi);
  vi.stubGlobal('localStorage', createFakeStorage());
  _resetInputFocus();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The page of `eventId`, open over `run`. */
function open(run, eventId) {
  const node = arriveAs(run, eventId);
  const scene = menuScene({
    runManager: run,
    gameData: run.gameData,
    checkActComplete: vi.fn(),
    drawMap: vi.fn(),
    handleBattle: vi.fn(async () => true),
    _sceneLifecycleGeneration: 1,
    input: { enabled: true },
  });
  const controller = new EventController(scene);
  expect(controller.handleEvent(node)).toBe(true);
  const menu = controller.nativeMenu;
  return {
    node,
    scene,
    menu,
    root: menu.surface.root,
    choice: (id) => menu.surface.root.querySelector(`[data-choice="${id}"]`),
    sheet: () => menu.child?.surface.root ?? null,
  };
}
const textsOf = (root, selector) => root.querySelectorAll(selector).map((n) => n.textContent);

describe('an HP share before it is paid', () => {
  it.each([
    ['everyone, down to 1 at worst', { mode: 'damage', percent: 30, scope: 'all' }, [20, 3, 1]],
    ['everyone, up to full at most', { mode: 'heal', percent: 20, scope: 'all' }, [20, 19, 1]],
    ['the commander, an exact amount', { mode: 'damage', value: 4, scope: 'commander' }, [20, 9]],
    ['everyone, to a number of HP', { mode: 'damage', to: 5, scope: 'all' }, [20, 4, 9]],
    ['everyone, healed to full', { mode: 'heal', scope: 'all' }, [2, 20, 7]],
  ])('%s: the preview is what the choice leaves', (_name, hp, health) => {
    const run = runWithEvents([soloEvent([{ type: 'hp', ...hp }])]);
    while (run.roster.length < health.length) addUnit(run, 'Fighter', { name: `F${run.roster.length}` }); // prettier-ignore
    run.roster.forEach((unit, i) => {
      unit.currentHP = Math.min(unit.stats.HP, health[i] ?? unit.stats.HP);
    });
    const node = arriveAs(run, 'solo');
    const before = run.roster.map((u) => u.currentHP);
    const shown = hpEffectPreview(run, hp);
    expect(shown.length).toBe(hp.scope === 'commander' ? 1 : run.roster.length);
    expect(shown.map(({ unit, from }) => from === before[run.roster.indexOf(unit)])).not.toContain(
      false,
    );
    expect(chooseEventOption(run, node.id, 'go').ok).toBe(true);
    for (const { unit, to } of shown) expect(unit.currentHP, unit.name).toBe(to);
    // Nobody the preview left out was touched.
    for (const [i, unit] of run.roster.entries())
      if (!shown.some((s) => s.unit === unit)) expect(unit.currentHP).toBe(before[i]);
  });

  it('says nothing of a unit the seed picks', () => {
    expect(hpEffectPreview(newRun(), { mode: 'damage', percent: 20, scope: 'randomUnit' })).toEqual(
      [],
    );
  });
});

describe("a choice's ⓘ", () => {
  it('opens a note over the page and closes on a second tap; the choice is not taken', () => {
    const page = open(newRun({ gold: 1000 }), 'wandering_smith');
    const info = page.choice('temper').closest('.ev-choice-row').querySelector('.ev-info');
    expect(info.getAttribute('aria-expanded')).toBe('false');
    info.click();
    expect(page.sheet()).toBeNull();
    expect(info.getAttribute('aria-expanded')).toBe('true');
    expect(textsOf(page.root, '.ev-notes dt')).toEqual([
      'Free forge',
      'Flaw',
      "If the weapon can't take a flaw",
    ]);
    info.click();
    expect(page.root.querySelector('.ev-notes')).toBeNull();
    expect(info.getAttribute('aria-expanded')).toBe('false');
  });

  it('holds one note at a time, and a press anywhere else puts it away', () => {
    const page = open(newRun({ gold: 1000 }), 'wandering_smith');
    const infos = page.root.querySelectorAll('.ev-info');
    expect(infos.length).toBeGreaterThan(1);
    infos[0].click();
    infos[1].click();
    expect(page.root.querySelectorAll('.ev-notes')).toHaveLength(1);
    expect(infos[0].getAttribute('aria-expanded')).toBe('false');
    // A press inside the note keeps it.
    const dispatch = (target) =>
      target.dispatchEvent(new FakeEvent('pointerdown', { bubbles: true }));
    dispatch(page.root.querySelector('.ev-notes'));
    expect(page.root.querySelectorAll('.ev-notes')).toHaveLength(1);
    dispatch(page.root.querySelector('.ev-intro'));
    expect(page.root.querySelector('.ev-notes')).toBeNull();
  });

  it('Back closes the note first, then the page', () => {
    const page = open(newRun({ gold: 1000 }), 'wandering_smith');
    const info = page.root.querySelector('.ev-info');
    info.click();
    page.menu.requestClose();
    expect(page.root.querySelector('.ev-notes')).toBeNull();
    expect(dom.doc.activeElement).toBe(info);
    expect(page.scene.eventOverlay).toBeTruthy();
    page.menu.requestClose();
    expect(page.scene.eventOverlay).toBeFalsy();
  });
});

describe('the confirmation', () => {
  it('has a row per outcome with its chance, and says what each effect means under it', () => {
    const run = newRun({ gold: 1000 });
    const page = open(run, 'plague_village');
    const view = eventView(run, page.node.id).choices.find((c) => c.id === 'loot');
    page.choice('loot').click();
    const sheet = page.sheet();
    expect(sheet.classList.contains('is-sheet')).toBe(true);
    // Every line of the preview is in it, and every note, in words.
    const text = sheet.textContent;
    for (const line of view.preview) {
      for (const part of line.parts) expect(text).toContain(part.text);
      for (const note of line.notes) expect(text).toContain(note.text);
    }
    expect(textsOf(sheet, '.ev-out-lead')).toEqual(
      view.preview.map((line) => line.lead).filter(Boolean),
    );
  });

  it("shows the commander's HP before and after, in the unit's own line", () => {
    const run = runWithEvents([
      soloEvent([{ type: 'hp', mode: 'damage', percent: 40, scope: 'commander' }]),
    ]);
    const lord = run.getCommander();
    lord.stats.HP = 20;
    lord.currentHP = 20;
    const page = open(run, 'solo');
    page.choice('go').click();
    // 40% of 20 is 8.
    expect(textsOf(page.sheet(), '.ev-hp')).toEqual([`${lord.name}, HP 20 → 12`]);
  });

  it('shows everyone whose HP would change, each with both numbers, and no one else', () => {
    const run = runWithEvents([
      soloEvent([{ type: 'hp', mode: 'heal', percent: 50, scope: 'all' }]),
    ]);
    const [hurt, whole] = run.roster;
    for (const unit of run.roster) unit.currentHP = unit.stats.HP;
    hurt.stats.HP = 20;
    hurt.currentHP = 4;
    const page = open(run, 'solo');
    page.choice('go').click();
    const rows = page.sheet().querySelectorAll('.ev-hp-unit');
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([`${hurt.name}, HP 4 to 14`]);
    expect(whole).toBeTruthy();
  });

  it('a fight and what winning it brings are two rows', () => {
    const page = open(newRun({ gold: 1000 }), 'collectors');
    page.choice('fight').click();
    const rows = page.sheet().querySelectorAll('.ev-out');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('An elite fight, foes +1 level');
    expect(rows[0].textContent).not.toContain('gold');
    expect(rows[1].textContent).toMatch(/^Win\+700 gold/);
  });

  it('Back leaves the event as it was; the confirm takes the choice once', async () => {
    const run = newRun({ gold: 1000 });
    const page = open(run, 'twin_altar');
    page.choice('dawn').click();
    press(page.sheet(), 'Back');
    expect(page.sheet()).toBeNull();
    expect(run.gold).toBe(1000);
    expect(page.root.inert).toBe(false);
    page.choice('dawn').click();
    const confirm = buttonNamed(page.sheet(), 'Choose · 200 G');
    confirm.click();
    confirm.click();
    await vi.waitFor(() => expect(page.sheet()).toBeNull());
    expect(run.gold).toBe(800);
    expect(run.eventLog).toHaveLength(1);
    // One way on: the page's Continue, with the header's button gone.
    expect(page.menu.closeButton.hidden).toBe(true);
    expect(page.root.querySelectorAll('button').map((b) => b.textContent)).toContain('Continue');
  });
});

describe('picking who', () => {
  it('each row says the figure the choice reads or spends, for that unit', () => {
    const run = newRun({ gold: 1000 });
    const brant = addUnit(run, 'Fighter', { name: 'Brant' });
    const page = open(run, 'old_swordmaster');
    page.choice('spar').click();
    const row = page
      .sheet()
      .querySelectorAll('button')
      .find((b) => b.textContent.includes('Brant'));
    expect(row.textContent).toContain(`SKL + SPD ${brant.stats.SKL + brant.stats.SPD}`);
  });
});
