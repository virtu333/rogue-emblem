// What a Compendium entry says, in parts, so each kind of text has a look of its own
// (referenceDetail.js draws them): the numbers, what it does, its weapon arts, its story.
// Pure. The entry's searchable text comes from the same parts (detailLines).
//
// A detail is `{ kicker, meta, parts }`. `kicker` says what the thing is (an item's comes
// from its keyword row instead), `meta` a few short facts: what it needs, what it costs. A boss's
// page adds `portrait` and `progress`. Parts, in order:
//   { kind: 'stats', title?, rows: [{ label, value }] }
//   { kind: 'text', text }            what it does
//   { kind: 'fact', label, text }     one labelled row
//   { kind: 'art', art, weapon? }     a weapon art; `titled: false` where the entry is the art
//   { kind: 'clue', ... }            a blank of a boss's page (profilePageModel.js)
//   { kind: 'lore', text }            its story, or a mystery page's riddle
//   { kind: 'note', text }            a quiet closing line ("12 of 40 found.")

import { clueParts } from './profilePageModel.js';
import { itemKeywords } from '../engine/ItemKeywords.js';
import { isClassClosed } from '../engine/ClosedContent.js';
import { playerBattleUses } from '../engine/WeaponUses.js';
import { formatAccessoryDetail } from '../utils/accessoryText.js';
import { actLabel, romanNumeral } from '../utils/actNames.js';
import { formatUses, getConsumableDescription } from '../utils/consumableText.js';
import { rankRequirementText } from './rosterDisplay.js';
import { resolveWeaponArtIds } from './WeaponArtVisibility.js';
import { weaponArtDetailLines } from './weaponArtDisplay.js';
import { withCommas } from '../utils/numberText.js';

const text = (value) => (value ? [{ kind: 'text', text: String(value) }] : []);
const fact = (label, value) => (value ? [{ kind: 'fact', label, text: String(value) }] : []);
const lore = (value) => (value ? [{ kind: 'lore', text: String(value) }] : []);
const said = (...facts) => facts.filter(Boolean);
const dotted = (...parts) => said(...parts).join(' · ');
const capitalized = (word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : '');
const gold = (price) => (Number(price) > 0 ? `${withCommas(price)} gold` : '');
const artById = (gameData, id) => (gameData?.weaponArts?.arts || []).find((a) => a.id === id);

/**
 * Tags whose few words are the whole rule. The others ("Pushes", "Wind gust") name a rule
 * that needs its sentence, which only a mouse could read (the tag's title).
 */
const TAG_SAYS_IT_ALL = new Set([
  'crit',
  'effective',
  'sunder',
  'thrown',
  'closeBow',
  'longRange',
  'noDisadvantage',
  'counter',
  'equipped',
  'perBattle',
]);

/** The weapon's rule in a sentence, or '' where its numbers and tags already say it. */
export function weaponRuleText(item) {
  const special = item?.special || '';
  // An Epic's rules (and Daybreak's) are written out once, in full.
  if (item?.rules) return special;
  const tags = itemKeywords(item);
  if (!tags.length) return special;
  return tags
    .filter((tag) => !TAG_SAYS_IT_ALL.has(tag.id))
    .map((tag) => tag.title)
    .join(' ');
}

/** A combat weapon's numbers as rows, spelled out. `uses` (a holder's "12/20") joins them. */
export function weaponStatRows(item, { uses = null } = {}) {
  return [
    ['Might', item.might],
    ['Hit', item.hit],
    ['Crit', item.crit],
    ['Weight', item.weight],
    ['Range', item.range],
    ...(uses ? [['Uses', uses]] : []),
  ].map(([label, value]) => ({ label, value: String(value ?? '-') }));
}

function weaponDetail(item, gameData) {
  if (item.type === 'Scroll') return scrollDetail(item, gameData);
  const needs = item.rankRequired ? rankRequirementText(item.type, item.rankRequired) : '';
  // Its rule and its story belong to the weapon; its arts come after, each on its own card.
  const story = [...text(weaponRuleText(item)), ...lore(item.lore)];
  for (const id of resolveWeaponArtIds(item, gameData?.weaponArts?.arts || [])) {
    const art = artById(gameData, id);
    if (art) story.push({ kind: 'art', art, weapon: item });
  }
  // A staff strikes nothing: its reach is the only number that matters.
  if (item.type === 'Staff')
    return { meta: said(needs, `Range ${item.range ?? 1}`, gold(item.price)), parts: story };
  const rows = weaponStatRows(item, { uses: playerBattleUses(item) });
  return { meta: said(needs, gold(item.price)), parts: [{ kind: 'stats', rows }, ...story] };
}

function scrollDetail(item, gameData) {
  const art = item.teachesWeaponArtId ? artById(gameData, item.teachesWeaponArtId) : null;
  const skill = item.skillId ? (gameData?.skills || []).find((s) => s.id === item.skillId) : null;
  const taught = art?.name || skill?.name || item.name.replace(/ Scroll$/, '');
  return {
    kicker: item.teachesWeaponArtId ? 'Weapon art scroll' : 'Skill scroll',
    meta: said(gold(item.price)),
    parts: [
      ...(art ? [{ kind: 'art', art }] : fact('Teaches', taught)),
      ...text(skill?.description),
      ...lore(item.lore),
    ],
  };
}

const FORGE_TEXT = {
  choice: 'Forges a weapon: you choose the stat',
  might: 'Forges a weapon: +1 Might',
  crit: 'Forges a weapon: +5 Crit',
  hit: 'Forges a weapon: +5 Hit',
  weight: 'Forges a weapon: -1 Weight',
};

function itemDetail(item) {
  let does = '';
  let uses = '';
  // Accessories read as they do in the shop and roster ("+2 Def · +10 Avoid when on a
  // forest tile"), not as effect codes.
  if (item.type === 'Accessory') does = formatAccessoryDetail(item);
  else if (item.effect) {
    does = getConsumableDescription(item) || item.effect;
    uses = formatUses(item);
  } else if (item.forgeStat) does = FORGE_TEXT[item.forgeStat] || 'Forges a weapon';
  else if (item.imbueId) does = item.description || 'A blessing for one weapon';
  return {
    kicker: item.type || '',
    meta: said(uses, gold(item.price)),
    parts: [...text(does), ...lore(item.lore)],
  };
}

const SKILL_KINDS = {
  passive: 'Passive',
  'passive-aura': 'Aura',
  'on-combat-start': 'In combat',
  'on-attack': 'On attack',
  'on-defend': 'On defense',
  'on-kill': 'On a kill',
  'on-turn-start': 'Each turn',
  action: 'Battle command',
};

/** When a skill acts, in a word or two ("Aura", "On a kill"); '' for an unknown one. */
export const skillKindText = (skill) => SKILL_KINDS[skill?.trigger] || '';

const skillDetail = (item) => ({
  kicker: skillKindText(item),
  parts: [...text(item.description), ...lore(item.lore)],
});

function artDetail(item, { carriedBy = '' } = {}) {
  const scroll = !item.legendaryWeaponIds?.length;
  return {
    kicker: item.weaponType ? `${item.weaponType} art` : 'Weapon art',
    meta: said(scroll && item.unlockAct && `Found from ${actLabel(item.unlockAct)}`),
    parts: [{ kind: 'art', art: item, titled: false }, ...fact('Carried by', carriedBy)],
  };
}

const STATS = ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK', 'MOV'];
const baseStatRows = (base) =>
  STATS.filter((stat) => Number.isFinite(base[stat])).map((stat) => ({
    label: stat,
    value: String(base[stat]),
  }));
const bonusRows = (bonuses) =>
  STATS.filter((stat) => bonuses[stat]).map((stat) => ({
    label: stat,
    value: `${bonuses[stat] > 0 ? '+' : ''}${bonuses[stat]}`,
  }));

function classDetail(item) {
  const profs = [item.weaponProficiencies || []].flat().join(' / ');
  const promotesTo = [item.promotesTo || []]
    .flat()
    .filter((name) => !isClassClosed(name))
    .join(' / ');
  const stats = item.baseStats
    ? { kind: 'stats', title: 'Starts at', rows: baseStatRows(item.baseStats) }
    : { kind: 'stats', title: 'On promotion', rows: bonusRows(item.promotionBonuses || {}) };
  return {
    kicker: dotted(item.tier && `${capitalized(item.tier)} class`, item.moveType),
    parts: [
      ...(stats.rows.length ? [stats] : []),
      ...fact('Wields', profs),
      ...fact('Promotes to', promotesTo),
      ...fact('Promotes from', promotesTo ? '' : item.promotesFrom),
      ...lore(item.lore),
    ],
  };
}

function lordDetail(item, { remark = '', legendaryTraits = [], profile = null, ...page } = {}) {
  const [skillName, ...skillText] = String(item.personalSkill || '').split(': ');
  return {
    kicker: dotted(item.class, item.promotedClass && `promotes to ${item.promotedClass}`),
    parts: [
      { kind: 'stats', rows: baseStatRows(item.baseStats || {}) },
      ...fact('Wields', item.weapon || item.promotionWeapons),
      ...fact(skillText.length ? skillName : 'Skill', skillText.join(': ') || skillName),
      ...fact('Trait', 'One random trait per run. See Roster for the current trait.'),
      ...legendaryTraits.flatMap((trait) =>
        fact(
          `Legendary trait: ${trait.name}`,
          `${trait.description} 5% chance on a new lord; Valor upgrades raise this to 10% / 15%. Replaces the ordinary trait.`,
        ),
      ),
      ...lore(item.bio),
      ...lore(remark),
      ...(profile ? clueParts(profile, page) : []),
    ],
    ...(profile && pageHead(profile)),
  };
}

/** What a page with blanks adds to its entry's heading (profilePageModel.js). */
const pageHead = ({ portrait, filled, total }) => ({ portrait, progress: { filled, total } });

const blessingDetail = (item) => ({
  kicker: item.earned === true ? 'Earned blessing' : `Tier ${romanNumeral(item.tier)} blessing`,
  parts: [...text(item.description), ...lore(item.lore)],
});

const affixDetail = (item) => ({
  kicker: `Tier ${romanNumeral(item.tier)} affix`,
  parts: text(item.description),
});

function foeDetail(item, { modeName = (id) => id, gameData, ask, read } = {}) {
  if (item._kind !== 'boss')
    return {
      kicker: dotted(item.tier && `${capitalized(item.tier)} class`, item.moveType),
      parts: lore(item.lore),
    };
  // finalBoss entries are difficulty-gated variants: say which modes meet them.
  const modes = Array.isArray(item.difficultyFilter)
    ? item.difficultyFilter.map(modeName).join(', ')
    : '';
  const detail = {
    kicker: item.epithet || '',
    meta: said(item._actLabel, item.className, `Level ${item.level ?? '?'}`),
    parts: [...fact('Met on', modes), ...lore(item.lore)],
  };
  const { profile } = item;
  if (!profile) return detail;
  // A boss with a story: his portrait, how full the page is, its clues.
  Object.assign(detail, pageHead(profile));
  detail.parts.push(...clueParts(profile, { gameData, ask, read }));
  return detail;
}

const DETAILS = {
  weapons: (item, { gameData }) => weaponDetail(item, gameData),
  items: itemDetail,
  skills: skillDetail,
  weaponArts: artDetail,
  classes: classDetail,
  lords: lordDetail,
  blessings: blessingDetail,
  affixes: affixDetail,
  foes: foeDetail,
};

/**
 * The detail of an entry of the Compendium tab `key`, or null for a tab whose entries are
 * plain lines. `context` is what the entry needs beyond itself: `gameData`, a lord's
 * `remark` and `legendaryTraits`, an art's `carriedBy`, a boss's `modeName`.
 */
export function referenceDetail(key, item, context = {}) {
  return DETAILS[key]?.(item, context) || null;
}

/** The detail as plain lines: what search reads. */
export function detailLines(detail) {
  const lines = [detail.kicker, dotted(...(detail.meta || []))];
  for (const part of detail.parts) {
    if (part.kind === 'stats')
      lines.push(part.rows.map(({ label, value }) => `${label} ${value}`).join(' · '));
    else if (part.kind === 'art') {
      if (part.titled !== false) lines.push(`Weapon art: ${part.art.name}`);
      lines.push(...weaponArtDetailLines(part.art, { weapon: part.weapon }));
    } else if (part.kind === 'fact') lines.push(`${part.label}: ${part.text}`);
    else if (part.kind === 'clue')
      lines.push([`${part.label}:`, part.source, part.text].filter(Boolean).join(' '));
    else lines.push(part.text);
  }
  return lines.filter(Boolean);
}
