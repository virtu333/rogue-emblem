// The Pause menu as a run card (ui-polish PR 2): where the run stands, read at a glance, over
// the menu's actions as tiles. The card's model is pure (pauseRunCardModel); the phone menu
// (MobilePauseMenu) draws it with the actions as glyph tiles and Abandon Run in the footer.
//
// Ways this can fail, a test each:
//   1. the card names a row the route map's own header does not (two readings of one map);
//   2. in a battle the card shows the route's row instead of the turn and par, or counts a
//      unit that has fallen;
//   3. the army's summary miscounts the hurt, or calls a unit at exactly half "below half";
//   4. gold loses its separators, the battle's own Vision is ignored for the run's, or the
//      prologue shows a Vision it has not granted;
//   5. a long army pushes faces past the card instead of counting the rest;
//   6. a tile's line under its name joins the button's name ("Settings Sound, play…"), so
//      every reader and test that asks for "Settings" misses it;
//   7. Abandon Run sits among the tiles, beside Resume, instead of apart in the footer;
//   8. the run's lists come before the actions, so a long run pushes Resume off an upright
//      phone;
//   9. the confirm step keeps the run card, or loses Cancel's focus;
//  10. a glyph is not 12x12 or uses a tone the CSS does not paint.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import {
  PAUSE_ARMY_FACES,
  armySummary,
  healthTone,
  pauseRunCardModel,
  pauseRunCardSource,
} from '../src/ui/pauseRunCardModel.js';
import { loomHeader } from '../src/ui/loomModel.js';
import { MENU_GLYPH_NAMES, menuGlyphRuns } from '../src/ui/menuGlyphs.js';
import { MobilePauseMenu } from '../src/ui/MobilePauseMenu.js';
import { resetMenuMotion } from '../src/ui/menuMotion.js';
import { _resetInputFocus, popInputScope, pushInputScope } from '../src/utils/inputFocus.js';

const unit = (name, hp, max) => ({ name, currentHP: hp, stats: { HP: max } });

/** A plain run on a route map: rows 0..9, the party standing on row 2. */
function plainRun(extra = {}) {
  const nodes = Array.from({ length: 10 }, (_, row) => ({ id: `n${row}`, row }));
  return {
    actIndex: 1,
    currentAct: 'act2',
    nodeMap: { actId: 'act2', nodes },
    currentNodeId: 'n2',
    difficultyModifiers: { label: 'Dusk' },
    gold: 12200,
    visionChargesRemaining: 2,
    roster: [unit('Edric', 30, 30), unit('Sera', 20, 21), unit('Gaspar', 9, 20)],
    ...extra,
  };
}

describe('the run card model', () => {
  it('reads the act, the rung and the row as the route map header does', () => {
    const card = pauseRunCardModel({ run: plainRun() });
    const header = loomHeader({ actIndex: 1, actName: 'x', region: 'y', rows: 10, frontierRow: 2 });
    expect(card.kicker).toEqual(['Paused', 'Dusk', 'Row 4 of 10']);
    // The route map says the same row of the same map.
    expect(header.sub).toContain('ROW 4 OF 10');
    expect(card.act).toBe('Act II');
    expect(card.title).toBeTruthy();
  });

  it('in a battle says the turn and par, and counts only the units standing', () => {
    const run = plainRun();
    const card = pauseRunCardModel({
      run,
      battle: {
        turn: 3,
        par: 7,
        units: [unit('Edric', 12, 30), unit('Sera', 0, 21), unit('Tamsin', 18, 18)],
        vision: 1,
      },
    });
    expect(card.kicker).toEqual(['Paused', 'Dusk', 'Turn 3', 'Par 7']);
    expect(card.army.label).toBe('On the field');
    expect(card.army.units.map((u) => u.name)).toEqual(['Edric', 'Tamsin']);
    expect(card.army.summary).toBe('2 units · 1 hurt, 1 below half');
    // The battle's Vision, not the run's saved count.
    expect(card.stats.find((s) => s.kind === 'vision').text).toBe('Vision 1');
    // No par (a map without one): no par in the kicker.
    const noPar = pauseRunCardModel({ run, battle: { turn: 1, par: null, units: [] } });
    expect(noPar.kicker).toEqual(['Paused', 'Dusk', 'Turn 1']);
    expect(noPar.army).toBeNull();
  });

  it('calls a unit at exactly half hurt, not below half', () => {
    expect(healthTone(10, 20)).toBe('hurt');
    expect(healthTone(9, 20)).toBe('low');
    expect(healthTone(20, 20)).toBe('full');
    expect(healthTone(25, 20)).toBe('full');
    const tones = (list) => list.map(([hp, max]) => ({ tone: healthTone(hp, max) }));
    expect(armySummary(tones([[5, 5]]))).toBe('1 unit · all at full HP');
    expect(
      armySummary(
        tones([
          [5, 5],
          [4, 5],
        ]),
      ),
    ).toBe('2 units · 1 hurt');
    expect(
      armySummary(
        tones([
          [1, 5],
          [4, 5],
          [2, 5],
        ]),
      ),
    ).toBe('3 units · 3 hurt, 2 below half');
  });

  it('shows gold with separators, the Eclipse when it is on, and Vision', () => {
    const card = pauseRunCardModel({
      run: plainRun(),
      eclipse: { phase: { id: 'pale', name: 'Pale', index: 0 }, shadow: 4, cap: 60 },
    });
    expect(card.stats.map((s) => [s.kind, s.text])).toEqual([
      ['eclipse', 'Pale'],
      ['gold', '12,200 G'],
      ['vision', 'Vision 2'],
    ]);
    expect(card.stats[0].detail).toBe('4 shadow');
    const off = pauseRunCardModel({ run: plainRun() });
    expect(off.stats.map((s) => s.kind)).toEqual(['gold', 'vision']);
  });

  it('in the prologue names the chapter, no rung, and no Vision before it is granted', () => {
    const run = plainRun({ mode: 'prologue', visionChargesRemaining: 0 });
    run.nodeMap.prologue = { title: 'The Quarry Road' };
    const card = pauseRunCardModel({ run });
    expect(card.act).toBe('Prologue');
    expect(card.title).toBe('The Quarry Road');
    expect(card.kicker).toEqual(['Paused', 'Row 4 of 10']);
    expect(card.stats.map((s) => s.kind)).toEqual(['gold']);
    const chapter = pauseRunCardModel({ run, prologueTitle: 'Banner at Dawn' });
    expect(chapter.title).toBe('Banner at Dawn');
  });

  it('counts the faces past the card instead of drawing them all', () => {
    const roster = Array.from({ length: PAUSE_ARMY_FACES + 3 }, (_, i) => unit(`U${i}`, 5, 5));
    const card = pauseRunCardModel({ run: plainRun({ roster }) });
    expect(card.army.units).toHaveLength(PAUSE_ARMY_FACES);
    expect(card.army.more).toBe(3);
    expect(card.army.summary).toBe(`${PAUSE_ARMY_FACES + 3} units · all at full HP`);
  });

  it('is null without a run', () => {
    expect(pauseRunCardModel({ run: null })).toBeNull();
    expect(pauseRunCardSource({})).toBeNull();
  });

  it('reads a real run on the route map and in a battle', () => {
    const rm = new RunManager(loadGameData());
    rm.startRun({ runSeed: 7 });
    const map = pauseRunCardSource({ runManager: rm });
    expect(map.kicker[0]).toBe('Paused');
    expect(map.kicker.at(-1)).toMatch(/^Row 1 of \d+$/);
    expect(map.act).toBe('Act I');
    expect(map.army.units.length).toBe(rm.roster.length);
    const battle = pauseRunCardSource({
      runManager: rm,
      turnManager: { turnNumber: 2 },
      turnPar: 6,
      playerUnits: rm.roster.slice(0, 1),
      getVisionChargesRemaining: () => 0,
    });
    expect(battle.kicker.slice(-2)).toEqual(['Turn 2', 'Par 6']);
    expect(battle.army.units).toHaveLength(1);
    expect(battle.stats.find((s) => s.kind === 'vision').text).toBe('Vision 0');
  });
});

describe('the menu glyphs', () => {
  it('are 12x12 maps, in the three bronze tones but for the two currencies', () => {
    const coloured = new Set(['valor', 'supply']);
    expect(MENU_GLYPH_NAMES.length).toBeGreaterThan(0);
    for (const name of MENU_GLYPH_NAMES) {
      const runs = menuGlyphRuns(name);
      expect(runs.length, name).toBeGreaterThan(0);
      for (const run of runs) {
        if (!coloured.has(name)) expect(['l', 'g', 's'], name).toContain(run.tone);
        expect(run.x + run.w, name).toBeLessThanOrEqual(12);
        expect(run.y, name).toBeLessThan(12);
      }
    }
    expect(menuGlyphRuns('nope')).toBeNull();
  });
});

/** A button's name from its content: the text of every part not hidden from readers. */
function nameOf(el) {
  if (el.getAttribute?.('aria-hidden') === 'true') return '';
  if (el.tagName === '#TEXT') return el._text;
  return el._text + el.children.map(nameOf).join('');
}

describe('the phone pause menu', () => {
  let dom;
  let overlay;
  const source = (text, extra = {}) => ({ text, activate: vi.fn(), ...extra });

  beforeEach(() => {
    dom = installFakeDom(vi);
    _resetInputFocus();
    const scene = {
      game: { events: { on: vi.fn(), off: vi.fn() } },
      events: { once: vi.fn(), off: vi.fn() },
      runManager: plainRun(),
    };
    overlay = {
      scene,
      visible: true,
      confirmMessage: '',
      confirmActions: [],
      menuActions: [
        source('Resume'),
        source('Redraw road', { lead: true, detail: '300 Valor · 5 left' }),
        source('Settings'),
        source('More Info'),
        source('Compendium'),
        source('Save & Return to Title'),
        source('Abandon Run'),
      ],
      burdens: [
        { id: 'ill_omen', label: 'Ill Omen', short: '2 left', line: 'Shadow.', detail: '2' },
      ],
      blessings: [{ label: 'Keen Eye', tier: 'I', line: '+10 Hit.' }],
      prologue: null,
      gameData: null,
      hasActiveSubOverlay: () => false,
      _hideConfirm: vi.fn(),
      hide: vi.fn(),
      _releaseInput: vi.fn(),
    };
    pushInputScope(overlay, () => {});
  });

  afterEach(() => {
    popInputScope(overlay);
    _resetInputFocus();
    vi.unstubAllGlobals();
  });

  it('draws the card, then the run action, the actions, the lists and the footer', () => {
    const menu = new MobilePauseMenu(overlay);
    const panel = menu.root.querySelector('.mp-panel');
    expect(panel.classList.contains('mp-card')).toBe(true);
    // The framed panel holds one body, which scrolls: the frame's corners never move.
    expect(panel.children.map((c) => c.className)).toEqual(['mp-body']);
    const order = panel.children[0].children.map((c) => c.className.split(' ')[0]);
    expect(order).toEqual([
      'mp-head',
      'mp-stats',
      'mp-army',
      'mp-lead',
      'mp-actions',
      'mp-lists',
      'mp-foot',
    ]);
    expect(nameOf(panel.querySelector('.mp-kicker'))).toBe('Paused · Dusk · Row 4 of 10');
    // Resume leads the actions and holds the focus.
    const actions = panel.querySelector('.mp-actions');
    expect(actions.children[0].textContent).toBe('Resume');
    expect(dom.doc.activeElement).toBe(actions.children[0]);
    menu.destroy();
  });

  it('keeps each tile named by its action alone, its line a description', () => {
    const menu = new MobilePauseMenu(overlay);
    const tiles = menu.root.querySelectorAll('.mp-tile');
    const names = tiles.map(nameOf);
    expect(names).toEqual([
      'Redraw road300 Valor · 5 left',
      'Settings',
      'More Info',
      'Compendium',
      'Save & Return to Title',
    ]);
    const settings = tiles[1];
    const hint = menu.root
      .querySelectorAll('.mp-hint')
      .find((h) => h.id === settings.getAttribute('aria-describedby'));
    expect(hint.textContent).toBe('Sound, play, display');
    expect(settings.querySelector('svg.mg-gear')).toBeTruthy();
    menu.destroy();
  });

  it('keeps Abandon Run apart in the footer, after the save line', () => {
    const menu = new MobilePauseMenu(overlay);
    const foot = menu.root.querySelector('.mp-foot');
    expect(foot.children.map((c) => c.textContent)).toEqual([
      'Progress saves automatically after every action.',
      'Abandon Run',
    ]);
    expect(foot.children[1].classList.contains('mp-danger')).toBe(true);
    expect(menu.root.querySelector('.mp-actions').textContent).not.toContain('Abandon');
    // A press reaches the overlay's own action.
    foot.children[1].click();
    expect(overlay.menuActions.at(-1).activate).toHaveBeenCalledTimes(1);
    menu.destroy();
  });

  it('says when the battle is not saved yet', () => {
    overlay.scene._saveRetry = { isUnsaved: () => true };
    const menu = new MobilePauseMenu(overlay);
    const note = menu.root.querySelector('.mp-note');
    expect(note.textContent).toBe('Not saved yet: Save & Return tries again.');
    expect(note.classList.contains('is-warn')).toBe(true);
    menu.destroy();
  });

  it('heads Paused alone where there is no run', () => {
    delete overlay.scene.runManager;
    const menu = new MobilePauseMenu(overlay);
    expect(menu.root.querySelector('.mp-kicker').textContent).toBe('Paused');
    expect(menu.root.querySelector('.mp-stats')).toBeNull();
    expect(menu.root.querySelector('.mp-army')).toBeNull();
    menu.destroy();
  });

  it('opens with its entrance, and returns from a screen it opened without a second one', () => {
    // The test before closed a card a moment ago: that would make this one a swap.
    resetMenuMotion();
    const menu = new MobilePauseMenu(overlay);
    expect(menu.root.classList.contains('is-entering')).toBe(true);
    expect(menu.root.classList.contains('is-swapping')).toBe(false);
    overlay.hasActiveSubOverlay = () => true;
    menu.sync();
    expect(menu.root.hidden).toBe(true);
    overlay.hasActiveSubOverlay = () => false;
    menu.sync();
    expect(menu.root.hidden).toBe(false);
    expect(menu.root.classList.contains('is-swapping')).toBe(true);
    menu.destroy();
  });

  it('asks to confirm without the card, Cancel focused', () => {
    const menu = new MobilePauseMenu(overlay);
    overlay.confirmActions = [source('Cancel'), source('Abandon run')];
    overlay.confirmMessage = 'Abandon this run?';
    menu.sync();
    const panel = menu.root.querySelector('.mp-panel');
    expect(panel.classList.contains('mp-confirm')).toBe(true);
    expect(panel.querySelector('.mp-head')).toBeNull();
    expect(panel.querySelector('h2').textContent).toBe('Confirm action');
    expect(panel.querySelector('.mp-message').textContent).toBe('Abandon this run?');
    expect(dom.doc.activeElement.textContent).toBe('Cancel');
    menu.destroy();
  });
});
