// The hidden shop on a battle map, painted in code: a trader's stall under a striped awning, open
// with its lantern lit, or closed with the cloth let down. One texel is one world pixel; (0, 0) is
// the sprite's corner. Drawing only: ui/HiddenShopController.js places it.

export const HIDDEN_SHOP_SPRITE = Object.freeze({ width: 30, height: 30 });

const INK = '#1a1220';
const WOOD = Object.freeze(['#3b2418', '#5f3c25', '#8a5a36', '#b07a4a']);
const CLOTH = Object.freeze(['#3c2350', '#5c3877', '#7d54a0', '#a67fc6']);
const PALE = Object.freeze(['#8d7a5e', '#c9b48a', '#eaddb6']);
const GOLD = Object.freeze(['#a8762a', '#dcae4b', '#fbe49a']);
const SHADOW = 'rgba(10, 8, 14, 0.38)';

/** The awning: five hanging stripes with scalloped ends. */
function awning(box) {
  box(INK, 3, 1, 24, 1);
  box(INK, 1, 2, 28, 8);
  for (let i = 0; i < 7; i++) {
    const x = 2 + i * 4;
    const w = Math.min(4, 28 - x);
    const tones = i % 2 ? PALE : [CLOTH[1], CLOTH[2], CLOTH[3]];
    box(tones[1], x, 2, w, 6);
    box(tones[2], x, 2, w, 1);
    box(tones[0], x, 7, w, 1);
    box(INK, x, 9, w, 2);
    box(tones[1], x, 8, w, 1);
    box(tones[0], x + 1, 9, Math.max(1, w - 2), 1);
  }
}

function posts(box) {
  for (const x of [3, 25]) {
    box(INK, x - 1, 10, 4, 18);
    box(WOOD[2], x, 10, 2, 17);
    box(WOOD[3], x, 10, 1, 17);
  }
}

function counter(box) {
  box(INK, 1, 18, 28, 10);
  box(WOOD[3], 2, 19, 26, 1);
  box(WOOD[2], 2, 20, 26, 1);
  box(WOOD[1], 2, 21, 26, 6);
  for (let x = 6; x < 28; x += 5) box(WOOD[0], x, 21, 1, 6);
  box(WOOD[0], 2, 26, 26, 1);
}

function wares(box) {
  box('#2a1c36', 5, 11, 20, 7); // the dark under the cloth
  // A bottle, a blade standing in its rack, a ring of gold.
  box('#2f6f6a', 8, 15, 3, 3);
  box('#63b8a8', 8, 15, 1, 2);
  box(PALE[1], 9, 13, 1, 2);
  box('#c8d2de', 14, 12, 1, 5);
  box('#8492a6', 15, 12, 1, 5);
  box(GOLD[1], 13, 16, 4, 1);
  box(GOLD[1], 20, 15, 3, 3);
  box(GOLD[2], 20, 15, 2, 1);
  box('#2a1c36', 21, 16, 1, 1);
  // The lantern.
  box(INK, 22, 10, 4, 4);
  box(GOLD[2], 23, 11, 2, 2);
  box('#ffffff', 23, 11, 1, 1);
}

function letDown(box) {
  box(CLOTH[0], 5, 11, 20, 7);
  for (let x = 6; x < 25; x += 4) box(CLOTH[1], x, 11, 2, 7);
  box(INK, 5, 17, 20, 1);
}

/** Paint the stall (`open`: wares out and lantern lit) on a context of HIDDEN_SHOP_SPRITE's size. */
export function paintHiddenShop(ctx, { open = true } = {}) {
  const box = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  box(SHADOW, 1, 28, 29, 2);
  posts(box);
  (open ? wares : letDown)(box);
  counter(box);
  awning(box);
}
