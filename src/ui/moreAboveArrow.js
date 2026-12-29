// The route map's "more above" arrow: a stepped pixel chevron, two high, drawn as one
// path. Decoration only (hidden from screen readers, never takes a tap); loom.css
// decides when it shows.

const SVG_NS = 'http://www.w3.org/2000/svg';

// Two chevrons on a 10x8 grid of pixels (all steps relative, so the second is the
// first moved down).
const CHEVRON = 'h2v1h1v1h1v1h1v1h-2v-1h-1v-1h-2v1h-1v1h-2v-1h1v-1h1v-1h1z';

export function createMoreAboveArrow() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 're-loom-up');
  svg.setAttribute('viewBox', '0 0 10 8');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', `M4 0${CHEVRON}M4 4${CHEVRON}`);
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  return svg;
}
