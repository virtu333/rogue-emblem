// PrologueCoach's edge on a real chapter: P4's opening on an upright phone, where the goal
// points at the gate (the top) and the army stands at the bottom, under the strip.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PrologueCoach } from '../src/ui/PrologueCoach.js';
import { installFakeDom } from './helpers/fakeDom.js';

const TILE = 40;
const MAP = { left: 0, top: 80, width: 390, height: 565 };
let coach;
let onDock;
beforeEach(() => {
  onDock = vi.fn();
  // The phone's rail layout, where the strip sits 8 px in from the map's edge.
  installFakeDom(vi).host.classList.add('battlefield-lab');
});
afterEach(() => {
  coach?.destroy();
  vi.unstubAllGlobals();
});

const at = (name, col, row, faction = 'player') => ({
  name,
  col,
  row,
  faction,
  currentHP: 10,
  stats: { HP: 10 },
});

/** A phone's battle: tile (col, row) drawn at the map's corner plus 40 px a step. */
function phone({ units = [], enemies = [], scroll = { y: 0 } }) {
  const scene = {
    game: { canvas: { getBoundingClientRect: () => ({ ...MAP, x: MAP.left, y: MAP.top }) } },
    scale: { width: MAP.width, height: MAP.height },
    grid: { gridToPixel: (col, row) => ({ x: (col + 0.5) * TILE, y: (row + 0.5) * TILE }) },
    _worldToScreen: (x, y) => ({ x, y: y - scroll.y }),
    cameras: { main: { zoom: 1 } },
    turnManager: { currentPhase: 'player', turnNumber: 1 },
    battleState: 'PLAYER_IDLE',
    playerUnits: units,
    enemyUnits: enemies,
    npcUnits: [],
  };
  const goal = {
    id: 'p4_objective',
    goal: 'Defeat Captain Varro, then Seize the gate',
    detail: '',
    anchor: { kind: 'tile', col: 4, row: 3 },
  };
  coach = new PrologueCoach(scene, { scripted: () => goal, gated: () => false, onDock });
  // 64 px tall across the map, as on a 390 px phone.
  coach.root.rect = { left: 8, top: 0, width: 374, height: 64 };
  coach.reveal();
  return { scene, bottom: () => coach.root.classList.contains('is-bottom') };
}

it('the strip points away from the gate, unless the army stands there', () => {
  expect(phone({ units: [at('Edric', 4, 8)] }).bottom()).toBe(true);
  coach.destroy();
  // (row 12: 560 to 600 px, under a strip at 573 to 637)
  const { scene, bottom } = phone({ units: [at('Gaspar', 2, 12), at('Sera', 3, 12)] });
  expect(bottom()).toBe(false);
  expect(coach.root.style.top).toBe('88px');
  expect(coach.root.style.bottom).toBe('');
  // It stays there as they leave, until someone stands under it.
  for (const u of scene.playerUnits) u.row = 8;
  coach.sync();
  expect(bottom()).toBe(false);
  scene.enemyUnits.push(at('Fighter', 6, 0, 'enemy'));
  coach.sync();
  expect(bottom()).toBe(true);
});

it('panning the map never swings it', () => {
  const scroll = { y: 0 };
  const { bottom } = phone({ units: [at('Edric', 4, 8)], scroll });
  expect(bottom()).toBe(true);
  scroll.y = -160; // Edric is now under the strip
  coach.sync();
  expect(bottom()).toBe(true);
});

it('tells the board when it comes, grows and goes, and not when a menu covers it', () => {
  phone({ units: [at('Edric', 4, 8)] });
  expect(onDock).toHaveBeenCalledTimes(1);
  coach.sync();
  expect(onDock).toHaveBeenCalledTimes(1);
  coach.root.rect = { left: 8, top: 0, width: 374, height: 96 };
  coach.sync();
  expect(onDock).toHaveBeenCalledTimes(2);
  coach.covered = () => true;
  coach.sync();
  expect(coach.root.hidden).toBe(true);
  coach.covered = () => false;
  coach.sync();
  expect(onDock).toHaveBeenCalledTimes(2);
  coach.current = () => null;
  coach.sync();
  coach.sync();
  expect(coach.root.hidden).toBe(true);
  expect(onDock).toHaveBeenCalledTimes(3);
});
