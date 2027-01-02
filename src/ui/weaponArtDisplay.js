import {
  getWeaponArtArea,
  getWeaponArtTargeting,
  getEffectiveWeaponArtHpCost,
  getEffectiveWeaponArtMapLimit,
  getWeaponArtTier2Effects,
  getWeaponArtTier5Effects,
  getWeaponArtMissEffects,
  getWeaponArtKillEffects,
  getWeaponArtCombatMods,
} from '../engine/WeaponArtSystem.js';
import { getCombinedEffectivenessMultiplier } from '../engine/Combat.js';

const MOD_LABELS = {
  atkBonus: 'Attack',
  hitBonus: 'Hit',
  critBonus: 'Crit',
  avoidBonus: 'Avoid',
  defBonus: 'Defense',
  resBonus: 'Resistance',
  spdBonus: 'Speed',
  rangeBonus: 'range',
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const tiles = (n) => plural(n, 'tile');
const phases = (n) => plural(n, 'phase');
// A timed buff ends as its owner's phase comes round `n` turns on (TimedWeaponArtBuffs).
const selfBuffSpan = (n) =>
  n <= 1
    ? 'until your next turn'
    : n === 2
      ? 'until the end of your next turn'
      : `until the end of your turn ${n - 1} turns from now`;
const signed = (n) => `${n >= 0 ? '+' : ''}${n}`;
const statList = (values) =>
  Object.entries(values)
    .map(([stat, value]) => `${signed(value)} ${stat}`)
    .join(', ');
const STATUS_MEANING = {
  root: 'it cannot move',
  silence: 'no magic or staves',
  sleep: 'it cannot move or act',
  acid: 'damage each turn',
};

/**
 * An area art's row (docs/specs/aoe-weapon-arts.md §3.4). An area blow is the art's own
 * strike against each victim (its DEF or RES): it always lands and never crits.
 */
export function weaponArtAreaRow(area, targeting = 'normal_attack') {
  const percent = Math.round(area.damage.multiplier * 100);
  // "an 80%", "an 11%", "an 18%": the article follows the spoken number.
  const article = /^(8\d*|11|18)$/.test(String(percent)) ? 'an' : 'a';
  const blow =
    area.damage.kind === 'fixed'
      ? `${area.damage.amount} damage`
      : area.damage.kind === 'stat_share'
        ? `${area.damage.stat} ÷ ${area.damage.divisor} damage`
        : `${article} ${percent}% blow`;
  const cannotKill =
    (area.nonLethal ? ' (cannot kill)' : '') +
    (area.drainPercent > 0
      ? `; heals you ${Math.round(area.drainPercent * 100)}% of the area damage`
      : '');
  if (targeting === 'chosen_center' && area.leap) {
    const range = area.centerRange;
    return {
      label: 'Leap',
      text: `jump to a free tile ${range.min}-${range.max} away, over units: ${blow} to each enemy next to where you land${cannotKill}; no counter`,
    };
  }
  if (targeting === 'chosen_center') {
    const range = area.centerRange;
    const reach =
      range === 'weapon' ? 'within your weapon range' : `${range.min}-${range.max} tiles away`;
    if (area.hitRoll)
      return {
        label: 'Aim',
        text: `pick any tile ${reach}: rolls to hit the foe on it, and each foe beside it at −${area.hitRoll.besidePenalty} Hit; no counter`,
      };
    return {
      label: 'Aim',
      text: `pick any tile ${reach}: ${blow} to each enemy within ${tiles(area.radius)} of it${cannotKill}; no counter`,
    };
  }
  if (area.shape === 'line')
    return {
      label: 'Area',
      text: `${blow} to each enemy up to ${tiles(area.length)} behind the target${area.strikes === 'each_landed' ? ', per hit' : ''}${cannotKill}`,
    };
  if (area.shape === 'cone') {
    const rowText = area.rows
      .map(
        (row, i) =>
          `${row.width} tiles ${i === 0 ? 'behind it' : 'past those'} take ${Math.round(row.multiplier * (area.damage.multiplier || 1) * 100)}%`,
      )
      .join(', ');
    return { label: 'Area', text: `the blow spreads behind the target: ${rowText}${cannotKill}` };
  }
  if (area.shape === 'arc')
    return {
      label: 'Area',
      text: `${blow} to each enemy up to ${tiles(area.width)} either side of the target, as far from you as it is${cannotKill}`,
    };
  if (area.shape === 'around_attacker')
    return {
      label: 'Area',
      text: `${blow} to each other enemy within ${tiles(area.radius)} of you${cannotKill}`,
    };
  const who =
    area.pick === 'lowest_hp_pct' && area.maxTargets === 1
      ? 'the most wounded other enemy'
      : area.maxTargets
        ? `up to ${plural(area.maxTargets, 'other enemy', 'other enemies')}`
        : 'each other enemy';
  return {
    label: 'Area',
    text: `${blow} to ${who} within ${tiles(area.radius)} of the target${cannotKill}`,
  };
}

/**
 * What an art does beyond its numbers, one labelled row per effect: On hit, After
 * combat, On miss, On kill. Rules every art shares (moves need room, the foe still
 * counters first) live in WEAPON_ARTS_HELP, not here.
 * @returns {Array<{label:string, text:string}>}
 */
export function weaponArtEffectRows(art) {
  const rows = [];
  const onHit = (text) => rows.push({ label: 'On hit', text });
  const effects = getWeaponArtTier2Effects(art);
  const self = (target) => target === 'attacker';
  for (const e of effects.afterCombatDamage || [])
    onHit(
      `${self(e.target) ? 'you take' : 'the target takes'} ${e.amount} more damage after combat${e.nonLethal ? ' (cannot kill)' : ''}`,
    );
  for (const e of effects.afterCombatDebuff || [])
    onHit(`${self(e.target) ? 'your' : 'target'} ${e.stat} ${signed(e.amount)} for the battle`);
  for (const e of effects.inflictStatus || []) {
    const meaning = STATUS_MEANING[e.status];
    onHit(
      `${e.status} ${self(e.target) ? 'you' : 'the target'} for ${phases(e.durationPhases)}${meaning ? ` (${meaning})` : ''}`,
    );
  }
  for (const e of effects.postCombatMove || [])
    onHit(
      {
        advance: `step ${tiles(e.distance)} toward the target (into its place only if it fell)`,
        retreat: `step back ${tiles(e.distance)}`,
        swap: 'swap places with the target',
        push: `push the target back ${tiles(e.distance)} (only when next to it)`,
        through: `pass ${tiles(e.distance)} through the target`,
        dash:
          e.distance > 1
            ? `dash on through the target and the ${tiles(e.distance - 1)} behind it, landing as far as ${tiles(e.distance)} past it (only when next to it)`
            : 'dash on through the target, landing on the tile behind it (only when next to it)',
        pushAreaVictims: `push the target and each foe the line hit back ${tiles(e.distance)} (only when next to the target)`,
        ram: `ram the target back up to ${tiles(e.distance)} (only when next to it); if blocked, it and any foe it hits take ${e.collisionDamage}`,
      }[e.mode] || `move (${e.mode})`,
    );
  const area = getWeaponArtArea(art);
  if (area) rows.push(weaponArtAreaRow(area, getWeaponArtTargeting(art)));
  if (area?.binds) {
    onHit(
      `${area.damage.stat} ÷ ${area.damage.divisor} damage no defense lowers, now and as each held phase begins (cannot kill)`,
    );
    onHit(`root for ${phases(area.binds.phases)} (${STATUS_MEANING.root})`);
  }
  if (art?.noFollowUp === true)
    // Never "strikes once": an art of two strikes (Barrage) gives up its follow-up too.
    rows.push({ label: 'Speed', text: 'being faster adds no extra strike' });
  const { allyBuff, allyHeal } = getWeaponArtTier5Effects(art);
  if (allyHeal)
    onHit(
      `allies within ${tiles(allyHeal.radius)} of you heal ${allyHeal.percentOfDamage}% of the damage you dealt`,
    );
  if (allyBuff?.selfOnly)
    onHit(`you get ${statList(allyBuff.stats)} ${selfBuffSpan(allyBuff.durationPhases)}`);
  else if (allyBuff)
    onHit(
      `allies within ${tiles(allyBuff.range)} get ${statList(allyBuff.stats)} for ${phases(allyBuff.durationPhases)}${allyBuff.includeSelf ? ', you included' : ''}`,
    );
  for (const e of effects.setHp || [])
    rows.push({
      label: 'After combat',
      text: `${self(e.target) ? 'your' : "the target's"} HP becomes ${e.value}, hit or miss`,
    });
  const { selfDamageOnMiss } = getWeaponArtMissEffects(art);
  if (selfDamageOnMiss)
    rows.push({
      label: 'On miss',
      text: `you lose ${selfDamageOnMiss} HP per missed strike (cannot kill)`,
    });
  const { killBuff, killMove } = getWeaponArtKillEffects(art);
  if (killBuff)
    rows.push({
      label: 'On kill',
      text: `you get ${statList(killBuff.stats)} for ${phases(killBuff.durationPhases)}`,
    });
  if (killMove?.refresh) rows.push({ label: 'On kill', text: 'you can move and act again' });
  return rows;
}

/** The effect rows as single lines ("On hit: step back 1 tile"), for tooltips. */
export function weaponArtSecondaryDetails(art) {
  return weaponArtEffectRows(art).map((row) => `${row.label}: ${row.text}`);
}

const capitalized = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * The art's effectiveness: "×3 weapon might against flying". With the `weapon` it is used
 * from, the multiplier is the one Combat deals: a weapon already effective against the
 * same foes stacks with the art (Firstwind's Tempest, Endword's Divine Flare: ×5), so
 * those foes read "×5 ... (with the weapon's own)". Empty when the art has none.
 */
export function weaponArtEffectivenessText(art, weapon = null) {
  const effectiveness = art?.combatMods?.effectiveness;
  if (!effectiveness) return '';
  const targets = [
    ...(effectiveness.moveTypes || []).map((label) => ({
      label,
      defender: { moveType: capitalized(String(label)) },
    })),
    ...(effectiveness.classNames || []).map((label) => ({ label, defender: { className: label } })),
  ];
  if (!targets.length) return '';
  const own = effectiveness.multiplier;
  if (!weapon) return `×${own} weapon might against ${targets.map((t) => t.label).join(', ')}`;
  const mods = getWeaponArtCombatMods(art);
  const byMultiplier = new Map();
  for (const target of targets) {
    const multiplier = getCombinedEffectivenessMultiplier(weapon, target.defender, mods);
    if (!byMultiplier.has(multiplier)) byMultiplier.set(multiplier, []);
    byMultiplier.get(multiplier).push(target.label);
  }
  return [...byMultiplier]
    .map(
      ([multiplier, labels]) =>
        `×${multiplier} weapon might against ${labels.join(', ')}${multiplier > own ? " (with the weapon's own)" : ''}`,
    )
    .join(' · ');
}

/** The art's flat bonuses, each with its label: [{ label: 'Attack', value: '+8' }]. */
export function weaponArtBonuses(art) {
  const mods = art?.combatMods || {};
  return Object.entries(MOD_LABELS)
    .filter(([key]) => Number.isFinite(mods[key]) && mods[key] !== 0)
    .map(([key, label]) => ({ label, value: signed(mods[key]) }));
}

/**
 * What the art does to the strike besides its flat bonuses, one phrase each ("3 strikes at
 * 60%", "No counterattack"). `weapon`, when known, is the weapon the art is used from (its
 * effectiveness stacks with the art's).
 */
export function weaponArtStrikeRules(art, { weapon = null } = {}) {
  const mods = art?.combatMods || {};
  const parts = [];
  if (mods.damageMultiplier) parts.push(`×${mods.damageMultiplier} damage`);
  if (mods.multiHit)
    parts.push(
      `${mods.multiHit.count} strikes at ${Math.round(mods.multiHit.damageMultiplier * 100)}%`,
    );
  const effectiveness = weaponArtEffectivenessText(art, weapon);
  if (effectiveness) parts.push(effectiveness);
  if (mods.rangeOverride) parts.push(`Range ${mods.rangeOverride.min}–${mods.rangeOverride.max}`);
  if (mods.statScaling)
    parts.push(`Adds ${mods.statScaling.stat} ÷ ${mods.statScaling.divisor} to Attack`);
  if (mods.foeDefShare > 0)
    parts.push(`Adds ${Math.round(mods.foeDefShare * 100)}% of the foe's Defense to damage`);
  if (mods.foeMaxHpShare > 0)
    parts.push(`Adds ${Math.round(mods.foeMaxHpShare * 100)}% of the foe's max HP to damage`);
  if (mods.drainPercent)
    parts.push(
      `Heals ${Math.round(mods.drainPercent * 100)}% of damage dealt${mods.drainMaxPerHit ? ` (at most ${mods.drainMaxPerHit} HP a hit)` : ''}`,
    );
  if (mods.drainPerHit) parts.push(`Heals ${mods.drainPerHit} HP on each hit that deals damage`);
  for (const [key, label] of Object.entries({
    preventCounter: 'No counterattack',
    ignoreRES: 'Ignores Resistance',
    targetsRES: 'Targets Resistance',
    ignoreTerrainAvoid: 'Ignores terrain Avoid',
    ignoreWeaponTriangle: 'Ignores weapon triangle',
    halfPhysicalDamage: 'Halves physical damage taken',
  }))
    if (mods[key]) parts.push(label);
  if (mods.vengeance) parts.push('Adds your missing HP to damage');
  return parts;
}

/** The art's numbers in one line: "+8 Attack · +10 Hit · 3 strikes at 60%". */
export function weaponArtModsText(art, options = {}) {
  return [
    ...weaponArtBonuses(art).map(({ label, value }) => `${value} ${label}`),
    ...weaponArtStrikeRules(art, options),
  ].join(' · ');
}

/**
 * The art in one line for battle menus, the forecast and roster cards: its numbers,
 * then its effects. No flavour and no rules; those sit behind ⓘ.
 */
export function formatWeaponArtEffects(art, { weapon = null } = {}) {
  if (!art) return '';
  return [weaponArtModsText(art, { weapon }), ...weaponArtSecondaryDetails(art)]
    .filter(Boolean)
    .join(' · ');
}

export function weaponArtCostText(unit, art, options = {}) {
  const cost = getEffectiveWeaponArtHpCost(unit, art, options);
  const base = Math.max(0, Number(art?.hpCost) || 0);
  return `HP cost ${cost}${cost !== base ? ` (base ${base})` : ''}`;
}

/**
 * The " HP-N" tail of a one-line art row (the unit sheet's and the roster's Weapon Arts lists):
 * what the art costs THIS unit now, so Bloodless Art, a Blood Gem and a pact's price show in the
 * row, not the catalog figure. Empty for an art that costs nothing. `options` is the run's
 * `weaponArtRunOptions(run)`.
 */
export function weaponArtHpSuffix(unit, art, options = {}) {
  const cost = getEffectiveWeaponArtHpCost(unit, art, options);
  return cost > 0 ? ` HP-${cost}` : '';
}

/**
 * "2/3 map uses left · 1/1 turn uses left" for this unit. `options` is the run's
 * `weaponArtRunOptions(run)`: Bloodless Art's extra use is part of the limit shown, so the
 * menu says what `canUseWeaponArt` will allow.
 */
export function weaponArtUsesText(unit, art, turnNumber, options = {}) {
  const usage = unit?._battleWeaponArtUsage || {};
  const parts = [];
  const mapLimit = getEffectiveWeaponArtMapLimit(unit, art, options);
  if (mapLimit > 0)
    parts.push(`${Math.max(0, mapLimit - (usage.map?.[art.id] || 0))}/${mapLimit} map uses left`);
  if (Number(art?.perTurnLimit) > 0 && turnNumber != null) {
    const used = usage.turnKey === String(turnNumber) ? usage.turn?.[art.id] || 0 : 0;
    parts.push(`${Math.max(0, art.perTurnLimit - used)}/${art.perTurnLimit} turn uses left`);
  }
  return parts.join(' · ') || 'No usage limit';
}

/** The same limits, said only once some are spent: "1 of 3 left" · "used this turn". */
export function weaponArtUsesLeftText(unit, art, turnNumber, options = {}) {
  const usage = unit?._battleWeaponArtUsage || {};
  const parts = [];
  const mapLimit = getEffectiveWeaponArtMapLimit(unit, art, options);
  const mapUsed = usage.map?.[art.id] || 0;
  if (mapLimit > 0 && mapUsed > 0)
    parts.push(`${Math.max(0, mapLimit - mapUsed)} of ${mapLimit} left this battle`);
  const turnLimit = Number(art?.perTurnLimit) || 0;
  const turnUsed = usage.turnKey === String(turnNumber) ? usage.turn?.[art.id] || 0 : 0;
  if (turnLimit > 0 && turnUsed > 0)
    parts.push(`${Math.max(0, turnLimit - turnUsed)} of ${turnLimit} left this turn`);
  return parts.join(' · ');
}

const RANK_NAMES = { Prof: 'Proficient', Mast: 'Master rank' };

/**
 * What using the art takes: `{ hp: '5 HP', limits: ['3 per battle', '1 per turn'] }`. `mapLimit`:
 * the uses a battle gives one unit, when that may differ from the art's own (Bloodless Art).
 */
export function weaponArtCostParts(art, { mapLimit = art?.perMapLimit } = {}) {
  const limits = [];
  if (mapLimit) limits.push(`${mapLimit} per battle`);
  if (art?.perTurnLimit) limits.push(`${art.perTurnLimit} per turn`);
  return { hp: `${Math.max(0, Number(art?.hpCost) || 0)} HP`, limits };
}

/** The rank an art asks for: "Proficient", "Master rank". */
export const weaponArtRankText = (art) =>
  RANK_NAMES[art?.requiredRank] || art?.requiredRank || RANK_NAMES.Prof;

/** Who can use the art: "Sword · Master rank". */
export function weaponArtNeedsText(art) {
  const types = art.allowedTypes?.length ? art.allowedTypes : [art.weaponType].filter(Boolean);
  return `${types.join(' / ')} · ${weaponArtRankText(art)}`;
}

/**
 * The art's sheet for item details and scrolls, one labelled row each: Cost, Effect,
 * On hit / After combat / On miss / On kill, Needs, then its flavour line (label '').
 * Static copy: never carries last battle's usage counters.
 * @returns {Array<{label:string, text:string}>}
 */
export function weaponArtSheet(art, { weapon = null } = {}) {
  if (!art) return [{ label: '', text: 'Weapon art details unavailable.' }];
  const cost = weaponArtCostParts(art);
  const rows = [{ label: 'Cost', text: [cost.hp, ...cost.limits].join(' · ') }];
  const mods = weaponArtModsText(art, { weapon });
  if (mods) rows.push({ label: 'Effect', text: mods });
  rows.push(...weaponArtEffectRows(art));
  rows.push({ label: 'Needs', text: weaponArtNeedsText(art) });
  if (art.description) rows.push({ label: '', text: art.description });
  return rows;
}

/** The sheet as plain lines ("Cost: 8 HP · 2 per battle"). */
export function weaponArtDetailLines(art, { weapon = null } = {}) {
  return weaponArtSheet(art, { weapon }).map((row) =>
    row.label ? `${row.label}: ${row.text}` : row.text,
  );
}

/** Where a scroll is used, for its first lines. */
const SCROLL_USE = {
  art: 'Use: Roster → Skills → Bind to weapon. Kept until bound.',
  skill: 'Use: Roster → Skills → Teach. Kept until taught.',
};

/** What an art scroll does and where it is used, without the art itself. */
export function weaponArtScrollIntro(scroll, catalog = []) {
  const art = catalog.find((a) => a.id === scroll?.teachesWeaponArtId);
  const types = scroll?.allowedWeaponTypes?.length
    ? scroll.allowedWeaponTypes
    : art?.allowedTypes?.length
      ? art.allowedTypes
      : [art?.weaponType].filter(Boolean);
  return [
    `Weapon art scroll: binds ${art?.name || 'a weapon art'} to one ${types.length ? `${types.join(' / ')} ` : ''}weapon for this run.`,
    SCROLL_USE.art,
  ].join('\n');
}

/**
 * An art scroll in plain lines: the art first, then what the scroll does with it. `use: false`
 * leaves out where to use it, for a card that says so itself.
 */
export function weaponArtScrollText(scroll, catalog = [], { use = true } = {}) {
  const art = catalog.find((a) => a.id === scroll?.teachesWeaponArtId);
  const intro = weaponArtScrollIntro(scroll, catalog).split('\n');
  return [...weaponArtDetailLines(art), '', ...(use ? intro : intro.slice(0, 1))].join('\n');
}

/**
 * A skill scroll's text: the skill's own description, then what the scroll teaches (an action
 * skill says it adds a command, the answer to "is Blink a weapon art?"). `use: false` leaves
 * out where to use it, for a card that says so itself.
 */
export function skillScrollText(scroll, skills = [], { use = true } = {}) {
  const skill = skills.find((s) => s.id === scroll?.skillId);
  const name = skill?.name || scroll?.name?.replace(/ Scroll$/, '') || 'a skill';
  const kind = skill?.trigger === 'action' ? ', a battle command,' : '';
  const about = skill?.description || scroll?.special;
  const lines = about ? [about, ''] : [];
  lines.push(`Skill scroll: teaches ${name}${kind} to one unit.`);
  if (use) lines.push(SCROLL_USE.skill);
  return lines.join('\n');
}
