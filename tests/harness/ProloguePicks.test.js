// The prologue's two reward picks (docs/specs/prologue-chapter.md §6 P1, P2): a sword after P1,
// then a scroll after P2 (a skill or a weapon art) that the roster lesson has him use. Whatever the player takes, a
// careless one still gets through the chapters it is used in. Each pick is claimed the way the
// reward screen claims it (LootRewardCommands.applyRewardFor).
import { afterEach, describe, expect, it } from 'vitest';
import { restoreMathRandom } from '../../sim/lib/SeededRNG.js';
import { applyRewardFor } from '../../src/engine/LootRewardCommands.js';
import { bindRosterArt } from '../../src/engine/RosterArtCommands.js';
import { teachRosterScroll } from '../../src/engine/RosterTransfers.js';
import { buildPrologueLootChoices } from '../../src/engine/Prologue.js';
import { refillBattleUses } from '../../src/engine/WeaponUses.js';
import * as P2 from './prologueP2Policies.js';
import * as P3 from './prologueP3Policies.js';
import * as P4 from './prologueP4Policies.js';

const SEEDS = 100;
const chapterOf = (id) => P2.prologue.chapters.find((c) => c.id === id);
const picksOf = (id) => buildPrologueLootChoices(chapterOf(id).loot, P2.data, { rng: () => 0.5 });
const SWORDS = picksOf('p1_banner_at_dawn');
const LESSONS = picksOf('p2_old_hands');
const edricOf = (units) => units.find((u) => u.name === 'Edric');

/** Claim `choice` for an army, as the reward screen does, and use a scroll as the Roster does. */
function claim(units, choice) {
  const run = { roster: units, scrolls: [], convoy: [], canAddToConvoy: () => true };
  expect(applyRewardFor(run, choice)).toMatchObject({ ok: true });
  const [scroll] = run.scrolls;
  if (scroll) {
    const edric = edricOf(units);
    const used = scroll.teachesWeaponArtId
      ? bindRosterArt(run, edric, edric.weapon, scroll, P2.data.weaponArts.arts)
      : teachRosterScroll(run, edric, scroll, P2.data.skills);
    expect(used).toMatchObject({ ok: true });
  }
  return units;
}

afterEach(() => restoreMathRandom());

/** The careless P2 with `sword` in hand: its wins, and the two survivors of each. */
async function p2With(sword) {
  const ends = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const battle = P2.startP2(seed, { adjust: (roster) => claim(roster, sword) });
    expect(edricOf(battle.playerUnits).weapon.name).toBe(sword.item.name);
    await P2.play(battle, P2.naive);
    if (P2.bothStand(battle)) {
      const units = ['Edric', 'Gaspar'].map((name) => structuredClone(P2.unit(battle, name)));
      for (const u of units) for (const w of u.inventory) refillBattleUses(w);
      ends.push(units);
    }
  }
  return ends;
}

describe.each(SWORDS.map((c) => [c.item.name, c]))('after P1, %s', (name, sword) => {
  it('carries a careless player through P2, and P3 with every lesson, hurt as P2 left them', async () => {
    const ends = await p2With(sword);
    expect(ends.length).toBeGreaterThanOrEqual(SEEDS * 0.98);
    for (const lesson of LESSONS) {
      // Through the Market: nobody is healed between the two battles.
      const rosters = ends.map((units) => claim(P3.enteringRoster(units), lesson));
      expect(edricOf(rosters[0]).weapon.name).toBe(name);
      const t = await P3.tally(P3.naive, rosters, { seeds: SEEDS });
      P3.report(`${name}, ${lesson.item.name}, Market`, t);
      expect(t.wins, lesson.item.name).toBeGreaterThanOrEqual(t.total * 0.95);
    }
  }, 300000);

  it('and holds P4 played as intended, with every lesson', async () => {
    const ends = await P4.p3EndStates();
    for (const lesson of LESSONS) {
      const rosters = ends.map((units) => {
        const army = P4.afterWatchtower(units);
        return claim(claim(army, sword), lesson);
      });
      const t = await P4.tally(P4.intended, rosters, { seeds: 60, deploy: P4.WHOLE_ARMY });
      P4.report(`${name}, ${lesson.item.name}`, t);
      expect(t.wins, lesson.item.name).toBeGreaterThanOrEqual(t.total * 0.95);
    }
  }, 300000);
});

describe('what each pick gives is his in the next battle', () => {
  const edricWith = (lesson) => edricOf(claim(P3.startP3(1).playerUnits, lesson));
  const [guard, onslaught, grimStroke] = LESSONS;

  it('Guard and Onslaught are known, and the art is on the sword in his hand', () => {
    expect(edricWith(guard).skills).toContain('guard');
    expect(edricWith(onslaught).skills).toContain('death_blow');
    expect(edricWith(grimStroke).weapon.weaponArtIds).toEqual(['sword_wrath_strike']);
  });
});
