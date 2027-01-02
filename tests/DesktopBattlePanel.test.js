// The desktop battle's side panel: what it says, how its map is scaled, and which row an arrow
// key goes to. How it follows the battle: DesktopBattlePanelSync.test.js, and in a browser
// tests/e2e/desktop-battle-panel.spec.js.
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import {
  actionHint,
  isBackRow,
  objectiveExtra,
  panelMode,
  stepMenuCell,
  stillPress,
  turnLine,
  unitSubtitle,
  unitTiles,
} from '../src/ui/desktopBattleModel.js';
import { MAX_TILE_CSS, desktopCanvasSize, desktopMapZoom } from '../src/ui/DesktopBattlefield.js';
import { DesktopBattlePanel } from '../src/ui/DesktopBattlePanel.js';
import { installMenuDom } from './helpers/menuDom.js';
import { loadGameData } from './testData.js';
import { VILLAGE_KINDS } from '../src/engine/VillageKinds.js';
import { villageObjectiveLine } from '../src/engine/VillageSystem.js';
import { battleRail } from '../src/ui/battleRail.js';
import {
  compactBattleObjective,
  secondaryObjectiveStatus,
} from '../src/ui/battleSidebarDisplay.js';
import { railOwnsMenus } from '../src/ui/battleMenuModel.js';

const TILE = 32;
/** A tile's side on screen, in CSS px: world px × zoom × CSS px per canvas px. */
function tileOnScreen(cssWidth, cssHeight, cols, rows) {
  const canvas = desktopCanvasSize(cssWidth, cssHeight);
  const zoom = desktopMapZoom({
    cssWidth,
    cssHeight,
    canvasWidth: canvas.width,
    map: { width: cols * TILE, height: rows * TILE },
  });
  return { canvas, tile: (TILE * zoom * cssWidth) / canvas.width };
}

describe('the board fills the space beside the panel', () => {
  it('is as wide as that space less a margin on a 1440 x 900 window', () => {
    // 1440 - 304 (panel) = 1136 wide; 22 px clear on each side leaves 1092 for 16 tiles.
    expect(tileOnScreen(1136, 900, 16, 10).tile).toBeCloseTo(68.25, 1);
  });

  it('is bounded by the height when the window is wide', () => {
    // 1080 - 2 × 22 = 1036 for 12 rows.
    expect(tileOnScreen(1560, 1080, 16, 12).tile).toBeCloseTo(86.33, 1);
  });

  it('caps the tiles of a tiny map', () => {
    expect(tileOnScreen(2200, 1400, 8, 6).tile).toBeCloseTo(MAX_TILE_CSS, 5);
  });

  it('never makes the canvas smaller than its own UI, nor stretches the picture', () => {
    for (const [w, h] of [
      [420, 480],
      [996, 720],
      [1136, 900],
      [1560, 1080],
      [3000, 900],
    ]) {
      const { width, height } = desktopCanvasSize(w, h);
      expect(width, `${w}x${h}`).toBeGreaterThanOrEqual(640);
      expect(height, `${w}x${h}`).toBeGreaterThanOrEqual(480);
      expect(width / height, `${w}x${h}`).toBeCloseTo(w / h, 2);
    }
  });

  it('answers 1 before the page has a size', () => {
    expect(desktopMapZoom({ cssWidth: 0, cssHeight: 0, canvasWidth: 640, map: null })).toBe(1);
  });
});

describe('the lines at the top', () => {
  it('takes the par, its grade and the pressure out of the turn counter', () => {
    expect(turnLine('Turn: 3 / Par: 7 (S)')).toEqual({
      par: { turns: 7, grade: 'S' },
      pressure: '',
    });
    expect(turnLine('Turn: 9 / Par: 7 (B) | Pressure: +2 Atk').pressure).toBe('+2 Atk');
    expect(turnLine('Turn: 1')).toEqual({ par: null, pressure: '' });
  });

  it('counts the foes left in plain words', () => {
    expect(compactBattleObjective('Rout: 6 enemies remaining')).toMatch(/^Rout · 6 foes left$/);
    expect(compactBattleObjective('Rout: 1 enemy remaining')).toMatch(/1 foe left$/);
  });

  it('keeps the objective’s later lines apart', () => {
    expect(objectiveExtra('Escape\n  Turn limit: 8 \n\nVillage safe')).toEqual([
      'Turn limit: 8',
      'Village safe',
    ]);
    expect(objectiveExtra('Rout')).toEqual([]);
  });
});

describe('the objective’s later lines beside its side parts', () => {
  const recruit = 'Recruit: reach Rowan with a lord';
  const tiles = [{}, { uncontested: true }, ...VILLAGE_KINDS.map((kind) => ({ kind }))];
  it.each(tiles)('leaves out what a village’s own part says (%o), and nothing else', (tile) => {
    const village = villageObjectiveLine(tile);
    const text = `Rout: 5 enemies remaining\n${recruit}\n${village}`;
    expect(objectiveExtra(text, secondaryObjectiveStatus({ village: 'intact' }))).toEqual([
      recruit,
    ]);
    expect(objectiveExtra(text)).toEqual([recruit, village]);
  });
});

describe('the unit card', () => {
  const unit = (over = {}) => ({
    name: 'Edric',
    className: 'Lord',
    level: 8,
    mov: 4,
    stats: { HP: 23, STR: 10, MAG: 2, SKL: 11, SPD: 12, DEF: 6, RES: 3, LCK: 9 },
    weapon: {
      name: 'Iron Sword',
      type: 'Sword',
      might: 5,
      hit: 95,
      crit: 0,
      weight: 5,
      range: '1',
    },
    skills: [],
    ...over,
  });
  const tiles = (u) => Object.fromEntries(unitTiles(u));

  it('shows the eight numbers a fight is judged by', () => {
    const card = tiles(unit());
    expect(card.Attack).toBe('15'); // STR 10 + Might 5
    expect(card['Atk speed']).toBe('9'); // SPD 12 - (Weight 5 - STR 10 / 5)
    expect(card.Avoid).toBe('33'); // SPD 12 × 2 + LCK 9
    expect(card).toMatchObject({ Def: '6', Res: '3', Move: '4' });
  });

  it('shows no attack for a staff or empty hands', () => {
    for (const weapon of [null, { name: 'Heal', type: 'Staff', range: '1' }]) {
      const card = tiles(unit({ weapon }));
      expect([card.Attack, card.Hit, card.Crit]).toEqual(['–', '–', '–']);
      expect(card['Atk speed']).toBe('12');
    }
  });

  it('does not repeat a foe’s class under its name', () => {
    expect(unitSubtitle(unit())).toBe('Lord · Lv 8');
    expect(unitSubtitle(unit({ name: 'Fighter', className: 'Fighter', level: 4 }))).toBe('Level 4');
  });
});

describe('the skills and affixes on a unit card', () => {
  afterEach(() => vi.unstubAllGlobals());
  const lines = (faction) => {
    installMenuDom(vi);
    const panel = Object.create(DesktopBattlePanel.prototype);
    panel.scene = { gameData: loadGameData() };
    panel.face = () => null;
    const card = panel.unitCard({
      name: 'Knight',
      className: 'Knight',
      faction,
      level: 9,
      currentHP: 20,
      stats: { HP: 20, STR: 8, MAG: 0, SKL: 6, SPD: 4, DEF: 9, RES: 2, LCK: 3 },
      weapon: null,
      affixes: ['thorns'],
      skills: ['wrath'],
    });
    return [...card.querySelector('.dk-skills').children].map((line) => line.textContent);
  };

  it('a foe’s say their rule in the card, where the mouse can’t follow', () => {
    expect(lines('enemy')).toEqual([
      'Thorns Reflects 25% of adjacent hit damage; cannot kill',
      'Seethe +30 Crit at half HP or less',
    ]);
  });

  it('an ally’s are names', () => {
    expect(lines('player')).toEqual(['Thorns', 'Seethe']);
  });
});

describe('what the panel shows for each battle state', () => {
  const at = (battleState, open) => panelMode({ battleState }, open);

  it('follows the state, with a menu or a forecast only while one is open', () => {
    expect(at('PLAYER_IDLE')).toBe('turn');
    expect(at('UNIT_SELECTED')).toBe('turn');
    expect(at('ENEMY_PHASE')).toBe('turn');
    expect(at('DEPLOY_POSITIONING')).toBe('formation');
    expect(at('UNIT_ACTION_MENU', { menu: true })).toBe('menu');
    expect(at('SELECTING_TARGET')).toBe('choose');
    expect(at('SELECTING_HEAL_TARGET')).toBe('choose');
    expect(at('CANTO_MOVING')).toBe('choose');
    expect(at('SHOWING_FORECAST', { forecast: true })).toBe('forecast');
    expect(at('COMBAT_RESOLVING', { forecast: true })).toBe('turn');
  });

  it('speaks of clicks, never taps', () => {
    for (const battleState of [
      'PLAYER_IDLE',
      'UNIT_SELECTED',
      'SELECTING_TARGET',
      'SELECTING_HEAL_TARGET',
      'SELECTING_AREA_CENTER',
      'SELECTING_STAFF_ALLY',
      'SELECTING_STAFF_TILE',
      'CANTO_MOVING',
    ])
      expect(actionHint({ battleState, selectedUnit: { name: 'Sera' } }), battleState).not.toMatch(
        /\btap/i,
      );
    expect(actionHint({ battleState: 'UNIT_SELECTED', selectedUnit: { name: 'Sera' } })).toContain(
      'or Sera to act here',
    );
    expect(actionHint({ battleState: 'COMBAT_RESOLVING' })).toBe('');
  });

  it('knows the row that leaves a menu', () => {
    expect(isBackRow({ id: 'back', label: '← Anything' })).toBe(true);
    expect(isBackRow({ label: 'Back' })).toBe(true);
    expect(isBackRow({ label: 'Cancel' })).toBe(true);
    expect(isBackRow({ label: 'Attack' })).toBe(false);
  });
});

describe('arrow keys in a two-column menu', () => {
  // 0 1
  // 2 3
  // 4
  const five = [true, true, true, true, true];
  it('moves by column and by row', () => {
    expect(stepMenuCell(five, 0, 1, 0)).toBe(1);
    expect(stepMenuCell(five, 0, 0, 1)).toBe(2);
    expect(stepMenuCell(five, 3, 0, -1)).toBe(1);
    expect(stepMenuCell(five, 3, -1, 0)).toBe(2);
  });
  it('reaches the last row from the column that has nothing under it', () => {
    expect(stepMenuCell(five, 3, 0, 1)).toBe(4);
  });
  it('wraps round and skips rows that cannot be used', () => {
    expect(stepMenuCell(five, 4, 1, 0)).toBe(0);
    expect(stepMenuCell([true, false, true], 0, 1, 0)).toBe(2);
    expect(stepMenuCell([true, true, false, false, true], 0, 0, 1)).toBe(4);
  });
  it('steps a list one row at a time', () => {
    expect(stepMenuCell([true, true, true], 0, 0, 1, 1)).toBe(1);
    expect(stepMenuCell([true, true, true], 2, 0, 1, 1)).toBe(0);
  });
  it('has nowhere to go in a menu with nothing to choose', () => {
    expect(stepMenuCell([false, false], 0, 0, 1)).toBe(-1);
  });
});

describe('a press under a mouse that has not moved', () => {
  const at = (x, y, command = null) => ({ x, y, command });
  const pressed = stillPress(null, at(1300, 860, 'back'));

  it('stays the first one through a double click, a shake of the hand included', () => {
    expect(stillPress(pressed, at(1300, 860, 'end-turn')).command).toBe('back');
    expect(stillPress(pressed, at(1302, 861, 'end-turn')).command).toBe('back');
  });

  it('is over once the mouse goes anywhere, so the next press counts', () => {
    const moved = stillPress(pressed, at(1310, 860));
    expect(moved).toBeNull();
    expect(stillPress(moved, at(1310, 860, 'end-turn')).command).toBe('end-turn');
    expect(stillPress(pressed, at(1310, 860, 'end-turn')).command).toBe('end-turn');
  });

  it('is none for a press on the map', () => {
    expect(stillPress(null, at(400, 300))).toBeNull();
  });
});

describe('who owns the menus', () => {
  it('is the phone’s rail or the desktop’s panel, else the canvas', () => {
    const phone = {};
    const panel = {};
    expect(battleRail({ _mobileBattleHud: phone })).toBe(phone);
    expect(battleRail({ _desktopPanel: panel })).toBe(panel);
    expect(battleRail({})).toBeNull();
    expect(railOwnsMenus({ _desktopPanel: panel })).toBe(true);
    expect(railOwnsMenus({})).toBe(false);
  });
});

describe('the panel as it is drawn', () => {
  const data = loadGameData();
  const edric = () => ({
    name: 'Edric',
    className: 'Lord',
    faction: 'player',
    level: 1,
    col: 1,
    row: 1,
    mov: 4,
    moveType: 'Infantry',
    currentHP: 20,
    stats: { HP: 20, STR: 6, MAG: 0, SKL: 6, SPD: 7, DEF: 5, RES: 2, LCK: 5 },
    weapon: null,
    inventory: [],
    skills: [],
  });

  /** The panel's own sections over a small board, without the map or the keyboard. */
  function panel(over = {}) {
    const { doc } = installMenuDom(vi);
    const unit = edric();
    const terrain = (name) => data.terrain.find((t) => t.name === name);
    const scene = {
      gameData: data,
      battleState: 'PLAYER_IDLE',
      battleParams: {},
      battleConfig: {},
      turnManager: { turnNumber: 1, currentPhase: 'player' },
      turnCounterText: { text: 'Turn: 1' },
      objectiveText: { text: 'Rout: 6 enemies remaining' },
      turnPar: null,
      turnBonusConfig: data.turnBonus,
      grid: { fogEnabled: false, terrainRevision: 0, getTerrainAt: () => terrain('Forest') },
      playerUnits: [unit],
      enemyUnits: [],
      npcUnits: [],
      getUnitAt: (col, row) => (col === 1 && row === 1 ? unit : null),
      _inputController: { _hoverTile: { col: 1, row: 1 } },
      textures: { exists: () => false },
      registry: { get: () => null },
      events: { on() {}, off() {} },
      ...over,
    };
    const view = Object.create(DesktopBattlePanel.prototype);
    const section = () => doc.body.appendChild(doc.createElement('div'));
    Object.assign(view, { scene, keys: {}, sideMemory: {}, numbered: [], menu: null });
    Object.assign(view, { top: section(), body: section(), coachSlot: section() });
    return { scene, view };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('explains the par under the mouse, and says how long the S lasts', () => {
    const { scene, view } = panel({
      turnPar: 8,
      turnCounterText: { text: 'Turn: 1 / Par: 8 (S)' },
    });
    view.syncTop();
    const par = () => view.top.querySelector('.dk-par');
    expect(par().textContent).toBe('Par 8 · S to turn 5'); // S is three turns under par
    expect(par().title).toContain('S to turn 5, A to turn 8, B to turn 11');
    scene.turnManager.turnNumber = 6;
    scene.turnCounterText.text = 'Turn: 6 / Par: 8 (A)';
    view.syncTop();
    expect(par().textContent).toBe('Par 8 · A');
    expect(par().title).toMatch(/^A-rank/);
  });

  it('turns from Formation to Turn 1 as the battle starts', () => {
    const { scene, view } = panel({ battleState: 'DEPLOY_POSITIONING' });
    view.syncTop();
    expect(view.top.querySelector('h2').textContent).toBe('Formation');
    scene.battleState = 'PLAYER_IDLE';
    view.syncTop();
    expect(view.top.querySelector('h2').textContent).toBe('Turn 1');
  });

  it('puts the tile and who can reach it under the name and HP, above the stats', () => {
    const { view } = panel({
      _threatSight: { current: { col: 1, row: 1, result: { count: 2 } } },
    });
    view.syncBody('turn');
    const card = view.body.querySelector('.dk-unit');
    const order = card.children.map((node) => node.className.split(' ')[0]);
    expect(order.slice(0, 3)).toEqual(['dk-who', 'dk-hp', 'dk-tile']);
    expect(order.indexOf('dk-tiles')).toBeGreaterThan(2);
    expect(card.querySelector('.dk-tile').textContent).toMatch(/2 foes/);
    expect(view.body.querySelectorAll('.dk-tile')).toHaveLength(1);
  });

  it('names the terrain’s defense for what it stops: blades and magic', () => {
    const { view } = panel();
    view.syncBody('turn');
    expect(view.body.querySelector('.dk-tile').textContent).toContain('Def/Res +1 · Avoid +20');
  });
});
