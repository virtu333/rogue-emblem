// DeedSystem — deeds and epithets (docs/specs/deeds-epithets.md).
//
// Units earn deeds from what they actually do: holding a bridge through three
// enemy phases, landing the blow that ends a boss, surviving on one hit point.
// A deed carries an epithet ("Elara, Who Held the Bridge") that follows the
// unit through the roster, the ceremonies and the run's records, and may
// leave an Oath on promotion (a skill the unit could not otherwise learn).
//
// Pure: no Phaser, no DOM and never the RNG (the battle RNG is Math.random
// during a battle; nothing here may draw from it).
//
// State:
//  - `unit._battleDeeds` — battle scratch (plain JSON on the unit). Vision
//    rewind and suspend restore it with the unit; `serializeUnit` strips it,
//    so an abandoned battle ("Continue from Map") leaves nothing behind.
//  - `unit.deeds` — `{ stats, earned, epithet, oath?, lastBattle?, chosenTitle?,
//    pledge?, remembered? }`, run state, written by `commitBattleDeeds` at victory (before
//    the save), `applyPromotionOath`, and the player's choices: `chooseTitle`
//    (the displayed title: a deed id, 'none', or unset for the greatest deed) and
//    `pledgeOath` (the deed whose Oath the next promotion swears). Legacy units
//    without it read as empty.
//  - `enemy._slewAllies` — names of player units an enemy killed this battle
//    (for the Avenger deed); it lives and rolls back with the enemy.
//
// `unit.name` is identity: epithets never go into it. Render titles through
// `unitDisplayName` / `titledName` / `sentenceName`.
//
// The same seams tally each carried item's use (ItemUsage.js): a strike adds to
// the striker's weapon, a kill to the killer's, a staff use to the staff.
//
// A unit that falls mid-battle keeps what it did there: the battle records its
// scratch at death (`fallenBattleRecord`), and `commitFallenBattleDeeds` folds
// it into the fallen unit's deeds at victory, without the deeds only a
// survivor can earn (`survivorsOnly` in deeds.json) and without counting the
// battle (Veteran counts battles survived).

import { getXpEffectiveLevel, learnSkill } from './UnitManager.js';
import { bumpItemUsage } from './ItemUsage.js';
import { equipSwornOath } from './SkillSlots.js';
import { DEED_FORMS, titledName, unitEpithet } from './DeedTitles.js';
import { isZeroRewardUnit } from './ReinforcementSpawns.js';
import { sanitizeTitle } from './RememberedNames.js';

// Display helpers live in DeedTitles (dependency-free); re-exported here.
export {
  DEED_FORMS,
  epithetText,
  isAppositive,
  sentenceName,
  sentenceTitle,
  titledName,
  unitDisplayName,
  unitEpithet,
} from './DeedTitles.js';

const DEFAULT_TUNING = Object.freeze({ heldPhaseMinAttacks: 2, shieldPhaseMinAttacks: 1 });

// Battle counters merged into the run tallies at victory.
const RUN_SUM_KEYS = Object.freeze(['kills', 'crits', 'healed', 'refreshes', 'bossKills']);
const RUN_MAP_KEYS = Object.freeze(['killsByTerrain', 'killsByWeapon']);
const BATTLE_NUMBER_KEYS = Object.freeze([
  'kills',
  'crits',
  'strikesFaced',
  'woundsTaken',
  'brink',
  'bossKills',
  'avenged',
  'maxKillLevelGap',
  'healed',
  'refreshes',
  'phaseAttacks',
  'heldPhases',
  'heldStreak',
  'shieldPhases',
  'lastStanding',
  'fallenAllies',
]);
const MAX_LIST = 32;

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const count = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.trunc(Number(v))) : 0);

/** Only the player's army earns deeds. */
export function isDeedUnit(unit) {
  return Boolean(unit) && unit.faction === 'player';
}

function isFoe(unit) {
  return Boolean(unit) && unit.faction === 'enemy';
}

// ── Battle scratch ───────────────────────────────────────────────────────

export function emptyBattleDeeds() {
  return {
    v: 1,
    kills: 0,
    crits: 0,
    strikesFaced: 0,
    woundsTaken: 0,
    brink: 0,
    bossKills: 0,
    bossNames: [],
    avenged: 0,
    maxKillLevelGap: 0,
    killsByTerrain: {},
    killsByWeapon: {},
    healed: 0,
    refreshes: 0,
    phaseAttacks: 0,
    heldPhases: 0,
    heldStreak: 0,
    heldPlaces: [],
    heldBestPlaces: [],
    shieldPhases: 0,
    lastPhaseEnd: null,
  };
}

function sanitizeCountMap(map) {
  const out = {};
  if (!isObject(map)) return out;
  for (const [key, value] of Object.entries(map)) {
    if (typeof key !== 'string' || !key) continue;
    const n = count(value);
    if (n > 0) out[key] = n;
  }
  return out;
}

function sanitizeStringList(list) {
  return (Array.isArray(list) ? list : [])
    .filter((v) => v === null || typeof v === 'string')
    .slice(-MAX_LIST);
}

/** A clean copy of battle scratch (unknown/garbled fields dropped). */
export function sanitizeBattleDeeds(raw) {
  const out = emptyBattleDeeds();
  if (!isObject(raw)) return out;
  for (const key of BATTLE_NUMBER_KEYS) out[key] = count(raw[key]);
  out.killsByTerrain = sanitizeCountMap(raw.killsByTerrain);
  out.killsByWeapon = sanitizeCountMap(raw.killsByWeapon);
  out.bossNames = sanitizeStringList(raw.bossNames).filter(Boolean);
  out.heldPlaces = sanitizeStringList(raw.heldPlaces);
  out.heldBestPlaces = sanitizeStringList(raw.heldBestPlaces);
  out.lastPhaseEnd = Number.isFinite(raw.lastPhaseEnd) ? Math.trunc(raw.lastPhaseEnd) : null;
  return out;
}

/** Ensure (and return) the unit's battle scratch. Null for non-player units. */
export function beginBattleDeeds(unit) {
  if (!isDeedUnit(unit)) return null;
  const b = unit._battleDeeds;
  // Garbled or partial scratch (an older checkpoint) is normalized in place of
  // letting a counter become NaN.
  const complete =
    isObject(b) &&
    b.v === 1 &&
    BATTLE_NUMBER_KEYS.every((key) => Number.isFinite(b[key])) &&
    ['bossNames', 'heldPlaces', 'heldBestPlaces'].every((key) => Array.isArray(b[key])) &&
    isObject(b.killsByTerrain) &&
    isObject(b.killsByWeapon);
  if (!complete) unit._battleDeeds = isObject(b) ? sanitizeBattleDeeds(b) : emptyBattleDeeds();
  return unit._battleDeeds;
}

function bump(map, key, by = 1) {
  if (typeof key !== 'string' || !key) return;
  map[key] = count(map[key]) + by;
}

/**
 * One resolved combat (call after the final HP is applied to both units).
 * Reads the engine's strike events, never the fog-filtered timeline.
 * @param {{events: object[]}} result  resolveCombat result
 * @param {{phase?: 'player'|'enemy'}} ctx
 */
export function recordCombat(result, attacker, defender, ctx = {}) {
  const events = Array.isArray(result?.events) ? result.events : [];
  const woundedNow = new Set();
  const miracle = new Set();
  for (const event of events) {
    if (event?.type !== 'strike') continue;
    const striker = event.attackerSide === 'defender' ? defender : attacker;
    const target = striker === attacker ? defender : attacker;
    // The weapon resolveCombat struck with is the striker's equipped one.
    if (isDeedUnit(striker) && isFoe(target)) {
      bumpItemUsage(striker.weapon, '_strikes');
      // A kill counts on the weapon only when this strike made it (an aura, a
      // burst or a status kill was not that weapon's).
      if (!event.miss && Number(event.targetHPAfter) <= 0) bumpItemUsage(striker.weapon, '_kills');
    }
    if (isDeedUnit(striker) && isFoe(target) && !event.miss && event.isCrit)
      beginBattleDeeds(striker).crits++;
    if (isDeedUnit(target) && isFoe(striker)) {
      const b = beginBattleDeeds(target);
      b.strikesFaced++;
      if (!event.miss && count(event.damage) > 0) {
        b.woundsTaken++;
        woundedNow.add(target);
      }
    }
    if (isDeedUnit(target) && event.skillActivations?.some?.((a) => a?.id === 'miracle'))
      miracle.add(target);
  }
  // Brink: a wounded unit that ends the exchange on its last hit point (or
  // was held up by Reprieve). Starting at 1 HP and not being hit does not count.
  for (const unit of [attacker, defender]) {
    if (!isDeedUnit(unit) || !(Number(unit.currentHP) > 0)) continue;
    if (miracle.has(unit) || (woundedNow.has(unit) && Number(unit.currentHP) === 1))
      beginBattleDeeds(unit).brink++;
  }
  // Held / Lord's Shield: an enemy attacking the unit in the enemy phase.
  if (ctx.phase === 'enemy' && isDeedUnit(defender) && isFoe(attacker))
    beginBattleDeeds(defender).phaseAttacks++;
}

/**
 * A chosen-center area art (Stormcall) fired with `weapon`. It has no strike events: the
 * cast is the weapon's one strike, hit or empty ground, and each foe its blast dropped
 * (`credits` from PostCombatEffects.areaDamage, `killed`) is one of the weapon's kills.
 * A fall the blast did not make (a Deathburst it set off) is not the weapon's, as in
 * recordCombat. Call once the blast's HP is applied.
 */
export function recordAreaStrike(caster, weapon, credits = []) {
  if (!isDeedUnit(caster)) return;
  bumpItemUsage(weapon, '_strikes');
  for (const credit of Array.isArray(credits) ? credits : []) {
    if (credit?.source === caster && credit.killed && isFoe(credit.victim))
      bumpItemUsage(weapon, '_kills');
  }
}

/**
 * A unit left the field dead. `ctx.terrain` is the killer's terrain name.
 * An enemy that kills a player unit remembers the name (Avenger).
 */
export function recordKill(victim, killer, ctx = {}) {
  if (!victim || !killer) return;
  if (isDeedUnit(victim) && isFoe(killer)) {
    const slain = Array.isArray(killer._slewAllies) ? killer._slewAllies : [];
    if (typeof victim.name === 'string') killer._slewAllies = [...slain, victim.name].slice(-8);
    return;
  }
  if (!isFoe(victim) || !isDeedUnit(killer)) return;
  const b = beginBattleDeeds(killer);
  b.kills++;
  // A reinforcement whose wave pays nothing (a spent ladder) counts as a kill but feeds
  // no record: no terrain or weapon tally, no level gap (docs/specs/dusk-pressure.md).
  if (!isZeroRewardUnit(victim)) {
    if (typeof ctx.terrain === 'string') bump(b.killsByTerrain, ctx.terrain);
    bump(b.killsByWeapon, typeof killer.weapon?.type === 'string' ? killer.weapon.type : null);
    const gap = getXpEffectiveLevel(victim) - getXpEffectiveLevel(killer);
    if (gap > b.maxKillLevelGap) b.maxKillLevelGap = gap;
  }
  if (victim.isBoss) {
    b.bossKills++;
    if (typeof victim.name === 'string' && victim.name)
      b.bossNames = [...b.bossNames, victim.name].slice(-MAX_LIST);
  }
  const slain = Array.isArray(victim._slewAllies) ? victim._slewAllies : [];
  if (slain.some((name) => name !== killer.name)) b.avenged++;
}

/** HP actually restored to someone else by a staff or a healing ability. */
export function recordHeal(healer, amount) {
  const n = count(amount);
  if (!isDeedUnit(healer) || n <= 0) return;
  beginBattleDeeds(healer).healed += n;
}

/** A player unit spent a use of `staff` (a heal, a cure, a warp or a rescue). */
export function recordStaffUse(user, staff) {
  if (!isDeedUnit(user)) return;
  bumpItemUsage(staff, '_casts');
}

/** A dance / refresh that gave an ally another action. */
export function recordRefresh(dancer) {
  if (!isDeedUnit(dancer)) return;
  beginBattleDeeds(dancer).refreshes++;
}

function manhattan(a, b) {
  return Math.abs((a?.col ?? NaN) - (b?.col ?? NaN)) + Math.abs((a?.row ?? NaN) - (b?.row ?? NaN));
}

/**
 * The enemy phase ended (call before any player turn-start effect). Units
 * attacked often enough this phase held their ground; next to the living
 * commander they were its shield. Idempotent per turn.
 * @param {object[]} units  living player units
 * @param {{turn?: number, terrainAt?: (unit) => string|null, commander?: object,
 *          deedsData?: object}} ctx
 */
export function recordEnemyPhaseEnd(units, ctx = {}) {
  const tuning = { ...DEFAULT_TUNING, ...(ctx.deedsData?.tuning || {}) };
  const turn = Number.isFinite(ctx.turn) ? Math.trunc(ctx.turn) : null;
  const commander = ctx.commander && Number(ctx.commander.currentHP) > 0 ? ctx.commander : null;
  for (const unit of Array.isArray(units) ? units : []) {
    if (!isDeedUnit(unit) || !(Number(unit.currentHP) > 0)) continue;
    if (!isObject(unit._battleDeeds)) continue; // never attacked this battle
    const b = beginBattleDeeds(unit);
    if (turn !== null && b.lastPhaseEnd === turn) continue;
    if (turn !== null) b.lastPhaseEnd = turn;
    const attacks = count(b.phaseAttacks);
    b.phaseAttacks = 0;
    // Held: enemy phases in a row under attack. `heldPhases` is the longest
    // run this battle; `heldBestPlaces` where it stood through it.
    if (attacks >= tuning.heldPhaseMinAttacks) {
      let place;
      try {
        place = ctx.terrainAt?.(unit) ?? null;
      } catch {
        place = null;
      }
      b.heldStreak++;
      b.heldPlaces = [...b.heldPlaces, typeof place === 'string' ? place : null].slice(-MAX_LIST);
      if (b.heldStreak > b.heldPhases) {
        b.heldPhases = b.heldStreak;
        b.heldBestPlaces = [...b.heldPlaces];
      }
    } else {
      b.heldStreak = 0;
      b.heldPlaces = [];
    }
    if (attacks <= 0) continue;
    if (
      attacks >= tuning.shieldPhaseMinAttacks &&
      commander &&
      commander !== unit &&
      manhattan(unit, commander) === 1
    )
      b.shieldPhases++;
  }
}

// ── Run state ────────────────────────────────────────────────────────────

function sanitizeEarned(entry) {
  if (!isObject(entry) || typeof entry.id !== 'string' || !entry.id) return null;
  if (typeof entry.epithet !== 'string' || !entry.epithet.trim()) return null;
  const out = {
    id: entry.id.slice(0, 64),
    epithet: entry.epithet.trim().slice(0, 80),
    form: DEED_FORMS.includes(entry.form) ? entry.form : 'the',
    prestige: Math.min(5, Math.max(1, count(entry.prestige) || 1)),
    seq: count(entry.seq),
  };
  if (typeof entry.oath === 'string' && entry.oath.trim())
    out.oath = entry.oath.trim().slice(0, 80);
  const at = entry.awardedAt;
  out.awardedAt = {
    act: typeof at?.act === 'string' ? at.act.slice(0, 32) : null,
    battle: Number.isFinite(at?.battle) ? Math.max(0, Math.trunc(at.battle)) : null,
  };
  return out;
}

/**
 * A clean copy of `unit.deeds`, or null when absent/unusable (legacy units).
 * Saves go through this on load; the result is stable under a second pass.
 */
export function sanitizeUnitDeeds(raw) {
  if (!isObject(raw)) return null;
  const stats = {};
  const rawStats = isObject(raw.stats) ? raw.stats : {};
  for (const key of [...RUN_SUM_KEYS, 'battles']) {
    const n = count(rawStats[key]);
    if (n > 0) stats[key] = n;
  }
  for (const key of RUN_MAP_KEYS) {
    const map = sanitizeCountMap(rawStats[key]);
    if (Object.keys(map).length) stats[key] = map;
  }
  const seen = new Set();
  const earned = [];
  for (const entry of Array.isArray(raw.earned) ? raw.earned : []) {
    const clean = sanitizeEarned(entry);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    earned.push(clean);
  }
  const out = { stats, earned };
  // The player's title choice survives only while it still names an earned deed.
  if (raw.chosenTitle === TITLE_NONE || seen.has(raw.chosenTitle))
    out.chosenTitle = raw.chosenTitle;
  const remembered = sanitizeTitle(raw.remembered);
  if (remembered) out.remembered = remembered;
  out.epithet = titleOf(out);
  if (typeof raw.pledge === 'string' && seen.has(raw.pledge)) out.pledge = raw.pledge;
  if (typeof raw.lastBattle === 'string' && raw.lastBattle)
    out.lastBattle = raw.lastBattle.slice(0, 160);
  if (raw.oathReleased === true && !isObject(raw.oath)) out.oathReleased = true;
  const waiting = raw.waitingOath;
  if (
    !isObject(raw.oath) &&
    isObject(waiting) &&
    typeof waiting.skillId === 'string' &&
    typeof waiting.deedId === 'string'
  )
    out.waitingOath = {
      deedId: waiting.deedId.slice(0, 64),
      skillId: waiting.skillId.slice(0, 64),
      name: typeof waiting.name === 'string' ? waiting.name.slice(0, 80) : '',
      className: typeof waiting.className === 'string' ? waiting.className.slice(0, 80) : '',
    };
  const oath = raw.oath;
  if (isObject(oath) && typeof oath.skillId === 'string' && typeof oath.deedId === 'string') {
    out.oath = {
      deedId: oath.deedId.slice(0, 64),
      skillId: oath.skillId.slice(0, 64),
      name: typeof oath.name === 'string' ? oath.name.slice(0, 80) : '',
      className: typeof oath.className === 'string' ? oath.className.slice(0, 80) : '',
    };
  }
  return out;
}

/** Load-time normalizer for a saved unit (returns the unit). */
export function normalizeUnitDeeds(unit) {
  if (!unit || typeof unit !== 'object') return unit;
  if (unit.deeds === undefined) return unit;
  const clean = sanitizeUnitDeeds(unit.deeds);
  if (clean) unit.deeds = clean;
  else delete unit.deeds;
  return unit;
}

/** Earned deeds of a unit (empty for legacy/no deeds). */
export function earnedDeeds(unit) {
  return Array.isArray(unit?.deeds?.earned) ? unit.deeds.earned : [];
}

/** Run tallies of a unit ({} when none). */
export function deedStats(unit) {
  return isObject(unit?.deeds?.stats) ? unit.deeds.stats : {};
}

/** "14 kills · 3 critical hits · 120 HP healed · 6 battles" (empty when none). */
export function deedTallyText(unit) {
  const s = deedStats(unit);
  const parts = [];
  const add = (n, one, many) => {
    const v = count(n);
    if (v > 0) parts.push(`${v} ${v === 1 ? one : many}`);
  };
  add(s.kills, 'kill', 'kills');
  add(s.crits, 'critical hit', 'critical hits');
  if (count(s.healed) > 0) parts.push(`${count(s.healed)} HP healed`);
  add(s.refreshes, 'dance', 'dances');
  add(s.battles, 'battle', 'battles');
  return parts.join(' · ');
}

/** A deed's definition by id (null when the data no longer has it). */
export function deedDefinition(deedsData, id) {
  return (deedsData?.deeds || []).find((d) => d?.id === id) || null;
}

/**
 * Earned deeds for display, the title first then newest: `{id, name, epithet, form, lore,
 * oath, awardedAt, isTitle}`. Text comes from the stored award (it never
 * changes); name and lore from the data when present.
 */
export function deedsForDisplay(unit, deedsData) {
  const title = unitEpithet(unit);
  const rank = (entry) => (entry.id === title?.id ? 1 : 0);
  return [...earnedDeeds(unit)]
    .sort((a, b) => rank(b) - rank(a) || b.seq - a.seq)
    .map((entry) => {
      const def = deedDefinition(deedsData, entry.id);
      return {
        id: entry.id,
        name: typeof def?.name === 'string' ? def.name : entry.id,
        epithet: entry.epithet,
        form: entry.form,
        lore: typeof def?.lore === 'string' ? def.lore : '',
        oath: entry.oath || null,
        awardedAt: entry.awardedAt || null,
        isTitle: title?.id === entry.id,
      };
    });
}

/** `chosenTitle` value for a unit who goes by name alone. */
export const TITLE_NONE = 'none';

/**
 * The displayed title: the player's choice (`chosen`: an earned deed's id, or
 * TITLE_NONE for none), else the highest prestige, ties to the most recent deed.
 * @returns {{id, text, form} | null}
 */
export function pickEpithet(earned, chosen = null) {
  if (chosen === TITLE_NONE) return null;
  const pick = chosen && (Array.isArray(earned) ? earned : []).find((e) => e?.id === chosen);
  if (pick?.epithet) return { id: pick.id, text: pick.epithet, form: pick.form };
  let best = null;
  for (const entry of Array.isArray(earned) ? earned : []) {
    if (!entry?.epithet) continue;
    if (
      !best ||
      entry.prestige > best.prestige ||
      (entry.prestige === best.prestige && entry.seq >= best.seq)
    )
      best = entry;
  }
  return best ? { id: best.id, text: best.epithet, form: best.form } : null;
}

/**
 * The title a deeds state shows: one of its own deeds', else the one the save remembers the unit
 * by (`remembered`, from an earlier run: words only, no deed and no Oath behind them).
 */
function titleOf(state) {
  if (state.chosenTitle === TITLE_NONE) return null;
  return pickEpithet(state.earned, state.chosenTitle) || state.remembered || null;
}

/** A recruit called back from an earlier run goes by the title they ended it with. */
export function rememberTitle(unit, title) {
  const remembered = sanitizeTitle(title);
  if (!unit || !remembered) return;
  const state = sanitizeUnitDeeds(unit.deeds) || freshDeeds(unit);
  state.remembered = remembered;
  state.epithet = titleOf(state);
  unit.deeds = state;
}

// ── Conditions and tokens ────────────────────────────────────────────────

function placePhrase(terrainName, deedsData) {
  const places = deedsData?.places || {};
  if (typeof terrainName === 'string' && typeof places[terrainName] === 'string')
    return places[terrainName];
  return typeof places.default === 'string' ? places.default : 'the Line';
}

/** "the Emperor", "the Iron Captain", "the Sleeper" (data overrides first). */
export function bossPhrase(name, deedsData = null) {
  if (typeof name !== 'string' || !name.trim()) return 'the Foe';
  const trimmed = name.trim();
  const override = deedsData?.bosses?.[trimmed];
  if (typeof override === 'string' && override) return override;
  if (/^the\s/i.test(trimmed)) return trimmed.replace(/^the/i, 'the');
  return `the ${trimmed}`;
}

/** Most frequent terrain among held phases; ties go to the most recent. */
function heldPlace(places) {
  const list = (Array.isArray(places) ? places : []).map((p) => (typeof p === 'string' ? p : ''));
  const tally = new Map();
  list.forEach((p, i) => {
    const t = tally.get(p) || { n: 0, last: -1 };
    t.n++;
    t.last = i;
    tally.set(p, t);
  });
  let best = null;
  for (const [place, t] of tally) {
    if (!best || t.n > best.n || (t.n === best.n && t.last > best.last)) best = { place, ...t };
  }
  return best?.place || null;
}

function statOk(value, cond) {
  const n = count(value);
  if (Number.isFinite(cond.min) && n < cond.min) return false;
  if (Number.isFinite(cond.max) && n > cond.max) return false;
  return true;
}

/**
 * Evaluate a deed condition. Returns the resolved tokens (an object, possibly
 * empty) when met, or null.
 */
export function evaluateDeedCondition(cond, { battle, run }, deedsData = null) {
  if (!isObject(cond)) return null;
  switch (cond.type) {
    case 'all': {
      const tokens = {};
      for (const part of Array.isArray(cond.of) ? cond.of : []) {
        const t = evaluateDeedCondition(part, { battle, run }, deedsData);
        if (!t) return null;
        Object.assign(tokens, t);
      }
      return Array.isArray(cond.of) && cond.of.length ? tokens : null;
    }
    case 'battleStat': {
      if (!statOk(battle?.[cond.stat], cond)) return null;
      const tokens = {};
      if (cond.stat === 'heldPhases') {
        const where = battle.heldBestPlaces?.length ? battle.heldBestPlaces : battle.heldPlaces;
        tokens.place = placePhrase(heldPlace(where), deedsData);
      }
      if (cond.stat === 'bossKills')
        tokens.boss = bossPhrase(battle.bossNames?.at?.(-1), deedsData);
      return tokens;
    }
    case 'runStat':
      return statOk(run?.[cond.stat], cond) ? {} : null;
    case 'runStatMap': {
      const map = isObject(run?.[cond.stat]) ? run[cond.stat] : {};
      const keys = Array.isArray(cond.keys) ? cond.keys : Object.keys(map);
      const total = keys.reduce((sum, key) => sum + count(map[key]), 0);
      return statOk(total, cond) ? {} : null;
    }
    case 'runStatBest': {
      // The single key with the most counts (ties: alphabetical) that has a
      // phrase in `deedsData[cond.tokens]`; its phrase becomes {weapon}.
      const map = isObject(run?.[cond.stat]) ? run[cond.stat] : {};
      const phrases = isObject(deedsData?.[cond.tokens]) ? deedsData[cond.tokens] : {};
      const ranked = Object.entries(map)
        .filter(([key]) => typeof phrases[key] === 'string')
        .sort((a, b) => count(b[1]) - count(a[1]) || a[0].localeCompare(b[0]));
      const top = ranked[0];
      if (!top || !statOk(top[1], cond)) return null;
      return { weapon: phrases[top[0]] };
    }
    default:
      return null;
  }
}

function resolveTokens(text, tokens) {
  return String(text || '')
    .replace(/\{place\}/g, tokens.place || 'the Line')
    .replace(/\{boss\}/g, tokens.boss || 'the Foe')
    .replace(/\{weapon\}/g, tokens.weapon || 'the Blade')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A deed's title as the Compendium shows it, tokens in their plain form ("Who Held the Line"). */
export function deedTitleExample(deed) {
  return resolveTokens(deed?.epithet?.text, {});
}

function mergeRunStats(stats, battle, { countBattle = true } = {}) {
  for (const key of RUN_SUM_KEYS) {
    const n = count(stats[key]) + count(battle[key]);
    if (n > 0) stats[key] = n;
  }
  for (const key of RUN_MAP_KEYS) {
    const merged = sanitizeCountMap(stats[key]);
    for (const [k, v] of Object.entries(battle[key] || {})) bump(merged, k, count(v));
    if (Object.keys(merged).length) stats[key] = merged;
  }
  if (countBattle) stats.battles = count(stats.battles) + 1;
}

/** Fresh deeds state for a unit (legacy units seed battles from mastery counts). */
function freshDeeds(unit) {
  const fought = isObject(unit?.classBattles)
    ? Object.values(unit.classBattles).reduce((sum, n) => sum + count(n), 0)
    : 0;
  return { stats: fought > 0 ? { battles: fought } : {}, earned: [], epithet: null };
}

/**
 * Fold one unit's battle scratch into its run tallies and award every deed
 * newly met. `fallen`: the unit died in this battle, so deeds marked
 * `survivorsOnly` are out of reach and the battle is not counted (Veteran
 * counts battles survived). Returns the announcements; writes `unit.deeds`
 * and clears the scratch.
 */
function commitUnitDeeds(unit, battle, deeds, deedsData, ctx, { fallen = false } = {}) {
  const state = sanitizeUnitDeeds(unit.deeds) || freshDeeds(unit);
  if (ctx.battleKey && state.lastBattle === ctx.battleKey) {
    delete unit._battleDeeds;
    return [];
  }
  mergeRunStats(state.stats, battle, { countBattle: !fallen });
  const have = new Set(state.earned.map((e) => e.id));
  let seq = state.earned.reduce((max, e) => Math.max(max, e.seq), 0);
  const fresh = [];
  for (const deed of deeds) {
    if (!deed?.id || have.has(deed.id) || !deed.epithet?.text) continue;
    if (fallen && deed.survivorsOnly === true) continue;
    const tokens = evaluateDeedCondition(deed.condition, { battle, run: state.stats }, deedsData);
    if (!tokens) continue;
    const entry = sanitizeEarned({
      id: deed.id,
      epithet: resolveTokens(deed.epithet.text, tokens),
      form: deed.epithet.form,
      prestige: deed.prestige,
      seq: ++seq,
      oath: deed.oathName ? resolveTokens(deed.oathName, tokens) : undefined,
      awardedAt: { act: ctx.act ?? null, battle: ctx.battle ?? null },
    });
    if (!entry) continue;
    have.add(entry.id);
    state.earned.push(entry);
    fresh.push({ entry, deed });
  }
  if (ctx.battleKey) state.lastBattle = String(ctx.battleKey).slice(0, 160);
  state.epithet = titleOf(state);
  unit.deeds = state;
  delete unit._battleDeeds;
  return fresh.map(({ entry, deed }) => ({
    unit,
    unitName: unit.name,
    deedId: entry.id,
    name: typeof deed.name === 'string' ? deed.name : entry.id,
    epithet: entry.epithet,
    form: entry.form,
    lore: typeof deed.lore === 'string' ? deed.lore : '',
    prestige: entry.prestige,
    oath: entry.oath || null,
    oathSkill: typeof deed.oathSkill === 'string' ? deed.oathSkill : null,
    titled: titledName(unit.name, entry),
    isTitle: state.epithet?.id === entry.id,
  }));
}

/**
 * Victory: fold each surviving unit's battle scratch into its run tallies,
 * award every deed newly met, recompute the displayed title and clear the
 * scratch. Idempotent per `ctx.battleKey`. Call BEFORE serializing units for
 * the save; present the returned announcements AFTER the save.
 * @param {object[]} units  every living player unit of the battle (incl. escaped)
 * @param {{deeds: object[]}} deedsData
 * @param {{battleKey?: string, act?: string, battle?: number, deployedCount?: number, fallenCount?: number}} ctx
 * @returns {{unit, deedId, name, epithet, form, lore, prestige, oath, oathSkill,
 *            titled: string, isTitle: boolean}[]}
 */
export function commitBattleDeeds(units, deedsData, ctx = {}) {
  const deeds = Array.isArray(deedsData?.deeds) ? deedsData.deeds : [];
  const living = (Array.isArray(units) ? units : []).filter(
    (u) => isDeedUnit(u) && Number(u.currentHP) > 0,
  );
  const nonLords = living.filter((u) => !u.isLord);
  const deployed = count(ctx.deployedCount);
  const announcements = [];
  for (const unit of living) {
    const battle = sanitizeBattleDeeds(unit._battleDeeds);
    if (nonLords.length === 1 && nonLords[0] === unit && deployed > 0) {
      battle.lastStanding = deployed;
      battle.fallenAllies = count(ctx.fallenCount);
    }
    announcements.push(...commitUnitDeeds(unit, battle, deeds, deedsData, ctx));
  }
  return announcements;
}

// ── The fallen ───────────────────────────────────────────────────────────

const MAX_FALLEN_RECORDS = 64;

/**
 * What a player unit did in this battle before it fell, as plain JSON:
 * `{ name, unitUid?, battleDeeds?, bags? }`. `bags` is what it carried as it
 * fell (`{ inventory, consumables, weapon }`: item copies, `weapon` an index
 * into `inventory`, an item not carried there, or null), so its record keeps
 * the items it really had (a trade, a Poultice drunk) and each item's use
 * counts. Taken at its death, the last moment it can act; null for anyone
 * else. The battle keeps these with its other world state, so a Vision rewind
 * past the death drops the record and a resume keeps it. The accessory is not
 * recorded: it cannot change hands in battle, and its stats live on the unit.
 */
export function fallenBattleRecord(unit) {
  if (!isDeedUnit(unit) || typeof unit.name !== 'string' || !unit.name) return null;
  const record = { name: unit.name };
  if (typeof unit.unitUid === 'string' && unit.unitUid) record.unitUid = unit.unitUid;
  if (isObject(unit._battleDeeds)) record.battleDeeds = sanitizeBattleDeeds(unit._battleDeeds);
  const bags = sanitizeBags({
    inventory: unit.inventory,
    consumables: unit.consumables,
    weapon: unit.weapon
      ? Array.isArray(unit.inventory) && unit.inventory.includes(unit.weapon)
        ? unit.inventory.indexOf(unit.weapon)
        : unit.weapon
      : null,
  });
  if (bags) record.bags = bags;
  return record;
}

const MAX_BAG_ITEMS = 16;
const isItemRecord = (item) => isObject(item) && typeof item.name === 'string' && !!item.name;

/** Clean copies of recorded bags, or null when they are not usable as a whole. */
function sanitizeBags(raw) {
  if (!isObject(raw) || !Array.isArray(raw.inventory)) return null;
  const consumables = Array.isArray(raw.consumables) ? raw.consumables : [];
  const lists = [raw.inventory, consumables];
  if (lists.some((list) => list.length > MAX_BAG_ITEMS || !list.every(isItemRecord))) return null;
  const inventory = raw.inventory.map((item) => structuredClone(item));
  let weapon = null;
  if (Number.isInteger(raw.weapon) && raw.weapon >= 0 && raw.weapon < inventory.length)
    weapon = raw.weapon;
  else if (isItemRecord(raw.weapon)) weapon = structuredClone(raw.weapon);
  return { inventory, consumables: consumables.map((item) => structuredClone(item)), weapon };
}

/** Clean copies of fallen battle records (garbled entries dropped). Never mutates. */
export function normalizeFallenBattleRecords(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list.slice(-MAX_FALLEN_RECORDS) : []) {
    if (!isObject(raw) || typeof raw.name !== 'string' || !raw.name) continue;
    const record = { name: raw.name.slice(0, 80) };
    if (typeof raw.unitUid === 'string' && raw.unitUid) record.unitUid = raw.unitUid.slice(0, 128);
    if (isObject(raw.battleDeeds)) record.battleDeeds = sanitizeBattleDeeds(raw.battleDeeds);
    if (isObject(raw.deeds)) {
      const deeds = sanitizeUnitDeeds(raw.deeds);
      if (deeds) record.deeds = deeds;
    }
    const bags = raw.bags === undefined ? null : sanitizeBags(raw.bags);
    if (bags) record.bags = bags;
    out.push(record);
  }
  return out;
}

/**
 * Add a death record, replacing an earlier one for the same unit (a death is
 * recorded once; a repeated removal keeps the latest). Returns a new list.
 */
export function addFallenBattleRecord(list, record) {
  const records = Array.isArray(list) ? list : [];
  if (!isObject(record)) return [...records];
  const same = (r) =>
    record.unitUid ? r?.unitUid === record.unitUid : !r?.unitUid && r?.name === record.name;
  return [...records.filter((r) => !same(r)), record];
}

/** The record for `unit` (a fallen roster entrant): by unit uid, else a record without one by name. */
export function findFallenBattleRecord(records, unit) {
  const list = Array.isArray(records) ? records : [];
  const uid = typeof unit?.unitUid === 'string' && unit.unitUid ? unit.unitUid : null;
  const byUid = uid ? list.find((r) => r?.unitUid === uid) : null;
  // A legacy unit (or record) without an identity falls back to the name.
  return byUid || list.find((r) => !r?.unitUid && r?.name === unit?.name) || null;
}

/**
 * Victory: fold each fallen unit's battle scratch into the deeds it entered the
 * battle with (`entrantOf(record)`: the roster entrant, or null for a unit
 * that had none), as `record.deeds`. Kills, crits, heals and dances count;
 * survivor-only deeds and the battle itself do not. Idempotent per
 * `ctx.battleKey`. Returns the posthumous awards (for the Compendium; there is
 * no rite for the dead).
 */
export function commitFallenBattleDeeds(records, deedsData, ctx = {}, entrantOf = () => null) {
  const deeds = Array.isArray(deedsData?.deeds) ? deedsData.deeds : [];
  const announcements = [];
  for (const record of Array.isArray(records) ? records : []) {
    if (!isObject(record) || !isObject(record.battleDeeds)) continue;
    const entrant = entrantOf(record) || null;
    const unit = {
      faction: 'player',
      name: record.name,
      deeds: entrant?.deeds,
      classBattles: entrant?.classBattles,
    };
    announcements.push(
      ...commitUnitDeeds(unit, sanitizeBattleDeeds(record.battleDeeds), deeds, deedsData, ctx, {
        fallen: true,
      }),
    );
    record.deeds = unit.deeds;
    delete record.battleDeeds;
  }
  return announcements;
}

/**
 * Give a fallen unit's saved record (the roster entrant, serialized: what it
 * carried as it ENTERED the battle) what it did there before it fell: the
 * deeds `commitFallenBattleDeeds` folded in, and the bags it carried as it
 * fell (items traded away stay with their new owner, a drunk Poultice stays
 * drunk, an item it was given comes with it). A record without bags (none was
 * taken) leaves the entry bags. Returns the unit.
 */
export function applyFallenBattleRecord(unit, record) {
  if (!isObject(unit) || !isObject(record)) return unit;
  if (isObject(record.deeds)) {
    const deeds = sanitizeUnitDeeds(record.deeds);
    if (deeds) unit.deeds = deeds;
  }
  const bags = record.bags === undefined ? null : sanitizeBags(record.bags);
  if (bags) {
    unit.inventory = bags.inventory;
    unit.consumables = bags.consumables;
    unit.weapon = Number.isInteger(bags.weapon) ? bags.inventory[bags.weapon] : bags.weapon;
  }
  return unit;
}

// ── Oaths ────────────────────────────────────────────────────────────────

/**
 * Every Oath the unit could swear on its promotion, the pledged one first, then by
 * prestige (ties: most recent): earned deeds whose oath skill exists and the unit
 * does not already know, one per skill. Empty once an Oath is sworn (one per run).
 * @returns {{deedId, deedName, skillId, skillName, skillDescription, name, pledged, prestige,
 *   seq}[]}
 */
export function promotionOathCandidates(unit, deedsData, skillsData = []) {
  const deeds = unit?.deeds;
  if (!isDeedUnit(unit) || deeds?.oath || deeds?.waitingOath || deeds?.oathReleased) return [];
  const defs = new Map((deedsData?.deeds || []).map((d) => [d?.id, d]));
  const pledge = unit.deeds?.pledge;
  const earned = [...earnedDeeds(unit)].sort(
    (a, b) => (b.id === pledge) - (a.id === pledge) || b.prestige - a.prestige || b.seq - a.seq,
  );
  const known = new Set(Array.isArray(unit.skills) ? unit.skills : []);
  const out = [];
  for (const entry of earned) {
    const def = defs.get(entry.id);
    const skillId = def?.oathSkill;
    if (typeof skillId !== 'string' || known.has(skillId)) continue;
    const skill = (skillsData || []).find((s) => s?.id === skillId);
    if (!skill) continue;
    known.add(skillId);
    out.push({
      deedId: entry.id,
      deedName: typeof def.name === 'string' ? def.name : entry.id,
      skillId,
      skillName: skill.name || skillId,
      skillDescription: skill.description || '',
      name: entry.oath || (def.oathName ? resolveTokens(def.oathName, {}) : `Oath of ${def.name}`),
      pledged: entry.id === pledge,
      prestige: entry.prestige,
      seq: entry.seq,
    });
  }
  return out;
}

/** Oath options in a stable order for a picker (greatest first), whatever is pledged. */
export function oathOptionsInOrder(candidates) {
  return [...(candidates || [])].sort((a, b) => b.prestige - a.prestige || b.seq - a.seq);
}

/**
 * The Oath a promotion would swear: the pledged deed's (see `pledgeOath`), else
 * the highest-prestige candidate. Units swear one Oath per run.
 * @returns {null | {deedId, deedName, skillId, skillName, skillDescription, name, pledged}}
 */
export function promotionOath(unit, deedsData, skillsData = []) {
  return promotionOathCandidates(unit, deedsData, skillsData)[0] || null;
}

/**
 * The player picks which earned deed's Oath the next promotion swears (null clears
 * the pledge, back to the greatest deed). Refused once an Oath is sworn or for a
 * deed the unit has not earned. Returns whether the pledge changed.
 */
export function pledgeOath(unit, deedId) {
  if (!isDeedUnit(unit) || unit.deeds?.oath) return false;
  const state = sanitizeUnitDeeds(unit.deeds);
  if (!state) return false;
  if (deedId == null) {
    if (!state.pledge) return false;
    delete state.pledge;
  } else {
    if (!state.earned.some((e) => e.id === deedId) || state.pledge === deedId) return false;
    state.pledge = deedId;
  }
  unit.deeds = state;
  return true;
}

/**
 * The player picks the title a unit goes by: an earned deed's id, TITLE_NONE, or
 * null for the greatest deed (the default). Returns whether the title changed.
 */
export function chooseTitle(unit, deedId) {
  if (!isDeedUnit(unit)) return false;
  const state = sanitizeUnitDeeds(unit.deeds);
  if (!state) return false;
  if (deedId != null && deedId !== TITLE_NONE && !state.earned.some((e) => e.id === deedId))
    return false;
  const before = state.chosenTitle ?? null;
  if (before === (deedId ?? null)) return false;
  if (deedId == null) delete state.chosenTitle;
  else state.chosenTitle = deedId;
  state.epithet = titleOf(state);
  unit.deeds = state;
  return true;
}

/**
 * Swear the Oath on a player promotion (battle seal, church, roster seal).
 * Call right after promoteUnit so class innates count as known. Silent
 * engine promotions (recruit spawns, colosseum, boss recruits) never call it.
 * It also marks the unit as promoted by the player (`promotedByPlayer`, read by the
 * achievements: engine/AchievementFacts.js), Oath or not.
 * @returns {null | {..., learned: boolean}}
 */
export function applyPromotionOath(unit, gameData = {}) {
  if (unit && typeof unit === 'object') unit.promotedByPlayer = true;
  const oath = promotionOath(unit, gameData.deeds, gameData.skills);
  if (!oath) return null;
  if (!Array.isArray(unit.skills)) unit.skills = [];
  const record = {
    deedId: oath.deedId,
    skillId: oath.skillId,
    name: oath.name,
    className: typeof unit.className === 'string' ? unit.className : '',
  };
  const state = sanitizeUnitDeeds(unit.deeds) || freshDeeds(unit);
  delete state.pledge;
  const waiting = state.waitingOath;
  delete state.waitingOath;
  // Sworn before it is learned: the Oath has a slot of its own (SkillSlots.js), so it is
  // equipped whatever the five hold, and a skill already known on the bench moves into it.
  state.oath = record;
  unit.deeds = state;
  const learned = equipSwornOath(unit) || learnSkill(unit, oath.skillId).learned === true;
  if (learned || unit.skills.includes(oath.skillId)) return { ...oath, learned: true };
  delete state.oath;
  if (waiting) state.waitingOath = waiting;
  unit.deeds = state;
  return { ...oath, learned: false };
}
