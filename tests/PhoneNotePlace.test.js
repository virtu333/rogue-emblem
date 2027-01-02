// Where a passing note lies on a phone (src/ui/phoneNotePlace.js). It can go wrong by lying
// over the button the player taps next, over the prologue's guide or a field note, or by
// climbing off a screen that is all buttons. Boxes are an upright 390x844 phone's.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { placePhoneNote } from '../src/ui/phoneNotePlace.js';
import { installFakeDom } from './helpers/fakeDom.js';

const SCREEN = { width: 390, height: 844 };
let doc;
let host;
let front; // what stands at the point asked for

beforeEach(() => {
  const dom = installFakeDom(vi);
  doc = dom.doc;
  host = dom.host;
  doc.documentElement = doc.createElement('html');
  doc.documentElement.classList.add('touch-ui');
  front = null;
  doc.elementFromPoint = () => front;
  vi.stubGlobal('innerWidth', SCREEN.width);
  vi.stubGlobal('innerHeight', SCREEN.height);
  vi.stubGlobal('getComputedStyle', (el) => ({ overflowY: el.scrolls ? 'auto' : 'visible' }));
});
afterEach(() => vi.unstubAllGlobals());

function add(tag, className, rect, parent = host) {
  const el = doc.createElement(tag);
  el.className = className;
  el.rect = rect;
  parent.append(el);
  el.parentElement = parent;
  return el;
}

/** The note as the stylesheet puts it, moved by the top or bottom it is given. */
function note({ height = 47, width = 130 } = {}) {
  const el = add('div', 're-hint-toast', null);
  el.getBoundingClientRect = () => {
    const overMap = el.classList.contains('is-over-map');
    const top = el.style.top
      ? parseFloat(el.style.top)
      : overMap
        ? 8
        : SCREEN.height - (parseFloat(el.style.bottom) || 16) - height;
    const left = (SCREEN.width - width) / 2;
    return { left, right: left + width, top, bottom: top + height, width, height };
  };
  return el;
}

it('on the route map it stands above Travel and the dock', () => {
  add('button', 'travel', { left: 12, top: 736, width: 366, height: 48 });
  add('button', 'menu', { left: 12, top: 790, width: 87, height: 44 });
  add('button', 'roster', { left: 106, top: 790, width: 87, height: 44 });
  const toast = note();
  placePhoneNote(toast);
  // 8 px clear of Travel's top edge at 736.
  expect(toast.getBoundingClientRect().bottom).toBe(728);
});

it('a list that scrolls under it does not push it up, nor a screen full of buttons', () => {
  const list = add('div', 'list', { left: 0, top: 100, width: 390, height: 744 });
  list.scrolls = true;
  add('button', 'row', { left: 12, top: 780, width: 366, height: 60 }, list);
  const toast = note();
  placePhoneNote(toast);
  expect(toast.getBoundingClientRect().bottom).toBe(828);
  for (let top = 100; top < 840; top += 50)
    add('button', 'tile', { left: 12, top, width: 366, height: 48 });
  placePhoneNote(toast);
  expect(toast.getBoundingClientRect().bottom).toBe(828);
});

it('in a battle it lies over the map, below the guide and a field note', () => {
  host.classList.add('battlefield-lab');
  doc.getElementById('game-container').rect = { left: 0, top: 0, width: 390, height: 565 };
  const rail = add('section', 'mobile-battle-hud', { left: 0, top: 565, width: 390, height: 279 });
  add('button', 'end', { left: 8, top: 794, width: 88, height: 44 }, rail);
  front = rail;
  const toast = note();
  placePhoneNote(toast);
  expect(toast.getBoundingClientRect()).toMatchObject({ top: 8, bottom: 55 });
  const guide = add('section', 're-coach', { left: 8, top: 8, width: 374, height: 53 });
  placePhoneNote(toast);
  expect(toast.getBoundingClientRect().top).toBe(69);
  guide.hidden = true;
  add('div', 're-guide', { left: 20, top: 18, width: 226, height: 150 });
  placePhoneNote(toast);
  expect(toast.getBoundingClientRect().top).toBe(176);
});

it('a computer keeps the place the stylesheet gives it', () => {
  doc.documentElement.classList.remove('touch-ui');
  add('button', 'travel', { left: 12, top: 790, width: 366, height: 48 });
  const toast = note();
  placePhoneNote(toast);
  expect(toast.style.bottom || '').toBe('');
  expect(toast.classList.contains('is-over-map')).toBe(false);
});
