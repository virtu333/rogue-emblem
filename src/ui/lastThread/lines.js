// lines.js — data/lastThread.json's short `[speaker, text]` lines as the dialogue box takes them.
//
// A line is written for one person. When that person is not in the army any more, the strongest
// living lord says it in their place, else the strongest recruit (`speakerNamed`), so a run that
// lost its first lord still hears the scene. Two speakers are nobody in particular: `strong` and
// `second` are the strongest living units besides the commander and Sera, and `copied` is
// whoever the caller says (`as`), else the second.

import { everFallenUnits } from '../../engine/LaidToRest.js';
import { trueNameOf } from '../../engine/TakenNames.js';

const PORTRAITS = Object.freeze({
  'The Lieutenant': 'portrait_boss_the_lieutenant',
  Emrys: 'portrait_boss_the_lieutenant',
  'The Emperor': 'portrait_boss_the_emperor',
  Hagen: 'portrait_special_hagen',
});
const ROLES = Object.freeze(['strong', 'second', 'copied']);

const lordPortrait = (name) => `portrait_lord_${String(name).toLowerCase()}`;
const level = (unit) => (Number(unit?.level) || 0) + (unit?.tier === 'promoted' ? 20 : 0);

/** The army as it stands: a battle's units while one is on, else the run's roster. */
export function armyOf(scene) {
  const field = [...(scene?.playerUnits || []), ...(scene?.escapedUnits || [])];
  const bench = scene?.playerUnits ? scene.nonDeployedUnits || [] : [];
  const units = field.length ? [...field, ...bench] : scene?.runManager?.roster || [];
  return units.filter((unit) => Number(unit?.currentHP) > 0 && !unit._lastAlly);
}

/** The unit that says `name`'s lines. Null when nobody can. */
export function speakerNamed(scene, name) {
  const army = armyOf(scene);
  if (ROLES.includes(name)) {
    const talks = speakerNamed(scene, 'Edric');
    const others = army
      .filter((unit) => unit !== talks && !unit.isCommander && trueNameOf(unit) !== 'Sera')
      .sort((a, b) => level(b) - level(a));
    return (name === 'strong' ? others[0] : others[1]) || others[0] || talks;
  }
  const own = army.find((unit) => unit.isLord && trueNameOf(unit) === name);
  if (own) return own;
  if (name !== 'Edric') return null;
  const rest = army.filter((unit) => trueNameOf(unit) !== 'Sera');
  const lords = rest.filter((unit) => unit.isLord);
  return [...(lords.length ? lords : rest)].sort((a, b) => level(b) - level(a))[0] || null;
}

const fill = (text, tokens) =>
  Object.entries(tokens || {}).reduce(
    (line, [token, value]) => line.split(`{${token}}`).join(String(value)),
    String(text || ''),
  );

/**
 * `[speaker, text]` lines as dialogue entries: [{ speaker, line, portrait }]. A line whose speaker
 * cannot be there is left out. `as`: names to use in place of a speaker key (`captain`).
 */
export function entriesOf(scene, lines, { tokens = null, as = {} } = {}) {
  const out = [];
  for (const [who, text] of Array.isArray(lines) ? lines : []) {
    const line = fill(text, tokens);
    if (!who) {
      out.push({ speaker: null, line, portrait: null, action: true });
      continue;
    }
    if (as[who]) {
      out.push({ speaker: as[who].name, line, portrait: as[who].portrait || null });
      continue;
    }
    if (PORTRAITS[who]) {
      out.push({ speaker: who, line, portrait: PORTRAITS[who] });
      continue;
    }
    const unit = speakerNamed(scene, who);
    if (!unit) continue;
    out.push({ speaker: unit.name, line, portrait: lordPortrait(trueNameOf(unit)) });
  }
  return out;
}

/** The same lines for bubbles over the map: [{ unit, line }], a missing speaker's left out. */
export function bubblesOf(scene, lines, { tokens = null, as = {} } = {}) {
  const speaker = (who) =>
    as[who] ||
    (who === 'Emrys' && scene?.playerUnits?.find((unit) => unit._lastAlly)) ||
    speakerNamed(scene, who);
  return (Array.isArray(lines) ? lines : [])
    .map(([who, text]) => ({ unit: speaker(who), line: fill(text, tokens) }))
    .filter(({ unit }) => Boolean(unit));
}

const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']; // prettier-ignore
const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** A small count in words, as people say it; figures past twelve. */
export function countWord(n, { start = false } = {}) {
  const count = Math.max(0, Math.trunc(Number(n) || 0));
  const word = WORDS[count] ?? String(count);
  return start ? capital(word) : word;
}

/** "Once." / "Twice." / "Five times." */
export function timesWord(n) {
  const count = Math.max(0, Math.trunc(Number(n) || 0));
  if (count <= 1) return 'Once.';
  if (count === 2) return 'Twice.';
  return `${countWord(count, { start: true })} times.`;
}

/** What the run's own numbers put into the lines. */
export function runTokens(scene, { winsLeft = 1 } = {}) {
  const run = scene?.runManager;
  const used = Math.max(0, Math.trunc(Number(run?.visionCount) || 0));
  const standing = armyOf(scene).length;
  return {
    held: countWord(run?.visionChargesRemaining, { start: true }),
    rewindsToday: used > 0 ? `Today? ${countWord(used, { start: true })}.` : 'Today? You haven’t.',
    winsLeft: timesWord(winsLeft),
    down: countWord(standing, { start: true }),
    up: countWord(standing + 1),
    lost: countWord(everFallenUnits(run).length),
  };
}
