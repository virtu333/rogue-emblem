// The parts of a page with blanks in the Compendium that other entries don't have: a portrait and
// how full the page is, its clues, the letter and the questions. The words come from
// profilePageModel.js. DOM only.
import './profilePage.css';
import { MenuSurface, button, element } from './MenuSurface.js';
import { pc98PortraitElement, portraitIdFromKey } from './portraitArt.js';
import { guessText, questionText } from './profilePageModel.js';

/** The portrait of a page (its key), or null when there is no art for it. */
export function profilePortrait(key, className = 'pf-portrait') {
  const id = portraitIdFromKey(key);
  return id ? pc98PortraitElement({ id, size: 192, className }) : null;
}

/** "3 of 5", with a pip for each. */
export function profileCount({ filled, total }) {
  const count = element('p', null, 'pf-count');
  const pips = element('span', null, 'pf-pips');
  pips.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < total; i++) pips.append(element('i', null, i < filled ? 'is-on' : ''));
  count.append(pips, element('span', `${filled} of ${total}`));
  return count;
}

/** One blank of the page, or what filled it. */
export function clueCard(clue) {
  const state = clue.filled ? '' : clue.asks ? ' is-blank is-asking' : ' is-blank';
  const card = element('section', null, `pf-clue${state}`);
  card.dataset.clue = clue.id;
  const head = element('div', null, 'pf-clue-head');
  head.append(element('h4', clue.label));
  if (clue.source) head.append(element('strong', clue.source));
  card.append(head);
  if (clue.text) card.append(element('p', clue.text, 'pf-clue-text'));
  if (clue.button) {
    const press = button(clue.button.label, clue.button.run);
    press.dataset.focus = `clue-${clue.id}`;
    card.append(press);
  } else if (clue.note) card.append(element('p', clue.note, 'pf-clue-note'));
  return card;
}

/** A letter somebody never opened. */
export function openLetter(scene, letter) {
  const menu = new MenuSurface(scene, letter.title, () => menu.destroy(), { modal: true });
  menu.root.classList.add('pf-letter');
  const page = element('article', null, 're-scroll pf-letter-page');
  page.append(...letter.lines.map((line) => element('p', line)));
  menu.body.append(page);
  return menu;
}

/**
 * A question: pick a skill, a place or a book (`kind`), then answer with it. A wrong answer stays greyed while the
 * Compendium is open (`wrong`, a Set the caller keeps).
 * @param {object} options
 * @param {{ id: string, name: string, text: string }[]} options.choices
 * @param {() => number} options.guesses  answers left
 * @param {(id: string) => { ok: boolean, outcome?: string }} options.answer
 * @param {() => void} options.onRight  called once the right answer is saved
 */
export function openQuestion(
  scene,
  { kind, title, hint, choices, guesses, wrong, answer, onRight },
) {
  const { choose, from } = questionText(kind, choices.length);
  const menu = new MenuSurface(scene, title, () => menu.destroy(), { modal: true });
  menu.root.classList.add('pf-question');
  const said = element('p', null, 'pf-question-note');
  said.setAttribute('aria-live', 'polite');
  const list = element('div', null, 're-scroll re-menu pf-choices');
  const give = button(choose, () => submit(), 're-btn pf-answer');
  let chosen = null;

  const rows = choices.map((choice) => {
    const row = button(null, () => {
      chosen = choice;
      draw();
    });
    row.append(element('strong', choice.name), element('small', choice.text));
    row.dataset.choice = choice.id;
    return [choice, row];
  });
  const draw = (lead = '') => {
    const left = guesses();
    said.textContent = [lead, guessText(left)].filter(Boolean).join(' ');
    for (const [choice, row] of rows) {
      row.disabled = left <= 0 || wrong.has(choice.id);
      row.setAttribute('aria-pressed', String(choice === chosen));
    }
    give.disabled = !chosen || left <= 0;
    give.textContent = chosen ? `Answer: ${chosen.name}` : choose;
  };
  const submit = () => {
    if (!chosen) return;
    const result = answer(chosen.id);
    if (!result?.ok) return void draw("That couldn't be saved. Try again.");
    if (result.outcome === 'right') {
      menu.destroy();
      onRight();
      return;
    }
    wrong.add(chosen.id);
    chosen = null;
    draw('Not that one.');
    menu.focusContent();
  };

  list.append(...rows.map(([, row]) => row));
  menu.body.append(
    element('p', hint, 'pf-question-hint'),
    element('p', from, 'pf-question-note'),
    said,
    list,
    give,
  );
  draw();
  menu.focusContent();
  return menu;
}
