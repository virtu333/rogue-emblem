// A floating line over a unit: its words broken into even rows on an inked card, a tail that
// points at the speaker and, when asked, the speaker's name on a tab. BattleBeatsController
// decides who speaks and when. Presentation only: no text or graphic here draws Math.random.
//
// Where a phone's battle has a separate UI camera the line is drawn by the WORLD camera instead:
// upright, the UI camera covers only a band in the middle of the canvas, so a line pinned to it
// lands off its speaker or off the canvas. Sizes are kept in canvas pixels either way, and grown
// where the page shrinks the canvas, so the words stay readable on a small phone.
import { UI_FONT_FAMILIES, UI_HEX } from '../utils/uiStyles.js';
import { presentationText } from '../utils/presentationText.js';
import { TILE_SIZE } from '../utils/constants.js';
import { withPresentationRandom } from '../utils/presentationRandom.js';

export const BUBBLE_MAX_CHARS = 32;
const FONT_PX = 13;
const MIN_CSS_PX = 11.5; // the words' size on the page, however small the canvas is drawn
const NAME_PX = 8;
const MARGIN = 8; // from the edges of the map, or of the canvas where the map runs past it
const LIFT = 58; // the card's middle above its speaker: clear of proc chips and damage numbers
const HEAD_ROOM = 10; // a card's foot may come this near a speaker's middle from above
const TAIL_H = 6;
const TAIL_W = 5; // half its width at the card
const TAB_OVERLAP = 3; // the name tab sits on the card's top edge
const FADE_IN_MS = 150;

/**
 * Break a line into as few rows as `maxChars` allows, as even as they can be: no word left
 * alone on a last row. A single word longer than a row keeps its own.
 */
export function balanceLine(line, maxChars = BUBBLE_MAX_CHARS) {
  const words = String(line).split(/\s+/).filter(Boolean);
  const wrap = (limit) => {
    const rows = [];
    for (const word of words) {
      const last = rows.at(-1);
      if (last !== undefined && last.length + 1 + word.length <= limit)
        rows[rows.length - 1] = `${last} ${word}`;
      else rows.push(word);
    }
    return rows;
  };
  const rows = wrap(maxChars).length;
  let limit = Math.ceil(words.join(' ').length / Math.max(1, rows));
  while (limit < maxChars && wrap(limit).length > rows) limit++;
  return wrap(limit).join('\n');
}

/** How much larger than its design size a line is drawn, in canvas pixels. */
export function bubbleScale(canvasWidth, cssWidth) {
  if (!(canvasWidth > 0) || !(cssWidth > 0)) return 1;
  return Math.max(1, Math.min(2, (MIN_CSS_PX * canvasWidth) / (FONT_PX * cssWidth)));
}

/**
 * Where a line may stand, in canvas pixels: the map as it is drawn now, no further than the
 * canvas. Beside a small map the canvas goes on into the dark (and its frame is drawn over what
 * stands there), which is outside the game to a player. A side of the map too narrow for a card
 * `w` x `h` gives way to the canvas's.
 */
export function bubbleFrame(scene, { width, height, w, h }) {
  const { grid } = scene;
  const canvas = { left: 0, top: 0, right: width, bottom: height };
  const first = grid?.cols > 0 && grid?.rows > 0 ? grid.gridToPixel?.(0, 0) : null;
  if (!first) return canvas;
  const last = grid.gridToPixel(grid.cols - 1, grid.rows - 1);
  const half = TILE_SIZE / 2;
  const at = (x, y) => scene._worldToScreen?.(x, y) || { x, y };
  // Upright, the board is drawn turned, so neither corner is always the top left one.
  const a = at(Math.min(first.x, last.x) - half, Math.min(first.y, last.y) - half);
  const b = at(Math.max(first.x, last.x) + half, Math.max(first.y, last.y) + half);
  const map = {
    left: Math.max(0, a.x),
    top: Math.max(0, a.y),
    right: Math.min(width, b.x),
    bottom: Math.min(height, b.y),
  };
  const wide = map.right - map.left >= w + 2 * MARGIN;
  const tall = map.bottom - map.top >= h + 2 * MARGIN;
  return {
    left: wide ? map.left : 0,
    right: wide ? map.right : width,
    top: tall ? map.top : 0,
    bottom: tall ? map.bottom : height,
  };
}

/** The card (`w` x `h`, centred on its origin) and its tail (pointing down from its origin). */
function drawCard(scene, { w, h, foe, depth, size }) {
  const fill = foe ? 0x1a0808 : UI_HEX.panel;
  const edge = foe ? 0xa8322a : 0xe8b64c;
  const left = Math.round(-w / 2);
  const top = Math.round(-h / 2);
  const [tw, th, r] = [TAIL_W * size, TAIL_H * size, 4 * size];
  return withPresentationRandom(() => {
    const card = scene.add.graphics();
    card.fillStyle(0x000000, 0.35).fillRoundedRect(left + size, top + 2 * size, w, h, r);
    card.fillStyle(fill, 0.94).fillRoundedRect(left, top, w, h, r);
    card.lineStyle(size, edge, 0.9).strokeRoundedRect(left, top, w, h, r);
    const tail = scene.add.graphics();
    tail.fillStyle(fill, 1).fillTriangle(-tw, -size, tw, -size, 0, th);
    tail.lineStyle(size, edge, 0.9).lineBetween(-tw, 0, 0, th).lineBetween(tw, 0, 0, th);
    return [card, tail].map((g) => g.setDepth(depth).setAlpha(0));
  });
}

/**
 * Show `line` over `unit` (over `tile` when given: words over a square its speaker has left).
 * It follows its speaker as it walks or the map pans, inside the map, and goes under a
 * speaker who stands too near the top for it. Every object is put in
 * `live` while it stands, so the caller can clear the lot; the function returned clears this one.
 * @param {{ unit: object, line: string, tile?: { col: number, row: number }, name?: string,
 *   foe?: boolean, holdMs: number, fadeMs: number, depth: number, live: Set<object> }} options
 */
export function showSpeechBubble(
  scene,
  { unit, line, tile = null, name = null, foe = false, holdMs, fadeMs, depth, live },
) {
  const speaker = () => {
    const at = tile || unit;
    const world = scene.grid?.gridToPixel?.(at.col, at.row);
    return world ? { world, screen: scene._worldToScreen?.(world.x, world.y) || world } : null;
  };
  const first = speaker();
  if (!first) return null;
  const cam = scene.cameras?.main;
  const width = cam?.width || 640;
  const height = cam?.height || 480;
  const onWorld = Boolean(scene._uiCamera);
  const size = bubbleScale(width, scene.game?.canvas?.clientWidth);
  const carded = typeof scene.add?.graphics === 'function';

  const words = presentationText(scene, first.screen.x, first.screen.y, balanceLine(line), {
    fontFamily: UI_FONT_FAMILIES.body,
    fontSize: `${Math.round(FONT_PX * size)}px`,
    align: 'center',
    wordWrap: { width: Math.max(96, Math.min(250 * size, width - 24)) },
    color: foe ? '#ffe0dc' : '#fff4d6',
    fontStyle: '600',
    padding: { x: Math.round(9 * size), y: Math.round(6 * size) },
    // A stub scene without graphics: the words carry their own ground.
    ...(carded ? {} : { backgroundColor: foe ? '#1a0808e6' : '#140f08e6' }),
  })
    .setOrigin(0.5)
    .setDepth(depth + 0.5)
    .setAlpha(0);
  const tab = name
    ? presentationText(scene, 0, 0, name, {
        fontFamily: UI_FONT_FAMILIES.pixel,
        fontSize: `${Math.round(NAME_PX * size)}px`,
        color: foe ? '#fff4f2' : '#1a1206',
        backgroundColor: foe ? '#a8322a' : '#e8b64c',
        padding: { x: Math.round(5 * size), y: Math.round(3 * size) },
      })
        .setOrigin(0.5, 1)
        .setDepth(depth + 1)
        .setAlpha(0)
    : null;
  const w = words.width || 0;
  const h = words.height || 0;
  const [card, tail] = carded ? drawCard(scene, { w, h, foe, depth, size }) : [];
  const parts = [card, tail, words, tab].filter(Boolean);
  // The wider of the line and its name tab stays on the map: a short line under a long name
  // ("Voice of the Feeding") beside the edge would push the tab off it.
  const halfW = Math.max(w, tab?.width || 0) / 2;
  const headroom = tab ? tab.height || 14 : 0;

  const place = ({ world, screen }) => {
    // World camera: undo its zoom, and give each part its place relative to the speaker's.
    const zoom = onWorld ? Number(cam?.zoom) || 1 : 1;
    const put = (part, x, y) => {
      part.x = onWorld ? world.x + (x - screen.x) / zoom : x;
      part.y = onWorld ? world.y + (y - screen.y) / zoom : y;
      if (onWorld) part.setScale(1 / zoom);
    };
    const k = onWorld ? zoom : 1;
    const frame = bubbleFrame(scene, { width, height, w: 2 * halfW, h: h + headroom });
    const x = Math.max(
      frame.left + MARGIN + halfW,
      Math.min(frame.right - MARGIN - halfW, screen.x),
    );
    const lift = Math.max(LIFT * size, h / 2 + TAIL_H * size + 20 * k);
    const highest = frame.top + MARGIN + headroom + h / 2;
    const lowest = frame.bottom - MARGIN - h / 2;
    // No room above without covering the speaker: it goes under them.
    const under =
      highest + h / 2 > screen.y - HEAD_ROOM * k &&
      screen.y + lift + headroom <= lowest &&
      screen.y - lift < highest;
    const y = under
      ? screen.y + lift + headroom
      : Math.max(highest, Math.min(lowest, screen.y - lift));
    put(words, x, y);
    if (tab) put(tab, x, y - h / 2 + (card ? TAB_OVERLAP * size : 0));
    if (!card) return;
    put(card, x, y);
    const reach = Math.max(0, w / 2 - (TAIL_W + 5) * size);
    put(tail, Math.max(x - reach, Math.min(x + reach, screen.x)), y + h / 2);
    // Under a speaker the name tab sits where a tail would; slid down over one, a tail would
    // point at nothing.
    tail.visible = !under && y + h / 2 + TAIL_H * size <= screen.y;
  };
  place(first);

  for (const part of parts) {
    if (onWorld) part._forceWorldCamera = true;
    else scene._pinToScreen?.(part);
    live.add(part);
  }
  const remove = () => {
    for (const part of parts) {
      live.delete(part);
      if (part?.scene) part.destroy();
    }
  };
  scene.tweens.add({ targets: parts, alpha: 1, duration: FADE_IN_MS });
  scene.tweens.add({
    targets: parts,
    alpha: 0,
    delay: holdMs,
    duration: fadeMs,
    onComplete: remove,
  });
  scene.tweens.addCounter?.({
    from: 0,
    to: 1,
    duration: holdMs + fadeMs,
    onUpdate: () => {
      const at = words.scene ? speaker() : null;
      if (at) place(at);
    },
  });
  return remove;
}
