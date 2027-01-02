// rememberedModel.js - the words and state of the remembered names (docs/specs/remembered-names.md),
// pure: Home Base's Names tab (NamesPanel.js), "Who will you remember?" (RememberMenu.js) and
// the run-end screen draw it. The rules are engine/RememberedNames.js, the commits
// MetaProgressionManager's.
import {
  BOOK_SIZE,
  CALLED_NAMES_UPGRADE,
  CALL_ACTS,
  callOf,
  callsWithin,
  canCallTo,
} from '../engine/RememberedNames.js';
import { titledName } from '../engine/DeedTitles.js';
import { parseWeaponProficiencies, withIndefiniteArticle } from '../engine/UnitManager.js';
import { actLabel } from '../utils/actNames.js';
import { traitLines } from './traitContent.js';

export const NAMES_TAB_LABEL = 'Names';
export const REMEMBER_TITLE = 'Who will you remember?';

const TIMES = ['once', 'twice', 'three times', 'four times', 'five times'];
const timesText = (n) => TIMES[n - 1] || `${n} times`;

/** The Names tab shows once there is someone to remember, or someone remembered. */
export function namesTabVisible(meta) {
  const names = meta?.getRememberedNames?.();
  return Boolean(names?.book.length || names?.pending);
}

/** A unit standing in for a remembered person: enough for their face and their traits' words. */
function standIn(record, className, gameData) {
  const cls = (gameData?.classes || []).find((c) => c.name === className);
  return {
    name: record.name,
    className,
    tier: cls?.tier || 'base',
    moveType: cls?.moveType,
    faction: 'player',
    portraitVariant: record.portraitVariant,
    traits: record.traits,
    skills: [],
    proficiencies: parseWeaponProficiencies(cls?.weaponProficiencies),
  };
}

/** A remembered person (or a candidate) as the menus show them. */
export function personView(record, gameData, { asTheyWere = false } = {}) {
  const className = (asTheyWere && record.promotedClass) || record.className;
  const cls = (gameData?.classes || []).find((c) => c.name === className);
  const unit = standIn(record, className, gameData);
  return {
    name: record.name,
    title: titledName(record.name, record.title),
    className,
    // "Swords (P), Bows (M)" -> "Swords, Bows"
    weapons: String(cls?.weaponProficiencies || '').replace(/\s*\(\w\)/g, ''),
    marched: `Marched with you ${timesText(record.times)}`,
    traits: traitLines(unit, gameData),
    unit,
  };
}

const supply = (n) => `${n.toLocaleString('en-US')} Supply`;

/** The next name a run can call, as an upgrade to buy, or null when all three are open. */
function nextCallOffer(meta, limit) {
  const price = meta.getNextCost?.(CALLED_NAMES_UPGRADE);
  if (!Number.isFinite(price) || price <= 0 || limit >= CALL_ACTS.length) return null;
  return {
    price,
    affordable: meta.canAfford(CALLED_NAMES_UPGRADE),
    label: limit === 1 ? 'Call a second name' : 'Call a third name',
    cost: supply(price),
  };
}

/** Everything the Names tab shows. `focus` is the name whose page is open. */
export function namesPageModel(meta, gameData, focus = null) {
  const state = meta.getRememberedNames();
  const limit = meta.calledNameLimit();
  const calls = callsWithin(state, limit);
  const people = state.book.map((record) => ({
    ...personView(record, gameData),
    act: CALL_ACTS.find((act) => calls[act] === record.name) || null,
  }));
  const byName = (name) => people.find((p) => p.name === name) || null;
  const open = byName(focus) || people.find((p) => p.act) || people[0] || null;
  const used = Object.keys(calls).length;
  return {
    limit,
    used,
    size: BOOK_SIZE,
    acts: CALL_ACTS.map((act) => ({ act, label: actLabel(act), person: byName(calls[act]) })),
    people,
    open,
    choices: open && callChoices(state, calls, open, limit),
    pending: state.pending?.candidates.length || 0,
    offer: nextCallOffer(meta, limit),
  };
}

/**
 * Where the open person can be called: each act their class is found in, and nowhere. An act
 * someone else holds says whom it would take the place of; one that would need another name to
 * call is off, and with one name to call any act simply takes the other's place.
 */
function callChoices(state, calls, person, limit) {
  const record = state.book.find((r) => r.name === person.name);
  const used = Object.keys(calls).length;
  const acts = CALL_ACTS.filter((act) => canCallTo(record, act)).map((act) => {
    const holder = calls[act] && calls[act] !== person.name ? calls[act] : null;
    const replaced =
      holder || (limit === 1 && !person.act && used ? Object.values(calls)[0] : null);
    return {
      act,
      label: actLabel(act),
      on: person.act === act,
      replaces: replaced,
      off: !person.act && !replaced && used >= limit,
    };
  });
  return [...acts, { act: null, label: 'Not called', on: !person.act, replaces: null, off: false }];
}

/** The open choice of the last run, for RememberMenu, or null when none is waiting. */
export function rememberChoiceModel(meta, gameData) {
  const { pending, book } = meta.getRememberedNames();
  if (!pending) return null;
  return {
    people: pending.candidates.map((record) => ({
      ...personView(record, gameData, { asTheyWere: true }),
      fallen: record.fallen,
      battles: `${record.battles} battles`,
      returns: `Comes back as ${withIndefiniteArticle(record.className)} at the usual level, without this run’s skills or gear.`,
    })),
    book: book.map((record) => personView(record, gameData)),
    full: book.length >= BOOK_SIZE,
  };
}

/** What happened when someone was remembered: where they will be met. */
export function rememberedNote(meta, name) {
  const act = callOf(meta.getRememberedNames(), name);
  return act
    ? `Called to ${actLabel(act)} of your next run.`
    : 'Call them from Names at Home Base.';
}

/** Why a change was refused, in words. */
export function namesBlockText(reason) {
  switch (reason) {
    case 'save_failed':
      return 'Could not save. Please try again.';
    case 'limit':
      return 'Every call is in use. Take someone else’s act.';
    case 'unaffordable':
      return 'Not enough Supply.';
    default:
      return 'That name can’t be called there.';
  }
}
