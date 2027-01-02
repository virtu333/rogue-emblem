// phoneNotePlace — where a passing note lies on a phone.
//
// A phone keeps its buttons along the bottom edge (the battle rail's commands, the route
// map's Travel and dock, a menu's way out), so a note there hides the next tap's button.
// In a battle it lies over the top of the map, clear of what is docked there. Anywhere else
// it lies just above the buttons it would cover; with the route map's buttons beside the
// map (a phone on its side), over the map. A computer keeps the stylesheet's place.

const GAP = 8;
// What else is docked over the map: the prologue's guide strip and a field note's card.
const DOCKED = '.re-coach:not([hidden]), .re-guide';

/** The box of `el` when it takes room on the screen, else null. */
function boxOf(el) {
  const box = el?.getBoundingClientRect?.();
  return box && box.height > 0 && box.width > 0 ? box : null;
}

const overlaps = (a, b) =>
  a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left;

function setStyle(el, styles) {
  for (const [name, value] of Object.entries(styles))
    if (el.style[name] !== value) el.style[name] = value;
}

/** `el` while it is on the screen and nothing stands over its point (x, y), else null. */
function inFront(el, at) {
  const box = boxOf(el);
  return box && el.contains(document.elementFromPoint?.(...at(box))) ? el : null;
}

/** The phone battle's rail, while no menu or dialog stands over it. */
const openRail = () =>
  inFront(document.querySelector('.battlefield-lab .mobile-battle-hud:not([hidden])'), (box) => [
    (box.left + box.right) / 2,
    Math.max(box.top, box.bottom - 24),
  ]);

/** The route map, where its buttons stand beside it (a phone on its side). */
const openRoad = () =>
  globalThis.innerWidth > globalThis.innerHeight &&
  inFront(document.querySelector('.re-loom-wrap'), (box) => [
    (box.left + box.right) / 2,
    box.top + 12,
  ]);

/** Centre `note` on `host` and keep it no wider. */
function centreOn(note, host, widest) {
  const box = boxOf(host);
  const room = box ? Math.max(160, Math.floor(box.width - 16)) : 0;
  setStyle(note, {
    left: box ? `${Math.round(box.left + box.width / 2)}px` : '',
    maxWidth: room ? `min(92vw, ${widest}px, ${room}px)` : '',
  });
}

/**
 * Lay `note` over the top of the battle map: centred on the map, no wider than it, and
 * below whatever is docked there (DOCKED, and `also`, another selector).
 */
export function placeOverMap(note, { widest = 420, also = '' } = {}) {
  centreOn(note, document.getElementById('game-container'), widest);
  const previous = note.style.top;
  note.style.top = '';
  const own = note.getBoundingClientRect();
  note.style.top = previous;
  const box = { top: own.top, bottom: own.bottom, left: own.left, right: own.right };
  let top = '';
  const docked = [...document.querySelectorAll(also ? `${DOCKED}, ${also}` : DOCKED)]
    .map(boxOf)
    .filter(Boolean)
    .sort((a, b) => a.top - b.top);
  for (const other of docked) {
    if (!overlaps(box, other)) continue;
    const height = box.bottom - box.top;
    box.top = Math.round(other.bottom + GAP);
    box.bottom = box.top + height;
    top = `${box.top}px`;
  }
  setStyle(note, { top });
}

/** Does the list this button stands in scroll? Its rows pass under a note and out again. */
function inScroller(button) {
  for (let el = button.parentElement; el && el !== document.body; el = el.parentElement)
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  return false;
}

/** Lift `note` from the bottom edge to just above the fixed buttons it would cover. */
function placeAboveButtons(note) {
  const screen = globalThis.innerHeight;
  const previous = note.style.bottom;
  note.style.bottom = '';
  const own = note.getBoundingClientRect();
  note.style.bottom = previous;
  const height = own.bottom - own.top;
  const box = { top: own.top, bottom: own.bottom, left: own.left, right: own.right };
  const buttons = [...document.querySelectorAll('button')]
    .filter((b) => boxOf(b) && !inScroller(b))
    .map((b) => b.getBoundingClientRect())
    .sort((a, b) => b.bottom - a.bottom);
  for (const button of buttons) {
    if (!overlaps(box, button)) continue;
    box.bottom = button.top - GAP;
    box.top = box.bottom - height;
  }
  // A screen that is buttons all the way up: the edge is as good as anywhere.
  const lifted = box.bottom !== own.bottom && box.top > screen * 0.4;
  setStyle(note, { bottom: lifted ? `${Math.round(screen - box.bottom)}px` : '' });
}

/** Put a passing note where it hides no button. Safe to call again as the screen changes. */
export function placePhoneNote(note) {
  if (!note?.isConnected || !document.documentElement?.classList?.contains('touch-ui')) return;
  const overMap = Boolean(openRail());
  note.classList.toggle('is-over-map', overMap);
  if (overMap) {
    setStyle(note, { bottom: '' });
    placeOverMap(note, { widest: 540, also: '.portrait-battle-notice:not([hidden])' });
  } else {
    setStyle(note, { top: '' });
    centreOn(note, openRoad(), 540);
    placeAboveButtons(note);
  }
}
