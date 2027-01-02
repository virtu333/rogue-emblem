// CampLoom.js — the loom at Home Base (docs/specs/last-thread.md): it stands in the camp once a
// run on one of the two highest rungs has been won, with a length of cloth for every lord who has
// come home from one. Tapped, it is shown large with what is on it. After the ending it is whole.

import { LAST_THREAD_MILESTONES, lastThreadConfig, lordsOnTheLoom } from '../../engine/LastThread.js'; // prettier-ignore
import { clothColours, LOOM_LORDS, paintTapestry } from '../../art/lastThread/tapestry.js';
import { makeCanvas } from '../../art/keyart/plateKit.js';
import { el } from '../ceremonyDom.js';
import { MenuSurface } from '../MenuSurface.js';
import './lastThread.css';

/**
 * What is on it: null while nobody has come home from such a winter. Two separate facts about a
 * lord: `met` (in any run, so they can be chosen to lead) and `on` (they came home alive from a
 * Nightfall or Black Sun win, so their length is in the cloth).
 */
export function loomView(meta, gameData) {
  const config = lastThreadConfig(gameData);
  if (!config?.loom) return null;
  const whole = meta?.hasMilestone?.(LAST_THREAD_MILESTONES.done) === true;
  const home = lordsOnTheLoom(meta?.runRecords);
  if (!whole && !home.size) return null;
  const { name, text, done } = config.loom;
  return {
    name,
    whole,
    text: whole ? done : text,
    lords: LOOM_LORDS.map((lord) => ({
      lord,
      on: whole || home.has(lord),
      met: home.has(lord) || meta?.hasMetLord?.(lord) !== false,
    })),
  };
}

/** The lords in the cloth, for the stitches under their names in camp (CampCourt). */
export function wovenLords(view) {
  return new Map(
    (view?.lords || [])
      .filter((entry) => entry.on && entry.met)
      .map(({ lord }) => [lord, clothColours(lord)]),
  );
}

const painted = new Map();
function picture(view, small) {
  const on = view.lords.filter((entry) => entry.on).map((entry) => entry.lord);
  const key = `${small}|${view.whole}|${on}`;
  if (!painted.has(key)) painted.set(key, paintTapestry(on, { whole: view.whole, small }));
  const { w, h, px } = painted.get(key);
  const canvas = makeCanvas(w, h);
  const pixels = new ImageData(new Uint8ClampedArray(px.buffer.slice(0)), w, h);
  canvas.getContext('2d').putImageData(pixels, 0, 0);
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

/** The loom among the lords in camp, as CampCourt appends it; null when there is none. */
export function campLoom(scene, view) {
  try {
    if (!view) return null;
    const loom = el('button', `lt-loom${view.whole ? ' is-whole' : ''}`);
    loom.type = 'button';
    loom.dataset.focus = 'loom';
    loom.setAttribute('aria-label', view.name);
    loom.append(picture(view, true));
    loom.addEventListener('click', () => openLoom(scene, view));
    return loom;
  } catch {
    return null; // the camp is all there without it
  }
}

function openLoom(scene, view) {
  const surface = new MenuSurface(scene, view.name, () => surface.destroy(), { modal: true });
  surface.root.classList.add('lt-loom-card');
  surface.root.style.height = 'fit-content';
  const cloth = picture(view, false);
  cloth.className = 'lt-loom-cloth';
  surface.body.append(cloth, el('p', 'lt-loom-text', view.text), loomNames(view));
  surface.focusContent();
}

/** Who is in it, and who in camp isn't yet. A lord nobody has met is counted, never named. */
function loomNames(view) {
  const groups = el('dl', 'lt-loom-names');
  const group = (title, entries, className) => {
    if (!entries.length) return;
    const names = el('dd', className);
    for (const { lord } of entries) {
      const name = el('span', '', lord);
      const [dark, light] = clothColours(lord);
      name.style.setProperty('--lt-dark', dark);
      name.style.setProperty('--lt-light', light);
      names.append(name);
    }
    groups.append(el('dt', '', title), names);
  };
  group('In the cloth', view.lords.filter((entry) => entry.on && entry.met), 'is-on'); // prettier-ignore
  group('In camp, not in the cloth yet', view.lords.filter((entry) => !entry.on && entry.met), ''); // prettier-ignore
  const unmet = view.lords.filter((entry) => !entry.met).length;
  if (unmet) groups.append(el('dt', '', `${unmet} still to meet`));
  return groups;
}
