// How much the prologue says (docs/specs/prologue-chapter.md §2 "One voice"; Dave, Dec
// 2026: "too much text, too much reading"). Nothing in a chapter blocks play but a spoken
// line: what it teaches is a short goal or a one-line tip in the coach's strip, shown only
// when its situation arises. What the prologue leaves out is taught at its point of use in
// Act 1, so the slot's hints stay truthful: a hint is marked only when the player read its
// tip or did the thing.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import {
  forecastConcepts,
  prologueBeatsFor,
  prologueKitOf,
  prologueNoteBudget,
} from '../src/engine/Prologue.js';
import { getCombatForecast } from '../src/engine/Combat.js';
import { NOTE_HINT_IDS, PRACTISED_HINT_IDS, PROLOGUE_NOTES } from '../src/data/prologueContent.js';
import { TUTORIAL_HINT_IDS } from '../src/ui/prologueLessons.js';
import { readFileSync } from 'fs';

const data = loadGameData();
const chapter = (id) => data.prologue.chapters.find((c) => c.id === id);
const P1 = chapter('p1_banner_at_dawn');
const P2 = chapter('p2_old_hands');
const P3 = chapter('p3_seer_on_the_road');
const P4 = chapter('p4_quarry_gate');
const ANY_STATS = { HP: 18, STR: 7, MAG: 0, SKL: 7, SPD: 7, DEF: 5, RES: 2, LCK: 3, MOV: 5 };
const arm = (name) => structuredClone(data.weapons.find((w) => w.name === name));
const src = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

/** The tips one event raises (the event as the controller raises it). */
function tips(ch, event, state = {}, oneNote = false) {
  const { actions } = prologueBeatsFor(ch, event, state, { oneNote });
  return actions.filter((a) => 'tip' in a).map((a) => a.tip);
}

describe('each chapter says little, and never stops play to say it', () => {
  it('the tips are exactly these, and P1 has two', () => {
    expect(prologueNoteBudget(P1).tips).toEqual(['battle_triangle', 'p1_weapon_uses']);
    expect(prologueNoteBudget(P2).tips).toEqual([
      'p2_veteran_kills',
      'p2_lances_beat_swords',
      // One of three: the sword taken after P1.
      'p2_steel_sword',
      'p2_rapier',
      'p2_jian',
      'battle_danger_zone',
    ]);
    expect(prologueNoteBudget(P3).tips).toEqual([
      'p3_heal',
      'p3_could_fall', // Sera, only where she could fall
      'p3_fragile', // Tamsin
      'p3_plan_cancel',
      'p3_range',
      'p3_aura',
      // One of three: what was learned after P2.
      'p3_guard',
      'p3_onslaught',
      'p3_grim_stroke',
      'p3_rewind',
    ]);
    expect(prologueNoteBudget(P4).tips).toEqual(['p4_lance', 'p4_throne']);
  });

  it("P2's first forecast with the sword Edric took says what it changes, once, and no other sword's line", () => {
    for (const [sword, tip] of [
      ['Iron Sword', null],
      ['Steel Sword', 'p2_steel_sword'],
      ['Rapier', 'p2_rapier'],
      ['Jian', 'p2_jian'],
    ]) {
      const kit = prologueKitOf({ weapon: arm(sword), skills: [] });
      const event = { type: 'forecastOpened', unit: 'Edric', with: kit, target: 'a', concepts: [] };
      const first = prologueBeatsFor(P2, event, {}, { oneNote: true });
      expect(first.actions.map((a) => a.tip)).toEqual(tip ? [tip] : []);
      expect(tips(P2, event, first.state, true)).toEqual([]);
      // Against the Soldier the triangle comes first: his sword's line waits its turn.
      const lance = { ...event, target: 'd', concepts: ['triangle'] };
      expect(tips(P2, lance, {}, true)).toEqual(['p2_lances_beat_swords']);
    }
  });

  it('every tip a chapter names has copy, and no copy is orphaned', () => {
    const named = new Set(data.prologue.chapters.flatMap((ch) => prologueNoteBudget(ch).tips));
    expect([...named].sort()).toEqual(Object.keys(PROLOGUE_NOTES).sort());
  });

  it('P1 turn 1, on the authored path: two goals, then one line in the forecast; its last word waits for the win', () => {
    const said = [];
    let state = {};
    const play = (event, oneNote = false) => {
      const r = prologueBeatsFor(P1, event, state, { oneNote });
      state = r.state;
      for (const a of r.actions)
        for (const kind of ['coach', 'tip', 'dialogue']) if (kind in a) said.push(a[kind]);
    };
    play({ type: 'battleStart' });
    play({ type: 'turnStart', phase: 'player', turn: 1, hurt: false });
    play({ type: 'unitSelected', unit: 'Edric', turn: 1 });
    play({ type: 'afterMove', unit: 'Edric', terrain: 'Fort', dangerFrom: ['a'], turn: 1 }, true);
    play({ type: 'forecastOpened', unit: 'Edric', target: 'a', nth: 1, concepts: ['triangle'], turn: 1 }, true); // prettier-ignore
    play({ type: 'combatResolved', unit: 'Edric', target: 'a', turn: 1, distance: 1 });
    play({ type: 'unitActed', unit: 'Edric', turn: 1 });
    play({ type: 'turnStart', phase: 'enemy', turn: 1 });
    play({ type: 'turnStart', phase: 'player', turn: 2, wounded: true, afterRewind: false });
    expect(said).toEqual(['p1_select_edric', 'p1_move_to_fort', 'battle_triangle']);
    said.length = 0;
    play({ type: 'victory' });
    expect(said).toEqual(['p1_weapon_uses', 'p1_gaspar_arrives']);
  });
});

describe('a tip fires only in its situation', () => {
  it('P2: Gaspar selected, Danger on turn 2; his weapons and the village are for the player to find', () => {
    expect(tips(P2, { type: 'unitSelected', unit: 'Gaspar', turn: 1 })).toEqual(['p2_veteran_kills']); // prettier-ignore
    expect(tips(P2, { type: 'forecastOpened', unit: 'Gaspar', target: 'a', nth: 1, concepts: ['noCounter'] }, {}, true)).toEqual([]); // prettier-ignore
    expect(tips(P2, { type: 'turnStart', phase: 'player', turn: 1 })).toEqual([]);
    expect(tips(P2, { type: 'turnStart', phase: 'player', turn: 2 })).toEqual(['battle_danger_zone']); // prettier-ignore
    expect(tips(P2, { type: 'afterMove', unit: 'Edric', terrain: 'Plain', dangerFrom: [] })).toEqual([]); // prettier-ignore
    expect(tips(P2, { type: 'afterMove', unit: 'Edric', terrain: 'Village', dangerFrom: [] })).toEqual([]); // prettier-ignore
  });

  it('P3: the heal with someone hurt, range only beside a foe, the rewind only after a wound in this battle', () => {
    expect(tips(P3, { type: 'battleStart' })).toEqual([]);
    expect(tips(P3, { type: 'unitSelected', unit: 'Sera', hurt: false })).toEqual([]);
    expect(tips(P3, { type: 'unitSelected', unit: 'Sera', hurt: true })).toEqual(['p3_heal']);
    // Two tiles from a foe, in reach or not, is the move to find: nothing points at it or away.
    const moved = (foeDistances, dangerFrom = []) =>
      tips(P3, { type: 'afterMove', unit: 'Sera', dangerFrom, inRange: true, foeDistances, besideAlly: false }, {}, true); // prettier-ignore
    expect(moved([2])).toEqual([]);
    expect(moved([2], ['s'])).toEqual([]);
    expect(moved([1], ['s'])).toEqual(['p3_range']);
    expect(tips(P3, { type: 'afterMove', unit: 'Sera', dangerFrom: ['s'], couldFall: true, inRange: true, foeDistances: [2], besideAlly: false }, {}, true)).toEqual(['p3_could_fall']); // prettier-ignore
    const turn = (n, facts) => tips(P3, { type: 'turnStart', phase: 'player', turn: n, wounded: false, afterRewind: false, ...facts }); // prettier-ignore
    expect(turn(2, {})).toEqual([]);
    expect(turn(2, { wounded: true })).toEqual(['p3_rewind']);
    expect(turn(4, { wounded: true })).toEqual(['p3_rewind']);
    // The one charge is spent: never offered again.
    expect(turn(4, { wounded: true, afterRewind: true })).toEqual([]);
  });

  it('P4: nothing at the start but the goal; the throne only while Varro holds it, the sword only for a lance against an axe', () => {
    expect(tips(P4, { type: 'battleStart' })).toEqual([]);
    expect(tips(P4, { type: 'forecastOpened', unit: 'Edric', target: 'v', targetTerrain: 'Plain' }, {}, true)).toEqual([]); // prettier-ignore
    expect(tips(P4, { type: 'forecastOpened', unit: 'Edric', target: 'v', targetTerrain: 'Throne' }, {}, true)).toEqual(['p4_throne']); // prettier-ignore
    const gaspar = (weapon) => {
      const unit = { name: 'Gaspar', faction: 'player', weapon, stats: { ...ANY_STATS }, currentHP: 18, skills: [], proficiencies: [] }; // prettier-ignore
      const foe = { ...unit, name: 'Fighter', faction: 'enemy', weapon: arm('Iron Axe') };
      const concepts = forecastConcepts(getCombatForecast(unit, weapon, foe, foe.weapon, 1, null, null)); // prettier-ignore
      return tips(P4, { type: 'forecastOpened', unit: 'Gaspar', target: 'a', concepts }, {}, true);
    };
    expect(gaspar(arm('Steel Lance'))).toEqual(['p4_lance']);
    expect(gaspar(arm('Iron Sword'))).toEqual([]);
  });
});

describe('what the prologue leaves unsaid is taught in Act 1, where it matters', () => {
  it('every hint a tip or a practised lesson stands in for has an Act 1 teacher', () => {
    const teachers = {
      battle_danger_zone: 'scenes/BattleScene.js',
      battle_forecast: 'scenes/BattleScene.js',
      battle_no_counter: 'ui/forecastDisplay.js',
      battle_par: 'scenes/BattleScene.js',
      battle_seize: 'scenes/BattleScene.js',
      battle_triangle: 'ui/forecastDisplay.js',
      guide_fragile_in_reach: 'ui/GuidanceController.js',
      guide_healer_heals: 'ui/GuidanceController.js',
      guide_no_attack: 'ui/GuidanceController.js',
      guide_objective_changed: 'ui/GuidanceController.js',
      guide_recruit_on_map: 'ui/GuidanceController.js',
      guide_veteran_kills: 'ui/GuidanceController.js',
    };
    const marked = new Set([NOTE_HINT_IDS, PRACTISED_HINT_IDS].flatMap((t) => Object.values(t).flat())); // prettier-ignore
    expect([...marked].sort()).toEqual(Object.keys(teachers).sort());
    for (const [id, path] of Object.entries(teachers)) {
      expect(TUTORIAL_HINT_IDS.has(id), id).toBe(true);
      if (path) expect(src(path).includes(`'${id}'`), `${id} in ${path}`).toBe(true);
    }
  });

  it('a Poultice, terrain, armor and the counter risk are never marked here, and Act 1 says them', () => {
    const marked = [NOTE_HINT_IDS, PRACTISED_HINT_IDS].flatMap((t) => Object.values(t).flat());
    for (const id of ['battle_consumable_supply', 'battle_counter_risk', 'guide_armor'])
      expect(marked, id).not.toContain(id);
    // The village is met unprompted in P2, so its first one in a run still says what it does.
    expect(marked).not.toContain('battle_village');
    expect(src('ui/VillageController.js')).toContain("'battle_village'");
    expect(src('ui/MobileBattleHUD.js')).toContain("'battle_consumable_supply'");
    expect(src('ui/forecastDisplay.js')).toContain("id: 'battle_counter_risk'");
    expect(src('engine/Guidance.js')).toMatch(/guide_armor[\s\S]*Magic hits RES/);
  });
});
