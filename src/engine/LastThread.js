// LastThread.js — what a Black Sun run keeps toward its last battle (data/lastThread.json;
// docs/specs/last-thread.md). Pure: no Phaser, no randomness.
//
// Three things live here, each a plain rule the scene and the headless harness share:
//   - whether this run can take that road at all (`lastThreadOn`), read from the run and the
//     data each time, never stored;
//   - the run's record (`run.lastThread`): what the four captains gave up, who died on a turn
//     that was taken back, what was promised on the Landing, and whether the last door was tied;
//   - what a rewind costs on that rung (`payForRewind`).
//
// The record is made only when there is something to write down, so every other run saves exactly
// what it did. Every number and every line is in the data file; a build without it (or with
// `enabled: false`) has none of this.

import { keepsTruce, TRUCE_REACH } from './Truce.js';
import { isPrologueRun } from './ScriptedBattle.js';
import { unitUidOf } from './UnitIdentity.js';
import { setUnitHP } from './UnitHealth.js';

/** What a save remembers of it, in meta's milestones. */
export const LAST_THREAD_MILESTONES = Object.freeze({
  named: 'lastThread:named',
  lostNamed: 'lastThread:lostNamed',
  done: 'lastThread:done',
});

const RECORD_VERSION = 1;
const KEEPSAKE_ACTS = Object.freeze(['act1', 'act2', 'act3', 'act4']);
/** More undone deaths than any run has: a hand-edited save cannot grow the record for ever. */
const MAX_UNDONE = 200;
const SEER = 'Sera';

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const wholeNumber = (v, least = 0) => Math.max(least, Math.trunc(Number(v) || 0));

/** data/lastThread.json while it is switched on, or null. */
export function lastThreadConfig(gameData) {
  const config = gameData?.lastThread;
  return isRecord(config) && config.enabled === true ? config : null;
}

/** The switches (data `rules`), each with the value the feature has when the key is missing. */
export function lastThreadRules(gameData) {
  const rules = lastThreadConfig(gameData)?.rules || {};
  const copies = rules.copies || {};
  const reward = rules.reward || {};
  const payout = (row) => ({ valor: wholeNumber(row?.valor), supply: wholeNumber(row?.supply) });
  return {
    // Its two bars in HP, where an unchanged Black Sun run gives the Entity `plainHP`: a run that
    // gives it more (a Knot) lengthens both by as much.
    firstBar: wholeNumber(rules.firstBar ?? 63, 1),
    secondBar: wholeNumber(rules.secondBar ?? 150, 1),
    plainHP: wholeNumber(rules.plainHP ?? 150, 1),
    copies: {
      max: wholeNumber(copies.max ?? 4),
      hp: Math.min(1, Math.max(0.1, Number(copies.hp) || 0.7)),
    },
    spawns: Object.fromEntries(
      Object.entries(rules.spawns || {}).map(([name, n]) => [name, Math.min(4, wholeNumber(n))]),
    ),
    rewindCost: ['current', 'max', 'none'].includes(rules.rewindCost)
      ? rules.rewindCost
      : 'current',
    threads: wholeNumber(rules.threads ?? 4),
    visionsBack: wholeNumber(rules.visionsBack ?? 2),
    reward: { first: payout(reward.first), again: payout(reward.again) },
  };
}

const startingPair = (run) => {
  const names = run?.getStartingLordNames?.();
  return Array.isArray(names) ? names : [];
};

/** A rung the road is on, on an ordinary run (the seer may or may not be in the army). */
export function onLastThreadRung(run, gameData = run?.gameData) {
  const config = lastThreadConfig(gameData);
  if (!config || !run || isPrologueRun(run)) return false;
  return (config.difficulties || []).includes(run.difficultyId);
}

/**
 * Can this run take the road? The rung, the pair it was written for (`lords`, in either order),
 * and the seer still alive in the army.
 */
export function lastThreadOn(run, gameData = run?.gameData) {
  if (!onLastThreadRung(run, gameData)) return false;
  const pair = startingPair(run);
  const wanted = lastThreadConfig(gameData).lords || [];
  if (!wanted.every((name) => pair.includes(name))) return false;
  return Boolean(seerOf(run));
}

/** The seer in the army, or null (she fell, or never marched). */
export function seerOf(run) {
  return (Array.isArray(run?.roster) ? run.roster : []).find(
    (unit) => unit?.isLord === true && unit.name === SEER,
  );
}

// ── The record ──────────────────────────────────────────────────────────────

/** How a run was won with every name: a save's first time, or not. */
const WON = Object.freeze(['first', 'again']);
const emptyRecord = () => ({
  v: RECORD_VERSION,
  keepsakes: [],
  undone: [],
  promised: null,
  named: false,
  tied: false,
  given: false,
  won: null,
});

/** The run's record to read (a run without one reads as empty; never write to what this returns). */
export function lastThreadRecord(run) {
  return isRecord(run?.lastThread) ? run.lastThread : emptyRecord();
}

/** The run's record to write to, made on the first call. */
export function writableLastThreadRecord(run) {
  if (!isRecord(run.lastThread)) run.lastThread = emptyRecord();
  return run.lastThread;
}

/** A saved record, cleaned; null when the save holds none (or nothing worth keeping). */
export function sanitizeLastThread(raw) {
  if (!isRecord(raw)) return null;
  const undone = (Array.isArray(raw.undone) ? raw.undone : [])
    .filter((entry) => isRecord(entry) && typeof entry.uid === 'string' && entry.uid)
    .slice(-MAX_UNDONE)
    .map((entry) => ({
      uid: entry.uid,
      name: typeof entry.name === 'string' ? entry.name : '',
      battle: Number.isFinite(entry.battle) ? entry.battle : null,
    }));
  return {
    v: RECORD_VERSION,
    keepsakes: KEEPSAKE_ACTS.filter(
      (act) => Array.isArray(raw.keepsakes) && raw.keepsakes.includes(act),
    ),
    undone,
    promised: typeof raw.promised === 'boolean' ? raw.promised : null,
    named: raw.named === true,
    tied: raw.tied === true,
    given: raw.given === true,
    won: WON.includes(raw.won) ? raw.won : null,
  };
}

// ── What the whole of it is worth ───────────────────────────────────────────

/** The last battle has been won with every name: written down with the win, before it is saved. */
export function recordWholeWin(run, meta) {
  const before = meta?.hasMilestone?.(LAST_THREAD_MILESTONES.done) === true;
  writableLastThreadRecord(run).won = before ? 'again' : 'first';
}

/** Was this run won that way? */
export const wonWhole = (run) => Boolean(lastThreadRecord(run).won);

/**
 * What it pays on top of the run's own: the same sum on every rung and contract.
 * @returns {{ valor: number, supply: number } | null}
 */
export function wholeWinReward(run, gameData = run?.gameData) {
  const { won } = lastThreadRecord(run);
  const pay = won ? lastThreadRules(gameData).reward?.[won] : null;
  const whole = (n) => Math.max(0, Math.trunc(Number(n) || 0));
  return pay ? { valor: whole(pay.valor), supply: whole(pay.supply) } : null;
}

// ── The captains' keepsakes ─────────────────────────────────────────────────

/** The keepsakes this run holds, in act order: [{ act, id, name, text }]. */
export function keepsakesOf(run, gameData = run?.gameData) {
  const held = lastThreadRecord(run).keepsakes;
  const catalog = lastThreadConfig(gameData)?.keepsakes || {};
  return KEEPSAKE_ACTS.filter((act) => held.includes(act) && catalog[act]).map((act) => ({
    act,
    id: catalog[act].id,
    name: catalog[act].name,
    text: catalog[act].text,
  }));
}

export function holdsEveryKeepsake(run, gameData = run?.gameData) {
  const catalog = lastThreadConfig(gameData)?.keepsakes || {};
  const acts = KEEPSAKE_ACTS.filter((act) => catalog[act]);
  return acts.length > 0 && keepsakesOf(run, gameData).length === acts.length;
}

/**
 * The act's keepsake, for a won marked stop (`params.lieutenantMark`).
 * @returns {object|null} the keepsake given now; null when there is none or it is held already
 */
export function grantKeepsake(run, actId, gameData = run?.gameData) {
  const keepsake = lastThreadConfig(gameData)?.keepsakes?.[actId];
  if (!keepsake || !lastThreadOn(run, gameData)) return null;
  const record = writableLastThreadRecord(run);
  if (record.keepsakes.includes(actId)) return null;
  record.keepsakes = KEEPSAKE_ACTS.filter((act) => act === actId || record.keepsakes.includes(act));
  return { act: actId, ...keepsake };
}

// ── His door ───────────────────────────────────────────────────────────────

/** Is this battle the door below on that rung, with the seer there to speak to him. */
export function isLastThreadGate(run, battleParams, gameData = run?.gameData) {
  return battleParams?.bossRole === 'gate' && lastThreadOn(run, gameData);
}

/**
 * Who `unit` can speak to at the door: the seer, beside him, or near enough to be heard while his
 * guard keeps a truce (Truce.js). Free, and as often as she likes
 * until he is named (`names`: all four keepsakes are in her hands, so this is the time).
 * @returns {{ boss: object, names: boolean } | null}
 */
export function talkAtGate({ run, battleParams, unit, enemyUnits, distance }) {
  if (!isLastThreadGate(run, battleParams) || unit?.isLord !== true || unit.name !== SEER)
    return null;
  const boss = (enemyUnits || []).find((foe) => foe?.isBoss && Number(foe.currentHP) > 0);
  if (!boss || distance(unit, boss) > (keepsTruce(boss) ? TRUCE_REACH : 1)) return null;
  return { boss, names: holdsEveryKeepsake(run) };
}

// ── Deaths that were taken back ─────────────────────────────────────────────

const ARMY_GROUPS = ['playerUnits', 'escapedUnits', 'nonDeployedUnits'];
const armyOf = (state, groups = ARMY_GROUPS) =>
  groups.flatMap((group) => (Array.isArray(state?.[group]) ? state[group] : []));

/**
 * Who stands again once `target` is restored: the units its army holds alive that the board as
 * it is now (`standing`, live units) does not.
 * @returns {Array<{ uid: string, name: string }>}
 */
export function undoneDeaths(target, standing) {
  const alive = new Set(
    (standing || [])
      .filter((unit) => Number(unit?.currentHP) > 0)
      .map(unitUidOf)
      .filter(Boolean),
  );
  return armyOf(target, ['playerUnits'])
    .filter((unit) => Number(unit?.currentHP) > 0)
    .map((unit) => ({ uid: unitUidOf(unit), name: unit._taken?.name || unit.name }))
    .filter(({ uid }) => uid && !alive.has(uid));
}

/** Write down the deaths a rewind just undid, in `battle` (the battle's `startedAt`). */
export function recordUndone(run, deaths, battle = null) {
  if (!deaths?.length) return;
  const record = writableLastThreadRecord(run);
  record.undone = [
    ...record.undone,
    ...deaths.map(({ uid, name }) => ({ uid, name, battle })),
  ].slice(-MAX_UNDONE);
}

/** A battle taken back to the route map takes its undone deaths with it (its rewinds are refunded). */
export function forgetUndoneOf(saved, battle) {
  const record = saved?.lastThread;
  if (!isRecord(record) || !Array.isArray(record.undone) || battle == null) return;
  record.undone = record.undone.filter((entry) => entry?.battle !== battle);
  record.given = false;
}

/** Undone deaths by person, most often first: [{ uid, name, times, battles }]. */
export function peopleTakenBack(run) {
  const people = new Map();
  for (const { uid, name, battle } of lastThreadRecord(run).undone) {
    const person = people.get(uid) || { uid, name, times: 0, battles: [] };
    person.times += 1;
    if (name) person.name = name;
    if (battle != null) person.battles.push(battle);
    people.set(uid, person);
  }
  return [...people.values()].sort((a, b) => b.times - a.times);
}

/** The rewinds he hands back at the bell, once a run however often the bell is rung again. */
export function takeBackRewinds(run, gameData = run?.gameData) {
  const record = writableLastThreadRecord(run);
  if (record.given) return 0;
  record.given = true;
  const count = lastThreadRules(gameData).visionsBack;
  run.visionChargesRemaining = wholeNumber(run.visionChargesRemaining) + count;
  return count;
}

// ── What a rewind costs ─────────────────────────────────────────────────────

/** Who pays for a rewind on this rung: the seer while she is in the army, else the second lord. */
export function rewindPayerName(run, gameData = run?.gameData) {
  if (!onLastThreadRung(run, gameData)) return null;
  if (lastThreadRules(gameData).rewindCost === 'none') return null;
  const pair = startingPair(run);
  return pair.includes(SEER) ? SEER : pair[1] || null;
}

const trueName = (unit) => unit?._taken?.name || unit?.name;

/**
 * Take a rewind's price on the state it restores, before that state is saved. The price stays
 * paid whatever moment is gone back to: a unit remembers the rewind count it last paid at
 * (`_rewindsPaid`), so a state from before three rewinds owes three. Never the last HP.
 * @param {object} state - the detached battle state about to be restored
 * @param {{ payer: string|null, mode: string, count: number, entryCount: number }} terms
 *   `count`: rewinds used with this one; `entryCount`: how many the battle began with.
 * @returns {{ uid: string|null, name: string, lost: number } | null}
 */
export function payForRewind(state, { payer, mode, count, entryCount }) {
  if (!payer || mode === 'none') return null;
  const unit = armyOf(state).find(
    (candidate) => trueName(candidate) === payer && Number(candidate.currentHP) > 0,
  );
  if (!unit) return null;
  const since = Math.max(wholeNumber(entryCount), wholeNumber(unit._rewindsPaid));
  const owed = Math.max(0, wholeNumber(count) - since);
  unit._rewindsPaid = wholeNumber(count);
  if (!owed) return null;
  const before = Number(unit.currentHP);
  if (mode === 'max') {
    unit.stats.HP = Math.max(1, (Number(unit.stats?.HP) || 1) - owed);
    setUnitHP(unit, Math.max(1, Math.min(before, unit.stats.HP)), { disturbs: false });
  } else setUnitHP(unit, Math.max(1, before - owed), { disturbs: false });
  return { uid: unitUidOf(unit), name: trueName(unit), lost: before - unit.currentHP };
}

// ── The last door ───────────────────────────────────────────────────────────

/** Can the four corners be tied here and now: he was named, and the rewinds are there. */
export function canTieLastThread(run, gameData = run?.gameData) {
  const held = wholeNumber(run?.visionChargesRemaining);
  return (
    lastThreadOn(run, gameData) &&
    lastThreadRecord(run).named &&
    !lastThreadRecord(run).tied &&
    held >= lastThreadRules(gameData).threads
  );
}

/** Let the four rewinds go and tie the corners. @returns {boolean} */
export function tieLastThread(run, gameData = run?.gameData) {
  if (!canTieLastThread(run, gameData)) return false;
  run.visionChargesRemaining -= lastThreadRules(gameData).threads;
  writableLastThreadRecord(run).tied = true;
  return true;
}

/**
 * The battle that road ends in, as the finale's battle params carry it (RunManager.getBattleParams),
 * or null. The rules are copied in, so a battle keeps the ones it began under.
 */
export function lastBattleParams(run, node, gameData = run?.gameData) {
  if (node?.battleParams?.bossRole !== 'finale' || !lastThreadOn(run, gameData)) return null;
  const record = lastThreadRecord(run);
  if (!record.named || !record.tied) return null;
  const rules = lastThreadRules(gameData);
  return {
    rules,
    people: peopleTakenBack(run)
      .slice(0, rules.copies.max)
      .map(({ uid, name, times }) => ({ uid, name, times })),
  };
}

// ── What earlier runs left ──────────────────────────────────────────────────

const LASTING_RUNGS = Object.freeze(['hard', 'lunatic']);

/** Wins on the two hardest rungs, by this save's own records (at least the one she remembers). */
export function winsThatDidNotLast(runRecords) {
  const wins = (Array.isArray(runRecords) ? runRecords : []).filter((record) =>
    LASTING_RUNGS.includes(record?.difficulty),
  );
  return Math.max(1, wins.length);
}

/** The lords with a length of cloth on the loom: each who came home from one of those wins. */
export function lordsOnTheLoom(runRecords) {
  const names = new Set();
  for (const record of Array.isArray(runRecords) ? runRecords : [])
    if (LASTING_RUNGS.includes(record?.difficulty))
      for (const unit of Array.isArray(record.roster) ? record.roster : [])
        if (unit?.isLord === true && typeof unit.name === 'string') names.add(unit.name);
  return names;
}
