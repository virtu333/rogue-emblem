// BlessingEngine.js - Wave 6 blessing validation and deterministic option selection.
// Pure functions, no scene dependency.
//
// Contract v3 (docs/specs/blessings-v3.md §3): prices come from a named `priceCatalog`, each
// with a point value. A tier II-III blessing names its candidate `prices` (a catalog id, or an
// array of ids paid together); a tier IV blessing carries a fixed `pact` (catalog ids). Every
// candidate's points sit inside its tier's `tierBands`. Offers draw slots 2+ by tier
// (`offerWeights`), never two of one tier. A v2 config (rolled tier `costPools`) still
// validates and selects as before, so old fixtures and saves keep working.
//
// An `intrinsicPrice` ({ label, points }) is the third kind of tier II-III price: the blessing's
// own boon carries its cost (Slow Fuse's Act 1 dip, Gambler's Toss's bad tosses), so there is no
// catalog entry to pay and nothing to apply. It still spends the one price draw a pact does.
//
// An `earned: true` blessing (docs/specs/blessings-v3.md §6) is won in a run, never offered at the
// start, a church or an event: it has no tier, no prices, no pact and no costs (`weight` is its
// draw weight among the earned).

import { parseLordStatArc } from './LordStatArc.js';
import { parseBattleGoldGamble } from './BattleGoldGamble.js';
import { playerWeaponArtBoonErrors } from './WeaponArtSystem.js';
import { adjacentAllyDefBonusErrors, isolatedCombatBonusErrors } from './FormationBlessings.js';
import { EARNED_BOON_TYPES, earnedBoonErrors } from './EarnedBoons.js';
import { shrineBoonErrors } from './ShrineBoons.js';
import { TWISTED_BOON_TYPES, TWISTED_TWIST_TYPES, twistedEffectErrors } from './TwistedBoons.js';
import { TRADE_ROLES, TRADE_TWIST_TYPES, tradeEffectErrors } from './TradeBoons.js';
import { BURDEN_IDS, TWIST_BURDEN_IDS } from './Burdens.js';
import { ACT_SEQUENCE } from '../utils/constants.js';
import { withCommas } from '../utils/numberText.js';

export const BLESSINGS_CONTRACT_VERSION = 3;
const SUPPORTED_VERSIONS = new Set([2, 3]);
const VALID_TIERS = new Set([1, 2, 3, 4]);
// A Debt price's amount is set for Dusk and scaled by rung (data `debtScale`), rounded to this.
const DEBT_ROUNDING = 50;
const REQUIRED_TOP_LEVEL_KEYS = ['version', 'blessings', 'costPools'];
const REQUIRED_BLESSING_KEYS = ['id', 'name', 'description', 'boons', 'costs'];
// Fields an earned blessing may not carry: it is free and has no tier.
const EARNED_FORBIDDEN_KEYS = ['tier', 'prices', 'pact', 'intrinsicPrice'];
// Fields only an earned blessing may carry (docs/specs/blessings-v3.md §6.3): where it is won,
// the twist a twisted one is taken with, and what the run must have for it to be offered.
const EARNED_ONLY_KEYS = ['sources', 'twist', 'requires'];

/**
 * Where an earned blessing can be won (`sources[].kind`): an act boss's pick, an eclipsed elite's
 * spoils, the Old Sanctum's vow, the Colosseum and an event's outcome.
 */
export const EARNED_SOURCE_KINDS = Object.freeze([
  'act_boss',
  'eclipsed_elite',
  'sanctum',
  'colosseum',
  'event',
]);
// The acts a source's `acts` may name (the final boss's act has no pick).
const EARNED_SOURCE_ACTS = ['act1', 'act2', 'act3', 'act4'];
/** The keys an earned blessing's `requires` may hold: `eclipse` (the run's Eclipse is on). */
export const EARNED_REQUIRES_KEYS = Object.freeze(['eclipse']);
/**
 * The effect types a twist may carry: a small explicit list, never "every price". A twist is
 * taken mid-run (an act boss's pick), so a price fixed to an act (`act_stat_delta_all_units`,
 * `act_deploy_cap_delta`, `act_hit_bonus` and `disable_personal_skills_until_act` name the act
 * they bite in, usually one already past) is no twist; these act on the run from the take on.
 * PR D3 adds the twisted cards' own types (engine/TwistedBoons.js): the Eclipse's faster gain and
 * the ban on Sovereign Seals. A twist's burden may have no countdown of its own (`permanent`, or a
 * Hunted's `actsAhead`): only a twist may, and no church lifts one (Burdens.isCleansable).
 * The act boss's trade cards (engine/TradeBoons.js, §6.8) add their costs, and a smaller army
 * (`deploy_cap_delta`, below 0 as a twist: The Chosen Few).
 */
export const TWIST_EFFECT_TYPES = Object.freeze([
  'burden',
  'eclipse_shadow_delta',
  'vision_delta',
  'xp_multiplier_delta',
  'shop_price_discount',
  'forge_cost_multiplier',
  'deploy_cap_delta',
  ...TWISTED_TWIST_TYPES,
  ...TRADE_TWIST_TYPES,
]);
/** The burden params only a twist may carry: a span with no countdown (Burdens.isTwistBurden). */
const TWIST_SPAN_KEYS = Object.freeze(['permanent', 'actsAhead', 'untilAct']);

/**
 * Why a burden effect's span params are not usable (appends to `errors`). In a twist (`twist`
 * true): `permanent: true` on an Ill Omen or a Hunted, or a Hunted's `actsAhead` (a positive
 * whole number of acts), never both; `untilAct` is the record's own field, never data. Anywhere
 * else none of them: a burden with no countdown is a twist's price only.
 */
function validateBurdenSpan(effect, path, errors, { twist = false } = {}) {
  if (effect?.type !== 'burden' || !isObject(effect.params)) return;
  const params = effect.params;
  const spans = TWIST_SPAN_KEYS.filter((key) => params[key] !== undefined);
  if (!twist) {
    for (const key of spans)
      errors.push(`${path}.params.${key}: a burden with no countdown is a twist's price only`);
    return;
  }
  if (!BURDEN_IDS.includes(params.id)) errors.push(`${path}.params.id must name a burden`);
  if (params.untilAct !== undefined)
    errors.push(`${path}.params.untilAct is set when the twist is taken (use actsAhead)`);
  if (params.permanent !== undefined && params.permanent !== true)
    errors.push(`${path}.params.permanent must be true when given`);
  if (params.permanent !== undefined && params.actsAhead !== undefined)
    errors.push(`${path}.params: permanent or actsAhead, not both`);
  if (
    (params.permanent !== undefined || params.actsAhead !== undefined) &&
    !TWIST_BURDEN_IDS.includes(params.id)
  )
    errors.push(`${path}.params: only ${TWIST_BURDEN_IDS.join(' or ')} may outlast its battles`);
  if (params.actsAhead !== undefined) {
    if (params.id !== 'hunted') errors.push(`${path}.params.actsAhead is a Hunted's only`);
    if (!(Number.isInteger(params.actsAhead) && params.actsAhead > 0 && params.actsAhead <= 3))
      errors.push(`${path}.params.actsAhead must be a whole number from 1 to 3`);
  }
  if (spans.length && params.battles !== undefined)
    errors.push(`${path}.params.battles: a burden with no countdown names no battles`);
}
const REQUIRED_EFFECT_KEYS = ['type', 'params'];
const REQUIRED_COST_POOL_KEYS = ['2', '3', '4'];

/**
 * Gifts with a catch (docs/specs/blessings-v3.md §7; engine/StartGifts.js): what a gift's
 * `grant.kind` may be, and the effect types its `catch` may carry. A catch bites from the run's
 * start (a gift is taken before the first node), so a price fixed to Act 1 is real; plus
 * `eclipse_fall_now`, the one catch only a gift has. Never a Debt: a gift is not a loan.
 */
export const GIFT_GRANT_KINDS = Object.freeze([
  'blessing',
  'accessories',
  'scrolls',
  'weapon',
  'whetstones',
]);
export const GIFT_CATCH_EFFECT_TYPES = Object.freeze([
  'burden',
  'eclipse_shadow_delta',
  'eclipse_fall_now',
  'vision_delta',
  'act_stat_delta_all_units',
  'act_hit_bonus',
  'act_deploy_cap_delta',
  'xp_multiplier_delta',
  'shop_price_discount',
  'forge_cost_multiplier',
]);
/**
 * Which way each catch effect must point to cost something (a positive Vision delta is a
 * boon, not a catch): -1 means the value must be below 0, +1 above it. `burden` and
 * `eclipse_fall_now` are costs by kind.
 */
export const GIFT_CATCH_SIGNS = Object.freeze({
  vision_delta: -1,
  eclipse_shadow_delta: 1,
  act_stat_delta_all_units: -1,
  act_hit_bonus: -1,
  act_deploy_cap_delta: -1,
  xp_multiplier_delta: -1,
  shop_price_discount: -1,
  forge_cost_multiplier: 1,
});
/** The weapon tiers a `weapon` gift may name: priced tiers (a Legend costs 0, never handed out). */
export const GIFT_WEAPON_TIERS = Object.freeze(['Iron', 'Steel', 'Silver', 'Rare']);
// The burdens a catch may name (never Debt).
const GIFT_CATCH_BURDENS = ['ill_omen', 'hunted', 'sworn_enemy', 'wounded'];
// A catch that darkens the Eclipse costs nothing with it off: the gift must require it on.
const GIFT_ECLIPSE_EFFECTS = ['eclipse_shadow_delta', 'eclipse_fall_now'];
const GIFT_TEXT_LIMITS = { description: 90, lore: 85 };

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** True for a blessing that is won in a run (`earned: true`), never offered for a pick. */
export function isEarnedBlessing(blessing) {
  return blessing?.earned === true;
}

function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value));
}

export { createSeededRng } from './SeededRng.js';

// Boons whose only param is a positive integer `value` (the first earned blessings' effects).
const EARNED_BOON_VALUE_TYPES = new Set([
  'battle_last_stand',
  'act_start_vision_delta',
  'first_kill_heal',
  'first_turn_mov_delta',
]);

/**
 * Params of the boons whose handler quietly skips a malformed set (a card that does nothing
 * ships as a "valid" blessing). Each runs through the parser the handler uses; the bounds the
 * parser leaves loose are checked here. Appends to `errors`.
 */
function validateBoonParams(effect, path, errors, { role = 'boon' } = {}) {
  if (Object.hasOwn(TRADE_ROLES, effect.type)) {
    // engine/TradeBoons.js: the parser its handler and the save's sanitizer read, and the side of
    // the card (boon or cost) the type may stand on, pointing the right way.
    for (const message of tradeEffectErrors(effect, role))
      errors.push(`${path}.${message} (${effect.type})`);
  } else if (role === 'twist' && effect.type === 'deploy_cap_delta') {
    // As a cost a deploy cap change only narrows the army.
    const value = effect.params?.value;
    if (!(Number.isInteger(value) && value < 0))
      errors.push(
        `${path}.params.value must be a whole number below 0 as a cost (deploy_cap_delta)`,
      );
  } else if (effect.type === 'lord_stat_arc') {
    if (!parseLordStatArc(effect.params, ACT_SEQUENCE))
      errors.push(
        `${path}.params is not a usable lord_stat_arc (stats, integer dip/rise, dipAct/riseAct in ${ACT_SEQUENCE.join('/')})`,
      );
  } else if (effect.type === 'battle_gold_gamble') {
    const gamble = parseBattleGoldGamble(effect.params);
    if (!gamble) {
      errors.push(`${path}.params is not a usable battle_gold_gamble (0 < chance < 1, win, lose)`);
    } else if (!(gamble.lose < 1 && gamble.win > 1)) {
      errors.push(
        `${path}.params must have lose < 1 < win (a toss that cuts the gold and one that raises it)`,
      );
    }
  } else if (effect.type === 'player_weapon_art_boon') {
    for (const message of playerWeaponArtBoonErrors(effect.params))
      errors.push(`${path}.${message}`);
  } else if (EARNED_BOON_VALUE_TYPES.has(effect.type)) {
    // The earned blessings' handlers read `params.value` and skip a malformed one, which would
    // ship a card that does nothing.
    const value = effect.params?.value;
    if (!Number.isInteger(value) || value <= 0)
      errors.push(`${path}.params.value must be a positive integer (${effect.type})`);
  } else if (
    TWISTED_BOON_TYPES.includes(effect.type) ||
    TWISTED_TWIST_TYPES.includes(effect.type)
  ) {
    // engine/TwistedBoons.js (PR D3): the parser its handler and the save's sanitizer read.
    for (const message of twistedEffectErrors(effect))
      errors.push(`${path}.${message} (${effect.type})`);
  } else if (EARNED_BOON_TYPES.includes(effect.type)) {
    // engine/EarnedBoons.js: the parser its handler and the save's sanitizer read.
    for (const message of earnedBoonErrors(effect))
      errors.push(`${path}.${message} (${effect.type})`);
  } else if (effect.type === 'adjacent_ally_def_bonus') {
    for (const message of adjacentAllyDefBonusErrors(effect.params))
      errors.push(`${path}.${message}`);
  } else if (effect.type === 'isolated_combat_bonus') {
    for (const message of isolatedCombatBonusErrors(effect.params))
      errors.push(`${path}.${message}`);
  } else {
    // The rest of the §5 starting blessings (engine/ShrineBoons.js): null for any other type.
    for (const message of shrineBoonErrors(effect.type, effect.params) || [])
      errors.push(`${path}.${message}`);
  }
}

/**
 * Validate blessings config shape.
 * @param {object} config
 * @param {{strict?: boolean}} options
 * @returns {{valid: boolean, errors: string[], warnings: string[]}}
 */
export function validateBlessingsConfig(config, options = {}) {
  const strict = options.strict !== false;
  const errors = [];
  const warnings = [];

  if (!isObject(config)) {
    return { valid: false, errors: ['config must be an object'], warnings };
  }

  for (const key of REQUIRED_TOP_LEVEL_KEYS) {
    if (!(key in config)) errors.push(`missing top-level key: ${key}`);
  }
  if (errors.length > 0) return { valid: false, errors, warnings };

  if (!Array.isArray(config.blessings)) {
    errors.push('blessings must be an array');
    return { valid: false, errors, warnings };
  }
  if (config.blessings.length === 0) errors.push('blessings must contain at least one entry');
  if (!isObject(config.costPools)) {
    errors.push('costPools must be an object');
  }

  if (typeof config.version !== 'number') {
    errors.push('version must be a number');
  } else if (!SUPPORTED_VERSIONS.has(config.version)) {
    const message = `version mismatch: expected ${BLESSINGS_CONTRACT_VERSION}, got ${config.version}`;
    if (strict) errors.push(message);
    else warnings.push(message);
  }

  const ids = new Set();
  let hasTier1 = false;

  config.blessings.forEach((blessing, idx) => {
    const path = `blessings[${idx}]`;
    if (!isObject(blessing)) {
      errors.push(`${path} must be an object`);
      return;
    }

    for (const key of REQUIRED_BLESSING_KEYS) {
      if (!(key in blessing)) errors.push(`${path} missing required key: ${key}`);
    }
    if (typeof blessing.id !== 'string' || blessing.id.trim() === '') {
      errors.push(`${path}.id must be a non-empty string`);
    } else if (ids.has(blessing.id)) {
      errors.push(`${path}.id duplicate: ${blessing.id}`);
    } else {
      ids.add(blessing.id);
    }
    if (typeof blessing.name !== 'string' || blessing.name.trim() === '') {
      errors.push(`${path}.name must be a non-empty string`);
    }
    if (blessing.earned !== undefined && typeof blessing.earned !== 'boolean') {
      errors.push(`${path}.earned must be a boolean`);
    }
    const earned = isEarnedBlessing(blessing);
    if (earned) {
      for (const key of EARNED_FORBIDDEN_KEYS)
        if (blessing[key] !== undefined)
          errors.push(`${path}.${key} is not allowed on an earned blessing`);
    } else if (!('tier' in blessing)) {
      errors.push(`${path} missing required key: tier`);
    } else if (!VALID_TIERS.has(blessing.tier)) {
      errors.push(`${path}.tier must be one of 1,2,3,4`);
    }
    if (!earned && blessing.tier === 1) hasTier1 = true;
    if (earned) validateEarnedFields(blessing, path, errors);
    else
      for (const key of EARNED_ONLY_KEYS)
        if (blessing[key] !== undefined)
          errors.push(`${path}.${key} is only allowed on an earned blessing`);
    if (typeof blessing.description !== 'string' || blessing.description.trim() === '') {
      errors.push(`${path}.description must be a non-empty string`);
    }
    if (!Array.isArray(blessing.boons) || blessing.boons.length === 0) {
      errors.push(`${path}.boons must be a non-empty array`);
    }
    if (!Array.isArray(blessing.costs)) {
      errors.push(`${path}.costs must be an array`);
    } else if (earned) {
      if (blessing.costs.length !== 0)
        errors.push(`${path}.costs must be empty for an earned blessing`);
    } else {
      if (blessing.tier === 1 && blessing.costs.length !== 0) {
        errors.push(`${path}.costs must be empty for tier 1`);
      }
      if (blessing.tier >= 2 && blessing.costs.length !== 0) {
        errors.push(`${path}.costs must be empty for tier ${blessing.tier}; use costPools`);
      }
    }
    // A pact is a fixed, always-shown price that replaces the rolled cost: catalog ids (v3)
    // or a { label, effects } entry (v2).
    if (!earned && blessing.pact !== undefined && !Array.isArray(blessing.pact)) {
      if (blessing.tier < 2) errors.push(`${path}.pact is only allowed for tier 2+`);
      if (!isObject(blessing.pact)) {
        errors.push(`${path}.pact must be an object`);
      } else {
        if (typeof blessing.pact.label !== 'string' || blessing.pact.label.trim() === '')
          errors.push(`${path}.pact.label must be a non-empty string`);
        if (!Array.isArray(blessing.pact.effects) || blessing.pact.effects.length === 0) {
          errors.push(`${path}.pact.effects must be a non-empty array`);
        } else {
          blessing.pact.effects.forEach((effect, effectIdx) => {
            const effectPath = `${path}.pact.effects[${effectIdx}]`;
            if (!isObject(effect)) {
              errors.push(`${effectPath} must be an object`);
              return;
            }
            if (typeof effect.type !== 'string' || effect.type.trim() === '')
              errors.push(`${effectPath}.type must be a non-empty string`);
            if (!isObject(effect.params)) errors.push(`${effectPath}.params must be an object`);
            // A pact is a shrine price: no burden without a countdown (a twist's only).
            else validateBurdenSpan(effect, effectPath, errors);
          });
        }
      }
    }

    if (!earned && blessing.intrinsicPrice !== undefined && config.version !== 3) {
      errors.push(`${path}.intrinsicPrice needs contract v3`);
    }

    for (const effectKey of ['boons', 'costs']) {
      const effects = blessing[effectKey];
      if (!Array.isArray(effects)) continue;
      effects.forEach((effect, effectIdx) => {
        const effectPath = `${path}.${effectKey}[${effectIdx}]`;
        if (!isObject(effect)) {
          errors.push(`${effectPath} must be an object`);
          return;
        }
        for (const key of REQUIRED_EFFECT_KEYS) {
          if (!(key in effect)) errors.push(`${effectPath} missing required key: ${key}`);
        }
        if (typeof effect.type !== 'string' || effect.type.trim() === '') {
          errors.push(`${effectPath}.type must be a non-empty string`);
        }
        if (!isObject(effect.params)) {
          errors.push(`${effectPath}.params must be an object`);
        } else if (effectKey === 'boons') {
          validateBoonParams(effect, effectPath, errors);
        }
      });
    }
  });

  if (!hasTier1) {
    errors.push('at least one tier-1 blessing is required');
  }

  if (config.version === 3) validateV3Pricing(config, errors);
  // Gifts read the v3 price catalog (their catches name its prices).
  if (config.gifts !== undefined) {
    if (config.version !== 3) errors.push('gifts needs contract v3 (a catch names catalog prices)');
    else validateGifts(config, errors);
  }

  if (isObject(config.costPools)) {
    for (const tierKey of REQUIRED_COST_POOL_KEYS) {
      const pool = config.costPools[tierKey];
      if (!Array.isArray(pool) || pool.length === 0) {
        errors.push(`costPools.${tierKey} must be a non-empty array`);
        continue;
      }
      pool.forEach((entry, entryIdx) => {
        const entryPath = `costPools.${tierKey}[${entryIdx}]`;
        if (!isObject(entry)) {
          errors.push(`${entryPath} must be an object`);
          return;
        }
        if (typeof entry.label !== 'string' || entry.label.trim() === '') {
          errors.push(`${entryPath}.label must be a non-empty string`);
        }
        if (!Array.isArray(entry.effects) || entry.effects.length === 0) {
          errors.push(`${entryPath}.effects must be a non-empty array`);
          return;
        }
        entry.effects.forEach((effect, effectIdx) => {
          const effectPath = `${entryPath}.effects[${effectIdx}]`;
          if (!isObject(effect)) {
            errors.push(`${effectPath} must be an object`);
            return;
          }
          for (const key of REQUIRED_EFFECT_KEYS) {
            if (!(key in effect)) errors.push(`${effectPath} missing required key: ${key}`);
          }
          if (typeof effect.type !== 'string' || effect.type.trim() === '') {
            errors.push(`${effectPath}.type must be a non-empty string`);
          }
          if (!isObject(effect.params)) {
            errors.push(`${effectPath}.params must be an object`);
          } else {
            // A v2 rolled cost is a shrine price: no burden without a countdown.
            validateBurdenSpan(effect, effectPath, errors);
          }
        });
      });
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

const positiveInt = (value) => Number.isInteger(value) && value > 0;

/** A gift's grant params by kind (StartGifts.js reads them). Appends to `errors`. */
function validateGiftGrant(config, gift, path, errors) {
  const grant = gift.grant;
  if (!isObject(grant) || !GIFT_GRANT_KINDS.includes(grant.kind)) {
    errors.push(`${path}.grant.kind must be one of ${GIFT_GRANT_KINDS.join(', ')}`);
    return;
  }
  const at = `${path}.grant`;
  if (grant.kind === 'blessing') {
    if (![1, 2, 3, 4].includes(grant.tier)) errors.push(`${at}.tier must be 1-4`);
    // A pact card is only ever handed out with its pact waived; nothing else has one to waive.
    if (grant.tier === 4 && grant.waivePact !== true)
      errors.push(`${at}.waivePact must be true for tier 4 (a pact card is never granted with it)`);
    if (grant.tier !== 4 && grant.waivePact !== undefined)
      errors.push(`${at}.waivePact is only for tier 4`);
    // An empty pool (every card of the tier at weight 0, as fixtures do) is not an error: the
    // gift is simply never offered then (StartGifts.isGiftEligible).
  } else if (grant.kind === 'accessories') {
    if (!positiveInt(grant.count) || grant.count > 3) errors.push(`${at}.count must be 1-3`);
    if (!Number.isInteger(grant.tierOffset) || grant.tierOffset < 0 || grant.tierOffset > 3)
      errors.push(`${at}.tierOffset must be an integer 0-3`);
    if (
      !(typeof grant.skillChance === 'number' && grant.skillChance >= 0 && grant.skillChance <= 1)
    )
      errors.push(`${at}.skillChance must be a number in [0, 1]`);
  } else if (grant.kind === 'scrolls') {
    const arts = grant.artScrolls ?? 0;
    const skills = grant.skillScrolls ?? 0;
    if (!Number.isInteger(arts) || arts < 0 || !Number.isInteger(skills) || skills < 0)
      errors.push(`${at}.artScrolls and skillScrolls must be whole numbers`);
    else if (arts + skills <= 0) errors.push(`${at} must hand out at least one scroll`);
    // The arts a day-one gift hands out unlock by this act (StartGifts.giftArtScrollPool).
    if (arts > 0 && !EARNED_SOURCE_ACTS.includes(grant.artScrollAct))
      errors.push(`${at}.artScrollAct must be one of ${EARNED_SOURCE_ACTS.join(', ')}`);
    if (skills > 0 && !EARNED_SOURCE_ACTS.includes(grant.skillScrollAct))
      errors.push(`${at}.skillScrollAct must be one of ${EARNED_SOURCE_ACTS.join(', ')}`);
  } else if (grant.kind === 'weapon') {
    if (!GIFT_WEAPON_TIERS.includes(grant.tier))
      errors.push(`${at}.tier must be one of ${GIFT_WEAPON_TIERS.join(', ')}`);
    if (grant.imbue !== undefined && typeof grant.imbue !== 'boolean')
      errors.push(`${at}.imbue must be a boolean`);
  } else if (grant.kind === 'whetstones') {
    if (!positiveInt(grant.count) || grant.count > 5) errors.push(`${at}.count must be 1-5`);
  }
}

/** A gift's catch: a label, and catalog `prices` or its own `effects`. Appends to `errors`. */
function validateGiftCatch(config, gift, path, errors) {
  const source = gift.catch;
  const at = `${path}.catch`;
  if (!isObject(source)) {
    errors.push(`${at} must be an object`);
    return;
  }
  if (typeof source.label !== 'string' || !source.label.trim())
    errors.push(`${at}.label must be a non-empty string`);
  const hasPrices = source.prices !== undefined;
  const hasEffects = source.effects !== undefined;
  if (hasPrices === hasEffects) {
    errors.push(`${at} must name exactly one of prices or effects`);
    return;
  }
  const effects = [];
  if (hasPrices) {
    if (!Array.isArray(source.prices) || source.prices.length === 0) {
      errors.push(`${at}.prices must be a non-empty array`);
      return;
    }
    const label = typeof source.label === 'string' ? source.label.toLowerCase() : '';
    for (const id of source.prices) {
      const entry = config.priceCatalog?.[id];
      if (!isObject(entry) || !Array.isArray(entry.effects)) {
        errors.push(`${at}.prices names "${id}", which the priceCatalog does not hold`);
        continue;
      }
      if (String(entry.label).includes('{owed}'))
        errors.push(`${at}.prices "${id}" is a Debt: a gift is never a loan`);
      // The card's label says what the catalog price is: it names each price's own label.
      else if (label && !label.includes(String(entry.label).trim().toLowerCase()))
        errors.push(`${at}.label does not name the price "${id}" ("${entry.label}")`);
      effects.push(...entry.effects);
    }
  } else if (!Array.isArray(source.effects) || source.effects.length === 0) {
    errors.push(`${at}.effects must be a non-empty array`);
    return;
  } else effects.push(...source.effects);
  effects.forEach((effect, i) => {
    const ep = `${at}.effects[${i}]`;
    if (!isObject(effect) || !isObject(effect.params)) {
      errors.push(`${ep} must be { type, params }`);
      return;
    }
    if (!GIFT_CATCH_EFFECT_TYPES.includes(effect.type))
      errors.push(`${ep}.type "${effect.type}" is not a catch (GIFT_CATCH_EFFECT_TYPES)`);
    if (effect.type === 'burden' && !GIFT_CATCH_BURDENS.includes(effect.params.id))
      errors.push(`${ep}: a catch's burden is one of ${GIFT_CATCH_BURDENS.join(', ')}`);
    if (effect.type === 'eclipse_fall_now' && !positiveInt(effect.params.count))
      errors.push(`${ep}.params.count must be a positive integer`);
    const sign = GIFT_CATCH_SIGNS[effect.type];
    const value = Number(effect.params.value);
    if (sign && !(Number.isFinite(value) && Math.sign(value) === sign))
      errors.push(
        `${ep}.params.value must be ${sign < 0 ? 'below' : 'above'} 0: a ${effect.type} catch must cost something`,
      );
    if (GIFT_ECLIPSE_EFFECTS.includes(effect.type) && gift.requires?.eclipse !== true)
      errors.push(`${path}.requires.eclipse must be true for a catch of ${effect.type}`);
  });
}

/**
 * The `gifts` block (docs/specs/blessings-v3.md §7): `{ offer: { fromRunsStarted, chance }, list }`.
 * Each gift has a unique id, a name, a description (at most 90 characters) and a lore line (at
 * most 85, not the description), an icon, a weight, its `grant` and its `catch`, and may carry
 * `requires` ({ eclipse }) and `replaces`. A gift is never a blessing: its name and id may only
 * match a blessing's when it `replaces` that blessing and the blessing is out of the offer
 * (weight 0: the cut Armory Stash). Appends to `errors`.
 */
function validateGifts(config, errors) {
  const gifts = config.gifts;
  if (!isObject(gifts)) {
    errors.push('gifts must be an object');
    return;
  }
  const offer = gifts.offer;
  if (
    !isObject(offer) ||
    !Number.isInteger(offer.fromRunsStarted) ||
    offer.fromRunsStarted < 0 ||
    !(typeof offer.chance === 'number' && offer.chance >= 0 && offer.chance <= 1)
  )
    errors.push('gifts.offer must be { fromRunsStarted: integer >= 0, chance: [0, 1] }');
  if (!Array.isArray(gifts.list)) {
    errors.push('gifts.list must be an array');
    return;
  }
  const blessings = (config.blessings || []).filter(isObject);
  const byName = new Map(blessings.map((b) => [String(b.name).trim().toLowerCase(), b]));
  const byId = new Map(blessings.map((b) => [b.id, b]));
  const ids = new Set();
  gifts.list.forEach((gift, idx) => {
    const path = `gifts.list[${idx}]`;
    if (!isObject(gift)) {
      errors.push(`${path} must be an object`);
      return;
    }
    if (typeof gift.id !== 'string' || !gift.id.trim()) errors.push(`${path}.id must be a string`);
    else if (ids.has(gift.id)) errors.push(`${path}.id duplicate: ${gift.id}`);
    else ids.add(gift.id);
    for (const key of ['name', 'description', 'lore', 'icon'])
      if (typeof gift[key] !== 'string' || !gift[key].trim())
        errors.push(`${path}.${key} must be a non-empty string`);
    for (const [key, max] of Object.entries(GIFT_TEXT_LIMITS))
      if (typeof gift[key] === 'string' && gift[key].length > max)
        errors.push(`${path}.${key} is longer than ${max} characters`);
    if (typeof gift.lore === 'string' && gift.lore.trim() === String(gift.description).trim())
      errors.push(`${path}.lore must say something the description does not`);
    if (!(typeof gift.weight === 'number' && gift.weight >= 0))
      errors.push(`${path}.weight must be a number >= 0`);
    if (gift.requires !== undefined) {
      if (!isObject(gift.requires)) errors.push(`${path}.requires must be an object`);
      else
        for (const [key, value] of Object.entries(gift.requires))
          if (!EARNED_REQUIRES_KEYS.includes(key) || typeof value !== 'boolean')
            errors.push(`${path}.requires.${key} is not a gift requirement`);
    }
    // A gift is never a blessing: it may share a blessing's name or id only by replacing it.
    const replaced = gift.replaces !== undefined ? byId.get(gift.replaces) : null;
    if (gift.replaces !== undefined) {
      if (!replaced) errors.push(`${path}.replaces names "${gift.replaces}", no blessing`);
      else if (Number(replaced.weight ?? 1) > 0)
        errors.push(`${path}.replaces "${gift.replaces}", which is still offered (weight > 0)`);
    }
    const twin = byName.get(String(gift.name).trim().toLowerCase());
    if (twin && twin !== replaced)
      errors.push(`${path}.name "${gift.name}" is a blessing's name (replaces it? say so)`);
    const idTwin = byId.get(gift.id);
    if (idTwin && idTwin !== replaced)
      errors.push(`${path}.id "${gift.id}" is a blessing's id (replaces it? say so)`);
    validateGiftGrant(config, gift, path, errors);
    validateGiftCatch(config, gift, path, errors);
  });
}

/**
 * An earned row's own fields (docs/specs/blessings-v3.md §6.3): `sources` names where it is won
 * (required, at least one; a kind from EARNED_SOURCE_KINDS, `acts` a list of acts for a pick that
 * belongs to some acts only); `twist` is the price a twisted card is taken with ({ label,
 * effects }, its effects of TWIST_EFFECT_TYPES), only on a card an act boss alone offers; `requires`
 * holds only EARNED_REQUIRES_KEYS. Appends to `errors`.
 */
function validateEarnedFields(blessing, path, errors) {
  const sources = blessing.sources;
  if (!Array.isArray(sources) || sources.length === 0) {
    errors.push(`${path}.sources must name where the earned blessing is won (at least one)`);
  } else {
    const kinds = new Set();
    sources.forEach((source, i) => {
      const where = `${path}.sources[${i}]`;
      if (!isObject(source)) {
        errors.push(`${where} must be { kind, acts? }`);
        return;
      }
      if (!EARNED_SOURCE_KINDS.includes(source.kind))
        errors.push(`${where}.kind must be one of ${EARNED_SOURCE_KINDS.join(', ')}`);
      else if (kinds.has(source.kind)) errors.push(`${where}.kind "${source.kind}" is named twice`);
      kinds.add(source.kind);
      if (
        source.acts !== undefined &&
        (!Array.isArray(source.acts) ||
          source.acts.length === 0 ||
          source.acts.some((act) => !EARNED_SOURCE_ACTS.includes(act)))
      )
        errors.push(`${where}.acts must list acts from ${EARNED_SOURCE_ACTS.join(', ')}`);
      for (const key of Object.keys(source))
        if (key !== 'kind' && key !== 'acts') errors.push(`${where}.${key} is not a source field`);
    });
    if (blessing.twist !== undefined && (kinds.size !== 1 || !kinds.has('act_boss')))
      errors.push(`${path}.twist: a twisted blessing is offered by an act boss only`);
  }
  if (blessing.twist !== undefined) {
    const twist = blessing.twist;
    if (!isObject(twist) || typeof twist.label !== 'string' || twist.label.trim() === '') {
      errors.push(`${path}.twist must be { label, effects }`);
    } else if (!Array.isArray(twist.effects) || twist.effects.length === 0) {
      errors.push(`${path}.twist.effects must be a non-empty array`);
    } else {
      twist.effects.forEach((effect, i) => {
        const where = `${path}.twist.effects[${i}]`;
        if (!isObject(effect) || typeof effect.type !== 'string' || !isObject(effect.params))
          errors.push(`${where} must be { type, params }`);
        else if (!TWIST_EFFECT_TYPES.includes(effect.type))
          errors.push(
            `${where}.type "${effect.type}" is not a twist effect (one of ${TWIST_EFFECT_TYPES.join(', ')})`,
          );
        else {
          // The twist's own params, read as its handler reads them.
          validateBurdenSpan(effect, where, errors, { twist: true });
          validateBoonParams(effect, where, errors, { role: 'twist' });
        }
      });
    }
  }
  if (blessing.requires !== undefined) {
    if (!isObject(blessing.requires)) errors.push(`${path}.requires must be an object`);
    else
      for (const [key, value] of Object.entries(blessing.requires)) {
        if (!EARNED_REQUIRES_KEYS.includes(key))
          errors.push(`${path}.requires.${key} is not a known requirement`);
        else if (typeof value !== 'boolean')
          errors.push(`${path}.requires.${key} must be true or false`);
      }
  }
}

function priceOptionIds(option) {
  return Array.isArray(option) ? option : [option];
}

function effectTypesOf(effects) {
  return new Set((Array.isArray(effects) ? effects : []).map((e) => e?.type).filter(Boolean));
}

/** A blessing's own tags: those it declares. */
function tagsOf(entry) {
  return new Set(Array.isArray(entry?.tags) ? entry.tags : []);
}

function validateV3Pricing(config, errors) {
  const catalog = config.priceCatalog;
  if (!isObject(catalog) || Object.keys(catalog).length === 0) {
    errors.push('priceCatalog must be a non-empty object (v3)');
    return;
  }
  for (const [id, entry] of Object.entries(catalog)) {
    const path = `priceCatalog.${id}`;
    if (!isObject(entry)) {
      errors.push(`${path} must be an object`);
      continue;
    }
    if (typeof entry.label !== 'string' || entry.label.trim() === '')
      errors.push(`${path}.label must be a non-empty string`);
    if (!Number.isFinite(entry.points) || entry.points <= 0)
      errors.push(`${path}.points must be a positive number`);
    if (!Array.isArray(entry.effects) || entry.effects.length === 0) {
      errors.push(`${path}.effects must be a non-empty array`);
      continue;
    }
    entry.effects.forEach((effect, i) => {
      if (!isObject(effect) || typeof effect.type !== 'string' || !isObject(effect.params))
        errors.push(`${path}.effects[${i}] must be { type, params }`);
      else validateBurdenSpan(effect, `${path}.effects[${i}]`, errors);
    });
  }
  const bands = config.tierBands;
  for (const tier of ['2', '3', '4']) {
    const band = bands?.[tier];
    if (!Array.isArray(band) || band.length !== 2 || !(band[0] <= band[1]))
      errors.push(`tierBands.${tier} must be [min, max] (v3)`);
  }
  const weights = config.offerWeights;
  if (!isObject(weights) || !['2', '3', '4'].some((t) => Number(weights[t]) > 0))
    errors.push('offerWeights must give tier 2, 3 or 4 a positive weight (v3)');
  if (config.debtScale !== undefined && !isObject(config.debtScale))
    errors.push('debtScale must be an object of rung -> multiplier');

  const checkOption = (blessing, option, path) => {
    const ids = priceOptionIds(option);
    if (ids.length === 0) {
      errors.push(`${path} must name at least one price`);
      return;
    }
    let points = 0;
    const priceTypes = new Set();
    const priceTags = new Set();
    for (const id of ids) {
      const entry = isObject(catalog) ? catalog[id] : null;
      if (typeof id !== 'string' || !entry) {
        errors.push(`${path}: unknown price "${id}"`);
        return;
      }
      points += Number(entry.points) || 0;
      for (const t of effectTypesOf(entry.effects)) priceTypes.add(t);
      for (const t of tagsOf(entry)) priceTags.add(t);
    }
    const band = bands?.[String(blessing.tier)];
    if (Array.isArray(band) && (points < band[0] - 1e-9 || points > band[1] + 1e-9))
      errors.push(
        `${path} costs ${points} points, outside tier ${blessing.tier}'s band ${band[0]}-${band[1]}`,
      );
    const boonTypes = effectTypesOf(blessing.boons);
    for (const t of priceTypes)
      if (boonTypes.has(t)) errors.push(`${path} shares the effect type "${t}" with its boon`);
    // Never a gold price on a gold boon (a Debt on Merchant Bane cancels itself).
    if (tagsOf(blessing).has('gold') && priceTags.has('gold'))
      errors.push(`${path} is a gold price on a gold blessing`);
  };

  // An intrinsic price is { label, points }: the blessing's own boon carries the cost, so it
  // names no catalog entry, but its points sit inside the tier's band like any other price.
  const checkIntrinsic = (blessing, path) => {
    const price = blessing.intrinsicPrice;
    if (!isObject(price)) {
      errors.push(`${path}.intrinsicPrice must be { label, points }`);
      return;
    }
    if (typeof price.label !== 'string' || price.label.trim() === '')
      errors.push(`${path}.intrinsicPrice.label must be a non-empty string`);
    if (!Number.isFinite(price.points) || price.points <= 0) {
      errors.push(`${path}.intrinsicPrice.points must be a positive number`);
      return;
    }
    const band = bands?.[String(blessing.tier)];
    if (Array.isArray(band) && (price.points < band[0] - 1e-9 || price.points > band[1] + 1e-9))
      errors.push(
        `${path}.intrinsicPrice costs ${price.points} points, outside tier ${blessing.tier}'s band ${band[0]}-${band[1]}`,
      );
  };

  for (const blessing of config.blessings || []) {
    if (!isObject(blessing)) continue;
    if (isEarnedBlessing(blessing)) continue; // free: the base validator forbids any price
    const path = `blessings.${blessing.id}`;
    const hasPrices = Array.isArray(blessing.prices) && blessing.prices.length > 0;
    const hasPact = Array.isArray(blessing.pact);
    const hasIntrinsic = blessing.intrinsicPrice !== undefined;
    if (blessing.tier === 1) {
      if (hasPrices || blessing.pact !== undefined || hasIntrinsic)
        errors.push(`${path}: a tier 1 blessing is a free gift (no prices, no pact)`);
      continue;
    }
    if (hasIntrinsic) {
      checkIntrinsic(blessing, path);
      if (hasPrices || blessing.pact !== undefined)
        errors.push(`${path}: an intrinsic price replaces prices and pact; name only one`);
      if (blessing.tier === 4) errors.push(`${path}: a tier 4 blessing carries a fixed pact (v3)`);
      continue;
    }
    if (isObject(blessing.pact)) {
      errors.push(`${path}.pact must be a list of priceCatalog ids (v3)`);
      continue;
    }
    if (blessing.tier === 4 && !hasPact)
      errors.push(`${path}: a tier 4 blessing carries a fixed pact (v3)`);
    if (blessing.tier < 4 && hasPact)
      errors.push(`${path}: only tier 4 carries a pact; tier ${blessing.tier} names its prices`);
    if (blessing.tier < 4 && !hasPrices)
      errors.push(`${path}.prices must name the blessing's candidate prices (v3)`);
    if (hasPact) checkOption(blessing, blessing.pact, `${path}.pact`);
    if (hasPrices)
      blessing.prices.forEach((option, i) => checkOption(blessing, option, `${path}.prices[${i}]`));
  }
}

/**
 * One price as a run applies it: `{ label, effects, points, kind }` from catalog ids (a
 * single id or ids paid together). A Debt is set for Dusk in the catalog and scaled to the
 * rung here (`debtScale`), so the stored price carries the amount the run will owe and its
 * label says it.
 * @param {object} config - blessings config (v3)
 * @param {string|string[]} option
 * @param {{ difficultyId?: string, kind?: 'cost'|'pact' }} [context]
 * @returns {{label: string, effects: object[], points: number, kind: string} | null}
 */
export function resolvePriceOption(
  config,
  option,
  { difficultyId = 'normal', kind = 'cost' } = {},
) {
  const catalog = config?.priceCatalog;
  if (!isObject(catalog)) return null;
  const scale = Number(config?.debtScale?.[difficultyId]);
  const debtScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const labels = [];
  const effects = [];
  let points = 0;
  for (const id of priceOptionIds(option)) {
    const entry = catalog[id];
    if (!isObject(entry)) return null;
    points += Number(entry.points) || 0;
    let label = entry.label;
    for (const effect of entry.effects || []) {
      const copy = cloneDeep(effect);
      if (copy.type === 'burden' && copy.params?.id === 'debt' && Number(copy.params.owed) > 0) {
        const owed = Math.max(
          DEBT_ROUNDING,
          Math.round((Number(copy.params.owed) * debtScale) / DEBT_ROUNDING) * DEBT_ROUNDING,
        );
        copy.params.owed = owed;
        label = label.replace('{owed}', withCommas(owed));
      }
      effects.push(copy);
    }
    labels.push(label);
  }
  return { label: labels.join(' · '), effects, points, kind };
}

/**
 * Roll a v3 blessing's price: its intrinsic price or its pact (one draw is still spent, as for
 * a v2 pact), or one of
 * its candidate prices, uniformly, among those `isApplicable` accepts (a price that would cost
 * this run nothing is never offered; when none is applicable, all are candidates).
 * @returns {{label: string, effects: object[], points: number, kind: string} | null}
 */
export function rollPriceForBlessing(config, blessing, rand, options = {}) {
  if (typeof rand !== 'function') throw new Error('rollPriceForBlessing requires an RNG');
  const context = { difficultyId: options.difficultyId };
  if (isObject(blessing?.intrinsicPrice)) {
    // The boon carries its own cost: nothing to resolve or apply, but one draw is still
    // spent (as for a pact) so every other offer's roll is unchanged.
    rand();
    const { label, points } = blessing.intrinsicPrice;
    return { label, effects: [], points, kind: 'intrinsic' };
  }
  if (Array.isArray(blessing?.pact)) {
    rand();
    return resolvePriceOption(config, blessing.pact, { ...context, kind: 'pact' });
  }
  const candidates = (Array.isArray(blessing?.prices) ? blessing.prices : [])
    .map((option) => resolvePriceOption(config, option, context))
    .filter(Boolean);
  if (candidates.length === 0) return null;
  const applicable =
    typeof options.isApplicable === 'function'
      ? candidates.filter((price) => options.isApplicable(price))
      : candidates;
  const pool = applicable.length > 0 ? applicable : candidates;
  return pool[Math.floor(rand() * pool.length)] || null;
}

/** True when a config prices blessings through the v3 catalog. */
export function usesPriceCatalog(config) {
  return config?.version === 3 && isObject(config?.priceCatalog);
}

/**
 * Validate and throw on invalid config.
 * @param {object} config
 * @param {{strict?: boolean}} options
 * @returns {object} normalized deep clone
 */
export function assertValidBlessingsConfig(config, options = {}) {
  const result = validateBlessingsConfig(config, options);
  if (!result.valid) {
    throw new Error(`Invalid blessings config: ${result.errors.join('; ')}`);
  }
  return cloneDeep(config);
}

/**
 * Return blessing lookup map by id.
 * @param {object} config
 * @returns {Map<string, object>}
 */
export function buildBlessingIndex(config) {
  const valid = assertValidBlessingsConfig(config);
  const index = new Map();
  for (const blessing of valid.blessings) {
    index.set(blessing.id, blessing);
  }
  return index;
}

function pickWeighted(items, rand) {
  const total = items.reduce((sum, it) => sum + (Number.isFinite(it.weight) ? it.weight : 1), 0);
  if (total <= 0) return items[Math.floor(rand() * items.length)];
  let roll = rand() * total;
  for (const item of items) {
    roll -= Number.isFinite(item.weight) ? item.weight : 1;
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

/**
 * Roll one runtime cost entry for a blessing from a tier pool.
 * A blessing with a `pact` always costs its pact (one draw is still spent so every
 * other offer's roll is unchanged). Otherwise cost entries sharing an effect type with
 * the boon are excluded when possible, and so are entries `options.isApplicable`
 * rejects (a cost that would do nothing, e.g. deforging weapons that carry no forge):
 * a shrine never offers a void price.
 * @param {object[]} costPool
 * @param {object} blessing
 * @param {() => number} rand
 * @param {{ isApplicable?: (entry: object) => boolean }} [options]
 * @returns {{label: string, effects: object[]} | null}
 */
export function rollCostForBlessing(costPool, blessing, rand, options = {}) {
  if (typeof rand !== 'function') {
    throw new Error('rollCostForBlessing requires an RNG function argument');
  }
  if (isObject(blessing?.pact)) {
    rand();
    return cloneDeep(blessing.pact);
  }
  if (!Array.isArray(costPool) || costPool.length === 0) return null;
  const boonTypes = new Set(
    (Array.isArray(blessing?.boons) ? blessing.boons : [])
      .map((effect) => effect?.type)
      .filter(Boolean),
  );
  const applicable =
    typeof options.isApplicable === 'function'
      ? costPool.filter((entry) => options.isApplicable(entry))
      : costPool;
  const base = applicable.length > 0 ? applicable : costPool;
  const nonConflicting = base.filter((entry) => {
    const effects = Array.isArray(entry?.effects) ? entry.effects : [];
    return !effects.some((effect) => boonTypes.has(effect?.type));
  });
  const eligible = nonConflicting.length > 0 ? nonConflicting : base;
  const picked = eligible[Math.floor(rand() * eligible.length)];
  if (!picked) return null;
  return cloneDeep(picked);
}

/**
 * Select blessing options deterministically with injected RNG.
 * @param {object} config
 * @param {() => number} rand - returns [0,1)
 * @param {{count?: number, forceTier1?: boolean, allowTier4?: boolean}} options
 * @returns {object[]} selected blessing definitions
 */
export function selectBlessingOptions(config, rand, options = {}) {
  return selectBlessingOptionsWithTelemetry(config, rand, options).selected;
}

/**
 * Select blessing options and include structured selection telemetry.
 * @param {object} config
 * @param {() => number} rand - returns [0,1)
 * @param {{count?: number, forceTier1?: boolean, allowTier4?: boolean}} options
 * @returns {{selected: object[], telemetry: object}}
 */
export function selectBlessingOptionsWithTelemetry(config, rand, options = {}) {
  const valid = assertValidBlessingsConfig(config);
  if (typeof rand !== 'function') {
    throw new Error('selectBlessingOptions requires an RNG function argument');
  }

  const count = Math.max(1, Math.min(4, options.count ?? 3));
  const forceTier1 = options.forceTier1 !== false;
  const allowTier4 = options.allowTier4 !== false;

  // An earned blessing is won in a run, never offered at a shrine (docs/specs/blessings-v3.md §6).
  const pool = valid.blessings.filter((b) => !isEarnedBlessing(b));
  const selected = [];
  const rejectionReasons = [];
  const selectedIds = new Set();

  function violatesExclusion(candidate) {
    const excludes = Array.isArray(candidate.excludes) ? candidate.excludes : [];
    for (const chosenId of selectedIds) {
      const chosen = pool.find((b) => b.id === chosenId);
      const chosenExcludes = Array.isArray(chosen?.excludes) ? chosen.excludes : [];
      if (excludes.includes(chosenId) || chosenExcludes.includes(candidate.id)) {
        return `excludes:${chosenId}`;
      }
    }
    return null;
  }

  if (forceTier1) {
    const tier1 = pool.filter((b) => b.tier === 1 && !violatesExclusion(b));
    if (tier1.length === 0) {
      throw new Error('cannot force tier1 option: no tier1 blessings available');
    }
    const first = pickWeighted(tier1, rand);
    selected.push(first);
    selectedIds.add(first.id);
  }

  const v3 = usesPriceCatalog(valid);
  const usedTiers = new Set();
  while (v3 && selected.length < count) {
    // v3: each later slot draws a tier by `offerWeights` (never one already drawn), then a
    // blessing of that tier by its weight. A blessing at weight 0 is never offered.
    const available = (tier) =>
      pool.filter(
        (b) =>
          b.tier === tier &&
          !selectedIds.has(b.id) &&
          (Number.isFinite(b.weight) ? b.weight : 1) > 0 &&
          (allowTier4 || b.tier !== 4) &&
          !violatesExclusion(b),
      );
    const tiers = Object.entries(valid.offerWeights || {})
      .map(([tier, weight]) => ({ tier: Number(tier), weight: Number(weight) || 0 }))
      .filter((t) => t.weight > 0 && !usedTiers.has(t.tier) && available(t.tier).length > 0)
      .sort((a, b) => a.tier - b.tier);
    if (tiers.length === 0) break;
    const { tier } = pickWeighted(tiers, rand);
    usedTiers.add(tier);
    const next = pickWeighted(available(tier), rand);
    selected.push(next);
    selectedIds.add(next.id);
  }

  // v3 reads in order of the bet: the free gift, then the smaller bet, then the bigger one.
  if (v3) {
    const lead = forceTier1 ? selected.splice(0, 1) : [];
    selected.sort((a, b) => a.tier - b.tier);
    selected.unshift(...lead);
  }

  while (!v3 && selected.length < count) {
    let candidates = pool.filter((b) => !selectedIds.has(b.id));
    if (!allowTier4) candidates = candidates.filter((b) => b.tier !== 4);
    const filtered = [];
    for (const candidate of candidates) {
      const exclusionReason = violatesExclusion(candidate);
      if (exclusionReason) {
        rejectionReasons.push({ blessingId: candidate.id, reason: exclusionReason });
      } else {
        filtered.push(candidate);
      }
    }
    candidates = filtered;
    if (candidates.length === 0) break;
    const next = pickWeighted(candidates, rand);
    selected.push(next);
    selectedIds.add(next.id);
  }

  const selectedWithCosts = selected.map((blessing) => {
    const copy = cloneDeep(blessing);
    if (v3) {
      copy.rolledCost =
        copy.tier >= 2
          ? rollPriceForBlessing(valid, copy, rand, {
              difficultyId: options.difficultyId,
              isApplicable: options.isCostApplicable,
            })
          : null;
    } else if (copy.tier >= 2) {
      const tierPool = valid.costPools?.[String(copy.tier)];
      copy.rolledCost = rollCostForBlessing(tierPool, copy, rand, {
        isApplicable: options.isCostApplicable,
      });
    } else {
      copy.rolledCost = null;
    }
    return copy;
  });

  return {
    selected: selectedWithCosts,
    telemetry: {
      candidatePoolIds: pool.map((b) => b.id),
      chosenIds: selected.map((b) => b.id),
      rejectionReasons,
      options: { count, forceTier1, allowTier4 },
    },
  };
}
