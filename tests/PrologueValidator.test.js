// validatePrologueConfig (engine/Prologue.js, run by `npm run validate:data`): the
// shipped prologue passes, and each rule fails on its own bad input.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { loadGameData } from './testData.js';
import { validatePrologueConfig } from '../src/engine/Prologue.js';

const data = loadGameData();
const withLines = {
  ...data,
  dialogue: JSON.parse(readFileSync(new URL('../data/dialogue.json', import.meta.url), 'utf8')),
};
const P1 = 'chapters[0] (p1_banner_at_dawn)';

/** The validator's errors for the shipped prologue after one mutation. */
function errorsAfter(mutate, gameData = data) {
  const prologue = structuredClone(data.prologue);
  mutate(prologue);
  return validatePrologueConfig(prologue, gameData).errors;
}
const p1 = (p) => p.chapters[0];

describe('validatePrologueConfig', () => {
  it('the shipped prologue is valid', () => {
    expect(validatePrologueConfig(data.prologue, data)).toEqual({ valid: true, errors: [] });
    // With dialogue.json loaded, every line key it names has lines.
    expect(validatePrologueConfig(data.prologue, withLines)).toEqual({ valid: true, errors: [] });
  });

  describe('the map', () => {
    it('rows are rectangular', () => {
      expect(errorsAfter((p) => (p1(p).map.rows[1] = '. . . . F . .'))).toEqual([
        `${P1}.map row 1 has 7 tiles, expected 8 (rows must be rectangular)`,
      ]);
    });

    it('the legend names real terrain', () => {
      expect(errorsAfter((p) => (p1(p).map.legend.F = 'Woods'))).toEqual([
        `${P1}.map.legend "F" names unknown terrain "Woods"`,
      ]);
    });

    it('every tile is in the legend', () => {
      expect(errorsAfter((p) => (p1(p).map.rows[0] = '. . X . . . . .'))).toEqual([
        `${P1}.map tile (2,0) "X" is not in the legend`,
      ]);
    });
  });

  describe('spawns', () => {
    it('a player spawn is on the map', () => {
      expect(errorsAfter((p) => (p1(p).playerSpawns[0] = { col: 8, row: 2 }))).toContain(
        `${P1}.playerSpawns[0] is off the map`,
      );
    });

    it('a player spawn suits every ground move type (Gaspar rides)', () => {
      expect(
        errorsAfter((p) => {
          p1(p).map.legend.M = 'Mountain';
          p1(p).map.rows[2] = 'M . . T . F . .';
        }),
      ).toEqual([
        `${P1}.playerSpawns[0] (0,2) is impassable for Armored`,
        `${P1}.playerSpawns[0] (0,2) is impassable for Cavalry`,
      ]);
    });

    it('an enemy stands on ground its class can stand on', () => {
      expect(
        errorsAfter((p) => {
          p1(p).map.legend['~'] = 'Water';
          p1(p).map.rows[5] = '. . . . F . F ~';
        }),
      ).toContain(`${P1}.enemies[1] (b) (7,5) is impassable for Infantry`);
    });

    it('the built config passes validateBattleConfig (two enemies on one tile)', () => {
      expect(errorsAfter((p) => Object.assign(p1(p).enemies[1], { col: 4, row: 2 }))).toEqual([
        `${P1}: battle config: enemy spawn overlaps enemy at 4,2`,
      ]);
    });
  });

  describe('authored kits', () => {
    it("a unit's face is a person drawn in its class, never a lord's", () => {
      expect(errorsAfter((p) => (p.units.Tamsin.portrait = 'fighter_a'))).toEqual([
        'units.Tamsin.portrait "fighter_a" has no drawing as Archer',
      ]);
      expect(errorsAfter((p) => (p.units.Edric.portrait = 'archer_c'))).toEqual([
        'units.Edric.portrait: a lord has a portrait of their own',
      ]);
    });

    it("an enemy's weapon exists", () => {
      expect(errorsAfter((p) => (p1(p).enemies[0].weapon = 'Iron Axxe'))).toEqual([
        `${P1}.enemies[0] (a).weapon "Iron Axxe" is not in weapons.json`,
      ]);
    });

    it("an enemy's class can wield its weapon", () => {
      expect(errorsAfter((p) => (p1(p).enemies[0].weapon = 'Iron Lance'))).toEqual([
        `${P1}.enemies[0] (a): a Fighter can't wield "Iron Lance"`,
      ]);
    });

    it("an enemy's skills are real, and listed ([] for none)", () => {
      expect(errorsAfter((p) => (p1(p).enemies[0].skills = ['lunaa']))).toEqual([
        `${P1}.enemies[0] (a).skills: unknown skill "lunaa"`,
      ]);
      expect(errorsAfter((p) => delete p1(p).enemies[0].skills)).toEqual([
        `${P1}.enemies[0] (a).skills must be an array ([] for none)`,
      ]);
    });

    it("a hold pack's declared size is its holder count", () => {
      expect(errorsAfter((p) => (p1(p).enemies[1].holdPackSize = 2))).toEqual([
        `${P1}: hold pack 0 has 1 holders but holdPackSize 2`,
      ]);
    });

    it('a unit can wield what it carries', () => {
      expect(errorsAfter((p) => (p.units.Edric.inventory = ['Iron Axe', 'Poultice']))).toEqual([
        `units.Edric.inventory: Edric can't wield "Iron Axe" (Axe)`,
      ]);
    });

    it("a unit's items exist", () => {
      expect(
        errorsAfter((p) => (p.units.Edric.inventory = ['Iron Sword', 'Elixir of Plot'])),
      ).toEqual(['units.Edric.inventory: unknown item "Elixir of Plot"']);
    });

    it('a lord is in lords.json', () => {
      expect(errorsAfter((p) => (p.units.Edric.lord = 'Edwin'))).toEqual([
        'units.Edric.lord "Edwin" is not in lords.json',
      ]);
    });

    it('authored stats name every stat', () => {
      expect(errorsAfter((p) => delete p.units.Edric.stats.MOV)).toEqual([
        'units.Edric.stats.MOV must be an integer >= 0',
      ]);
    });
  });

  describe('beats', () => {
    it('use known triggers', () => {
      expect(errorsAfter((p) => (p1(p).beats[0].on = 'selected'))).toEqual([
        `${P1}.beats[0].on "selected" is not a known trigger`,
      ]);
    });

    it("use only their trigger's conditions", () => {
      expect(errorsAfter((p) => (p1(p).beats[0].unit = 'Edric'))).toEqual([
        `${P1}.beats[0]: trigger "battleStart" takes no condition "unit"`,
      ]);
    });

    it("name this chapter's units", () => {
      expect(errorsAfter((p) => (p1(p).beats[1].unit = 'Gaspar'))).toEqual([
        `${P1}.beats[1].unit "Gaspar" names no unit of this chapter`,
      ]);
    });

    it('use known actions, with valid arguments', () => {
      expect(errorsAfter((p) => (p1(p).beats[0].do = [{ shout: 'x' }]))).toEqual([
        `${P1}.beats[0].do[0] must have exactly one of: coach, tip, dialogue, gateSelect, gateMove, gateConfirm, highlight, markLesson, grantVision, clearCoach`,
      ]);
      expect(errorsAfter((p) => (p1(p).beats[1].do[1] = { gateMove: { col: 9, row: 2 } }))).toEqual(
        [`${P1}.beats[1].do[1].gateMove is not a tile on the map`],
      );
      expect(
        errorsAfter(
          (p) => (p1(p).beats[2].do[0] = { markLesson: { id: 'terrain', kind: 'mastered' } }),
        ),
      ).toEqual([`${P1}.beats[2].do[0].markLesson.kind must be "shown" or "practised"`]);
      // A tip names its copy by id (the content resolves it).
      expect(errorsAfter((p) => (p1(p).beats[2].do[0] = { tip: 'Not An Id' }))).toEqual([
        `${P1}.beats[2].do[0].tip must be a snake_case id`,
      ]);
    });

    it('have unique ids (once-state is kept by id)', () => {
      expect(errorsAfter((p) => (p1(p).beats[1].id = p1(p).beats[0].id))).toEqual([
        `${P1}.beats[1]: duplicate beat id "p1_select_edric"`,
      ]);
    });
  });

  // Every tile, unit and terrain a beat names holds against its own chapter's map and
  // spawns: a beat that can never fire, or fires on the wrong ground, is refused.
  describe('beats hold to their chapter', () => {
    const P2 = 'chapters[1] (p2_old_hands)';
    const p2 = (p) => p.chapters.find((c) => c.id === 'p2_old_hands');
    const beatOf = (chapter, id) => chapter.beats.find((b) => b.id === id);
    const at = (chapter, id) => `beats[${chapter.beats.findIndex((b) => b.id === id)}]`;
    const shipped = (id) => data.prologue.chapters.find((c) => c.id === id);
    // No shipped beat is about the village; one that were would be held to its tile.
    const V = `${P2}.beats[${shipped('p2_old_hands').beats.length}]`;
    const villageBeat = (p) => {
      const beat = {
        id: 'p2_village',
        on: 'afterMove',
        terrain: 'Village',
        once: true,
        do: [{ markLesson: { id: 'village', kind: 'shown' } }],
      };
      p2(p).beats.push(beat);
      return beat;
    };

    it('a unit is one of this chapter: an authored unit of another chapter is refused', () => {
      // Sera is an authored prologue unit, but P1 is Edric alone.
      expect(errorsAfter((p) => (p1(p).beats[1].unit = 'Sera'))).toEqual([
        `${P1}.beats[1].unit "Sera" names no unit of this chapter`,
      ]);
      expect(
        errorsAfter((p) => (p1(p).beats[0].do[0] = { gateSelect: { unit: 'Tamsin' } })),
      ).toEqual([`${P1}.beats[0].do[0].gateSelect.unit "Tamsin" is not a player unit`]);
    });

    it('a kill-on-a-chipped-foe, a strike from 2 tiles and a deploy confirmation are conditions the data holds (review, 2026-10-04)', () => {
      const chip = at(shipped('p2_old_hands'), 'p2_chip_then_finish');
      expect(beatOf(shipped('p2_old_hands'), 'p2_chip_then_finish')).toMatchObject({ damagedBy: 'Gaspar', kill: true }); // prettier-ignore
      // damagedBy names a player unit of this chapter: an enemy id or a stranger is refused.
      expect(errorsAfter((p) => (beatOf(p2(p), 'p2_chip_then_finish').damagedBy = 'a'))).toEqual([
        `${P2}.${chip}.damagedBy "a" is not a player unit of this chapter`,
      ]);
      expect(errorsAfter((p) => (beatOf(p2(p), 'p2_chip_then_finish').damagedBy = 'Sera'))).toEqual(
        [`${P2}.${chip}.damagedBy "Sera" names no unit of this chapter`],
      );
      // distance is a positive integer, and only combatResolved takes it.
      const p3 = (p) => p.chapters.find((c) => c.id === 'p3_seer_on_the_road');
      const P3 = 'chapters[2] (p3_seer_on_the_road)';
      const glimmer = at(shipped('p3_seer_on_the_road'), 'p3_glimmer');
      expect(beatOf(shipped('p3_seer_on_the_road'), 'p3_glimmer')).toMatchObject({ distance: 2 });
      expect(errorsAfter((p) => (beatOf(p3(p), 'p3_glimmer').distance = 0))).toEqual([
        `${P3}.${glimmer}.distance must be an integer >= 1`,
      ]);
      expect(errorsAfter((p) => (beatOf(p3(p), 'p3_range').distance = 2))).toEqual([
        `${P3}.${at(shipped('p3_seer_on_the_road'), 'p3_range')}: trigger "afterMove" takes no condition "distance"`,
      ]);
    });

    it('basicForecast is a flag', () => {
      expect(shipped('p1_banner_at_dawn').basicForecast).toBe(true);
      expect(errorsAfter((p) => (p1(p).basicForecast = 'yes'))).toEqual([
        `${P1}.basicForecast must be true or false`,
      ]);
    });

    it('a unit is on the side its trigger is raised for', () => {
      const tri = at(shipped('p1_banner_at_dawn'), 'p1_first_forecast');
      expect(errorsAfter((p) => (beatOf(p1(p), 'p1_first_forecast').target = 'Edric'))).toEqual([
        `${P1}.${tri}.target "Edric" is not an enemy of this chapter`,
      ]);
      expect(errorsAfter((p) => (p1(p).beats[1].unit = 'a'))).toEqual([
        `${P1}.beats[1].unit "a" is not a player unit of this chapter`,
      ]);
    });

    it('the village note waits on the village, not on a plain tile beside it', () => {
      // The review's bug: tile (2,2) is Plain; the village is (3,4).
      expect(
        errorsAfter((p) => {
          const beat = villageBeat(p);
          delete beat.terrain;
          beat.tile = { col: 2, row: 2 };
        }),
      ).toEqual([`${V}.tile (2,2) is Plain, but the beat is about Village`]);
      // The village tile itself is fine.
      expect(
        errorsAfter((p) => {
          const beat = villageBeat(p);
          delete beat.terrain;
          beat.tile = { col: 3, row: 4 };
        }),
      ).toEqual([]);
      // An afterMove beat about the village has to wait for it somewhere.
      expect(errorsAfter((p) => delete villageBeat(p).terrain)).toEqual([
        `${V} is about Village but waits for no tile or terrain`,
      ]);
      // A painted Village that is not the chapter's villageTile would show the note on
      // ground that can't be visited.
      expect(
        errorsAfter((p) => {
          villageBeat(p);
          p2(p).map.legend.V = 'Village';
          p2(p).map.rows[5] = 'V . F . . ~ . . . .';
        }),
      ).toEqual([`${V}.terrain "Village" also matches a Village tile that is not the villageTile`]);
      expect(
        errorsAfter((p) => {
          villageBeat(p);
          p2(p).villageTile = null;
        }),
      ).toContain(`${V} is about a village, but the chapter has no villageTile`);
    });

    it('a tile and a terrain in one beat name the same ground', () => {
      const fort = at(shipped('p1_banner_at_dawn'), 'p1_on_the_fort');
      expect(
        errorsAfter((p) => (beatOf(p1(p), 'p1_on_the_fort').tile = { col: 0, row: 2 })),
      ).toEqual([`${P1}.${fort}.tile (0,2) is Plain, not the beat's terrain Fort`]);
      expect(
        errorsAfter((p) => (beatOf(p1(p), 'p1_on_the_fort').tile = { col: 3, row: 2 })),
      ).toEqual([]);
    });

    it('a terrain is on the map, and a tile is ground a unit can stand on', () => {
      const fort = at(shipped('p1_banner_at_dawn'), 'p1_on_the_fort');
      expect(errorsAfter((p) => (beatOf(p1(p), 'p1_on_the_fort').terrain = 'Village'))).toEqual([
        `${P1}.${fort}.terrain "Village" is on no tile of this map`,
      ]);
      // (5,0) is the river.
      expect(
        errorsAfter((p) => {
          const beat = villageBeat(p);
          delete beat.terrain;
          beat.do = [{ tip: 'battle_triangle' }];
          beat.tile = { col: 5, row: 0 };
        }),
      ).toEqual([`${V}.tile (5,0) is impassable`]);
    });

    it('a beat about the throne or a Fort points only at it', () => {
      const P4 = 'chapters[3] (p4_quarry_gate)';
      const p4 = (p) => p.chapters.find((c) => c.id === 'p4_quarry_gate');
      // (8,1) is a Fort below the gate.
      expect(
        errorsAfter(
          (p) => (beatOf(p4(p), 'p4_start').do[1] = { highlight: { tile: { col: 8, row: 1 } } }),
        ),
      ).toEqual([
        `${P4}.beats[0].do[1].highlight.tile (8,1) is Fort, but the beat is about Throne`,
      ]);
      expect(errorsAfter((p) => (beatOf(p4(p), 'p4_throne').targetTerrain = 'Fort'))).toEqual([
        `${P4}.${at(shipped('p4_quarry_gate'), 'p4_throne')}.targetTerrain "Fort" differs from the beat's subject, Throne`,
      ]);
      expect(
        errorsAfter((p) => {
          const beat = beatOf(p1(p), 'p1_move_to_fort');
          beat.do[1] = { gateMove: { col: 2, row: 2 } };
          beat.do[2] = { highlight: { tile: { col: 2, row: 2 } } };
        }),
      ).toEqual([
        `${P1}.beats[1].do[1].gateMove (2,2) is Plain, but the beat is about Fort`,
        `${P1}.beats[1].do[2].highlight.tile (2,2) is Plain, but the beat is about Fort`,
      ]);
      // Copy about two places at once can't point anywhere.
      expect(errorsAfter((p) => villageBeat(p).do.push({ tip: 'p4_throne' }))).toEqual([
        `${V} is about Village and Throne at once`,
      ]);
    });
  });

  describe('row 2 and P3 (Phase 2B)', () => {
    const P3 = 'chapters[2] (p3_seer_on_the_road)';
    const p3 = (p) => p.chapters[2];
    const node = (p, id) => p.route.nodes.find((n) => n.id === id);

    it('a line key must have lines in dialogue.json', () => {
      expect(errorsAfter((p) => (p.units.Tamsin.join.line = 'tamsin_mumbles'), withLines)).toEqual([
        'units.Tamsin.join.line "tamsin_mumbles" has no lines in dialogue.json prologue',
      ]);
      expect(errorsAfter((p) => (p3(p).npc.line = 'no_such_line'), withLines)).toEqual([
        `${P3}.npc.line "no_such_line" has no lines in dialogue.json prologue`,
      ]);
    });

    it('a join spec: needs a real item, and needs and lineIfGranted go together', () => {
      expect(errorsAfter((p) => (p.units.Tamsin.join.needs = 'Moon Bow'))).toEqual([
        'units.Tamsin.join.needs "Moon Bow" is not a weapon or consumable',
      ]);
      expect(errorsAfter((p) => delete p.units.Tamsin.join.lineIfGranted)).toEqual([
        'units.Tamsin.join: needs and lineIfGranted go together',
      ]);
      expect(errorsAfter((p) => (p.units.Tamsin.join.mood = 'x'))).toEqual([
        'units.Tamsin.join has unknown field "mood"',
      ]);
    });

    it('an arrival joins at a service node and has a join spec', () => {
      expect(errorsAfter((p) => (p.joins.atNode.prologue_3 = ['Tamsin']))).toEqual([
        'joins.atNode: "prologue_3" is a chapter node (arrivals join at service nodes)',
      ]);
      expect(errorsAfter((p) => delete p.units.Tamsin.join)).toEqual([
        'joins.atNode.prologue_2a: "Tamsin" needs a join spec (units.Tamsin.join)',
        'joins.atNode.prologue_2b: "Tamsin" needs a join spec (units.Tamsin.join)',
      ]);
      expect(errorsAfter((p) => (p.joins.atNode.prologue_9 = ['Tamsin']))).toEqual([
        'joins.atNode: unknown route node "prologue_9"',
      ]);
    });

    it("the NPC: the unit's class, on the map, not in the roster", () => {
      expect(errorsAfter((p) => (p3(p).npc.className = 'Cleric'))).toEqual([
        `${P3}.npc.className must be "Light Sage" (the unit's class)`,
      ]);
      expect(errorsAfter((p) => (p3(p).npc.col = 40))).toContain(`${P3}.npc is off the map`);
      expect(errorsAfter((p) => p3(p).roster.push('Sera'))).toContain(
        `${P3}.npc "Sera" is also in the roster`,
      );
      // (The beats that name Sera then name no unit of this chapter either.)
      expect(errorsAfter((p) => (p3(p).npc.unit = 'Nobody'))).toContain(
        `${P3}.npc.unit "Nobody" is not in units`,
      );
    });

    it('rosterItems: an authored unit of the roster, real items', () => {
      expect(errorsAfter((p) => (p3(p).rosterItems = { Tamsin: ['Moon Bow'] }))).toEqual([
        `${P3}.rosterItems.Tamsin: unknown item "Moon Bow"`,
      ]);
      expect(errorsAfter((p) => (p3(p).rosterItems = { Rowan: ['Iron Bow'] }))).toEqual([
        `${P3}.rosterItems: "Rowan" is not an authored unit of this roster`,
      ]);
      expect(errorsAfter((p) => (p3(p).rosterItems = { Tamsin: [] }))).toEqual([
        `${P3}.rosterItems.Tamsin must be a non-empty array of item names`,
      ]);
    });

    it("requiredRecruits: a rout only, naming the chapter's npc, each once (P3 requires Sera)", () => {
      expect(data.prologue.chapters[2].requiredRecruits).toEqual(['Sera']);
      expect(errorsAfter((p) => (p3(p).requiredRecruits = []))).toEqual([
        `${P3}.requiredRecruits must be a non-empty array of unit keys`,
      ]);
      expect(errorsAfter((p) => (p3(p).requiredRecruits = 'Sera'))).toEqual([
        `${P3}.requiredRecruits must be a non-empty array of unit keys`,
      ]);
      expect(errorsAfter((p) => (p3(p).requiredRecruits = ['Tamsin']))).toEqual([
        `${P3}.requiredRecruits: "Tamsin" is not this chapter's npc (only a unit that joins by Talk can be required)`,
      ]);
      expect(errorsAfter((p) => (p3(p).requiredRecruits = ['Sera', 'Sera']))).toEqual([
        `${P3}.requiredRecruits names a unit twice`,
      ]);
      // A seize or escape ends by its own command: a required recruit would never hold it.
      expect(errorsAfter((p) => (p3(p).objective = 'seize'))).toContain(
        `${P3}.requiredRecruits needs objective "rout" (it holds the rout open)`,
      );
      // A chapter without an npc can require nobody.
      expect(errorsAfter((p) => (p1(p).requiredRecruits = ['Edric']))).toEqual([
        `${P1}.requiredRecruits: "Edric" is not this chapter's npc (only a unit that joins by Talk can be required)`,
      ]);
    });

    it("a route preview is short; a stock is a shop's, 1-8 priced items", () => {
      expect(errorsAfter((p) => (node(p, 'prologue_2b').preview = 'x'.repeat(161)))).toEqual([
        'route.nodes[3] (prologue_2b).preview must be a string of at most 160 characters',
      ]);
      expect(errorsAfter((p) => (node(p, 'prologue_2b').stock = ['Poultice']))).toEqual([
        'route.nodes[3] (prologue_2b): only a shop or a ruins node has a stock',
      ]);
      expect(errorsAfter((p) => node(p, 'prologue_2a').stock.push('Moon Bow'))).toEqual([
        'route.nodes[2] (prologue_2a).stock: unknown item "Moon Bow"',
      ]);
      expect(
        errorsAfter((p) => (node(p, 'prologue_2a').stock = Array(9).fill('Poultice'))),
      ).toEqual(['route.nodes[2] (prologue_2a).stock must be an array of 1 to 8 item names']);
    });

    it('grantVision and clearCoach take only true', () => {
      const vision = (p) => p3(p).beats.find((b) => b.id === 'p3_vision');
      expect(
        errorsAfter((p) => (vision(p).do.find((a) => 'grantVision' in a).grantVision = 1)),
      ).toEqual([
        `${P3}.beats[${data.prologue.chapters[2].beats.findIndex((b) => b.id === 'p3_vision')}].do[0].grantVision must be true`,
      ]);
    });
  });

  describe('the watchtower, P4 and the ending (Phase 3)', () => {
    const P4 = 'chapters[3] (p4_quarry_gate)';
    const p4 = (p) => p.chapters.find((c) => c.id === 'p4_quarry_gate');
    const node = (p, id) => p.route.nodes.find((n) => n.id === id);

    it('every unit of the roster has a start tile', () => {
      expect(errorsAfter((p) => p4(p).playerSpawns.pop())).toEqual([
        `${P4}.roster has more units than playerSpawns`,
      ]);
    });

    it('formation tiles are free, passable, on the map and never the throne', () => {
      expect(errorsAfter((p) => (p4(p).formation.tiles[0] = { col: 0, row: 4 }))).toEqual([
        `${P4}.formation.tiles[0] (0,4) is already taken`,
      ]);
      expect(errorsAfter((p) => (p4(p).formation.tiles[0] = { col: 9, row: 0 }))).toContain(
        `${P4}.formation.tiles[0] (9,0) is the throne`,
      );
      expect(errorsAfter((p) => (p4(p).formation.tiles[0] = { col: 0, row: 0 }))).toContain(
        `${P4}.formation.tiles[0] (0,0) is impassable for Infantry`,
      );
      expect(errorsAfter((p) => (p4(p).formation.tiles[0] = { col: 13, row: 4 }))).toEqual([
        `${P4}.formation.tiles[0] is off the map`,
      ]);
      expect(errorsAfter((p) => (p4(p).formation = { tiles: [] }))).toEqual([
        `${P4}.formation.tiles must be a non-empty array of tiles`,
      ]);
    });

    it("the chapter's boss is the prologue's boss, field by field", () => {
      const varro = (p) => p4(p).enemies.find((e) => e.isBoss);
      expect(errorsAfter((p) => (varro(p).weapon = 'Steel Axe'))).toEqual([
        `${P4}: boss weapon "Steel Axe" differs from boss.weapon "Iron Axe"`,
      ]);
      expect(errorsAfter((p) => (p.boss.epithet = ''))).toEqual([
        'boss.epithet must be a string of at most 60 characters',
      ]);
      expect(errorsAfter((p) => (p.boss.portrait = 'x'))).toEqual([
        'boss has unknown field "portrait"',
      ]);
      expect(errorsAfter((p) => (p4(p).enemies.find((e) => !e.isBoss).isBoss = true))).toContain(
        `${P4}: at most one enemy isBoss`,
      );
    });

    it("an enemy's authored stats name real stats, as integers in range", () => {
      const varro = (p) => p4(p).enemies.find((e) => e.isBoss);
      const at = `${P4}.enemies[0] (v)`;
      expect(errorsAfter((p) => (varro(p).stats = { STR: 7, DEF: 4 }))).toEqual([]);
      expect(errorsAfter((p) => (varro(p).stats = {}))).toEqual([
        `${at}.stats must be an object naming at least one stat`,
      ]);
      expect(errorsAfter((p) => (varro(p).stats = [7]))).toEqual([
        `${at}.stats must be an object naming at least one stat`,
      ]);
      expect(errorsAfter((p) => (varro(p).stats = { POW: 7 }))).toEqual([
        `${at}.stats: unknown stat "POW"`,
      ]);
      expect(errorsAfter((p) => (varro(p).stats = { STR: 6.5, HP: 0, MOV: 0, DEF: -1 }))).toEqual([
        `${at}.stats.STR must be an integer >= 0`,
        `${at}.stats.HP must be an integer >= 1`,
        `${at}.stats.MOV must be an integer >= 1`,
        `${at}.stats.DEF must be an integer >= 0`,
      ]);
    });

    it("a church's blessings are 1-3 distinct tier 1 ids, on a church only", () => {
      const at = 'route.nodes[3] (prologue_2b)';
      const set = (id, blessings) => errorsAfter((p) => (node(p, id).blessings = blessings));
      expect(set('prologue_2b', ['arsenal_pact'])).toEqual([
        `${at}.blessings: "arsenal_pact" is not a tier 1 blessing`,
      ]);
      expect(set('prologue_2b', ['field_medic', 'field_medic'])).toEqual([
        `${at}.blessings must be an array of 1 to 3 distinct blessing ids`,
      ]);
      expect(set('prologue_2a', ['field_medic'])).toEqual([
        'route.nodes[2] (prologue_2a): only a church node has blessings',
      ]);
    });

    it('a ruins node may hold the stock; a node’s lines must have lines', () => {
      expect(node(data.prologue, 'prologue_4').type).toBe('ruins');
      expect(errorsAfter((p) => node(p, 'prologue_4').stock.push('Moon Bow'))).toEqual([
        'route.nodes[5] (prologue_4).stock: unknown item "Moon Bow"',
      ]);
      expect(errorsAfter((p) => (node(p, 'prologue_4').lines = 'no_vision'), withLines)).toEqual([
        'route.nodes[5] (prologue_4).lines "no_vision" has no lines in dialogue.json prologue',
      ]);
    });

    it('the ending: scenes with lines, a cue id, a boolean shake, a known veil, a track', () => {
      expect(errorsAfter((p) => (p.ending.scenes[0].veil = 'eclipse'))).toEqual([
        'ending.scenes[0].veil must be one of hollow_sun, thread',
      ]);
      expect(errorsAfter((p) => (p.ending.scenes[0].shake = 'hard'))).toEqual([
        'ending.scenes[0].shake must be true or false',
      ]);
      expect(errorsAfter((p) => (p.ending.scenes[0].cue = 'The Eclipse'))).toEqual([
        'ending.scenes[0].cue must be a stinger name',
      ]);
      expect(
        errorsAfter((p) => (p.ending.scenes[1].dialogue = 'ending_nowhere'), withLines),
      ).toEqual([
        'ending.scenes[1].dialogue "ending_nowhere" has no lines in dialogue.json prologue',
      ]);
      expect(errorsAfter((p) => (p.ending.scenes = []))).toEqual([
        'ending.scenes must be a non-empty array',
      ]);
      expect(errorsAfter((p) => (p.ending.dialogue = 'ending_east'))).toEqual([
        'ending has both dialogue and scenes (scenes replace the legacy dialogue)',
      ]);
      expect(errorsAfter((p) => (p.ending.music = 'Explore Deep'))).toEqual([
        'ending.music must be a music track key (music_...)',
      ]);
      // PROLOGUE COMPLETE is a known card, and a won-only scene says so with a boolean.
      expect(data.prologue.ending.scenes[0]).toMatchObject({ card: 'complete', won: true });
      expect(errorsAfter((p) => (p.ending.scenes[0].card = 'victory'))).toEqual([
        'ending.scenes[0].card must be one of complete',
      ]);
      expect(errorsAfter((p) => (p.ending.scenes[0].won = 'yes'))).toEqual([
        'ending.scenes[0].won must be true or false',
      ]);
    });

    it('a scene says which day it is in a word or two, and the ending has no title card', () => {
      const days = data.prologue.ending.scenes.map((s) => s.caption).filter(Boolean);
      expect(days).toEqual(['Day three', 'Day seven']);
      for (const bad of ['', '   ', 7, 'The seventh day at the quarry gate'])
        expect(errorsAfter((p) => (p.ending.scenes[1].caption = bad))).toEqual([
          'ending.scenes[1].caption must be a string of at most 24 characters',
        ]);
      expect(errorsAfter((p) => (p.ending.titleCard = 'Every run is a thread.'))).toEqual([
        'ending has unknown field "titleCard"',
      ]);
    });

    it("the ending's living picture: one entry a line, beats it knows, `after` only beside them", () => {
      const at = data.prologue.ending.scenes.findIndex((s) => s.dialogue === 'ending_east');
      const lines = withLines.dialogue.prologue.ending_east.length;
      const after = (change) => errorsAfter((p) => change(p.ending.scenes[at]), withLines);
      expect(after((s) => s.beats.pop())).toEqual([
        `ending.scenes[${at}].beats has ${lines - 1} entries for ${lines} lines`,
      ]);
      expect(after((s) => (s.beats[0] = 'nova'))).toEqual([
        `ending.scenes[${at}].beats has unknown beat "nova"`,
      ]);
      expect(after((s) => (s.beats[0] = ['light', 'nova']))).toEqual([
        `ending.scenes[${at}].beats has unknown beat "nova"`,
      ]);
      expect(after((s) => (s.beats = 'light'))).toEqual([
        `ending.scenes[${at}].beats must be a list, one entry a line`,
      ]);
      expect(after((s) => (s.after = 'nova'))).toEqual([
        `ending.scenes[${at}].after must be a beat, in a scene with beats`,
      ]);
      expect(
        after((s) => {
          delete s.beats;
          s.after = 'rewind';
        }),
      ).toEqual([`ending.scenes[${at}].after must be a beat, in a scene with beats`]);
    });

    it("forecastOpened may name the target's terrain (the throne lesson)", () => {
      const throne = (p) => p4(p).beats.find((b) => b.id === 'p4_throne');
      expect(throne(data.prologue)).toMatchObject({ targetTerrain: 'Throne' });
      expect(errorsAfter((p) => (throne(p).targetTerrain = 'Seat'))).toHaveLength(1);
    });
  });

  describe('the rest of the file', () => {
    it('a prologue boss is in no real act boss pool', () => {
      const boss = (name, className, weapon) => ({
        name,
        className,
        level: 1,
        weapon,
        epithet: 'x',
      });
      expect(
        errorsAfter((p) => (p.boss = boss('Iron Captain', 'Cavalier', 'Iron Lance'))),
      ).toContain('boss "Iron Captain" is in the real act1 boss pool (prologue bosses stay out)');
      expect(errorsAfter((p) => (p.boss = boss('Captain Varro', 'Fighter', 'Iron Axe')))).toEqual(
        [],
      );
    });

    it('a chapter has no keys for unannounced arrivals', () => {
      expect(errorsAfter((p) => (p1(p).reinforcements = { waves: [] }))).toEqual([
        `${P1} has unknown field "reinforcements"`,
      ]);
    });

    it('joins name known units and chapters', () => {
      expect(
        errorsAfter((p) => (p.joins = { afterChapter: { p1_banner_at_dawn: ['old_knight'] } })),
      ).toEqual([]);
      expect(errorsAfter((p) => (p.joins = { afterChapter: { p9: ['Rowan'] } }))).toEqual([
        'joins.afterChapter: unknown chapter "p9"',
        'joins.afterChapter.p9: unknown unit "Rowan"',
      ]);
    });

    it('a pick made for a unit goes to one in the chapter, says one short line, and is a weapon or a scroll', () => {
      const loot = (entry) => errorsAfter((p) => (p1(p).loot = [entry]));
      // P2's tips name P1's swords, so a P1 without them leaves those beats pointing at nothing.
      const own = (errors) => errors.filter((e) => e.startsWith(P1));
      expect(own(loot({ item: 'Jian', for: 'Edric', note: 'Sharp.' }))).toEqual([]);
      expect(own(loot({ item: 'Jian', for: 'Gaspar' }))).toEqual([
        `${P1}.loot[0].for "Gaspar" is not in the chapter's roster`,
      ]);
      expect(own(loot({ item: 'Poultice', for: 'Edric' }))).toEqual([
        `${P1}.loot[0].for: only a weapon or a scroll goes to a unit at once`,
      ]);
      expect(own(loot({ item: 'Jian', note: 'x'.repeat(61) }))).toEqual([
        `${P1}.loot[0].note must be one line of at most 60 characters`,
      ]);
    });

    it("a beat about a pick names one an earlier chapter's reward gives", () => {
      const swordBeat = (p) => p.chapters[1].beats.find((b) => b.id === 'p2_rapier');
      const where = `chapters[1] (p2_old_hands).beats[${data.prologue.chapters[1].beats.findIndex((b) => b.id === 'p2_rapier')}]`;
      for (const name of ['Silver Sword', 'guard'])
        expect(errorsAfter((p) => (swordBeat(p).with = name))).toEqual([
          `${where}.with "${name}" is no weapon, skill or art a chapter's loot gives`,
        ]);
    });

    it('the seed is an integer', () => {
      expect(errorsAfter((p) => (p.seed = 'x'))).toEqual(['seed must be an integer']);
    });
  });
});
