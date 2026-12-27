// ClosedContent — finished content no run can reach yet, and what keeps it out of sight (pure).
//
// The Bard is closed as a promotion (an owner decision, 2026-12-27: it has never been tuned in
// play), and Dawn Dance, which only the Bard learns, with it. A player can meet neither, so no
// menu may promise them: the Compendium, Help and the achievements all ask here. To open the
// Bard, empty these lists: every one of those pages follows.

const CLOSED_CLASSES = new Set(['Bard']);
/** Skills only a closed class learns. */
const CLOSED_SKILLS = new Set(['goddess_dance']);
/** Achievements only a closed skill can earn. */
const CLOSED_ACHIEVEMENTS = new Set(['encore']);

export const isClassClosed = (name) => CLOSED_CLASSES.has(name);
export const isSkillClosed = (id) => CLOSED_SKILLS.has(id);
export const isAchievementClosed = (id) => CLOSED_ACHIEVEMENTS.has(id);
