// MetaSaveFields.js: every key of a slot's meta save, and how two copies of it are settled.
//
// A slot's progress can exist twice: on this device and in the cloud, in two tabs, or on both
// sides of the "Choose save version" screen. One copy's economy is always kept whole (the
// currencies, the upgrades, the receipts for what was paid): mixing two would bring back
// currency one of them spent. What only ever grows (unlocks, records, what the save has met)
// is joined, so neither copy's share is lost. META_SAVE_RULES states which is which, once,
// for all three. Pure: raw payloads in, a raw payload out.

import prologueData from '../../data/prologue.json' with { type: 'json' };
import { isDifficultyId } from './DifficultyEngine.js';
import { mergeAchievementStates } from './Achievements.js';
import {
  discoveriesOfMetaSave,
  mergeDiscoveries,
  withDiscoveryKeys,
} from './CompendiumDiscovery.js';
import { lordsMetOfMetaSave, mergeLordNames } from './LordsMet.js';
import { mergeRunRecords } from './RunRecords.js';
import { mergePlacesWalked } from './PlaceRecord.js';
import { mergeProfiles } from './Profiles.js';
import { mergeBestRoads } from './RunRoad.js';
import { mergeSeenDialogueKeys } from '../utils/seenDialogue.js';

export function defaultStoryFlags() {
  return {
    bossSlain: {},
    defeatedBy: {},
    lordFalls: {},
    lastRun: null,
    linesPlayed: [],
    narrativeSeen: {},
    lossStreak: 0,
  };
}

// Barks and flavour pools carried between runs (utils/pickFresh.js bags, compact: line
// keys, not lines), so a lord's quips or a node's flavour walk the whole pool across runs
// before any line repeats. Bounded: one bag per pool key, each no longer than its pool.
const MAX_NARRATIVE_BAGS = 512;
const MAX_BAG_SEEN = 64;
const LINE_KEY_PATTERN = /^l[0-9a-z]+$/;

export function normalizeNarrativeSeen(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, bag] of Object.entries(raw).slice(-MAX_NARRATIVE_BAGS)) {
    if (!key || !bag || typeof bag !== 'object' || !Array.isArray(bag.seen)) continue;
    const seen = [
      ...new Set(bag.seen.filter((k) => typeof k === 'string' && LINE_KEY_PATTERN.test(k))),
    ].slice(-MAX_BAG_SEEN);
    out[key] = { cycle: Math.max(0, Math.floor(Number(bag.cycle) || 0)), seen };
  }
  return out;
}

// Room for the commander's run-start pool and the bosses' rematch exchanges
// (several a run), so neither pushes the other's history out within a few runs.
const MAX_LINES_PLAYED = 256;

/**
 * Pool lines already played on this save (NarrativeDirector line keys), least
 * recent first; later lists are more recent. Bounded, one entry per key.
 */
export function mergeLinesPlayed(...lists) {
  const keys = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const key of list) {
      if (typeof key !== 'string' || !key) continue;
      const existing = keys.indexOf(key);
      if (existing !== -1) keys.splice(existing, 1);
      keys.push(key);
    }
  }
  return keys.slice(-MAX_LINES_PLAYED);
}

function normalizeStoryCountMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [name, value] of Object.entries(raw)) {
    const count = Math.max(0, Math.floor(Number(value) || 0));
    if (count > 0) out[name] = count;
  }
  return out;
}

function normalizeLastRun(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const result = raw.result === 'victory' || raw.result === 'defeat' ? raw.result : null;
  if (!result) return null;
  return {
    result,
    act: typeof raw.act === 'string' ? raw.act : null,
    difficultyId: typeof raw.difficultyId === 'string' ? raw.difficultyId : 'normal',
    defeatedBy: typeof raw.defeatedBy === 'string' ? raw.defeatedBy : null,
    endedAt: Number.isFinite(raw.endedAt) ? raw.endedAt : 0,
    lordsFell: Array.isArray(raw.lordsFell)
      ? [...new Set(raw.lordsFell.filter((name) => typeof name === 'string' && name))]
      : [],
  };
}

export function normalizeStoryFlags(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultStoryFlags();
  return {
    bossSlain: normalizeStoryCountMap(raw.bossSlain),
    defeatedBy: normalizeStoryCountMap(raw.defeatedBy),
    lordFalls: normalizeStoryCountMap(raw.lordFalls),
    lastRun: normalizeLastRun(raw.lastRun),
    linesPlayed: mergeLinesPlayed(raw.linesPlayed),
    narrativeSeen: normalizeNarrativeSeen(raw.narrativeSeen),
    lossStreak: Math.max(0, Math.floor(Number(raw.lossStreak) || 0)),
  };
}

// The prologue on this save (docs/specs/prologue-chapter.md §9): where it stands, whether
// its Home Base grant was paid (the idempotence ledger: paid once across refreshes and
// cloud merges), the chapters won and the lessons practised (§8).
export const PROLOGUE_STATES = Object.freeze(['none', 'in_progress', 'skipped', 'complete']);
const PROLOGUE_STATE_RANK = Object.freeze({ none: 0, in_progress: 1, skipped: 2, complete: 3 });

export function defaultPrologueState() {
  return { state: 'none', grantPaid: false, chaptersCompleted: [], practised: [] };
}

/** A saved list of ids, each once. */
export const idList = (list) =>
  Array.isArray(list) ? [...new Set(list.filter((id) => typeof id === 'string' && id))] : [];

export function normalizePrologueState(raw) {
  const base = defaultPrologueState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  return {
    state: PROLOGUE_STATES.includes(raw.state) ? raw.state : base.state,
    grantPaid: raw.grantPaid === true,
    chaptersCompleted: idList(raw.chaptersCompleted),
    practised: idList(raw.practised),
  };
}

/**
 * The union of two prologue records: the further state, a paid grant stays paid, the
 * lists unioned. Right only where both records' economies are kept too (the local
 * adopt-merge, `_adoptForeignDiskStateIfNewer`, takes each currency and upgrade at
 * its max, so a paid copy's grant is still in the result and paying again would pay
 * twice). A merge that keeps one payload's economy whole reads
 * `reconcilePickedPrologue` instead.
 */
export function mergePrologueState(a, b) {
  const x = normalizePrologueState(a);
  const y = normalizePrologueState(b);
  return {
    state: PROLOGUE_STATE_RANK[y.state] > PROLOGUE_STATE_RANK[x.state] ? y.state : x.state,
    grantPaid: x.grantPaid || y.grantPaid,
    chaptersCompleted: idList([...x.chaptersCompleted, ...y.chaptersCompleted]),
    practised: idList([...x.practised, ...y.practised]),
  };
}

/** The prologue's Home Base grant (prologue.json `grant`) as whole, non-negative amounts. */
export function prologueGrantAmounts(grant) {
  return {
    valor: Math.max(0, Math.floor(Number(grant?.valor) || 0)),
    supply: Math.max(0, Math.floor(Number(grant?.supply) || 0)),
  };
}

const currencyOf = (payload, key) =>
  Math.max(0, Math.floor(Number(payload?.[key] ?? payload?.totalRenown) || 0));

/**
 * The prologue record of a meta payload picked whole by `savedAt` (the cloud fetch's
 * merge, CloudSync.applyMetaSlots), where the picked payload (`winner`) keeps its
 * currencies and upgrades and the other copy's are dropped.
 *
 * The grant's receipt (`grantPaid`) travels with the economy that holds its effect, so
 * it comes from the winner alone; the state, the chapters and the lessons union freely.
 * A union that reaches 'complete' while the winner never paid (the other copy finished
 * the prologue; its grant was dropped with its economy) is repaired once: the grant is
 * added to the winner's currencies and the receipt set, because that grant was never in
 * the winner's snapshot. Never by taking the larger balance (that restores spent
 * currency). The result is idempotent: merged again with either copy, the winner is
 * paid and nothing is added.
 *
 * Only a winner that has taken part in the prologue (state past 'none') vouches for its
 * receipt. A payload with no record, or 'none', may have been saved by a client from
 * before the prologue, which drops the record and keeps the currencies (a grant it
 * fetched included), so its receipt is unknown: the other copy's is kept, as a union,
 * and nothing is added.
 * @param {object|null} winner - the meta payload whose economy is kept
 * @param {object|null} loser - the other copy
 * @param {{ valor?: number, supply?: number }} grant - prologue.json `grant`
 * @returns {{ prologue: object, economy: { totalValor: number, totalSupply: number } | null }}
 *   `economy`: the winner's repaired currencies, or null when nothing was added
 */
export function reconcilePickedPrologue(winner, loser, grant) {
  const merged = mergePrologueState(winner?.prologue, loser?.prologue);
  const own = normalizePrologueState(winner?.prologue);
  if (own.state === 'none') return { prologue: merged, economy: null };
  const paid = own.grantPaid;
  if (merged.state !== 'complete' || paid)
    return { prologue: { ...merged, grantPaid: paid }, economy: null };
  const amounts = prologueGrantAmounts(grant);
  return {
    prologue: { ...merged, grantPaid: true },
    economy: {
      totalValor: currencyOf(winner, 'totalValor') + amounts.valor,
      totalSupply: currencyOf(winner, 'totalSupply') + amounts.supply,
    },
  };
}

const MAX_SETTLED_RUN_IDS = 50;

/** Union of settled run ids, newest last, bounded so meta cannot grow forever. */
export function mergeSettledRunIds(...lists) {
  const ids = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const id of list) {
      if (typeof id !== 'string' || !id) continue;
      const existing = ids.indexOf(id);
      if (existing !== -1) ids.splice(existing, 1);
      ids.push(id);
    }
  }
  return ids.slice(-MAX_SETTLED_RUN_IDS);
}

/** Deed ids as a sorted, de-duplicated list (unions any number of lists). */
export function mergeDeedIds(...lists) {
  const ids = new Set();
  for (const list of lists)
    for (const id of Array.isArray(list) ? list : [])
      if (typeof id === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(id)) ids.add(id);
  return [...ids].sort();
}

const count = (value) => Math.max(0, Math.floor(Number(value) || 0));

/** Runs started, never below the runs finished (saves from before the counter lack it). */
const startedOf = (payload) => Math.max(count(payload?.runsStarted), count(payload?.runsCompleted));

/**
 * Two story memories as one. Counters are monotonic, so a per-name max can only over-remember.
 * The last run and its loss streak come from whichever copy ended a run later; lines and bags
 * the other copy has walked are kept, the kept copy's being the more recent.
 */
function mergeStoryFlags(keptRaw, otherRaw) {
  const kept = normalizeStoryFlags(keptRaw);
  const other = normalizeStoryFlags(otherRaw);
  const maxCounts = (key) => {
    const counts = { ...kept[key] };
    for (const [name, n] of Object.entries(other[key]))
      counts[name] = Math.max(counts[name] || 0, n);
    return counts;
  };
  const later = (other.lastRun?.endedAt ?? -1) > (kept.lastRun?.endedAt ?? -1) ? other : kept;
  const newBags = Object.entries(other.narrativeSeen).filter(
    ([key]) => !Object.hasOwn(kept.narrativeSeen, key),
  );
  return {
    bossSlain: maxCounts('bossSlain'),
    defeatedBy: maxCounts('defeatedBy'),
    lordFalls: maxCounts('lordFalls'),
    lastRun: later.lastRun,
    linesPlayed: mergeLinesPlayed(other.linesPlayed, kept.linesPlayed),
    narrativeSeen: normalizeNarrativeSeen({
      ...Object.fromEntries(newBags),
      ...kept.narrativeSeen,
    }),
    lossStreak: later.lossStreak,
  };
}

/** The economy and what travels with it: the kept copy's value, as it is. */
const KEPT = null;

/**
 * Every top-level key this build writes in a meta save (MetaProgressionManager `_save`), and
 * how it is settled between the copy that is kept and the other: KEPT, or a function of the
 * two payloads, asked only when one of them has the key. A new key goes here; one that only
 * ever grows needs a function, or the other copy's share of it is lost.
 */
const META_SAVE_RULES = Object.freeze({
  balanceRevision: KEPT,
  solRefundBasis: KEPT,
  totalValor: KEPT,
  totalSupply: KEPT,
  // The upgrades are the economy's; the Compendium's discoveries ride in the same map.
  purchasedUpgrades: (kept, other) =>
    withDiscoveryKeys(
      kept.purchasedUpgrades,
      mergeDiscoveries(discoveriesOfMetaSave(kept), discoveriesOfMetaSave(other)),
    ),
  retiredUpgradeRefunds: KEPT,
  legacyTierCosts: KEPT,
  runsCompleted: (kept, other) => Math.max(count(kept.runsCompleted), count(other.runsCompleted)),
  runsStarted: (kept, other) => Math.max(startedOf(kept), startedOf(other)),
  lastDifficulty: (kept, other) =>
    isDifficultyId(kept.lastDifficulty) ? kept.lastDifficulty : other.lastDifficulty,
  skillAssignments: KEPT,
  lordSelection: KEPT,
  milestones: (kept, other) => [
    ...new Set([...idList(kept.milestones), ...idList(other.milestones)]),
  ],
  storyFlags: (kept, other) => mergeStoryFlags(kept.storyFlags, other.storyFlags),
  runRecords: (kept, other) => mergeRunRecords(kept.runRecords || [], other.runRecords || []),
  settledRunIds: KEPT, // receipts of the payouts the kept currencies hold
  seenDialogueKeys: (kept, other) =>
    mergeSeenDialogueKeys(other.seenDialogueKeys || [], kept.seenDialogueKeys || []),
  deedsEarned: (kept, other) => mergeDeedIds(kept.deedsEarned, other.deedsEarned),
  lordsMet: (kept, other) => mergeLordNames(lordsMetOfMetaSave(kept), lordsMetOfMetaSave(other)),
  hintState: (kept, other) =>
    count(other.hintState?.updatedAt) > count(kept.hintState?.updatedAt)
      ? other.hintState
      : kept.hintState,
  // The state and lists; the grant's receipt follows the economy (settleMetaCopies).
  prologue: (kept, other) => mergePrologueState(kept.prologue, other.prologue),
  // The newer write whole; the other's only when a build from before NG+ dropped it.
  ngPlus: (kept, other) => kept.ngPlus ?? other.ngPlus,
  achievements: (kept, other) => mergeAchievementStates(kept.achievements, other.achievements),
  ngPlusInnateGrowths: (kept, other) => kept.ngPlusInnateGrowths ?? other.ngPlusInnateGrowths,
  // The furthest a run got on each rung (RunRoad.js).
  bestRoads: (kept, other) => mergeBestRoads(kept.bestRoads, other.bestRoads),
  // The named places walked, and which of the army's words there were said (PlaceRecord.js).
  placesWalked: (kept, other) => mergePlacesWalked(kept.placesWalked, other.placesWalked),
  // The Compendium's pages with blanks: met, answered, talked to (Profiles.js).
  profiles: (kept, other) => mergeProfiles(kept.profiles, other.profiles),
  lordOutfitsWorn: KEPT, // a choice among the kept copy's owned outfits
  savedAt: KEPT,
});

export const META_SAVE_FIELDS = Object.freeze(Object.keys(META_SAVE_RULES));

/** `totalRenown` is the pre-split currency: read once, no longer written. */
const KNOWN_META_KEYS = new Set([...META_SAVE_FIELDS, 'totalRenown']);

/**
 * The keys of a meta payload this build does not know. They came from a newer build: they are
 * kept as found and written back unchanged, so an older client playing the slot (an app build
 * behind the web, a rollback) never strips them, and the cloud copy it pushes carries them to
 * the device that wrote them.
 */
export function unknownMetaFields(saved) {
  const unknown = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return unknown;
  for (const [key, value] of Object.entries(saved))
    if (!KNOWN_META_KEYS.has(key)) unknown[key] = value;
  return unknown;
}

/**
 * One payload out of two copies of a slot's meta: `kept`'s economy whole, and every fact
 * either copy holds. `savedAt` stays the kept copy's; a caller that writes the result as a new
 * save stamps it.
 * @param {object} kept - the copy whose economy is kept (the newer save, or the player's pick)
 * @param {object|null} other - the other copy
 * @returns {{ meta: object, granted: boolean }} `granted`: the other copy finished the
 *   prologue, so its Home Base grant was added to the kept currencies (reconcilePickedPrologue)
 */
export function settleMetaCopies(kept, other) {
  const rest = other && typeof other === 'object' && !Array.isArray(other) ? other : {};
  const meta = { ...unknownMetaFields(rest), ...kept };
  for (const [key, settle] of Object.entries(META_SAVE_RULES))
    if (settle && (kept[key] ?? rest[key] ?? null) !== null) meta[key] = settle(kept, rest);
  if (!meta.prologue) return { meta, granted: false };
  const { prologue, economy } = reconcilePickedPrologue(kept, rest, prologueData.grant);
  return { meta: { ...meta, prologue, ...economy }, granted: economy !== null };
}
