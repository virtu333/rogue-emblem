// The service screens' cards (church, ruins, arena; serviceCards.css): each service is one
// button the size of a card, its icon or the unit's face on the left, its name over one line
// of what it does (or why it can't), and its price on the right.
//
// The button's accessible name stays the label the screen always had ("Heal all · Free",
// "Benedetta · Fighter · Revive 1100 G"), so a screen reader, the browser specs and the
// scripted journeys find the same control: the card's face is hidden from assistive tech, and
// its line is the button's description. A presentation node (the journeys' menus, which have
// no layout) keeps the label as its own text, so their scripted presses find it by its words.
import { element as el, button } from './MenuSurface.js';
import { attachInfo } from './infoAffordance.js';
import { createHealthBar } from './healthBar.js';
import { itemIcon } from './itemIcons.js';
import { unitPortrait } from './unitPortrait.js';
import serviceArt from './serviceIcons.json';
import { withCommas } from '../utils/numberText.js';

let lineIds = 0;

/** A decoration that failed to draw is left out: the card works without it. */
function drawn(make) {
  try {
    return make() || null;
  } catch {
    return null;
  }
}

/** An item's icon (an atlas cell named by the item), bare, for a card's left edge. */
export function serviceIcon(itemName) {
  return drawn(() => itemIcon(itemName, { size: 32, socket: false, className: 'svc-icon-art' }));
}

/** A service's own picture (tools/art/icons/lib/serviceIcons.mjs), 32 px, for a card's left edge. */
export function serviceArtIcon(id) {
  if (!serviceArt[id]) return null;
  return drawn(() => {
    const icon = el('span', null, 'svc-icon-art svc-art');
    icon.dataset.serviceIcon = id;
    icon.setAttribute('aria-hidden', 'true');
    icon.style.backgroundImage = `url("${serviceArt[id]}")`;
    return icon;
  });
}

/**
 * A unit's face for a card (the PC-98 portrait at the svc-face slot). A card that carries one
 * is marked `has-face`, as a text row given a face by withUnitFace is.
 */
export function serviceFace(scene, gameData, unit) {
  if (typeof globalThis.document?.createElement !== 'function') return null;
  const face = drawn(() => unitPortrait(scene, gameData, unit, 'svc-face'));
  face?.classList?.add('svc-unit-face');
  return face;
}

/**
 * One service as a card.
 * @param {string} label the accessible name (the screen's old button label)
 * @param {Function} action
 * @param {{ icon?: Node|null, name: string, sub?: string, extra?: Node|null,
 *   line?: string|{text: string, className?: string}|Array<string|{text: string, className?: string}>,
 *   warn?: string, price?: string, priceTone?: 'free'|'gold'|'none', className?: string,
 *   disabled?: boolean }} face
 */
export function serviceCard(label, action, face) {
  const card = button(label, action, `re-btn svc-card ${face.className || ''}`.trim());
  // A real element shows the face below and is named by its label; a presentation node (no
  // nodeType) keeps the label as its text.
  if (card.nodeType === 1) card.textContent = '';
  card.setAttribute('aria-label', label);
  const layer = el('span', null, 'svc-face-layer');
  layer.setAttribute('aria-hidden', 'true');
  const icon = el('span', null, `svc-icon${face.icon ? '' : ' is-empty'}`);
  if (face.icon) icon.append(face.icon);
  const text = el('span', null, 'svc-text');
  text.append(el('span', face.name, 'svc-name'));
  if (face.sub) text.append(el('span', face.sub, 'svc-sub'));
  const lines = [face.line].flat().filter(Boolean);
  const described = [];
  for (const line of lines) {
    // A line is its words, or { text, className } when a reader elsewhere names it.
    const words = typeof line === 'string' ? line : line.text;
    const node = el('span', words, `svc-line ${line.className || ''}`.trim());
    node.id = `svc-line-${++lineIds}`;
    described.push(node.id);
    text.append(node);
  }
  if (face.warn) {
    const node = el('span', face.warn, 'svc-line svc-warn');
    node.id = `svc-line-${++lineIds}`;
    described.push(node.id);
    text.append(node);
  }
  if (face.extra) text.append(face.extra);
  layer.append(icon, text);
  if (face.price) layer.append(el('span', face.price, `svc-price is-${face.priceTone || 'gold'}`));
  card.append(layer);
  if (described.length) card.setAttribute('aria-describedby', described.join(' '));
  if (face.icon?.classList?.contains('svc-unit-face')) card.classList?.add('has-face');
  card.disabled = !!face.disabled;
  return card;
}

/**
 * A section's heading: a gilt lozenge, its words and a rule fading right. `aside` says what is
 * left of it ("2 of 2 left") at the far edge.
 */
export function serviceHeading(text, { aside = '' } = {}) {
  const heading = el('h3', text, 'svc-sec');
  if (!aside) return heading;
  const row = el('div', null, 'svc-sec-row');
  row.append(heading, el('span', aside, 'svc-aside'));
  return row;
}

/** An ⓘ at the end of `row`, named `label`: a unit's whole sheet beside its card. */
export function serviceInfo(row, label, open) {
  if (typeof globalThis.document?.createElement !== 'function') {
    row.append(button(label, open)); // a presentation tree has no ⓘ to dress
    return;
  }
  attachInfo(row, { title: label, heading: row, open }).setAttribute('aria-label', label);
}

/** A unit's health in a service card: the bar and its numbers. */
export function serviceHealth(unit) {
  const row = el('span', null, 'svc-hp');
  const bar = drawn(() => createHealthBar(unit));
  if (bar) row.append(bar);
  row.append(el('span', `${unit.currentHP}/${unit.stats.HP}`, 'svc-hp-num'));
  return row;
}

/** Who a heal reaches: the hurt units' faces over their health, never the whole army. */
export function serviceHurt(scene, gameData, units) {
  const strip = el('span', null, 'svc-hurt');
  for (const unit of units) {
    const slot = el('span', null, 'svc-hurt-unit');
    const face = serviceFace(scene, gameData, unit);
    if (face) slot.append(face);
    slot.append(serviceHealth(unit));
    strip.append(slot);
  }
  return strip;
}

/** "1,700": gold as the service screens and the shop show it. */
export const goldAmount = (gold) => withCommas(gold);
export const goldText = (gold) => `${goldAmount(gold)} gold`;

/** Does a status line carry a refused save (serviceSave.js)? It reads as bad news, not a result. */
export const saysSaveFailed = (status) => String(status || '').includes('Save failed');
