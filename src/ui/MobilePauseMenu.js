import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { hasInputFocus } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { createEclipseSunCanvas } from '../art/eclipse/eclipseSun.js';
import { menuGlyph } from './menuGlyphs.js';
import { pauseRunCardSource } from './pauseRunCardModel.js';
import { unitPortrait } from './unitPortrait.js';
import { markMenuEntering } from './menuMotion.js';

/**
 * The run's burdens under the pause note (Burdens.describeBurdens), its open contract and, in the
 * Descent, the Rite (eventMenuModel `pauseBurdenEntries`): one entry each, the name and what is
 * left over its line. Null when the run carries none.
 */
export function pauseBurdenList(burdens) {
  if (!Array.isArray(burdens) || !burdens.length) return null;
  const list = document.createElement('ul');
  list.className = 'mp-burdens';
  const hasRite = burdens.some((b) => b.id === 'rite');
  const others = burdens.filter((b) => b.id !== 'rite');
  const base = others.some((b) => b.id === 'contract') ? 'Burdens and contract' : 'Burdens';
  list.setAttribute(
    'aria-label',
    hasRite ? (others.length ? `The Rite, ${base.toLowerCase()}` : 'The Rite') : base,
  );
  for (const burden of burdens) {
    const item = document.createElement('li');
    if (burden.id === 'contract') item.className = 'is-contract';
    else if (burden.id === 'rite') item.className = 'is-rite';
    const name = document.createElement('strong');
    name.textContent = `${burden.label} \u00b7 ${burden.short}`;
    const line = document.createElement('span');
    // A contract says its terms whole; a burden says its line and what is left.
    line.textContent = burden.text || `${burden.line} ${burden.detail}.`;
    item.append(name, line);
    list.append(item);
  }
  return list;
}

/**
 * The blessings the run holds (heldBlessingsModel `heldBlessingEntries`): one entry each, the
 * name and tier over what it does, then what it cost when taken. Null when the run holds none.
 */
export function pauseBlessingList(blessings) {
  if (!Array.isArray(blessings) || !blessings.length) return null;
  const list = document.createElement('ul');
  list.className = 'mp-blessings';
  list.setAttribute('aria-label', 'Blessings');
  for (const blessing of blessings) {
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = blessing.tier ? `${blessing.label} \u00b7 ${blessing.tier}` : blessing.label;
    const line = document.createElement('span');
    line.textContent = blessing.line;
    item.append(name, line);
    if (blessing.price) {
      const label = `${blessing.priceKind || 'Cost'}: ${blessing.price}`;
      if (blessing.terms?.length) {
        // A price that names a burden, shadow or Vision opens on a tap (or Enter) to say
        // what those words mean: touch has no hover.
        const price = document.createElement('details');
        price.className = 'mp-blessing-price';
        const summary = document.createElement('summary');
        summary.textContent = label;
        const terms = document.createElement('p');
        terms.className = 'mp-blessing-terms';
        for (const t of blessing.terms) {
          const term = document.createElement('b');
          term.textContent = `${t.term}:`;
          terms.append(term, ` ${t.text} `);
        }
        price.append(summary, terms);
        item.append(price);
      } else {
        const price = document.createElement('span');
        price.className = 'mp-blessing-price';
        price.textContent = label;
        item.append(price);
      }
    }
    list.append(item);
  }
  return list;
}

// The menu's own actions as tiles: a glyph, the name and a line under it. The line is a
// description (aria-describedby), never part of the button's name, so "Settings" stays
// "Settings" for every reader.
const ACTION_TILES = Object.freeze({
  Settings: { glyph: 'gear', hint: 'Sound, play, display' },
  'More Info': { glyph: 'help', hint: 'Rules and terms' },
  Compendium: { glyph: 'book', hint: 'Arms, foes, skills' },
  'View Campaign Map': { glyph: 'compass', hint: 'The whole road' },
  'Back to Map': { glyph: 'back', hint: 'This battle waits' },
  'Skip Prologue': { glyph: 'skip', hint: 'On to its ending' },
  'Leave Prologue': { glyph: 'skip', hint: 'Back to the title' },
  'Save & Return to Title': { glyph: 'door', hint: 'Pick it up later' },
});

const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};

let describedIds = 0;

/** The card's head: the kicker (rung, row or turn) over the act and its place. */
function runCardHead(card) {
  const head = element('header', null, 'mp-head');
  const kicker = element('h2', null, 'mp-kicker');
  card.kicker.forEach((part, i) => {
    if (i) kicker.append(document.createTextNode(' '));
    kicker.append(element('span', i < card.kicker.length - 1 ? `${part} ·` : part));
  });
  head.append(kicker);
  if (card.title) {
    const title = element('p', null, 'mp-title');
    title.append(element('span', card.act, 'mp-act'), ' · ', card.title);
    head.append(title);
  }
  return head;
}

/** Eclipse, gold and Vision as chips; read as a list ("Run"). */
function runCardStats(card) {
  const list = element('ul', null, 'mp-stats');
  list.setAttribute('aria-label', 'Run');
  for (const stat of card.stats) {
    const item = element('li', null, `mp-stat is-${stat.kind}`);
    item.setAttribute('aria-label', stat.label);
    if (stat.kind === 'eclipse') {
      item.dataset.phase = stat.phaseId;
      item.append(
        createEclipseSunCanvas((tag) => document.createElement(tag), {
          size: 18,
          shadow: stat.shadow,
          cap: stat.cap,
          phaseIndex: stat.phaseIndex,
          dpr: Math.min(3, globalThis.window?.devicePixelRatio || 1),
          seed: 'pause',
        }),
      );
    } else if (stat.kind === 'gold') item.append(element('i', null, 'mp-coin'));
    else if (stat.kind === 'vision') {
      const eye = menuGlyph('eye');
      if (eye) item.append(eye);
    }
    const text = element('span', stat.text, 'mp-stat-text');
    text.setAttribute('aria-hidden', 'true');
    item.append(text);
    if (stat.detail) {
      const detail = element('span', `· ${stat.detail}`, 'mp-stat-detail');
      detail.setAttribute('aria-hidden', 'true');
      item.append(detail);
    }
    list.append(item);
  }
  return list;
}

/** A unit's face, or null: a face is decoration, and the card works without one. */
function faceOf(scene, gameData, unit) {
  try {
    return unitPortrait(scene, gameData, unit, 'mp-face');
  } catch {
    return null;
  }
}

/** The army's faces, each with its health under it, and how the army stands. */
function runCardArmy(card, scene, gameData) {
  const army = card.army;
  const wrap = element('section', null, 'mp-army');
  wrap.setAttribute('aria-label', army.label);
  const head = element('p', null, 'mp-army-head');
  head.append(element('span', army.label, 'mp-army-label'), element('span', army.summary));
  const faces = element('ul', null, 'mp-faces');
  for (const entry of army.units) {
    const item = element('li', null, `mp-face-slot is-${entry.tone}`);
    item.style.setProperty('--hp', `${Math.round(entry.frac * 100)}%`);
    const face = gameData ? faceOf(scene, gameData, entry.unit) : null;
    // A unit with no face shows its initial on the plate.
    item.append(face || element('span', entry.name.slice(0, 1), 'mp-face mp-face-initial'));
    const hp = element('i', null, 'mp-face-hp');
    hp.setAttribute('aria-hidden', 'true');
    item.append(hp, element('span', `${entry.name}, ${entry.hp} of ${entry.max} HP`, 're-vh'));
    faces.append(item);
  }
  if (army.more) {
    const more = element('li', `+${army.more}`, 'mp-face-more');
    more.setAttribute('aria-label', `${army.more} more`);
    faces.append(more);
  }
  wrap.append(head, faces);
  return wrap;
}

// Presents the existing PauseOverlay actions; ownership and transitions stay there.
export class MobilePauseMenu {
  constructor(overlay) {
    this.overlay = overlay;
    this.previousFocus = document.activeElement;
    this.root = document.createElement('section');
    this.root.className = 'mp-backdrop';
    this.endEntering = markMenuEntering(this.root);
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Paused');
    for (const type of DOM_INPUT_EVENTS)
      this.root.addEventListener(type, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (ignoreRepeatedActivation(e)) return;
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.back();
      }
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        this.move(e.key === 'ArrowDown' ? 1 : -1);
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        this.move(e.shiftKey ? -1 : 1);
      }
    });
    document.getElementById('game-wrapper').append(this.root);
    this.tick = () => this.sync();
    overlay.scene.game.events.on('poststep', this.tick);
    this.shutdown = () => {
      this.destroy();
      this.overlay._releaseInput();
    };
    overlay.scene.events.once('shutdown', this.shutdown);
    this.sync();
  }
  back() {
    if (!hasInputFocus(this.overlay)) return;
    if (this.overlay.confirmActions.length) this.overlay._hideConfirm();
    else this.overlay.hide();
    this.sync();
  }
  move(delta) {
    // A blessing's price that opens (a <summary>) is a stop too, after the list above it.
    const buttons = [...this.root.querySelectorAll('button, summary')];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement);
    buttons[(i + delta + buttons.length) % buttons.length].focus();
  }
  handleInput(action, payload) {
    if (action === InputAction.NAVIGATE) this.move(payload?.dy || payload?.dx || 0);
    if (action === InputAction.CONFIRM) {
      if (this.root.contains(document.activeElement)) document.activeElement.click();
    }
    if ([InputAction.CANCEL, InputAction.PAUSE].includes(action)) this.back();
  }
  /** The run card's model (pauseRunCardModel), read once per menu: the run is paused. */
  runCard() {
    if (this._runCard === undefined) {
      try {
        this._runCard = pauseRunCardSource(this.overlay.scene, {
          prologueTitle: this.overlay.prologue?.title || null,
        });
      } catch (err) {
        console.warn('[MobilePauseMenu] run card unavailable:', err);
        this._runCard = null;
      }
    }
    return this._runCard;
  }
  /** The save line in the footer: what a close or an exit keeps (the card names the chapter). */
  saveNote() {
    const o = this.overlay;
    if (o.prologue?.onLeave) return { text: 'Nothing here is saved.', tone: 'off' };
    if (o.scene?._saveRetry?.isUnsaved?.())
      return { text: 'Not saved yet: Save & Return tries again.', tone: 'warn' };
    return { text: 'Progress saves automatically after every action.', tone: 'saved' };
  }
  button(source, confirming) {
    const o = this.overlay;
    const button = document.createElement('button');
    button.type = 'button';
    const tile = !confirming && !source.lead ? ACTION_TILES[source.text] : null;
    const glyph = source.lead ? menuGlyph('quill') : tile ? menuGlyph(tile.glyph) : null;
    if (glyph) {
      button.append(glyph);
      button.classList.add('mp-tile');
    }
    if (glyph || source.lead) {
      const text = element('span', null, 'mp-tile-text');
      text.append(element('span', source.text, 'mp-tile-name'));
      // An action with a line under it (Redraw road: its price, or why it is greyed).
      if (source.detail) text.append(element('span', source.detail, 'mp-detail'));
      button.append(text);
      if (tile?.hint) {
        const hint = element('span', tile.hint, 'mp-hint');
        hint.id = `mp-hint-${(describedIds += 1)}`;
        hint.setAttribute('aria-hidden', 'true');
        text.append(hint);
        button.setAttribute('aria-describedby', hint.id);
      }
      if (source.lead) {
        const chevron = element('span', '\u203a', 'mp-chevron');
        chevron.setAttribute('aria-hidden', 'true');
        button.append(chevron);
      }
    } else {
      button.textContent = source.text;
      if (source.detail) button.append(element('span', source.detail, 'mp-detail'));
    }
    if (source.disabled) {
      button.setAttribute('aria-disabled', 'true');
      button.classList.add('mp-disabled');
    }
    if (source.text === 'Abandon Run') button.classList.add('mp-danger');
    if (source.text === 'Resume') button.classList.add('mp-primary');
    if (['Leave Prologue', 'Skip Prologue'].includes(source.text)) button.classList.add('mp-exit');
    let start = null;
    button.addEventListener('pointerdown', (e) => {
      start = [e.clientX, e.clientY];
    });
    button.addEventListener('pointercancel', () => {
      start = null;
    });
    button.addEventListener('click', (e) => {
      if (start && e.detail && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) {
        start = null;
        return;
      }
      start = null;
      const current = o.confirmActions.length ? o.confirmActions : o.menuActions;
      if (this.destroyed || !o.visible || !hasInputFocus(o) || !current.includes(source)) return;
      source.activate();
      this.sync();
    });
    return button;
  }
  sync() {
    if (this.destroyed) return;
    const o = this.overlay;
    const hidden = o.hasActiveSubOverlay() || !hasInputFocus(o);
    const wasHidden = this.root.hidden;
    this.root.hidden = hidden;
    // Back from a screen it opened (Settings, Help): the card is simply there again, with no
    // second fade over the battle (menuMotion.css skips a swap's).
    if (wasHidden && !hidden) this.root.classList.add('is-swapping');
    if (hidden) return;
    const confirming = o.confirmActions.length > 0;
    const buttons = confirming ? o.confirmActions : o.menuActions;
    if (buttons === this.buttons) {
      if (wasHidden)
        (this.root.querySelector('.mp-primary') || this.root.querySelector('button'))?.focus();
      return;
    }
    this.buttons = buttons;
    this.root.replaceChildren();
    const panel = document.createElement('div');
    panel.className = confirming ? 'mp-panel mp-confirm' : 'mp-panel mp-card';
    // The frame stays still and the body scrolls inside it: the frame's corners belong to the
    // panel's box, so a panel that scrolled would carry them away with its rows.
    const body = element('div', null, 'mp-body');
    const list = document.createElement('div');
    list.className = 'mp-actions';
    if (confirming) {
      body.append(element('h2', 'Confirm action'));
      const message = document.createElement('p');
      message.className = 'mp-message';
      message.textContent = o.confirmMessage;
      body.append(message);
      for (const source of buttons) list.append(this.button(source, true));
      body.append(list);
    } else {
      // The run at a glance: where it stands, its means and its army. Without a run (a dev
      // battle) the head says Paused alone.
      const card = this.runCard();
      body.append(runCardHead(card || { kicker: ['Paused'], title: null }));
      if (card?.stats.length) body.append(runCardStats(card));
      if (card?.army) body.append(runCardArmy(card, o.scene, o.gameData ?? o.scene?.gameData));
      // A run action (Redraw road) leads, under the card, above the menu's own actions: it is
      // about the run, like the card.
      const lead = document.createElement('div');
      lead.className = 'mp-lead';
      const foot = element('footer', null, 'mp-foot');
      const note = this.saveNote();
      const saved = element('p', note.text, `mp-note is-${note.tone}`);
      foot.append(saved);
      for (const source of buttons) {
        const button = this.button(source, false);
        if (source.lead) lead.append(button);
        else if (source.text === 'Abandon Run') foot.append(button);
        else list.append(button);
      }
      if (lead.childElementCount) body.append(lead);
      body.append(list);
      // The run's burdens and blessings, under the actions: read at leisure, never in the way.
      const burdens = pauseBurdenList(o.burdens);
      const blessings = pauseBlessingList(o.blessings);
      if (burdens || blessings) {
        const lists = element('div', null, 'mp-lists');
        for (const list of [burdens, blessings].filter(Boolean)) {
          // A heading over each list; the list's own label says it to a screen reader.
          const heading = element('p', list.getAttribute('aria-label'), 'mp-sec');
          heading.setAttribute('aria-hidden', 'true');
          lists.append(heading, list);
        }
        body.append(lists);
        this.watchMore(lists);
      }
      body.append(foot);
    }
    panel.append(body);
    this.root.append(panel);
    // Back out is the initially focused action for destructive confirmations.
    const initial = confirming
      ? [...list.children].find((b) => b.textContent === 'Cancel')
      : list.querySelector('.mp-primary') || list.firstChild;
    initial?.focus();
  }
  /** Keep `data-more` true while rows of the run's lists lie below the fold. */
  watchMore(lists) {
    this.listsObserver?.disconnect();
    const update = () => {
      if (lists.scrollHeight - lists.scrollTop - lists.clientHeight > 1)
        lists.setAttribute('data-more', '');
      else lists.removeAttribute('data-more');
    };
    lists.addEventListener('scroll', update, { passive: true });
    if (typeof ResizeObserver !== 'function') return;
    this.listsObserver = new ResizeObserver(update);
    this.listsObserver.observe(lists);
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.listsObserver?.disconnect();
    this.endEntering?.();
    this.overlay.scene.game.events.off('poststep', this.tick);
    this.overlay.scene.events.off('shutdown', this.shutdown);
    this.root.remove();
    if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
  }
}
