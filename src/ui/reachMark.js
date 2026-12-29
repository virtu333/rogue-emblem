// reachMark.js - a rule about tiles, drawn: five tiles square, the unit in the middle, the
// tiles it reaches lit. Decoration beside the rule's own words.
const NS = 'http://www.w3.org/2000/svg';
const SIDE = 5;

export function reachMark(radius) {
  if (!document.createElementNS) return null;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${SIDE * 7 - 1} ${SIDE * 7 - 1}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 're-reach');
  const mid = (SIDE - 1) / 2;
  for (let y = 0; y < SIDE; y += 1)
    for (let x = 0; x < SIDE; x += 1) {
      const d = Math.abs(x - mid) + Math.abs(y - mid);
      const tile = document.createElementNS(NS, 'rect');
      for (const [k, v] of [
        ['x', x * 7],
        ['y', y * 7],
        ['width', 6],
        ['height', 6],
        ['class', d === 0 ? 'is-self' : d <= radius ? 'is-lit' : 'is-far'],
      ])
        tile.setAttribute(k, v);
      svg.append(tile);
    }
  return svg;
}
