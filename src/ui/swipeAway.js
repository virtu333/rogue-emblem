// swipeAway — throw a small card off the screen with a finger (or the mouse): up, left or
// right. The card follows the pointer, goes if it was carried far enough or flicked, and
// settles back otherwise. Downward is not a way out: the card never follows below its place.
// The card must take pointer events (CSS: pointer-events auto, touch-action none); what is
// pressed on it goes no further, so nothing under or around it reads the gesture as its own.

/** How far a card is carried before letting go throws it: sideways, and (it is short) up. */
export const SWIPE_SIDE_PX = 48;
export const SWIPE_UP_PX = 28;
/** A flick: this fast at the moment of release, having moved at least this far. */
export const SWIPE_FLICK_PX_PER_MS = 0.5;
export const SWIPE_FLICK_MIN_PX = 14;
/** The release speed is read over the last stretch of the drag, never its whole length. */
const SPEED_WINDOW_MS = 100;

/**
 * Where a release sends the card: 'left', 'right', 'up', or null (it stays).
 * `dx`/`dy` are from where the pointer went down; `vx`/`vy` the speed at release, px/ms.
 */
export function swipeDirection({ dx, dy, vx = 0, vy = 0 }) {
  if (Math.abs(dx) > Math.abs(dy)) {
    const flick = Math.abs(vx) >= SWIPE_FLICK_PX_PER_MS && Math.sign(vx) === Math.sign(dx);
    if (Math.abs(dx) >= SWIPE_SIDE_PX || (flick && Math.abs(dx) >= SWIPE_FLICK_MIN_PX))
      return dx < 0 ? 'left' : 'right';
    return null;
  }
  const up = -dy;
  const flick = -vy >= SWIPE_FLICK_PX_PER_MS;
  return up >= SWIPE_UP_PX || (flick && up >= SWIPE_FLICK_MIN_PX) ? 'up' : null;
}

const EXIT = {
  left: 'translate(calc(-100% - 100vw), 0)',
  right: 'translate(calc(100% + 100vw), 0)',
  up: 'translate(0, calc(-100% - 120px))',
};

const SWALLOWED = ['mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];

/**
 * @param {HTMLElement} el
 * @param {object} options
 * @param {() => boolean} options.still     reduce motion: no glide, gone or back at once
 * @param {() => void} options.onPress      a pointer is on the card
 * @param {() => void} options.onRelease    it let go and the card stays
 * @param {(direction: string) => void} options.onSwipe  the card is thrown; remove it
 */
export function attachSwipeAway(el, { still, onPress, onRelease, onSwipe }) {
  let drag = null;
  let gone = false;

  const stop = (event) => event.stopPropagation();
  for (const type of SWALLOWED) el.addEventListener(type, stop);

  const moveTo = (event) => {
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;
    drag.samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp });
    while (drag.samples.length > 2 && event.timeStamp - drag.samples[1].t >= SPEED_WINDOW_MS)
      drag.samples.shift();
  };
  const place = () => {
    const sideways = Math.abs(drag.dx) > Math.abs(drag.dy);
    const x = sideways ? drag.dx : 0;
    const y = sideways ? 0 : Math.min(0, drag.dy);
    el.style.transform = `translate(${x}px, ${y}px)`;
  };
  const speedAt = (event) => {
    // Measured to the release itself: a quick gesture may bring no move event at all.
    // A finger that rested before lifting is not a flick, however it moved earlier.
    const from = drag.samples.find((s) => event.timeStamp - s.t <= SPEED_WINDOW_MS);
    if (!from) return { vx: 0, vy: 0 };
    const ms = Math.max(1, event.timeStamp - from.t);
    return { vx: (event.clientX - from.x) / ms, vy: (event.clientY - from.y) / ms };
  };
  const settle = () => {
    el.style.transition = still() ? 'none' : 'transform 160ms ease-out';
    el.style.transform = 'translate(0px, 0px)';
  };

  el.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    if (gone || drag || event.button > 0 || event.isPrimary === false) return;
    const { clientX: x, clientY: y, timeStamp: t, pointerId: id } = event;
    drag = { id, x, y, dx: 0, dy: 0, samples: [{ x, y, t }] };
    try {
      el.setPointerCapture?.(id);
    } catch {
      /* a pointer already gone: its cancel follows */
    }
    // The entrance animation would hold the transform against the finger.
    el.style.animation = 'none';
    el.style.transition = 'none';
    onPress();
  });
  el.addEventListener('pointermove', (event) => {
    event.stopPropagation();
    if (!drag || event.pointerId !== drag.id) return;
    moveTo(event);
    place();
  });
  el.addEventListener('pointerup', (event) => {
    event.stopPropagation();
    if (!drag || event.pointerId !== drag.id) return;
    const speed = speedAt(event);
    moveTo(event);
    const direction = swipeDirection({ dx: drag.dx, dy: drag.dy, ...speed });
    drag = null;
    if (!direction) {
      settle();
      onRelease();
      return;
    }
    gone = true;
    el.style.pointerEvents = 'none';
    if (!still()) {
      el.style.transition = 'transform 220ms ease-in, opacity 220ms ease-in';
      el.style.transform = EXIT[direction];
      el.style.opacity = '0';
    }
    onSwipe(direction);
  });
  const cancel = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    settle();
    onRelease();
  };
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('lostpointercapture', cancel);
}
