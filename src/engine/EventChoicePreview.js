// EventChoicePreview.js — what an event choice can do, said before it is made (owner decision
// 2026-10-10, docs/specs/event-nodes.md §10 "Choice previews"). The page shows every result a
// choice can have on this run's rung, from the event data itself, so the words can never
// disagree with what the engine applies. WHICH result the seed will roll stays hidden, but the odds
// of a weighted choice are said (owner decision 2026-10-10): each outcome's chance on this rung,
// read through `outcomeWeight`, the roller's own weight, as whole percentages that sum to 100. A
// check's chance and a tell's tilt are never said (they depend on the unit). Outcomes with no
// weight on this rung (Black Sun's lying strangers elsewhere) are left out, because they cannot
// happen here.
//
//   choicePreview(run, choice, { catalog, event, state }) ->
//     [{ lead, tone, text, notes: [{ term, text }], parts: [part] }]
//   lead: ''      the choice's own effects (spent whatever the outcome), or its only outcome
//         '70%' ...  the outcomes of a choice that has several: one of them happens, with this
//                    chance (largest-remainder rounding, so the leads sum to 100)
//         'Test'  a check: whose stats are read (no number is shown)
//         'Pass' / 'Fail'  the check's two outcomes
//         'Kept' / 'Broken'  a contract's two ends
//   tone: 'good' | 'bad' | '' how the outcomes compare with each other (never whether to choose it)
//   text: the outcome in a few words ("Worn Steel weapon", "Commander −40% HP, +80 gold";
//         docs/ui-principles.md 1: the core first)
//   notes: what the words mean, for the page's ⓘ and the confirmation: a worn weapon's flaws, a
//         burden's terms, shadow, a skill, and what stands in when an effect has nothing to work on
//   parts: the outcome's effects one by one ({ text, notes, art }), for the confirmation: `art` is
//         { weaponTier } | { item } | { hp } (whose HP, and by how much) | { check } (whose stats)
//
// Amounts are the ones the planner would use now: gold for the run's act (a cost's rung scale is
// the seal's, not a reward's), HP and Injury figures for the rung, a weapon's tier for the act. A
// shadow change is said only while the Eclipse runs (otherwise it does nothing). Story flags are
// the story's own memory and are never said. Pure: no Phaser, no DOM, no randomness.

import { actLabel, romanNumeral } from '../utils/actNames.js';
import { FORGE_BONUSES } from '../utils/constants.js';
import { burdenPreview } from './Burdens.js';
import { SHADOW_TERM, VISION_TERM } from './BlessingTerms.js';
import { CONTRACT_GOAL_LINES } from './Contracts.js';
import {
  EPIC_FALLBACK_TIER_OFFSET,
  accessoryTableActFor,
  effectsForAct,
  epicPoolFor,
  eventWeaponTier,
} from './EventEffects.js';
import { placeName, withArticle } from './EventResultWords.js';
import {
  byRungValue,
  choiceCost,
  counterLabel,
  fallenOfState,
  outcomeWeight,
  resolveAmount,
} from './EventSystem.js';
import { gearLostWith } from './LaidToRest.js';
import { itemDisplayName } from '../utils/itemNames.js';
import { withCommas } from '../utils/numberText.js';

const MINUS = '−';
const num = (value) => Math.trunc(Number(value) || 0);
const signed = (n) => (n < 0 ? `${MINUS}${withCommas(-n)}` : `+${withCommas(n)}`);
const upper = (text) => (text ? text[0].toUpperCase() + text.slice(1) : '');
const lower = (text) => (text ? text[0].toLowerCase() + text.slice(1) : '');

const note = (term, text) => ({ term, text });

/** "A", "A or B", "A, B or C". */
export function orList(items) {
  const list = (items || []).filter(Boolean).map(String);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} or ${list.at(-1)}`;
}

const FORGE_WORDS = Object.freeze({ might: 'Might', crit: 'Crit', hit: 'Hit', weight: 'Weight' });
const forgeStep = (stat) => `${signed(Number(FORGE_BONUSES[stat]) || 0)} ${FORGE_WORDS[stat]}`;
const FORGE_STATS = Object.freeze(['might', 'hit', 'crit', 'weight']);
/** One wear step is the negation of a forge step of its stat (WeaponWear.js). */
const wearStep = (stat) => `${signed(-(Number(FORGE_BONUSES[stat]) || 0))} ${FORGE_WORDS[stat]}`;

/** Who an `hp` or `stat` effect's scope reaches. */
const SUBJECTS = Object.freeze({
  target: 'Chosen unit',
  all: 'Everyone',
  commander: 'Commander',
  randomUnit: 'A random unit',
  lowestLevel: 'Lowest-level unit',
});

/**
 * How much an effect is worth beside another's, to tint two outcomes of one gamble apart (see
 * `tone`): only the sign of an outcome's sum is read.
 */
const WORTH = Object.freeze({
  learnSkill: 3,
  fallenSkill: 3,
  item: 3,
  blessing: 3,
  earnedBlessing: 3,
  join: 3,
  forge: 2,
  mend: 2,
  gold: 1,
  burden: -3,
  battle: -2,
  wear: -2,
});
/** Effects whose worth is their number's sign. */
const SIGNED_WORTH = Object.freeze({ vision: 2, stat: 2, counter: 1 });

function worthOf(effect, value) {
  if (effect.type === 'hp') return effect.mode === 'heal' ? 1 : -2;
  if (effect.type === 'shadow' || effect.type === 'rite') return value > 0 ? -1 : 1;
  if (effect.type === 'gold' && value < 0) return -1;
  if (SIGNED_WORTH[effect.type]) return Math.sign(value) * SIGNED_WORTH[effect.type];
  return WORTH[effect.type] || 0;
}

function skillOf(gameData, id) {
  return (gameData?.skills || []).find((skill) => skill?.id === id) || null;
}

const skillName = (gameData, id) => skillOf(gameData, id)?.name || String(id || '');

const skillNotes = (gameData, ids) =>
  ids.map((id) => note(skillName(gameData, id), skillOf(gameData, id)?.description || ''));

function blessingOf(gameData, id) {
  return (gameData?.blessings?.blessings || []).find((b) => b?.id === id) || null;
}

/** Names of the gear that laying this event's fallen ally to rest would lose now. */
export function gearLostNames(run, state) {
  return gearLostWith(run, fallenOfState(run, state)).map((item) =>
    itemDisplayName(item, run.gameData?.skills),
  );
}

/**
 * One effect: { text, notes, worth, who?, does?, proper?, art?, fight? } ('' text for an effect that
 * says nothing to the player). `who` + `does` make up the text when the effect has a subject, so
 * two effects on the same unit are said once ("Chosen unit learns Drain, −3 max HP"); `proper`
 * text keeps its capital inside a sentence.
 * @param {object} effect - an event effect definition (events.json), never a result record
 * @param {object} ctx - { run, catalog, event, state, choice, later? } (`later`: paid after a
 *   battle or a contract, from a purse nobody can know yet)
 */
export function effectPreview(effect, ctx) {
  const { run, catalog, event, state } = ctx;
  const gameData = run?.gameData;
  const act = run?.currentAct;
  const say = (text, { notes = [], value = 0, ...rest } = {}) => ({
    text,
    notes: notes.filter((n) => n?.text),
    worth: text ? worthOf(effect, value) : 0,
    ...rest,
  });
  /** "<Who> <does>", kept apart for the merge. */
  const does = (who, what, rest) => say(`${who} ${what}`, { who, does: what, ...rest });
  switch (effect?.type) {
    case 'gold': {
      if (effect.refund === true) return say('Your gold back');
      const asked = resolveAmount(effect.value, act);
      // A loss takes only what is there once the choice is paid for (EventEffects.planGold).
      const held = Math.max(0, num(run?.gold) - choiceCost(run, ctx.choice, catalog));
      const value = asked < 0 && !ctx.later ? -Math.min(-asked, held) : asked;
      return value ? say(`${signed(value)} gold`, { value }) : say('');
    }
    case 'item': {
      const accessory = (tierOffset) => {
        const table = actLabel(accessoryTableActFor(run, tierOffset));
        return say(`${table ? `${table} accessory` : 'Accessory'}`, { proper: Boolean(table) });
      };
      if (effect.pool?.kind === 'epic')
        // None left to give means an accessory (EventEffects.planEpic), settled after the fight.
        return epicPoolFor(run).length > 0
          ? say('Epic weapon', {
              notes: [
                note(
                  'Epic weapon',
                  'One of a kind, and someone here can use it. If no one left can use one, an accessory instead.',
                ),
              ],
              proper: true,
            })
          : accessory(EPIC_FALLBACK_TIER_OFFSET);
      if (effect.pool?.kind === 'accessory') return accessory(effect.pool.tierOffset);
      if (effect.pool) {
        const tier = eventWeaponTier(act, effect.pool.tierOffset);
        const steps = Math.max(0, num(effect.wear));
        const art = { weaponTier: tier };
        if (!steps) return say(`${tier} weapon`, { art, proper: true });
        return say(`Worn ${tier} weapon`, { art, notes: [note('Worn weapon', flaws(steps))] });
      }
      return effect.name ? say(effect.name, { art: { item: effect.name }, proper: true }) : say('');
    }
    case 'learnSkill': {
      if (typeof effect.skillId === 'string')
        return does(SUBJECTS.target, `learns ${skillName(gameData, effect.skillId)}`, {
          notes: skillNotes(gameData, [effect.skillId]),
        });
      if (Array.isArray(effect.pool))
        return does(
          SUBJECTS.target,
          `learns ${orList(effect.pool.map((id) => skillName(gameData, id)))}`,
          { notes: skillNotes(gameData, effect.pool) },
        );
      const types = Object.keys(effect.poolByType || {}).map((t) => t.toLowerCase());
      return does(SUBJECTS.target, `learns ${withArticle(orList(types))} skill`, {
        notes: [note('Skill', 'One for the weapon they use.')],
      });
    }
    case 'fallenSkill':
      return does(SUBJECTS.target, `learns one of ${state?.fallen?.name || 'the fallen'}'s skills`);
    case 'hp': {
      const who = SUBJECTS[effect.scope] || 'A unit';
      const heal = effect.mode === 'heal';
      const to = heal ? NaN : Number(effect.to);
      const percent = Number(byRungValue(effect.percentByRung, run?.difficultyId, effect.percent));
      const flat = Number(effect.value);
      const art = {
        hp: {
          scope: effect.scope,
          mode: heal ? 'heal' : 'damage',
          percent: Number.isFinite(percent) ? percent : null,
          value: Number.isFinite(flat) ? Math.abs(num(flat)) : null,
          to: Number.isFinite(to) ? Math.max(1, num(to)) : null,
        },
      };
      if (Number.isFinite(to)) return does(who, `drops to ${art.hp.to} HP`, { art });
      const amount = Number.isFinite(flat)
        ? `${art.hp.value} HP`
        : Number.isFinite(percent)
          ? `${percent}% HP`
          : '';
      if (heal) return does(who, amount ? `+${amount}` : 'heals to full', { art });
      return does(who, `${MINUS}${amount}`, { art });
    }
    case 'shadow': {
      const value = num(effect.value);
      if (!value || !run?.isEclipseActive?.()) return say('');
      return say(`${signed(value)} shadow`, { value, notes: [note('Shadow', SHADOW_TERM)] });
    }
    case 'vision': {
      const value = num(effect.value);
      return value
        ? say(`${signed(value)} Vision`, { value, notes: [note('Vision', VISION_TERM)] })
        : say('');
    }
    case 'rite': {
      // The court circle's words (engine/Rite.js), named as the route map's chip names them:
      // "The Rite: −1 word", "The Rite: +2 words".
      const delta = num(effect.delta);
      return delta
        ? say(`The Rite: ${signed(delta)} ${Math.abs(delta) === 1 ? 'word' : 'words'}`, {
            value: delta,
            notes: [note('The Rite', 'The more words spoken, the stronger the last bosses.')],
          })
        : say('');
    }
    case 'blessing': {
      const tier = romanNumeral(effect.tier);
      return say(`Random ${tier ? `Tier ${tier} ` : ''}blessing`, {
        notes: [
          note(
            'Blessing',
            `Lasts the rest of the run.${tier ? ' Tiers go from I to IV, the strongest.' : ''}`,
          ),
        ],
      });
    }
    case 'earnedBlessing': {
      const blessing = blessingOf(gameData, effect.id);
      const name = blessing?.name || effect.id;
      return say(`Blessing: ${name}`, { notes: [note(name, blessing?.description || '')] });
    }
    case 'burden': {
      const params = { ...(effect.params || {}) };
      if (params.owed !== undefined) params.owed = resolveAmount(params.owed, act);
      const words = burdenPreview(effect.id, params, {
        catalog,
        difficultyId: run?.difficultyId,
      });
      // A Debt names what it owes in the line itself: two outcomes owing different sums differ.
      const owed =
        effect.id === 'debt' && params.owed > 0 ? ` of ${withCommas(params.owed)} gold` : '';
      return say(`${words.label}${owed}`, {
        notes: [note(words.label, `${upper(words.detail.replace(/^\d+ G owed: /, ''))}.`)],
        proper: true,
      });
    }
    case 'layToRest': {
      const lost = gearLostNames(run, state);
      return say(`${state?.fallen?.name || 'The fallen'} can never be revived`, {
        notes: lost.length
          ? [note('No room in the convoy', `Lost for good: ${lost.join(', ')}.`)]
          : [],
        proper: Boolean(state?.fallen?.name),
      });
    }
    case 'consume': {
      const uses = Math.max(1, num(effect.uses) || 1);
      return say(
        `Spends ${uses === 1 ? withArticle(effect.name) : `${uses} ${effect.name}`} ${uses === 1 ? 'use' : 'uses'}`,
        { art: { item: effect.name } },
      );
    }
    case 'stat': {
      const value = num(effect.value);
      const stats = Array.isArray(effect.stat) ? effect.stat : [effect.stat];
      const stat =
        stats.length === 1 && stats[0] === 'best'
          ? 'to their highest stat'
          : orList(stats.map((s) => (s === 'HP' ? 'max HP' : s)));
      return does(SUBJECTS[effect.scope] || SUBJECTS.target, `${signed(value)} ${stat}`, { value });
    }
    case 'counter': {
      const delta = num(effect.delta);
      return delta
        ? say(`${counterLabel(event, effect.key)} ${signed(delta)}`, { value: delta, proper: true })
        : say('');
    }
    case 'join': {
      const classes = effect.class ? [effect.class] : effect.classPool || [];
      return say(`${upper(withArticle(orList(classes) || 'stranger'))} joins`);
    }
    case 'contract': {
      const goal = CONTRACT_GOAL_LINES[effect.goal];
      const ends = contractEnds(effect, ctx);
      return say(`Contract: ${goal?.short || 'next battle'}`, {
        notes: [
          ...contractNotes(effect),
          ...ends.map((end) => note(end.lead, `${end.text}.`)),
          ...ends.flatMap((end) => end.notes),
        ],
      });
    }
    case 'routeEdit':
      return effect.op === 'addRoad'
        ? say('A new road opens from here')
        : say(`A place ahead becomes ${withArticle(placeName(effect.toType))}`);
    case 'forge': {
      const stat = effect.stat && effect.stat !== 'random' ? effect.stat : null;
      return does(
        SUBJECTS.target,
        stat ? `gets a free forge, ${forgeStep(stat)}` : 'gets a free forge',
        {
          notes: [
            note(
              'Free forge',
              stat
                ? 'On the weapon they have equipped.'
                : `One of ${orList(FORGE_STATS.map(forgeStep))}, at random, on the weapon they have equipped.`,
            ),
          ],
        },
      );
    }
    case 'wear':
      return say("Chosen unit's weapon gets a flaw", {
        notes: [note('Flaw', flaws(1))],
      });
    case 'mend':
      return say("Chosen unit's worn weapons are repaired");
    case 'battle': {
      const bonus = num(effect.enemyLevelBonus);
      const elite = effect.elite === true;
      const fight = `${elite ? 'An elite fight' : 'A fight'}${
        bonus > 0 ? `, foes +${bonus} ${bonus === 1 ? 'level' : 'levels'}` : ''
      }`;
      const recruit = effect.recruit
        ? `${upper(withArticle(orList(effect.recruit.class ? [effect.recruit.class] : effect.recruit.classPool || []) || 'stranger'))} there can join you`
        : '';
      const won = effectsForAct(effect.afterVictory, ctx.run?.currentAct)
        .map((e) => effectPreview(e, { ...ctx, later: true }))
        .filter((p) => p.text);
      const spoils = phraseOf(won, { first: false });
      const terms = [
        ...(elite ? [note('Elite fight', 'Harder foes, better spoils.')] : []),
        ...(recruit ? [note('Joining', 'Reach them with a lord and Talk.')] : []),
      ];
      const facing = [fight, recruit].filter(Boolean).join('. ');
      return say([facing, spoils ? `Win: ${spoils}` : ''].filter(Boolean).join('. '), {
        notes: [...terms, ...won.flatMap((p) => p.notes)],
        // The fight and what winning it brings, apart (the confirmation gives each its own line).
        fight: { text: facing, notes: terms, spoils: won },
      });
    }
    default:
      // flag: the story's memory, not news.
      return say('');
  }
}

/** What N wear steps do to a weapon, and who undoes them. */
function flaws(steps) {
  const each = orList(FORGE_STATS.map(wearStep));
  return `${steps === 1 ? `One random flaw: ${each}` : `${steps} random flaws, each ${each}`}. A shop's forge repairs ${steps === 1 ? 'it' : 'them'}.`;
}

/**
 * Effects as one phrase: a subject is said once ("Chosen unit learns Drain, −3 max HP"), and only
 * a name keeps its capital past the first word.
 */
function phraseOf(parts, { first = true } = {}) {
  let who = null;
  return parts
    .map((part, i) => {
      const again = Boolean(part.who) && part.who === who;
      who = part.who || null;
      if (again) return part.does;
      return (i === 0 && first) || part.proper ? part.text : lower(part.text);
    })
    .join(', ');
}

/** A contract's two ends as lines: what keeping it pays, what breaking it costs. */
function contractEnds(effect, ctx) {
  return [
    ['Kept', 'good', effect.reward],
    ['Broken', 'bad', effect.penalty],
  ]
    .map(([lead, tone, effects]) => ({
      lead,
      tone,
      ...effectsPreview(effects, { ...ctx, later: true }),
    }))
    .filter((end) => end.text);
}

function contractNotes(effect) {
  const goal = CONTRACT_GOAL_LINES[effect.goal];
  return [
    ...(goal ? [note('Contract', goal.line)] : []),
    ...(effect.goal === 'underPar'
      ? [note('Par', "A battle's target turn count, shown as you fight.")]
      : []),
  ];
}

/** A list of effects as one phrase ('' when none says anything), its notes and its parts. */
function effectsPreview(effects, ctx) {
  const parts = effectsForAct(effects, ctx.run?.currentAct)
    .map((effect) => effectPreview(effect, ctx))
    .filter((part) => part.text);
  return {
    text: phraseOf(parts),
    notes: parts.flatMap((part) => part.notes),
    parts,
    worth: parts.reduce((sum, part) => sum + part.worth, 0),
  };
}

/**
 * When an outcome's fallback stands in (EventCommands: an effect that has nothing to work on),
 * in the words of the effect that comes up empty.
 */
function fallbackCondition(effects) {
  for (const effect of effects || []) {
    if (effect?.type === 'learnSkill' || effect?.type === 'fallenSkill')
      return 'If nothing is left to learn';
    if (effect?.type === 'routeEdit')
      return effect.op === 'addRoad' ? 'If no road can be added' : 'If no place ahead can change';
    if (effect?.type === 'wear') return "If the weapon can't take a flaw";
    if (effect?.type === 'forge') return "If the weapon can't take more";
    if (effect?.type === 'mend') return 'If nothing is worn';
  }
  return "If that can't happen";
}

/**
 * An outcome's fallback as a note ("If nothing is left to learn: everyone +20% HP instead."; "…:
 * just the Steel weapon." when it is only part of what the outcome gives). Null for an empty
 * fallback (nothing happens instead: the outcome's line already reads as what it can do at most).
 */
function fallbackPreview(outcome, ctx) {
  const fallback = effectsPreview(outcome.fallback, ctx);
  if (!fallback.text) return null;
  const main = new Set((outcome.effects || []).map((effect) => effectPreview(effect, ctx).text));
  const subset = fallback.parts.every((part) => main.has(part.text));
  return {
    note: note(
      fallbackCondition(outcome.effects),
      subset
        ? `Just the ${phraseOf(fallback.parts, { first: false })}.`
        : `${fallback.text} instead.`,
    ),
    notes: fallback.notes,
  };
}

const NOTHING = 'Nothing happens';
const GOES_ON = 'More choices follow';

/**
 * Whole percentages for weights, summing to exactly 100 (largest remainder; ties go to the
 * earlier entry). A lone weight is 100.
 */
export function percentShares(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return weights.map(() => 0);
  const exact = weights.map((w) => (w / total) * 100);
  const shares = exact.map(Math.floor);
  let left = 100 - shares.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, rem: x - Math.floor(x) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left--)
    shares[order[k].i]++;
  return shares;
}

/** One outcome as a line, or null for one that says nothing of a choice's only outcome. */
function outcomePreview(outcome, ctx, { alone }) {
  const main = effectsPreview(outcome?.effects, ctx);
  const opensBattle = (outcome?.effects || []).some((e) => e?.type === 'battle');
  const next = typeof outcome?.next === 'string' && outcome.next && !opensBattle;
  const more = next ? { text: GOES_ON, notes: [] } : null;
  let text = [main.text, more ? (main.text ? lower(GOES_ON) : GOES_ON) : '']
    .filter(Boolean)
    .join(', ');
  if (!text && alone) return null;
  if (!text) text = NOTHING;
  const fallback = Array.isArray(outcome?.fallback) ? fallbackPreview(outcome, ctx) : null;
  const parts = [...main.parts, ...(more ? [more] : [])];
  return {
    text,
    notes: [...main.notes, ...(fallback ? [fallback.note, ...fallback.notes] : [])],
    parts: parts.length ? parts : [{ text, notes: [] }],
    worth: main.worth,
    // What stands in belongs to the outcome, not to one of its effects.
    ...(fallback ? { fallback: fallback.note } : {}),
  };
}

/** "Chosen unit's SKL + SPD" / "Your army's best LCK". */
function checkWords(check) {
  const stats = (check?.stats || []).join(' + ');
  return `${check?.of === 'bestInArmy' ? "Your army's best" : "Chosen unit's"} ${stats}`;
}

/** The one contract of a choice that brings nothing else, else null. */
function loneContract(outcomes) {
  if (outcomes.length !== 1) return null;
  const said = (outcomes[0].effects || []).filter((e) => e?.type !== 'flag');
  return said.length === 1 && said[0].type === 'contract' ? said[0] : null;
}

/** The same term is explained once a line. */
function onceEach(notes) {
  const seen = new Set();
  return notes.filter((n) => !seen.has(n.term) && seen.add(n.term));
}

/**
 * What a choice can do, as lines (see the header). Empty for a choice that does nothing
 * besides its price (a toll paid, leaving).
 * @param {object} run - RunManager
 * @param {object} choice - the choice's definition (the face and page in play)
 * @param {{ catalog?: object, event?: object, state?: object }} [context]
 * @returns {{ lead: string, tone: string, text: string, notes: { term: string, text: string }[],
 *   parts: object[], fallback?: object }[]}
 */
export function choicePreview(run, choice, { catalog = null, event = null, state = null } = {}) {
  if (!choice) return [];
  const ctx = { run, catalog: catalog || run?.gameData?.events || null, event, state, choice };
  const lines = [];
  const push = (lead, tone, entry) => {
    if (!entry) return;
    const { text, notes, parts, fallback } = entry;
    lines.push({
      lead,
      tone,
      text,
      notes: onceEach(notes),
      parts,
      ...(fallback ? { fallback } : {}),
    });
  };
  const own = effectsPreview(choice.effects, ctx);
  if (own.text) push('', '', own);
  const outcomes = Array.isArray(choice.outcomes) ? choice.outcomes : [];
  if (choice.check) {
    const text = checkWords(choice.check);
    push('Test', '', {
      text,
      notes: [note('Test', 'Higher is better.')],
      parts: [{ text, notes: [], art: { check: choice.check } }],
    });
    for (const id of ['pass', 'fail']) {
      const outcome = outcomes.find((o) => o?.id === id);
      const entry = outcome ? outcomePreview(outcome, ctx, { alone: false }) : null;
      push(id === 'pass' ? 'Pass' : 'Fail', id === 'pass' ? 'good' : 'bad', entry);
    }
    return lines;
  }
  const possible = outcomes.filter((outcome) => outcomeWeight(run, outcome) > 0);
  const contract = loneContract(possible);
  if (contract) {
    contractEnds(contract, ctx).forEach((end, i) =>
      push(
        end.lead,
        end.tone,
        i ? end : { ...end, notes: [...contractNotes(contract), ...end.notes] },
      ),
    );
    return lines;
  }
  const alone = possible.length <= 1;
  const entries = [];
  const seen = new Map();
  for (const outcome of possible) {
    const entry = outcomePreview(outcome, ctx, { alone });
    if (!entry) continue;
    const key = `${entry.text}\n${entry.notes.map((n) => n.text).join('\n')}`;
    // Outcomes that read the same are one line, and their chances add.
    if (seen.has(key)) {
      seen.get(key).weight += outcomeWeight(run, outcome);
      continue;
    }
    const merged = { ...entry, weight: outcomeWeight(run, outcome) };
    seen.set(key, merged);
    entries.push(merged);
  }
  // One outcome is simply what the choice does; several lead with their chance, tinted only
  // where that tells them apart.
  if (entries.length === 1) push('', '', entries[0]);
  else {
    const shares = percentShares(entries.map((entry) => entry.weight));
    const tones = entries.map(({ worth }) => (worth > 0 ? 'good' : worth < 0 ? 'bad' : ''));
    const apart = new Set(tones).size > 1;
    entries.forEach((entry, i) => push(`${shares[i]}%`, apart ? tones[i] : '', entry));
  }
  return lines;
}
