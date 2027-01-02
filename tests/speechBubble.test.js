// A floating line's own look and place (src/ui/speechBubble.js). Ways it breaks:
//   - one word left alone on a last row, or a row wider than the card allows
//   - on an upright phone, pinned to a UI camera that covers only a band of the canvas, so the
//     line lands off its speaker or off the canvas (every hero's quip did)
//   - hanging over the edge of a small map into the dark beside it, its first letters under the
//     map's frame (Emrys's "I heard you." on the last map)
//   - covering the speaker who stands on the map's top row
//   - words shrunk with the canvas until a phone cannot show them
//   - the line left behind when the map pans under it, or its parts never cleaned up
import { describe, expect, it, vi } from 'vitest';
import {
  BUBBLE_MAX_CHARS,
  balanceLine,
  bubbleFrame,
  bubbleScale,
  showSpeechBubble,
} from '../src/ui/speechBubble.js';

describe('balanceLine', () => {
  it('keeps a short line whole and splits a longer one evenly', () => {
    expect(balanceLine('Did you even move?')).toBe('Did you even move?');
    expect(balanceLine("You weren't supposed to hear that.")).toBe(
      "You weren't supposed\nto hear that.",
    );
  });
  it('never widens a row past the limit, adds a row or loses a word', () => {
    const line =
      'We were never meant to be only a thread. Hold the line, and let the dawn find us.';
    const rows = balanceLine(line).split('\n');
    expect(rows.join(' ')).toBe(line);
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.length).toBeLessThanOrEqual(BUBBLE_MAX_CHARS);
    expect(balanceLine('Unquestionablynotaworkingword', 10)).toBe('Unquestionablynotaworkingword');
  });
});

it('bubbleScale grows the words only where the page shrinks the canvas', () => {
  expect(bubbleScale(640, 1280)).toBe(1);
  expect(bubbleScale(640, 390) * 13 * (390 / 640)).toBeCloseTo(11.5);
  expect(bubbleScale(640, undefined)).toBe(1);
});

function phoneScene() {
  const made = [];
  const part = (extra = {}) => {
    const p = { scene: true, x: 0, y: 0, scale: 1, ...extra };
    for (const m of ['setOrigin', 'setDepth', 'setAlpha', 'fillStyle', 'lineStyle']) p[m] = () => p;
    for (const m of ['fillRoundedRect', 'strokeRoundedRect', 'fillTriangle', 'lineBetween'])
      p[m] = () => p;
    p.setScale = (v) => ((p.scale = v), p);
    p.destroy = vi.fn(() => (p.scene = null));
    made.push(p);
    return p;
  };
  const scroll = { x: 0, y: 0 };
  const scene = {
    _uiCamera: { x: 0, y: 224 },
    _pinToScreen: vi.fn(),
    cameras: { main: { width: 640, height: 928, zoom: 2 } },
    game: { canvas: { clientWidth: 640 } },
    grid: { gridToPixel: (c, r) => ({ x: c * 32 + 16, y: r * 32 + 16 }) },
    _worldToScreen: (x, y) => ({ x: (x - scroll.x) * 2, y: (y - scroll.y) * 2 }),
    add: {
      text: (x, y, text) => part({ text, width: 120, height: 40 }),
      graphics: () => part(),
    },
    tweens: { add: vi.fn(), addCounter: vi.fn() },
  };
  return { scene, scroll, made };
}

describe('showSpeechBubble on an upright phone', () => {
  const unit = { name: 'Edric', col: 4, row: 10 };
  const show = (scene, live) =>
    showSpeechBubble(scene, {
      unit,
      line: 'Did you even move?',
      name: unit.name,
      holdMs: 1000,
      fadeMs: 200,
      depth: 500,
      live,
    });

  it('is drawn by the world camera over its speaker, its zoom undone', () => {
    const { scene } = phoneScene();
    const live = new Set();
    show(scene, live);
    const words = [...live].find((p) => p.text === 'Did you even move?');
    expect(scene._pinToScreen).not.toHaveBeenCalled();
    for (const p of live) {
      expect(p._forceWorldCamera).toBe(true);
      expect(p.scale).toBe(0.5);
    }
    const speaker = scene.grid.gridToPixel(unit.col, unit.row);
    expect(words.x).toBe(speaker.x);
    expect((speaker.y - words.y) * 2).toBeGreaterThanOrEqual(40); // clear of the sprite
  });

  it('stays on the canvas when the map pans its speaker to the edge', () => {
    const { scene, scroll } = phoneScene();
    const live = new Set();
    show(scene, live);
    const words = [...live].find((p) => p.text === 'Did you even move?');
    scroll.x = 140; // the speaker now stands 8 px inside the canvas's left edge
    scene.tweens.addCounter.mock.calls[0][0].onUpdate();
    expect(scene._worldToScreen(words.x, words.y).x - 60).toBeGreaterThanOrEqual(0);
  });

  it('cleans every part up once it has faded', () => {
    const { scene, made } = phoneScene();
    const live = new Set();
    show(scene, live);
    expect(live.size).toBe(4);
    scene.tweens.add.mock.calls[1][0].onComplete();
    expect(live.size).toBe(0);
    for (const p of made) expect(p.destroy).toHaveBeenCalledOnce();
  });
});

// A 16x14 map on a 640x480 canvas with 48 px of dark on each side, as the desktop draws it.
describe('showSpeechBubble on a map narrower than the canvas', () => {
  const MAP = { left: 64, right: 576, top: 16, bottom: 464 };
  const show = (unit, { cols = 16, rows = 14, width = 160, name = null } = {}) => {
    const { scene } = phoneScene();
    Object.assign(scene, {
      _uiCamera: null,
      _worldToScreen: (x, y) => ({ x, y }),
      cameras: { main: { width: 640, height: 480, zoom: 1 } },
    });
    scene.grid = {
      cols,
      rows,
      gridToPixel: (c, r) => ({ x: MAP.left + c * 32 + 16, y: MAP.top + r * 32 + 16 }),
    };
    const { text } = scene.add;
    scene.add.text = (x, y, words) =>
      Object.assign(text(x, y, words), { width: words === name ? 60 : width, height: 40 });
    const live = new Set();
    const line = 'It keeps what it eats.';
    showSpeechBubble(scene, { unit, line, name, holdMs: 900, fadeMs: 200, depth: 500, live });
    const words = [...live].find((p) => p.text === line);
    const at = scene.grid.gridToPixel(unit.col, unit.row);
    return { words, at, tab: [...live].find((p) => p.text === name) };
  };

  it('keeps the whole card inside the map at every edge', () => {
    for (const unit of [
      { col: 0, row: 6 },
      { col: 15, row: 6 },
      { col: 0, row: 0 },
      { col: 15, row: 13 },
    ]) {
      const { words } = show(unit);
      expect(words.x - 80).toBeGreaterThanOrEqual(MAP.left);
      expect(words.x + 80).toBeLessThanOrEqual(MAP.right);
      expect(words.y - 20).toBeGreaterThanOrEqual(MAP.top);
      expect(words.y + 20).toBeLessThanOrEqual(MAP.bottom);
    }
  });

  it('knows the map’s edges where the board is drawn turned (upright phones)', () => {
    const grid = {
      cols: 14,
      rows: 16,
      gridToPixel: (c, r) => ({ x: MAP.left + (15 - r) * 32 + 16, y: MAP.top + c * 32 + 16 }),
    };
    const scene = { grid, _worldToScreen: (x, y) => ({ x, y }) };
    expect(bubbleFrame(scene, { width: 640, height: 480, w: 160, h: 40 })).toEqual(MAP);
  });

  it('goes under a speaker on the top row, name and all, and over everyone else', () => {
    const top = show({ col: 7, row: 0 }, { name: 'Emrys' });
    expect(top.words.y - 20).toBeGreaterThan(top.at.y + 16);
    expect(top.tab.y - 14).toBeGreaterThan(top.at.y);
    const middle = show({ col: 7, row: 6 }, { name: 'Emrys' });
    expect(middle.words.y + 20).toBeLessThan(middle.at.y);
  });

  it('uses the whole canvas where the map is narrower than the line', () => {
    const { words } = show({ col: 0, row: 6 }, { cols: 4, width: 200 });
    expect(words.x - 100).toBeGreaterThanOrEqual(0);
    expect(words.x).toBe(108);
  });
});
