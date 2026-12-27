import { knowsSkill, learnSkill } from './UnitManager.js';

export function teachScrollBlock(run, unit, scroll, skills) {
  if (!run?.roster?.includes(unit)) return 'Unit is no longer in the roster.';
  if (!run.scrolls?.includes(scroll)) return 'Scroll is no longer available.';
  if (scroll.teachesWeaponArtId || !skills.some((s) => s.id === scroll.skillId))
    return 'Choose a skill scroll.';
  if (knowsSkill(unit, scroll.skillId)) return 'Already known.';
  // Every slot full: the skill is learned onto the bench (SkillLoadout).
  return '';
}
export function teachRosterScroll(run, unit, scroll, skills) {
  const reason = teachScrollBlock(run, unit, scroll, skills);
  if (reason) return { ok: false, reason };
  const result = learnSkill(unit, scroll.skillId);
  if (!result.learned && !result.benched)
    return {
      ok: false,
      reason: result.reason === 'already_known' ? 'Already known.' : 'Skill slots full.',
    };
  run.scrolls.splice(run.scrolls.indexOf(scroll), 1);
  return { ok: true, benched: result.benched === true };
}
