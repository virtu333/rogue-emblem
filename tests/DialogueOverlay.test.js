// A talk's line moves on with a tap anywhere on it, not only with Continue.
// Ways it can go wrong: a double tap passes a line nobody read; a press that began on the line
// before counts for this one; the press that misses a button, or scrolls, passes the line; the
// lift of Skip conversation counts twice.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import { DialogueOverlay } from '../src/ui/DialogueOverlay.js';
import { FakeEvent } from './helpers/fakeDom.js';
import { buttonNamed, installMenuDom, menuScene } from './helpers/menuDom.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';

const LINES = ['One.', 'Two.', 'Three.'].map((line) => ({ speaker: 'Sera', line }));
let doc;
let overlay;
beforeEach(() => {
  vi.useFakeTimers();
  ({ doc } = installMenuDom(vi));
  _resetInputFocus();
  overlay = new DialogueOverlay(menuScene());
});
afterEach(() => {
  overlay.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  _resetInputFocus();
});

const surface = () => doc.querySelector('.re-dialogue');
const line = () => surface()?.querySelector('p').textContent ?? null;
const wait = (ms) => vi.advanceTimersByTimeAsync(ms);
const down = (target, x = 200, y = 80) =>
  target.dispatchEvent(new FakeEvent('pointerdown', { button: 0, clientX: x, clientY: y }));
const lift = async (target, x = 200, y = 80) => {
  target.dispatchEvent(new FakeEvent('click', { button: 0, clientX: x, clientY: y }));
  await wait(0);
};
const tap = async (target = surface()) => {
  down(target);
  await lift(target);
};

it('a tap on the surface, or on the words, is Continue, to the last line', async () => {
  const read = vi.fn();
  void overlay.showSequence(LINES).then(read);
  expect(line()).toBe('One.');
  await wait(400);
  await tap();
  expect(line()).toBe('Two.');
  await wait(400);
  await tap(surface().querySelector('p'));
  expect(line()).toBe('Three.');
  await wait(400);
  await tap();
  expect(surface()).toBeNull();
  expect(read).toHaveBeenCalledWith(true); // read whole, not cut short
});

it('the second tap of a double tap passes nothing', async () => {
  void overlay.showSequence(LINES);
  await wait(400);
  await tap();
  await wait(120);
  await tap();
  expect(line()).toBe('Two.');
  await wait(300);
  await tap();
  expect(line()).toBe('Three.');
});

it('a press that began before the line appeared does not count for it', async () => {
  void overlay.showSequence(LINES);
  await wait(400);
  down(surface());
  buttonNamed(surface(), 'Continue').click(); // the keyboard got there first
  await wait(400);
  expect(line()).toBe('Two.');
  await lift(surface());
  expect(line()).toBe('Two.');
});

it('a press that began on a button, or that dragged, is not a tap', async () => {
  void overlay.showSequence(LINES);
  await wait(400);
  down(buttonNamed(surface(), 'Skip conversation'));
  await lift(surface()); // slid off it before letting go
  expect(line()).toBe('One.');
  down(surface(), 200, 80);
  await lift(surface(), 200, 120);
  expect(line()).toBe('One.');
});

it('the buttons act once each', async () => {
  void overlay.showSequence(LINES);
  await wait(400);
  const next = buttonNamed(surface(), 'Continue');
  down(next);
  next.click();
  await wait(0);
  expect(line()).toBe('Two.');
  const skip = buttonNamed(surface(), 'Skip conversation');
  down(skip);
  skip.click();
  await wait(0);
  expect(surface()).toBeNull();
});
