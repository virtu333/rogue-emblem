// FinaleRally — who answers when the Entity's finale starts, and with what line.
//
// Pure (no Phaser, no RNG stream): picks are hashed from the run seed, so a
// run always hears the same rally. Lines live in dialogue.json `finaleRally`:
//
//   lords.<Lord>.open     the first speaker (the commander, when on the field)
//   lords.<Lord>.lines    general rally lines
//   lords.<Lord>.reply    { <Other lord>: line } — answering whoever just spoke
//   lords.<Lord>.memory   this save has met the Entity before (the loop)
//   lords.<Lord>.herald   the run listened to the Herald of the Hollow Sun (events.json
//                         `hollow_herald`, flag `heard_herald`); the caller plays it on Black Sun
//   lords.<Lord>.wounded  the speaker is below half HP
//   lords.<Lord>.fallen   someone fell earlier this run ({fallen})
//   lords.<Lord>.glass    the run broke the Lieutenant's glass on the way down (the Descent's
//                         gate, Nightfall and Black Sun: NarrativeDirector.glassBrokenOf)
//   lords.<Lord>.riteBroken / riteAnswered
//                         the Rite stood at that tier when the army came down (engine/Rite.js;
//                         Spoken, the tier that changes nothing, has no line of its own)
//
// When the run has lost someone, one answering lord always speaks for them;
// when the save remembers the Entity, another carries the memory; when the run heard the
// Herald, a third (when one is left) carries that; then the glass, then the Rite's tier. The
// Rite, a state of this run, is never lost for want of a speaker: with no answering lord left,
// the closer (Sera) carries it, so her rite lines close a rally as well as they answer one.
//   lords.Sera.close      Sera, whose sight the Thread is, speaks last
//   recruits.<temperament> up to two recruits (the strongest) join in ({leader})
//
// Order: the commander opens, the other lords follow as they stand, then the
// recruits, and Sera closes. At most RALLY_MAX_LINES, so the rally ends inside
// the finale's first strain.

import { temperamentFor, voiceHash } from './UnitVoice.js';
import { flagValue } from './EventSystem.js';
import { isDifficultyAtLeast } from './DifficultyEngine.js';
import { trueNameOf } from './TakenNames.js';

export const RALLY_MAX_LINES = 7;
export const RALLY_MAX_RECRUITS = 2;
// a line that says the Entity is bleeding only plays once it has been wounded
// (turn pressure can start the finale before anyone lands a blow)
const WOUND_WORDS = /\b(bleed|bleeds|bleeding|bled)\b/i;

function usable(list, { hurt }) {
  if (!Array.isArray(list)) return [];
  return list.filter((l) => typeof l === 'string' && l.trim() && (hurt || !WOUND_WORDS.test(l)));
}

function pick(list, key) {
  return list.length ? list[voiceHash(key) % list.length] : null;
}

function chance(key, percent) {
  return voiceHash(key) % 100 < percent;
}

function fill(line, tokens) {
  return line
    .replaceAll('{fallen}', tokens.fallen ?? '')
    .replaceAll('{leader}', tokens.leader ?? '')
    .replaceAll('{name}', tokens.name ?? '');
}

/**
 * Whether the rally carries the Herald's memory: the run listened to him (`heard_herald`) and
 * plays on Black Sun, the one rung where he is more than a story.
 */
export function heraldHeard(storyFlags, difficultyId) {
  return (
    Boolean(flagValue(storyFlags, 'heard_herald')) && isDifficultyAtLeast(difficultyId, 'lunatic')
  );
}

/** The rally's key for a Rite tier's lines (no line for a tier that changes nothing). */
const RITE_LINE_KEYS = Object.freeze({ broken: 'riteBroken', answered: 'riteAnswered' });

/** The pool key the Rite's tier speaks from, or null (no Rite, or Spoken). */
export function riteLineKey(riteBand) {
  return (typeof riteBand === 'string' && RITE_LINE_KEYS[riteBand]) || null;
}

const alive = (u) => u?.faction === 'player' && Number(u.currentHP) > 0;
const belowHalf = (u) => Number(u?.stats?.HP) > 0 && Number(u.currentHP) * 2 < Number(u.stats.HP);

/**
 * The speakers, in order: [{ unit, role: 'open' | 'lord' | 'recruit' | 'close' }].
 */
export function finaleRallySpeakers(units, { pool = null, commander = null } = {}) {
  const lordsPool = pool?.lords || {};
  const recruitsPool = pool?.recruits || {};
  const list = Array.isArray(units) ? units : [];
  const lords = list.filter((u) => u?.isLord && alive(u) && lordsPool[trueNameOf(u)]);
  const hasRecruitLines = Object.values(recruitsPool).some((l) => Array.isArray(l) && l.length);
  const recruits = hasRecruitLines
    ? list
        .filter((u) => !u?.isLord && alive(u) && typeof u.name === 'string')
        .sort(
          (a, b) => (Number(b.level) || 0) - (Number(a.level) || 0) || (a.name < b.name ? -1 : 1),
        )
        .slice(0, RALLY_MAX_RECRUITS)
    : [];
  const opener =
    lords.find((u) => trueNameOf(u) === commander) ||
    lords.find((u) => trueNameOf(u) !== 'Sera') ||
    lords[0];
  const sera = lords.find((u) => trueNameOf(u) === 'Sera' && u !== opener && lordsPool.Sera?.close);
  const middle = [...lords.filter((u) => u !== opener && u !== sera), ...recruits];
  const room = RALLY_MAX_LINES - (opener ? 1 : 0) - (sera ? 1 : 0);
  const out = [];
  if (opener) out.push({ unit: opener, role: 'open' });
  for (const unit of middle.slice(0, Math.max(0, room))) {
    out.push({ unit, role: unit.isLord ? 'lord' : 'recruit' });
  }
  if (sera) out.push({ unit: sera, role: 'close' });
  return out;
}

/**
 * The rally: [{ unit, speaker, line, category }] in speaking order.
 * @param {object} opts
 * @param {object[]} opts.units      the living battle units (player side is used)
 * @param {object} opts.pool         dialogue.json finaleRally
 * @param {object} [opts.voice]      dialogue.json unitVoice (recruit temperaments)
 * @param {string} [opts.commander]  the run's commander (opens the rally)
 * @param {number} [opts.seed]       the run seed
 * @param {boolean} [opts.memory]    this save has met the Entity before
 * @param {boolean} [opts.herald]    the run listened to the Herald (the caller decides the rung)
 * @param {string[]} [opts.fallen]   names of units lost earlier this run (lords first)
 * @param {boolean} [opts.hurt]      the Entity has been wounded
 * @param {boolean} [opts.glass]     the run broke the Lieutenant's glass at the gate
 * @param {string|null} [opts.riteBand] the Rite's tier ('broken' | 'spoken' | 'answered'), or null
 */
export function composeFinaleRally({
  units,
  pool,
  voice = null,
  commander = null,
  seed = 0,
  memory = false,
  herald = false,
  fallen = [],
  hurt = true,
  glass = false,
  riteBand = null,
} = {}) {
  const lordsPool = pool?.lords || {};
  const speakers = finaleRallySpeakers(units, { pool, commander });
  const fallenName = (Array.isArray(fallen) ? fallen : []).find(
    (n) => typeof n === 'string' && n.trim(),
  );
  const leader = commander || speakers.find((s) => s.role === 'open')?.unit?.name || null;
  const s = seed >>> 0;
  // The run's memories are never left to chance: one answering lord speaks
  // for the fallen, another (when there is one) for the loop.
  const answering = speakers.filter((x) => x.role === 'lord').map((x) => x.unit);
  const pickOne = (list, tag) =>
    list.length ? list[voiceHash(`${s}|finale|${tag}`) % list.length] : null;
  const forFallen = fallenName ? pickOne(answering, 'fallen') : null;
  const forMemory = memory
    ? pickOne(
        answering.filter((u) => u !== forFallen),
        'memory',
      )
    : null;
  const forHerald = herald
    ? pickOne(
        answering.filter((u) => u !== forFallen && u !== forMemory),
        'herald',
      )
    : null;
  const free = (u) => u !== forFallen && u !== forMemory && u !== forHerald;
  const forGlass = glass ? pickOne(answering.filter(free), 'glass') : null;
  const riteKey = riteLineKey(riteBand);
  const closer = speakers.find((x) => x.role === 'close')?.unit || null;
  const speaksRite = (u) =>
    Boolean(u) && usable(lordsPool[trueNameOf(u)]?.[riteKey], { hurt }).length > 0;
  const forRite = riteKey
    ? pickOne(
        answering.filter((u) => free(u) && u !== forGlass && speaksRite(u)),
        'rite',
      ) || (speaksRite(closer) ? closer : null)
    : null;
  const out = [];
  let prev = null;
  for (const { unit, role } of speakers) {
    const name = trueNameOf(unit);
    const key = (cat) => `${s}|finale|${name}|${cat}`;
    let category = null;
    let line = null;
    const choose = (cat, list) => {
      if (line) return;
      const l = pick(list, key(cat));
      if (l) {
        line = l;
        category = cat;
      }
    };
    if (role === 'recruit') {
      const temper = temperamentFor(unit, { voice, seed: s });
      const personal = usable(pool?.specialChars?.[unit.specialCharId], { hurt });
      const own = personal.length ? personal : usable(pool?.recruits?.[temper], { hurt });
      const any = Object.values(pool?.recruits || {}).flatMap((l) => usable(l, { hurt }));
      choose('recruit', own.length ? own : any);
    } else {
      const lp = lordsPool[name] || {};
      const opt = (list) => usable(list, { hurt });
      if (role === 'open') choose('open', opt(lp.open));
      // the speaker given the Rite is never also given another memory (or is the closer)
      if (unit === forRite) choose('rite', opt(lp[riteKey]));
      if (role === 'close') choose('close', opt(lp.close));
      if (unit === forFallen) choose('fallen', opt(lp.fallen));
      if (unit === forMemory) choose('memory', opt(lp.memory));
      if (unit === forHerald) choose('herald', opt(lp.herald));
      if (unit === forGlass) choose('glass', opt(lp.glass));
      // answer whoever just spoke, most of the time
      const reply = prev?.isLord ? lp.reply?.[trueNameOf(prev)] : null;
      if (role === 'lord' && reply && chance(key('reply'), 67)) choose('reply', opt([reply]));
      if (belowHalf(unit) && chance(key('wounded'), 60)) choose('wounded', opt(lp.wounded));
      choose('lines', opt(lp.lines));
    }
    if (line) {
      out.push({
        unit,
        speaker: name,
        category,
        line: fill(line, { fallen: fallenName, leader, name }),
      });
      prev = unit;
    }
  }
  return out;
}
