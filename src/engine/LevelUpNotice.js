// LevelUpNotice — levels already given and saved whose cards the player has not read to the end
// (`run.levelUpNotice`): a battle reward's Team XP, an arena bout's, or those of a battle won on
// the enemy's turn. The levels themselves are safe in the roster; what would be lost with an
// unread card is its news and its Branching Threads reroll. So it is saved with the levels,
// opens again after a failed save, a crash or a reload, and goes once it has been read.
//
// A field of its own, never a pending battle reward kept open: an older client would let that
// reward be claimed again. One that does not know this field only forgets the notice.
import { levelUpGainTable, levelUpLabel } from './LevelUpReroll.js';
import { unitIdentityKey } from './UnitIdentity.js';
import { teamXpGains } from './TeamXp.js';

export const LEVEL_UP_NOTICE_KINDS = Object.freeze(['team', 'level']);

const idList = (list) => (Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []);

/** The parts of a level-up record a reroll reads. `gains` is the record's own object. */
const recordOf = (lv, gains = lv.gains) => ({
  newLevel: lv.newLevel,
  gains,
  ...(lv.isExtended === true ? { isExtended: true, extendedLevel: lv.extendedLevel } : {}),
  ...(lv.guard === true ? { guard: true, thinBefore: lv.thinBefore === true } : {}),
});

/** The levels a unit went from and to, by its level-up records (the same for one past the cap). */
export function levelSpan(levelUps) {
  const [first] = levelUps;
  return {
    fromLevel: first.isExtended ? first.newLevel : first.newLevel - 1,
    toLevel: levelUps.at(-1).newLevel,
  };
}

/**
 * Note levels just given, to be saved with them.
 * @param {object} run
 * @param {'team' | 'level'} kind
 * @param {Array<{ unit: object, fromLevel: number, toLevel: number, levelUps: object[],
 *   learned?: string[], blocked?: string[] }>} report  awardTeamXp's; each record's gains stay
 *   shared with it, so a reroll on the open card is saved here too. None: nothing is owed
 */
export function oweLevelUpNotice(run, kind, report) {
  run.levelUpNotice = report.length
    ? {
        v: 1,
        kind,
        entries: report.map((entry) => ({
          unit: unitIdentityKey(entry.unit),
          name: entry.unit.name,
          fromLevel: entry.fromLevel,
          toLevel: entry.toLevel,
          levelUps: entry.levelUps.map((lv) => recordOf(lv)),
          learned: [...(entry.learned || [])],
          blocked: [...(entry.blocked || [])],
        })),
      }
    : null;
}

/** The unread notice with its units (`report` as awardTeamXp's), or null. */
export function owedLevelUpNotice(run) {
  const notice = run?.levelUpNotice;
  if (!notice) return null;
  const roster = run.roster || [];
  const report = notice.entries.flatMap((entry) => {
    const unit =
      roster.find((u) => unitIdentityKey(u) === entry.unit) ||
      roster.find((u) => u?.name === entry.name);
    return unit ? [{ ...entry, unit, gains: teamXpGains(entry.levelUps) }] : [];
  });
  return report.length ? { kind: notice.kind, report } : null;
}

/** It has been read. */
export function clearLevelUpNotice(run) {
  run.levelUpNotice = null;
}

/** The battle's own spoils, or levels still unread: they come before anything else on the map. */
export function rewardsOwed(run) {
  return Boolean(run?.pendingBattleReward || owedLevelUpNotice(run));
}

/** A saved notice, or null when it is missing or malformed. */
export function sanitizeLevelUpNotice(saved) {
  if (saved?.v !== 1 || !LEVEL_UP_NOTICE_KINDS.includes(saved.kind)) return null;
  const entries = (Array.isArray(saved.entries) ? saved.entries : []).flatMap((entry) => {
    if (typeof entry?.name !== 'string') return [];
    const levelUps = (Array.isArray(entry.levelUps) ? entry.levelUps : [])
      .filter(levelUpLabel)
      .map((lv) => recordOf(lv, levelUpGainTable(lv.gains)));
    const learned = idList(entry.learned);
    if (!levelUps.length && !learned.length) return [];
    return [
      {
        unit: typeof entry.unit === 'string' ? entry.unit : null,
        name: entry.name,
        fromLevel: Math.trunc(Number(entry.fromLevel)) || 1,
        toLevel: Math.trunc(Number(entry.toLevel)) || 1,
        levelUps,
        learned,
        blocked: idList(entry.blocked),
      },
    ];
  });
  return entries.length ? { v: 1, kind: saved.kind, entries } : null;
}
