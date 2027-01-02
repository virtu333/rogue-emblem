// The treasure chest on a battle map, painted in code: banded oak with brass fittings, closed, or
// broken open with its item showing. One texel is one world pixel; (0, 0) is the sprite's corner.
// Drawing only: ui/ChestController.js places it, engine/ChestSystem.js has the rules.

export const CHEST_SPRITE = Object.freeze({ width: 26, height: 24 });

const INK = '#1b110d';
const OAK = Object.freeze(['#3d2116', '#5e3520', '#82502d', '#a87143', '#c8935c']);
const BRASS = Object.freeze(['#6e4517', '#a8762a', '#dcae4b', '#fbe49a']);
const SHADOW = 'rgba(10, 8, 14, 0.38)';

function shadow(box) {
  box(SHADOW, 2, 21, 23, 2);
  box(SHADOW, 4, 23, 19, 1);
}

/** The body: planks between two brass bands, darker toward the ground. */
function body(box, top) {
  box(INK, 2, top, 22, 22 - top);
  box(OAK[2], 3, top, 20, 21 - top);
  box(OAK[3], 3, top, 20, 1);
  for (let y = top + 3; y < 20; y += 4) box(OAK[1], 3, y, 20, 1);
  box(OAK[0], 3, 20, 20, 1);
  box(OAK[1], 22, top, 1, 21 - top);
  for (const x of [5, 18]) {
    box(BRASS[1], x, top, 3, 21 - top);
    box(BRASS[2], x, top, 1, 21 - top);
    box(BRASS[0], x + 2, top, 1, 21 - top);
    box(BRASS[3], x + 1, top + 2, 1, 1);
    box(BRASS[3], x + 1, 18, 1, 1);
  }
}

function paintClosed(box) {
  shadow(box);
  body(box, 11);
  // The lid, domed: each row a little narrower toward the top.
  box(INK, 5, 1, 16, 1);
  box(INK, 3, 2, 20, 1);
  box(INK, 2, 3, 22, 8);
  box(OAK[4], 5, 2, 16, 1);
  box(OAK[3], 3, 3, 20, 2);
  box(OAK[2], 3, 5, 20, 3);
  box(OAK[1], 3, 8, 20, 2);
  box(OAK[4], 4, 3, 17, 1);
  for (const x of [5, 18]) {
    box(BRASS[2], x, 2, 3, 2);
    box(BRASS[1], x, 4, 3, 6);
    box(BRASS[2], x, 4, 1, 6);
    box(BRASS[0], x + 2, 3, 1, 7);
    box(BRASS[3], x + 1, 3, 1, 1);
  }
  // The seam under the lid, and the lock over it.
  box(INK, 2, 10, 22, 1);
  box(INK, 10, 7, 6, 8);
  box(BRASS[2], 11, 8, 4, 6);
  box(BRASS[3], 11, 8, 4, 1);
  box(BRASS[0], 11, 13, 4, 1);
  box(INK, 12, 10, 2, 1);
  box(INK, 12, 11, 1, 2);
}

function paintOpen(box) {
  shadow(box);
  // What is left of the lid, thrown back.
  box(INK, 3, 3, 20, 7);
  box(OAK[1], 4, 4, 18, 5);
  box(OAK[2], 4, 4, 18, 1);
  for (const x of [5, 18]) {
    box(BRASS[1], x, 4, 3, 5);
    box(BRASS[2], x, 4, 1, 5);
  }
  box(INK, 9, 3, 3, 3); // a split in it
  box(INK, 10, 6, 1, 3);
  // The dark inside, and the gleam of the item.
  box(INK, 3, 9, 20, 5);
  box(BRASS[0], 6, 10, 14, 3);
  box(BRASS[1], 7, 9, 12, 3);
  box(BRASS[2], 9, 8, 8, 3);
  box(BRASS[3], 11, 8, 4, 1);
  box(BRASS[3], 8, 10, 1, 1);
  box(BRASS[3], 16, 10, 2, 1);
  box('#ffffff', 12, 7, 2, 1);
  body(box, 13);
  // The broken front: a splintered notch where the lock was.
  box(INK, 10, 13, 6, 4);
  box(INK, 9, 13, 1, 2);
  box(INK, 16, 13, 1, 3);
  box(BRASS[0], 11, 13, 4, 2);
  box(BRASS[2], 12, 13, 2, 1);
  box(OAK[4], 12, 17, 2, 1);
  // Splinters on the ground.
  box(OAK[3], 0, 20, 2, 1);
  box(OAK[4], 24, 19, 2, 1);
  box(OAK[2], 23, 22, 2, 1);
}

/** Paint the chest (`open`: broken, its item showing) on a 2D context of CHEST_SPRITE's size. */
export function paintChest(ctx, { open = false } = {}) {
  const box = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  (open ? paintOpen : paintClosed)(box);
}
