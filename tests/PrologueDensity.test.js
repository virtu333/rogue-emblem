// How much the prologue says (docs/specs/prologue-chapter.md §2 "One voice"; Dave, Dec
// 2026: "too much text, too much reading"). Nothing in a chapter blocks play but a spoken
// line: what it teaches is a short goal or a one-line tip in the coach's strip, shown only
// when its situation arises. What the prologue leaves out is taught at its point of use in
// Act 1, so the slot's hints stay truthful: a hint is marked only when the player read its
// tip or did the thing.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { prologueBeatsFor, prologueNoteBudget } from '../src/engine/Prologue.js';
import { NOTE_HINT_IDS, PRACTISED_HINT_IDS, PROLOGUE_NOTES } from '../src/data/prologueContent.js';
import { TUTORIAL_HINT_IDS } from '../src/ui/prologueLessons.js';
import { readFileSync } from 'fs';

const data = loadGameData();
const chapter = (id) => data.prologue.chapters.find((c) => c.id === id);
const P1 = chapter('p1_banner_at_dawn');
const P2 = chapter('p2_old_hands');
const P3 = chapter('p3_seer_on_the_road');
const P4 = chapter('p4_quarry_gate');
const src = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

/** The tips one event raises (the event as the controller raises it). */
function tips(ch, event, state = {}, oneNote = false) {
  const { actions } = prologueBeatsFor(ch, event, state, { oneNote });
  return actions.filter((a) => 'tip' in a).map((a) => a.tip);
}

describe('each chapter says little, and never stops play to say it', () => {
  it("the one blocking note in the prologue is the deploy screen's", () => {
    for (const ch of data.prologue.chapters)
      expect(prologueNoteBudget(ch).blocking, ch.id).toEqual(ch === P4 ? ['p4_deploy'] : []);
  });

  it('the tips are exactly these, and P1 has two', () => {
    expect(prologueNoteBudget(P1).tips).toEqual(['battle_triangle', 'p1_weapon_uses']);
    expect(prologueNoteBudget(P2).tips).toEqual([
      'p2_veteran_kills',
      'battle_doubling',
      'p2_lances_beat_swords',
      'battle_danger_zone',
      'p2_village_visit',
    ]);
    expect(prologueNoteBudget(P3).tips).toEqual([
      'p3_heal',
      'p3_fragile', // Sera, or Tamsin
      'p3_fragile',
      'p3_plan_cancel',
      'p3_range',
      'p3_aura',
      'p3_rewind',
    ]);
    expect(prologueNoteBudget(P4).tips).toEqual(['p4_throne']);
  });

  it('every tip a chapter or the deploy screen names has copy, and no copy is orphaned', () => {
    const named = new Set(
      data.prologue.chapters.flatMap((ch) => {
        const b = prologueNoteBudget(ch);
        return [...b.blocking, ...b.tips];
      }),
    );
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
    play({ type: 'turnStart', phase: 'player', turn: 2, hurt: true });
    expect(said).toEqual(['p1_select_edric', 'p1_move_to_fort', 'battle_triangle']);
    said.length = 0;
    play({ type: 'victory' });
    expect(said).toEqual(['p1_weapon_uses', 'p1_gaspar_arrives']);
  });
});

describe('a tip fires only in its situation', () => {
  it('P2: Gaspar selected, his forecast on the Archer, Danger on turn 2, a village stood on', () => {
    expect(tips(P2, { type: 'unitSelected', unit: 'Gaspar', turn: 1 })).toEqual(['p2_veteran_kills']); // prettier-ignore
    expect(tips(P2, { type: 'forecastOpened', unit: 'Gaspar', target: 'a', nth: 1, concepts: ['noCounter'] }, {}, true)).toEqual(['battle_doubling']); // prettier-ignore
    expect(tips(P2, { type: 'turnStart', phase: 'player', turn: 1 })).toEqual([]);
    expect(tips(P2, { type: 'turnStart', phase: 'player', turn: 2 })).toEqual(['battle_danger_zone']); // prettier-ignore
    expect(tips(P2, { type: 'afterMove', unit: 'Edric', terrain: 'Plain', dangerFrom: [] })).toEqual([]); // prettier-ignore
    expect(tips(P2, { type: 'afterMove', unit: 'Edric', terrain: 'Village', dangerFrom: [] })).toEqual(['p2_village_visit']); // prettier-ignore
  });

  it('P3: the heal with someone hurt, range from 2 tiles, the rewind only after a wound', () => {
    expect(tips(P3, { type: 'battleStart' })).toEqual([]);
    expect(tips(P3, { type: 'unitSelected', unit: 'Sera', hurt: false })).toEqual([]);
    expect(tips(P3, { type: 'unitSelected', unit: 'Sera', hurt: true })).toEqual(['p3_heal']);
    expect(tips(P3, { type: 'afterMove', unit: 'Sera', dangerFrom: [], inRange: true, foeDistances: [2], besideAlly: false }, {}, true)).toEqual(['p3_range']); // prettier-ignore
    expect(tips(P3, { type: 'turnStart', phase: 'player', turn: 2, hurt: false })).toEqual([]);
    expect(tips(P3, { type: 'turnStart', phase: 'player', turn: 2, hurt: true })).toEqual(['p3_rewind']); // prettier-ignore
  });

  it('P4: nothing at the start but the goal; the throne only while Varro holds it', () => {
    expect(P4.deploy.note).toBe('p4_deploy');
    expect(tips(P4, { type: 'battleStart' })).toEqual([]);
    expect(tips(P4, { type: 'forecastOpened', unit: 'Edric', target: 'v', targetTerrain: 'Plain' }, {}, true)).toEqual([]); // prettier-ignore
    expect(tips(P4, { type: 'forecastOpened', unit: 'Edric', target: 'v', targetTerrain: 'Throne' }, {}, true)).toEqual(['p4_throne']); // prettier-ignore
  });
});

describe('what the prologue leaves unsaid is taught in Act 1, where it matters', () => {
  it('every hint a tip or a practised lesson stands in for has an Act 1 teacher', () => {
    const teachers = {
      battle_danger_zone: 'scenes/BattleScene.js',
      battle_deploy: null, // no in-run note: the deploy screen says it
      battle_doubling: null, // no in-run note: the forecast reads ×2
      battle_forecast: 'scenes/BattleScene.js',
      battle_no_counter: 'ui/forecastDisplay.js',
      battle_par: 'scenes/BattleScene.js',
      battle_seize: 'scenes/BattleScene.js',
      battle_triangle: 'ui/forecastDisplay.js',
      battle_village: 'ui/VillageController.js',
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
    expect(src('ui/MobileBattleHUD.js')).toContain("'battle_consumable_supply'");
    expect(src('ui/forecastDisplay.js')).toContain("id: 'battle_counter_risk'");
    expect(src('engine/Guidance.js')).toMatch(/guide_armor[\s\S]*Magic hits RES/);
  });
});
