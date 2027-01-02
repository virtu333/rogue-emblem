// What a boss's page in the Compendium says (docs/specs/profiles.md): the rules are
// engine/Profiles.js, the drawing is profilePage.js. Pure.
import { knownBossName, profileOf, profileView } from '../engine/Profiles.js';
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
  const own = knownBossName(facts, boss.name);
  return {
    ...boss,
    name: view.name,
    epithet: own ? `The ${boss.name}` : boss.epithet,
    profile: view,
  };
}

/** The page's blanks as parts. A skill given as the answer is named and quoted from the data. */
export function clueParts(view, { skills = [], ask = null, read = null } = {}) {
  return view.blanks.map((blank) => {
    const skill = blank.skill ? skills.find(({ id }) => id === blank.skill) : null;
    const clue = {
      kind: 'clue',
      id: blank.id,
      label: blank.label,
      filled: blank.filled,
      asks: blank.asks,
      source: skill?.name ?? blank.source ?? '',
      text: skill ? (skill.lore ?? '') : blank.text,
      button: null,
    };
    if (blank.letter && read)
      clue.button = { label: blank.letter.button, run: () => read(blank.letter) };
    if (blank.asks) {
      if (ask) clue.button = { label: 'Choose a skill', run: () => ask(blank) };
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
