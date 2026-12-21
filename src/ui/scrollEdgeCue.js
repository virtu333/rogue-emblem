// Scroll edge cues: keep classes on a scroll box saying which edges have more to
// scroll, so CSS can fade exactly those edges (a cut-off row then reads as "more this
// way", and a box that fits shows no fade). Classes: is-more-above / is-more-below
// (vertical) and is-more-left / is-more-right (horizontal).
//
// Follows scrolling, the box or its children changing size (fonts arriving, a row
// opening) and children being added or removed. Pure DOM, no Phaser.

export const EDGE_CLASSES = ['is-more-above', 'is-more-below', 'is-more-left', 'is-more-right'];

/** Which edges of `box` have more content past them (1 px of slack for rounding). */
export function scrollEdges(box) {
  const moreY = box.scrollHeight - box.clientHeight;
  const moreX = box.scrollWidth - box.clientWidth;
  return {
    above: moreY > 1 && box.scrollTop > 1,
    below: moreY > 1 && box.scrollTop < moreY - 1,
    left: moreX > 1 && box.scrollLeft > 1,
    right: moreX > 1 && box.scrollLeft < moreX - 1,
  };
}

/**
 * Start tracking `box`. Returns { update, destroy }. `classes: false` leaves the box's
 * classes alone (another tracker may own them); `onChange(edges)` hears every update.
 */
export function trackScrollEdges(box, { classes = true, onChange = null } = {}) {
  if (!box) return { update() {}, destroy() {} };
  const update = () => {
    const edges = scrollEdges(box);
    if (classes) {
      box.classList.toggle('is-more-above', edges.above);
      box.classList.toggle('is-more-below', edges.below);
      box.classList.toggle('is-more-left', edges.left);
      box.classList.toggle('is-more-right', edges.right);
    }
    onChange?.(edges);
  };
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
  const observeAll = () => {
    if (!resize) return;
    resize.disconnect();
    resize.observe(box);
    for (const child of box.children) resize.observe(child);
  };
  const mutations =
    typeof MutationObserver === 'function'
      ? new MutationObserver(() => {
          observeAll();
          update();
        })
      : null;
  box.addEventListener('scroll', update, { passive: true });
  mutations?.observe(box, { childList: true });
  observeAll();
  update();
  return {
    update,
    destroy() {
      box.removeEventListener('scroll', update);
      resize?.disconnect();
      mutations?.disconnect();
      if (classes) box.classList.remove(...EDGE_CLASSES);
    },
  };
}

/**
 * Hide scroll buttons while `box` has nothing to scroll, so a "Read below" never sits
 * there doing nothing; they come back as soon as the text outgrows the box (a section
 * opening, fonts arriving). The buttons carry `data-scroll-control`, whose [hidden]
 * rule (reKit.css) beats any button display. Returns { update, destroy }.
 *
 * Showing or hiding a button can resize the box itself (they share a header), so the
 * change waits for the next frame: made inside the ResizeObserver's callback it would
 * resize an observed box in the same pass, which the browser reports as a "loop
 * completed with undelivered notifications" error. `schedule` is that frame hook
 * (requestAnimationFrame where there is one; without it the change is made at once).
 */
export function hideWhileFits(
  box,
  controls,
  { schedule = globalThis.requestAnimationFrame?.bind(globalThis) } = {},
) {
  const list = [controls].flat().filter(Boolean);
  for (const control of list) control.dataset.scrollControl = '';
  let fits = null;
  let queued = false;
  let live = true;
  const apply = () => {
    queued = false;
    if (!live) return;
    for (const control of list) control.hidden = fits;
  };
  const tracker = trackScrollEdges(box, {
    classes: false,
    onChange: (edges) => {
      fits = !edges.above && !edges.below;
      if (!schedule) return apply();
      if (queued) return;
      queued = true;
      schedule(apply);
    },
  });
  return {
    update: tracker.update,
    destroy() {
      live = false;
      tracker.destroy();
    },
  };
}
