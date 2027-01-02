// runRememberView.js - the run-end screen's way into "Who will you remember?" (RememberMenu.js),
// and, once it is answered, who was remembered and where they will be met. DOM only.
import { button, element } from './MenuSurface.js';
import { personFace } from './personPlate.js';
import {
  REMEMBER_TITLE,
  personView,
  rememberChoiceModel,
  rememberedNote,
} from './rememberedModel.js';
import { showRememberMenu } from './RememberMenu.js';

const FACES = 3;

/** The block for the summary's people, or null when the run left nobody to remember. */
export function runRememberBlock(scene, meta) {
  const model = meta?.getRememberedNames ? rememberChoiceModel(meta, scene.gameData) : null;
  if (!model) return null;
  const block = element('section', null, 'rs-remember');
  block.setAttribute('aria-label', REMEMBER_TITLE);
  const answered = (name) => {
    const record = meta.getRememberedNames().book.find((r) => r.name === name);
    if (!record) return;
    const person = personView(record, scene.gameData);
    const words = element('p', null, 'nm-kept-words');
    words.append(
      element('strong', `${person.title} is remembered.`),
      element('span', rememberedNote(meta, name)),
    );
    const kept = element('div', null, 'nm-kept');
    kept.append(personFace(scene, person), words);
    kept.tabIndex = -1;
    block.replaceChildren(kept);
    kept.focus({ preventScroll: true });
  };
  const door = button(
    null,
    () => showRememberMenu(scene, meta, { onClose: (name) => name && answered(name) }),
    'nm-door',
  );
  const faces = element('span', null, 'nm-door-faces');
  for (const person of model.people.slice(0, FACES)) faces.append(personFace(scene, person));
  door.append(element('strong', REMEMBER_TITLE), faces);
  block.append(door);
  return block;
}
