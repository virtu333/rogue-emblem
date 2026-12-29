// A button that leaves the screen (docs/ui-principles.md, 4): steel blue with an arrow, first
// in the header, so it never reads as one of the screen's own choices.
import { menuGlyph } from './menuGlyphs.js';
import './leaveButton.css';

export function dressLeaveButton(button) {
  button.classList.add('re-leave');
  const arrow = menuGlyph('back');
  if (arrow) button.prepend(arrow);
  return button;
}
