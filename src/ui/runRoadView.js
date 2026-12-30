// runRoadView — the run's road under the run-end word (DOM; the drawing is loom/roadThread.js).
import { element } from './MenuSurface.js';
import { drawRoadThread, roadLayout } from '../art/loom/roadThread.js';

const BASE_HEIGHT = 50;
const RUN_MS = 1700;
const DELAY_MS = 420;

export function runRoad(road, { still = false } = {}) {
  const node = element('div', null, 'rs-road');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', road.label);
  const HEIGHT = road.ends ? 66 : BASE_HEIGHT;
  const canvas = document.createElement('canvas');
  const ruler = element('div', null, 'rs-road-ruler');
  const marks = element('div', null, 'rs-road-marks');
  node.append(marks, canvas, ruler);
  const here = Math.min(road.acts.length - 1, Math.ceil(road.at) - 1);
  const numerals = road.acts.map((label, i) => {
    const span = element('span', label);
    if (road.held || i < here) span.className = 'is-done';
    else if (i === here) span.className = 'is-here';
    ruler.append(span);
    return span;
  });
  const flags = [];
  const flag = (text, at, className) => {
    const span = element('span', text, className);
    marks.append(span);
    flags.push([span, at]);
  };
  if (road.bestLabel) flag(road.bestLabel, road.best, 'is-best');
  if (road.hereLabel) flag(road.hereLabel, road.at, 'is-now');
  const lay = () => {
    const W = Math.round(node.clientWidth);
    if (!W) return null;
    const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = HEIGHT * dpr;
    canvas.style.height = `${HEIGHT}px`;
    const L = roadLayout(W, HEIGHT, road.acts.length);
    numerals.forEach((span, i) => (span.style.left = `${L.x(i + 0.5)}px`));
    for (const [span, at] of flags) {
      const half = span.offsetWidth / 2;
      span.style.left = `${Math.max(half, Math.min(W - half, L.x(at)))}px`;
    }
    return { W, dpr };
  };
  let start = null;
  const frame = (now) => {
    const box = lay();
    if (!box) return void requestAnimationFrame(frame);
    start ??= now;
    const t = still ? 1 : Math.max(0, Math.min(1, (now - start - DELAY_MS) / RUN_MS));
    drawRoadThread(canvas.getContext('2d'), { ...box, H: HEIGHT, road, t });
    if (t >= 1) node.classList.add('is-spun');
    else if (node.isConnected) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return node;
}
