// The way out of a page (Leave, Back, Close, Return to ruins): one look everywhere, steel blue
// with an arrow, so it never reads as a command.
import './leaveButton.css';
import { menuGlyph } from './menuGlyphs.js';

/** Dress `button` as the way out; `label` replaces its words. */
export function dressLeaveButton(button, label) {
  if (label != null) button.textContent = label;
  button.classList.add('re-leave');
  const arrow = menuGlyph('back');
  if (arrow) button.prepend(arrow);
  return button;
}
