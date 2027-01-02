// The desktop battle's side panel as the battle moves on under it (src/ui/DesktopBattlePanel.js),
// on the repo's fake page. Ways it can lie: a heading, a tooltip or a button left from the state
// before, or a button that answers nothing. What each line says: DesktopBattlePanel.test.js.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { DesktopBattlePanel } from '../src/ui/DesktopBattlePanel.js';
import { popInputScope, pushInputScope } from '../src/utils/inputFocus.js';
import { installMenuDom } from './helpers/menuDom.js';
import { loadGameData } from './testData.js';

const { turnBonus } = loadGameData();
let dom;
let scene;
beforeEach(() => {
  dom = installMenuDom(vi);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }); // prettier-ignore
});
afterEach(() => {
  popInputScope(scene);
  vi.unstubAllGlobals();
});

const line = (text) => ({ text, visible: true, setVisible(v) { this.visible = v; } }); // prettier-ignore

function panelOn(over = {}) {
  const camera = { setBackgroundColor() {}, setSize() {} };
  scene = {
    battleState: 'PLAYER_IDLE',
    registry: { get: () => null },
    grid: { fogEnabled: false, getTerrainAt: () => null },
    scale: { width: 640, height: 480, setGameSize() {}, refresh() {}, getParentBounds() {} },
    cameras: { main: camera },
    _getBattleMapBounds: () => ({ left: 0, top: 0, width: 512, height: 320 }),
    turnManager: { turnNumber: 1, currentPhase: 'player' },
    playerUnits: [],
    enemyUnits: [],
    npcUnits: [],
    turnCounterText: line('Turn: 1 / Par: 7 (S)'),
    objectiveText: line('Rout: 5 enemies remaining'),
    battleConfig: { objective: 'rout' },
    getVisionChargesRemaining: () => 2,
    canForceEndTurn: () => true,
    _isPrologueGateActive: () => false,
    ...over,
  };
  pushInputScope(scene, () => {});
  return new DesktopBattlePanel(scene);
}
const foesMove = (panel) => {
  scene.turnManager.currentPhase = 'enemy';
  scene.battleState = 'ENEMY_PHASE';
  panel.sync();
};
const armyMoves = (panel) => {
  scene.turnManager.currentPhase = 'player';
  scene.battleState = 'PLAYER_IDLE';
  panel.sync();
};

it('is headed Formation while the army is placed, and Turn 1 once it is', () => {
  const panel = panelOn();
  const heading = () => panel.top.querySelector('h2').textContent;
  scene.battleState = 'DEPLOY_POSITIONING';
  panel.sync();
  expect(heading()).toBe('Formation');
  armyMoves(panel);
  expect(heading()).toBe('Turn 1');
});

it('the par says what its grade is worth', () => {
  // Turn 1 of par 7: the S bracket of data/turnBonus.json.
  const panel = panelOn({ turnPar: 7, turnBonusConfig: turnBonus });
  expect(panel.top.querySelector('.dk-par').title).toMatch(/^S-rank · XP ×1\.25/);
});

it('Hold to speed up lets go when the foes’ turn ends under it', () => {
  const panel = panelOn();
  foesMove(panel);
  panel.speedHold.setPointerCapture = () => {};
  panel.speedHold.dispatchEvent(new dom.FakeEvent('pointerdown', { pointerId: 1, button: 0 }));
  expect(scene._holdBattleFast).toBe(true);
  armyMoves(panel); // the button is gone, and its release with it
  expect(panel.speedHold.isConnected).toBe(false);
  expect(scene._holdBattleFast).toBe(false);
});

it('greys what cannot be opened while the foes move', () => {
  const panel = panelOn();
  const buttons = ['[data-command="roster"]', '.dk-rewind', '[data-command="menu"]'];
  const greyed = () => buttons.map((button) => panel.commands.querySelector(button).disabled);
  expect(greyed()).toEqual([false, false, false]);
  foesMove(panel);
  expect(greyed()).toEqual([true, true, true]);
});
