// Named places (docs/specs/place-looks.md). Each test names a way a look could go wrong: it
// lands on the wrong map, it changes a rule, it hides something the player has to read, or a
// repaint of a few tiles no longer matches the picture around it.
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import {
  PLACE_LOOKS,
  PLACE_LOOK_RULES,
  placeLookFor,
  placeLookForScene,
  terrainAsSeen,
} from '../src/art/placeLooks.js';
import { ATMOSPHERE_GRADES, resolveAtmosphere } from '../src/art/atmosphereConfig.js';
import { WEATHER_SPECS, resolveWeather } from '../src/art/weatherConfig.js';
import { BIOMES, PLACE_BIOME_NAMES } from '../src/art/terrain/biomes.js';
import { renderBattlefieldTerrain, repaintCells } from '../src/art/terrain/index.js';
import { DangerZoneOverlay } from '../src/ui/DangerZoneOverlay.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const TEMPLATES = Object.values(data.mapTemplates).flat();
const ACTS = ['act1', 'act2', 'act3', 'act4', 'postAct', 'finalBoss', 'secretAct'];
const sceneOf = (config, params = {}) => ({ battleConfig: config, battleParams: params });

afterEach(() => vi.unstubAllGlobals());

describe('which maps take a look', () => {
  it('gives the Glass its lake on either road, and the two woods their red in Act III only', () => {
    const found = {};
    for (const act of ACTS) {
      for (const { id } of TEMPLATES) {
        const look = placeLookFor({ templateId: id, act });
        if (look) found[`${id}@${act}`] = look.id;
      }
      for (const { id } of data.setPieces.setPieces) {
        const look = placeLookFor({ templateId: `setpiece:${id}`, act });
        if (look) (found[id] ||= new Set()).add(look.id);
      }
    }
    expect(found).toEqual({
      'forest_ambush@act3': 'autumn',
      'hunters_woods@act3': 'autumn',
      the_glass: new Set(['mirror']),
    });
  });

  it('names maps and set pieces that exist', () => {
    const templates = new Set(TEMPLATES.map((t) => t.id));
    const pieces = new Set(data.setPieces.setPieces.map((p) => p.id));
    for (const rule of PLACE_LOOK_RULES) {
      for (const id of rule.templates || []) expect(templates.has(id), id).toBe(true);
      if (rule.setPiece) expect(pieces.has(rule.setPiece), rule.setPiece).toBe(true);
    }
  });

  it('has a painter, a mood and a weather for every look', () => {
    for (const look of Object.values(PLACE_LOOKS)) {
      expect(PLACE_BIOME_NAMES).toContain(look.terrain);
      expect(BIOMES[look.terrain]).toBeTruthy();
      expect(ATMOSPHERE_GRADES[look.grade]).toBeTruthy();
      expect(look.weather === 'none' || Boolean(WEATHER_SPECS[look.weather])).toBe(true);
    }
  });

  it('waits for the battle to have a map', () => {
    expect(placeLookForScene(null)).toBeNull();
    expect(placeLookForScene({ battleParams: { setPiece: 'the_glass' } })).toBeNull();
    expect(
      placeLookForScene(sceneOf({ templateId: 'setpiece:the_glass' }, { act: 'finalBoss' })).id,
    ).toBe('mirror');
  });
});

describe('a look is words and paint, never a rule', () => {
  const glass = sceneOf({ templateId: 'setpiece:the_glass' }, { act: 'finalBoss' });
  const floor = data.terrain.find((t) => t.name === 'Floor');

  it('reads the lake as water that can be walked on, with the floor’s own numbers', () => {
    const before = structuredClone(floor);
    const seen = terrainAsSeen(glass, floor);
    expect(seen.name).toBe('Still water');
    expect(seen.special).toMatch(/walk/);
    const { name: _n, special: _s, ...rules } = seen;
    const { name: _fn, special: _fs, ...floorRules } = floor;
    expect(rules).toEqual(floorRules);
    expect(floor).toEqual(before);
  });

  it('leaves every other tile, and every other map, as it is', () => {
    for (const t of data.terrain) {
      if (t.name !== 'Floor') expect(terrainAsSeen(glass, t)).toBe(t);
      expect(terrainAsSeen(sceneOf({ templateId: 'forest_ambush' }, { act: 'act3' }), t)).toBe(t);
      expect(terrainAsSeen(sceneOf({ templateId: 'great_hall' }, { act: 'act3' }), t)).toBe(t);
    }
    expect(terrainAsSeen(glass, null)).toBeNull();
  });

  it('is read by nothing in the engine', () => {
    const dir = new URL('../src/engine/', import.meta.url);
    const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js'));
    expect(files.length).toBeGreaterThan(100);
    for (const f of files)
      expect(readFileSync(new URL(f, dir), 'utf8').includes('placeLooks'), f).toBe(false);
  });
});

describe('mood and weather', () => {
  it('keeps its own mood at any hour and on any ground, with no darkness layer', () => {
    for (const place of Object.values(PLACE_LOOKS))
      for (const timeOverride of ['day', 'dusk', 'night'])
        for (const biome of [null, 'castle']) {
          const r = resolveAtmosphere({ act: 'act3', biome, place, timeOverride });
          expect(r.gradeKey).toBe(place.grade);
          expect(r.night).toBe(false);
          expect(r.lightOptions).toBeNull();
          expect(r.lighting).toBe('place');
        }
  });

  it('drops leaves in the wood and nothing on the lake', () => {
    expect(resolveWeather({ act: 'act3', place: PLACE_LOOKS.autumn })).toBe('leaves');
    expect(resolveWeather({ act: 'finalBoss', place: PLACE_LOOKS.mirror })).toBe('none');
  });
});

describe('the painted wood', () => {
  const names = Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 10 }, (_, c) => ((r * 7 + c * 3) % 5 === 0 ? 'Forest' : 'Plain')),
  );
  const render = (map, biome) =>
    renderBattlefieldTerrain({ names: map, biome, seed: 21, cellPx: 48 });
  const light = (res, fromCol, toCol, fromRow, toRow) => {
    let sum = 0;
    let n = 0;
    for (let y = fromRow * 48; y < toRow * 48; y += 3)
      for (let x = fromCol * 48; x < toCol * 48; x += 3) {
        const i = (y * res.width + x) * 4;
        sum += res.pixels[i] + res.pixels[i + 1] + res.pixels[i + 2];
        n++;
      }
    return sum / n;
  };

  it('is lit from the upper right, into its far corner’s shade', () => {
    const plain = names.map((r) => r.map(() => 'Plain'));
    const res = render(plain, 'autumn');
    expect(light(res, 7, 10, 0, 3)).toBeGreaterThan(light(res, 0, 3, 5, 8) * 1.2);
  });

  it.each(PLACE_BIOME_NAMES)('%s: repaints a few tiles exactly as a whole picture', (biome) => {
    const map = names.map((r) => [...r]);
    if (biome === 'mirror') for (const r of map) r.fill('Floor');
    const res = render(map, biome);
    const edits = [
      { col: 2, row: 3, name: 'Wall' },
      { col: 7, row: 6, name: 'Pillar' },
    ];
    repaintCells(res, edits);
    for (const e of edits) map[e.row][e.col] = e.name;
    expect(Buffer.compare(Buffer.from(res.pixels), Buffer.from(render(map, biome).pixels))).toBe(0);
  });

  it('draws nothing from Math.random', () => {
    const random = vi.spyOn(Math, 'random');
    for (const biome of PLACE_BIOME_NAMES) render(names, biome);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });
});

describe('Danger on a place', () => {
  const draw = (battle) => {
    const calls = [];
    const graphics = () => {
      const g = { setDepth: () => g, clear: () => {}, destroy: () => {} };
      for (const name of ['fillStyle', 'fillRect', 'lineStyle', 'lineBetween', 'strokeRect'])
        g[name] = (...a) => calls.push([name, ...a]);
      return g;
    };
    const grid = { gridToPixel: (col, row) => ({ x: col * 32 + 16, y: row * 32 + 16 }) };
    new DangerZoneOverlay({ ...battle, add: { graphics } }, grid).show([
      { col: 1, row: 1, count: 1, damageThreat: true },
      { col: 2, row: 1, count: 3, damageThreat: true, statusThreat: true },
    ]);
    return calls;
  };
  const luma = (hex) => ((hex >> 16) & 255) + ((hex >> 8) & 255) + (hex & 255);

  it('darkens its tiles and keeps every edge, hatch and rectangle of an ordinary zone', () => {
    const usual = draw(sceneOf({ templateId: 'forest_ambush' }, { act: 'act1' }));
    const red = draw(sceneOf({ templateId: 'forest_ambush' }, { act: 'act3' }));
    expect(red.filter(([n]) => n !== 'fillStyle')).toEqual(
      usual.filter(([n]) => n !== 'fillStyle'),
    );
    const fills = red.filter(([n]) => n === 'fillStyle');
    expect(fills.length).toBeGreaterThan(0);
    expect(Math.min(...fills.map(([, c]) => luma(c)))).toBeLessThan(90);
    expect(
      Math.min(...usual.filter(([n]) => n === 'fillStyle').map(([, c]) => luma(c))),
    ).toBeGreaterThan(90);
  });
});
