// What else each side loses or regains in the exchange (Thorns, a drain, poison, a shielded first
// hit), as rows of the attack forecast's own table: on the side it happens to, beside the damage it
// changes. The rules behind each name stay in the notes under the table. Pure rows, then their DOM.
import { forecastStrikeGroups } from '../engine/Combat.js';
import { forecastLandedHits } from '../engine/ForecastHits.js';
import { WARD_NAME } from '../engine/AccessoryWard.js';

const count = (value) => Math.max(0, Math.trunc(Number(value) || 0));
const strikes = (side) => forecastStrikeGroups(side).some((g) => (g.firstHit ?? g.hit) > 0);
const hasNote = (side, id) => Boolean(side?.affixNotes?.some((note) => note.affixId === id));

/**
 * What a side's landed hits each add up to (`amounts`, in order), said once: "+7 HP a hit" when
 * they agree, else which of them it is. Null when none has any. `each` words the plain case.
 * @param {number[]} amounts
 */
export function hitAmountText(amounts, sign, each = 'a hit') {
  const most = Math.max(0, ...amounts);
  if (!most) return null;
  const runs = amounts.filter((n, i) => i === 0 || n !== amounts[i - 1]);
  if (runs.length === 1) return `${sign}${most} HP ${each}`;
  if (runs.length > 2) return `up to ${sign}${most} HP ${each}`;
  const [first, then] = runs;
  if (first && then) return `${sign}${first}, then ${sign}${then} HP`;
  const turn = amounts.lastIndexOf(first) + 1;
  // Short enough for one line of an upright phone's column, but for the rare several-hit cases.
  if (!then) return `${sign}${most} HP, art hit${turn > 1 ? 's' : ''}`;
  if (turn > 1) return `${sign}${most} HP on follow-up`;
  return amounts.length === 2 ? `${sign}${most} HP, 2nd hit` : `${sign}${most} HP from 2nd hit`;
}

/** What `which` loses to Thorns and the Briar Cloak and regains by its drain, hit by hit. */
export function hitEffects(forecast, which, each) {
  const hits = forecastLandedHits(forecast, which);
  const say = (key, sign) =>
    hitAmountText(
      hits.map((hit) => hit[key]),
      sign,
      each,
    );
  return { thorns: say('thorns', '−'), briar: say('briar', '−'), drain: say('heal', '+') };
}

/** The effects one side of the exchange feels: [{ name, value, tone, text }]. */
function sideEffects(forecast, which, affixes) {
  const own = forecast[which];
  const foe = forecast[which === 'attacker' ? 'defender' : 'attacker'];
  const rows = [];
  const add = (name, value, tone, text) => rows.push({ name, value, tone, text });
  if (strikes(own)) {
    if (foe.ward && own.damage > 1)
      add(WARD_NAME, 'first hit 1', 'loss', `${own.name}'s first hit deals 1`);
    if (hasNote(foe, 'shielded'))
      add('Shielded', 'first hit 0', 'loss', `${own.name}'s first hit deals 0`);
    const { thorns, briar, drain } = hitEffects(forecast, which);
    const back = (value) => `${own.name}: ${value} if it lands, never the last HP`;
    if (thorns) add('Thorns', thorns, 'loss', back(thorns));
    if (briar) add('Briar Cloak', briar, 'loss', back(briar));
    if (drain) add('Drain', drain, 'gain', `${own.name}: ${drain} if it lands`);
  }
  const after = (name, n) =>
    add(
      name,
      `−${n} HP after`,
      'loss',
      `${own.name} loses ${n} HP after combat if hit, never the last HP`,
    );
  if (count(own.poisonTaken)) after('Poison', count(own.poisonTaken));
  if (hasNote(foe, 'venomous')) {
    const toxic = affixes?.find((affix) => affix.id === 'venomous');
    const n = count(toxic?.effects?.poisonDamage);
    if (n) after(toxic.name, n);
  }
  return rows;
}

/**
 * One row per effect in play: { name, attacker, defender }, each side its `{ value, tone, text }`
 * or null.
 * @param {object} forecast getCombatForecast's
 * @param {object} [affixData] data/affixes.json
 */
export function forecastEffectRows(forecast, affixData = null) {
  const { attacker, defender } = forecast || {};
  if (!attacker || !defender) return [];
  const affixes = affixData?.affixes || affixData;
  const rows = new Map();
  const put = (side, effects) => {
    for (const { name, ...effect } of effects) {
      if (!rows.has(name)) rows.set(name, { name, attacker: null, defender: null });
      rows.get(name)[side] = effect;
    }
  };
  put('attacker', sideEffects(forecast, 'attacker', affixes));
  put('defender', sideEffects(forecast, 'defender', affixes));
  return [...rows.values()];
}

/** The affixes whose rows say what they do here: their notes need only a name to open. */
export const TABLED_AFFIXES = new Set(['thorns', 'shielded', 'venomous']);

/**
 * One side's half of those rows (`dl.mb-effects`), or null. Both sides carry every row, so upright
 * the two halves read across; a side with nothing to say in one leaves it empty.
 */
export function forecastEffectsElement(rows, side) {
  if (!rows.length) return null;
  const list = document.createElement('dl');
  list.className = 'mb-effects';
  rows.forEach((row, i) => {
    const effect = row[side];
    const pair = document.createElement('div');
    pair.className = effect ? `is-${effect.tone}` : 'is-empty';
    pair.style.setProperty('--mb-row', String(i));
    const term = document.createElement('dt');
    term.textContent = row.name;
    const value = document.createElement('dd');
    if (effect) {
      value.textContent = effect.value;
      pair.title = effect.text;
    }
    pair.append(term, value);
    list.append(pair);
  });
  return list;
}

/** "10×2" as the damage, then its strikes set apart (a lone "×1" is dropped upright by CSS). */
export function damageStrikes(text) {
  const parts = [];
  for (const piece of String(text).split(/(×\d+)/)) {
    if (!piece) continue;
    if (!piece.startsWith('×')) {
      parts.push(piece);
      continue;
    }
    const strikesMark = document.createElement('span');
    const lone = piece === '×1' && /^\d+×1$/.test(text);
    strikesMark.className = lone
      ? 'mb-single-hit'
      : piece === '×1'
        ? 'mb-strikes'
        : 'mb-strikes is-many';
    strikesMark.textContent = piece;
    parts.push(strikesMark);
  }
  return parts;
}
