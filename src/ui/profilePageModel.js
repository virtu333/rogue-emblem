// What a page with blanks in the Compendium says (docs/specs/profiles.md): the rules are
// engine/Profiles.js, the drawing is profilePage.js. Pure.
import { placeChoices, profileOf, profileView } from '../engine/Profiles.js';
import { actLabel } from '../utils/actNames.js';
import { LOCKED_NAME } from './compendiumLocked.js';

const NUMBERS = ['No', 'One', 'Two', 'Three'];

/**
 * A boss's entry in the Foes list for what a save knows: as it is for one without a story, a
 * "???" row until he is met, then the boss with his `profile` (and his own name, once given).
 */
export function bossReferenceEntry(boss, facts) {
  const profile = profileOf(boss.name);
  if (!profile) return boss;
  const view = profileView(facts, boss.name);
  if (!view.met)
    return {
      name: LOCKED_NAME,
      type: boss._actLabel,
      _kind: 'boss',
      mystery: { kicker: boss._actLabel, parts: [{ kind: 'lore', text: profile.unmet }] },
    };
  return {
    ...boss,
    name: view.name,
    epithet: view.named ? `The ${boss.name.replace(/^The /, '')}` : boss.epithet,
    profile: view,
  };
}

/** What each kind of question asks for, and what the player has to choose from. */
const QUESTIONS = Object.freeze({
  skill: { choose: 'Choose a skill', one: 'skill', many: 'skills', had: 'you have found' },
  place: { choose: 'Choose a place', one: 'place', many: 'places', had: 'you have been' },
  item: { choose: 'Choose a book', one: 'book', many: 'books and scrolls', had: 'you have found' },
});

/** The words of a question of this `kind` with this many choices. */
export function questionText(kind, count) {
  const { choose, one, many, had } = QUESTIONS[kind];
  const from = count
    ? `From the ${count} ${count === 1 ? one : many} ${had}. It may not be one of them yet.`
    : 'You have found nothing to answer with yet.';
  return { choose, from };
}

/**
 * The page's blanks as parts. A skill or a book given as the answer is named and quoted from
 * the data (`gameData`).
 */
export function clueParts(view, { gameData = null, ask = null, read = null } = {}) {
  return view.blanks.map((blank) => {
    const quoted = blank.skill
      ? (gameData?.skills || []).find(({ id }) => id === blank.skill)
      : blank.item && books(gameData).find(({ name }) => name === blank.item);
    const clue = {
      kind: 'clue',
      id: blank.id,
      label: blank.label,
      filled: blank.filled,
      asks: blank.asks,
      source: quoted?.name ?? blank.source ?? '',
      text: quoted ? (quoted.lore ?? '') : blank.text,
      button: null,
    };
    if (blank.letter && read)
      clue.button = { label: blank.letter.button, run: () => read(blank.letter) };
    if (blank.asks) {
      if (ask) clue.button = { label: QUESTIONS[blank.asks].choose, run: () => ask(blank) };
      else clue.note = 'Open a save to answer.';
    }
    return clue;
  });
}

/** "Three answers left until you win another battle." */
export function guessText(left) {
  if (left <= 0) return 'No answers left. Win a battle to try again.';
  return `${NUMBERS[left]} answer${left === 1 ? '' : 's'} left until you win another battle.`;
}

/** The skills a save may answer with: the ones it has found, by name. */
export function skillChoices(skills, isFound) {
  return (skills || [])
    .filter((skill) => skill?.id && skill.name && isFound(skill))
    .map(({ id, name, description }) => ({ id, name, text: description || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The places a save may answer with: the ones it has walked, by name, each with its act. */
export function placeAnswers(facts) {
  return placeChoices(facts)
    .map(({ id, name, act }) => ({ id, name, text: actLabel(act) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The items that are books, beside the scrolls. */
const BOOK_ITEMS = new Set(['Drill Primer']);

const books = (gameData) => [
  ...(gameData?.weapons || []).filter(({ type }) => type === 'Scroll'),
  ...(gameData?.consumables || []).filter(({ name }) => BOOK_ITEMS.has(name)),
];

/** The books a save may answer with: the ones it has found, by name, each with what it says. */
export function bookAnswers(gameData, isFound) {
  return books(gameData)
    .filter(isFound)
    .map(({ name, lore }) => ({ id: name, name, text: lore || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
