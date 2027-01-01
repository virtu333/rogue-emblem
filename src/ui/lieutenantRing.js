// lieutenantRing — the ring of red thread round a stop the Lieutenant marked
// (engine/LieutenantMark.js): two strands twisted round each other, tied off at the foot.
// One small SVG, sized by its parent's CSS (loom.css `.re-mark-ring`). Decoration only: the
// button's label and the card say whose stop it is.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIZE = 64;
const RADIUS = 28;
const SWAY = 1.7;
const TWISTS = 11;
const STEPS_PER_HALF_TWIST = 6;

const point = (angle, side) => {
  const r = RADIUS + side * SWAY * Math.sin(angle * TWISTS);
  return `${(SIZE / 2 + r * Math.cos(angle)).toFixed(2)} ${(SIZE / 2 + r * Math.sin(angle)).toFixed(2)}`;
};

/** One strand's pieces between crossings: `over` lies on top of the other strand, `under` below. */
function strandPaths() {
  const half = Math.PI / TWISTS;
  const paths = { under: '', over: '' };
  for (let i = 0; i < TWISTS * 2; i++) {
    for (const side of [1, -1]) {
      // The pieces meet mid-twist, where the strands are furthest apart.
      const from = (i - 0.5) * half;
      let d = `M${point(from, side)}`;
      for (let s = 1; s <= STEPS_PER_HALF_TWIST; s++)
        d += `L${point(from + (half * s) / STEPS_PER_HALF_TWIST, side)}`;
      paths[(i % 2 === 0) === (side === 1) ? 'over' : 'under'] += d;
    }
  }
  return paths;
}

let cached = null;

export function lieutenantRing() {
  cached ||= strandPaths();
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 're-mark-ring');
  svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  svg.setAttribute('aria-hidden', 'true');
  const draw = (className, d) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', className);
    path.setAttribute('d', d);
    svg.append(path);
  };
  const { under, over } = cached;
  draw('re-mark-shade', under + over);
  draw('re-mark-under', under);
  draw('re-mark-gap', over);
  draw('re-mark-over', over);
  return svg;
}
