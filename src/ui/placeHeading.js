// placeHeading.js — a service's heading when its stop has a name (docs/specs/named-places.md):
// the place's name, with what it is under it. The dialog itself keeps the kind as its name.

import { placeNameHere } from '../engine/PlaceNames.js';
import { element } from './MenuSurface.js';

/** The name of the stop a service stands at: its place's, or an authored stop's own. */
export function servicePlaceName(node) {
  return placeNameHere(node) || node?.title || null;
}

/** Head an open MenuSurface with the stop's name over its kind; a stop with no name keeps the kind. */
export function headWithPlace(surface, node, kind) {
  const name = servicePlaceName(node);
  const heading = surface.header.querySelector('h2');
  if (!name || !heading) return;
  heading.classList.add('re-place-heading');
  heading.replaceChildren(element('span', name), element('small', kind));
}
