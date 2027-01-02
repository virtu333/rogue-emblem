// RecruitNames.js — who a run's units are: each one's run identity (`unitUid`) and a name no one
// else in the run holds. Moved out of RunManager.js, which keeps a method for each function;
// one calls another through the run, so a wrapped method is heard.

import { reservedCalledNames } from './CalledRecruits.js';
import { everFallenUnits } from './LaidToRest.js';
import { isRecruitBattleNode } from './RecruitNodeSystem.js';
import { formatUnitUid, unitUidNumber, unitUidOf } from './UnitIdentity.js';

export function toRomanNumeral(value) {
  let n = Math.max(1, Math.trunc(Number(value) || 1));
  const map = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let out = '';
  for (const [amount, glyph] of map) {
    while (n >= amount) {
      out += glyph;
      n -= amount;
    }
  }
  return out;
}

export function getTrackedRecruitNames(run) {
  const tracked = new Set();
  const tracker =
    run.usedRecruitNames && typeof run.usedRecruitNames === 'object' ? run.usedRecruitNames : {};

  for (const value of Object.values(tracker)) {
    if (!Array.isArray(value)) continue;
    for (const name of value) {
      if (typeof name === 'string' && name.trim().length > 0) tracked.add(name);
    }
  }

  for (const unit of run.roster || []) {
    const name = typeof unit?.name === 'string' ? unit.name.trim() : '';
    if (name) tracked.add(name);
  }

  return tracked;
}

export function makeUniqueRecruitName(run, baseName, takenNames) {
  const safeBase =
    typeof baseName === 'string' && baseName.trim().length > 0 ? baseName.trim() : 'Recruit';
  if (!takenNames.has(safeBase)) return safeBase;

  for (let i = 2; i <= 99; i++) {
    const candidate = `${safeBase} ${run._toRomanNumeral(i)}`;
    if (!takenNames.has(candidate)) return candidate;
  }

  const MAX_NAME_ATTEMPTS = 10000;
  for (let i = 2; i < MAX_NAME_ATTEMPTS; i++) {
    const candidate = `${safeBase} ${i}`;
    if (!takenNames.has(candidate)) return candidate;
  }
  console.warn(
    `[RunManager] Name exhaustion for "${safeBase}" after ${MAX_NAME_ATTEMPTS} attempts`,
  );
  return `${safeBase} ${Date.now()}`;
}

export function trackRecruitNameUse(run, className, name) {
  if (!run.usedRecruitNames || typeof run.usedRecruitNames !== 'object') {
    run.usedRecruitNames = {};
  }

  const classKey =
    typeof className === 'string' && className.trim().length > 0 ? className.trim() : 'Recruit';

  if (!Array.isArray(run.usedRecruitNames[classKey])) run.usedRecruitNames[classKey] = [];
  if (!run.usedRecruitNames[classKey].includes(name)) {
    run.usedRecruitNames[classKey].push(name);
  }

  if (!Array.isArray(run.usedRecruitNames.__all__)) run.usedRecruitNames.__all__ = [];
  if (!run.usedRecruitNames.__all__.includes(name)) {
    run.usedRecruitNames.__all__.push(name);
  }
}

/**
 * Give `unit` a run identity (`unitUid`, UnitIdentity.js) when it has none; a unit
 * that already carries one keeps it and moves the counter past it. Counter-based:
 * never consumes Math.random. Returns the uid.
 */
export function assignUnitUid(run, unit) {
  if (!unit || typeof unit !== 'object') return null;
  if (!Number.isSafeInteger(run.nextUnitUid) || run.nextUnitUid < 1) run.nextUnitUid = 1;
  const existing = unitUidOf(unit);
  if (existing) {
    run.nextUnitUid = Math.max(run.nextUnitUid, unitUidNumber(existing) + 1);
    return existing;
  }
  unit.unitUid = formatUnitUid(run.nextUnitUid++);
  return unit.unitUid;
}

/**
 * Every roster and fallen unit carries a distinct uid. Missing ones (legacy saves,
 * units added by a path that did not stamp them) are allocated after the highest
 * uid in use; a uid seen twice keeps its first holder (roster before fallen) and
 * the later copy gets a fresh one. Idempotent.
 */
export function ensureUnitUids(run) {
  const units = [
    ...(Array.isArray(run.roster) ? run.roster : []),
    ...(Array.isArray(run.fallenUnits) ? run.fallenUnits : []),
  ].filter((u) => u && typeof u === 'object');
  if (!Number.isSafeInteger(run.nextUnitUid) || run.nextUnitUid < 1) run.nextUnitUid = 1;
  for (const unit of units)
    run.nextUnitUid = Math.max(run.nextUnitUid, unitUidNumber(unitUidOf(unit)) + 1);
  const seen = new Set();
  for (const unit of units) {
    const uid = unitUidOf(unit);
    if (uid && !seen.has(uid)) {
      seen.add(uid);
      continue;
    }
    delete unit.unitUid;
    seen.add(run.assignUnitUid(unit));
  }
}

/**
 * Names promised to the player by recruit nodes not yet walked: the Loom card
 * already shows who waits there (RecruitNodeSystem previews; a locked encounter's
 * NPC counts too), and the names the save remembers. No other unit source may take them.
 * @param {{ excludeNodeId?: string|null }} [options]
 * @returns {Set<string>}
 */
export function getPromisedRecruitNames(run, { excludeNodeId = null } = {}) {
  const promised = new Set(reservedCalledNames(run));
  for (const node of Array.isArray(run.nodeMap?.nodes) ? run.nodeMap.nodes : []) {
    if (!isRecruitBattleNode(node) || node.completed || node.id === excludeNodeId) continue;
    const names = [
      node.recruitPreview?.name,
      // Open Roll: the candidate not (yet) chosen is promised too, until the node is done.
      node.recruitAlternate?.name,
      // Whoever a called name stands in for (engine/CalledRecruits.js) may still be met.
      node.recruitAside?.name,
      run.battleConfigsByNodeId?.[node.id]?.npcSpawn?.name,
    ];
    for (const name of names)
      if (typeof name === 'string' && name.trim()) promised.add(name.trim());
  }
  return promised;
}

/**
 * Every name a new unit must not take: the roster, the fallen, names already used
 * this run, and names promised by pending recruit nodes.
 * @param {{ excludeNodeId?: string|null }} [options]
 * @returns {Set<string>}
 */
export function getTakenUnitNames(run, options = {}) {
  const taken = run._getTrackedRecruitNames();
  for (const unit of everFallenUnits(run)) {
    const name = typeof unit?.name === 'string' ? unit.name.trim() : '';
    if (name) taken.add(name);
  }
  for (const name of run.getPromisedRecruitNames(options)) taken.add(name);
  return taken;
}

export function repairDuplicateRosterNames(run) {
  if (!Array.isArray(run.roster) || run.roster.length <= 1) return;

  const seen = new Set();
  for (const unit of run.roster) {
    if (!unit || typeof unit !== 'object') continue;

    const rawName = typeof unit.name === 'string' ? unit.name.trim() : '';
    const fallbackBase = typeof unit.className === 'string' ? unit.className.trim() : '';
    const baseName = rawName || fallbackBase || 'Recruit';
    const uniqueName = run._makeUniqueRecruitName(baseName, seen);
    unit.name = uniqueName;
    seen.add(uniqueName);
  }

  for (const unit of run.roster) {
    const name = typeof unit?.name === 'string' ? unit.name.trim() : '';
    if (!name) continue;
    run._trackRecruitNameUse(unit.className, name);
  }
}

export function pickRecruitNameForClass(run, className) {
  const namePool = run.gameData?.recruits?.namePool || {};
  const classNames = Array.isArray(namePool[className]) ? namePool[className] : [];
  const usedByClass = Array.isArray(run.usedRecruitNames?.[className])
    ? run.usedRecruitNames[className]
    : [];
  const usedGlobal = run.getTakenUnitNames();

  let name = className;
  if (classNames.length > 0) {
    const available = classNames.filter((n) => !usedByClass.includes(n) && !usedGlobal.has(n));
    if (available.length > 0) {
      name = available[Math.floor(Math.random() * available.length)];
    } else {
      const globallyAvailable = classNames.filter((n) => !usedGlobal.has(n));
      if (globallyAvailable.length > 0) {
        name = globallyAvailable[Math.floor(Math.random() * globallyAvailable.length)];
      } else {
        const baseName = classNames[Math.floor(Math.random() * classNames.length)] || className;
        name = run._makeUniqueRecruitName(baseName, usedGlobal);
      }
    }
  } else {
    name = run._makeUniqueRecruitName(className, usedGlobal);
  }

  run._trackRecruitNameUse(className, name);
  return name;
}
