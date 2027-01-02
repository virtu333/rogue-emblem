import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { pushOverlay, removeOverlay } from '../utils/overlayStack.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { markMenuEntering } from './menuMotion.js';

// What keyboard and controller focus steps through. A hidden button (a scroll button
// while nothing scrolls) can't take focus, so a step onto it would stall.
const FOCUSABLE = 'button:not(:disabled):not([hidden]),input,select,summary';

export function element(tag, text, className = '') {
  const el = document.createElement(tag);
  if (text?.nodeType) el.append(text);
  else if (text != null) el.textContent = text;
  el.className = className;
  return el;
}
export function button(text, action, className = 're-btn') {
  const el = element('button', text, className);
  el.type = 'button';
  el.onclick = action;
  return el;
}

// DOM menus share modal ownership and teardown, not gameplay or purchase rules.
// A menu whooshes softly as it opens and closes (sfx_menu_open / _close, soft cues that give
// way to the press's own confirm or cancel: sfxConfig SOFT_SFX); `sound: false` is for a
// surface that is not a menu (a story line, a progress note). Teardown by a scene's
// shutdown is silent.
export class MenuSurface {
  constructor(scene, title, onClose, { modal = false, sound = true } = {}) {
    Object.assign(this, { scene, onClose });
    this.sounds = sound;
    this.previousFocus = document.activeElement;
    this.root = element('section', null, 're re-screen re-live-menu');
    this.root.style.setProperty('--re-z', DOM_UI_DEPTHS.MENU);
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', title);
    this.root.tabIndex = -1;
    if (modal) this.root.classList.add('re-compact-menu');
    this.header = element('header', null, 're-header');
    this.header.append(
      element('h2', title),
      button('Close', () => onClose()),
    );
    this.body = element('div', null, 're-menu-body');
    this.root.append(this.header, this.body);
    for (const name of DOM_INPUT_EVENTS)
      this.root.addEventListener(name, (event) => event.stopPropagation());
    this.root.addEventListener('keydown', (event) => {
      if (ignoreRepeatedActivation(event)) return;
      event.stopPropagation();
      if (this.onKey?.(event)) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        this.focusNext(event.shiftKey ? -1 : 1);
      } else if (!event.target.matches('input,textarea,select')) {
        if (['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(event.key)) {
          event.preventDefault();
          this.focusNext(['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          document.activeElement?.click();
        }
      }
    });
    try {
      this.token = pushOverlay(scene, {
        name: title,
        onCancel: () => {
          onClose();
          return true;
        },
      });
      pushInputScope(this, (action, payload) => {
        if (this.onAction?.(action, payload)) return;
        if ([InputAction.CANCEL, InputAction.PAUSE].includes(action)) onClose();
        if (action === InputAction.NAVIGATE) this.focusNext(payload?.dy || payload?.dx || 1);
        if (action === InputAction.CONFIRM && this.root.contains(document.activeElement))
          document.activeElement.click();
      });
      this.shutdown = () => {
        this.silentClose = true;
        this.destroy();
      };
      scene.events.once('shutdown', this.shutdown);
      const host = document.getElementById('game-wrapper');
      if (modal) {
        this.shield = element('div', null, 're-modal-shield');
        this.shield.style.zIndex = DOM_UI_DEPTHS.MENU;
        this.shield.append(this.root);
        for (const type of DOM_INPUT_EVENTS)
          this.shield.addEventListener(type, (event) => {
            event.stopPropagation();
            if (event.target === this.shield) {
              event.preventDefault();
              this.root.focus();
            }
          });
        host.append(this.shield);
      } else host.append(this.root);
      this.endEntering = markMenuEntering(this.root, { also: [this.shield] });
      this.root.querySelector('button').focus();
      if (this.sounds) this.playSound('sfx_menu_open');
    } catch (error) {
      // Constructor failure can occur after modal ownership but before callers
      // receive this surface. Release each resource independently.
      for (const release of [
        () => removeOverlay(scene, this.token),
        () => popInputScope(this),
        () => scene.events.off('shutdown', this.shutdown),
        () => this.root.remove(),
        () => this.shield?.remove(),
      ]) {
        try {
          release();
        } catch {
          // Continue releasing the other resources after a cleanup failure.
        }
      }
      throw error;
    }
  }
  playSound(key) {
    try {
      this.scene?.registry?.get?.('audio')?.playSFX?.(key);
    } catch {
      // Sound is decoration.
    }
  }
  focusContent(options) {
    (this.body.querySelector(FOCUSABLE) || this.root).focus(options);
  }
  focusNext(delta) {
    const items = [...this.root.querySelectorAll(FOCUSABLE)];
    const i = items.indexOf(document.activeElement);
    items[(i + delta + items.length) % items.length]?.focus();
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.endEntering?.();
    removeOverlay(this.scene, this.token);
    popInputScope(this);
    this.scene.events.off('shutdown', this.shutdown);
    this.root.remove();
    this.shield?.remove();
    if (this.previousFocus?.isConnected) this.previousFocus.focus();
    if (this.sounds && !this.silentClose) this.playSound('sfx_menu_close');
  }
}
