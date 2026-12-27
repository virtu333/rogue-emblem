import { describe, it, expect, vi, afterEach } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import { BattleScene } from '../src/scenes/BattleScene.js';
import { Grid } from '../src/engine/Grid.js';
import {
  computeDangerTiles,
  threatsOnTile,
  threatWorldSignature,
  threatSummaryText,
  threatSummaryTone,
  positionsWithMoverAt,
  isThreatSourceVisible,
  unitReach,
} from '../src/engine/ThreatForecast.js';
import { applyCondition } from '../src/engine/StatusConditionSystem.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
const T = Object.fromEntries(gameData.terrain.map((t, i) => [t.name, i]));

function mockScene() {
  const stub = new Proxy(
    {},
    { get: (target, prop) => (prop === 'destroy' ? () => {} : () => stub) },
  );
  return {
    cameras: { main: { width: 640, height: 480 } },
    add: { rectangle: () => stub, image: () => stub, text: () => stub, container: () => stub },
    textures: { exists: () => false },
  };
}

// '.' plain, '#' wall, 'f' forest
function grid(rows, { fog = false } = {}) {
  const map = rows.map((line) =>
    [...line].map((ch) =>
      ch === '#' ? T.Wall : ch === 'f' ? T.Forest : ch === 'i' ? T.Ice : T.Plain,
    ),
  );
  return new Grid(mockScene(), map[0].length, map.length, gameData.terrain, map, fog);
}

const foe = (col, row, extra = {}) => ({
  name: 'Fighter',
  faction: 'enemy',
  col,
  row,
  currentHP: 20,
  mov: 4,
  stats: { MOV: 4, HP: 20 },
  moveType: 'Infantry',
  weapon: { name: 'Iron Axe', type: 'Axe', range: '1' },
  ...extra,
});
const ally = (col, row, extra = {}) => ({
  name: 'Sera',
  faction: 'player',
  col,
  row,
  currentHP: 18,
  mov: 4,
  stats: { MOV: 4, HP: 18 },
  moveType: 'Infantry',
  ...extra,
});

function ctxFor(g, units, { ballistas = [] } = {}) {
  return {
    grid: g,
    enemyUnits: units.filter((u) => u.faction === 'enemy'),
    ballistas,
    positions: () => {
      const map = new Map();
      for (const u of units) {
        if (u.currentHP > 0) map.set(`${u.col},${u.row}`, { faction: u.faction });
      }
      return map;
    },
    costModifier: () => 0,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('ThreatForecast — one computation for Danger and threat sight', () => {
  it('BattleScene.calculateDangerZone is the engine computation', () => {
    const g = grid(['..........', '..........', '..........', '..........']);
    const units = [foe(7, 1), foe(8, 2, { weapon: { range: '1-2' } }), ally(1, 1)];
    const scene = new BattleScene();
    scene.grid = g;
    scene.enemyUnits = units.filter((u) => u.faction === 'enemy');
    scene.playerUnits = units.filter((u) => u.faction === 'player');
    scene.npcUnits = [];
    scene.ballistas = [];
    scene.gameData = { skills: [] };
    const fromScene = scene.calculateDangerZone();
    const fromEngine = computeDangerTiles(ctxFor(g, units));
    const norm = (tiles) =>
      tiles.map((t) => `${t.col},${t.row}:${t.count}`).sort((a, b) => a.localeCompare(b));
    expect(norm(fromScene)).toEqual(norm(fromEngine));
    expect(fromScene.length).toBeGreaterThan(10);
  });

  it('agrees with the Danger overlay tile by tile when nothing moves', () => {
    const g = grid(['..........', '...f......', '..........', '....#.....', '..........']);
    const units = [foe(8, 0), foe(9, 4, { weapon: { range: '2' } }), foe(6, 2), ally(2, 2)];
    const ctx = ctxFor(g, units);
    const danger = new Map(computeDangerTiles(ctx).map((t) => [`${t.col},${t.row}`, t.count]));
    for (let row = 0; row < g.rows; row++) {
      for (let col = 0; col < g.cols; col++) {
        // Asking about a tile nobody moves to must match the global overlay count.
        const result = threatsOnTile(ctx, col, row);
        expect(result.count).toBe(danger.get(`${col},${row}`) || 0);
      }
    }
  });

  it('matches the overlay on ice, where a slide outruns the movement allowance', () => {
    const g = grid(['..........', 'iiiiiiii..', '..........']);
    const units = [foe(9, 1, { mov: 2, stats: { MOV: 2 } }), ally(0, 0)];
    const ctx = ctxFor(g, units);
    const danger = new Map(computeDangerTiles(ctx).map((t) => [`${t.col},${t.row}`, t.count]));
    for (let row = 0; row < g.rows; row++) {
      for (let col = 0; col < g.cols; col++) {
        expect(threatsOnTile(ctx, col, row).count).toBe(danger.get(`${col},${row}`) || 0);
      }
    }
  });

  it('lists exactly the enemies that can reach the tile', () => {
    const g = grid(['............', '............', '............']);
    const near = foe(6, 1);
    const far = foe(11, 1, { mov: 1, stats: { MOV: 1 } });
    const ctx = ctxFor(g, [near, far, ally(0, 1)]);
    const result = threatsOnTile(ctx, 3, 1, { mover: null });
    expect(result.damage).toEqual([near]);
    expect(result.count).toBe(1);
    expect(threatsOnTile(ctx, 0, 0).count).toBe(0);
  });

  it('evaluates the move: leaving a chokepoint opens the path behind it', () => {
    // Wall with a single gap at (3,1). Sera plugs the gap; the enemy waits east.
    const g = grid(['...#......', '..........', '...#......']);
    const sera = ally(3, 1);
    const enemy = foe(6, 1, { mov: 5, stats: { MOV: 5 } });
    const ctx = ctxFor(g, [sera, enemy]);
    // While Sera plugs the gap, the tiles west of it are safe...
    expect(threatsOnTile(ctx, 1, 0).count).toBe(0);
    expect(computeDangerTiles(ctx).some((t) => t.col === 1 && t.row === 0)).toBe(false);
    // ...but if Sera herself moves to (1,0), the gap opens and (1,0) is reachable.
    const moved = threatsOnTile(ctx, 1, 0, { mover: sera });
    expect(moved.damage).toEqual([enemy]);
  });

  it('a destination occupied by the mover can still be struck, but blocks paths through it', () => {
    const g = grid(['#########', '.........', '#########']);
    const sera = ally(0, 1);
    const enemy = foe(6, 1, { mov: 5, stats: { MOV: 5 } });
    const ctx = ctxFor(g, [sera, enemy]);
    // Sera moves into the corridor at (3,1): the enemy stops at (4,1) and strikes her.
    expect(threatsOnTile(ctx, 3, 1, { mover: sera }).damage).toEqual([enemy]);
    // With Sera at (3,1) blocking the corridor, the enemy cannot get past her.
    const positions = positionsWithMoverAt(ctx.positions(), sera, 3, 1);
    expect(positions.has('0,1')).toBe(false);
    expect(positions.get('3,1')).toEqual({ faction: 'player' });
  });

  it('never counts fog-hidden enemies, and says fog may hide more', () => {
    const g = grid(['..........', '..........'], { fog: true });
    const seen = foe(4, 0);
    const hidden = foe(4, 1);
    g.isVisible = (col, row) => row === 0;
    const ctx = ctxFor(g, [seen, hidden, ally(1, 0)]);
    expect(isThreatSourceVisible(g, hidden)).toBe(false);
    const result = threatsOnTile(ctx, 2, 1);
    expect(result.damage).toEqual([seen]);
    expect(result.fogged).toBe(true);
    expect(threatSummaryText(result)).toBe('1 foe can reach · fog may hide more');
  });

  it('respects roots that last through the enemy phase', () => {
    const g = grid(['..........']);
    const rooted = foe(6, 0);
    applyCondition(rooted, 'root', 2);
    const ctx = ctxFor(g, [rooted]);
    expect(threatsOnTile(ctx, 5, 0).count).toBe(1);
    expect(threatsOnTile(ctx, 4, 0).count).toBe(0);
  });

  it('separates status-staff reach from damage and counts ballistas', () => {
    const g = grid(['..........', '..........', '..........']);
    // A staff caster holds its post: it reaches only what its staff reaches from where it stands.
    const staffer = foe(4, 1, {
      weapon: null,
      statusStaff: { name: 'Sleep', type: 'Staff', range: '1-3', uses: 3, statusEffect: 'sleep' },
    });
    const ballista = { col: 0, row: 0, owner: 'enemy' };
    const ctx = ctxFor(g, [staffer], { ballistas: [ballista] });
    const result = threatsOnTile(ctx, 2, 1);
    expect(result.status).toEqual([staffer]);
    expect(result.damage).toEqual([]);
    expect(result.ballistas).toEqual([ballista]);
    expect(result.count).toBe(1);
    expect(threatSummaryText(result)).toBe('1 foe can reach · 1 staff');
  });

  it('entities strike from their footprint without moving', () => {
    const g = grid(['..........', '..........', '..........', '..........']);
    const entity = foe(5, 1, { isEntity: true });
    const ctx = ctxFor(g, [entity]);
    const spy = vi.spyOn(g, 'getMovementRange');
    expect(threatsOnTile(ctx, 3, 1).damage).toEqual([entity]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("an inspected Entity's reach is its weapon's range from its whole body", () => {
    // The fringe the idle inspection draws (InputController via unitReach). Entity anchored
    // at (3,3): body cols 3-5, rows 3-5; its weapons reach 1-4 and it counters from any body
    // tile (combatDistance), so the fringe is every tile 1-4 from the body, the body excluded.
    const g = grid(Array.from({ length: 12 }, () => '............'));
    const entity = foe(3, 3, {
      isEntity: true,
      mov: 0,
      stats: { MOV: 0, HP: 120 },
      weapon: { name: 'Eldritch Grasp', type: 'Sword', range: '1-4' },
    });
    const { attackTiles } = unitReach(g, entity, {
      mov: 0,
      positions: ctxFor(g, [entity]).positions(),
    });
    // Counted by hand: distance from (c, r) to the 3×3 square.
    const toBody = (c, r) => Math.max(0, 3 - c, c - 5) + Math.max(0, 3 - r, r - 5);
    const want = [];
    for (let r = 0; r < 12; r++)
      for (let c = 0; c < 12; c++)
        if (toBody(c, r) >= 1 && toBody(c, r) <= 4) want.push(`${c},${r}`);
    const got = attackTiles.map((t) => `${t.col},${t.row}`);
    expect(new Set(got).size).toBe(got.length);
    expect(got.sort()).toEqual(want.sort());
    // Four right of the bottom-right body tile (5,5): 8 from the anchor, still in reach.
    expect(got).toContain('9,5');
    expect(got).not.toContain('4,4'); // the body
  });

  it('never draws from Math.random', () => {
    const g = grid(['..........', '..........', '..........']);
    const ctx = ctxFor(g, [foe(7, 1), foe(8, 2), ally(1, 1)]);
    const random = vi.spyOn(Math, 'random');
    computeDangerTiles(ctx);
    threatsOnTile(ctx, 4, 1, { mover: ctx.enemyUnits[0] });
    threatWorldSignature(ctx, ctx.enemyUnits);
    expect(random).not.toHaveBeenCalled();
  });

  it('world signature changes only when a threat input changes', () => {
    const g = grid(['..........']);
    const enemy = foe(6, 0);
    const units = [enemy, ally(1, 0)];
    const ctx = ctxFor(g, units);
    const before = threatWorldSignature(ctx, units);
    expect(threatWorldSignature(ctx, units)).toBe(before);
    enemy.col = 5;
    const moved = threatWorldSignature(ctx, units);
    expect(moved).not.toBe(before);
    applyCondition(enemy, 'root', 2);
    expect(threatWorldSignature(ctx, units)).not.toBe(moved);
    const rooted = threatWorldSignature(ctx, units);
    enemy.currentHP = 0;
    expect(threatWorldSignature(ctx, units)).not.toBe(rooted);
  });

  it('world signature changes when terrain changes (Break, expiry, villages, rewinds)', () => {
    // A wall between the foe and the tile: breaking it opens the path, so any
    // answer remembered against the old signature is stale.
    const g = grid(['...#......']);
    const enemy = foe(6, 0, { mov: 4, stats: { MOV: 4 } });
    const units = [enemy, ally(0, 0)];
    const ctx = ctxFor(g, units);
    const walled = threatWorldSignature(ctx, units);
    expect(threatsOnTile(ctx, 2, 0).count).toBe(0);
    g.setTerrainAt(3, 0, T.Plain);
    expect(threatsOnTile(ctx, 2, 0).count).toBe(1);
    const open = threatWorldSignature(ctx, units);
    expect(open).not.toBe(walled);
    // A temporary wall (and its expiry) changes it too.
    g.setTemporaryTerrain(3, 0, 'Wall', 1);
    const tempWall = threatWorldSignature(ctx, units);
    expect(tempWall).not.toBe(open);
    g.tickTemporaryTerrains();
    expect(threatWorldSignature(ctx, units)).not.toBe(tempWall);
  });

  it('a wall on its last turn is no cover: Danger and the reach count look past it', () => {
    const g = grid(['.........']);
    const enemy = foe(6, 0);
    const units = [enemy, ally(0, 0)];
    const ctx = ctxFor(g, units);
    const danger = () => computeDangerTiles(ctx).some((t) => t.col === 2 && t.row === 0);
    g.setTemporaryTerrain(3, 0, 'Wall', 2);
    const standing = threatWorldSignature(ctx, units);
    expect([threatsOnTile(ctx, 2, 0).count, danger()]).toEqual([0, false]);

    g.tickTemporaryTerrains(); // the next turn: it falls as the coming enemy phase starts
    expect(g.mapLayout[0][3]).toBe(T.Wall);
    expect([threatsOnTile(ctx, 2, 0).count, danger()]).toEqual([1, true]);
    expect(threatWorldSignature(ctx, units)).not.toBe(standing);
    expect(g.mapLayout[0][3]).toBe(T.Wall);
  });

  it('summaries read plainly', () => {
    expect(threatSummaryText({ count: 0, status: [], fogged: false })).toBe('No foe can reach');
    expect(threatSummaryText({ count: 2, status: [], fogged: false })).toBe('2 foes can reach');
    expect(threatSummaryText(null)).toBe('');
  });

  it('never calls a tile safe when a status staff can reach it', () => {
    // A staff caster holds its post: it reaches only what its staff reaches from where it stands.
    const staffer = foe(4, 1, { weapon: null });
    const read = (count, staves, fogged = false) => {
      const result = { count, status: Array(staves).fill(staffer), fogged };
      return { text: threatSummaryText(result), tone: threatSummaryTone(result) };
    };
    expect(read(0, 0)).toEqual({ text: 'No foe can reach', tone: 'clear' });
    expect(read(0, 1)).toEqual({ text: 'Only 1 staff can reach', tone: 'status' });
    expect(read(0, 2)).toEqual({ text: 'Only 2 staves can reach', tone: 'status' });
    expect(read(0, 1, true)).toEqual({
      text: 'Only 1 staff can reach · fog may hide more',
      tone: 'status',
    });
    expect(read(2, 1)).toEqual({ text: '2 foes can reach · 1 staff', tone: 'reached' });
    expect(read(1, 2)).toEqual({ text: '1 foe can reach · 2 staves', tone: 'reached' });
    expect(read(1, 0)).toEqual({ text: '1 foe can reach', tone: 'reached' });
    expect(read(0, 0, true)).toEqual({
      text: 'No foe can reach · fog may hide more',
      tone: 'clear',
    });
    expect(threatSummaryTone(null)).toBe('clear');
  });

  it('a status-staff-only tile from the real computation reads as reachable by a staff', () => {
    const g = grid(['..........', '..........', '..........']);
    // A staff caster holds its post: it reaches only what its staff reaches from where it stands.
    const staffer = foe(4, 1, {
      weapon: null,
      statusStaff: { name: 'Sleep', type: 'Staff', range: '1-3', uses: 3, statusEffect: 'sleep' },
    });
    const result = threatsOnTile(ctxFor(g, [staffer]), 2, 1);
    expect(result.count).toBe(0);
    expect(result.status).toEqual([staffer]);
    expect(threatSummaryText(result)).toBe('Only 1 staff can reach');
    expect(threatSummaryTone(result)).toBe('status');
  });
});
