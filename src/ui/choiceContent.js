// choiceContent — what the "choose one" screens say, computed without the DOM.
//
// The draft screens (boss recruit, lord arrival, mercenary board, battle
// rewards, blessings, difficulty) compare their options side by side. This
// module turns units, rewards, blessings and difficulty modes into plain
// content: stats against the other candidates (the best of the draft marked),
// growth hints, weapon ranks, trait and skill lines, a quiet "your army lacks"
// cue computed from the roster, a reward's "for whom", a blessing's boon and
// cost. Presentation only: it never mutates a unit, a reward or the run, never
// reads Math.random, and every engine helper it calls is a read.
import { staffRunOptions } from '../engine/StaffBlessings.js';
import { rankRequirementText } from './rosterDisplay.js';
import { traitLines, markLine } from './traitContent.js';
import { epithetText } from '../engine/DeedTitles.js';
import { lentSkillLine } from '../engine/AccessorySkillNames.js';
import { getDisplayLevel, canEquip } from '../engine/UnitManager.js';
import { getStaticCombatStats, getStaffMaxUses } from '../engine/Combat.js';
import { rewardWeaponEligible } from '../engine/LootRewardCommands.js';
import { weaponComparisonRows } from './equipmentComparison.js';
import { classChangeItemTag } from '../engine/TwistedBoons.js';
import { whetstoneTag } from '../engine/SmithsExile.js';
import { romanNumeral } from '../utils/actNames.js';

/** Stats compared on a candidate card, in reading order (HP sits in the identity). */
export const CHOICE_STATS = Object.freeze(['STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK']);
const GROWTH_KEYS = Object.freeze(['HP', ...CHOICE_STATS]);

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export function unitMov(unit) {
  return num(unit?.mov ?? unit?.stats?.MOV);
}

/**
 * The unit's fastest-growing stats (ties keep reading order): the top `count`
 * among growths of at least `min`%. Units without growths (legacy or enemy
 * data) show none rather than guessing.
 */
export function growthHints(unit, { count = 2, min = 40 } = {}) {
  const growths = unit?.growths;
  if (!growths || typeof growths !== 'object') return [];
  return GROWTH_KEYS.map((stat, i) => ({ stat, value: num(growths[stat]), i }))
    .filter((g) => g.value >= min)
    .sort((a, b) => b.value - a.value || a.i - b.i)
    .slice(0, count)
    .map((g) => g.stat);
}

/**
 * Stat rows for a set of units shown together. `best` marks the strict
 * leader of a stat across the draft (never when there is one candidate or
 * the top value is shared by all); `ratio` is the bar length against the
 * draft's highest value (at least 10, so small numbers stay small bars).
 * `marks: false` leaves out the best and grows marks (the bars stay).
 */
export function candidateStatBoard(units, { marks = true } = {}) {
  const list = Array.isArray(units) ? units : [];
  const scale = {};
  const top = {};
  const topCount = {};
  for (const stat of ['HP', ...CHOICE_STATS]) {
    const values = list.map((u) => num(u?.stats?.[stat]));
    const max = values.length ? Math.max(...values) : 0;
    scale[stat] = Math.max(10, max);
    top[stat] = max;
    topCount[stat] = values.filter((v) => v === max).length;
  }
  const comparable = list.length > 1;
  return list.map((unit) => {
    const grows = new Set(growthHints(unit));
    const row = (stat) => {
      const value = num(unit?.stats?.[stat]);
      return {
        stat,
        value,
        ratio: Math.max(0, Math.min(1, value / scale[stat])),
        best:
          marks && comparable && value === top[stat] && topCount[stat] < list.length && value > 0,
        grows: marks && grows.has(stat),
      };
    };
    const maxHp = num(unit?.stats?.HP);
    const current = unit?.currentHP == null ? maxHp : num(unit.currentHP);
    return {
      hp: { ...row('HP'), current, max: maxHp, fill: maxHp > 0 ? current / maxHp : 0 },
      stats: CHOICE_STATS.map(row),
      mov: unitMov(unit),
    };
  });
}

/** Weapon ranks as marks: [{ type, rank: 'P' | 'M', label }]. */
export function weaponMarks(unit) {
  const out = [];
  for (const p of Array.isArray(unit?.proficiencies) ? unit.proficiencies : []) {
    if (!p?.type) continue;
    const master = p.rank === 'Mast';
    out.push({
      type: p.type,
      rank: master ? 'M' : 'P',
      label: `${p.type} ${master ? 'Master' : 'Proficient'}`,
    });
  }
  return out;
}

/**
 * Trait, Mark and skill lines: [{ kind, id, name, text }]. Traits come through
 * TraitSystem's own lookup so trait text changes flow in untouched; the Mark (at most
 * one) follows them.
 */
export function unitLines(unit, gameData = {}) {
  const lines = [];
  // Traits v2: the effect spelled out for this unit ("+1 Mag (the stat it heals with)").
  for (const trait of traitLines(unit, gameData)) {
    lines.push({
      kind: trait.legendary ? 'legend' : 'trait',
      id: trait.id,
      name: trait.name || trait.id,
      text: trait.text || '',
    });
  }
  const mark = markLine(unit, gameData);
  if (mark) lines.push({ kind: 'mark', id: mark.id, name: mark.name, text: mark.text });
  const seen = new Set();
  for (const id of Array.isArray(unit?.skills) ? unit.skills : []) {
    if (typeof id !== 'string' || !id.trim() || seen.has(id)) continue;
    seen.add(id);
    const skill = gameData.skills?.find?.((s) => s.id === id);
    lines.push({
      kind: 'skill',
      id,
      name: skill?.name || id,
      text: skill?.description || '',
    });
  }
  // A skill lent by an accessory: its own line, never one of the equipped list.
  const lent = lentSkillLine(unit, gameData.skills);
  if (lent && !seen.has(lent.id))
    lines.push({
      kind: 'lent',
      id: lent.id,
      name: lent.name,
      text: `${lent.label}${lent.text ? `: ${lent.text}` : ''}`,
    });
  return lines;
}

/** The unit's earned epithet (Deeds & Epithets), or '' when it has none. */
export function choiceEpithet(unit) {
  return epithetText(unit);
}

// ── Roster needs ─────────────────────────────────────────────────────────

/**
 * Army roles a unit covers. Order is the priority a gap is named in: a
 * healer before a flier before a caster, and so on.
 */
export const ROSTER_ROLES = Object.freeze([
  { id: 'healer', lacks: 'a healer', test: (u) => hasWeapon(u, 'Staff') },
  { id: 'flier', lacks: 'a flier', test: (u) => u?.moveType === 'Flying' },
  { id: 'magic', lacks: 'a mage', test: (u) => hasWeapon(u, 'Tome') || hasWeapon(u, 'Light') },
  { id: 'archer', lacks: 'an archer', test: (u) => hasWeapon(u, 'Bow') },
  { id: 'cavalry', lacks: 'cavalry', test: (u) => u?.moveType === 'Cavalry' },
  { id: 'armor', lacks: 'armor', test: (u) => u?.moveType === 'Armored' },
  {
    id: 'dancer',
    lacks: 'a dancer',
    test: (u) => Array.isArray(u?.skills) && u.skills.includes('dance'),
  },
]);

// A weapon role needs the rank and a weapon of that type to use it: a Ranger
// carrying only a sword is not the army's archer, nor a Sage with only a tome its healer.
function hasWeapon(unit, type) {
  if (!Array.isArray(unit?.proficiencies) || !unit.proficiencies.some((p) => p?.type === type))
    return false;
  if (unit.weapon?.type === type) return true;
  return Array.isArray(unit.inventory) && unit.inventory.some((item) => item?.type === type);
}

export function unitRoles(unit) {
  return ROSTER_ROLES.filter((role) => role.test(unit)).map((role) => role.id);
}

/** Role ids nobody in the (living) roster covers. */
export function rosterGaps(roster) {
  const units = (Array.isArray(roster) ? roster : []).filter(Boolean);
  return ROSTER_ROLES.filter((role) => !units.some((u) => role.test(u))).map((r) => r.id);
}

/**
 * The quiet cue for one candidate: the highest-priority gap it would fill,
 * or null. Never ranks candidates against each other, never says "pick".
 */
export function candidateCue(unit, roster) {
  if (!unit) return null;
  const gaps = new Set(rosterGaps(roster));
  const role = ROSTER_ROLES.find((r) => gaps.has(r.id) && r.test(unit));
  return role ? { role: role.id, text: `Your army lacks ${role.lacks}` } : null;
}

/**
 * Everything a candidate card shows, for a set of candidates side by side.
 * `hints: false` (the boss reward) leaves out the advice: no roster cue, no
 * best-in-draft or grows-fast marks.
 */
export function candidateCards(
  units,
  { roster = [], gameData = {}, temperamentOf = null, hints = true } = {},
) {
  const list = Array.isArray(units) ? units : [];
  const board = candidateStatBoard(list, { marks: hints });
  const classes = gameData.classes || [];
  return list.map((unit, i) => {
    const cls = classes.find?.((c) => c?.name === unit?.className);
    let level = unit?.level;
    try {
      level = getDisplayLevel(unit);
    } catch {
      /* legacy units */
    }
    let temperament;
    try {
      temperament = typeof temperamentOf === 'function' ? temperamentOf(unit) || null : null;
    } catch {
      temperament = null;
    }
    return {
      name: String(unit?.name || ''),
      temperament,
      className: unit?.className || '',
      level,
      role: cls?.role || '',
      moveType: unit?.moveType || cls?.moveType || '',
      tier: unit?.tier || cls?.tier || 'base',
      isLord: Boolean(unit?.isLord),
      epithet: choiceEpithet(unit),
      board: board[i],
      weapons: weaponMarks(unit),
      lines: unitLines(unit, gameData),
      cue: hints ? candidateCue(unit, roster) : null,
    };
  });
}

// ── Rewards ──────────────────────────────────────────────────────────────

function attackOf(unit, weapon) {
  try {
    return getStaticCombatStats(unit, weapon).atk;
  } catch {
    return null;
  }
}

// Beside attack, what else the weapon changes against the one the unit holds: attack
// speed, hit and crit as signed changes, a new range in full (weaponComparisonRows, the
// shop's and the roster's comparison). Arts and effects are on the card already; an
// unarmed unit gets attack alone.
const SIDE_LABELS = { as: 'AS', hit: 'Hit', crit: 'Crit' };
function sideChanges(unit, item) {
  // Unarmed: hit and crit from nothing say nothing; "Atk 0 → 13" is the answer.
  if (!unit?.weapon) return [];
  let rows = [];
  try {
    rows = weaponComparisonRows(unit, item, unit.weapon);
  } catch {
    return [];
  }
  const parts = [];
  for (const row of rows) {
    if (SIDE_LABELS[row.id] && row.delta)
      parts.push({
        text: `${SIDE_LABELS[row.id]}\u00a0${row.delta > 0 ? '+' : '\u2212'}${Math.abs(row.delta)}`,
        better: row.delta > 0,
      });
    else if (row.id === 'range')
      parts.push({ text: `Range\u00a0${row.from}\u00a0→\u00a0${row.to}`, better: null });
  }
  return parts;
}

/**
 * "For whom" for a reward: { who, detail, tone } lines a card can show.
 * Weapons name the wielder who gains the most attack (and how many can
 * wield it); staves name the healer with the most uses; forge stones count
 * the weapons that can take them; stat boosters give the stat and amount
 * only (never a recipient). Reads only.
 */
export function rewardForWhom(choice, run) {
  const roster = Array.isArray(run?.roster) ? run.roster : [];
  const item = choice?.item;
  if (!choice || choice.type === 'skip')
    return { who: 'Your vault', detail: 'Gold now, no reward', tone: 'gold' };
  if (choice.type === 'gold') {
    const xp = num(choice.xpAmount);
    return {
      who: xp ? 'Whole army' : 'Your vault',
      detail: xp ? `+${xp} XP to every unit` : 'Added to your vault',
      tone: 'gold',
    };
  }
  if (!item) return null;
  if (choice.type === 'accessory' || item.type === 'Accessory')
    return { who: 'Any unit', detail: 'Equip now or keep in the pool', tone: 'muted' };
  if (item.type === 'Scroll' || item.teachesWeaponArtId)
    return { who: 'Team scrolls', detail: 'Teach it from the roster', tone: 'muted' };
  if (item.type === 'Whetstone' || choice.type === 'forge') {
    // Smith's Exile: a whetstone is offered as ever (the loot stream never moves), marked.
    const exiled = whetstoneTag(run, item);
    if (exiled) return { who: exiled, detail: 'No forging while the exile holds', tone: 'bad' };
    const count = roster.reduce(
      (n, u) =>
        n +
        (u?.inventory || []).filter((w) => {
          try {
            return rewardWeaponEligible(item, w);
          } catch {
            return false;
          }
        }).length,
      0,
    );
    return count
      ? {
          who: `${count} weapon${count === 1 ? '' : 's'} can take it`,
          detail: 'Upgrade a carried weapon',
          tone: 'good',
        }
      : { who: 'No weapon can take it', detail: 'Nothing carried qualifies', tone: 'bad' };
  }
  if (item.type === 'Consumable') {
    // A Sovereign Seal while Kingmaker's Oath forbids it: offered as ever (the loot stream never
    // moves), marked so the card says it can't be used.
    const banned = classChangeItemTag(run, item);
    if (banned) return { who: banned, detail: 'Promote at a church instead', tone: 'bad' };
    if (item.effect === 'statBoost') {
      // No recipient advice: a high growth rate is no reason to take a flat bonus
      // now. The recipient step shows each unit's stat before → after instead.
      const stat = item.stat || '';
      return {
        who: 'Any unit · permanent',
        detail: stat ? `${stat} +${num(item.value) || 1}` : '',
        tone: 'good',
      };
    }
    return { who: 'Any unit', detail: 'Carried or sent to the convoy', tone: 'muted' };
  }
  // Weapons and staves: who can wield it, and who gains the most.
  const wielders = roster.filter((u) => {
    try {
      return Array.isArray(u?.proficiencies) && canEquip(u, item);
    } catch {
      return false;
    }
  });
  if (!wielders.length)
    return {
      who: 'No one can wield it',
      detail: rankRequirementText(item.type, item.rankRequired),
      tone: 'bad',
    };
  const count = `${wielders.length} can wield`;
  if (item.type === 'Staff') {
    const best = wielders
      .map((u) => ({
        u,
        uses: (() => {
          try {
            return getStaffMaxUses(item, u, staffRunOptions(run, u));
          } catch {
            return 0;
          }
        })(),
      })) // prettier-ignore
      .sort((a, b) => b.uses - a.uses)[0];
    return {
      who: `For ${best.u.name}`,
      detail: `${best.uses} use${best.uses === 1 ? '' : 's'} per map · ${count}`,
      tone: 'good',
      unit: best.u.name,
    };
  }
  let best = null;
  for (const u of wielders) {
    const next = attackOf(u, item);
    const now = u.weapon ? attackOf(u, u.weapon) : 0;
    if (next == null) continue;
    const delta = next - (now ?? 0);
    // The biggest gain; on a tie, the hardest hitter.
    if (!best || delta > best.delta || (delta === best.delta && next > best.next))
      best = { u, next, now: now ?? 0, delta };
  }
  if (!best) return { who: count, detail: '', tone: 'muted' };
  // `parts` is the same line in pieces, each marked better / worse / neutral so a card can
  // colour it (the signs and arrows stay in the text: colour is never the only cue).
  const parts = [
    { text: `Atk ${best.now} → ${best.next}`, better: best.delta === 0 ? null : best.delta > 0 },
    ...sideChanges(best.u, item),
    { text: count, better: null },
  ];
  return {
    who: `For ${best.u.name}`,
    detail: parts.map((p) => p.text).join(' · '),
    parts,
    tone: best.delta > 0 ? 'good' : best.delta < 0 ? 'bad' : 'muted',
    unit: best.u.name,
    delta: best.delta,
  };
}

// ── Blessings and difficulty ─────────────────────────────────────────────

export const TIER_NUMERALS = Object.freeze(['', 'I', 'II', 'III', 'IV', 'V']);

/**
 * What a blessing's price is called: a tier IV blessing's fixed 'Pact', a blessing whose own
 * boon carries the cost (Slow Fuse's dip) a 'Price', a twisted earned blessing's 'Twist', a start
 * gift's 'Catch', anything else a rolled 'Cost'. Reads an offer (catalog fields + `rolledCost`)
 * or a held entry's stored `rolledCost`.
 * @param {object|null} blessing - an offer, or `{ rolledCost, intrinsicPrice?, pact?, twist? }`
 * @returns {'Pact'|'Price'|'Twist'|'Catch'|'Cost'}
 */
export function blessingPriceKind(blessing) {
  if (blessing?.twist || blessing?.rolledCost?.kind === 'twist') return 'Twist';
  if (blessing?.rolledCost?.kind === 'gift') return 'Catch';
  if (blessing?.pact || blessing?.rolledCost?.kind === 'pact') return 'Pact';
  if (blessing?.intrinsicPrice || blessing?.rolledCost?.kind === 'intrinsic') return 'Price';
  return 'Cost';
}

/**
 * A blessing as a tarot card: tier numeral, boon, cost (or none), lore. An earned blessing has
 * no tier: it reads "Earned" and its sun shows a star (`mark: 'star'`, drawn by
 * choiceCards.blessingTarotCard: Cinzel, the sun's face, has no star glyph), never a numeral.
 */
export function blessingCardContent(blessing) {
  if (!blessing) return null;
  const earned = blessing.earned === true;
  const tier = earned ? 0 : Math.max(0, Math.min(5, Math.trunc(num(blessing.tier))));
  // A twisted earned card shows its twist where a shrine card shows its price.
  const priceLabel =
    blessing.rolledCost?.label ?? blessing.intrinsicPrice?.label ?? blessing.twist?.label;
  const cost = typeof priceLabel === 'string' && priceLabel.trim() ? priceLabel.trim() : '';
  return {
    id: blessing.id || null,
    name: String(blessing.name || ''),
    tier,
    earned,
    numeral: earned ? '' : TIER_NUMERALS[tier] || String(tier || ''),
    // What the Hollow Sun shows in place of a numeral: a star for an earned blessing.
    mark: earned ? 'star' : null,
    // What the card says of its standing: "Earned", or "Tier III" (empty for an unrated card).
    tierLabel: earned ? 'Earned' : TIER_NUMERALS[tier] ? `Tier ${TIER_NUMERALS[tier]}` : '',
    boon: String(blessing.description || ''),
    cost,
    // Pacts (Forbidden Tome, Scroll Archive) carry a fixed price, named as such.
    pact: Boolean(blessing.pact),
    costLabel: blessingPriceKind(blessing),
    lore: typeof blessing.lore === 'string' ? blessing.lore : '',
  };
}

/**
 * A start gift as the shrine's fourth card (docs/specs/blessings-v3.md §7; engine/StartGifts.js):
 * no tier (it reads "Gift" and its sun holds the gift's icon, `mark: 'icon'`), the boon is what it
 * gives and its foot is the catch, named a 'Catch'.
 */
export function giftCardContent(gift) {
  if (!gift) return null;
  const cost = typeof gift.catch?.label === 'string' ? gift.catch.label.trim() : '';
  return {
    id: gift.id || null,
    name: String(gift.name || ''),
    tier: 'gift',
    earned: false,
    gift: true,
    numeral: '',
    mark: 'icon',
    icon: typeof gift.icon === 'string' ? gift.icon : null,
    tierLabel: 'Gift',
    boon: String(gift.description || ''),
    cost,
    pact: false,
    costLabel: 'Catch',
    lore: typeof gift.lore === 'string' ? gift.lore : '',
  };
}

// Presentation copy for the banners (unknown modes simply show none).
export const DIFFICULTY_TAGLINES = Object.freeze({
  normal: 'The road as it was walked',
  dusk: 'The road runs on past the throne',
  hard: 'The empire answers in kind',
  lunatic: 'Every thread drawn taut',
});

/** The rules behind "more rules", under their headings and in this order. */
const RULE_GROUPS = Object.freeze([
  ['foes', 'Foes'],
  ['bosses', 'Bosses'],
  ['maps', 'Maps'],
  ['army', 'Your army'],
]);
/** This few rules are read on the terms themselves: no button for two lines. */
const RULES_IN_PLACE = 3;

/**
 * A difficulty mode's banner and the terms under it (`mode`: DifficultySelectScene._buildModes).
 *   reward   what the rung pays over the base rate, for its banner ('' when it pays less, or
 *            while it is locked: its banner says how to open it)
 *   road     `{ acts: ['I', 'II', ...], end: 'the Entity', label }`, null without acts
 *   foes     the rung's number cells (DifficultyEngine.modifierRules), and `foesNote`, the few
 *            words that must stand with them
 *   you      the same for the army, ending on the pay the banner leaves out
 *   more     the other rules, `[{ title, lines }]`, with `moreCount`; three or fewer are
 *            `lines` instead
 */
export function difficultyBannerContent(mode, index = 0) {
  const rules = Array.isArray(mode?.rules) ? mode.rules : [];
  const locked = Boolean(mode?.locked);
  const cells = (row) => rules.map((r) => r.cell).filter((cell) => cell?.row === row);
  const pay = cells('pay');
  const onBanner = !locked && pay.length > 0 && pay[0].value.startsWith('+');
  const rest = rules.filter((r) => !r.cell);
  const inPlace = rest.length <= RULES_IN_PLACE;
  return {
    id: mode?.id || '',
    name: String(mode?.label || mode?.name || ''),
    rank: index + 1,
    tagline: DIFFICULTY_TAGLINES[mode?.id] || '',
    reward: onBanner ? `${pay[0].value} Valor and Supply` : '',
    road: difficultyRoad(mode),
    foes: cells('foes'),
    foesNote: rest.find((r) => r.caption)?.caption || '',
    you: [...cells('you'), ...(onBanner ? [] : pay)],
    lines: inPlace ? rest.map((r) => r.text) : [],
    more: inPlace
      ? []
      : RULE_GROUPS.map(([group, title]) => ({
          title,
          lines: rest.filter((r) => r.group === group).map((r) => r.text),
        })).filter((g) => g.lines.length > 0),
    moreCount: inPlace ? 0 : rest.length,
    locked,
    lockReason: mode?.lockReason || '',
  };
}

/** The acts a rung's run walks and who waits at their end (difficulty.json `roadEnd`). */
function difficultyRoad(mode) {
  const acts = (Array.isArray(mode?.acts) ? mode.acts : [])
    .map((act) => /^act(\d+)$/.exec(act)?.[1])
    .filter(Boolean)
    .map((n) => romanNumeral(n));
  if (!acts.length) return null;
  const end = String(mode?.roadEnd || '');
  const span = acts.length > 1 ? `Acts ${acts[0]} to ${acts.at(-1)}` : `Act ${acts[0]}`;
  return { acts, end, label: `The road: ${span}${end ? `, then ${end}` : ''}.` };
}
