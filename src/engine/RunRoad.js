import { DIFFICULTY_IDS, difficultyVictoryMilestone } from './DifficultyEngine.js';

// RunRoad — how far along its road a run got, and the furthest a save has got on each rung
// (pure). A place on the road is one number: the acts behind the army plus the share of the
// act it was in (2.4 is Act III, four tenths of the way to its boss), so two runs on one rung
// compare. A won run's place is its number of acts. The save's best is the meta key
// `bestRoads` (`{ normal: 2.4 }`), written by the run's payout (RunManager's `pay`); the
// run-end screen draws both (ui/runRoadModel.js).

const PLACES = 1000;
const MAX_ACTS = 9;
const round = (n) => Math.round(n * PLACES) / PLACES;
const whole = (n) => Math.max(0, Math.trunc(Number(n)) || 0);

/** The acts of the run's own road (a run keeps the list it started with). */
export const roadActs = (run) =>
  Array.isArray(run?.actSequence) && run.actSequence.length ? run.actSequence : ['act1'];

/**
 * Where the run ended. A fall is in the battle it was lost in (`defeatContext.nodeId`), half a
 * row short of that row; a run given up on the way stands at the last node it reached.
 */
export function roadPlaceOf(run, result) {
  const acts = roadActs(run).length;
  if (result === 'victory') return acts;
  const act = Math.min(acts - 1, whole(run?.actIndex));
  const nodes = Array.isArray(run?.nodeMap?.nodes) ? run.nodeMap.nodes : [];
  const rowOf = (id) => {
    const node = id ? nodes.find((n) => n?.id === id) : null;
    return node ? whole(node.row) : null;
  };
  const rows = nodes.reduce((most, n) => Math.max(most, whole(n?.row) + 1), 1);
  const fell = rowOf(run?.defeatContext?.nodeId);
  const reached = rowOf(run?.currentNodeId);
  const walked = fell != null ? fell + 0.5 : reached != null ? reached + 1 : 0;
  // Never the next act's gate: that is only passed by walking on into the act.
  return round(act + Math.min(walked / rows, 0.99));
}

const cleanPlace = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? round(Math.min(n, MAX_ACTS)) : 0;
};

/** The saved bests: known rungs, sane places. */
export function normalizeBestRoads(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const id of DIFFICULTY_IDS) {
    const place = cleanPlace(raw[id]);
    if (place) out[id] = place;
  }
  return out;
}

/** Two copies of a save's bests: the further on each rung. */
export function mergeBestRoads(a, b) {
  const out = normalizeBestRoads(a);
  for (const [id, place] of Object.entries(normalizeBestRoads(b)))
    out[id] = Math.max(out[id] || 0, place);
  return out;
}

/**
 * The furthest this save has got on a rung, 0 when it has nothing to say. Saves from before
 * `bestRoads` are read from what they do hold: that rung's won runs, its victory milestone,
 * where the last run on it fell, and, on First Light, the acts ever cleared (every slot starts
 * there). Those give whole acts only.
 */
export function bestRoadOf(meta, rung, acts = MAX_ACTS) {
  let best = cleanPlace(meta?.bestRoads?.[rung]);
  const at = (place) => {
    best = Math.max(best, Math.min(acts, place));
  };
  for (const record of Array.isArray(meta?.runRecords) ? meta.runRecords : [])
    if (record?.difficulty === rung) at(whole(record.actsCleared));
  const has = (id) => meta?.milestones?.has?.(id) === true;
  const won = rung === 'normal' ? 'beatGame' : difficultyVictoryMilestone(rung);
  if (won && has(won)) at(acts);
  if (rung === 'normal') for (const n of [1, 2, 3]) if (has(`beatAct${n}`)) at(n);
  const last = meta?.storyFlags?.lastRun;
  if (last?.difficultyId === rung) {
    const act = /^act(\d)$/.exec(last.act || '');
    if (act) at(Number(act[1]) - 1);
  }
  return Math.min(acts, best);
}

/**
 * A finished run's record for its summary, `{ at, best }`: its place, and the best before it;
 * the save then keeps the further. An act cleared is a milestone the moment it happens, so a
 * best that is only read from those, and that this run passed too, may be this run's own: it
 * is left unsaid.
 */
export function settleRoad(meta, run, result) {
  const at = roadPlaceOf(run, result);
  const rung = run?.difficultyId || 'normal';
  const kept = cleanPlace(meta?.bestRoads?.[rung]);
  const known = bestRoadOf(meta, rung, roadActs(run).length);
  const best = known > at ? known : Math.min(known, kept);
  meta?.recordRoad?.(rung, at);
  return { at, best };
}

/** The defeat a suspended battle recorded (its fatal checkpoint), for a fall settled from the slot screen. */
export function savedFallContext(flag) {
  const checkpoint = flag?.checkpoint;
  const boss = (flag?.isBoss === true && checkpoint?.bossName) || null;
  return {
    defeatedBy: boss || checkpoint?.commanderKillerName || null,
    wasBoss: Boolean(boss),
    nodeId: flag?.nodeId,
  };
}

/** How a run was lost, as saved (`defeatContext`); null for a run given up. */
export function sanitizeDefeatContext(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    defeatedBy: typeof raw.defeatedBy === 'string' ? raw.defeatedBy : null,
    wasBoss: raw.wasBoss === true,
    ...(typeof raw.nodeId === 'string' && raw.nodeId ? { nodeId: raw.nodeId } : {}),
  };
}
