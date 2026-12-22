import { button } from './MenuSurface.js';
import { hideWhileFits } from './scrollEdgeCue.js';

// Explicit controls make long reference/setup text reachable with every input device.
// They show only while the detail has more to read. Returns the tracker ({ destroy }).
export function appendDetailScrollControls(parent, detail) {
  const controls = [];
  for (const [direction, label] of [
    [-1, 'Details ↑'],
    [1, 'Details ↓'],
  ]) {
    const control = button(label, () => {
      detail.scrollTop += direction * Math.max(48, detail.clientHeight * 0.75);
    });
    control.setAttribute('aria-label', `Scroll details ${direction < 0 ? 'up' : 'down'}`);
    control.dataset.focus = direction < 0 ? 'detail-up' : 'detail-down';
    parent.append(control);
    controls.push(control);
  }
  return hideWhileFits(detail, controls);
}
