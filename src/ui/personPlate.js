// personPlate.js - a remembered person in a menu: the face, the name with its title, and what
// they are (rememberedModel.js personView). DOM only.
import { element } from './MenuSurface.js';
import { unitPortrait } from './unitPortrait.js';
import './names.css';

/** Their face, or their initial where no portrait is drawn: a face is decoration. */
export function personFace(scene, person, className = 'nm-face') {
  let face = null;
  try {
    face = unitPortrait(scene, scene.gameData, person.unit, className);
  } catch {
    /* the initial stands in */
  }
  face ||= element('span', person.name.slice(0, 1), `${className} nm-initial`);
  face.setAttribute('aria-hidden', 'true');
  return face;
}

/** Face, name and title, and a line under them. */
export function personHead(scene, person, line) {
  const head = element('div', null, 'nm-head');
  const words = element('div');
  words.append(element('h2', person.title), element('p', line, 'nm-line'));
  head.append(personFace(scene, person, 'nm-face-large'), words);
  return head;
}

/** What they bring whatever happens: each trait, with its rule. */
export function personTraits(person) {
  const list = element('dl', null, 'nm-traits');
  for (const trait of person.traits)
    list.append(element('dt', trait.name), element('dd', trait.text));
  return list;
}
