// fateScreen.js — the screen the player knows from a commander's fall, for the one who went under
// (docs/specs/last-thread.md). Rewind is there and has nothing left in it; Accept fate is refused;
// and after two seconds there is a third way. Resolves when it is taken.

import { MenuSurface } from '../MenuSurface.js';
import { el } from '../ceremonyDom.js';
import { playCue } from '../ceremonyMusic.js';
import { stageFateDecision } from '../FateDecisionStage.js';
import { entriesOf, speakerNamed } from './lines.js';
import './lastThread.css';

const THIRD_MS = 2000;

/** @param {object} words  data/lastThread.json's `ending.fate` */
export function showLastFate(scene, words) {
  return new Promise((resolve) => {
    const surface = new MenuSurface(scene, `${words.name} has fallen`, () => {}, { modal: true });
    surface.header.querySelector('button')?.remove();
    const make = (action, label) => {
      const button = el('button', 're-btn', label);
      button.type = 'button';
      button.dataset.visionAction = action;
      surface.body.append(button);
      return button;
    };
    const rewind = make('confirm', words.rewind);
    const accept = make('cancel', words.accept);
    const goIn = make('goin', words.goIn);
    void playCue(scene, 'lord_fallen', { waitMs: 400, duck: 0.3, overHush: true });
    const seer = speakerNamed(scene, 'Sera');
    stageFateDecision(scene, surface, {
      fallen: { name: words.name, className: words.className },
      sera: seer,
      seraPresent: true,
      remaining: 0,
      reducedMotion: Boolean(scene._reduceMotion?.()),
    });
    const line = surface.root.querySelector('.ce-offer-line');
    const say = (speaker, text) =>
      line?.replaceChildren(el('b', '', speaker.toUpperCase()), document.createTextNode(text));
    say(seer?.name || 'Sera', words.offer);
    Object.assign(rewind, { textContent: words.rewind, disabled: true, className: 're-btn' });
    surface.root.querySelector('.ce-offer-actions')?.append(goIn);
    goIn.className = 're-btn re-btn--primary lt-go-in';
    goIn.hidden = true;
    const offer = () => {
      if (!goIn.hidden) return;
      goIn.hidden = false;
      goIn.focus({ preventScroll: true });
    };
    const timer = setTimeout(offer, THIRD_MS);
    const done = () => {
      clearTimeout(timer);
      scene.events?.off?.('shutdown', done);
      surface.destroy();
      resolve();
    };
    accept.addEventListener('click', () => {
      accept.disabled = true;
      const [refusal] = entriesOf(scene, [words.refuse]);
      if (refusal) say(refusal.speaker, refusal.line);
      offer();
    });
    goIn.addEventListener('click', done);
    scene.events?.once?.('shutdown', done);
    accept.focus({ preventScroll: true });
  });
}
