// The named places of the route map (docs/specs/named-places.md; engine/PlaceNames.js,
// RoadLines.js, PlaceValidation.js). Each test catches one way they could go wrong:
//   - a name lies about its ground (a ford on a dry map), or stands twice on one map;
//   - naming moves the run: a map, a battle seed or Math.random changes because of it;
//   - a name changes on a reload, as the dark falls, or behind a redrawn road;
//   - a stop with a name of its own (an event, the Ruins, the prologue's, the Descent's) gets one;
//   - a recruit battle, whose map is drawn only as it opens, is named for the wrong ground;
//   - a save from before the names stays nameless;
//   - a road line says something the stop has not (a gate in a wood);
//   - a mistake in the data ships.
// Real runs on the shipped data.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { redrawRoute } from '../src/engine/RouteRedraw.js';
import { eclipseNode } from '../src/engine/EclipseSystem.js';
import { validatePlacesConfig } from '../src/engine/PlaceValidation.js';
import { everyLine, linesFor, nextLineFor } from '../src/engine/RoadLines.js';
import {
  fadedLetters,
  placeById,
  placeNameHere,
  placeNameView,
  placeOfNode,
  placesOf,
  stampPlaces,
} from '../src/engine/PlaceNames.js';

const data = loadGameData();
const places = JSON.parse(readFileSync('data/places.json', 'utf8'));
const dialogue = JSON.parse(readFileSync('data/dialogue.json', 'utf8'));
const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 37);

/** A Nightfall run standing on `act` (0: Act I). */
function runOn(seed, act = 0) {
  const run = new RunManager(data);
  run.startRun({ runSeed: seed, difficultyId: 'hard', applyBlessingsAtStart: false });
  for (let i = 0; i < act; i++) run.advanceAct();
  return run;
}
const nodesOf = (run) => run.nodeMap.nodes;
const namesOf = (run) => Object.fromEntries(nodesOf(run).map((n) => [n.id, n.place ?? null]));
const NAMED = ['battle', 'boss', 'shop', 'church'];

describe('the names on a map', () => {
  it('fit the ground they stand on, once each, and nearly every stop has one', () => {
    let stops = 0;
    let unnamed = 0;
    for (const act of [0, 1, 2, 3]) {
      for (const seed of SEEDS.slice(0, 20)) {
        const run = runOn(seed, act);
        const seen = new Set();
        for (const node of nodesOf(run)) {
          if (!NAMED.includes(node.type)) {
            expect(node.place, `${node.type} ${node.id}`).toBeUndefined();
            continue;
          }
          if (node.eclipse) continue; // its map changed under the name it had
          stops++;
          if (!node.place) {
            unnamed++;
            continue;
          }
          const place = placeById(node.place);
          expect(place.act).toBe(run.currentAct);
          const ground = ['shop', 'church'].includes(node.type)
            ? [node.type]
            : places.templates[node.battleParams.templateId || node.templateId];
          expect(ground, `${place.name} on ${node.battleParams?.templateId}`).toContain(
            place.ground,
          );
          expect(seen.has(node.place), `${place.name} twice`).toBe(false);
          seen.add(node.place);
        }
      }
    }
    expect(stops).toBeGreaterThan(700);
    expect(unnamed / stops).toBeLessThan(0.02);
  });

  it('move nothing: the map and the dice are the same without them', () => {
    const run = runOn(77);
    const map = structuredClone(run.nodeMap);
    for (const node of map.nodes) delete node.place;
    const bare = structuredClone(map);
    const { random } = Math;
    let draws = 0;
    Math.random = () => {
      draws++;
      return random();
    };
    let changed;
    try {
      changed = stampPlaces(map, { runSeed: 77, actId: 'act1' });
    } finally {
      Math.random = random;
    }
    expect(draws).toBe(0);
    expect(changed).toBeGreaterThan(3);
    for (const node of map.nodes) delete node.place;
    expect(map).toEqual(bare);
  });

  it('differ from run to run', () => {
    const met = new Set();
    for (const seed of SEEDS) for (const id of Object.values(namesOf(runOn(seed)))) met.add(id);
    met.delete(null);
    // Forty Act I maps: nearly every one of the act's names comes up.
    expect(met.size).toBeGreaterThan(placesOf('act1').length * 0.9);
  });

  it('hold through a save and a load, and through the dark', () => {
    const run = runOn(303, 1);
    const before = namesOf(run);
    const loaded = RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), data);
    expect(namesOf(loaded)).toEqual(before);

    const shop = nodesOf(run).find((n) => n.type === 'shop' && !n.eclipse);
    const battle = nodesOf(run).find((n) => n.type === 'battle' && !n.eclipse && n.row > 1);
    const known = [placeNameHere(shop), placeNameHere(battle)];
    for (const node of [shop, battle]) eclipseNode(node, run._eclipseNodeContext());
    run.ensurePlaces();
    expect(namesOf(run)).toEqual(before);
    expect(shop.type).toBe('battle');
    expect([placeNameHere(shop), placeNameHere(battle)]).toEqual(known);
  });

  it('are given to a save from before them', () => {
    const run = runOn(404);
    const before = namesOf(run);
    const old = JSON.parse(JSON.stringify(run.toJSON()));
    for (const node of old.nodeMap.nodes) delete node.place;
    expect(namesOf(RunManager.fromJSON(old, data))).toEqual(before);
  });

  it('stay behind the party when the road is drawn again, and the new road has its own', () => {
    let moved = 0;
    for (const seed of SEEDS.slice(0, 12)) {
      const run = runOn(seed);
      run.markNodeComplete(run.getAvailableNodes()[0].id);
      const row = nodesOf(run).find((n) => n.id === run.currentNodeId).row;
      const behind = nodesOf(run)
        .filter((n) => n.row <= row)
        .map((n) => [n.id, n.place]);
      const boss = nodesOf(run).find((n) => n.id === run.nodeMap.bossNodeId).place;
      const ahead = nodesOf(run)
        .filter((n) => n.row > row && n.place)
        .map((n) => n.place);
      expect(redrawRoute(run).ok).toBe(true);
      const after = namesOf(run);
      expect(behind.map(([id]) => [id, after[id] ?? undefined])).toEqual(behind);
      expect(after[run.nodeMap.bossNodeId]).toBe(boss);
      const now = Object.values(after).filter(Boolean);
      expect(new Set(now).size).toBe(now.length);
      const plain = nodesOf(run).filter((n) => NAMED.includes(n.type) && n.row > row);
      expect(plain.every((n) => n.place)).toBe(true);
      if (now.filter((id) => ahead.includes(id)).length < ahead.length) moved++;
    }
    expect(moved).toBeGreaterThan(10);
  });

  it('come to a recruit battle with its map, and fit it', () => {
    let named = 0;
    for (const seed of SEEDS) {
      const run = runOn(seed);
      const node = nodesOf(run).find((n) => n.type === 'recruit');
      if (!node) continue;
      expect(placeOfNode(node)).toBeNull();
      const config = { templateId: 'river_crossing', enemySpawns: [], playerSpawns: [] };
      run.lockBattleConfig(node.id, config);
      if (!node.place) continue; // every ford of the act is already on this map
      named++;
      expect(placeById(node.place).ground).toBe('river');
      const loaded = RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), data);
      expect(nodesOf(loaded).find((n) => n.id === node.id).place).toBe(node.place);
    }
    expect(named).toBeGreaterThan(5);
  });
});

describe('stops with a name of their own take none', () => {
  it('the prologue and the Descent', () => {
    const prologue = new RunManager(data);
    prologue.startPrologue(data);
    expect(nodesOf(prologue).some((n) => n.place)).toBe(false);

    const descent = runOn(9, 4);
    expect(descent.nodeMap.descent).toBeTruthy();
    expect(nodesOf(descent).some((n) => n.place)).toBe(false);
  });

  it('an event that stands where a shop stood', () => {
    // A route edit or an old save can leave an id on a node of another kind.
    expect(placeOfNode({ id: 'x', type: 'event', place: 'tallow_market' })).toBeNull();
    expect(placeOfNode({ id: 'x', type: 'shop', place: 'tallow_market' })?.name).toBe(
      'Tallow Market',
    );
    expect(placeOfNode({ id: 'x', type: 'shop', place: 'no_such_place' })).toBeNull();
  });
});

describe('how a name reads', () => {
  const stop = (id, more = {}) => ({ id: 'n', type: 'battle', place: id, ...more });
  const place = placesOf('act2').find((p) => p.name === 'Hartsmead');

  it("Act II goes by the empire's number until the army has won there", () => {
    expect(placeNameView(stop(place.id))).toMatchObject({
      name: 'Fifth Province, Field 40',
      number: null,
    });
    expect(placeNameView(stop(place.id), { known: true })).toMatchObject({
      name: 'Hartsmead',
      number: 'Field 40',
    });
    const act1 = placesOf('act1')[0];
    expect(placeNameView(stop(act1.id))).toMatchObject({ name: act1.name, number: null });
  });

  it('the dark takes some letters of every name, never a word’s first, the same each time', () => {
    for (const { id, name } of placesOf()) {
      const letters = fadedLetters(name, id);
      expect(letters.map((l) => l.char).join('')).toBe(name);
      const gone = letters.filter((l) => l.gone);
      expect(gone.length, name).toBeGreaterThan(0);
      expect(gone.every((l) => /\p{L}/u.test(l.char))).toBe(true);
      for (const [i, letter] of letters.entries())
        if (i === 0 || letters[i - 1].char === ' ') expect(letter.gone, name).toBe(false);
      expect(fadedLetters(name, id)).toEqual(letters);
    }
  });
});

describe('road lines', () => {
  const at = (ground, act = 'act1') => ({
    id: 'n',
    type: ground === 'shop' || ground === 'church' ? ground : 'battle',
    place: placesOf(act).find((p) => p.ground === ground).id,
  });

  it('name nothing the stop has not', () => {
    const elite = dialogue.nodeFlavor.elite.act1;
    const gate = 'Fresh paint on the old fort gate. Somebody plans to stay.';
    expect(linesFor(elite, at('keep'))).toContain(gate);
    for (const ground of ['woods', 'river', 'field'])
      expect(linesFor(elite, at(ground))).not.toContain(gate);
    // A stop with no name takes only the lines that suit anywhere.
    expect(linesFor(elite)).not.toContain(gate);
    // "Reeds" and "the fen" are outdoors: never in a hall.
    for (const line of linesFor(dialogue.nodeFlavor.elite.act3, at('hall', 'act3')))
      expect(line).not.toMatch(/reed|fen\b/i);
  });

  it('a line for one place is said there alone', () => {
    const pool = dialogue.shopFlavor.act3;
    const barge = { id: 'n', type: 'shop', place: 'hagens_barge' };
    const store = { id: 'n', type: 'shop', place: 'the_dry_store' };
    const poles = (lines) => lines.filter((line) => /barge/.test(line)).length;
    expect(poles(linesFor(pool, barge))).toBeGreaterThan(0);
    expect(poles(linesFor(pool, store))).toBe(0);
  });

  it('one stop does not make the pool forget what another heard', () => {
    // The bag remembers the whole pool: a line heard at the ford is not new again at the wood.
    const run = runOn(5);
    const pool = ['a', 'b', { line: 'ford', at: ['river'] }, { line: 'wood', at: ['woods'] }];
    const heard = [];
    for (const ground of ['river', 'woods', 'river', 'woods'])
      heard.push(nextLineFor(run, pool, 'test', at(ground)));
    expect([...heard].sort()).toEqual(['a', 'b', 'ford', 'wood']);
    expect(everyLine(pool)).toEqual(['a', 'b', 'ford', 'wood']);
  });
});

describe('the data', () => {
  const deps = { mapTemplates: data.mapTemplates, lords: data.lords, dialogue };
  const broken = (change, more = {}) => {
    const copy = structuredClone(places);
    change(copy);
    return validatePlacesConfig(copy, { ...deps, ...more }).errors;
  };

  it('is sound', () => {
    expect(validatePlacesConfig(places, deps)).toEqual({ valid: true, errors: [] });
  });

  it('is refused with a mistake in it', () => {
    const first = (p) => p.acts.act1[0];
    const cases = [
      [(p) => void delete p.templates.river_crossing, 'river_crossing is not listed'],
      [(p) => void (p.templates.no_map = ['field']), 'no_map is no map template'],
      [(p) => void (first(p).ground = 'snow'), 'no map of act1 is snow'],
      [(p) => void (first(p).name = p.acts.act3[0].name), 'used twice'],
      [(p) => void (first(p).id = p.acts.act2[0].id), 'id used twice'],
      [(p) => void (first(p).name = 'A Name Too Long For One Line'), 'name missing or over'],
      [(p) => void (first(p).lines[0] = 'x'.repeat(91)), 'over 90'],
      [(p) => void delete first(p).lines, 'has no line of its own'],
      [(p) => void (first(p).lines[0] = first(p).lines[1]), 'another place says'],
      [(p) => void (first(p).after[0].needs = ['Edrik']), 'no lord is called Edrik'],
      [(p) => void (first(p).after[0].say[0].speaker = 'Voss'), 'Voss speaks but is not needed'],
      [(p) => void (p.acts.act2[1].number = p.acts.act2[0].number), 'is used twice'],
      [(p) => void delete p.acts.act2[0].province, 'no such province'],
    ];
    for (const [change, says] of cases) expect(broken(change).join('\n')).toContain(says);
  });

  it('a road line that names no ground, or leaves one with too little to say, is refused', () => {
    const lines = structuredClone(dialogue);
    lines.nodeFlavor.battle.act1.push({ line: 'By the wood.', at: ['wood'] });
    const tagged = validatePlacesConfig(places, { ...deps, dialogue: lines }).errors.join('\n');
    expect(tagged).toContain('no ground or place is called wood');

    const thin = structuredClone(dialogue);
    thin.nodeFlavor.battle.act1 = thin.nodeFlavor.battle.act1.map((line) => ({
      line: line.line || line,
      at: ['field'],
    }));
    const errors = validatePlacesConfig(places, { ...deps, dialogue: thin }).errors;
    expect(errors).toContain('dialogue nodeFlavor.battle.act1: only 0 lines fit river');
  });
});
