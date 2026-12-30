// RunBlessings.js — taking blessings: the shrine's offer and choice, one taken mid-run, what each
// costs, and applying its boons and price once. What a held blessing does afterwards is
// RunHeldBlessings.js. Moved out of RunManager.js, which keeps a method for each function; one
// calls another through the run. The strings that key the seeded draws are part of every seeded
// run: never reword one.

import {
  buildBlessingIndex,
  createSeededRng,
  rollCostForBlessing,
  rollPriceForBlessing,
  selectBlessingOptionsWithTelemetry,
  usesPriceCatalog,
} from './BlessingEngine.js';
import { addBurden, WOUND_STATS } from './Burdens.js';
import { findCommander } from './Commander.js';
import { applyEarnedBoon } from './EarnedBoons.js';
import { eclipseHash } from './EclipseSystem.js';
import {
  EARNED_BOON_MODIFIERS,
  createActiveBlessingEntry,
  intrinsicCostOf,
  isMidRunPrice,
  isPlainObject,
  normalizeBlessingCostEntry,
} from './RunBlessingState.js';
import { RUN_START_BLESSING_EFFECTS, getBlessingEntryId } from './RunStartBlessingEffects.js';
import { applyShrineBoon } from './ShrineBoons.js';
import { findGift } from './StartGifts.js';
import { applyTradeBoon } from './TradeBoons.js';
import { applyTwistedBoon } from './TwistedBoons.js';
import { getWeaponArtAllowedTypes } from './WeaponArtSystem.js';

export function initializeBlessingsAtRunStart(run, options = {}) {
  const {
    blessingSeed = null,
    blessingOptionCount = 3,
    autoSelectBlessing = false,
    debugBlessingSelection = false,
  } = options;
  const catalog = run.gameData?.blessings;
  if (!catalog || !Array.isArray(catalog.blessings)) {
    run.activeBlessings = [];
    run.blessingSelectionTelemetry = {
      seed: blessingSeed ?? run.runSeed,
      candidatePoolIds: [],
      offeredIds: [],
      offeredBlessings: [],
      chosenIds: [],
      chosenBlessings: [],
      rejectionReasons: [{ blessingId: null, reason: 'missing_catalog' }],
    };
    return;
  }

  const resolvedSeed = Number(blessingSeed ?? run.runSeed);
  const rng = createSeededRng(resolvedSeed);
  const { selected, telemetry } = selectBlessingOptionsWithTelemetry(catalog, rng, {
    count: blessingOptionCount,
    forceTier1: true,
    allowTier4: true,
    difficultyId: run.difficultyId,
    isCostApplicable: (entry) => run.isBlessingCostApplicable(entry),
  });

  const offeredBlessings = selected.map((blessing) => structuredClone(blessing));
  const chosenBlessings = autoSelectBlessing
    ? offeredBlessings
        .slice(0, 1)
        .map((blessing) => run._buildActiveBlessingEntryFromOffer(blessing))
        .filter(Boolean)
    : [];
  const chosenIds = chosenBlessings.map((entry) => entry.id);
  run.activeBlessings = chosenBlessings;
  run.blessingSelectionTelemetry = {
    seed: resolvedSeed,
    candidatePoolIds: telemetry.candidatePoolIds,
    offeredIds: offeredBlessings.map((blessing) => blessing.id),
    offeredBlessings,
    chosenIds,
    chosenBlessings,
    rejectionReasons: telemetry.rejectionReasons,
    options: telemetry.options,
  };

  if (debugBlessingSelection && run.blessingSelectionTelemetry) {
    console.debug('BlessingSelection', run.blessingSelectionTelemetry);
  }
}

export function getBlessingOptions(run) {
  const offeredBlessings = run.blessingSelectionTelemetry?.offeredBlessings;
  if (Array.isArray(offeredBlessings)) {
    return offeredBlessings
      .map((blessing, index) => run._resolveBlessingOfferForSelection(blessing, index, 'telemetry'))
      .filter(Boolean);
  }

  const offeredIds = run.blessingSelectionTelemetry?.offeredIds || [];
  const catalog = run.gameData?.blessings;
  if (!catalog || !Array.isArray(catalog.blessings)) return [];
  const index = buildBlessingIndex(catalog);
  return offeredIds
    .map((id) => index.get(id))
    .filter(Boolean)
    .map((blessing, offerIndex) =>
      run._resolveBlessingOfferForSelection(blessing, offerIndex, 'legacy_ids'),
    )
    .filter(Boolean);
}

export function chooseBlessing(run, blessingId = null) {
  if (run._blessingChosen) return true; // idempotent — already committed
  const offeredBlessings = run.getBlessingOptions();
  const offeredIds = offeredBlessings.map((blessing) => blessing.id);
  if (blessingId !== null && !offeredIds.includes(blessingId)) return false;

  const selectedIndex = blessingId
    ? offeredBlessings.findIndex((blessing) => blessing.id === blessingId)
    : -1;
  const selectedBlessing = selectedIndex >= 0 ? offeredBlessings[selectedIndex] : null;
  const chosenBlessings = selectedBlessing
    ? [run._buildActiveBlessingEntryFromOffer(selectedBlessing, selectedIndex)].filter(Boolean)
    : [];
  const chosenIds = chosenBlessings.map((entry) => entry.id);
  run.activeBlessings = chosenBlessings;

  run.blessingHistory.push({
    timestamp: Date.now(),
    stage: 'run_start',
    eventType: 'selection',
    blessingId: blessingId ?? null,
    effectType: null,
    details: {
      offeredIds: [...offeredIds],
      chosenIds: [...chosenIds],
      skipped: chosenIds.length === 0,
    },
  });
  if (run.blessingSelectionTelemetry) {
    run.blessingSelectionTelemetry.chosenIds = chosenIds;
    run.blessingSelectionTelemetry.chosenBlessings = chosenBlessings.map((entry) =>
      structuredClone(entry),
    );
  }
  if (chosenIds.length === 0) {
    run._runStartBlessingsApplied = true;
    run._blessingChosen = true;
    return true;
  }
  run._runStartBlessingsApplied = false;
  run.applyRunStartBlessingEffects();
  run._blessingChosen = true;
  return true;
}

/**
 * The gift this run's shrine offers beside its blessings (engine/StartGifts.js), as the
 * catalog holds it, or null for a run offered none.
 */
export function getStartGiftOffer(run) {
  const giftId = run.blessingSelectionTelemetry?.gift?.offeredId;
  const gift = giftId ? findGift(run.gameData, giftId) : null;
  return gift ? structuredClone(gift) : null;
}

/**
 * A start gift's own effects (its catch, the shrine handlers its grant reuses), applied through
 * the shrine's handlers once, recorded under the gift's record id with stage 'gift'.
 */
export function applyStartGiftEffects(run, recordId, effects = []) {
  const outerStage = run._blessingEventStage;
  run._blessingEventStage = 'gift';
  try {
    for (const effect of effects) run._applySingleRunStartBlessingEffect(recordId, effect);
  } finally {
    if (outerStage === undefined) delete run._blessingEventStage;
    else run._blessingEventStage = outerStage;
  }
}

export function applyRunStartBlessingEffects(run) {
  if (run._runStartBlessingsApplied) return;
  if (!run.activeBlessings?.length) {
    run._runStartBlessingsApplied = true;
    return;
  }
  const catalog = run.gameData?.blessings;
  if (!catalog?.blessings?.length) {
    run._runStartBlessingsApplied = true;
    return;
  }

  const blessingIndex = buildBlessingIndex(catalog);
  for (const activeBlessing of run.activeBlessings) {
    const blessingId = getBlessingEntryId(activeBlessing);
    if (!blessingId) continue;
    const blessing = blessingIndex.get(blessingId);
    if (!blessing) {
      run._recordBlessingEvent('run_start', blessingId, null, { reason: 'unknown_blessing_id' });
      continue;
    }
    const rolledCost = normalizeBlessingCostEntry(activeBlessing?.rolledCost);
    const costEffects = rolledCost?.effects?.length ? rolledCost.effects : blessing.costs || [];
    const effects = [...(blessing.boons || []), ...costEffects];
    for (const effect of effects) {
      run._applySingleRunStartBlessingEffect(blessingId, effect);
    }
  }
  run._runStartBlessingsApplied = true;
}

/**
 * Take a blessing mid-run (a church's vow, an event, an earned pick): it joins the active list
 * and its boons apply now, as they would have at the run's start. Returns false for an
 * unknown or already active blessing, and for a card that carries an intrinsic price or a pact
 * (its cost would never be paid). An earned blessing is handed out only by the run's own
 * sources (engine/EarnedBlessings.js passes `earned: true`): a church, an event or any other
 * caller is refused it.
 *
 * Options (docs/specs/blessings-v3.md §6-7):
 *  - `price`: `{ label, effects, kind: 'twist' | 'gift' }`, applied after the boons (a twisted
 *    card's twist, a gift's catch) and kept as the held entry's price, so the held list shows
 *    what was taken. Any other kind, or a malformed price, is refused.
 *  - `waivePact` with `source: 'gift'`: a gift may hand out a pact card with its pact waived.
 *  - `source`: where it came from (`'gift'`, or an earned source kind).
 */
export function addBlessingMidRun(
  run,
  blessingId,
  { earned = false, price = null, waivePact = false, source = null } = {},
) {
  if (!run.canAddBlessingMidRun(blessingId, { earned, price, waivePact, source })) return false;
  const blessing = buildBlessingIndex(run.gameData?.blessings || {}).get(blessingId);
  const rolledCost =
    price === null || price === undefined ? null : normalizeBlessingCostEntry(price);
  run.activeBlessings = [
    ...(run.activeBlessings || []),
    createActiveBlessingEntry(blessingId, rolledCost, { midRun: true }),
  ];
  // Every handler records its event as 'run_start'; while a mid-run grant applies, the
  // record says 'mid_run' instead (see _recordBlessingEvent). Transient: never saved.
  const outerStage = run._blessingEventStage;
  run._blessingEventStage = 'mid_run';
  try {
    for (const effect of [...(blessing.boons || []), ...(rolledCost?.effects || [])])
      run._applySingleRunStartBlessingEffect(blessingId, effect);
  } finally {
    if (outerStage === undefined) delete run._blessingEventStage;
    else run._blessingEventStage = outerStage;
  }
  return true;
}

/**
 * Would addBlessingMidRun take this card with these options (it changes nothing): a known
 * card not held, an earned one only with `earned`, never an intrinsic price, a pact only
 * waived by a gift, and a price (if any) of a mid-run kind. A start gift plans its take with
 * it before anything is chosen (StartGifts.giftBlessingPool).
 */
export function canAddBlessingMidRun(
  run,
  blessingId,
  { earned = false, price = null, waivePact = false, source = null, index = null } = {},
) {
  // `index`: a caller checking many cards passes buildBlessingIndex's map once.
  const blessing = (index || buildBlessingIndex(run.gameData?.blessings || {})).get(blessingId);
  if (!blessing || run.getActiveBlessingIds().includes(blessingId)) return false;
  if (blessing.earned === true && earned !== true) return false;
  // A card whose cost is part of what it is (an intrinsic price, a tier IV pact) is only ever
  // taken at the shrine, where the price is shown and paid; a mid-run grant carries none. A
  // gift alone may waive a pact (never an intrinsic price: the boon itself carries it).
  if (blessing.intrinsicPrice) return false;
  if (blessing.pact && !(waivePact === true && source === 'gift')) return false;
  if (price && !isMidRunPrice(normalizeBlessingCostEntry(price))) return false;
  return true;
}

export function getActiveBlessingIds(run) {
  const ids = [];
  for (const entry of run.activeBlessings || []) {
    const id = getBlessingEntryId(entry);
    if (!id || ids.includes(id)) continue;
    ids.push(id);
  }
  return ids;
}

/**
 * A burden as a blessing's price (Debt, Hunted, Sworn Enemy, Ill Omen, or a Lingering
 * Injury on the commander), through the same Burdens.addBurden an event uses. A Debt's
 * amount is already the rung's (BlessingEngine.resolvePriceOption scaled it). An injury's
 * stat is drawn from the run seed, never Math.random.
 */
export function applyBurdenPrice(run, blessingId, effect) {
  const { id, ...raw } = effect.params || {};
  const params = { ...raw };
  if (id === 'wounded') {
    const commander = params.target === 'commander' ? findCommander(run.roster || []) : null;
    delete params.target;
    if (!commander) {
      run._recordBlessingEvent('run_start', blessingId, effect, {
        skipped: true,
        reason: 'no_commander',
      });
      return;
    }
    params.unitUid = commander.unitUid;
    params.unitName = commander.name;
    if (!WOUND_STATS.includes(params.stat)) {
      const rand = run._createBlessingRng(blessingId, 'price:wounded');
      params.stat = WOUND_STATS[Math.floor(rand() * WOUND_STATS.length)];
    }
  }
  const result = addBurden(run, id, params);
  run._recordBlessingEvent('run_start', blessingId, effect, {
    burden: id,
    applied: result?.ok !== false,
    ...(result?.ok === false ? { reason: result.reason } : {}),
  });
}

export function recordBlessingEvent(run, stage, blessingId, effect, details = {}) {
  run.blessingHistory.push({
    timestamp: Date.now(),
    // The run-start handlers all say 'run_start'; a mid-run grant (addBlessingMidRun) is
    // recorded as 'mid_run', whichever handler wrote it.
    stage: stage === 'run_start' && run._blessingEventStage ? run._blessingEventStage : stage,
    eventType: 'effect_applied',
    blessingId,
    effectType: effect?.type || null,
    details,
  });
}

/**
 * The history record of an earned pick being taken (engine/EarnedBlessings.js): its own
 * event type, not an applied effect (the boons the blessing then applies are recorded by
 * their handlers, stage 'mid_run', as any mid-run grant's).
 */
export function recordEarnedPick(run, blessingId, details = {}) {
  run.blessingHistory.push({
    timestamp: Date.now(),
    stage: 'mid_run',
    eventType: 'earned_pick',
    blessingId,
    effectType: null,
    details,
  });
}

export function createBlessingRng(run, blessingId, contextKey = '') {
  const baseSeed = Number.isFinite(run.runSeed) ? Number(run.runSeed) : 0;
  const seed = eclipseHash(`${baseSeed}|${blessingId || 'none'}|${contextKey}`);
  return createSeededRng(seed);
}

/**
 * Whether a shrine price would actually cost this run something. Deforging the
 * lords' weapons is void when none of them carries a forge (a starting weapon is
 * unforged unless Honed Blades forged it), so that price is never offered then.
 */
export function isBlessingCostApplicable(run, entry) {
  const effects = Array.isArray(entry?.effects) ? entry.effects : [];
  for (const effect of effects) {
    if (
      effect?.type === 'starting_weapon_forge_delta' &&
      Number(effect.params?.value) < 0 &&
      run._countForgedLordWeapons() === 0
    )
      return false;
    // Shadow costs nothing with the Eclipse off; a Vision price nothing with no charge to lose.
    if (effect?.type === 'eclipse_shadow_delta' && run.eclipse?.enabled === false) return false;
    if (
      effect?.type === 'vision_delta' &&
      Number(effect.params?.value) < 0 &&
      !(Number(run.visionChargesRemaining) > 0)
    )
      return false;
    if (
      effect?.type === 'burden' &&
      effect.params?.id === 'wounded' &&
      effect.params?.target === 'commander' &&
      !findCommander(run.roster || [])
    )
      return false;
  }
  return true;
}

/** Forged combat weapons carried by lords (the targets of a deforge price). */
export function countForgedLordWeapons(run) {
  let count = 0;
  for (const unit of run.roster || []) {
    if (!unit?.isLord) continue;
    const seen = new Set();
    for (const weapon of [...(unit.inventory || []), unit.weapon]) {
      if (!weapon || seen.has(weapon)) continue;
      seen.add(weapon);
      if (['Staff', 'Consumable', 'Scroll'].includes(weapon.type)) continue;
      if ((weapon._forgeLevel || 0) > 0) count++;
    }
  }
  return count;
}

export function rollCostForBlessingWithSeed(
  run,
  blessing,
  blessingId,
  contextKey = 'run_start',
  options = {},
) {
  if (!blessing || blessing.tier < 2) return null;
  // v3: the blessing's own prices (or pact). A legacy save's migration (`ignorePact`) keeps
  // the old pool rules below.
  if (!options.ignorePact && usesPriceCatalog(run.gameData?.blessings)) {
    return normalizeBlessingCostEntry(
      rollPriceForBlessing(
        run.gameData.blessings,
        blessing,
        run._createBlessingRng(blessingId, `cost_roll:${contextKey}`),
        {
          difficultyId: run.difficultyId,
          isApplicable: (entry) => run.isBlessingCostApplicable(entry),
        },
      ),
    );
  }
  // A pact is the price of a blessing taken now. A legacy save that never stored a
  // price (see _normalizeActiveBlessingsForLoad) keeps the old rolled-pool rules.
  if (isPlainObject(blessing.pact) && !options.ignorePact)
    return normalizeBlessingCostEntry(blessing.pact);
  const pool = run.gameData?.blessings?.costPools?.[String(blessing.tier)];
  if (!Array.isArray(pool) || pool.length <= 0) return null;
  const rand = run._createBlessingRng(blessingId, `cost_roll:${contextKey}`);
  const rollAs = options.ignorePact && blessing.pact ? { ...blessing, pact: undefined } : blessing;
  return rollCostForBlessing(pool, rollAs, rand, {
    isApplicable: (entry) => run.isBlessingCostApplicable(entry),
  });
}

export function resolveBlessingOfferForSelection(
  run,
  blessing,
  offerIndex = 0,
  contextKey = 'selection',
) {
  const blessingId = typeof blessing?.id === 'string' ? blessing.id.trim() : '';
  if (!blessingId) return null;
  const catalogBlessing =
    run.gameData?.blessings?.blessings?.find((entry) => entry.id === blessingId) || null;
  const resolved = catalogBlessing
    ? { ...structuredClone(catalogBlessing), ...structuredClone(blessing), id: blessingId }
    : { ...structuredClone(blessing), id: blessingId };
  resolved.rolledCost =
    normalizeBlessingCostEntry(blessing?.rolledCost) || intrinsicCostOf(resolved);
  const needsV2Cost =
    resolved.tier >= 2 &&
    !resolved.intrinsicPrice &&
    !resolved.rolledCost &&
    Array.isArray(resolved.costs) &&
    resolved.costs.length === 0;
  if (needsV2Cost) {
    resolved.rolledCost = run._rollCostForBlessingWithSeed(
      resolved,
      blessingId,
      `${contextKey}:${offerIndex}`,
    );
  }
  return resolved;
}

export function buildActiveBlessingEntryFromOffer(run, blessing, offerIndex = 0) {
  const resolved = run._resolveBlessingOfferForSelection(blessing, offerIndex, 'choose');
  if (!resolved?.id) return null;
  return createActiveBlessingEntry(resolved.id, resolved.rolledCost || null);
}

export function normalizeActiveBlessingsForLoad(run, entries = []) {
  if (!Array.isArray(entries)) return [];
  const catalog = run.gameData?.blessings;
  const blessingIndex = catalog?.blessings?.length ? buildBlessingIndex(catalog) : new Map();
  const normalized = [];
  // A save from before `midRun` was kept: the run-start selection record (chooseBlessing)
  // names what was picked at the start, so any other held blessing came from a church or an
  // event. Its display-only price (rolled here on an earlier load, never applied) is dropped.
  const selection = [...(run.blessingHistory || [])]
    .reverse()
    .find(
      (record) =>
        record?.stage === 'run_start' &&
        record?.eventType === 'selection' &&
        Array.isArray(record?.details?.chosenIds),
    );
  const startPicks = selection ? selection.details.chosenIds : null;

  entries.forEach((entry, index) => {
    const id = getBlessingEntryId(entry);
    if (!id) return;
    if (entry?.midRun === true || (startPicks && !startPicks.includes(id))) {
      // Only a price the grant applied (a twist, a gift's catch) stays: see isMidRunPrice.
      normalized.push(
        createActiveBlessingEntry(id, entry?.midRun === true ? entry?.rolledCost : null, {
          midRun: true,
        }),
      );
      return;
    }
    const blessing = blessingIndex.get(id);
    if (!blessing) {
      normalized.push(createActiveBlessingEntry(id, null));
      return;
    }

    let rolledCost = normalizeBlessingCostEntry(entry?.rolledCost) || intrinsicCostOf(blessing);
    const needsV2Cost =
      id !== 'swift_instinct' &&
      blessing.tier >= 2 &&
      !blessing.intrinsicPrice &&
      !rolledCost &&
      Array.isArray(blessing.costs) &&
      blessing.costs.length === 0;
    if (needsV2Cost) {
      rolledCost = run._rollCostForBlessingWithSeed(blessing, id, `migrate:${index}`, {
        ignorePact: true,
      });
    }
    normalized.push(createActiveBlessingEntry(id, rolledCost));
  });

  return normalized.filter(Boolean);
}

export function resolveBlessingUnitScope(run, scope = 'all') {
  if (scope === 'starting_lords') return run.getStartingLordUnits();
  if (scope === 'lords') return run.roster.filter((unit) => unit.isLord);
  if (scope === 'recruits') return run.roster.filter((unit) => !unit.isLord);
  return run.roster;
}

export function pickDeterministicBlessingItem(run, items, blessingId, contextKey) {
  if (!Array.isArray(items) || items.length <= 0) return null;
  const rng = run._createBlessingRng(blessingId, contextKey);
  return items[Math.floor(rng() * items.length)] || null;
}

/**
 * The weapon-art scrolls a run-start grant may hand these lords (`starting_scroll`, and a
 * start gift's Stranger's Scroll through it): an art some lord can wield, and, with
 * `maxUnlockAct` ('act1'..'act4'), one that unlocks by that act, so a day-one grant never
 * brings a late-act art; with `minUnlockAct`, one that unlocks no earlier than that act
 * (Scroll Archive's Act II arts: none of the cheap Act I ones). In catalog order.
 */
export function startingArtScrollPool(run, maxUnlockAct = null, minUnlockAct = null) {
  const artById = new Map((run.gameData?.weaponArts?.arts || []).map((art) => [art?.id, art]));
  const actOrder = ['act1', 'act2', 'act3', 'act4'];
  const maxUnlock = actOrder.indexOf(String(maxUnlockAct || ''));
  const minUnlock = actOrder.indexOf(String(minUnlockAct || ''));
  const unlocksInTime = (scroll) => {
    if (maxUnlock < 0 && minUnlock < 0) return true;
    const art = artById.get(scroll?.teachesWeaponArtId);
    const idx = actOrder.indexOf(String(art?.unlockAct || 'act1'));
    if (idx < 0) return false;
    return (maxUnlock < 0 || idx <= maxUnlock) && (minUnlock < 0 || idx >= minUnlock);
  };
  return (run.gameData?.weapons || []).filter(
    (item) =>
      item?.type === 'Scroll' &&
      typeof item.teachesWeaponArtId === 'string' &&
      unlocksInTime(item) &&
      run._isScrollValidForCurrentLords(item, artById),
  );
}

export function isScrollValidForCurrentLords(run, scroll, artById) {
  const lords = run.roster.filter((unit) => unit.isLord);
  if (lords.length <= 0) return false;

  const explicitAllowed = Array.isArray(scroll?.allowedWeaponTypes)
    ? scroll.allowedWeaponTypes.filter((type) => typeof type === 'string' && type.trim())
    : [];
  let allowedTypes = explicitAllowed;
  if (allowedTypes.length <= 0 && typeof scroll?.teachesWeaponArtId === 'string') {
    const art = artById.get(scroll.teachesWeaponArtId);
    if (art) {
      allowedTypes = getWeaponArtAllowedTypes(art);
    }
  }
  if (allowedTypes.length <= 0) return true;

  return lords.some((unit) => {
    const profs = Array.isArray(unit.proficiencies) ? unit.proficiencies : [];
    return profs.some((prof) => allowedTypes.includes(prof.type));
  });
}

export function applySingleRunStartBlessingEffect(run, blessingId, effect) {
  if (!effect || !effect.type || !effect.params) return;
  // Standard of the Sun, Hollow Hourglass, Chronicle, Tithe Box, Lantern and Crest.
  if (applyEarnedBoon(run, blessingId, effect)) return;
  // The twisted earned blessings' boons and twists (Blood Covenant, Kingmaker's Oath, Hollow
  // Sun's Favor, Darkened Dawn's faster Eclipse).
  if (applyTwistedBoon(run, blessingId, effect)) return;
  // The act boss's trade cards' boons and costs.
  if (applyTradeBoon(run, blessingId, effect)) return;
  const value = Number(effect.params.value || 0);
  if (!Number.isFinite(value)) return;

  // The run-start effects of boons and prices: one handler per type, found by an exact string
  // match as the old `effect.type === '...'` chain did (engine/RunStartBlessingEffects.js).
  if (typeof effect.type === 'string' && Object.hasOwn(RUN_START_BLESSING_EFFECTS, effect.type)) {
    RUN_START_BLESSING_EFFECTS[effect.type](run, blessingId, effect, value);
    return;
  }

  // The rest of the §5 starting blessings (engine/ShrineBoons.js): null when not one of them.
  const shrine = applyShrineBoon(run, blessingId, effect);
  if (shrine) {
    run._recordBlessingEvent('run_start', blessingId, effect, shrine);
    return;
  }

  // Earned blessings: only a field is raised here; the battle reads it.
  const earnedModifier = EARNED_BOON_MODIFIERS[effect.type];
  if (earnedModifier) {
    const amount = Math.trunc(value);
    if (!(amount > 0)) {
      run._recordBlessingEvent('run_start', blessingId, effect, {
        skipped: true,
        reason: `invalid_${effect.type}_params`,
      });
      return;
    }
    run.blessingRuntimeModifiers[earnedModifier] =
      Math.max(0, Math.trunc(Number(run.blessingRuntimeModifiers[earnedModifier]) || 0)) + amount;
    run._recordBlessingEvent('run_start', blessingId, effect, {
      appliedValue: amount,
      total: run.blessingRuntimeModifiers[earnedModifier],
    });
    return;
  }

  run._recordBlessingEvent('run_start', blessingId, effect, {
    skipped: true,
    reason: 'unhandled_effect_type',
  });
}
