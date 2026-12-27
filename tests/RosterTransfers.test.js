import { describe, it, expect } from 'vitest';
import { teachRosterScroll } from '../src/engine/RosterTransfers.js';
function fixture() {
  const sword = { name: 'Sword', type: 'Sword' };
  const a = { skills: [], inventory: [sword], consumables: [], weapon: sword, proficiencies: [] };
  const b = { skills: [], inventory: [], consumables: [], proficiencies: [] };
  const scroll = { name: 'Wrath scroll', skillId: 'wrath' };
  return {
    a,
    b,
    sword,
    scroll,
    run: { roster: [a, b], scrolls: [scroll] },
    skills: [{ id: 'wrath' }],
  };
}
describe('roster teaching', () => {
  it('teaches once and consumes the team scroll, rejecting stale replay', () => {
    const { a, b, scroll, run, skills } = fixture();
    expect(teachRosterScroll(run, a, scroll, skills).ok).toBe(true);
    expect(a.skills).toEqual(['wrath']);
    expect(run.scrolls).toEqual([]);
    expect(teachRosterScroll(run, b, scroll, skills).ok).toBe(false);
    expect(b.skills).toEqual([]);
  });
  it('keeps the scroll for a skill already known (equipped or benched); full slots bench it', () => {
    const { a, scroll, run, skills } = fixture();
    a.skills = ['wrath'];
    expect(teachRosterScroll(run, a, scroll, skills).ok).toBe(false);
    a.skills = ['a', 'b', 'c', 'd', 'e'];
    a.benchedSkills = ['wrath'];
    expect(teachRosterScroll(run, a, scroll, skills).ok).toBe(false);
    expect(run.scrolls).toEqual([scroll]);
    a.benchedSkills = [];
    expect(teachRosterScroll(run, a, scroll, skills)).toEqual({ ok: true, benched: true });
    expect(a.benchedSkills).toEqual(['wrath']);
    expect(run.scrolls).toEqual([]);
  });
});
