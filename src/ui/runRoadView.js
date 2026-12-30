// runRoadView — the run's road under the run-end word (DOM; what it says is runRoadModel.js,
// the drawing art/loom/roadThread.js). The thread runs out once, then the marks come up; a
// turned phone or a resized window draws it again where it stands.
import { element } from './MenuSurface.js';
import { bestEnd, drawRoadThread, roadLayout } from '../art/loom/roadThread.js';

const HEIGHT = 50;
const RUN_MS = 1700;
const DELAY_MS = 420;

export function runRoad(road, { still = false } = {}) {
  const node = element('div', null, 'rs-road');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', road.label);
  const canvas = document.createElement('canvas');
  const ruler = element('div', null, 'rs-road-ruler');
  const marks = element('div', null, 'rs-road-marks');
  node.append(marks, canvas, ruler);
  const here = Math.floor(road.at);
  const numerals = road.acts.map((label, i) => {
    const span = element('span', label, i < here ? 'is-done' : i === here ? 'is-here' : '');
    ruler.append(span);
    return span;
  });
  const flag = (text, className, x) => {
    const span = element('span', text, className);
    marks.append(span);
    return { span, x };
  };
  const flags = [];
  if (road.bestLabel) flags.push(flag(road.bestLabel, 'is-best', (L) => bestEnd(L, road)));
  if (road.hereLabel) flags.push(flag(road.hereLabel, 'is-now', (L) => L.x(road.at)));

  let box = null;
  let start = null;
  let t = still ? 1 : 0;
  const draw = () => {
    const ctx = canvas.getContext?.('2d');
    if (ctx && box) drawRoadThread(ctx, { ...box, H: HEIGHT, road, t });
    if (t >= 1) node.classList.add('is-spun');
  };
  const frame = (now) => {
    if (!node.isConnected) return;
    start ??= now;
    t = Math.max(0, Math.min(1, (now - start - DELAY_MS) / RUN_MS));
    draw();
    if (t < 1) requestAnimationFrame(frame);
  };
  const fit = () => {
    const W = Math.round(node.clientWidth);
    if (!W || W === box?.W) return;
    const first = !box;
    const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    box = { W, dpr };
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(HEIGHT * dpr);
    canvas.style.height = `${HEIGHT}px`;
    const L = roadLayout(W, HEIGHT, road.acts.length);
    numerals.forEach((span, i) => (span.style.left = `${(L.gate(i) + L.gate(i + 1)) / 2}px`));
    for (const { span, x } of flags) {
      const half = span.offsetWidth / 2;
      span.style.left = `${Math.max(half, Math.min(W - half, x(L)))}px`;
    }
    draw();
    if (first && !still) requestAnimationFrame(frame);
  };
  // Tells when the page first gives the road its width, too. It goes with the node.
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(node);
  return node;
}
