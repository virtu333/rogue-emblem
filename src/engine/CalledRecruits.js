// CalledRecruits.js - remembered names in a run (docs/specs/remembered-names.md): who was called,
// where they are met, what they come back as, and who the run's end can remember.
//
//   run.calledNames = { v: 1, acts: { act1: record, ... }, book: [names] } | null
//
// `acts` holds the people called (RememberedNames.js records), `book` every name the save
// remembers, so nobody else in the run takes one. Null for a save with an empty book, a run
// without Home Base upgrades and the prologue, whose seeds roll exactly as they always did.
//
// A called name waits at every open recruit stop of their act: the player meets them there
// instead of the recruit the stop holds (`node.recruitAside` keeps that one, so the swap can be
// taken back), or, having met them at none, finds them in the draft after the act's boss. Whether
// they have been met is read off the run (the army, the fallen, the stops walked), never stored.
//
// Pure apart from the run it is handed; no Phaser and no Math.random (a unit is built on its own
// seeded stream).
import { BASE_CLASS_LEVEL_CAP } from '../utils/constants.js';
import { resolveRecruitPoolKey } from './BossRecruitSystem.js';
import { isLineOf, unitBaseClassName } from './ClassLineage.js';
import { deedStats, unitEpithet } from './DeedSystem.js';
import { everFallenUnits } from './LaidToRest.js';
import { applyRecruitLevelBonus } from './RecruitJoinLevel.js';
import { RECRUIT_PREVIEW_VERSION, buildRecruitNodeUnit } from './RecruitNodeSystem.js';
import { RECRUIT_PROMOTION_CONTEXT, isPromotedRecruitSource } from './RecruitPromotion.js';
import { resolveRecruitScalingTargets } from './RecruitScaling.js';
import { CALL_ACTS, REMEMBER_MIN_BATTLES, sanitizeRemembered } from './RememberedNames.js';
import { isPrologueRun } from './ScriptedBattle.js';
import { resolvePromotionTargetClass } from './UnitManager.js';
import { serializeUnit } from './UnitSerialization.js';

export const CALLED_NAMES_VERSION = 1;

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const nameOf = (unit) => (typeof unit?.name === 'string' ? unit.name.trim() : '');

/** `run.calledNames` from a run's start or its save: a whole record, or null. */
export function sanitizeCalledNames(raw) {
  if (!isRecord(raw)) return null;
  const acts = {};
  for (const act of CALL_ACTS) {
    const record = sanitizeRemembered(raw.acts?.[act]);
    if (record) acts[act] = record;
  }
  const names = [...(Array.isArray(raw.book) ? raw.book : []), ...Object.values(acts).map(nameOf)];
  const book = [...new Set(names.filter((name) => typeof name === 'string' && name.trim()))];
  return book.length ? { v: CALLED_NAMES_VERSION, acts, book } : null;
}

/** The remembered person called into this run under `name`, or null. */
export function calledRecord(run, name) {
  return Object.values(run?.calledNames?.acts || {}).find((r) => r.name === name) || null;
}

/** Every remembered name: no other recruit of the run may take one. */
export function reservedCalledNames(run) {
  return run?.calledNames?.book || [];
}

const openStop = (run, node) =>
  node?.type === 'recruit' &&
  !node.completed &&
  !node.eclipse &&
  !node.encounterLocked &&
  !run.battleConfigsByNodeId?.[node.id];

/** Who was called to the current act and has not been met yet, or null. */
export function waitingCalled(run) {
  const record = run?.calledNames?.acts?.[run.currentAct];
  if (!record) return null;
  const met =
    [...(run.roster || []), ...everFallenUnits(run)].some((u) => nameOf(u) === record.name) ||
    (run.nodeMap?.nodes || []).some((n) => n.completed && n.recruitPreview?.name === record.name);
  return met ? null : record;
}

/** The first class a line promotes into that is open to it, or null (a Dancer has none). */
function firstPromotion(className, gameData) {
  const unit = { className, tier: 'base', level: BASE_CLASS_LEVEL_CAP };
  return resolvePromotionTargetClass(unit, gameData?.classes || [], gameData?.lords)?.name || null;
}

/**
 * The class a called name is previewed in among `poolKey`'s recruits: their base class, or where
 * that act's recruits are promoted ones, the class they were remembered in (the promotion itself
 * still rolls, as everyone's does).
 */
export function calledClassFor(record, poolKey, gameData) {
  const classes = gameData?.classes || [];
  const pool = gameData?.recruits?.[poolKey]?.classPool || [];
  const promotedPool = pool.some((name) =>
    isPromotedRecruitSource(
      classes.find((c) => c.name === name),
      classes,
    ),
  );
  if (!promotedPool) return record.className;
  const own = isLineOf(record.className, record.promotedClass, classes)
    ? record.promotedClass
    : null;
  return own || firstPromotion(record.className, gameData) || record.className;
}

const previewOf = (run, record) => ({
  v: RECRUIT_PREVIEW_VERSION,
  className: calledClassFor(record, run.currentAct, run.gameData),
  name: record.name,
});

/**
 * What a recruit stop's card offers about the called name: `{ here, preview }`, where `here` says
 * they are the one the stop holds now and `preview` is whoever the swap would bring. Null when
 * there is nobody to swap (no call this act, met already, the encounter set).
 */
export function calledSwapAt(run, nodeId) {
  const node = run?.nodeMap?.nodes?.find((n) => n.id === nodeId);
  const record = waitingCalled(run);
  if (!record || !openStop(run, node) || !node.recruitPreview) return null;
  const here = node.recruitPreview.name === record.name;
  if (here) return node.recruitAside ? { here, preview: node.recruitAside } : null;
  return { here, preview: previewOf(run, record) };
}

function stepBack(node) {
  if (!node.recruitAside) return;
  node.recruitPreview = node.recruitAside;
  delete node.recruitAside;
}

/**
 * Meet the called name at this stop, or, when they are already here, the recruit it held before.
 * They wait in one place at a time. The caller saves the run.
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function swapCalledAt(run, nodeId) {
  const swap = calledSwapAt(run, nodeId);
  if (!swap) return { ok: false, reason: 'nobody' };
  const node = run.nodeMap.nodes.find((n) => n.id === nodeId);
  if (swap.here) {
    stepBack(node);
    return { ok: true };
  }
  for (const other of run.nodeMap.nodes)
    if (other.recruitPreview?.name === swap.preview.name && openStop(run, other)) stepBack(other);
  node.recruitAside = node.recruitPreview;
  node.recruitPreview = swap.preview;
  return { ok: true };
}

/**
 * The called name as a candidate for the draft after the current act's boss, when no stop brought
 * them, or null. Built at the draft's own level, from the next act's recruits, as the others are.
 */
export function calledBossCandidate(run, gameData = run.gameData) {
  const record = waitingCalled(run);
  if (!record) return null;
  const act = resolveRecruitPoolKey(run.currentAct, gameData.recruits);
  const built = buildRecruitNodeUnit({
    ...run.getRecruitBattleContext(null),
    gameData,
    act,
    nodeId: `called:${run.currentAct}`,
    preview: { name: record.name, className: calledClassFor(record, act, gameData) },
    called: record,
    promotionSource: RECRUIT_PROMOTION_CONTEXT.BOSS,
    level: resolveRecruitScalingTargets(run.roster).recruitTargetLevel,
  });
  if (!built) return null;
  const { unit } = built;
  applyRecruitLevelBonus(unit, Math.max(0, run.getRecruitLevelBonus?.() || 0), {
    classes: gameData.classes,
    runSeed: run.runSeed,
  });
  unit.faction = 'player';
  return {
    unit: serializeUnit(unit),
    isLord: false,
    className: unit.className,
    displayName: unit.name,
  };
}

/**
 * The draft with the called name in it: in place of a recruit of their class, else the last one,
 * and of a lord only when the draft is all lords. The others are untouched.
 */
export function withCalledCandidate(candidates, called, classes = []) {
  if (!called || !candidates?.length) return candidates;
  const line = unitBaseClassName(called.unit, classes);
  const isRecruit = (c) => !c.isLord;
  let at = candidates.findIndex((c) => isRecruit(c) && unitBaseClassName(c.unit, classes) === line);
  if (at < 0) at = candidates.findLastIndex(isRecruit);
  if (at < 0) at = candidates.length - 1;
  return candidates.map((c, i) => (i === at ? called : c));
}

/** The first act whose recruits include a line (itself, or a class it promotes into), or null. */
export function firstCallAct(className, gameData) {
  const classes = gameData?.classes || [];
  return (
    CALL_ACTS.find((act) =>
      (gameData?.recruits?.[act]?.classPool || []).some(
        (name) => name === className || isLineOf(className, name, classes),
      ),
    ) || null
  );
}

/** Who someone is, off the unit a run ends with (a RememberedNames.js record), or null. */
function personOf(unit, gameData) {
  const className = unitBaseClassName(unit, gameData?.classes || []);
  const from = firstCallAct(className, gameData);
  if (!from) return null;
  const common = (id) => {
    const trait = (gameData?.traits || []).find((t) => t?.id === id);
    return trait && !trait.rarity; // a lord's legendary one and Gaspar's own are never a recruit's
  };
  return {
    name: unit.name,
    className,
    promotedClass: unit.tier === 'promoted' ? unit.className : null,
    traits: (unit.traits || []).filter(common),
    title: unitEpithet(unit),
    portraitVariant: unit.portraitVariant || null,
    from,
    times: 1,
  };
}

/**
 * What a finished run leaves the book (RememberedNames.applyRememberedRunEnd): every recruit,
 * living or fallen, who fought REMEMBER_MIN_BATTLES battles and is not in the book already, the
 * longest-serving first, and the called names who marched. Null for the prologue.
 */
export function rememberedRunEnd(run) {
  if (isPrologueRun(run)) return null;
  const { gameData } = run;
  const lost = everFallenUnits(run);
  // A lost run's last battle is in no one's count, and its fallen only in its terminal summary.
  const last = run.defeatContext ? new Set(run.lastDeployment || []) : new Set();
  const fellLast = new Set((run.runLedger?.terminal?.fallen || []).map((u) => u.name));
  const known = new Set(reservedCalledNames(run));
  const recruits = [...(run.roster || []), ...lost].filter(
    (u) => nameOf(u) && !u.isLord && !u.isCaravan && !u.specialCharId && u.faction !== 'enemy',
  );
  const candidates = [];
  const marched = [];
  for (const unit of recruits) {
    const fallen = lost.includes(unit);
    const battles =
      (Number(deedStats(unit).battles) || 0) + (fallen ? 1 : 0) + (last.has(unit.name) ? 1 : 0);
    const person = personOf(unit, gameData);
    if (!person) continue;
    if (calledRecord(run, unit.name)) marched.push(person);
    else if (battles >= REMEMBER_MIN_BATTLES && !known.has(unit.name))
      candidates.push({ ...person, battles, fallen: fallen || fellLast.has(unit.name) });
  }
  candidates.sort((a, b) => b.battles - a.battles || a.name.localeCompare(b.name));
  return { runId: run.runRecordId || `run-${run.runSeed}`, candidates, marched };
}
